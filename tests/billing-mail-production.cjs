const test = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const {billingMail, sendBillingEmail} = require('../netlify/functions/_shared/billing-mail.mjs');
const {paymentApp} = require('../netlify/functions/_shared/payments.mjs');
const {createHash} = require('node:crypto');

const sites = {
  sandbox: ['https://beta.revitalizedacademy.com', 'https://bvooallokgfktssadsrv.supabase.co'],
  live: ['https://revitalizedacademy.com', 'https://voalfpxiyznnqfcqcymd.supabase.co'],
};
const recipient = 'member+test@example.invalid';
const invoiceId = '00000000-0000-0000-0000-000000000001';
const mailEndpoint = 'https://api.resend.com/emails';
const token = 'a'.repeat(43);
const unsafe = '<img src=x> NMI-merchant-private-id';
const sample = {currency: 'CAD', cents: 9900, description: unsafe, transaction_id: unsafe};

function assertBranded(mail, mode, heading, amount) {
  const testMode = mode === 'sandbox';
  assert.equal(mail.subject.startsWith('TEST · '), testMode);
  assert.match(mail.subject, /ReVitalized Academy/);
  assert.equal(mail.text, '');
  assert.doesNotMatch(mail.html + mail.subject, /NMI|provider|transaction_id|merchant|private-id|secret|vault|gateway|script>|local-fixture/i);
  for (const color of ['#154734', '#FCF5EE', '#B18845', '#182920']) assert.ok(mail.html.includes(color));
  const {window} = new JSDOM(mail.html);
  try {
    const doc = window.document;
    assert.equal(doc.querySelectorAll('img').length, 1);
    assert.equal(doc.querySelector('img').src, sites.live[0] + '/assets/images/revitalized-logo-dark-approved-v69.png');
    assert.equal(doc.querySelector('img').alt, 'ReVitalized Academy');
    assert.equal(doc.querySelector('h1').textContent, heading);
    assert.equal(doc.body.textContent.includes('TEST'), testMode);
    if (amount) assert.ok(doc.body.textContent.includes(amount));
    assert.equal(doc.querySelectorAll('a').length, heading === 'Invoice' ? 1 : 0);
    if (heading === 'Invoice') return doc.querySelector('a').href;
  } finally { window.close(); }
}

function envFor(mode) {
  const [origin, url] = sites[mode];
  const config = {
    RVA_PAYMENTS_ORIGIN: origin, RVA_PAYMENTS_SUPABASE_URL: url, RVA_PAYMENTS_MODE: mode,
    RVA_PAYMENTS_ENABLED: 'true', RVA_PAYMENT_GATEWAY: 'nmi', RVA_PAYMENTS_SANDBOX_RECIPIENTS: recipient,
    RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY: 'local-fixture', RVA_PAYMENTS_SUPABASE_ANON_KEY: 'local-fixture',
    RESEND_API_KEY: 'local-fixture', REVITALIZED_EMAIL_FROM: 'billing@example.invalid',
    ['RVA_NMI_' + mode.toUpperCase() + '_API_KEY']: 'local-fixture',
    ['RVA_NMI_' + mode.toUpperCase() + '_TOKENIZATION_KEY']: 'local-fixture',
    ['RVA_NMI_' + mode.toUpperCase() + '_CAD_PROCESSOR_ID']: 'local-fixture',
  };
  return {get: k => config[k]};
}

// Everything, including the live-shaped worker, uses a fake transport.
function mock(mode, {jobs = [], claim = {}, status = 200} = {}) {
  const calls = [], sent = [], [origin, url] = sites[mode];
  const app = paymentApp(envFor(mode), {fetcher: async (path, init) => {
    if (path === mailEndpoint) {
      sent.push({message: JSON.parse(init.body), id: init.headers['Idempotency-Key'], redirect: init.redirect});
      return Response.json({id: 'mock'}, {status});
    }
    if (path === url + '/auth/v1/user') return Response.json({id: 'verified', email_confirmed_at: '2026-12-01'});
    assert.ok([url + '/rest/v1/rpc/payment_service_command', url + '/rest/v1/rpc/payment_invoice_command'].includes(path));
    const {p_action, p_data} = JSON.parse(init.body);
    calls.push({action: p_action, data: p_data});
    switch (p_action) {
      case 'configuration': return Response.json({enabled: true, provider_mode: mode});
      case 'receipts_claim': return Response.json(jobs);
      case 'delivery_context': return Response.json({gateway: 'nmi', currency: 'CAD', payer_email: recipient});
      case 'claim_send': return Response.json({claim_id: 'claim', description: unsafe, currency: 'CAD', payer_email: recipient, total_cents: 26700, ...claim});
      case 'sent': case 'release_send': case 'receipt_done': return Response.json({});
      default: throw Error('Unexpected action');
    }
  }});
  const invoice = () => app.handle(new Request(origin + '/api/payments/staff-invoice-send', {
    method: 'POST', headers: {Authorization: 'Bearer mock', Origin: origin, 'Content-Type': 'application/json'},
    body: JSON.stringify({invoice_id: invoiceId}),
  }));
  return {calls, sent, invoice, worker: app.worker};
}
function job(mode, kind = 'enrollment') {
  return {
    id: 'job-1', amount_cents: 9900, provider_mode: mode, transaction_id: unsafe, kind,
    request_id:'request', nmi_attempt_id:'attempt',
    nmi_binding_sha256:createHash('sha256').update(['attempt','request','contact',recipient,'CAD',9900,kind].join('\n')).digest('hex'),
    request: {id:'request',contact_id:'contact',merchant_route:'CA_NMI',currency: 'CAD',
      provider_mode: mode, payer_email: recipient, description: unsafe, product: 'program_plan'},
  };
}

for (const mode of ['live', 'sandbox']) {
  test(mode + ' receipts, renewals and reversals use the branded worker, no raw fields', async () => {
    for (const [kind, heading] of [['enrollment', 'Payment receipt'], ['receipt', 'Payment receipt'],
      ['webinar', 'Payment receipt'], ['membership', 'Membership payment receipt'],
      ['renewal', 'Membership renewal receipt'], ['refund', 'Refund receipt'], ['void', 'Void confirmation']]) {
      const m = mock(mode, {jobs: [job(mode,kind)]});
      assert.equal((await m.worker()).processed, 1);
      assert.deepEqual(m.calls.map(c => c.action), ['configuration','receipts_claim','receipt_done']);
      assert.deepEqual(m.calls.at(-1).data, {id: 'job-1'});
      assert.equal(m.sent.length, 1);
      const [delivery] = m.sent;
      assert.equal(delivery.redirect, 'error');
      assert.equal(delivery.id, 'rva-payment-receipt-job-1');
      assert.deepEqual(delivery.message.to, [recipient]);
      assertBranded(delivery.message, mode, heading, 'CA$99.00');
    }
  });
  test(mode + ' invoice uses the claimed address, original host and stable retry key', async () => {
    const m = mock(mode);
    assert.equal((await m.invoice()).status, 200);
    assert.deepEqual(m.calls.map(c => c.action), ['delivery_context', 'claim_send', 'sent']);
    const [delivery] = m.sent;
    assert.equal(delivery.id, 'rva-invoice-' + invoiceId);
    assert.deepEqual(delivery.message.to, [recipient]);
    const checkout = assertBranded(delivery.message, mode, 'Invoice', 'CA$267.00');
    assert.equal(new URL(checkout).origin, sites[mode][0]);
    assert.match(new URL(checkout).pathname, /^\/pay\/[\w-]{43}$/);
    const retry = mock(mode, {status: 503});
    assert.equal((await retry.invoice()).status, 503);
    assert.equal(retry.calls.at(-1).action, 'release_send');
    assert.deepEqual(retry.sent, m.sent);
  });
  test(mode + ' rejects a changed invoice addressee or currency after the claim', async () => {
    for (const claim of [{payer_email: 'rogue@example.invalid'}, {currency:'USD'}]) {
      const m = mock(mode, {claim});
      assert.equal((await m.invoice()).status, 503);
      assert.equal(m.calls.at(-1).action, 'release_send');
      assert.equal(m.sent.length, 0);
    }
  });
}

test('reject crossed job modes, missing modes, unexpected job kinds, and unapproved TEST recipients', async () => {
  for (const mode of ['live','sandbox']) {
    const a = job(mode), other = mode === 'live' ? 'sandbox' : 'live';
    const bad = [{...a, provider_mode:other}, {...a, provider_mode:undefined},
      {...a, request: {...a.request, provider_mode:other}}, {...a, kind:'check'}, {...a, kind:'unknown'}];
    if (mode === 'sandbox') bad.push({...a, request:{...a.request,payer_email:'other@example.invalid'}});
    const m = mock(mode, {jobs:bad});
    assert.equal((await m.worker()).processed, 0);
    assert.equal(m.sent.length, 0);
    assert.equal(m.calls.filter(x=>x.action==='receipt_done' && x.data.error_code==='receipt_delivery_pending').length, bad.length);
  }
});
test('failed receipt stays pending and retry uses the same branded envelope', async () => {
  const first = mock('live', {jobs:[job('live')],status:503});
  assert.equal((await first.worker()).processed, 0);
  assert.equal(first.calls.at(-1).data.error_code, 'receipt_delivery_pending');
  const retry = mock('live', {jobs:[job('live')]});
  assert.equal((await retry.worker()).processed, 1);
  assert.deepEqual(first.sent, retry.sent);
});
test('live jobs with missing or stale outcome bindings cannot be sent', async () => {
  const a=job('live'), r=a.request;
  const bad = [{...a, nmi_attempt_id:undefined}, {...a, nmi_binding_sha256:undefined}, {...a, kind:undefined},
    {...a, amount_cents:1}, {...a, request_id:'other'}, {...a, kind:'void'},
    ...[{contact_id:'other'}, {currency:'USD'}, {merchant_route:'other'},
        {payer_email:'other@example.invalid'}].map(change=>({...a, request:{...r, ...change}}))];
  const m=mock('live',{jobs:bad});
  assert.equal((await m.worker()).processed,0);
  assert.equal(m.sent.length,0);
  assert.equal(m.calls.filter(x=>x.action==='receipt_done' && x.data.error_code==='receipt_delivery_pending').length, bad.length);
});
test('sandbox check and preview invoice have visible TEST labels, live check impossible', () => {
  assertBranded(billingMail({mode:'sandbox',kind:'check'}), 'sandbox','Receipt delivery check');
  const checkout='https://deploy-preview-350--revitalizedacademy.netlify.app/pay/'+token;
  assert.equal(assertBranded(billingMail({...sample,mode:'sandbox',kind:'invoice',checkout}), 'sandbox','Invoice','CA$99.00'),checkout);
  assert.throws(() => billingMail({mode:'live',kind:'check'}));
  assertBranded(billingMail({...sample,mode:'live',kind:'refund',currency:'USD',cents:1}), 'live','Refund receipt','US$0.01');
});
test('reject unknown send types, recipients, and invoice links crossing environments', async () => {
  const a = {...sample, mode: 'live', kind: 'invoice', checkout: sites.live[0] + '/pay/' + token};
  const invalid = [
    {...a, mode:'sandbox'}, {...a, mode:undefined}, {...a, kind:'legacy'}, {...a, cents:-1}, {...a, cents:1.5},
    {...a, checkout:sites.sandbox[0]+'/pay/'+token}, {...a,checkout:a.checkout+'?return=bad'},
    {...a, checkout:a.checkout+'#other'}, {...a, checkout:a.checkout+'\n'},
    {...a, checkout:'https://revitalizedacademy.com.evil.invalid/pay/'+token},
    {...a, checkout:'https://revitalizedacademy.com@evil.invalid/pay/'+token},
  ];
  let calls = 0;
  const send = (data, to) => sendBillingEmail(async () => { calls++; }, {key:'mock', from:'billing@example.invalid'}, 'id', to, data);
  for (const d of invalid) await assert.rejects(send(d, recipient));
  for (const to of [[recipient],recipient+',second@example.invalid',recipient+'\r\nBcc:other@example.invalid']) {
    await assert.rejects(send(a,to));
  }
  assert.equal(calls, 0);
});
test('gift code appears once in the recipient body only, never in the buyer copy or subject', () => {
  const code = 'RVA-ABCD-EFGH-JKLM-NPQR';
  for (const mode of ['live', 'sandbox']) {
    const delivery = {...sample, mode, code, kind:'gift_delivery'};
    const sent = billingMail(delivery);
    assertBranded(sent, mode, 'Your gift card', 'CA$99.00');
    assert.equal(sent.html.split(code).length, 2);
    assert.ok(!sent.subject.includes(code));
    const buyer = billingMail({...delivery, kind:'gift_receipt'});
    assertBranded(buyer, mode, 'Gift card purchase receipt', 'CA$99.00');
    assert.ok(!JSON.stringify(buyer).includes(code));
    for (const bad of [{code:undefined}, {code:code + '<br>'}, {currency:'USD'}, {cents:999}, {cents:100001}]) {
      assert.throws(() => billingMail({...delivery, ...bad}));
    }
  }
});
