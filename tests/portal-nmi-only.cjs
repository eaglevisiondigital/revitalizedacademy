'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { setImmediate: settle } = require('node:timers/promises');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const read = file => readFileSync('portal/' + file, 'utf8');

function fixture(t, module, rows) {
  const { window } = new JSDOM(read('index.html'), { runScripts: 'outside-only', url: 'https://billing.example.invalid/portal/' });
  t.after(() => window.close());
  const writes = [], reads = new Map();
  const staff = {userId: 'staff'};
  const authClient = {
    auth: {getSession: async () => ({data: {session: {user: {id: staff.userId}, access_token: 'staff-token'}}})},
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
        eq() { return this; }, in() { return this; }, order() { return this; }, limit() { return this; },
        or() { return this; }, maybeSingle() { return this; },
      };
    },
    async rpc(name, args) {
      if (name === 'staff_billing_subscription_list') {
        reads.set(name, structuredClone(args));
        return { data: rows.subscriptions || [] };
      }
      if (name === 'staff_enrollment_billing_summary') {
        reads.set(name, structuredClone(args));
        return { data: rows.journey_enrollment_activations };
      }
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
    captureStaffSession: () => staff, isStaffSessionCurrent: session => session === staff,
    createAuthenticatedTaskGuard: () => ({begin: () => 1, current: () => true, cancel: () => {}}),
    showStatus(el, message) { el.textContent = message; },
  };
  window.fetch = async (url, {headers, body}) => {
    assert.equal(headers.Authorization, 'Bearer staff-token');
    writes.push([url, JSON.parse(body)]);
    rows.subscriptions = [{
      membership_id: 'membership', contact_id: 'contact', billing_plan_id: 'plan', managed: true,
      status: 'pending', can_link: true, provider_customer_id: 'private-id',
    }];
    return Response.json({url: '/pay/subscription/#synthetic_setup_link'});
  };
  if (module === 'portal-client-billing.js') window.eval(read('portal-billing.js'));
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

test('Manage Billing reads and saves plan details without gateway settings or identifiers', async t => {
  const { window, el, reads, writes, open } = fixture(t, 'portal-client-billing.js', {
    program_catalog: [],
    billing_plans: [{ id: 'plan', name: 'Monthly', billing_interval: 'monthly', interval_count: 1, amount_cents: 9900, currency: 'CAD' }],
    client_memberships: [{ id: 'membership', status: 'active' }],
  });
  await open('ra:contact-opened', { contact: { id: 'contact' }, contactId: 'contact' });
  el('client-billing-manage').click();
  const form = el('client-billing-form');
  assert.equal(el('client-billing-modal').getAttribute('aria-hidden'), 'false');
  assert.doesNotMatch(form.outerHTML, /provider|gateway|customer-id|subscription-id|private-id/i);
  assert.equal(reads.has('membership_subscriptions'), false);
  assert.deepEqual(reads.get('staff_billing_subscription_list'), {p_contact: 'contact'});
  assert.doesNotMatch(reads.get('billing_plans'), /provider|gateway|\*/i);
  assert.equal(el('client-billing-subscription-status').tagName, 'OUTPUT');
  el('client-billing-plan').value = 'plan';
  form.insertAdjacentHTML('beforeend', '<input id="client-billing-provider" name="p_provider" value="other">');
  form.requestSubmit();
  await settle();
  assert.deepEqual(writes, [['/api/billing-subscriptions/staff-assign', {
    membership_id: 'membership', billing_plan_id: 'plan',
  }]]);
  assert.equal(el('client-billing-subscription-status').textContent, 'Pending payment setup');
  assert.doesNotMatch(form.outerHTML + el('client-billing-summary').outerHTML, /private-id/i);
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
  assert.equal(reads.has('journey_enrollment_activations'), false);
  assert.deepEqual(reads.get('staff_enrollment_billing_summary'), {p_journey_id: 'journey'});
  assert.doesNotMatch(reads.get('payment_records'), /\*|provider|merchant_route|reference/);
  const history = el('override-payment-history');
  assert.match(history.textContent, /Historical payment/);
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
