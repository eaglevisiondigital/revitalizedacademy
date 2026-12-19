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
      { id: 'older', status: 'recorded', payment_method: 'paypal', reference_number: 'receipt-0' },
      { id: 'manual', status: 'recorded', payment_method: 'cash', reference_number: 'receipt-1' },
    ],
    program_catalog: [], admin_manual_override_history: [{action:'payment_recorded', completion_method:'interac_etransfer'}],
  });
  window.RA_JOURNEY = {
    getJourney: () => ({ journey_id: 'journey' }),
    getSteps: () => [{ id: 'step', step_key: 'payment_agreement', step_type: 'payment' }],
  };
  await open('ra:open-override', { step_id: 'step' });
  const form = el('override-payment-form');
  assert.doesNotMatch(form.outerHTML, /provider|gateway|paypal|stripe|square|interac|authorize.net|integrated_processor/i);
  for (const table of ['payment_records', 'journey_enrollment_activations']) {
    assert.doesNotMatch(reads.get(table), /\*|provider|merchant_route|reference/);
  }
  const history = el('override-payment-history');
  assert.match(history.textContent, /Integrated Processor/);
  assert.doesNotMatch(history.firstElementChild.textContent, /private-id|Reverse/);
  assert.doesNotMatch(history.textContent, /paypal/i);
  assert.match(history.children[1].textContent, /Manual receipt.*receipt-0.*Reverse/);
  assert.doesNotMatch(el('override-audit-history').textContent, /interac/i);
  assert.match(el('override-audit-history').textContent, /Manual receipt/);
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

test('Billing & Agreements keeps its billing plan and agreement controls without processor navigation', t => {
  const { window } = new JSDOM(read('index.html'), { url:'https://fixture.invalid/portal/', runScripts:'outside-only' });
  t.after(() => window.close());
  window.scrollTo = () => {};
  window.eval(read('portal-shell.js'));
  const { document } = window;
  const billing = document.querySelector('nav .ra-nav-item[data-workspace="billing"]');
  assert.equal(billing.querySelector('.ra-nav-text').textContent, 'Billing & Agreements');
  assert.deepEqual(Array.from(billing.parentNode.querySelectorAll('[data-target]'), item => item.dataset.target),
    ['#billing-operations-panel', '#agreement-library-panel']);
  billing.click();
  assert.equal(document.body.dataset.raWorkspace, 'billing');
  assert.ok(document.querySelector('#billing-operations-panel #billing-new-plan'));
  assert.ok(document.getElementById('billing-plan-form'));
  assert.ok(document.getElementById('agreement-library-panel'));
  assert.doesNotMatch(document.querySelector('nav.office-nav').textContent, /stripe|paypal|square|interac|authorize.net/i);
});

test('enrollment recovery never offers to open or copy a foreign checkout', async t => {
  const origin = 'https://fixture.invalid';
  const path = '/pay/' + 'x'.repeat(43);
  const { window } = new JSDOM(read('index.html'), { url:origin+'/portal/', runScripts:'outside-only' });
  t.after(() => window.close());
  const { document } = window;
  window.RA_PORTAL = {
    authClient: { auth: { getSession: async () => ({data:{session:{access_token:'fixture'}}}) } },
    hasPermission: () => true,
  };
  let url;
  window.fetch = async endpoint => ({ok:true,json:async()=> endpoint.endsWith('staff-list')
    ? [{id:'id',product:'program_plan',status:'pending',currency:'CAD'}] : {url}});
  window.eval(read('portal-payment-requests.js'));
  document.dispatchEvent(new window.CustomEvent('ra:contact-opened', {detail:{contact:{id:'client'}}}));
  await settle();
  const actions = document.querySelector('#payment-requests-list .payment-request-actions');
  actions.querySelector('button').click();
  for (url of ['https://outside.invalid'+path, origin+'.outside.invalid'+path, path+'?redirect=1', 'javascript:alert(1)']) {
    actions.querySelector('button').click();
    await settle();
    assert.equal(actions.querySelector('a'), null);
    assert.doesNotMatch(actions.textContent, /Copy payment link/);
    assert.match(document.getElementById('payment-requests-status').textContent, /unavailable/);
  }
  url = origin + path;
  actions.querySelector('button').click();
  await settle();
  assert.equal(actions.querySelector('a').href, url);
  assert.match(actions.textContent, /Copy payment link/);
});
