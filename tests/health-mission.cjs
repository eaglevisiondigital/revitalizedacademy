'use strict';
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const read = file => readFileSync(resolve(__dirname, '..', file), 'utf8');
const settle = () => new Promise(done => setImmediate(done));
const empty = { can_manage: true, can_edit_start: true, milestones: [] };

function editor(t, rpc) {
  const { window } = new JSDOM(read('portal/index.html'), { runScripts: 'outside-only' });
  t.after(() => window.close());
  const document = window.document;
  Object.defineProperty(document, 'fonts', { value: new window.EventTarget() });
  const panel = document.getElementById('client-health-mission');
  const details = panel.querySelector('details');
  const form = panel.querySelector('form');
  const fields = () => Array.from(form.querySelectorAll('textarea'));
  const fire = event => document.dispatchEvent(new window.CustomEvent(event, { detail: { contactId: 'fixture' } }));
  window.RA_PORTAL = { authClient: { rpc } };
  window.eval(read('portal/portal-health-mission.js'));
  async function open() {
    fire('ra:contact-opened');
    await settle();
    details.open = true;
  }
  function fill(input, text) {
    input.value = text;
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  }
  return { panel, form, fields, fire, open, fill };
}

test('four targets and sixteen habits round-trip past their old limits, including line breaks and markup', async t => {
  let data = empty;
  const calls = [];
  const { open, panel, form, fields, fire, fill } = editor(t, async (name, args) => {
    calls.push([name, args.p_contact_id]);
    if (name === 'set_client_health_mission') {
      data = { ...empty, starts_on: args.p_starts_on, milestones: args.p_milestones.map(row => ({
        ...row, can_edit: row.day !== 10, habits: row.habits.map(title => ({ title }))
      })) };
    }
    return { data };
  });
  await open();
  form.querySelector('input[type=date]').value = '2040-01-02';
  assert.equal(fields().length, 20);
  const values = fields().map((input, index) => {
    const text = index + ' <i>First line</i>\n  ' + 'A longer description. '.repeat(index % 5 === 0 ? 16 : 6) + 'End.';
    fill(input, text);
    return text;
  });
  form.requestSubmit();
  await settle();
  assert.equal(panel.querySelector('[role=status]').textContent, 'Health Mission saved.');
  assert.deepEqual(Array.from(data.milestones, row => row.day), [10,20,30,40]);
  fire('ra:contact-closed');
  assert.equal(fields().length, 0);
  await open();
  assert.deepEqual(fields().map(input => input.value), values);
  assert.equal(panel.querySelector('i'), null);
  assert.equal(fields()[0].matches(':disabled'), true);
  assert.equal(fields()[5].matches(':disabled'), false);
  assert.deepEqual(calls, ['get_client_health_mission','set_client_health_mission','get_client_health_mission']
    .map(name => [name, 'fixture']));
});

test('overlong pastes remain editable, Unicode counts as in Postgres, and whitespace cannot bypass distinct habits', async t => {
  const calls = [];
  const { form, fields, fill, open, panel } = editor(t, async name => {
    calls.push(name);
    return { data: empty };
  });
  await open();
  form.querySelector('input[type=date]').value = '2040-01-02';
  fields().forEach((input, i) => fill(input, 'Step ' + i));
  const [target, first, second] = fields();
  for (const [field, limit] of [[target, 2000], [first, 1000]]) {
    const atLimit = '🚲'.repeat(limit);
    fill(field, atLimit + 'x');
    assert.equal(field.value, atLimit + 'x');
    assert.equal(field.checkValidity(), false);
    form.requestSubmit();
    fill(field, atLimit);
    assert.equal(field.checkValidity(), true);
  }
  fill(first, 'Morning\nwalk');
  fill(second, '  MORNING  walk  ');
  form.requestSubmit();
  await settle();
  assert.match(panel.querySelector('[role=status]').textContent, /four different habits for Day 10/);
  assert.deepEqual(calls, ['get_client_health_mission']);
});

test('fallback sizing grows and shrinks, and stale saves cannot repopulate the drawer after sign-out', async t => {
  let finish;
  const { panel, form, open, fields, fill, fire } = editor(t, async name => {
    if (name === 'get_client_health_mission') return { data: empty };
    return new Promise(resolve => { finish = resolve; });
  });
  await open();
  form.querySelector('input[type=date]').value = '2040-01-02';
  fields().forEach((input, i) => fill(input, 'Step ' + i));
  const field = fields()[0];
  Object.defineProperties(field, {
    clientWidth: { value: 240 }, clientHeight: { value: 60 }, offsetHeight: { value: 62 },
    scrollHeight: { get: () => field.value.length > 100 ? 180 : 60 }
  });
  fill(field, 'A longer target. '.repeat(20));
  assert.equal(field.style.height, '182px');
  fill(field, 'Shorter target');
  assert.equal(field.style.height, '62px');
  form.requestSubmit();
  fire('ra:staff-access-reset');
  finish({ data: { ...empty, starts_on: '2040-01-02' } });
  await settle();
  assert.equal(panel.hidden, true);
  assert.equal(fields().length, 0);
  assert.equal(panel.querySelector('[role=status]').textContent, '');
});

test('late fonts remeasure all visible fallback fields without changing the mission or reopening a closed record', async t => {
  const { open, panel, fields, fill, fire } = editor(t, async () => ({ data: empty }));
  await open();
  const doc = panel.ownerDocument;
  const inputs = fields();
  let lines = 3;
  for (const input of inputs) {
    Object.defineProperties(input, {
      clientWidth: { value: 258 }, clientHeight: { value: 60 }, offsetHeight: { value: 62 },
      scrollHeight: { get: () => lines * 20 }
    });
    fill(input, 'Keep a journal. Write down what helped.');
  }
  const notify = () => doc.fonts.dispatchEvent(new doc.defaultView.Event('loadingdone'));
  assert.ok(inputs.every(input => input.style.height === '62px'));
  lines = 4;
  notify();
  assert.equal(inputs.length, 20);
  assert.ok(inputs.every(input => input.style.height === '82px'));
  assert.ok(inputs.every(input => input.value === 'Keep a journal. Write down what helped.'));
  fire('ra:contact-closed');
  lines = 5;
  notify();
  assert.ok(inputs.every(input => input.style.height === '82px'));
  assert.equal(fields().length, 0);
});

function started() {
  return {
    id: 'started', state: 'active', starts_on: '2026-12-01', today: '2026-12-12', current_day: 12,
    can_manage: true, can_view_completion: true, can_edit_start: false, revision: 'revision1',
    milestones: [10, 20, 30, 40].map(day => ({
      day, target: 'Target for ' + day, status: day === 10 ? 'elapsed' : day === 20 ? 'active' : 'upcoming',
      can_edit: day > 20, can_revise: day === 20,
      focus_areas: day === 10 ? 'Original focus areas' : '', recommendations: day === 10 ? 'Original notes' : '',
      habits: ['Walk', 'Stretch', 'Drink water', 'Read'].map((title, index) => ({
        title, id: day + '-' + index, target_days: 10,
        completed_days: Number(day === 20 && index === 0), done_today: day === 20 && index === 0,
      })),
    })),
  };
}

function memberWindow(t, data, zone = 'UTC') {
  const { window } = new JSDOM(read('member/app/index.html'), { runScripts: 'outside-only' });
  t.after(() => window.close());
  window.RVALocalDay = { current: () => ({ date: data.today, zone }) };
  window.eval(read('js/roadmap-copy.js'));
  window.eval(read('member/app/health-mission.js'));
  return window;
}

test('member mission filters retired copy from targets, notes and habits without changing saved content', async t => {
  const data = started();
  const row = data.milestones[1];
  const retired = 'PATHS\nRetired advice';
  row.target += '\n' + retired;
  row.focus_areas = retired;
  row.recommendations = 'Walk after lunch.\n' + retired;
  row.habits[0].title = retired;
  const saved = structuredClone(data);
  const window = memberWindow(t, data);
  await window.RVAHealthMission.connect({ rpc: async () => ({ data }) }).load('member');
  const card = window.document.getElementById('health-mission');
  assert.deepEqual(Array.from(card.querySelectorAll('.mission-target p'), p => p.textContent),
    ['Target for 20', 'Walk after lunch.']);
  assert.doesNotMatch(card.textContent, /PATHS|Retired advice|Focus areas/);
  assert.match(card.textContent, /Recommendations.*0 of 3 done today/);
  assert.equal(card.querySelectorAll('[data-mission-habit]').length, 3);
  assert.deepEqual(data, saved);
});

test('started mission saves four milestones at one revision and preserves completed habits and locked fields', async t => {
  const data = started();
  data.milestones[1].habits[1].title = 'Stretch\r\nWalk slowly';
  const allStages = () => data.milestones.map(row => ({
    day: row.day, revision: data.revision, target: row.target, habits: row.habits.map(habit => habit.title),
    focus_areas: row.focus_areas, recommendations: row.recommendations,
  }));
  const expected = allStages();
  const calls = [];
  const { open, panel, form, fill, fire } = editor(t, async (name, args) => {
    if (name === 'get_client_health_mission') return { data: structuredClone(data) };
    calls.push([name, JSON.parse(JSON.stringify(args))]);
    const change = args.p_milestones[1];
    const stage = data.milestones[1];
    if (change.habits) stage.habits.forEach((habit, i) => { habit.title = change.habits[i]; });
    if (change.focus_areas) stage.focus_areas = change.focus_areas;
    if (change.recommendations) stage.recommendations = change.recommendations;
    data.revision = 'revision' + (calls.length + 1);
    return { data: structuredClone(data) };
  });
  await open();
  const stage = index => panel.querySelectorAll('fieldset')[index];
  const input = label => Array.from(stage(1).querySelectorAll('label'))
    .find(node => node.querySelector('span').textContent === label).querySelector('textarea');
  assert.ok(form.querySelector('input[type=date]').disabled);
  assert.ok(stage(0).disabled);
  assert.ok(!stage(1).disabled && !stage(2).disabled);
  assert.equal(stage(2).querySelectorAll('textarea').length, 5);
  assert.ok(input('Target').disabled);
  assert.match(stage(1).textContent, /1 of 10 days completed/);
  form.requestSubmit();
  assert.equal(calls.length, 0);
  fill(input('Non-negotiable habit 1'), 'Walk after lunch');
  form.requestSubmit();
  await settle();
  expected[1].habits[0] = 'Walk after lunch';
  assert.deepEqual(calls, [['set_client_health_mission', {
    p_contact_id: 'fixture', p_starts_on: data.starts_on, p_milestones: expected,
  }]]);
  const second = allStages();
  const focus = 'Walk outdoors.\nBring water.';
  const tip = 'Take the shaded path. <i>Bring a hat.</i>';
  fill(input('Focus areas'), focus);
  fill(input('Recommendations'), tip);
  form.requestSubmit();
  await settle();
  Object.assign(second[1], { focus_areas: focus, recommendations: tip });
  assert.deepEqual(calls[1], ['set_client_health_mission', {
    p_contact_id: 'fixture', p_starts_on: data.starts_on, p_milestones: second,
  }]);
  fire('ra:contact-closed');
  await open();
  assert.equal(input('Focus areas').value, focus);
  assert.equal(input('Recommendations').value, tip);
  assert.equal(input('Non-negotiable habit 1').value, 'Walk after lunch');
  assert.match(stage(1).textContent, /1 of 10 days completed/);
  assert.equal(panel.querySelector('i'), null);

  const window = memberWindow(t, data);
  await window.RVAHealthMission.connect({ rpc: async () => ({ data }) }).load('member');
  const card = window.document.getElementById('health-mission');
  assert.equal(card.querySelectorAll('textarea, input, i').length, 0);
  assert.deepEqual(Array.from(card.querySelectorAll('.mission-target p'), p => p.textContent), ['Target for 20', focus, tip]);
  const habit = card.querySelector('[data-mission-habit="20-0"]');
  assert.equal(habit.getAttribute('aria-pressed'), 'true');
  assert.match(habit.textContent, /Walk after lunch.*1 of 10 days/);
  card.querySelector('[data-mission-day="30"]').click();
  assert.equal(card.querySelectorAll('.mission-target p').length, 1);
  assert.doesNotMatch(card.textContent, /Focus areas|Recommendations|Walk after lunch/);
});

test('the old active mission without a revision explains the lock even before the first check-in', async t => {
  const data = started();
  delete data.revision;
  for (const row of data.milestones) {
    delete row.can_revise;
    delete row.focus_areas;
    delete row.recommendations;
    row.habits.forEach(habit => { habit.done_today = false; habit.completed_days = 0; });
  }
  let writes = 0;
  const { panel, form, fields, open } = editor(t, async name => {
    if (name !== 'get_client_health_mission') writes++;
    return { data };
  });
  for (const allowed of [true, false]) {
    data.milestones[1].can_edit = allowed;
    await open();
    assert.equal(fields().length, 20);
    assert.ok(fields().every(field => field.matches(':disabled')));
    assert.ok(form.querySelector('button').hidden);
    assert.match(panel.querySelector('[role=status]').textContent, /server needs an update/);
    form.requestSubmit();
  }
  assert.equal(writes, 0);
});

test('without an explicit content grant, private access is required for the current block and future notes', async t => {
  const data = started();
  for (const stage of data.milestones) {
    stage.can_edit_target = true;
    stage.can_revise = stage.status !== 'elapsed';
    stage.can_edit = stage.status !== 'elapsed';
  }
  const { open, panel, form, fill } = editor(t, async (name, args) => {
    if (name === 'get_client_health_mission') return { data: structuredClone(data) };
    const future = args.p_milestones[2];
    assert.equal(future.recommendations, 'Walk after lunch');
    data.milestones[2].recommendations = future.recommendations;
    data.revision = 'revision2';
    return { data: structuredClone(data) };
  });
  await open();
  const fields = index => Array.from(form.querySelectorAll('fieldset')[index].querySelectorAll('textarea'));
  assert.match(panel.querySelector('summary').textContent, /Edit 40 Day Health Mission/);
  assert.ok(fields(0).slice(1).every(field => field.matches(':disabled')));
  for (const index of [1, 2, 3]) {
    assert.equal(fields(index).length, 7);
    assert.ok(fields(index).every(field => field.matches(':enabled')));
  }
  fill(fields(2)[2], 'Walk after lunch');
  form.requestSubmit();
  await settle();
  assert.equal(panel.querySelector('[role=status]').textContent, 'Health Mission saved.');
  assert.equal(fields(2)[2].value, 'Walk after lunch');
  assert.match(panel.textContent, /1 of 10 days completed/);
  data.can_view_completion = false;
  await open();
  assert.ok(fields(1).every(field => field.matches(':disabled')));
  assert.ok(fields(2).slice(0, 3).every(field => field.matches(':disabled')));
  assert.ok(fields(2).slice(3).every(field => field.matches(':enabled')));
  assert.doesNotMatch(panel.textContent, /days completed/);
  data.state = 'ended';
  data.can_view_completion = true;
  await open();
  assert.equal(form.querySelectorAll('textarea:enabled').length, 0);
  assert.ok(form.querySelector('button').hidden);
});

test('a new revision alone cannot confirm missing edits or a changed habit ID', async t => {
  const data = started();
  let writes = 0;
  const { open, panel, form, fill } = editor(t, async name => {
    if (name === 'get_client_health_mission') return { data };
    const reply = structuredClone(data);
    reply.revision = 'revision2';
    const stage = reply.milestones[1];
    writes++;
    if (writes > 1) stage.habits[0].title = 'Walk twice';
    if (writes > 2) {
      stage.focus_areas = 'Stretch gently';
      stage.habits[0].id = 'replacement';
    }
    return { data: reply };
  });
  await open();
  const current = form.querySelectorAll('fieldset')[1].querySelectorAll('textarea');
  fill(current[1], 'Stretch gently');
  fill(current[3], 'Walk twice');
  for (let i = 0; i < 3; i++) {
    form.requestSubmit();
    await settle();
    assert.match(panel.querySelector('[role=status]').textContent, /couldn’t save/);
    assert.equal(current[3].value, 'Walk twice');
    assert.equal(current[1].value, 'Stretch gently');
  }
  assert.equal(writes, 3);
});

test('a coach can save only the start date, then all four targets without reopening past habits or notes', async t => {
  const data = started();
  data.can_edit_start = true;
  for (const row of data.milestones) row.can_edit_target = true;
  const original = structuredClone(data);
  const writes = [];
  const { open, form, panel, fill, fire } = editor(t, async (name, args) => {
    if (name === 'get_client_health_mission') return { data: structuredClone(data) };
    writes.push([name, JSON.parse(JSON.stringify(args))]);
    data.starts_on = args.p_starts_on;
    data.current_day = 11;
    data.milestones.forEach((row, index) => { row.target = args.p_milestones[index].target; });
    data.revision = 'revision' + (writes.length + 1);
    return { data: structuredClone(data) };
  });
  await open();
  const date = form.querySelector('input[type=date]');
  const targets = () => Array.from(form.querySelectorAll('fieldset'), group => group.querySelector('textarea'));
  const past = () => Array.from(form.querySelector('fieldset').querySelectorAll('textarea')).slice(1);
  assert.equal(date.disabled, false);
  assert.equal(targets().length, 4);
  assert.ok(targets().every(input => !input.matches(':disabled')));
  assert.equal(past().length, 6);
  assert.ok(past().every(input => input.matches(':disabled')));
  const hint = form.querySelector('#mission-date-hint');
  fill(date, '2026-10-10');
  assert.match(hint.textContent, /end the mission and lock/);
  fill(date, '2027-01-01');
  assert.match(hint.textContent, /Upcoming/);
  fill(date, '2026-12-02');
  assert.match(hint.textContent, /Day 11 of 40/);
  form.requestSubmit();
  assert.ok(date.disabled && targets().every(input => input.matches(':disabled')));
  await settle();
  assert.equal(panel.querySelector('[role=status]').textContent, 'Health Mission saved.');
  assert.equal(date.value, '2026-12-02');
  assert.ok(hint.hidden);
  assert.ok(past().every(input => input.matches(':disabled')));
  const updated = data.milestones.map(row => `Updated target for Day ${row.day}.`);
  targets().forEach((target, i) => fill(target, updated[i]));
  past().forEach(input => fill(input, 'Should never be sent'));
  form.requestSubmit();
  await settle();
  assert.deepEqual(writes, [1, 2].map(number => ['set_client_health_mission', {
    p_contact_id: 'fixture', p_starts_on: '2026-12-02',
    p_milestones: original.milestones.map((row, index) => ({
      day: row.day, revision: 'revision' + number, target: number === 1 ? row.target : updated[index],
      focus_areas: row.focus_areas, recommendations: row.recommendations, habits: row.habits.map(h => h.title),
    })),
  }]));
  fire('ra:contact-closed');
  await open();
  assert.deepEqual(targets().map(input => input.value), updated);
  assert.equal(date.value, '2026-12-02');
  assert.match(form.textContent, /1 of 10 days completed/);

  const window = memberWindow(t, data, 'America/Chicago');
  let snapshot = original;
  const mission = window.RVAHealthMission.connect({ rpc: async () => ({ data: snapshot }) });
  const card = window.document.getElementById('health-mission');
  const start = () => card.querySelector('.health-mission-position time[data-mission-start]');
  await mission.load('member');
  assert.equal(start().dateTime, original.starts_on);
  card.querySelector('[data-mission-day="40"]').click();
  snapshot = data;
  await mission.load('member');
  assert.equal(start().dateTime, data.starts_on);
  assert.equal(start().textContent, new Intl.DateTimeFormat(undefined, {
    year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC',
  }).format(Date.UTC(2026, 11, 2)));
  assert.match(card.textContent, /Day 11 of 40/);
  assert.equal(card.querySelector('[data-mission-habit="20-0"]').getAttribute('aria-pressed'), 'true');
  data.milestones.forEach((row, index) => {
    card.querySelector(`[data-mission-day="${row.day}"]`).click();
    assert.equal(card.querySelector('.mission-target p').textContent, updated[index]);
    assert.equal(card.querySelectorAll('textarea, input, [contenteditable]').length, 0);
  });
});

test('missing date or target changes in the returned revision never show a successful save', async t => {
  const data = started();
  data.can_edit_start = true;
  data.milestones[0].can_edit_target = true;
  const { open, form, panel, fill } = editor(t, async name => ({
    data: name === 'get_client_health_mission' ? data : { ...data, revision: 'revision2' },
  }));
  await open();
  const date = form.querySelector('input[type=date]');
  fill(date, '2026-12-02');
  form.requestSubmit();
  await settle();
  assert.match(panel.querySelector('[role=status]').textContent, /couldn’t save/);
  assert.equal(date.value, '2026-12-02');
  fill(date, data.starts_on);
  fill(form.querySelector('textarea'), 'Revised target');
  form.requestSubmit();
  await settle();
  assert.match(panel.querySelector('[role=status]').textContent, /couldn’t save/);
  assert.equal(form.querySelector('textarea').value, 'Revised target');
});

test('read-only scope, stale edits, overlong notes and signed-out drawers never report a save', async t => {
  const data = started();
  data.can_manage = false;
  data.can_edit_start = true;
  for (const row of data.milestones) row.can_edit_target = true;
  let writes = 0;
  const { open, panel, form, fill, fields, fire } = editor(t, async name => {
    if (name === 'get_client_health_mission') return { data };
    writes++;
    if (writes === 1) return { error: { code: 'PT409' } };
    return { data: { ...data, revision: 'partial', milestones: data.milestones.slice(0, 2) } };
  });
  await open();
  assert.ok(fields().every(input => input.matches(':disabled')));
  assert.ok(form.querySelector('input[type=date]').disabled);
  form.requestSubmit();
  assert.equal(writes, 0);
  data.can_manage = true;
  await open();
  const focus = panel.querySelectorAll('fieldset')[1].querySelectorAll('textarea')[1];
  fill(focus, 'x'.repeat(2001));
  form.requestSubmit();
  assert.equal(writes, 0);
  fill(focus, 'Walk before dinner');
  form.requestSubmit();
  await settle();
  assert.equal(writes, 1);
  assert.equal(focus.value, 'Walk before dinner');
  assert.match(panel.querySelector('[role=status]').textContent, /mission changed/);
  form.requestSubmit();
  await settle();
  assert.equal(writes, 2);
  assert.equal(focus.value, 'Walk before dinner');
  assert.match(panel.querySelector('[role=status]').textContent, /couldn’t save/);
  fire('ra:permissions-reset');
  assert.equal(fields().length, 0);
  assert.equal(panel.hidden, true);
});

test('upcoming missions keep the date and original twenty fields and use the original save payload', async t => {
  const data = started();
  Object.assign(data, { state: 'upcoming', starts_on: '2040-01-01', current_day: 0, can_edit_start: true });
  for (const stage of data.milestones) {
    Object.assign(stage, { status: 'upcoming', can_edit: true, can_revise: false, focus_areas: '', recommendations: '' });
  }
  let saved;
  const { open, form, fields, fill } = editor(t, async (name, args) => {
    if (name === 'set_client_health_mission') saved = JSON.parse(JSON.stringify(args));
    return { data };
  });
  await open();
  assert.equal(fields().length, 20);
  assert.ok(!form.querySelector('input[type=date]').disabled);
  fill(fields()[0], 'Keep a routine');
  form.requestSubmit();
  await settle();
  assert.deepEqual(saved, {
    p_contact_id: 'fixture', p_starts_on: '2040-01-01',
    p_milestones: data.milestones.map(({ day, target, habits }) => ({
      day, target: day === 10 ? 'Keep a routine' : target, habits: habits.map(h => h.title),
    })),
  });
});

test('assigned coach changes a target and a checked habit without private completion access', async t => {
  const data = started();
  data.can_view_completion = false;
  data.can_edit_content = true;
  for (const stage of data.milestones) {
    stage.can_revise = stage.can_edit_target = false;
    for (const habit of stage.habits) habit.completed_days = habit.done_today = null;
  }
  data.milestones[1].recommendations = 'Keep this note';
  let saves = 0;
  const { open, panel, form, fill } = editor(t, async (name, args) => {
    if (name === 'set_client_health_mission') {
      saves++;
      const change = args.p_milestones[1];
      assert.equal(change.revision, data.revision);
      assert.equal(change.recommendations, 'Keep this note');
      assert.equal(change.target, 'Morning routine');
      assert.equal(change.habits[0], 'Take a morning walk');
      data.milestones[1].target = change.target;
      data.milestones[1].habits[0].title = change.habits[0];
      data.revision = 'revision2';
    }
    return { data: structuredClone(data) };
  });
  await open();
  const fields = () => [...form.querySelectorAll('fieldset')[1].querySelectorAll('textarea')];
  assert.ok(form.querySelector('input[type=date]').disabled);
  assert.ok(fields()[1].disabled && fields()[2].disabled);
  assert.ok(!fields()[0].matches(':disabled') && !fields()[3].matches(':disabled'));
  fill(fields()[0], 'Morning routine');
  fill(fields()[3], 'Take a morning walk');
  form.requestSubmit();
  await settle();
  assert.equal(saves, 1);
  assert.equal(panel.querySelector('[role=status]').textContent, 'Health Mission saved.');
  await open();
  assert.equal(fields()[0].value, 'Morning routine');
  assert.equal(fields()[3].value, 'Take a morning walk');
  assert.doesNotMatch(panel.textContent, /days completed/);
  data.can_manage = false;
  await open();
  assert.ok(fields().every(input => input.matches(':disabled')));
});
