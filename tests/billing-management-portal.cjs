const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const test = require('node:test');
const {JSDOM} = require('jsdom');

const tick = () => new Promise(resolve => setImmediate(resolve));
const html = readFileSync('portal/index.html', 'utf8');
const origin = 'https://billing-preview.example.test';
const setupLink = origin + '/pay/subscription/#synthetic_test_setup_token';

function fixture(t, {finance = true, refundReview = false} = {}) {
  const {window} = new JSDOM(html, {runScripts: 'outside-only', url: origin + '/portal/'});
  t.after(() => window.close());
  const document = window.document;
  const el = id => document.getElementById(id);
  const data = {finance, plans: [], subscriptions: [], requests: [], reads: []};
  const staffSession = {userId: 'test-staff', epoch: 0};
  const db = {
    auth: {getSession: async () => ({data: {session: {user: {id: 'test-staff'}, access_token: 'test-token'}}})},
    async rpc(name, body) {
      assert.equal(name, 'staff_billing_subscription_list');
      data.reads.push({name, body});
      return {data: data.subscriptions};
    },
    from(name) {
      data.reads.push({name});
      const filters = {};
      let write = null;
      let method = null;
      const result = () => {
        if (name === 'program_catalog') return {data: [{program_code: 'test', name: 'Test program', active: true}]};
        if (name === 'client_access') return {data: {membership_id: 'membership'}};
        if (name === 'client_memberships') return {data: {id: 'membership', program_code: 'test'}};
        assert.equal(name, 'billing_plans');
        if (method === 'insert') {
          assert.equal(write.currency, 'CAD');
          assert.equal(write.amount_cents, 7900);
          data.plans.push({id: 'plan', ...write});
          return {data: {id: 'plan'}};
        }
        if (method === 'update') {
          assert.equal(filters.id, 'plan');
          Object.assign(data.plans[0], write);
          return {data: {id: 'plan'}};
        }
        return {data: data.plans.filter(plan => filters.active === undefined || plan.active === filters.active)};
      };
      const query = {
        select: () => query,
        order: () => query,
        in: () => query,
        eq: (column, value) => { filters[column] = value; return query; },
        insert: value => { write = value; method = 'insert'; return query; },
        update: value => { write = value; method = 'update'; return query; },
        then: resolve => resolve(result()),
        maybeSingle: async () => result(),
        single: async () => result(),
      };
      return query;
    },
  };
  const sessionCurrent = session => session === staffSession;
  window.RA_PORTAL = {
    authClient: db,
    hasPermission: key => key === 'finance.manage' && data.finance,
    captureStaffSession: () => staffSession,
    isStaffSessionCurrent: sessionCurrent,
    createAuthenticatedTaskGuard() {
      let generation = 0;
      return {
        begin: () => ++generation,
        cancel: () => generation++,
        current: value => value === generation,
      };
    },
    formatDate: value => String(value),
    titleCase: value => value.replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase()),
    showStatus(target, value) { target.textContent = value; },
  };
  window.fetch = async (path, init) => {
    assert.equal(init.headers.Authorization, 'Bearer test-token');
    data.requests.push({path, body: init.body && JSON.parse(init.body)});
    if (path === '/api/billing-subscriptions/staff-refund') {
      const {subscription_id, contact_id, attempt_id, reason} = JSON.parse(init.body);
      const subscription = data.subscriptions.find(row => row.subscription_id === subscription_id && row.contact_id === contact_id);
      const payment = subscription.payments.find(row => row.attempt_id === attempt_id && row.can_refund);
      payment.can_refund = refundReview;
      payment.refunds.push({
        status: refundReview ? 'review' : 'succeeded', amount_cents: payment.amount_cents,
        issued_by_name: 'Test staff', issued_at: '2026-12-14', reason,
      });
      return refundReview ? {ok: false, status: 503, json: async () => ({error: 'provider_response_uncertain'})}
        : {ok: true, json: async () => ({status: 'succeeded'})};
    }
    assert.equal(path, '/api/billing-subscriptions/staff-assign');
    data.subscriptions = [{
      subscription_id: 'subscription', membership_id: 'membership', contact_id: 'contact',
      billing_plan_id: 'plan', billing_plan_name: 'Preview CAD plan', amount_cents: 7900,
      currency: 'CAD', billing_interval: 'monthly', interval_count: 1, managed: true, can_link: true,
      status: 'pending', client_name: 'TEST Client',
    }];
    return {ok: true, json: async () => ({url: setupLink})};
  };
  for (const script of ['portal-billing.js', 'portal-client-billing.js']) {
    window.eval(readFileSync('portal/' + script, 'utf8'));
  }
  const event = (name, detail) => document.dispatchEvent(new window.CustomEvent(name, {detail}));
  const submit = id => el(id).dispatchEvent(new window.Event('submit', {bubbles: true, cancelable: true}));
  return {data, document, el, event, submit};
}

test('a CAD plan appears in Subscriptions and Manage Billing without any provider controls', async t => {
  const {data, document, el, event, submit} = fixture(t);
  event('ra:permissions-loaded');
  await tick();
  el('billing-new-plan').click();
  el('billing-plan-name').value = 'Preview CAD plan';
  el('billing-plan-amount').value = '79';
  el('billing-plan-program').value = 'test';
  submit('billing-plan-form');
  await tick();
  assert.match(el('billing-plan-list').textContent, /Preview CAD plan/);
  assert.match(el('billing-plan-list').textContent, /CAD.*79/);

  event('ra:contact-opened', {contactId: 'contact'});
  await tick();
  el('client-billing-manage').click();
  await tick();
  assert.match(el('client-billing-plan').options[1].textContent, /Preview CAD plan/);
  assert.deepEqual(data.requests, []);
  assert.equal(el('client-billing-connection'), null);
  assert.equal(document.querySelectorAll('#client-billing-summary').length, 1);
  assert.doesNotMatch(el('client-billing-modal').textContent, /Provider customer ID|Provider subscription ID|NMI/);

  el('client-billing-plan').value = 'plan';
  submit('client-billing-form');
  await tick();
  const assignment = data.requests.at(-1);
  assert.deepEqual(assignment.body, {membership_id: 'membership', billing_plan_id: 'plan'});
  assert.equal(el('client-billing-actions').querySelector('input').value, setupLink);
  assert.match(el('client-billing-summary').textContent, /Not scheduled/);
  assert.match(el('billing-operations-list').textContent, /TEST Client/);
  assert.match(el('client-billing-subscription-status').textContent, /Pending payment setup/);

  const subscription = data.subscriptions[0];
  Object.assign(subscription, {
    status: 'past_due', can_retry: true, next_charge_at: '2026-12-15', last_failure_at: '2026-12-12',
    failure_category: 'payment_declined',
  });
  el('billing-plan-list').querySelector('button').click();
  el('billing-plan-amount').value = '99';
  submit('billing-plan-form');
  await tick();
  assert.match(el('billing-plan-list').textContent, /CAD.*99/);
  assert.match(el('client-billing-summary').textContent, /CAD.*79/);
  assert.match(el('billing-operations-list').textContent, /Card declined/);
  assert.match(el('client-billing-failure').textContent, /Card declined.*2026-12-12/);
});

function addPaidSubscription(data) {
  data.subscriptions.push({
    subscription_id: 'subscription', membership_id: 'membership', contact_id: 'contact',
    billing_plan_id: 'plan', billing_plan_name: 'Preview CAD plan', amount_cents: 7900,
    currency: 'CAD', billing_interval: 'monthly', interval_count: 1, managed: true, status: 'active',
    payments: [
      {attempt_id: 'paid-attempt', amount_cents: 7900, occurred_at: '2026-12-13', can_refund: true, refunds: []},
      {attempt_id: 'no-refund', amount_cents: 4900, occurred_at: '2026-12-12', can_refund: false, refunds: []},
    ],
  });
}

test('finance staff records a full refund from the scoped charge and sees both audit entries', async t => {
  const {data, el, event, submit} = fixture(t);
  addPaidSubscription(data);
  event('ra:contact-opened', {contactId: 'different-contact'});
  await tick();
  el('client-billing-manage').click();
  assert.equal(el('client-billing-actions').querySelector('.client-billing-history'), null);
  event('ra:contact-opened', {contactId: 'contact'});
  await tick();
  el('client-billing-manage').click();
  const history = () => el('client-billing-actions').querySelector('.client-billing-history');
  assert.match(history().textContent, /Charge.*CAD.*79.*2026-12-13/);
  assert.equal(history().querySelectorAll('button').length, 1);
  history().querySelector('button').click();
  const form = el('client-billing-refund-form');
  assert.match(form.textContent, /Issue full refund/);
  const reason = form.querySelector('textarea');
  reason.value = ' ';
  submit(form.id);
  assert.match(el('client-billing-form-status').textContent, /refund reason/);
  assert.deepEqual(data.requests, []);

  reason.value = 'Preview acceptance <test>';
  submit(form.id);
  submit(form.id);
  await tick();
  assert.deepEqual(data.requests, [{
    path: '/api/billing-subscriptions/staff-refund',
    body: {contact_id: 'contact', subscription_id: 'subscription', attempt_id: 'paid-attempt', reason: 'Preview acceptance <test>'},
  }]);
  assert.equal(el(form.id), null);
  assert.match(el('client-billing-form-status').textContent, /Full refund recorded/);
  assert.match(history().textContent, /Charge.*CAD.*79.*Refund.*Refunded.*CAD.*79.*2026-12-14.*Test staff/);
  assert.match(history().textContent, /Preview acceptance <test>/);
  assert.equal(history().querySelector('test'), null);
  assert.equal(history().querySelector('button'), null);

  data.finance = false;
  event('ra:staff-access-reset');
  assert.equal(history(), null);
  assert.equal(el('client-billing-modal').getAttribute('aria-hidden'), 'true');
});

test('an uncertain refund refreshes the attempt and displays review instead of allowing a duplicate', async t => {
  const {data, el, event, submit} = fixture(t, {refundReview: true});
  addPaidSubscription(data);
  event('ra:contact-opened', {contactId: 'contact'});
  await tick();
  el('client-billing-manage').click();
  const history = () => el('client-billing-actions').querySelector('.client-billing-history');
  history().querySelector('button').click();
  const form = el('client-billing-refund-form');
  form.querySelector('textarea').value = 'Preview refund review';
  submit(form.id);
  await tick();
  assert.match(el('client-billing-form-status').textContent, /Refund status could not be confirmed/);
  assert.match(history().textContent, /Refund.*Needs review.*Test staff/);
  assert.equal(history().querySelector('button'), null);
  assert.equal(data.requests.length, 1);
});

test('a coach cannot trigger billing loads by opening the client record or dispatching permissions updates', async t => {
  const {data, el, event} = fixture(t, {finance: false});
  event('ra:permissions-loaded');
  event('ra:contact-opened', {contactId: 'contact'});
  el('client-billing-manage').click();
  await tick();
  assert.deepEqual(data.reads, []);
  assert.deepEqual(data.requests, []);
  assert.ok(el('billing-operations-panel').classList.contains('hidden'));
  assert.ok(el('client-billing-section').classList.contains('hidden'));
});
