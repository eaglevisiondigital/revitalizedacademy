import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {setImmediate as settle} from 'node:timers/promises';
import {JSDOM} from 'jsdom';

const script = readFileSync(new URL('../portal/portal-invoices.js', import.meta.url), 'utf8');

function fixture(t, currency = 'USD', catalog = true) {
  const {window} = new JSDOM('<section id="invoices-section"><div id="invoices-list"></div>' +
    '<button id="invoice-create"></button><button id="invoice-refresh"></button><p id="invoices-status"></p></section>',
    {runScripts: 'outside-only', url: 'https://fixture.invalid/'});
  const {document} = window;
  t.after(() => window.close());
  const contact_id = randomUUID();
  const state = {
    activation_id: randomUUID(), program_code: 'total-wellness-12', billing_choice: 'one_time',
    amount_cents: 3_000_000, currency, market_code: currency === 'USD' ? 'US' : 'CA',
    agreement_mapping_ready: true, agreement_status: 'signed', payment_status: 'pending',
    commitment_months: 12, agreement_signed_on: '2026-12-31', signing_credit_cents: 0,
    payment_satisfied: false, membership_status: 'pending', activation_status: 'pending', member_access: 'onboarding',
    ...(catalog ? {enrollment_plan: {catalog_only: true, billing_cadence: 'one_time'}} :
      {plan_code: 'total_wellness_12_annual', billing_cadence: 'annual', plan_price_id: randomUUID()}),
  };
  const controls = {manage: true, view: true, role: 'owner', user: randomUUID(), now: '2027-01-02T04:59:59Z'};
  const receipts = [], refreshes = [];
  window.Date = class extends Date {
    constructor() { super(controls.now); }
  };
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.RA_PORTAL = {
    currentStaffRole: () => controls.role,
    currentUserId: () => controls.user,
    hasPermission: key => (key === 'finance.view' && controls.view) || (key === 'finance.manage' && controls.manage),
    openContact: async id => {
      refreshes.push(id);
      emit('contact-opened', {contact: {id}});
    },
    authClient: {
      auth: {getSession: async () => ({data: {session: {access_token: 'fixture'}}})},
      rpc: async (name, args) => {
        if (name === 'record_intensive_terminal_receipt') {
          receipts.push(structuredClone(args));
          if (controls.error) return {error: {message: controls.error}};
          const credit = {
            activation_id: state.activation_id, currency: 'USD', signing_payment_state: 'partially_paid',
            signing_credit_cents: 1_000_000, balance_cents: 2_000_000,
          };
          if (!controls.noCommit) Object.assign(state, credit, {
            payment_status: 'partially_paid', payment_satisfied: true, membership_status: 'active', member_access: 'active',
            terminal_receipt: {
              provider: args.p_provider, reference: args.p_reference, collected_on: args.p_collected_on,
              cad_cents: args.p_cad_cents, fx_rate: args.p_fx_rate, ...controls.savedOverride,
            },
          });
          if (controls.drop) throw Error('Lost receipt reply');
          if (controls.duplicate) return {error: {message: 'terminal_reference_already_recorded'}};
          return {data: {...credit, receipt_id: randomUUID(), agreement_id: randomUUID(),
            cad_cents: args.p_cad_cents, fx_rate: args.p_fx_rate, ...controls.override}};
        }
        assert.equal(name, 'production_client_enrollment_state');
        assert.equal(args.p_contact_id, contact_id);
        if (controls.readFailure) return {error: {message: 'Access denied'}};
        return {data: {...state}};
      },
    },
  };
  const writes = [], invoices = [];
  window.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    if (url === '/api/payments/staff-invoice-list') {
      if (controls.invoiceOutage) return Response.json({error: 'payments_unavailable'}, {status: 503});
      return Response.json(invoices);
    }
    writes.push({url, body});
    if (url === '/api/payments/staff-invoice-create') {
      if (controls.drop) throw Error('Test interruption');
      const invoice = {
        id: body.nonce, activation_id: body.activation_id, description: 'Signing payment',
        currency: 'CAD', total_cents: currency === 'USD' ? 1_348_951 : 1_000_000, status: 'draft',
        obligation_currency: currency, obligation_cents: 1_000_000, fx_rate: Number(body.fx_rate),
        fx_date: body.fx_date, fx_source: body.fx_source, ...controls.override,
      };
      invoices.push(invoice);
      return Response.json(invoice);
    }
    if (url === '/api/payments/staff-invoice-send') {
      Object.assign(invoices[0], {sent_at: controls.now, status: 'sent', ledger_paid_cents: 0});
      return Response.json(invoices[0]);
    }
    throw Error('Unexpected action');
  };
  const emit = (name, detail) => document.dispatchEvent(new window.CustomEvent('ra:' + name, {detail}));
  const find = selector => document.querySelector(selector);
  const input = (name, value) => {
    const el = find('[name=' + name + ']');
    el.value = value;
    el.dispatchEvent(new window.Event('input', {bubbles: true}));
  };
  const open = async () => { find('#invoice-enrollment-create').click(); await settle(); };
  const confirm = () => find('[name=fx_confirm]').click();
  const submit = () => find('dialog [type=submit]').click();
  window.eval(script);
  emit('contact-opened', {contact: {id: contact_id}});
  return {find, input, emit, open, submit, confirm, contact_id, controls, state, writes, invoices, receipts, refreshes, portal:window.RA_PORTAL};
}

for (const catalog of [true, false]) {
  test('USD signing invoice for a signed ' + (catalog ? 'catalog offer' : 'annual plan') + ' uses a confirmed Toronto quote', async t => {
    const f = fixture(t, 'USD', catalog);
    await f.open();
    assert.match(f.find('[data-terms]').textContent, /USD\s+30,000\.00.*USD\s+10,000\.00 due at signing/);
    assert.match(f.find('[data-expiry]').textContent, /only to this invoice.*2027-01-01.*Toronto/);
    const source = 'Official rate <fixture>';
    f.input('fx_rate', '1.348951');
    f.input('fx_source', ' ' + source + ' ');
    assert.match(f.find('[data-amount]').textContent, /CAD\s+13,489\.51/);
    assert.ok(f.find('[type=submit]').disabled);
    f.confirm();
    f.submit();
    f.submit();
    await settle();
    assert.equal(f.writes.length, 1);
    const {nonce} = f.writes[0].body;
    assert.match(nonce, /^[\da-f-]{36}$/);
    assert.deepEqual(f.writes[0], {url: '/api/payments/staff-invoice-create', body: {
      contact_id: f.contact_id, activation_id: f.state.activation_id, nonce,
      kind: 'intensive_signing', fx_rate: '1.348951', fx_date: '2027-01-01', fx_source: source,
    }});
    assert.equal(f.find('dialog'), null);
    assert.match(f.find('article').textContent, /13,489\.51.*Draft.*1\.348951.*Official rate <fixture>/);
    assert.equal(f.find('article fixture'), null);
    const send = f.find('article button');
    assert.equal(send.textContent, 'Send invoice');
    send.click();
    await settle();
    assert.deepEqual(f.writes[1], {url: '/api/payments/staff-invoice-send', body: {invoice_id: nonce}});
    Object.assign(f.invoices[0], {status: 'payment_received', ledger_paid_cents: 1_348_951,
      credited_cents: 1_000_000, balance_cents: 2_000_000});
    f.find('#invoice-refresh').click();
    await settle();
    assert.match(f.find('article').textContent, /Credited USD\s+10,000\.00.*USD\s+20,000\.00.*CAD\s+13,489\.51/);
    assert.equal(f.find('article button').textContent, 'Reconcile');
  });
}

test('CAD is fixed at par, and neither the amount nor the rate is editable', async t => {
  const f = fixture(t, 'CAD');
  await f.open();
  assert.equal(f.find('dialog input:not([type=checkbox])'), null);
  assert.match(f.find('[data-amount]').textContent, /CAD\s+10,000\.00/);
  f.confirm();
  f.submit();
  await settle();
  assert.equal(f.writes[0].body.fx_rate, '1');
  assert.equal(f.writes[0].body.fx_source, 'CAD at par');
  assert.equal(f.writes[0].body.total_cents, undefined);
});

test('invalid rates, blank references and unconfirmed edits cannot submit a signing draft', async t => {
  const f = fixture(t);
  await f.open();
  f.input('fx_source', 'Daily rate');
  for (const rate of ['0', '', '0.000000', '1.1234567', '-1', '1e1', '1,50', '2000.000001']) {
    f.input('fx_rate', rate);
    f.confirm();
    assert.ok(f.find('[type=submit]').disabled, rate);
  }
  f.input('fx_rate', '1.33');
  for (const source of ['   ', 'Invalid\u007fsource', 'a'.repeat(161)]) {
    f.input('fx_source', source);
    assert.ok(f.find('[name=fx_confirm]').disabled);
  }
  f.input('fx_source', 'Daily rate');
  for (const [name, value] of [['fx_rate', '1.348951'], ['fx_source', 'Revised rate']]) {
    f.confirm();
    assert.ok(!f.find('[type=submit]').disabled);
    f.input(name, value);
    assert.ok(!f.find('[name=fx_confirm]').checked);
    f.submit();
  }
  f.confirm();
  // Recheck even when a browser changes a value without dispatching input.
  f.find('[name=fx_rate]').value = '1.12';
  f.submit();
  await settle();
  assert.ok(!f.find('[name=fx_confirm]').checked);
  assert.deepEqual(f.writes, []);
});

test('wrong, stale, superseded or unsigned enrollments stay blocked even for finance staff', async t => {
  const f = fixture(t);
  const original = {...f.state};
  for (const change of [
    {billing_choice: 'monthly'}, {amount_cents: 2_999_999}, {currency: 'GBP'}, {market_code: 'CA'},
    {agreement_status: 'waived'}, {agreement_status: 'sent'}, {agreement_mapping_ready: false},
    {payment_satisfied: true}, {payment_status: 'paid'}, {member_access: 'inactive'}, {supersession: {}},
    {program_code: 'total-wellness-6'}, {enrollment_plan: null, plan_code: 'monthly', billing_cadence: 'monthly'},
  ]) {
    Object.assign(f.state, {supersession: null, member_access: null, payment_satisfied: false}, original, change);
    await f.open();
    assert.ok(f.find('[type=submit]').disabled, JSON.stringify(change));
    assert.equal(f.find('[name=fx_rate]'), null);
    f.find('[data-close]').click();
  }
  assert.deepEqual(f.writes, []);
});

test('the Toronto day is checked again after session lookup and before Send', async t => {
  const f = fixture(t, 'CAD');
  await f.open();
  f.confirm();
  f.submit();
  f.controls.now = '2027-01-02T05:00:00Z';
  await settle();
  assert.deepEqual(f.writes, []);
  assert.match(f.find('[data-status]').textContent, /Toronto/);
  f.find('[data-close]').click();
  f.controls.now = '2027-07-02T03:59:59Z';
  await f.open();
  f.confirm();
  f.submit();
  await settle();
  assert.equal(f.writes[0].body.fx_date, '2027-07-01');
  f.controls.now = '2027-07-02T04:00:00Z';
  f.find('article button').click();
  await settle();
  assert.equal(f.writes.length, 1);
  f.find('#invoice-refresh').click();
  await settle();
  assert.match(f.find('article').textContent, /expired/);
  assert.equal(f.find('article button'), null);
});

test('loss of staff access or a contact change cancels a pending signing request', async t => {
  const f = fixture(t, 'CAD');
  await f.open();
  f.confirm();
  f.submit();
  f.emit('contact-opened', {contact: {id: randomUUID()}});
  await settle();
  assert.equal(f.find('dialog'), null);
  f.emit('contact-opened', {contact: {id: f.contact_id}});
  await f.open();
  f.confirm();
  f.submit();
  f.controls.manage = false;
  f.emit('permissions-loaded');
  await settle();
  assert.equal(f.find('dialog'), null);
  assert.deepEqual(f.writes, []);
});

test('transport retry preserves the nonce and a conflicting response requires review', async t => {
  const f = fixture(t, 'CAD');
  await f.open();
  f.confirm();
  f.controls.drop = true;
  f.submit();
  await settle();
  f.controls.drop = false;
  f.controls.override = {total_cents: 999_999};
  f.submit();
  await settle();
  assert.equal(f.writes.length, 2);
  assert.deepEqual(f.writes[0], f.writes[1]);
  assert.ok(f.find('[type=submit]').disabled);
  assert.match(f.find('[data-status]').textContent, /review/i);
  f.find('[data-close]').click();
  f.find('#invoice-refresh').click();
  await settle();
  assert.equal(f.find('article button'), null);
});

const receiptButton = '#invoice-record-signing-receipt';
const receiptFields = {
  provider: ' Test terminal ', reference: ' TEST-<receipt> ', collected_on: '2027-01-01',
  cad_amount: '13489.51', fx_rate: '1.348951',
};
async function fillReceipt(f) {
  await settle();
  assert.equal(f.find(receiptButton).hidden, false);
  f.find(receiptButton).click();
  for (const [name, value] of Object.entries(receiptFields)) f.input(name, value);
}
const checkReceipt = f => f.find('[name=receipt_confirm]').click();

for (const [role, catalog] of [['owner', true], ['admin', false]]) {
  test(role + ' confirms a collected signing payment exactly once and sees the remaining USD balance', async t => {
    const f = fixture(t, 'USD', catalog);
    f.controls.role = role;
    await fillReceipt(f);
    assert.match(f.find('[data-terms]').textContent, /USD\s+10,000\.00.*USD\s+20,000\.00 remaining/);
    assert.match(f.find('[data-amount]').textContent, /CAD\s+13,489\.51/);
    assert.equal(f.find('[name=collected_on]').max, '2027-01-01');
    assert.ok(f.find('[type=submit]').disabled);
    f.submit();
    assert.equal(f.receipts.length, 0);
    checkReceipt(f);
    f.submit();
    f.submit();
    await settle();
    assert.deepEqual(f.receipts, [{
      p_contact: f.contact_id, p_activation: f.state.activation_id, p_provider: 'Test terminal',
      p_reference: 'TEST-<receipt>', p_collected_on: '2027-01-01', p_cad_cents: 1_348_951, p_fx_rate: 1.348951,
    }]);
    assert.deepEqual(f.refreshes, [f.contact_id]);
    assert.deepEqual(f.writes, []);
    assert.equal(f.find('dialog'), null);
    assert.ok(f.find(receiptButton).hidden);
    assert.match(f.find('article').textContent, /Test terminal.*TEST-<receipt>.*CAD\s+13,489\.51.*1\.348951/);
    assert.equal(f.find('article receipt'), null);
    f.find('#invoice-refresh').click();
    await settle();
    assert.match(f.find('article').textContent, /Partially paid.*USD\s+10,000\.00.*Remaining balance USD\s+20,000\.00/);
    f.find(receiptButton).click();
    assert.equal(f.find('dialog'), null);
    f.controls.manage = false;
    f.emit('permissions-loaded');
    assert.equal(f.find('article'), null);
  });
}

test('a receipt requires a current signed USD offer, staff identity, finance scope and no open signing invoice', async t => {
  const f = fixture(t);
  const original = {...f.state};
  for (const change of [
    {user: null}, {role: 'coach'}, {role: 'support'}, {manage: false}, {view: false}, {readFailure: true},
  ]) {
    const prior = {...f.controls};
    Object.assign(f.controls, change);
    f.emit('permissions-loaded');
    await settle();
    assert.ok(f.find(receiptButton).hidden, JSON.stringify(change));
    Object.assign(f.controls, prior);
  }
  f.controls.readFailure = false;
  for (const change of [
    {agreement_status: 'sent'}, {agreement_mapping_ready: false}, {program_code: 'holistic-foundations'},
    {currency: 'CAD', market_code: 'CA'}, {market_code: 'CA'}, {amount_cents: 2_999_999}, {commitment_months: 11},
    {billing_choice: 'monthly'}, {signing_credit_cents: 1_000_000}, {payment_satisfied: true},
    {payment_status: 'partially_paid'}, {membership_status: 'cancelled'}, {member_access: 'suspended'},
    {activation_status: 'active'}, {terminal_receipt: {}}, {supersession: {}}, {external_payment: {}},
    {enrollment_plan: null, plan_code: 'unrecognized', billing_cadence: 'annual', plan_price_id: randomUUID()},
  ]) {
    Object.assign(f.state, original, change);
    f.find('#invoice-refresh').click();
    await settle();
    assert.ok(f.find(receiptButton).hidden, JSON.stringify(change));
    f.find(receiptButton).click();
    assert.equal(f.find('dialog'), null);
    for (const key of Object.keys(change)) delete f.state[key];
    Object.assign(f.state, original);
  }
  f.invoices.push({kind: 'intensive_signing', activation_id: original.activation_id, fx_date: '2027-01-01',
    status: 'draft', currency: 'CAD', total_cents: 1_348_951});
  f.find('#invoice-refresh').click();
  await settle();
  assert.ok(f.find(receiptButton).hidden);
  assert.deepEqual(f.receipts, []);
});

test('terminal receipt validates date, reference and exact CAD cents before each confirmation', async t => {
  const f = fixture(t);
  await fillReceipt(f);
  for (const [name, values] of [
    ['provider', [' ', 'a'.repeat(81), 'bad\u007fprovider']],
    ['reference', ['', 'a'.repeat(121), 'a\u0001b']],
    ['collected_on', ['', '2026-12-30', '2027-01-02', '2027-02-29']],
    ['cad_amount', ['0', '-13489.51', '13489.5', '13489.52', '13489.510', '13,489.51', '1348951e-2']],
    ['fx_rate', ['0', '1.3489510', '1.348950', '1e1', '2000.000001']],
  ]) {
    for (const value of values) {
      f.input(name, value);
      assert.ok(f.find('[name=receipt_confirm]').disabled, name + ' ' + value);
      assert.ok(f.find('[type=submit]').disabled);
      f.input(name, receiptFields[name]);
    }
    checkReceipt(f);
    assert.ok(!f.find('[type=submit]').disabled);
    f.input('reference', randomUUID());
    assert.ok(!f.find('[name=receipt_confirm]').checked);
  }
  checkReceipt(f);
  f.find('[name=provider]').value = 'Different provider';
  f.submit();
  await settle();
  assert.ok(!f.find('[name=receipt_confirm]').checked);
  assert.deepEqual(f.receipts, []);
});

for (const result of ['drop', 'duplicate']) {
  test('receipt ' + result + ' resolves against a matching saved credit with no second write', async t => {
    const f = fixture(t);
    f.controls[result] = true;
    await fillReceipt(f);
    checkReceipt(f);
    f.submit();
    await settle();
    assert.equal(f.receipts.length, 1);
    assert.deepEqual(f.refreshes, [f.contact_id]);
    assert.match(f.find('article').textContent, /Remaining balance USD\s+20,000\.00/);
    assert.ok(f.find(receiptButton).hidden);
    assert.deepEqual(f.writes, []);
  });
}

test('a terminal credit remains available when the invoice service is offline', async t => {
  const f = fixture(t);
  f.controls.invoiceOutage = true;
  await fillReceipt(f);
  checkReceipt(f);
  f.submit();
  await settle();
  assert.equal(f.receipts.length, 1);
  assert.deepEqual(f.writes, []);
  assert.match(f.find('article').textContent, /Remaining balance USD\s+20,000\.00/);
  assert.match(f.find('#invoices-status').textContent, /unavailable/);
  assert.ok(f.find(receiptButton).hidden);
});

test('duplicate reference, conflicting credit, rejected date or unknown reply requires review', async t => {
  for (const [change, message] of [
    [{duplicate: true, savedOverride: {reference: 'different'}}, /already recorded/],
    [{error: 'invalid_terminal_receipt'}, /on or after signing/],
    [{error: 'enrollment_payment_request_exists'}, /already has a payment request/],
    [{override: {balance_cents: 0}, noCommit: true}, /unconfirmed/],
    [{drop: true, noCommit: true}, /unconfirmed/],
  ]) {
    const f = fixture(t);
    Object.assign(f.controls, change);
    await fillReceipt(f);
    checkReceipt(f);
    f.submit();
    await settle();
    assert.match(f.find('dialog [data-status]').textContent, message);
    assert.ok(f.find('[type=submit]').disabled);
    f.submit();
    assert.equal(f.receipts.length, 1);
    assert.deepEqual(f.refreshes, []);
    assert.equal(f.find('article'), null);
  }
});

test('receipt rechecks the enrollment, contact and staff identity before posting', async t => {
  for (const change of [
    f => { f.state.activation_id = randomUUID(); },
    f => { f.state.payment_status = 'paid'; },
    f => { f.state.agreement_status = 'withdrawn'; },
    f => { f.controls.readFailure = true; },
    f => { f.controls.role = 'coach'; },
    f => { f.controls.user = randomUUID(); },
    f => f.emit('contact-closed'),
    f => f.emit('lifecycle-enrollment-saved', {contactId: f.contact_id}),
  ]) {
    const f = fixture(t);
    await fillReceipt(f);
    checkReceipt(f);
    change(f);
    if (f.find('dialog')) f.submit();
    await settle();
    assert.deepEqual(f.receipts, []);
  }
  const f = fixture(t);
  await fillReceipt(f);
  checkReceipt(f);
  f.submit();
  f.emit('identity-reset');
  await settle();
  assert.equal(f.find('dialog'), null);
  assert.deepEqual(f.receipts, []);
});


test('only explicit early access on a signed eligible enrollment may expose its receipt action', async t => {
  const f = fixture(t,'USD',false);
  const refresh = async () => {f.find('#invoice-refresh').click(); await settle();};
  await settle();
  Object.assign(f.state,{activation_status:'active',membership_status:'active',member_access:'active',early_access:true});
  await refresh();
  assert.ok(f.find(receiptButton).hidden);
  f.portal.canCollectEarlyInstallment = () => true;
  await refresh();
  assert.equal(f.find(receiptButton).hidden,false);
  const saved = {...f.state};
  for (const drift of [{early_access:false},{agreement_status:'sent'},{member_access:'suspended'},
    {payment_satisfied:true},{activation_status:'pending'},{membership_status:'pending'}]) {
    Object.assign(f.state,saved,drift);
    await refresh();
    assert.ok(f.find(receiptButton).hidden);
  }
  assert.equal(f.receipts.length,0);
});
