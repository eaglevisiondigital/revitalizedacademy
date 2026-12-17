// Local transport checks only. No real delivery, hosted login or charge.
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {randomUUID} = require('node:crypto');
const scope = require('../config/nmi-billing-preview.json');
const origin = 'https://deploy-preview-' + scope.acceptance.review + '--' + scope.host;
const project = 'https://' + scope.projectRef + '.supabase.co';
const recipient = 'series@example.invalid';
const actor = randomUUID();
const invoice = randomUUID();
const request = {
  contact_id: randomUUID(), nonce: randomUUID(), due_date: '2027-01-31', interval_months: 1,
  line_items: [{description: 'Monthly review', amount_cents: 3456}], note: 'Practice series',
};

async function fixture(t) {
  const {default: payments, config} = await import('../netlify/nmi-billing-preview-functions/payments.mts');
  const context = {site: {id: scope.siteId}, deploy: {context: 'deploy-preview', id: 'b'.repeat(24), published: false}};
  const runtime = {
    RVA_BILLING_PREVIEW_REVIEW_ID: scope.review, RVA_BILLING_PREVIEW_RECIPIENTS: recipient,
    RVA_BILLING_PREVIEW_SUPABASE_URL: project, RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY: 'sb_publishable_fixture',
    RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_fixture',
    RVA_PAYMENTS_MODE: 'sandbox', RVA_PAYMENTS_PREVIEW_ORIGINS: origin, RVA_PAYMENTS_ENABLED: 'true', RVA_PAYMENT_GATEWAY: 'nmi',
  };
  const prior = globalThis.Netlify;
  globalThis.Netlify = {env: {get: key => runtime[key]}};
  t.after(() => { globalThis.Netlify = prior; });
  const calls = [];
  const mail = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === project + '/auth/v1/user') {
      return Response.json({id: actor, email_confirmed_at: '2026-12-17'});
    }
    const body = JSON.parse(options.body);
    if (url === 'https://api.resend.com/emails') {
      mail.push({body, key: options.headers['Idempotency-Key']});
      return Response.json({id: 'fixture'});
    }
    assert.equal(options.headers.apikey, runtime.RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY);
    calls.push(body);
    if (url === project + '/rest/v1/rpc/test_invoice_series_command') return Response.json({id: invoice});
    assert.equal(url, project + '/rest/v1/rpc/payment_invoice_command');
    assert.equal(body.p_data.invoice_id, invoice);
    if (body.p_action === 'delivery_context') return Response.json({payer_email: recipient});
    if (body.p_action === 'claim_send') return Response.json({
      claim_id: randomUUID(), payer_email: recipient, line_items: request.line_items,
      amount_due_cents: 3456, due_date: request.due_date, note: request.note,
    });
    assert.equal(body.p_action, 'sent');
    return Response.json({id: invoice, status: 'sent'});
  });
  const post = (action, body, signedIn = true) => {
    const path = '/api/payments/staff-invoice-' + action;
    assert.ok(config.path.includes(path));
    return payments(new Request(origin + path, {
      method: 'POST', headers: {origin, ...(signedIn && {authorization: 'Bearer fixture'})},
      body: JSON.stringify(body),
    }), context);
  };
  return {post, runtime, context, calls, mail};
}

test('invoice series is limited to an authenticated TEST preview and verified staff identity', async t => {
  const {post, runtime, context, calls, mail} = await fixture(t);
  assert.equal((await post('series-create', request, false)).status, 401);
  runtime.RVA_PAYMENTS_MODE = 'live';
  assert.equal((await post('series-create', request)).status, 503);
  runtime.RVA_PAYMENTS_MODE = 'sandbox';
  runtime.RVA_BILLING_PREVIEW_SUPABASE_URL = 'https://other-branch.example.invalid';
  assert.equal((await post('series-create', request)).status, 503);
  runtime.RVA_BILLING_PREVIEW_SUPABASE_URL = project;
  context.deploy.published = true;
  assert.equal((await post('series-create', request)).status, 503);
  context.deploy.published = false;
  for (const bad of [
    {interval_months: '1'}, {interval_months: 0}, {interval_months: 5}, {due_date: '2027-02-29'},
    {currency: 'USD'}, {country: 'US'}, {due_date: '9999-01-01'},
    {line_items: []}, {line_items: [{description: 'Review', amount_cents: -1}]}, {provider_mode: 'live'},
  ]) assert.equal((await post('series-create', {...request, ...bad})).status, 400);
  assert.equal(calls.length, 0);
  assert.equal((await post('series-create', {...request, actor_id: randomUUID()})).status, 200);
  assert.deepEqual(calls[0], {p_action: 'create', p_data: {...request, actor_id: actor, provider_mode: 'sandbox'}});
  for (const action of ['generate', 'stop']) {
    assert.equal((await post('series-' + action, {invoice_id: invoice, ...request})).status, 200);
    assert.deepEqual(calls.at(-1), {p_action: action, p_data: {actor_id: actor, provider_mode: 'sandbox', invoice_id: invoice}});
  }
  assert.equal((await post('send', {invoice_id: invoice})).status, 503);
  assert.equal(mail.length, 0);
});

test('series delivery uses the existing allowlisted TEST invoice path, separate from draft creation', async t => {
  const {post, runtime, calls, mail} = await fixture(t);
  Object.assign(runtime, {
    RVA_BILLING_NMI_SANDBOX_MERCHANT_ID: '1376550',
    RVA_BILLING_NMI_SANDBOX_APPROVED: 'true', RVA_BILLING_NMI_SANDBOX_API_KEY: 'fixture',
    RVA_BILLING_NMI_SANDBOX_TOKENIZATION_KEY: 'fixture', RVA_BILLING_NMI_SANDBOX_WEBHOOK_SIGNING_KEY: 'fixture',
    RVA_BILLING_NMI_SANDBOX_CAD_PROCESSOR_ID: 'fixture', RVA_BILLING_PREVIEW_RESEND_API_KEY: 'fixture',
    RVA_BILLING_PREVIEW_RESEND_FROM: 'sender@example.invalid',
  });
  const draft = await (await post('series-create', request)).json();
  assert.equal(mail.length, 0);
  runtime.RVA_BILLING_PREVIEW_RECIPIENTS = 'another@example.invalid';
  assert.equal((await post('send', {invoice_id: draft.id})).status, 403);
  assert.equal(mail.length, 0);
  runtime.RVA_BILLING_PREVIEW_RECIPIENTS = recipient;
  assert.equal((await post('send', {invoice_id: draft.id})).status, 200);
  assert.deepEqual(calls.map(item => item.p_action), ['create', 'delivery_context', 'delivery_context', 'claim_send', 'sent']);
  assert.equal(mail.length, 1);
  assert.deepEqual(mail[0].body.to, [recipient]);
  assert.equal(mail[0].key, 'rva-invoice-' + invoice);
  assert.match(mail[0].body.text, /TEST invoice.*Monthly review — 34\.56 CAD.*Due by 2027-01-31/s);
  assert.ok(mail[0].body.text.includes(origin + '/pay/'));
});
