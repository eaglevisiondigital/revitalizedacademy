'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { setImmediate: settle } = require('node:timers/promises');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const read = file => readFileSync('portal/' + file, 'utf8');

function fixture(t, module, rows) {
  const { window } = new JSDOM(read('index.html'), { runScripts: 'outside-only' });
  t.after(() => window.close());
  const writes = [], reads = new Map();
  const authClient = {
    auth: { getSession: async () => ({ data: { session: { access_token: 'local-fixture' } } }) },
    from(table) {
      return {
        data: rows[table],
        select(fields) { if (!reads.has(table)) reads.set(table, fields); this.fields = fields; return this; },
        neq(field, value) {
          assert.equal(this.fields, 'id,reference_number');
          assert.deepEqual([field, value], ['payment_method', 'integrated_processor']);
          this.data = this.data.filter(row => row[field] !== value);
          return this;
        },
        eq() { return this; }, order() { return this; }, limit() { return this; },
        or() { return this; }, maybeSingle() { return this; },
      };
    },
    async rpc(name, args) {
      writes.push([name, structuredClone(args)]);
      return { error: null };
    },
    functions: {
      async invoke(name, { body }) {
        if (body.action !== 'get_capabilities') writes.push([name, structuredClone(body)]);
        return { data: { ok: true, role: 'owner', permissions: {
          'finance.record_payment': true, 'finance.reverse_payment': true,
        } } };
      },
    },
  };
  window.RA_PORTAL = {
    authClient, hasPermission: () => true, titleCase: value => value, formatDate: value => value,
    loadDashboard: async () => {},
  };
  window.eval(readFileSync('js/foundations-pricing.js', 'utf8'));
  window.eval(read(module));
  return {
    window, writes, reads,
    el: id => window.document.getElementById(id),
    open: async (name, detail) => {
      window.document.dispatchEvent(new window.CustomEvent(name, { detail }));
      await settle();
    },
  };
}

const contact = { contact: { id: 'test-contact', state: 'ON' }, contactId: 'test-contact' };
const tiers = [
  ['monthly_99', 1, 9900, 'CAD', 'CAD 99.00/month · 3-month minimum'],
  ['3_month', 3, 26700, 'CAD', 'CAD 267.00 for 3 months paid up front'],
  ['6_month', 6, 47400, 'USD', 'USD 474.00 for 6 months'],
  ['annual', 12, 82800, 'CAD', 'CAD 828.00 for 12 months'],
].map(([code, months, cents, currency, label]) => ({ code, months, cents, currency, label }));

function assertTierLabels(elements) {
  assert.equal(elements.length, tiers.length);
  tiers.forEach(({ label }, index) => {
    const text = elements[index].textContent;
    assert.ok(text.includes(label), text);
    assert.doesNotMatch(text, /(?:89|267|474|828)(?:\.00)?\s*\/\s*month/i);
  });
}

test('Holistic Foundations ledger and request dialog label the full period without creating a link', async t => {
  const { window, el, open, writes } = fixture(t, 'portal-payment-requests.js', {});
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  const requests = [];
  window.fetch = async url => {
    requests.push(url);
    return { ok: true, json: async () => tiers.map(({ code, cents, currency }) => ({
      product: 'program_plan', plan_code: 'holistic_foundations_' + code, plan: 'monthly',
      description: 'Holistic Foundations', currency, contract_total_cents: null,
      monthly_amount_cents: cents, paid_cents: 0, status: 'pending',
    })) };
  };
  window.RA_PORTAL.authClient.rpc = async (name, args) => {
    assert.equal(name, 'production_client_enrollment_state');
    assert.equal(args.p_contact_id, contact.contactId);
    return { data: {
      plan_code: 'holistic_foundations_3_month', billing_cadence: 'monthly',
      market_code: 'CA', currency: 'CAD', amount_cents: 26700,
    } };
  };
  await open('ra:contact-opened', contact);
  assertTierLabels(el('payment-requests-list').children);
  el('payment-request-create').click();
  await settle();
  const form = window.document.querySelector('.payment-request-dialog form');
  assert.equal(form.querySelector('[data-amount-label]').textContent, 'Amount for 3 months paid up front');
  assert.equal(form.elements.plan.selectedOptions[0].textContent, 'Every 3 months');
  assert.match(form.querySelector('[data-gate]').textContent, /billing every 3 months/i);
  assert.equal(form.elements.plan.value, 'monthly');
  assert.equal(form.elements.total.value, '267.00');
  assert.equal(form.querySelector('[data-amount]').value, '267.00');
  assert.deepEqual(requests, ['/api/payments/staff-list']);
  assert.deepEqual(writes, []);
});

const billingPlans = tiers.map(({ code, months, cents, currency }) => ({
  id: code, name: 'TEST ' + code, program_code: 'holistic-foundations', currency, amount_cents: cents,
  billing_interval: 'monthly', interval_count: months,
}));

test('Billing Operations uses the full term only for Holistic Foundations subscriptions', async t => {
  const subscriptions = billingPlans.map(({ name, ...plan }) => ({ ...plan, billing_plan_name: name }));
  subscriptions.push({ ...subscriptions[1], program_code: 'other', billing_plan_name: 'Other plan', interval_count: 1 });
  const { el, open, reads, writes } = fixture(t, 'portal-billing.js', {
    admin_billing_overview: subscriptions,
    program_catalog: [],
  });
  await open('ra:dashboard-loaded');
  assert.match(reads.get('admin_billing_overview'), /\bprogram_code\b/);
  const cards = [...el('billing-operations-list').children];
  const other = cards.pop().textContent;
  assertTierLabels(cards);
  assert.match(other, /Other plan.*267.*monthly/i);
  assert.doesNotMatch(other, /Holistic Foundations|paid up front/);
  assert.deepEqual(writes, []);
});

test('Membership and Manage Billing show their own saved terms and preserve plan selection', async t => {
  const rows = {
    client_access: { membership_id: 'membership' },
    client_memberships: { id: 'membership', program_code: 'holistic-foundations', billing_choice: 'monthly',
      amount_cents: 47400, currency: 'USD' },
    billing_plans: billingPlans,
    membership_subscriptions: { billing_plan_id: '3_month', status: 'active' },
  };
  const { window, el, open, reads, writes } = fixture(t, 'portal-client-foundation.js', rows);
  window.eval(read('portal-client-billing.js'));
  await open('ra:contact-opened', contact);
  assert.match(reads.get('billing_plans'), /\bprogram_code\b/);
  assert.ok(el('client-foundation-section').textContent.includes('USD 474.00 for 6 months'));
  assert.ok(el('client-billing-section').textContent.includes('CAD 267.00 for 3 months paid up front'));
  el('client-billing-manage').click();
  const select = el('client-billing-plan');
  assert.equal(select.value, '3_month');
  assertTierLabels([...select.options].slice(1));
  assert.deepEqual(writes, []);
});

test('Manage Billing reads and saves plan details without gateway settings or identifiers', async t => {
  const { window, el, reads, writes, open } = fixture(t, 'portal-client-billing.js', {
    client_access: { membership_id: 'membership' },
    billing_plans: [{ id: 'plan', name: 'Monthly', billing_interval: 'monthly', amount_cents: 8900, currency: 'CAD' }],
    client_memberships: { id: 'membership' },
    membership_subscriptions: { billing_plan_id: 'plan', status: 'active', provider_customer_id: 'private-id' },
  });
  await open('ra:contact-opened', { contact: { id: 'contact' }, contactId: 'contact' });
  el('client-billing-manage').click();
  const form = el('client-billing-form');
  assert.equal(el('client-billing-modal').getAttribute('aria-hidden'), 'false');
  assert.doesNotMatch(form.outerHTML, /provider|gateway|customer-id|subscription-id|private-id/i);
  assert.equal(reads.get('membership_subscriptions'), 'billing_plan_id,status,started_at,next_charge_at,commitment_ends_at');
  assert.equal(el('client-billing-plan').value, 'plan');
  assert.equal(el('client-billing-subscription-status').value, 'active');
  el('client-billing-subscription-status').value = 'paused';
  form.insertAdjacentHTML('beforeend', '<input id="client-billing-provider" name="p_provider" value="other">');
  form.requestSubmit();
  await settle();
  assert.deepEqual(writes, [['create_membership_subscription', {
    p_membership_id: 'membership', p_billing_plan_id: 'plan', p_status: 'paused',
    p_started_at: null, p_next_charge_at: null,
  }]]);
  window.RA_PORTAL.hasPermission = () => false;
  form.requestSubmit();
  assert.equal(writes.length, 1);
});

test('manual receipts keep cash and waiver support without offering or sending a provider', async t => {
  const { window, el, reads, writes, open } = fixture(t, 'portal-overrides.js', {
    journey_enrollment_activations: { id: 'activation', currency: 'CAD', amount_cents: 8900 },
    payment_records: [
      { id: 'gateway', status: 'recorded', payment_method: 'integrated_processor', reference_number: 'private-id' },
      { id: 'manual', status: 'recorded', payment_method: 'cash', reference_number: 'receipt-1' },
    ],
    program_catalog: [], admin_manual_override_history: [],
  });
  window.RA_JOURNEY = {
    getJourney: () => ({ journey_id: 'journey' }),
    getSteps: () => [{ id: 'step', step_key: 'payment_agreement', step_type: 'payment' }],
  };
  await open('ra:open-override', { step_id: 'step' });
  const form = el('override-payment-form');
  assert.doesNotMatch(form.outerHTML, /provider|gateway|paypal|stripe|authorize.net|integrated_processor/i);
  for (const table of ['payment_records', 'journey_enrollment_activations']) {
    assert.doesNotMatch(reads.get(table), /\*|provider|merchant_route|reference/);
  }
  const history = el('override-payment-history');
  assert.match(history.textContent, /Integrated Processor/);
  assert.doesNotMatch(history.firstElementChild.textContent, /private-id|Reverse/);
  assert.match(history.lastElementChild.textContent, /receipt-1.*Reverse/);
  assert.ok(form.querySelector('option[value="complimentary_waived"]'));
  el('override-reason').value = 'Synthetic receipt';
  el('override-payment-method').value = 'cash';
  form.insertAdjacentHTML('beforeend', '<input id="override-payment-provider" name="provider" value="other">');
  form.requestSubmit();
  await settle();
  assert.equal(writes.length, 1);
  const [[name, body]] = writes;
  assert.equal(name, 'journey-override');
  assert.equal(body.action, 'record_payment');
  assert.equal(body.payment_method, 'cash');
  assert.equal(body.amount_cents, 8900);
  assert.equal(body.currency, 'CAD');
  assert.equal(body.reference_number, '');
  assert.ok(!Object.keys(body).some(key => /provider|gateway/.test(key)));
});

test('a retired Foundations request cannot quote a rate, recover or issue a link',async t=>{
  const {window,el,open}=fixture(t,'portal-payment-requests.js',{});
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  const calls=[];
  const row={product:'program_plan',plan_code:'holistic_foundations_3_month',plan:'monthly',
    description:'Old Foundations $89/month',currency:'CAD',contract_total_cents:null,
    monthly_amount_cents:8900,paid_cents:0,status:'pending'};
  window.fetch=async url=>{
    calls.push(url);
    return {ok:true,json:async()=>[row]};
  };
  window.RA_PORTAL.authClient.rpc=async()=>({data:{plan_code:row.plan_code,billing_cadence:'monthly',
    amount_cents:row.monthly_amount_cents,currency:row.currency}});
  await open('ra:contact-opened',contact);
  const list=el('payment-requests-list');
  assert.equal(list.querySelector('button'),null);
  assert.match(list.textContent,/Retired offer/);
  assert.doesNotMatch(list.textContent,/89/);
  el('payment-request-create').click();
  await settle();
  const form=window.document.querySelector('.payment-request-dialog form');
  assert.equal(form.querySelector('[type=submit]').disabled,true);
  assert.equal(form.elements.total.value,'');
  assert.match(form.querySelector('[data-status]').textContent,/offer is retired/);
  assert.deepEqual(calls,['/api/payments/staff-list']);
});
