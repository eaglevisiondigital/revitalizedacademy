const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const test = require('node:test');
const {JSDOM} = require('jsdom');

const html = readFileSync('portal/index.html', 'utf8');
const script = readFileSync('portal/portal-billing.js', 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

function fixture(t) {
  const {window} = new JSDOM(html, {runScripts: 'outside-only', url: 'https://billing.example.test/portal/'});
  t.after(() => window.close());
  const {document} = window;
  const el = name => document.getElementById('billing-members' + (name ? '-' + name : ''));
  const model = {manage: true, reads: 0, opened: [], rows: []};
  window.RA_PORTAL = {
    authClient: {
      async rpc(name) {
        if (name === 'staff_billing_subscription_list') return {data: []};
        assert.equal(name, 'staff_billing_members_by_plan');
        model.reads++;
        return model.reply || {data: model.rows};
      },
      from: () => ({select: () => ({order: () => ({data: []})})}),
    },
    hasPermission: key => key === 'finance.manage' && model.manage,
    captureStaffSession: () => model.manage ? {} : null,
    createAuthenticatedTaskGuard() {
      let revision = 0;
      return {begin: () => ++revision, current: id => revision === id, cancel: () => revision++};
    },
    openContact: id => model.opened.push(id),
    showStatus: () => {},
    titleCase: value => value.replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase()),
  };
  window.eval(script);
  const event = name => document.dispatchEvent(new window.CustomEvent(name));
  async function expand() {
    const toggled = new Promise(resolve => el().addEventListener('toggle', resolve, {once: true}));
    el().open = true;
    await toggled;
    await tick();
  }
  function filter(name, value) {
    el(name).value = value;
    assert.equal(el(name).value, value);
    el(name).dispatchEvent(new window.Event('change'));
  }
  return {model, el, event, expand, filter};
}

const base = {
  program_code: 'p', program_name: 'Test program',
  enrollment_plan_code: 'annual', enrollment_plan_name: 'Annual plan',
};
const recurring = {...base, billing_plan_id: 'a', billing_plan_name: 'Plan A'};
const rows = [
  {...recurring, contact_id: 'one', client_name: 'Client <one>', billing_state: 'current'},
  {...recurring, contact_id: 'two', client_name: 'Client Two', billing_state: 'past_due'},
  {...base, billing_plan_id: 'b', billing_plan_name: 'Plan B', contact_id: 'three',
    client_name: 'Client Three', billing_state: 'unpaid', billing_detail: 'refunded'},
  {...base, contact_id: 'four', client_name: 'Client Four', billing_state: 'no_billing_set'},
];

test('finance staff can combine a plan and a billing state, including enrollments with no billing', async t => {
  const {model, el, event, expand, filter} = fixture(t);
  model.rows = rows;
  event('ra:permissions-loaded');
  await tick();
  assert.equal(model.reads, 0);
  await expand();
  assert.equal(el('list').childElementCount, 4);
  assert.match(el('list').textContent, /Client <one>.*Current.*Past Due.*Unpaid.*Payment refunded.*No Billing Set/);
  assert.equal(el('list').querySelector('one'), null);
  filter('plan', 'billing_plan_id:a');
  assert.equal(el('list').childElementCount, 2);
  filter('state', 'past_due');
  assert.equal(el('list').childElementCount, 1);
  el('list').querySelector('button').click();
  assert.deepEqual(model.opened, ['two']);
  filter('state', 'no_billing_set');
  assert.equal(el('list').childElementCount, 0);
  assert.match(el('status').textContent, /No memberships match/);
  filter('plan', 'enrollment_plan_code:annual');
  assert.match(el('list').textContent, /Client Four/);
  filter('plan', 'program_code:p');
  assert.equal(el('list').childElementCount, 1);
  model.rows = rows.slice(0, 3);
  event('ra:billing-subscription-saved');
  await tick();
  assert.equal(model.reads, 2);
  assert.equal(el('list').childElementCount, 0);
  assert.equal(el('state').value, 'no_billing_set');
});

test('the roster limits rendering, clears stale names on failure and handles empty data', async t => {
  const {model, el, expand} = fixture(t);
  model.rows = Array.from({length: 26}, (_, index) => ({...rows[0], contact_id: String(index)}));
  await expand();
  assert.equal(el('list').childElementCount, 25);
  assert.equal(el('more').hidden, false);
  el('more').click();
  assert.equal(el('list').childElementCount, 26);
  assert.equal(el('more').hidden, true);
  model.reply = {error: {message: 'private diagnostic'}};
  el('refresh').click();
  await tick();
  assert.match(el('status').textContent, /could not be loaded/);
  assert.doesNotMatch(el().textContent, /Client <one>|Plan A|private diagnostic/);
  model.reply = {data: []};
  el('refresh').click();
  await tick();
  assert.match(el('status').textContent, /No memberships to show/);
});

test('role reset cancels a late read and blocks further requests', async t => {
  const {model, el, event, expand} = fixture(t);
  let finish;
  model.reply = new Promise(resolve => { finish = resolve; });
  await expand();
  model.manage = false;
  event('ra:permissions-reset');
  finish({data: rows});
  await tick();
  assert.equal(el().open, false);
  assert.equal(el('list').childElementCount, 0);
  assert.equal(el('plan').options.length, 1);
  el('refresh').click();
  await expand();
  assert.equal(model.reads, 1);
});
