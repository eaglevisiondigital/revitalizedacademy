const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { JSDOM } = require('jsdom');
const { tick } = require('./helpers/member-health-fixture.cjs');

const family = join(__dirname, '../member/family');
const html = readFileSync(join(family, 'index.html'), 'utf8');
const source = readFileSync(join(family, 'family.js'), 'utf8');

const adult = { household_member_id: 'parent-a', first_name: 'Avery', last_name: 'Maple', is_primary: true, relationship_type: 'self' };
const child = {
  household_member_id: 'child-a', first_name: 'Robin', last_name: 'Maple', is_primary: false,
  relationship_type: 'child', sex: 'female', date_of_birth: '2014-04-15', email: 'robin@example.test'
};
const household = { household_id: 'household-a', household_name: 'Maple household', household_type: 'family' };
const ok = data => ({ data, error: null });

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

function fixture(t, options = {}) {
  const dom = new JSDOM(html, { url: 'https://local.example.test/member/family/', runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  const { window } = dom;
  const byId = id => window.document.getElementById(id);
  const dialog = byId('family-dialog');
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; };
  window.confirm = () => true;
  window.RVA_ENV = { supabaseUrl: 'http://127.0.0.1:54521', supabaseKey: 'sb_publishable_synthetic' };

  let user = options.user === undefined ? 'member-a' : options.user;
  let authListener;
  const calls = [];
  function emit(event, nextUser) {
    user = nextUser;
    authListener(event, user ? { user: { id: user } } : null);
  }
  const views = {
    my_member_entitlements: { limit_value: 5 },
    my_family_hub_summary: household,
    my_household: [adult, child],
    my_family_requests: [],
    my_app_runtime: { config: {} },
    my_goals: [{ title: 'Walk together', status: 'active' }],
    my_family_wellness_summary: null,
    my_family_calendar_summary: []
  };
  const client = {
    auth: {
      async getUser() {
        calls.push({ name: 'getUser' });
        return ok({ user: user ? { id: user } : null });
      },
      onAuthStateChange(listener) { authListener = listener; },
      async signOut() {
        emit('SIGNED_OUT', null);
        return ok(null);
      }
    },
    async rpc(name, args) {
      calls.push({ name, args: args && JSON.parse(JSON.stringify(args)) });
      if (name === 'member_paid_access_allowed') return ok(options.paid ?? true);
      assert.equal(name, 'request_my_family_change');
      return options.submit ? options.submit(args) : ok('request-a');
    },
    from(name) {
      assert.ok(Object.hasOwn(views, name), name);
      const steps = [];
      calls.push({ name, steps });
      const sessionUser = user;
      const query = {
        then(resolve, reject) {
          const result = options.read?.(name, sessionUser, steps);
          return Promise.resolve(result === undefined ? ok(views[name]) : result).then(resolve, reject);
        }
      };
      for (const method of ['select', 'eq', 'order', 'limit', 'maybeSingle', 'in', 'gte', 'lt']) {
        query[method] = (...args) => { steps.push([method, ...args]); return query; };
      }
      return query;
    }
  };
  window.supabase = { createClient: () => client };
  window.eval(source);
  return { byId, calls, dialog, emit, document: window.document };
}

for (const scenario of [
  { name: 'signed-out visitors', options: { user: null }, calls: ['getUser'], status: /Sign in/ },
  { name: 'members without active paid access', options: { paid: false }, calls: ['getUser', 'member_paid_access_allowed'], status: /active member access/ },
  { name: 'members without family entitlement', options: { read: name => name === 'my_member_entitlements' ? ok(null) : undefined }, calls: ['getUser', 'member_paid_access_allowed', 'my_member_entitlements'], status: /include family profiles/ }
]) {
  test(`Family Hub keeps family data unloaded for ${scenario.name}`, async t => {
    const { byId, calls } = fixture(t, scenario.options);
    await tick();
    assert.deepEqual(calls.map(call => call.name), scenario.calls);
    assert.match(byId('family-status').textContent, scenario.status);
    assert.equal(byId('family-overview').hidden, true);
    assert.equal(byId('family-members').children.length, 0);
  });
}

test('Family Hub discards an earlier account response after switching accounts', async t => {
  const oldProfiles = deferred();
  const { byId, calls, emit, document } = fixture(t, {
    read(name, user) {
      if (user === 'member-a' && name === 'my_household') return oldProfiles.promise;
      if (user === 'member-b' && name === 'my_household') return ok([{ ...adult, first_name: 'Sam', last_name: 'Cedar' }]);
      if (user === 'member-b' && name === 'my_family_hub_summary') return ok({ ...household, household_id: 'household-b', household_name: 'Cedar household' });
    }
  });
  await tick();
  assert(calls.some(call => call.name === 'my_household'));
  emit('SIGNED_IN', 'member-b');
  await tick();
  oldProfiles.resolve(ok([adult, child]));
  await tick();
  assert.equal(byId('family-name').textContent, 'Cedar household');
  assert.match(byId('family-members').textContent, /Sam Cedar/);
  assert.doesNotMatch(document.body.textContent, /Maple/);
});

test('Family Hub clears private rows and the form on logout even during a request', async t => {
  const pending = deferred();
  const { byId, calls, dialog, document, emit } = fixture(t, { submit: () => pending.promise });
  await tick();
  document.querySelector('#family-members button').click();
  const { elements } = byId('family-form');
  assert.equal(dialog.open, true);
  assert.equal(elements.email.value, child.email);
  byId('family-submit').click();
  assert.equal(calls.filter(call => call.name === 'request_my_family_change').length, 1);
  emit('SIGNED_OUT', null);
  assert.equal(dialog.open, false);
  assert.equal(elements.email.value, '');
  assert.equal(byId('family-members').children.length, 0);
  assert.equal(byId('family-goals').children.length, 0);
  pending.resolve(ok('request-a'));
  await tick();
  assert.match(byId('family-status').textContent, /Sign in/);
  assert.doesNotMatch(document.body.textContent, /Robin Maple|Request submitted/);
});

test('Family Hub submits existing staff-reviewed add, edit and removal requests', async t => {
  const addRequest = deferred();
  const { byId, calls, document } = fixture(t, {
    submit: args => args.p_request_type === 'add_member' ? addRequest.promise : ok('request-a')
  });
  await tick();
  assert.equal(document.querySelector('#family-members li:first-child button'), null);
  assert.match(byId('family-kid-members').textContent, /Robin Maple/);
  assert.doesNotMatch(byId('family-kid-members').textContent, /Avery Maple/);
  const { elements } = byId('family-form');
  const formSubmit = byId('family-submit');
  byId('family-add').click();
  elements.firstName.value = ' Taylor ';
  elements.relationship.value = 'dependent';
  elements.sex.value = 'male';
  formSubmit.click();
  assert.equal(formSubmit.disabled, true);
  formSubmit.click();
  addRequest.resolve(ok('request-add'));
  await tick();
  assert.match(byId('family-status').textContent, /submitted for review/);

  document.querySelector('#family-members button').click();
  elements.firstName.value = 'Robin Updated';
  formSubmit.click();
  await tick();
  const confirmEdit = byId('family-status').textContent;

  document.querySelector('#family-members button').click();
  byId('family-remove').click();
  await tick();
  assert.match(confirmEdit, /submitted for review/);
  assert.match(byId('family-status').textContent, /submitted for review/);

  const requests = calls.filter(call => call.name === 'request_my_family_change').map(call => call.args);
  assert.deepEqual(requests, [
    { p_request_type: 'add_member', p_target_household_member_id: null, p_first_name: 'Taylor', p_last_name: null, p_relationship_type: 'dependent', p_sex: 'male', p_date_of_birth: null, p_email: null, p_notes: null },
    { p_request_type: 'update_member', p_target_household_member_id: child.household_member_id, p_first_name: 'Robin Updated', p_last_name: 'Maple', p_relationship_type: 'child', p_sex: 'female', p_date_of_birth: '2014-04-15', p_email: child.email, p_notes: null },
    { p_request_type: 'remove_member', p_target_household_member_id: child.household_member_id, p_first_name: null, p_last_name: null, p_relationship_type: null, p_sex: null, p_date_of_birth: null, p_email: null, p_notes: null }
  ]);
  assert.equal(calls.filter(call => call.name === 'my_family_requests').length, 4);
  assert.match(byId('family-members').textContent, /Robin Maple/);
});

test('Family Hub defaults the calendar off and uses household-scoped shared goals', async t => {
  const { byId, calls } = fixture(t);
  await tick();
  assert.equal(byId('family-tab-calendar').hidden, true);
  assert.equal(byId('family-calendar').hidden, true);
  assert.equal(calls.some(call => call.name === 'my_family_calendar_summary'), false);
  const filters = calls.find(call => call.name === 'my_goals').steps.filter(step => step[0] === 'eq');
  assert.deepEqual(filters, [['eq', 'scope', 'household'], ['eq', 'household_id', household.household_id]]);
  assert.match(byId('family-goals').textContent, /Walk together/);
});

test('Family Hub only loads the flagged calendar on demand, for its own next 14 days', async t => {
  const { byId, calls } = fixture(t, {
    read: name => name === 'my_app_runtime' ? ok({ config: { feature_member_family_vnext: true } }) : undefined
  });
  await tick();
  const tab = byId('family-tab-calendar');
  assert.equal(tab.hidden, false);
  assert.equal(calls.some(call => call.name === 'my_family_calendar_summary'), false);
  tab.click();
  await tick();
  assert.equal(byId('family-calendar').hidden, false);
  assert.equal(tab.getAttribute('aria-selected'), 'true');
  const query = calls.find(call => call.name === 'my_family_calendar_summary');
  assert.deepEqual(query.steps.find(step => step[0] === 'eq'), ['eq', 'household_id', household.household_id]);
  const [, fromColumn, from] = query.steps.find(step => step[0] === 'gte');
  const [, untilColumn, until] = query.steps.find(step => step[0] === 'lt');
  assert.equal(fromColumn, 'item_date');
  assert.equal(untilColumn, 'item_date');
  assert.equal((Date.parse(until) - Date.parse(from)) / 86400000, 14);
});
