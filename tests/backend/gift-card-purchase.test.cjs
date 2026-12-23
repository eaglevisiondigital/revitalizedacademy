'use strict';

const assert = require('node:assert/strict');
const {createHmac, randomUUID} = require('node:crypto');
const {test} = require('node:test');
const {Pool} = require('pg');
const {handleGiftPurchase} = require('../../netlify/functions/_shared/gift-purchase.mjs');
const {giftCodeHash, newGiftCode} = require('../../netlify/functions/_shared/gift-common.mjs');
const {giftCards} = require('../../netlify/functions/_shared/gift-cards.mjs');
const {nmiGateway} = require('../../netlify/functions/_shared/nmi.mjs');
const {nmiWebhook} = require('../../netlify/functions/_shared/nmi-webhook.mjs');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGHOST !== '127.0.0.1' || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE) {
  throw new Error('Isolated local database required');
}

const origin = 'https://deploy-preview-123--revitalizedacademy.netlify.app';
const details = {
  consent: true, amount_cents: 26700, currency: 'CAD',
  purchaser_name: 'Gift Giver', purchaser_email: 'giver@example.invalid',
  recipient_name: 'Test Recipient', recipient_email: 'recipient@example.invalid',
  recipient_message: 'Wishing you well!',
};
const fixture = {
  CONTEXT: 'deploy-preview', SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
  RVA_PAYMENTS_ORIGIN: origin, RVA_PAYMENTS_PREVIEW_ORIGIN: origin, DEPLOY_PRIME_URL: origin,
  RVA_PAYMENTS_SUPABASE_URL: 'https://ferlxtisjxdvkjkgkqiy.supabase.co',
  RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY: 'fixture-service-role',
  RVA_PAYMENTS_ENABLED: 'true', RVA_PAYMENTS_MODE: 'sandbox', RVA_PAYMENT_GATEWAY: 'nmi',
  RVA_PAYMENTS_SANDBOX_RECIPIENTS: details.purchaser_email + ',' + details.recipient_email,
  RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY: 'fixture-signing-key',
  RVA_NMI_SANDBOX_API_KEY: 'fixture-gateway-key', RVA_NMI_SANDBOX_TOKENIZATION_KEY: 'public-fixture',
  RVA_NMI_SANDBOX_CAD_PROCESSOR_ID: 'elavonemv', RVA_NMI_SANDBOX_USD_PROCESSOR_ID: 'fixture-usd',
  RESEND_API_KEY: 'fixture-mail', REVITALIZED_EMAIL_FROM: 'billing@example.invalid',
};
const env = {get: key => fixture[key]};

function transport(service) {
  const sales = [], mails = [];
  const plan = {};
  async function fetcher(url, options) {
    const rpc = fixture.RVA_PAYMENTS_SUPABASE_URL + '/rest/v1/rpc/';
    if (url === rpc + 'gift_card_purchase_command' || url === rpc + 'gift_card_command') {
      const {p_action, p_data} = JSON.parse(options.body);
      if (p_action === 'mail' && plan.dropAcknowledgment) return new Response(null, {status: 503});
      const sql = url === rpc + 'gift_card_command'
        ? 'select public.gift_card_command($1,$2) as result'
        : 'select public.gift_card_purchase_command($1,$2) as result';
      assert.equal(options.headers.Authorization, 'Bearer ' + fixture.RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY);
      assert.doesNotMatch(options.body, /"payment_token"|RVA-[A-Z2-9]{4}-/);
      try {
        const {rows: [row]} = await service.query(sql, [p_action, p_data]);
        return Response.json(row.result);
      } catch (error) {
        if (error.code !== 'P0001' && error.code !== '23505') throw error;
        return Response.json({message: error.message}, {status: 409});
      }
    }
    if (url === 'https://api.resend.com/emails') {
      const mail = {...JSON.parse(options.body), key: options.headers['Idempotency-Key']};
      mails.push(mail);
      if (mail.to[0] === plan.failRecipient) return new Response(null, {status: 503});
      return Response.json({id: randomUUID()});
    }
    const form = new URLSearchParams(options.body);
    if (form.get('currency') === 'CAD') {
      assert.equal(url, 'https://secure.nmi.com/api/transact.php');
      assert.equal(form.get('test_mode'), 'enabled');
    } else {
      assert.equal(url, 'https://sandbox.nmi.com/api/transact.php');
    }
    assert.equal(form.get('type'), 'sale');
    assert.equal(form.get('payment_token'), 'single-use-token');
    assert.equal(form.has('customer_vault'), false);
    const id = String(3000 + sales.length);
    const sale = {transaction_id: id, order_id: form.get('orderid'), currency: form.get('currency'),
      transaction_type: 'cc', features: {is_test_mode: true},
      action: {action_type: 'sale', amount: form.get('amount'), response_code: '100'}};
    sales.push(sale);
    if (plan.beforeReply) await plan.beforeReply(sale);
    if (plan.timeout) throw new Error('Simulated timeout after submission');
    const reply = plan.decline ? 'response=2&response_code=200' : 'response=1&response_code=100';
    return new Response(reply + '&type=sale&transactionid=' + id);
  }

  const webhook = nmiWebhook(env, {fetcher});
  async function submit(sale, {eventId = 'event-' + sale.transaction_id, signature = true, outcome = 'success'} = {}) {
    const body = JSON.stringify({event_id: eventId, event_type: 'transaction.sale.' + outcome, event_body: sale});
    const digest = createHmac('sha256', fixture.RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY).update('nonce.' + body).digest('hex');
    const response = await webhook(new Request(origin + '/api/payments/nmi-webhook', {
      method: 'POST', headers: {'Webhook-Signature': signature ? 't=nonce,s=' + digest : ''}, body,
    }));
    return response.status;
  }
  const call = (action, body, overrides = {}) => handleGiftPurchase(action, body, {env, fetcher, ...overrides});
  const begin = (data = details, options) => call('begin', data, options);
  const complete = (token, options) => call('complete', {token, consent: true, payment_token: 'single-use-token'}, options);
  const status = token => call('status', {token});
  async function api(action, body) {
    const response = await giftCards(new Request(origin + '/api/gift-cards/' + action, {
      method: 'POST', headers: {Origin: origin, 'Content-Type': 'application/json'}, body: JSON.stringify(body),
    }), {env, fetcher});
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    return response.json();
  }
  return {sales, mails, plan, call, begin, complete, status, submit, api};
}

test('gift checkout, verified NMI webhook, private ledger and email with mocked transport', async t => {
  const db = new Pool();
  const service = new Pool({options: '-c role=service_role'});
  const {sales, mails, plan, call, begin, complete, status, submit, api} = transport(service);
  const {rows: [config]} = await db.query('select enabled,provider_mode from private.payment_configuration');
  t.after(async () => {
    // The standalone payment runner may share its disposable DB with invoice tests.
    try {
      await db.query("delete from private.nmi_webhook_inbox where provider_mode='sandbox' and reference=any($1)",
        [sales.map(s => s.order_id)]);
      await db.query('update private.payment_configuration set enabled=$1,provider_mode=$2',
        [config.enabled,config.provider_mode]);
    } finally {
      await Promise.all([service.end(), db.end()]);
    }
  });
  const cardCount = async () => Number((await db.query(
    'select count(*) from private.gift_cards where order_id in (select id from private.gift_card_orders where reference=any($1))',
    [sales.map(s => s.order_id)])).rows[0].count);
  await db.query("update private.payment_configuration set enabled=true,provider_mode='sandbox'");

  await t.test('service-only RPC, strict input, origin mode, consent and recipient restrictions', async () => {
    for (const role of ['anon','authenticated']) {
      const {rows: [access]} = await db.query(`select
        has_function_privilege($1,'public.gift_card_purchase_command(text,jsonb)','execute') as execute,
        has_table_privilege($1,'private.gift_card_orders','select') as read`, [role]);
      assert.deepEqual(access, {execute: false, read: false});
    }
    for (const bad of [{amount_cents: 999}, {amount_cents: 100001}, {amount_cents: 1000.1}, {currency: 'GBP'},
      {recipient_message: 'x'.repeat(501)}, {recipient_email: 'other@example.invalid'}, {consent: false},
      {purchaser_email: 'other@example.invalid'}, {provider_mode: 'live'}, {ccnumber: 'forbidden'}]) {
      await assert.rejects(begin({...details, ...bad}));
    }
    for (const bad of [{CONTEXT: 'production'}, {RVA_PAYMENTS_MODE: 'live'}, {RVA_PAYMENT_GATEWAY: 'other'},
      {RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY: ''}, {RESEND_API_KEY: ''}]) {
      await assert.rejects(begin(details, {env: {get: key => bad[key] ?? fixture[key]}}));
    }
    assert.equal(sales.length, 0);
  });

  await t.test('only one CAD merchant TEST sale and no value until a matching signed webhook', async () => {
    const {token, ...form} = await begin();
    assert.deepEqual(form, {gateway: 'nmi', mode: 'sandbox', tokenizationKey: 'public-fixture'});
    await assert.rejects(call('complete', {token, consent: true, amount_cents: 1000, payment_token: 'single-use-token'}));
    await assert.rejects(call('complete', {token, consent: true, payment_token: '4111111111111111'}));
    assert.deepEqual(await Promise.all([complete(token), complete(token)]), [{status: 'pending'}, {status: 'pending'}]);
    assert.equal(sales.length, 1);
    const [sale] = sales;
    assert.equal(sale.action.amount, '267.00');
    assert.equal(await submit(sale, {signature: false}), 401);
    assert.equal(await submit({...sale, features: {is_test_mode: false}}), 400);
    assert.equal(await submit({...sale, transaction_id: null}), 400);
    assert.equal(await submit({...sale, transaction_id: '0'}), 400);
    assert.equal(await submit({...sale, order_id: 'gift-' + randomUUID()}), 503);
    assert.equal(await submit({...sale, action: {...sale.action, response_code: '200'}}), 400);
    for (const bad of [{currency: 'USD'}, {transaction_id: '77777'}, {action: {...sale.action, amount: '266.99'}}]) {
      assert.equal(await submit({...sale, ...bad}), 503);
    }
    assert.equal(await cardCount(), 0);
    assert.equal(mails.length, 0);

    // An overlapping webhook may receive a retry while the mail lease is active.
    const simultaneous = await Promise.all([submit(sale), submit(sale)]);
    assert.ok(simultaneous.includes(200) && simultaneous.every(code => [200, 503].includes(code)));
    assert.equal(await submit(sale, {eventId: 'another-id'}), 200);
    assert.deepEqual(await status(token), {status: 'issued'});
    assert.deepEqual(await complete(token), {status: 'issued'});
    assert.equal(sales.length, 1);
    assert.equal(await cardCount(), 1);
    assert.equal(mails.length, 2);
    const delivery = mails.find(m => m.to[0] === details.recipient_email);
    const receipt = mails.find(m => m.to[0] === details.purchaser_email);
    for (const mail of [delivery, receipt]) {
      assert.equal(mail.text, '');
      assert.match(mail.subject, /^TEST · ReVitalized Academy /);
      assert.match(mail.html, /revitalized-logo-dark-approved-v69\.png/);
      assert.match(mail.html, />TEST<\/div>/);
    }
    const [code] = delivery.html.match(/RVA-(?:[A-Z2-9]{4}-){3}[A-Z2-9]{4}/);
    assert.ok(delivery.html.includes(details.recipient_message));
    assert.ok(delivery.html.includes(origin + '/gift-card-balance.html'));
    assert.match(receipt.html, /CA\$267\.00/);
    assert.ok(!JSON.stringify(receipt).includes(code));
    assert.ok(!receipt.html.includes(details.recipient_message));
    const {rows: [row]} = await db.query(`select g.code_hash,g.code_last4,l.entry_type,l.amount_cents,l.balance_after_cents,
      l.actor,l.reference_id=o.id as linked,o.delivered,o.receipted
      from private.gift_cards g join private.gift_card_orders o on g.id=o.card_id
      join private.gift_card_ledger l on g.id=l.gift_card_id where o.reference=$1`, [sale.order_id]);
    assert.deepEqual(row, {code_hash: giftCodeHash(code), code_last4: code.slice(-4), entry_type: 'issue_purchase',
      amount_cents: 26700, balance_after_cents: 26700, actor: 'system/webhook', linked: true, delivered: true, receipted: true});
    const {rows: [balance]} = await service.query("select public.gift_card_command('balance',$1) as result",
      [{code_hash: giftCodeHash(code)}]);
    assert.deepEqual(balance.result, {balance_cents: 26700, currency: 'CAD', status: 'active'});
  });

  await t.test('abandoned and failed sales cannot issue, even on a contradictory success', async () => {
    await begin();
    const {token} = await begin();
    plan.decline = true;
    assert.deepEqual(await complete(token), {status: 'failed'});
    plan.decline = false;
    const sale = sales.at(-1);
    assert.equal(await submit({...sale, action: {...sale.action, response_code: '200'}}, {outcome: 'failure'}), 200);
    assert.equal(await submit(sale, {eventId: 'contradiction'}), 503);
    assert.equal(await cardCount(), 1);
    assert.equal(mails.length, 2);
  });

  await t.test('USD sandbox fixture, delayed approval after timeout, independent delivery retry', async () => {
    const sandbox = {nmiProviderFactory: nmiGateway};
    const {token} = await begin({...details, amount_cents: 1025, currency: 'USD'}, sandbox);
    plan.timeout = true;
    await assert.rejects(complete(token, sandbox), /provider_response_uncertain/);
    plan.timeout = false;
    assert.deepEqual(await status(token), {status: 'review'});
    const sale = sales.at(-1);
    assert.equal(sale.currency, 'USD');
    assert.equal(sale.action.amount, '10.25');
    assert.equal(await submit(sale, {eventId: 'another-id'}), 503);
    assert.equal(await submit(sale, {eventId: 'unknown-result', outcome: 'unknown'}), 200);
    assert.deepEqual(await status(token), {status: 'review'});
    assert.equal(await cardCount(), 1);
    plan.failRecipient = details.recipient_email;
    assert.equal(await submit(sale), 503);
    assert.equal(await cardCount(), 2);
    assert.deepEqual(await status(token), {status: 'issued'});
    plan.failRecipient = null;
    assert.equal(await submit(sale), 200);
    assert.equal(await submit(sale), 200);
    const attempts = mails.slice(2);
    const recipient = attempts.filter(mail => mail.to[0] === details.recipient_email);
    assert.equal(attempts.length, 3);
    assert.equal(recipient.length, 2);
    assert.deepEqual(recipient[0], recipient[1]);
    assert.match(recipient[1].html, /US\$10\.25/);
    assert.equal(await cardCount(), 2);
  });

  await t.test('a webhook arriving before the sale response also issues exactly once', async () => {
    const {token} = await begin();
    plan.beforeReply = async sale => { assert.equal(await submit(sale), 200); };
    assert.deepEqual(await complete(token), {status: 'issued'});
    assert.equal(await submit(sales.at(-1)), 200);
    assert.equal(await cardCount(), 3);
    assert.equal(mails.length, 7);
  });

  await t.test('a late webhook cannot undo staff resend or deliver the previous code', async () => {
    plan.beforeReply = null;
    const {token} = await api('begin', details);
    assert.deepEqual(await api('complete', {token, consent: true, payment_token: 'single-use-token'}), {status: 'pending'});
    const sale = sales.at(-1);
    plan.failRecipient = details.recipient_email;
    assert.equal(await submit(sale), 503);
    plan.failRecipient = null;
    assert.equal(mails.length, 9);
    const previous = mails.slice(-2).find(mail => mail.to[0] === details.recipient_email);
    const [oldCode] = previous.html.match(/RVA-(?:[A-Z2-9]{4}-){3}[A-Z2-9]{4}/);
    assert.deepEqual(await api('status', {token}), {status: 'issued'});
    const actor_id = randomUUID();
    await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [actor_id,actor_id+'@example.invalid']);
    await db.query(`insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope)
      values($1,'owner','active','complete','all')`, [actor_id]);
    await db.query("update public.staff_access set onboarding_status='complete' where user_id=$1", [actor_id]);
    for (const key of ['finance.view', 'finance.manage']) {
      await db.query(`insert into public.staff_permission_catalog(permission_key,label,category)
        values ($1,$1,'Finance') on conflict do nothing`, [key]);
      await db.query(`insert into public.staff_role_permission_defaults(role,permission_key,allowed)
        values ('owner',$1,true) on conflict (role,permission_key) do update set allowed=true`, [key]);
    }
    const {rows: [{card_id: id}]} = await db.query('select card_id from private.gift_card_orders where reference=$1',[sale.order_id]);
    const {code, code_hash, code_last4} = newGiftCode();
    const {rows: [{detail}]} = await service.query("select public.gift_card_command('detail',$1) as detail", [{id, actor_id}]);
    await service.query("select public.gift_card_command('resend',$1)", [
      {id, actor_id, code_hash, code_last4, expected_updated_at: detail.card.updated_at},
    ]);
    assert.equal(await submit(sale), 200);
    assert.equal(mails.length, 9);
    assert.equal(await cardCount(), 4);
    await assert.rejects(service.query("select public.gift_card_command('balance',$1)",
      [{code_hash: giftCodeHash(oldCode)}]), /gift_card_invalid/);
    assert.deepEqual(await api('balance', {code}), {currency: 'CAD', status: 'active', balance_cents: 26700});
  });

  await t.test('lost mail acknowledgment stays retryable and reuses idempotency keys after lease expiry', async () => {
    const {token} = await begin();
    await complete(token);
    const sale = sales.at(-1);
    plan.dropAcknowledgment = true;
    assert.equal(await submit(sale), 503);
    assert.deepEqual(await status(token), {status: 'issued'});
    const original = mails.slice(-2);
    plan.dropAcknowledgment = false;
    assert.equal(await submit(sale), 503);
    assert.equal(mails.length, 11);
    await db.query(`update private.gift_card_orders set mail_claimed_at=now()-interval '2 minutes'
      where reference=$1`, [sale.order_id]);
    assert.equal(await submit(sale), 200);
    assert.deepEqual(mails.slice(-2), original);
    assert.equal(await submit(sale), 200);
    assert.equal(mails.length, 13);
    assert.equal(await cardCount(), 5);
  });
});
