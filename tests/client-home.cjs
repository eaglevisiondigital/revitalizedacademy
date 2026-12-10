const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { JSDOM } = require('jsdom');

const html = readFileSync('member/app/index.html', 'utf8');
const script = readFileSync('member/app/client-home.js', 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));

function fixture(access, hash = '', habitRpc, dashboard = false, taskRows = []) {
  const dom = new JSDOM(html, {
    runScripts: 'outside-only',
    url: 'https://preview.example.invalid/member/app/' + hash,
  });
  const { window } = dom;
  const changes = [];
  const requests = [];
  let member = { id: 'client-a' };
  let authEvent;
  window.RVA_ENV = { supabaseUrl: 'https://auth.example.invalid', supabaseKey: 'fixture' };
  window.supabase = {
    createClient: () => ({
      auth: {
        getUser: async () => ({ data: { user: member } }),
        onAuthStateChange: callback => { authEvent = callback; },
      },
      rpc: async (name, args) => {
        requests.push({ name, args });
        if (name === 'get_my_client_migration_access') return access(member);
        if (name === "get_my_client_workspace_tasks") return { data: taskRows };
        if (habitRpc) return habitRpc(name, args);
        if (name === 'get_my_scheduled_habit_details') return { data: [] };
        throw Error('Unexpected RPC ' + name);
      },
    }),
  };
  window.RvaClientCourses = {
    mount({ root, isCurrent, userId }) {
      const mount = { userId, isCurrent, disposed: false };
      changes.push(mount);
      root.textContent = 'Private course content';
      return () => { mount.disposed = true; };
    },
  };
  if (dashboard) window.eval(readFileSync('member/client-dashboard.js', 'utf8'));
  window.eval(script);
  return {
    dom, window, changes, requests,
    switchAccount(user) {
      member = user;
      authEvent('SIGNED_IN', { user });
    },
  };
}

test('a deep link mounts only after a verified client grant and unmounts on navigation', async () => {
  let authorize;
  const access = new Promise(resolve => { authorize = resolve; });
  const { dom, window, changes } = fixture(() => access, '#courses');
  try {
    const workspace = window.document.getElementById('client-workspace');
    await flush();
    assert.equal(workspace.hidden, true);
    assert.equal(changes.length, 0);
    authorize({ data: { contact_id: 'contact-a', first_name: 'Preview' } });
    await flush();
    assert.equal(workspace.hidden, false);
    assert.equal(changes.length, 1);
    assert.equal(changes[0].userId, 'client-a');
    assert.equal(changes[0].isCurrent(), true);
    window.location.hash = 'home';
    window.dispatchEvent(new window.HashChangeEvent('hashchange'));
    assert.equal(changes[0].isCurrent(), false);
    assert.equal(changes[0].disposed, true);
    assert.equal(window.document.getElementById('client-feature').textContent, '');
  } finally {
    dom.window.close();
  }
});

test('a session switch clears the previous client while its replacement is reauthorized', async () => {
  const { dom, window, changes, switchAccount } = fixture(member => member.id === 'client-a'
    ? { data: { contact_id: 'contact-a' } }
    : new Promise(() => {}), '#courses');
  try {
    await flush();
    assert.equal(changes[0].isCurrent(), true);
    switchAccount({ id: 'client-b' });
    assert.equal(window.document.getElementById('client-workspace').hidden, true);
    assert.equal(window.document.getElementById('client-feature').textContent, '');
    assert.equal(changes[0].isCurrent(), false);
    assert.equal(changes[0].disposed, true);
  } finally {
    dom.window.close();
  }
});


const clientAccess = () => ({ data: { contact_id: 'contact-a' } });
const firstHabit = { id: 'walk', title: 'Walk after lunch', target_per_period: 15, unit: 'minutes', value: null };
const secondHabit = { id: 'read', title: 'Read for ten minutes', target_per_period: 10, unit: 'minutes', value: null };
const getHabits = 'get_my_scheduled_habit_details';
const checkIn = 'check_in_my_client_migration_habit';
const checkInButtons = window => [...window.document.querySelectorAll('#client-habits button')];
const feedback = window => window.document.querySelector('#client-habits [role="status"]').textContent;

test('overlapping readbacks leave both persisted habits checked in', async () => {
  const readbacks = [];
  let initial = true;
  const { dom, window, requests } = fixture(clientAccess, '#home', name => {
    if (name === checkIn) return { data: null };
    assert.equal(name, getHabits);
    if (initial) {
      initial = false;
      return { data: [firstHabit, secondHabit] };
    }
    return new Promise(resolve => readbacks.push(resolve));
  });
  try {
    await flush();
    for (const button of checkInButtons(window)) button.click();
    await flush();
    assert.deepEqual(requests.filter(request => request.name === checkIn)
      .map(request => request.args.p_habit_id), ['walk', 'read']);
    assert.equal(readbacks.length, 2);
    readbacks[1]({ data: [{ ...firstHabit, value: 15 }, { ...secondHabit, value: 10 }] });
    await flush();
    readbacks[0]({ data: [{ ...firstHabit, value: 15 }, secondHabit] });
    await flush();
    assert.deepEqual(checkInButtons(window).map(button => [button.textContent, button.disabled]),
      [['Checked in', true], ['Checked in', true]]);
  } finally {
    dom.window.close();
  }
});

test('a save is confirmed against the same date and can be retried after a no-op', async () => {
  let writes = 0;
  const { dom, window, requests } = fixture(clientAccess, '#home', name => {
    if (name === checkIn) {
      writes++;
      return { data: null };
    }
    assert.equal(name, getHabits);
    return { data: [{ ...firstHabit, value: writes > 1 ? 15 : null }] };
  });
  try {
    await flush();
    checkInButtons(window)[0].click();
    await flush();
    assert.match(feedback(window), /could not be confirmed/i);
    assert.equal(checkInButtons(window)[0].disabled, false);
    checkInButtons(window)[0].click();
    await flush();
    assert.equal(checkInButtons(window)[0].textContent, 'Checked in');
    assert.equal(feedback(window), 'Walk after lunch check-in saved.');
    const dates = requests.filter(request => [getHabits, checkIn].includes(request.name))
      .map(request => request.args.p_date);
    assert.equal(new Set(dates).size, 1);
    assert.match(dates[0], /^\d{4}-\d{2}-\d{2}$/);
  } finally {
    dom.window.close();
  }
});

test('the Home retry reloads habits even when the Home hash has not changed', async () => {
  let reads = 0;
  const { dom, window } = fixture(clientAccess, '#home', name => {
    assert.equal(name, getHabits);
    return ++reads === 1 ? { error: Error('network') } : { data: [firstHabit] };
  });
  try {
    await flush();
    assert.equal(checkInButtons(window)[0].textContent, 'Retry habits');
    checkInButtons(window)[0].click();
    await flush();
    assert.equal(reads, 2);
    assert.equal(window.location.hash, '#home');
    assert.equal(checkInButtons(window)[0].textContent, 'Check in');
  } finally {
    dom.window.close();
  }
});

test('an open Home reloads a new local day before sending a check-in', async () => {
  let today = 5;
  const { dom, window, requests } = fixture(clientAccess, '#home', name => {
    assert.equal(name, getHabits);
    return { data: [firstHabit] };
  });
  const RealDate = window.Date;
  window.Date = class extends RealDate {
    constructor(...args) {
      if (args.length) super(...args);
      else super(2026, 11, today, 12);
    }
  };
  try {
    await flush();
    today = 6;
    checkInButtons(window)[0].click();
    await flush();
    assert.deepEqual(requests.filter(request => request.name === getHabits)
      .map(request => [request.name, request.args.p_date]), [[getHabits, '2026-12-05'], [getHabits, '2026-12-06']]);
    assert.equal(checkInButtons(window)[0].disabled, false);
  } finally {
    dom.window.close();
  }
});

test('the guarded dashboard retries a check-in with the same key and reads it on reload', async () => {
  const habitId = '58d466b9-f1b2-4743-8424-47913c1d1656';
  let checkedIn = false;
  let attempts = 0;
  const dashboardRpc = (name, args) => {
    if (name === getHabits) return { data: [] };
    if (name === 'get_my_client_dashboard') {
      return { data: { first_name: 'Synthetic', date: args.p_date, habits: [{
        id: habitId, name: 'Walk after lunch', target: 15, unit: 'minutes',
        completed: checkedIn, value: checkedIn ? 15 : 0,
      }] } };
    }
    assert.equal(name, 'sync_my_habit_checkin');
    assert.equal(args.p_habit_id, habitId);
    assert.equal(args.p_value, 15);
    checkedIn = ++attempts === 2;
    return { data: { status: 'ok', record_id: 'checkin-fixture' } };
  };
  const first = fixture(clientAccess, '#dashboard', dashboardRpc, true);
  try {
    await flush();
    const { window, requests } = first;
    const panel = window.document.getElementById('client-dashboard-habits');
    const button = panel.querySelector('button');
    assert.equal(button.textContent, 'Check in');
    button.click();
    button.click();
    await flush();
    assert.equal(attempts, 1);
    assert.equal(button.disabled, false);
    assert.match(panel.querySelector('[role=status]').textContent, /could not be confirmed/);
    button.click();
    await flush();
    assert.equal(button.textContent, 'Done');
    assert.equal(panel.querySelector('.dashboard-badge').textContent, '100% Complete');
    const writes = requests.filter(({ name }) => name === 'sync_my_habit_checkin');
    assert.ok(writes[0].args.p_idempotency_key.length >= 8);
    assert.equal(writes[1].args.p_idempotency_key, writes[0].args.p_idempotency_key);
    const dates = requests.filter(({ args }) => args).map(({ args }) => args.p_date || args.p_checkin_date);
    assert.equal(new Set(dates).size, 1);
  } finally {
    first.dom.window.close();
  }
  const reloaded = fixture(clientAccess, '#home', dashboardRpc, true);
  try {
    await flush();
    const panel = reloaded.window.document.getElementById('client-dashboard-habits');
    assert.equal(panel.querySelector('button'), null);
    assert.equal(panel.querySelector('.dashboard-list-status').textContent, 'Done');
    assert.equal(panel.querySelector('.dashboard-badge').textContent, '100% Complete');
    assert.deepEqual(reloaded.requests.map(({ name }) => name), ['get_my_client_migration_access', getHabits, 'get_my_client_dashboard', 'get_my_client_workspace_tasks']);
  } finally {
    reloaded.dom.window.close();
  }
});


test('the member Home renders an assigned task and labels coach provenance', async () => {
  const task = { title: 'Plan a short walk', status: 'assigned', instructions: 'Choose a time.' };
  const { dom, window } = fixture(clientAccess, '#home',
    () => ({ data: [{ ...firstHabit, coach_assigned: true, instructions: 'Wear comfortable shoes.' }] }), false, [task]);
  try {
    await flush();
    assert.match(window.document.getElementById('client-tasks').textContent, /Plan a short walkAssignedChoose a time/);
    assert.match(window.document.getElementById('client-habits').textContent, /Coach-assigned.*Wear comfortable shoes/);
  } finally {
    dom.window.close();
  }
});
