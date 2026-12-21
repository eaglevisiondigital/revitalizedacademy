const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {JSDOM} = require('jsdom');

const tick = () => new Promise(resolve => setImmediate(resolve));
const html = readFileSync('portal/index.html', 'utf8');
const script = readFileSync('portal/portal-invoices.js', 'utf8');
const origin = 'https://billing.example.invalid';
const checkout = origin + '/pay/' + 'x'.repeat(43) + '?staff_checkout=1';
const client = {id: 'client', first_name: 'Test', last_name: 'Client', email: 'client@example.invalid'};

function fixture(t, {billingPreview = false} = {}) {
  const {window} = new JSDOM(html, {runScripts: 'outside-only', url: origin + '/portal/#invoices'});
  t.after(() => window.close());
  const {document} = window;
  const el = id => document.getElementById(id);
  const dialog = () => document.querySelector('dialog.invoice-dialog form');
  const event = (name, detail) => document.dispatchEvent(new window.CustomEvent(name, {detail}));
  const change = (input, value, name = 'change') => {
    input.value = value;
    input.dispatchEvent(new window.Event(name));
  };
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; };
  document.body.dataset.raWorkspace = 'invoices';
  const state = {invoice: null, writes: [], permissions: new Set(['finance.manage', 'crm.manage']), url: checkout, checkout: 'test'};
  const session = {userId: 'staff'};
  window.RA_PORTAL = {
    captureStaffSession: () => session,
    isStaffSessionCurrent: value => value === session,
    hasPermission: key => state.permissions.has(key),
    authClient: {
      auth: {getSession: async () => ({data: {session: {user: {id: 'staff'}, access_token: 'staff-session'}}})},
      from(table) {
        assert.equal(table, 'admin_people_directory');
        const query = {select: () => query, or: () => query, order: () => query, limit: async () => ({data: [client]})};
        return query;
      },
    },
  };
  const response = data => ({ok: true, json: async () => structuredClone(data)});
  window.fetch = async (path, options) => {
    assert.equal(options.headers.Authorization, 'Bearer staff-session');
    const action = path.split('/').pop();
    const body = JSON.parse(options.body);
    const rows = state.invoice && (!body.contact_id || state.invoice.contact_id === body.contact_id) ? [state.invoice] : [];
    if (action === 'staff-invoice-global-list') return response({invoices: rows, has_more: false});
    if (action === 'staff-invoice-list') return response(rows);
    state.writes.push({action, body});
    if (['staff-invoice-one-off', 'staff-invoice-create', 'staff-invoice-series-create'].includes(action)) {
      const oneOff = action === 'staff-invoice-one-off';
      state.invoice = {
        id: 'invoice', contact_id: body.contact_id || 'new', client_name: body.payer ? 'New Client' : 'Test Client',
        kind: oneOff ? 'one_off' : 'generic', description: body.description || body.line_items[0].description,
        status: 'draft', can_send: true, can_checkout: oneOff, currency: 'CAD',
        total_cents: body.amount_cents || body.line_items.reduce((sum, row) => sum + row.amount_cents, 0),
      };
      if (action === 'staff-invoice-series-create') {
        state.invoice.series = {
          cycle: 1, interval_months: body.interval_months, latest: true, active: true, can_generate: true,
          next_due_date: '2027-03-17',
        };
      }
      await state.hold;
    } else if (action === 'staff-invoice-series-stop') {
      state.invoice.series.active = false;
    } else if (action === 'staff-invoice-send') {
      if (state.failDelivery) return {ok: false, json: async () => ({error: 'invoice_email_unavailable'})};
      Object.assign(state.invoice, {status: 'sent', sent_at: '2026-12-14', delivery_method: 'email', can_send: false});
    } else if (action === 'staff-invoice-checkout') {
      Object.assign(state.invoice, {status: 'sent', sent_at: '2026-12-14', delivery_method: 'checkout', can_send: false});
      return response({url: state.url, checkout: state.checkout});
    } else if (action === 'staff-nmi-reverse') {
      if (state.reversal) return state.reversal;
      Object.assign(state.invoice, {attempt_id: null, reversals: [{purpose: 'refund', status: 'review', reason: body.reason, amount_cents: 2100}]});
      return {ok: false, json: async () => ({error: 'provider_response_uncertain'})};
    }
    return response(state.invoice);
  };
  if (billingPreview) {
    window.RVA_PUBLIC_CONFIG = {managedBillingOnly: true};
    window.RVA_ENV = {paymentMode: 'synthetic'};
  }
  window.eval(script);
  event('ra:permissions-loaded');
  return {el, dialog, event, change, state, window};
}

test('central invoice creation chooses a client at submission and preserves the exact line items and due date', async t => {
  const {el, dialog, change, state} = fixture(t);
  assert.doesNotMatch(el('global-invoices-panel').textContent, /New recurring series/);
  el('global-invoice-create').click();
  const form = dialog();
  const fields = form.elements;
  change(fields.client_search, 'Test Client', 'input');
  await new Promise(resolve => setTimeout(resolve, 250));
  fields.client_id.value = client.id;
  fields.description.value = 'Consultation';
  fields.line_amount.value = '52.70';
  form.querySelector('[data-add-item]').click();
  fields.description[1].value = 'Materials';
  fields.line_amount[1].value = '10.01';
  fields.due_date.value = '2027-01-18';
  form.requestSubmit();
  await tick();
  const [{action, body}] = state.writes;
  assert.equal(action, 'staff-invoice-create');
  assert.equal(body.contact_id, client.id);
  assert.equal(body.due_date, '2027-01-18');
  assert.deepEqual(body.line_items, [{description: 'Consultation', amount_cents: 5270}, {description: 'Materials', amount_cents: 1001}]);
  const row = el('global-invoices-list');
  assert.match(row.textContent, /62\.71/);
  row.querySelector('button').click();
  await tick();
  assert.equal(state.writes[1].action, 'staff-invoice-send');
  assert.match(el('global-invoices-status').textContent, /Invoice sent/);
});

test('client one-off uses the opened record, validates cents and retries a failed email on the same invoice', async t => {
  const {el, dialog, event, state} = fixture(t);
  event('ra:contact-opened', {contact: client});
  el('invoice-one-off').click();
  const form = dialog();
  assert.match(form.textContent, /Test Client/);
  assert.equal(form.elements.client_id, undefined);
  assert.equal(form.elements.payer_type, undefined);
  form.elements.description.value = '  One-time consult  ';
  form.elements.amount.value = '21.009';
  form.requestSubmit();
  await tick();
  assert.equal(state.writes.length, 0);
  assert.match(form.querySelector('[data-status]').textContent, /two decimal places/);
  state.failDelivery = true;
  form.elements.amount.value = '21,09';
  form.requestSubmit();
  form.requestSubmit();
  await tick();
  const {nonce} = state.writes[0].body;
  assert.match(nonce, /^[a-f0-9-]{36}$/);
  assert.deepEqual(state.writes, [
    {action: 'staff-invoice-one-off', body: {contact_id: client.id, description: 'One-time consult', amount_cents: 2109, nonce}},
    {action: 'staff-invoice-send', body: {invoice_id: 'invoice'}},
  ]);
  assert.match(el('invoices-status').textContent, /invoice saved.*delivery could not be confirmed/);
  state.failDelivery = false;
  el('invoices-list').querySelector('button').click();
  await tick();
  assert.deepEqual(state.writes[2], state.writes[1]);
  assert.match(el('invoices-status').textContent, /Payment link sent/);
  assert.match(el('invoices-list').textContent, /One-time consult.*Awaiting payment/);
});

test('new payer card checkout opens only the platform checkout and refreshes both ledgers with payment history', async t => {
  const {el, dialog, event, change, state} = fixture(t);
  el('global-invoice-one-off').click();
  const form = dialog();
  const fields = form.elements;
  change(fields.payer_type, 'new');
  fields.first_name.value = 'New';
  fields.last_name.value = 'Client';
  fields.email.value = 'new@example.invalid';
  fields.description.value = 'Supplies <test>';
  fields.amount.value = '42';
  change(fields.collection, 'checkout');
  assert.match(form.querySelector('[type=submit]').textContent, /Prepare checkout/);
  form.requestSubmit();
  await tick();
  assert.deepEqual(state.writes.map(entry => entry.action), ['staff-invoice-one-off', 'staff-invoice-checkout']);
  assert.deepEqual(state.writes[0].body.payer, {first_name: 'New', last_name: 'Client', email: 'new@example.invalid'});
  assert.equal(state.writes[0].body.contact_id, undefined);
  const link = dialog().querySelector('a');
  assert.equal(link.href, checkout);
  assert.match(link.textContent, /TEST/);
  assert.equal(link.target, '_blank');
  assert.equal(link.rel, 'noopener noreferrer');
  assert.equal(dialog().querySelector('input, test'), null);
  assert.match(dialog().textContent, /New Client.*Supplies <test>.*42/);
  assert.match(el('global-invoices-list').textContent, /Awaiting payment/);
  Object.assign(state.invoice, {
    status: 'paid', can_checkout: false, ledger_paid_cents: 4200,
    payments: [{method: 'card', amount_cents: 4200, received_at: '2026-12-14'}],
  });
  dialog().requestSubmit();
  event('ra:contact-opened', {contact: {id: 'new'}});
  await tick();
  assert.equal(dialog(), null);
  for (const list of [el('invoices-list'), el('global-invoices-list')]) {
    assert.match(list.textContent, /Supplies <test>/);
    assert.match(list.textContent, /Card payment/);
    assert.match(list.textContent, /Paid/);
    assert.doesNotMatch(list.textContent, /Sent|Prepare checkout/);
    assert.equal(list.querySelector('test'), null);
  }
  Object.assign(state.invoice, {
    kind: 'subscription', payments: [{method: 'external', amount_cents: 4200, received_date: '2026-12-14', method_note: 'E-transfer'}],
  });
  event('ra:billing-subscription-saved');
  await tick();
  assert.match(el('invoices-list').textContent, /External payment.*E-transfer/);
  assert.doesNotMatch(el('global-invoices-list').textContent, /Card payment/);
});

test('invoice checkout needs a fresh TEST check on the same contact before link creation', async t => {
  const {el, dialog, event, state, window} = fixture(t);
  window.RVA_PUBLIC_CONFIG = {managedBillingOnly: true, paymentMode: 'synthetic'};
  state.invoice = {
    id: 'invoice', contact_id: client.id, kind: 'one_off', status: 'draft',
    description: 'Supplies', currency: 'CAD', total_cents: 4200, can_send: false, can_checkout: true,
  };
  event('ra:contact-opened', {contact: client});
  await tick();
  assert.equal(el('invoices-list').querySelector('button').textContent, 'TEST · Prepare checkout');
  const prepare = () => el('invoices-list').querySelector('button').click();
  prepare();
  await tick();
  assert.match(el('invoices-status').textContent, /TEST mode could not be verified/);
  assert.equal(dialog(), null);
  let finish;
  window.RA_PORTAL.staffCheckoutIsTest = async id => {
    assert.equal(id, client.id);
    return new Promise(resolve => { finish = resolve; });
  };
  prepare();
  assert.equal(dialog(), null);
  event('ra:contact-opened', {contact: {id: 'other'}});
  finish(true);
  await tick();
  assert.deepEqual(state.writes, []);
  assert.equal(dialog(), null);
  event('ra:contact-opened', {contact: client});
  await tick();
  prepare();
  finish(true);
  await tick();
  assert.deepEqual(state.writes, [{action: 'staff-invoice-checkout', body: {invoice_id: 'invoice'}}]);
  const link = dialog().querySelector('a');
  assert.equal(link.href, checkout);
  assert.match(link.textContent, /TEST/);
  dialog().querySelector('[data-close]').click();
  for (const mode of ['live', undefined]) {
    state.checkout = mode;
    prepare();
    finish(true);
    await tick();
    assert.equal(dialog(), null);
    assert.match(el('invoices-status').textContent, /TEST mode could not be verified/);
  }
});

test('both staff invoice lists keep simulated receipts read-only despite conflicting action flags', async t => {
  const {el, event, state} = fixture(t, {billingPreview: true});
  state.invoice = {
    id: 'invoice', contact_id: client.id, kind: 'subscription', status: 'paid',
    description: 'Monthly plan', currency: 'CAD', total_cents: 9900, ledger_paid_cents: 9900,
    payments: [{method: 'simulation', amount_cents: 9900, received_at: '2026-12-20'}], can_refund: false,
  };
  event('ra:contact-opened', {contact: client});
  event('ra:workspace-changed');
  await tick();
  function checkSimulation() {
    for (const list of [el('invoices-list'), el('global-invoices-list')]) {
      assert.match(list.textContent, /TEST simulation.*99\.00/);
      assert.doesNotMatch(list.textContent, /card payment|refund|void|manage billing/i);
      assert.equal(list.querySelector('.invoice-actions button'), null);
    }
  }
  checkSimulation();
  Object.assign(state.invoice, {attempt_id: 'stale', can_refund: true, can_reverse_void: true, can_void: true});
  event('ra:billing-subscription-saved');
  await tick();
  checkSimulation();
  assert.deepEqual(state.writes, []);
});

test('plan refund instructions respect explicit ineligibility and keep the ordinary card workflow', async t => {
  const {el, event, state} = fixture(t);
  state.invoice = {
    id: 'invoice', contact_id: client.id, kind: 'subscription', status: 'paid',
    description: 'Monthly plan', currency: 'CAD', total_cents: 9900, ledger_paid_cents: 9900,
    payments: [{method: 'card', amount_cents: 9900, received_at: '2026-12-20'}],
  };
  event('ra:contact-opened', {contact: client});
  await tick();
  assert.match(el('invoices-list').textContent, /To refund a plan charge, open Manage Billing/);
  state.invoice.can_refund = false;
  event('ra:billing-subscription-saved');
  await tick();
  assert.match(el('invoices-list').textContent, /Card payment/);
  assert.doesNotMatch(el('invoices-list').textContent, /refund|manage billing/i);
  assert.deepEqual(state.writes, []);
});

test('both staff invoice lists show past enrollment cycles without adding payment actions', async t => {
  const {el, event, state} = fixture(t);
  state.invoice = {
    id: 'invoice', contact_id: client.id, kind: 'enrollment', status: 'paid',
    description: 'Monthly plan', currency: 'CAD', total_cents: 26700, ledger_paid_cents: 26700,
    renewal_invoices: [
      {cycle: 2, paid_at: '2026-12-16', currency: 'CAD', total_cents: 8900, ledger_paid_cents: 0, status: 'refunded'},
    ],
  };
  event('ra:contact-opened', {contact: client});
  event('ra:workspace-changed');
  await tick();
  for (const list of [el('invoices-list'), el('global-invoices-list')]) {
    assert.match(list.textContent, /Renewal invoices \(1\).*Cycle 2.*89\.00.*Refunded.*Net paid.*0\.00/);
    assert.equal(list.querySelector('details button'), null);
  }
});

test('new payer needs CRM access, unauthorized checkout URLs are withheld and finance reset removes staff actions', async t => {
  const {el, dialog, event, change, state} = fixture(t);
  state.permissions.delete('crm.manage');
  el('global-invoice-one-off').click();
  assert.equal(dialog().elements.payer_type, undefined);
  dialog().querySelector('[data-close]').click();
  event('ra:contact-opened', {contact: client});
  el('invoice-one-off').click();
  dialog().elements.description.value = 'Supplies';
  dialog().elements.amount.value = '42';
  change(dialog().elements.collection, 'checkout');
  state.url = checkout.replace(origin, 'https://other.example.invalid');
  dialog().requestSubmit();
  await tick();
  assert.equal(dialog(), null);
  assert.match(el('invoices-status').textContent, /unavailable/);
  assert.equal(el('invoices-list').querySelector('a'), null);
  state.permissions.clear();
  event('ra:permissions-loaded');
  assert.equal(el('invoices-list').textContent, '');
  assert.equal(el('global-invoices-list').textContent, '');
  el('invoice-one-off').click();
  el('global-invoice-one-off').click();
  assert.equal(dialog(), null);
});

test('changing clients during one-off creation prevents delivery or checkout from a stale form', async t => {
  const {el, dialog, event, state} = fixture(t);
  event('ra:contact-opened', {contact: client});
  let resolve;
  state.hold = new Promise(done => { resolve = done; });
  el('invoice-one-off').click();
  dialog().elements.description.value = 'Consultation';
  dialog().elements.amount.value = '42';
  dialog().requestSubmit();
  await tick();
  event('ra:contact-opened', {contact: {id: 'other'}});
  resolve();
  await tick();
  assert.deepEqual(state.writes.map(entry => entry.action), ['staff-invoice-one-off']);
  assert.equal(dialog(), null);
  assert.equal(el('invoices-list').textContent, '');
});

test('refund confirms only the card portion and refreshes an uncertain reversal without offering a second refund', async t => {
  const {el, dialog, event, state} = fixture(t);
  state.invoice = {
    id: 'invoice', contact_id: client.id, client_name: 'Test Client', kind: 'one_off', status: 'paid',
    description: 'Supplies', currency: 'CAD', total_cents: 4200, ledger_paid_cents: 4200, attempt_id: 'sale',
    payments: [{method: 'card', amount_cents: 2100}, {method: 'external', amount_cents: 2100}],
  };
  event('ra:contact-opened', {contact: client});
  await tick();
  el('invoices-list').querySelector('button').click();
  assert.match(dialog().textContent, /Test Client.*Supplies.*21\.00/);
  assert.doesNotMatch(dialog().textContent, /42\.00/);
  dialog().elements.reason.value = 'Duplicate payment';
  dialog().requestSubmit();
  await tick();
  assert.deepEqual(state.writes, [{
    action: 'staff-nmi-reverse', body: {attempt_id: 'sale', purpose: 'refund', reason: 'Duplicate payment'},
  }]);
  assert.equal(dialog(), null);
  assert.equal(el('invoices-list').querySelector('button'), null);
  assert.match(el('invoices-list').textContent, /Refund requires review.*Duplicate payment/);
});

test('failed reversal is not a confirmed decline, competing actions lock and final void wins over stale status', async t => {
  const {el, dialog, event, state} = fixture(t);
  state.invoice = {
    id: 'invoice', contact_id: client.id, client_name: 'Test Client', kind: 'one_off', status: 'paid',
    description: 'Supplies', currency: 'CAD', total_cents: 4200, ledger_paid_cents: 4200, attempt_id: 'sale',
    payments: [{method: 'card', amount_cents: 4200, method_note: 'private-reference'}],
    reversal_status: 'failed', reversal_reason_category: 'declined', can_reverse_void: true,
  };
  event('ra:contact-opened', {contact: client});
  await tick();
  const list = el('invoices-list');
  assert.match(list.textContent, /attempt failed in this ledger/);
  assert.doesNotMatch(list.textContent, /declined|private-reference/i);
  const [refund, voidPayment] = list.querySelectorAll('button');
  let finish;
  state.reversal = new Promise(resolve => { finish = resolve; });
  voidPayment.click();
  dialog().elements.reason.value = 'Wrong service';
  dialog().requestSubmit();
  dialog().requestSubmit();
  dialog().querySelector('[data-close]').click();
  refund.click();
  await tick();
  assert.ok(dialog().querySelector('[type=submit]').disabled);
  assert.deepEqual(state.writes, [{action: 'staff-nmi-reverse',
    body: {attempt_id: 'sale', purpose: 'void', reason: 'Wrong service'}}]);
  Object.assign(state.invoice, {status: 'voided', ledger_paid_cents: 0});
  finish(Response.json({status: 'succeeded'}));
  await tick();
  assert.match(list.textContent, /Voided/);
  assert.doesNotMatch(list.textContent, /declined|failed/i);
  assert.equal(list.querySelector('button'), null);
  assert.equal(dialog(), null);
});

test('member preview renders private invoices only while the same eligible account remains signed in', async t => {
  const {window} = new JSDOM(readFileSync('member/index.html', 'utf8'), {runScripts: 'outside-only', url: origin + '/member/'});
  t.after(() => window.close());
  const el = id => window.document.getElementById(id);
  let onAuth, complete;
  let full = false;
  let queries = 0;
  window.RVA_ENV = {paymentMode: 'synthetic'};
  window.RVA_PUBLIC_CONFIG = {managedBillingOnly: true};
  window.supabase = {createClient: () => ({
    auth: {
      getUser: async () => ({data: {user: {id: 'member', email: client.email}}}),
      onAuthStateChange(callback) { onAuth = callback; },
    },
    async rpc(name, args) {
      if (name === 'my_onboarding_context') return {data: {full_access: full, enrollments: [{program_name: 'Test plan'}]}};
      assert.equal(name, 'my_transaction_invoices');
      assert.equal(args, undefined);
      queries++;
      return new Promise(resolve => { complete = resolve; });
    },
  })};
  window.eval(readFileSync('member/onboarding/onboarding.js', 'utf8'));
  await tick();
  assert.equal(queries, 0);
  full = true;
  el('refresh').click();
  await tick();
  assert.equal(queries, 1);
  const data = [{
    description: 'Test <script> consult', total_cents: 3500, ledger_paid_cents: 0, status: 'refunded',
    currency: 'CAD', paid_at: '2026-12-16T12:00:00Z', line_items: [{description: 'Session', amount_cents: 3500}],
    method_note: 'Internal only', hosted_invoice_url: checkout,
  }];
  complete({data});
  await tick();
  const invoices = el('enrollments').querySelector('details');
  assert.match(invoices.textContent, /Test <script> consult.*35\.00.*Refunded.*Session.*35\.00.*Net paid.*0\.00/);
  assert.doesNotMatch(invoices.textContent, /Internal only/);
  assert.equal(invoices.querySelector('script, a, button'), null);
  el('refresh').click();
  await tick();
  complete({error: Error('Private diagnostic')});
  await tick();
  assert.match(el('enrollments').textContent, /Invoices are unavailable/);
  assert.doesNotMatch(el('enrollments').textContent, /Private diagnostic|Session/);
  assert.equal(el('account-panel').hidden, false);
  el('refresh').click();
  await tick();
  onAuth('SIGNED_OUT');
  complete({data});
  await tick();
  assert.equal(el('enrollments').textContent, '');
});

test('TEST invoice series creates one draft, requires fresh mode confirmation for delivery, and stops separately', async t => {
  const {el, dialog, event, state, window} = fixture(t, {billingPreview: true});
  const action = (container, label) =>
    [...el(container).querySelectorAll('button')].find(button => button.textContent === label);
  event('ra:contact-opened', {contact: client});
  action('invoices-section', 'TEST · New recurring series').click();
  const form = dialog();
  assert.match(form.textContent, /Test Client/);
  assert.equal(form.elements.client_id, undefined);
  form.elements.description.value = 'Quarterly review';
  form.elements.line_amount.value = '120.25';
  form.elements.interval_months.value = '3';
  form.elements.due_date.value = '2026-12-17';
  form.requestSubmit();
  form.requestSubmit();
  await tick();
  assert.equal(state.writes.length, 1);
  assert.equal(state.writes[0].action, 'staff-invoice-series-create');
  assert.deepEqual(state.writes[0].body, {
    contact_id: client.id, nonce: state.writes[0].body.nonce, line_items: [{description: 'Quarterly review', amount_cents: 12025}],
    due_date: '2026-12-17', note: '', interval_months: 3,
  });
  for (const list of ['invoices-list', 'global-invoices-list']) {
    assert.match(el(list).textContent, /TEST series · Quarterly · Invoice 1 · Next due/);
    assert.match(el(list).textContent, /120\.25/);
    assert.ok(action(list, 'TEST · Generate next draft'));
  }
  action('invoices-list', 'TEST · Send invoice').click();
  await tick();
  assert.match(el('invoices-status').textContent, /TEST mode could not be verified/);
  assert.equal(state.writes.length, 1);
  window.RA_PORTAL.staffCheckoutIsTest = async (id, current) => id === client.id && current();
  action('invoices-list', 'TEST · Send invoice').click();
  await tick();
  assert.deepEqual(state.writes[1], {action: 'staff-invoice-send', body: {invoice_id: 'invoice'}});
  assert.match(el('invoices-list').textContent, /Sent · Awaiting payment/);
  action('invoices-list', 'TEST · Generate next draft').click();
  await tick();
  assert.deepEqual(state.writes[2], {action: 'staff-invoice-series-generate', body: {invoice_id: 'invoice'}});
  action('invoices-list', 'Stop series').click();
  assert.match(dialog().textContent, /Existing invoices and their links remain unchanged/);
  dialog().requestSubmit();
  await tick();
  assert.deepEqual(state.writes[3], {action: 'staff-invoice-series-stop', body: {invoice_id: 'invoice'}});
  assert.match(el('invoices-list').textContent, /Invoice 1 · Stopped/);
  assert.equal(action('invoices-list', 'TEST · Generate next draft'), undefined);
  action('global-invoices-panel', 'TEST · New recurring series').click();
  assert.ok(dialog().elements.client_id);
  event('ra:permissions-reset');
  assert.equal(dialog(), null);
});
