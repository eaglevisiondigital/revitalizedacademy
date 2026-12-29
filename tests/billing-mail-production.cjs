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
    CONTEXT:'production', SITE_ID:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
    RVA_NMI_LIVE_WEBHOOK_SIGNING_KEY:'local-fixture',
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
function mock(mode, {jobs = [], claim = {}, status = 200, senderResponse = {id:'mock'}, overrides = {}} = {}) {
  const calls = [], sent = [], [origin, url] = sites[mode];
  const env=envFor(mode);
  const app = paymentApp({get:key=>Object.hasOwn(overrides,key)?overrides[key]:env.get(key)}, {fetcher: async (path, init) => {
    if (path === mailEndpoint) {
      sent.push({message: JSON.parse(init.body), id: init.headers['Idempotency-Key'], redirect: init.redirect});
      return Response.json(senderResponse, {status});
    }
    if (path === url + '/auth/v1/user') return Response.json({id: 'verified', email_confirmed_at: '2026-12-01'});
    assert.ok([url + '/rest/v1/rpc/payment_service_command', url + '/rest/v1/rpc/payment_invoice_command', url + '/rest/v1/rpc/nmi_receipt_command'].includes(path));
    const {p_action, p_data} = JSON.parse(init.body);
    calls.push({action: p_action, data: p_data});
    switch (p_action) {
      case 'configuration': return Response.json({enabled: true, provider_mode: mode});
      case 'claim': assert.equal(path,url+'/rest/v1/rpc/nmi_receipt_command'); return Response.json(jobs[0]??null);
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
const fixtureId = n => '00000000-0000-0000-0000-' + String(n).padStart(12,'0');
function job(mode, kind = 'enrollment') {
  return {
    id:fixtureId(2), lease:fixtureId(3), amount_cents: 9900, provider_mode: mode, transaction_id: unsafe, kind,
    request_id:fixtureId(4), nmi_attempt_id:fixtureId(5),
    nmi_binding_sha256:createHash('sha256').update([fixtureId(5),fixtureId(4),fixtureId(6),recipient,'CAD',9900,kind].join('\n')).digest('hex'),
    request: {id:fixtureId(4),contact_id:fixtureId(6),merchant_route:'CA_NMI',currency: 'CAD',
      provider_mode: mode, payer_email: recipient, description: unsafe, product: 'program_plan'},
  };
}

for (const mode of ['live', 'sandbox']) {
  test(mode + ' receipts, renewals and reversals use the branded worker, no raw fields', async () => {
    for (const [kind, heading] of [['enrollment', 'Enrollment payment receipt'], ['receipt', 'Payment receipt'],
      ['invoice_paid','Invoice payment receipt'], ['webinar', 'Payment receipt'], ['membership', 'Membership payment receipt'],
      ['renewal', 'Membership renewal receipt'], ['refund', 'Refund receipt'], ['void', 'Void confirmation']]) {
      const m = mock(mode, {jobs: [job(mode,kind)]});
      assert.equal((await m.worker()).processed, 1);
      if(mode==='live'){
        assert.deepEqual(m.calls.map(c => c.action), ['claim','sent']);
        assert.deepEqual(m.calls.at(-1).data, {id:fixtureId(2),lease:fixtureId(3),dispatch_id:'mock'});
      }else{
        assert.deepEqual(m.calls.map(c => c.action), ['configuration','receipts_claim','receipt_done']);
        assert.deepEqual(m.calls.at(-1).data, {id:fixtureId(2)});
      }
      assert.equal(m.sent.length, 1);
      const [delivery] = m.sent;
      assert.equal(delivery.redirect, 'error');
      assert.equal(delivery.id, 'rva-payment-receipt-'+fixtureId(2));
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
    if (mode === 'live') {
      for(const candidate of bad){
        const one=mock(mode,{jobs:[candidate]});
        await assert.rejects(one.worker(),/Invalid receipt claim/);
        assert.equal(one.sent.length,0);
      }
      continue;
    }
    const m = mock(mode, {jobs:bad});
    assert.equal((await m.worker()).processed, 0);
    assert.equal(m.sent.length, 0);
    assert.equal(m.calls.filter(x=>x.action==='receipt_done' && x.data.error_code==='receipt_delivery_pending').length, bad.length);
  }
});
test('failed receipt stays pending and retry uses the same branded envelope', async () => {
  const first = mock('live', {jobs:[job('live')],status:503});
  await assert.rejects(first.worker(),/Billing email unavailable/);
  assert.deepEqual(first.calls.map(c=>c.action),['claim']);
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
  for(const candidate of [...bad,{...a,lease:null},{...a,id:'untrusted'}]){
    const m=mock('live',{jobs:[candidate]});
    await assert.rejects(m.worker(),/Invalid receipt claim/);
    assert.equal(m.sent.length,0);
    assert.deepEqual(m.calls.map(c=>c.action),['claim']);
  }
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

test('no claim or dispatch from a preview, a different site or absent signing and mail settings',async()=>{
  for(const overrides of [{CONTEXT:'dev'},{SITE_ID:'wrong-site'}]){
    const m=mock('live',{jobs:[job('live')],overrides});
    assert.deepEqual(await m.worker(),{processed:0});
    assert.deepEqual(m.calls,[]);
  }
  for(const name of ['RVA_NMI_LIVE_WEBHOOK_SIGNING_KEY','RESEND_API_KEY','REVITALIZED_EMAIL_FROM']){
    const m=mock('live',{jobs:[job('live')],overrides:{[name]:''}});
    await assert.rejects(m.worker(),/Receipt worker unavailable/);
    assert.deepEqual(m.calls,[]);
  }
});
test('HTTP 200 without a positive sender ID cannot complete the job or issue a second send',async()=>{
  for(const senderResponse of [{},{id:'invalid id'},{id:'mock', error:'rejected'}]){
    const m=mock('live',{jobs:[job('live')],senderResponse});
    await assert.rejects(m.worker(),/acceptance unconfirmed/);
    assert.deepEqual(m.calls.map(c=>c.action),['claim']);
    assert.equal(m.sent.length,1);
  }
});

test('scheduled receipt entry points reject spoofed, incomplete, unpublished and conflicting deployment metadata',async()=>{
  const live={site:{id:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'},deploy:{context:'production',published:true}};
  const originalFetch=globalThis.fetch, originalEnv=globalThis.Netlify;
  const request=new Request(sites.live[0],{method:'POST',headers:{'x-site-id':live.site.id,'x-context':'production'},
    body:JSON.stringify(live)});
  let calls=0;
  globalThis.fetch=async()=>{calls++;throw Error('Unexpected transport');};
  try {
    for(const entry of [require('../netlify/functions/payment-worker.mts'),require('../netlify/functions/coaching-receipt-worker.mts')]){
      assert.deepEqual(entry.config,{schedule:'* * * * *'});
      globalThis.Netlify={env:envFor('live')};
      for(const invocation of [undefined,{}, {site:live.site},{deploy:live.deploy},{...live,site:{id:'different'}},
        ...[{context:'production'}, {context:'production',published:'true'}, {context:'production',published:false},
          {context:'deploy-preview',published:true}].map(deploy=>({...live,deploy}))]){
        assert.equal((await entry.default(request,invocation)).status,403);
      }
      for(const change of [{CONTEXT:'deploy-preview'},{SITE_ID:'another'},{SITE_ID:''},{RVA_PAYMENTS_MODE:'sandbox'},
        {RVA_PAYMENTS_ORIGIN:sites.sandbox[0]}]){
        globalThis.Netlify={env:{get:key=>Object.hasOwn(change,key)?change[key]:envFor('live').get(key)}};
        assert.equal((await entry.default(request,live)).status,403);
      }
      assert.equal(calls,0);
    }
  } finally {
    globalThis.fetch=originalFetch;
    if(originalEnv===undefined) delete globalThis.Netlify;
    else globalThis.Netlify=originalEnv;
  }
});

test('an approved installment sends only the received amount without claiming full agreement payment',async()=>{
  const a=job('live','enrollment');
  a.amount_cents=3300;
  a.nmi_binding_sha256=createHash('sha256').update([a.nmi_attempt_id,a.request_id,a.request.contact_id,
    recipient,'CAD',3300,a.kind].join('\n')).digest('hex');
  const m=mock('live',{jobs:[a]});
  assert.equal((await m.worker()).processed,1);
  assertBranded(m.sent[0].message,'live','Enrollment payment receipt','CA$33.00');
  assert.doesNotMatch(m.sent[0].message.html,/paid in full|zero balance|CA\$99/);
});
