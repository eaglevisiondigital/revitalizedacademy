const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const test = require('node:test');
const {JSDOM} = require('jsdom');

const tick = () => new Promise(resolve => setImmediate(resolve));
const html = readFileSync('portal/index.html', 'utf8');
const origin = 'https://billing-preview.example.test';
const setupLink = origin + '/pay/subscription/#synthetic_test_setup_token';

function fixture(t, {finance = true, david = false} = {}) {
  const {window} = new JSDOM(html, {runScripts: 'outside-only', url: origin + '/portal/'});
  t.after(() => window.close());
  const document = window.document;
  const el = id => document.getElementById(id);
  const data = {finance, david, plans: [], subscriptions: [], requests: [], reads: []};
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
    if (path.endsWith('portal-billing-provider-status')) {
      return {ok: data.david, json: async () => ({status: 'test'})};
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

test('the provider response is rendered only for the authorized account and cleared when access resets', async t => {
  const {data, el, event} = fixture(t, {david: true});
  event('ra:contact-opened', {contactId: 'contact'});
  await tick();
  el('client-billing-manage').click();
  await tick();
  assert.equal(el('client-billing-connection').textContent, 'NMI · Connected — test mode');
  data.finance = false;
  event('ra:staff-access-reset');
  assert.equal(el('client-billing-connection'), null);
  assert.equal(el('client-billing-modal').getAttribute('aria-hidden'), 'true');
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
