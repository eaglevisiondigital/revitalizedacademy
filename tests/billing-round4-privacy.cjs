const assert = require('node:assert/strict');
const {randomUUID, createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {test} = require('node:test');
const {JSDOM} = require('jsdom');
const scope = require('../config/nmi-billing-preview.json');

const read = file => readFileSync(file, 'utf8');
const providers = /\b(?:NMI|Stripe|PayPal|Square|Authorize\.Net|integrated processor|payment provider|gateway)\b/i;
const tick = () => new Promise(resolve => setImmediate(resolve));

test('staff billing instructions, receipts and manual history keep payment providers private', async t => {
  for (const file of ['billing', 'clients']) {
    assert.doesNotMatch(read('portal/help-seeds/' + file + '.json'), providers);
  }
  const member = read('member/member110.js');
  assert.doesNotMatch(member, /\brow\.provider\b/);

  const {window} = new JSDOM(read('portal/index.html'), {runScripts: 'outside-only'});
  t.after(() => window.close());
  const {document} = window;
  const el = name => document.getElementById(name);
  const writes = [];
  const data = {
    payment_records: ['integrated_processor', 'paypal', 'cash'].map(payment_method => ({
      id: randomUUID(), payment_method, amount_cents: 100, currency: 'CAD', status: 'recorded',
    })),
    admin_manual_override_history: [{action: 'payment_recorded', completion_method: 'paypal', reason: 'Receipt'}],
    program_catalog: [],
  };
  window.RA_JOURNEY = {
    getJourney: () => ({journey_id: 'journey'}),
    getSteps: () => [{id: 'step', step_key: 'payment_agreement'}],
  };
  window.RA_PORTAL = {
    hasPermission: key => key === 'finance.manage',
    formatDate: () => '', titleCase: key => key.replaceAll('_', ' '),
    authClient: {
      async rpc() { return {data: {amount_cents: 100, currency: 'CAD'}}; },
      functions: {async invoke(name, {body}) {
        assert.equal(name, 'journey-override');
        if (body.action === 'get_capabilities') {
          return {data: {ok: true, role: 'admin', permissions: {'finance.record_payment': true, 'finance.reverse_payment': true}}};
        }
        writes.push(body);
        return {data: {ok: true}};
      }},
      from(table) {
        const chain = {then: resolve => resolve({data: data[table]})};
        for (const method of ['select', 'eq', 'neq', 'or', 'order', 'limit']) chain[method] = () => chain;
        return chain;
      },
    },
  };
  window.eval(read('portal/portal-overrides.js'));
  document.dispatchEvent(new window.CustomEvent('ra:open-override', {detail: {step_id: 'step'}}));
  await tick();
  const form = el('override-payment-form');
  assert.equal(el('override-payment-provider'), null);
  assert.doesNotMatch(el('override-modal').textContent, providers);
  assert.match(form.textContent, /already received outside/);
  assert.equal(el('override-payment-history').querySelectorAll('button').length, 2);
  el('override-payment-method').value = 'cash';
  el('override-reason').value = 'Payment received';
  el('override-record-payment').click();
  el('override-record-payment').click();
  await tick();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].action, 'record_payment');
  assert.equal(writes[0].payment_method, 'cash');
  assert.equal(Object.hasOwn(writes[0], 'provider'), false);
  assert.match(el('override-payment-status').textContent, /External payment recorded.*No card was charged/);
});

async function prepareStaffCheckout(t, {alias, request, auth, contact, line}) {
  const {window} = new JSDOM(read('portal/index.html'), {runScripts: 'outside-only', url: alias + '/portal/'});
  t.after(() => window.close());
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; };
  window.RA_PORTAL = {authClient: {auth}, hasPermission: key => key === 'finance.manage'};
  window.fetch = request;
  window.eval(read('portal/portal-invoices.js'));
  const {document} = window;
  document.dispatchEvent(new window.CustomEvent('ra:contact-opened', {detail: {contact: {id: contact}}}));
  document.getElementById('invoice-one-off').click();
  const form = document.querySelector('dialog.invoice-dialog form');
  form.elements.description.value = line.description;
  form.elements.amount.value = (line.amount_cents / 100).toFixed(2);
  form.elements.collection.value = 'checkout';
  form.elements.collection.dispatchEvent(new window.Event('change'));
  form.requestSubmit();
  const link = () => document.querySelector('dialog.invoice-dialog a.invoice-checkout');
  for (let i = 0; i < 100 && !link(); i++) await tick();
  assert.ok(link(), document.getElementById('invoices-status').textContent);
  return link().href;
}

// Exercise the PR's actual browser and Function entry points. All I/O, including
// tokenization, is synthetic. No real card, e-mail, or transaction is involved.
for (const {flow, invoice, staff, review = scope.review} of [
  {flow: 'the direct enrollment link', invoice: false},
  {flow: 'the acceptance enrollment link', invoice: false, review: scope.acceptance.review},
  {flow: 'the invoice payment link', invoice: true},
  {flow: 'the acceptance invoice payment link', invoice: true, review: scope.acceptance.review},
  {flow: 'a signed-in staff one-off checkout', invoice: true, staff: true},
]) test(
  'sandbox preview checkout through ' + flow,
  async t => {
    const {default: payments, config} = await import('../netlify/nmi-billing-preview-functions/payments.mts');
    const alias = 'https://deploy-preview-' + review + '--' + scope.host;
    const database = 'https://' + scope.projectRef + '.supabase.co';
    const context = {site: {id: scope.siteId}, deploy: {id: 'f'.repeat(24), context: 'deploy-preview', published: false}};
    const payer = 'checkout@example.invalid';
    const actor = randomUUID();
    const contact = randomUUID();
    const invoiceId = randomUUID();
    const auth = {getSession: async () => ({data: {session: {user: {id: actor}, access_token: 'staff-fixture'}}})};
    const runtime = {
      RVA_BILLING_PREVIEW_REVIEW_ID: scope.review, RVA_PAYMENTS_PREVIEW_ORIGINS: alias,
      RVA_BILLING_PREVIEW_SUPABASE_URL: database, RVA_BILLING_PREVIEW_RECIPIENTS: payer,
      RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY: 'sb_publishable_fixture', RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_fixture',
      RVA_PAYMENTS_MODE: 'sandbox', RVA_PAYMENTS_ENABLED: 'true', RVA_PAYMENT_GATEWAY: 'nmi',
      RVA_NMI_SANDBOX_MERCHANT_ID: '1376550',
      RVA_BILLING_NMI_SANDBOX_APPROVED: 'true', RVA_NMI_SANDBOX_API_KEY: 'fixture-private',
      RVA_NMI_SANDBOX_TOKENIZATION_KEY: 'fixture-public', RVA_NMI_SANDBOX_CAD_PROCESSOR_ID: 'fixture-cad',
      RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY: 'fixture-signature',
      ...(!staff && {RVA_BILLING_PREVIEW_RESEND_API_KEY: 'fixture-email', RVA_BILLING_PREVIEW_RESEND_FROM: 'staff@example.invalid'}),
    };
    const prior = globalThis.Netlify;
    globalThis.Netlify = {env: {get: name => runtime[name]}};
    t.after(() => { globalThis.Netlify = prior; });
    t.mock.method(console, 'info', () => {});

    const amount = invoice ? 8900 : 9900;
    const line_items = [{description: 'Test service', amount_cents: amount}];
    const link = {
      product: invoice ? 'custom' : 'program_plan', plan: invoice ? 'one_time' : 'monthly',
      description: line_items[0].description, currency: 'CAD', merchant_route: 'CA_NMI', provider_mode: 'sandbox',
      monthly_amount_cents: invoice ? null : amount, contract_total_cents: invoice ? amount : null,
      recurring_state: 'not_started', scheduled_cents: amount,
    };
    const quote = {...link, payer_email: payer, country: 'CA', region: 'ON', amount_cents: amount,
      ...(invoice && {invoice_expected_amount: amount})};
    const outcomes = [], sales = [], emails = [], claims = [];
    let linkHash, checkoutHash;
    const staffAccess = [];
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      if (url === 'https://sandbox.nmi.com/api/transact.php') {
        sales.push(Object.fromEntries(options.body));
        return new Response('response=1&response_code=100&type=sale&transactionid=1234&customer_vault_id=fake-vault');
      }
      if (url === 'https://sandbox.nmi.com/api/query.php') return new Response('<transaction_id>1234</transaction_id><currency>CAD</currency>');
      if (url === 'https://api.resend.com/emails') {
        emails.push(JSON.parse(options.body));
        return Response.json({id: 'mock-email'});
      }
      if (url === database + '/auth/v1/user') {
        assert.equal(new Headers(options.headers).get('authorization'), 'Bearer staff-fixture');
        return Response.json({id: actor, email: 'staff@example.invalid', email_confirmed_at: '2026-12-01'});
      }
      assert.ok(url.startsWith(database + '/rest/v1/rpc/'));
      const {p_action: action, p_data: data, p_token_hash} = JSON.parse(options.body);
      if (url.endsWith('/staff_create_enrollment_payment_request')) {
        assert.equal(data.actor_id, actor);
        assert.equal(data.gateway, 'nmi');
        linkHash = p_token_hash;
        return Response.json(randomUUID());
      }
      if (action === 'list') return Response.json([]);
      if (action === 'one_off') {
        assert.equal(data.actor_id, actor);
        assert.equal(data.contact_id, contact);
        assert.deepEqual(data.line_items, line_items);
        return Response.json({id: invoiceId, contact_id: contact, kind: 'one_off', currency: 'CAD',
          description: link.description, total_cents: amount, can_checkout: true, status: 'draft'});
      }
      if (action === 'checkout_context') {
        assert.deepEqual(data, {actor_id: actor, invoice_id: invoiceId});
        return Response.json({payer_email: payer});
      }
      if (action === 'checkout') {
        assert.equal(data.actor_id, actor);
        assert.equal(data.provider_mode, 'sandbox');
        assert.equal(data.payer_email, payer);
        checkoutHash = data.checkout_hash;
        linkHash = data.token_hash;
        return Response.json({id: invoiceId});
      }
      if (action === 'staff_checkout_access') {
        if (data.actor_id !== actor || data.checkout_hash !== checkoutHash) {
          return Response.json({message: 'link_unavailable'}, {status: 403});
        }
        staffAccess.push(data);
        return Response.json({token_hash: linkHash});
      }
      if (action === 'delivery_context') return Response.json({payer_email: payer});
      if (action === 'claim_send') {
        linkHash = data.token_hash;
        return Response.json({claim_id: randomUUID(), line_items, amount_due_cents: amount, payer_email: payer});
      }
      if (action === 'sent') return Response.json({status: 'sent'});
      if (action === 'receipt_claim') return Response.json(null);
      if (action === 'outcome') {
        outcomes.push(data);
        return Response.json({status: 'succeeded'});
      }
      if (data.token_hash !== linkHash) return Response.json({message: 'link_unavailable'}, {status: 403});
      // The session authorizes staff access, but must never be treated as the payer.
      assert.equal(data.actor_id, undefined);
      assert.equal(data.actor_email, undefined);
      if (action === 'public_details') return Response.json({line_items, external_paid_cents: 0});
      if (action === 'summary') {
        const status = outcomes.length ? 'paid' : 'pending';
        return Response.json({...link, status, paid_cents: outcomes.length ? amount : 0,
          schedule: [{number: 1, status, amount_cents: amount, due_at: '2026-01-01T00:00:00Z'}]});
      }
      if (action === 'context') return Response.json(quote);
      assert.equal(action, 'claim');
      claims.push(data);
      return Response.json({...quote, attempt: {reference: 'test-sale', amount_cents: amount, currency: 'CAD', provider_mode: 'sandbox'}});
    });
    function request(path, init) {
      assert.ok(config.path.includes(path));
      return payments(new Request(alias + path, {...init, headers: {...init.headers, origin: alias}}), context);
    }
    let url;
    if (staff) {
      url = await prepareStaffCheckout(t, {alias, request, auth, contact, line: line_items[0]});
      assert.equal(new URL(url).search, '?staff_checkout=1');
      const token = new URL(url).pathname.split('/').at(-1);
      assert.equal(createHash('sha256').update(token).digest('hex'), checkoutHash);
      assert.notEqual(checkoutHash, linkHash);
      assert.match(linkHash, /^[0-9a-f]{64}$/);
      const refresh = (body, signedIn = true) => request('/api/payments/refresh', {
        method: 'POST', headers: signedIn ? {Authorization: 'Bearer staff-fixture'} : {}, body: JSON.stringify(body),
      });
      const reference = {token, staff_checkout: true};
      assert.equal((await refresh(reference, false)).status, 401);
      assert.equal((await refresh({token}, false)).status, 403);
      assert.equal((await refresh({...reference, token: 'x'.repeat(43)})).status, 403);
      runtime.RVA_BILLING_NMI_SANDBOX_APPROVED = 'false';
      assert.equal((await refresh(reference)).status, 503);
      runtime.RVA_BILLING_NMI_SANDBOX_APPROVED = 'true';
      assert.deepEqual(staffAccess, []);
      assert.deepEqual(sales, []);
    } else {
      const issued = await request('/api/payments/' + (invoice ? 'staff-invoice-send' : 'staff-create'), {
        method: 'POST', headers: {Authorization: 'Bearer staff-fixture'},
        body: JSON.stringify(invoice ? {invoice_id: invoiceId} : {
          product: 'program_plan', plan: 'monthly', plan_code: 'holistic_foundations_3_month',
          country: 'CA', currency: 'CAD', total_cents: amount, nonce: randomUUID(),
          activation_id: randomUUID(), contact_id: contact,
          schedule: [{amount_cents: amount, due_at: new Date().toISOString()}],
        }),
      });
      assert.equal(issued.status, 200);
      url = invoice ? emails[0].html.match(/https:\/\/\S+\/pay\/[\w-]{43}/)[0] : (await issued.json()).url;
      assert.equal(createHash('sha256').update(url.split('/').at(-1)).digest('hex'), linkHash);
    }
    assert.equal(emails.length, invoice && !staff ? 1 : 0);
    assert.equal(new URL(url).origin, alias);

    const {window} = new JSDOM(read('pay/index.html'), {runScripts: 'outside-only', url});
    t.after(() => window.close());
    const el = id => window.document.getElementById(id);
    const cardScript = () => window.document.querySelector('script[data-tokenization-key]');
    let fields;
    window.RVA_ENV = {paymentMode: 'synthetic'};
    window.fetch = request;
    if (staff) {
      window.RVA_PUBLIC_CONFIG = {supabaseUrl: database, supabaseKey: runtime.RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY};
      window.supabase = {createClient: () => ({auth})};
    }
    window.CollectJS = {
      configure(config) { fields = config; fields.fieldsAvailableCallback(); },
      startPaymentRequest() { fields.callback({token: 'card-token-fixture'}); },
    };
    window.eval(read('pay/nmi-card.js'));
    window.eval(read('pay/payment.js'));
    const wait = async predicate => {
      for (let i = 0; i < 100 && !predicate(); i++) await tick();
      assert.ok(predicate(), el('payment-status').textContent);
    };
    await wait(() => !el('payment-details').hidden);
    assert.equal(el('payment-invoice-items').hidden, !invoice);
    assert.equal(el('payment-recurring-consent').hidden, invoice);
    if (staff) assert.match(el('payment-consent-text').textContent, /payer’s authorization.*89\.00 CAD/);
    el('consent').click();
    if (!invoice) el('recurring-consent').click();
    el('payment-begin').click();
    await wait(cardScript);
    assert.equal(cardScript().src, 'https://sandbox.nmi.com/token/Collect.js');
    cardScript().dispatchEvent(new window.Event('load'));
    await wait(() => fields && !el('payment-begin').disabled);
    assert.doesNotMatch(window.document.body.textContent, providers);
    el('payment-card-entry').querySelector('button').click();
    await wait(() => el('payment-begin').hidden);
    if (review === scope.acceptance.review && !staff) {
      // This deliberately unpinned client still tries to complete. A public
      // link must not be able to make the server submit on the protected review.
      assert.match(el('payment-status').textContent, /not available/i);
      assert.deepEqual(claims, []);
      assert.deepEqual(outcomes, []);
      assert.deepEqual(sales, []);
      return;
    }
    assert.match(el('payment-status').textContent, /received/i);
    assert.equal(claims.length, 1);
    assert.equal(claims[0].recurring_consent, !invoice);
    if (staff) {
      assert.equal(staffAccess.length, 3, 'check staff access for initial load, quote and charge');
      assert.equal(claims[0].invoice_amount_cents, amount);
      assert.equal(emails.length, 0);
    }
    assert.equal(sales.length, 1);
    assert.equal(sales[0].security_key, runtime.RVA_NMI_SANDBOX_API_KEY);
    assert.equal(sales[0].processor_id, review === scope.acceptance.review ? 'ccprocessora' : 'fixture-cad');
    assert.equal(sales[0].payment_token, 'card-token-fixture');
    assert.equal(sales[0].amount, invoice ? '89.00' : '99.00');
    assert.equal(sales[0].customer_vault, invoice ? undefined : 'add_customer');
    assert.deepEqual(outcomes.map(row => [row.status, row.provider_mode, row.amount_cents]), [['paid', 'sandbox', amount]]);
  });
