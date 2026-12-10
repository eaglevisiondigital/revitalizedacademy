const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { JSDOM } = require('jsdom');

const html = readFileSync('member/app/index.html', 'utf8');
const script = readFileSync('member/app/client-home.js', 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));

function fixture(access, hash = '', habitRpc) {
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
        if (habitRpc) return habitRpc(name, args);
        if (name === 'get_my_scheduled_habits') return { data: [] };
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
const getHabits = 'get_my_scheduled_habits';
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
    assert.deepEqual(requests.filter(request => request.name !== 'get_my_client_migration_access')
      .map(request => [request.name, request.args.p_date]), [[getHabits, '2026-12-05'], [getHabits, '2026-12-06']]);
    assert.equal(checkInButtons(window)[0].disabled, false);
  } finally {
    dom.window.close();
  }
});


test('coach assignments are labeled alongside a newly added personal habit', async () => {
  let added = false;
  const { dom, window, requests } = fixture(clientAccess, '#home', name => {
    if (name === 'create_my_personal_habit') {
      added = true;
      return { data: 'read' };
    }
    assert.equal(name, getHabits);
    const list = [{ ...firstHabit, coach_assigned: true }];
    if (added) list.push(secondHabit);
    return { data: list };
  });
  try {
    await flush();
    const form = window.document.getElementById('client-personal-habit');
    form.elements.title.value = secondHabit.title;
    form.elements.frequency.value = 'weekly';
    form.requestSubmit();
    await flush();
    const rows = [...window.document.querySelectorAll('#client-habits li')];
    assert.equal(rows.length, 2);
    assert.match(rows[0].textContent, /Coach-assigned/);
    assert.doesNotMatch(rows[1].textContent, /Coach-assigned/);
    const { args } = requests.find(({ name }) => name === 'create_my_personal_habit');
    assert.equal(args.p_title, secondHabit.title);
    assert.equal(args.p_frequency, 'weekly');
    assert.equal(args.p_target, 1);
  } finally {
    dom.window.close();
  }
});
