import assert from 'node:assert/strict';
import {test} from 'node:test';
import {newGiftCode} from '../netlify/functions/_shared/gift-common.mjs';
import {newToken} from '../netlify/functions/_shared/payment-domain.mjs';
import {paymentApp} from '../netlify/functions/_shared/payments.mjs';

const origin = 'https://deploy-preview-321--revitalizedacademy.netlify.app';
const email = 'gift-redemption@example.invalid';
const values = {
  CONTEXT: 'deploy-preview', SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06', DEPLOY_PRIME_URL: origin,
  RVA_PAYMENTS_ORIGIN: origin, RVA_PAYMENTS_PREVIEW_ORIGIN: origin,
  RVA_PAYMENTS_SUPABASE_URL: 'https://ferlxtisjxdvkjkgkqiy.supabase.co',
  RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY: 'fixture', RVA_PAYMENTS_SANDBOX_RECIPIENTS: email,
  RVA_PAYMENT_GATEWAY: 'nmi', RVA_PAYMENTS_ENABLED: 'true', RVA_PAYMENTS_MODE: 'sandbox',
  RVA_NMI_SANDBOX_API_KEY: 'test-only', RVA_NMI_SANDBOX_TOKENIZATION_KEY: 'fixture-tokenization',
  RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY: 'fixture-webhook', RVA_NMI_SANDBOX_CAD_PROCESSOR_ID: 'fixture',
};

function checkout({covered = false, omitGift = false, overrides = {}} = {}) {
  const env = {get: name => ({...values, ...overrides})[name]};
  const calls = [];
  const {code, code_hash} = newGiftCode();
  const gift_card = covered ? {applied_cents: 8900, due_cents: 0, balance_after_cents: 1100}
    : {applied_cents: 2500, due_cents: 6400, balance_after_cents: 0};
  const input = {
    token: newToken(), consent: true, gift_card_code: code,
    ...(covered ? {invoice_amount_cents: 8900} : {recurring_consent: true, enrollment_payment_option: 'monthly'}),
  };
  const complete = {
    ...input, gift_card_applied_cents: gift_card.applied_cents, gift_card_due_cents: gift_card.due_cents,
    ...(!covered && {payment_token: 'fixture-collect-token'}),
  };
  const context = {
    amount_cents: 8900, currency: 'CAD', country: 'CA', region: 'ON', payer_email: email,
    ...(!omitGift && {gift_card}),
    ...(covered ? {product: 'custom', plan: 'one_time'} :
      {product: 'program_plan', plan: 'monthly', enrollment_payment_option: 'monthly'}),
  };
  const app = paymentApp(env, {fetcher: async (url, options) => {
    if (url === 'https://sandbox.nmi.com/api/transact.php') {
      const fields = Object.fromEntries(options.body);
      calls.push({action: 'sale', fields});
      return new Response(new URLSearchParams({
        response: '1', response_code: '100', type: 'sale', transactionid: '23001', customer_vault_id: 'fixture-vault',
      }));
    }
    const {p_action: action, p_data: data} = JSON.parse(options.body);
    calls.push({action, data, rpc: url.split('/').at(-1)});
    if (action === 'summary') return Response.json({merchant_route: 'CA_NMI', gift_card_eligible: true, gift_card});
    if (action === 'outcome') return Response.json({status: 'succeeded'});
    if (!covered && action === 'claim') return Response.json({...context, attempt: {
      amount_cents: gift_card.due_cents, currency: 'CAD', reference: 'test-attempt', provider_mode: 'sandbox',
    }});
    return Response.json(context);
  }});
  async function post(action, body) {
    const base = env.get('RVA_PAYMENTS_ORIGIN');
    const response = await app.handle(new Request(base + '/api/payments/' + action, {
      method: 'POST', headers: {Origin: base, 'Content-Type': 'application/json'}, body: JSON.stringify(body),
    }));
    const result = await response.json();
    assert.equal(JSON.stringify(result).includes(code), false);
    return result;
  }
  return {post, input, complete, calls, gift_card, code_hash};
}

test('enrollment quote is non-binding, and only the TEST remainder reaches the existing NMI sale', async () => {
  const {post, input, complete, calls, gift_card, code_hash} = checkout();
  const quote = await post('gift-quote', {...input, consent: false, recurring_consent: false});
  assert.deepEqual(quote, {gift_card});
  const form = await post('begin', input);
  assert.equal(form.initial_amount_cents, 8900);
  assert.equal(form.mode, 'sandbox');
  assert.equal(form.gateway, 'nmi');
  assert.deepEqual(calls.map(c => c.action), ['gift-quote', 'summary', 'context']);
  const result = await post('complete', {...complete, amount_cents: 1, currency: 'USD'});
  assert.equal(result.payment_outcome, 'succeeded');
  assert.deepEqual(result.gift_card, gift_card);
  const [claim, sale, outcome] = calls.slice(-4);
  assert.equal(claim.rpc, 'gift_card_checkout_command');
  assert.equal(claim.data.preview_origin, origin);
  assert.equal(claim.data.gift_code_hash, code_hash);
  assert.equal(claim.data.gift_applied_cents, 2500);
  assert.equal(claim.data.gift_due_cents, 6400);
  assert.equal(sale.fields.amount, '64.00');
  assert.equal(sale.fields.currency, 'CAD');
  assert.equal(sale.fields.customer_vault, 'add_customer');
  assert.equal(outcome.rpc, 'nmi_payment_command');
  assert.equal(outcome.data.amount_cents, 6400);
  assert.equal(JSON.stringify(calls).includes(input.gift_card_code), false);
  assert.equal(JSON.stringify(sale.fields).includes(code_hash), false);
});

test('a covered invoice uses neither card fields nor a payment token nor a provider sale', async () => {
  const {post, input, complete, calls, gift_card} = checkout({covered: true, overrides: {RVA_NMI_SANDBOX_API_KEY: ''}});
  assert.deepEqual(await post('begin', input), {gift_card});
  assert.equal((await post('complete', {...complete, payment_token: 'unnecessary-token'})).error, 'invalid_payment_method');
  const paid = await post('complete', complete);
  assert.equal(paid.payment_outcome, 'succeeded');
  assert.deepEqual(paid.gift_card, gift_card);
  assert.deepEqual(calls.map(c => c.action), ['summary', 'context', 'context', 'context', 'claim', 'summary']);
  assert.equal(calls.at(-2).data.invoice_amount_cents, 8900);
});

test('changed gift quotes, missing gift migrations and requests outside preview fail before claim', async () => {
  const {post, complete, calls} = checkout();
  for (const key of ['gift_card_applied_cents', 'gift_card_due_cents']) {
    assert.equal((await post('complete', {...complete, [key]: 1})).error, 'gift_card_changed');
  }
  assert.equal((await post('complete', {...complete, gift_card_code: ''})).error, 'gift_card_invalid');
  assert.equal(calls.some(c => c.action === 'claim'), false);
  const missing = checkout({omitGift: true});
  assert.equal((await missing.post('complete', missing.complete)).error, 'gift_card_unavailable');
  assert.equal(missing.calls.some(c => c.action === 'claim'), false);
  const production = checkout({overrides: {
    CONTEXT: 'production', RVA_PAYMENTS_ORIGIN: 'https://revitalizedacademy.com', RVA_PAYMENTS_MODE: 'live',
    RVA_PAYMENTS_SUPABASE_URL: 'https://voalfpxiyznnqfcqcymd.supabase.co',
  }});
  assert.equal((await production.post('complete', production.complete)).error, 'payments_unavailable');
  assert.deepEqual(production.calls, []);
});

test('shared TEST billing includes external receipts once, before and after a gift settles', async () => {
  const env = {get: name => values[name]};
  const token = newToken();
  const calls = [];
  const summary = {merchant_route: 'CA_NMI', product: 'custom', provider_mode: 'sandbox',
    gift_card_eligible: true, gift_card_invoice_details: true, paid_cents: 0};
  const app = paymentApp(env, {fetcher: async (url, options) => {
    const {p_action, p_data} = JSON.parse(options.body);
    calls.push({action: p_action, rpc: url.split('/').at(-1), input: p_data});
    if (p_action === 'summary') return Response.json(summary);
    assert.equal(p_action, 'public_details');
    return Response.json({external_paid_cents: 1000, note: 'Fixture'});
  }});
  async function read() {
    const response = await app.handle(new Request(origin + '/api/payments/summary', {
      method: 'POST', headers: {Origin: origin}, body: JSON.stringify({token}),
    }));
    assert.equal(response.status, 200);
    const result = await response.json();
    for (const key of ['gift_card_invoice_details', 'external_paid_cents', 'note']) {
      assert.equal(Object.hasOwn(result, key), false);
    }
    return result.paid_cents;
  }
  assert.equal(await read(), 1000);
  assert.equal(calls[1].rpc, 'payment_invoice_command');
  assert.deepEqual(calls[1].input, calls[0].input);
  summary.paid_cents = 9000;
  assert.equal(await read(), 10000);
  delete summary.gift_card_invoice_details;
  assert.equal(await read(), 9000);
  assert.deepEqual(calls.map(c => c.action), ['summary', 'public_details', 'summary', 'public_details', 'summary']);
});

test('the TEST billing schema accepts an invoice from the existing portal and delivers its verified amount due', async () => {
  const env = {get: name => ({...values, RVA_PAYMENTS_SUPABASE_ANON_KEY: 'fixture-public',
    RESEND_API_KEY: 'fixture-mail', REVITALIZED_EMAIL_FROM: 'test@example.invalid'})[name]};
  const id = '00000000-0000-0000-0000-000000000001';
  const drafts = [], mails = [];
  const app = paymentApp(env, {fetcher: async (url, options) => {
    if (url.endsWith('/auth/v1/user')) return Response.json({id, email_confirmed_at: '2026-12-01'});
    const body = JSON.parse(options.body);
    if (url === 'https://api.resend.com/emails') {
      mails.push(body);
      return Response.json({id});
    }
    const {p_action: action, p_data: data} = body;
    if (action === 'create') {
      drafts.push(data);
      return Response.json({id});
    }
    if (action === 'delivery_context') return Response.json({payer_email: email});
    if (action === 'claim_send') return Response.json({
      ...drafts[0], claim_id: id, payer_email: email, currency: 'CAD', amount_due_cents: 7500,
    });
    return Response.json({status: action});
  }});
  async function staff(action, body) {
    const res = await app.handle(new Request(origin + '/api/payments/staff-invoice-' + action, {
      method: 'POST', body: JSON.stringify(body), headers: {Origin: origin, Authorization: 'Bearer fixture'},
    }));
    assert.equal(res.status, 200);
    return res.json();
  }
  await staff('create', {contact_id: id, nonce: id, description: 'Test invoice', total_cents: 10000});
  assert.deepEqual(drafts[0].line_items, [{description: 'Test invoice', amount_cents: 10000}]);
  assert.match(drafts[0].due_date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal((await staff('send', {invoice_id: id})).status, 'sent');
  assert.equal(mails.length, 1);
  assert.deepEqual(mails[0].to, [email]);
  assert.match(mails[0].text, /Amount due: 75\.00 CAD/);
  assert.equal(mails[0].text.includes(origin + '/pay/'), true);
});
