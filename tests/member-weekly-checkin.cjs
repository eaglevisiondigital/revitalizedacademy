'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { JSDOM } = require('jsdom');

const prompts = {
  best_health: 'Best thing that happened for your health this week?',
  could_improve: 'What could have gone better?',
  mood: 'Honestly rate overall mood.',
  roadblocks: 'Speedbumps/roadblocks?',
  goal_clarity: 'Clarity on what to do to reach goals (1-10).',
  energy: 'Energized 1-10.',
  athletic: 'Athletic 1-10.',
  refined: 'Refined 1-10.',
  organized: 'Organized 1-10.',
  felt_healthy: 'Honestly, how healthy did you feel 1-10 (history over time).',
  symptoms: 'Changes in symptoms, positive or negative?',
  coach_support: 'How could your coach and RVA help you better?',
  sleep_hours: 'Average Sleep',
  cognitive_clarity: 'Cognitive clarity 1-10',
  stress: 'Stress 1-10',
  weight: 'Bodyweight',
  waist: 'Waist', thigh: 'Thigh', arm: 'Arm', neck: 'Neck',
};
const answers = {
  best_health: 'A long walk.', could_improve: 'Earlier bedtime.', mood: 8, roadblocks: 'Rain.',
  goal_clarity: 6, energy: 7, athletic: 5, refined: 9, organized: 8, felt_healthy: 7,
  symptoms: 'None.', coach_support: 'Help with meals.', sleep_hours: 7.25, cognitive_clarity: 9,
  stress: 3, weight: 168.5, waist: 31.5, thigh: 21, arm: 12.5, neck: 14,
};
const fields = Object.entries(prompts).map(([field_key, label]) => ({
  field_key, label, field_type: typeof answers[field_key] === 'string' ? 'textarea'
    : ['sleep_hours', 'weight', 'waist', 'thigh', 'arm', 'neck'].includes(field_key) ? 'number' : 'rating'
}));
const week = {
  version: 'rva-weekly-v2', period_start: '2026-12-14', period_end: '2026-12-20',
  fields, smart_sleep: false, history: [{ period_start: '2026-12-07', value: 5 }]
};
const tick = () => new Promise(resolve => setImmediate(resolve));

function fixture(t) {
  const { window } = new JSDOM('<main></main>', { runScripts: 'outside-only' });
  t.after(() => window.close());
  window.eval(readFileSync('member/progress/progress.js', 'utf8'));
  const main = window.document.querySelector('main');
  const one = selector => main.querySelector(selector);
  const all = selector => [...main.querySelectorAll(selector)];
  const submissions = [];
  const render = checkin => window.RVAClientProgress.render(main, { checkin }, {
    submitCheckin: async values => { submissions.push({ ...values }); return 'rejected'; }
  });
  return { main, one, all, render, submissions, mount: window.RVAClientProgress.mount };
}

test('The 12 prompts and closing values stay together across tab changes and an unsuccessful submission', async t => {
  const { render, all, one, submissions } = fixture(t);
  render({ ...week, fields: [...fields].reverse() });
  one('.rva-progress-weekly summary').click();
  const form = one('.rva-progress-weekly form');
  assert.deepEqual(all('.rva-checkin-prompt').map(el => el.textContent), Object.values(prompts));
  assert.deepEqual(all('.rva-checkin-number').map(el => Number(el.textContent)), Array.from({ length: 12 }, (_, i) => i + 1));
  assert.deepEqual(all('legend').map(el => el.textContent), ['This week', 'Closing metric updates', 'Optional body measurements']);
  assert.equal(all('form :required').length, 16);
  for (const [key, value] of Object.entries(answers)) form.elements[key].value = value;
  for (const key of ['mood', 'goal_clarity', 'energy', 'athletic', 'refined', 'organized', 'felt_healthy', 'cognitive_clarity', 'stress']) {
    const field = form.elements[key];
    for (const invalid of [0, 1.5, 11]) {
      field.value = invalid;
      assert.equal(field.checkValidity(), false, key);
    }
    field.value = answers[key];
  }
  for (const [key, invalid] of [['best_health', '   '], ['weight', 0], ['sleep_hours', 24.01], ['waist', -2], ['arm', 1.001]]) {
    form.elements[key].value = invalid;
    form.requestSubmit();
    assert.equal(submissions.length, 0);
    form.elements[key].value = answers[key];
    form.elements[key].dispatchEvent(new form.ownerDocument.defaultView.Event('input'));
  }

  all('[role=tab]')[1].click();
  assert.equal(one('.rva-progress-weekly form'), form);
  form.requestSubmit();
  form.requestSubmit();
  assert.deepEqual(submissions, [answers]);
  assert.equal(form.querySelector('button').disabled, true);
  await tick();
  assert.equal(form.querySelector('button').disabled, false);
  assert.equal(form.elements.best_health.value, answers.best_health);
});

test('Only synced sleep skips manual hours. Optional fields stay omitted and text remains inert', t => {
  const { one, render, submissions } = fixture(t);
  const required = { ...answers, best_health: '<img src=x onerror=alert(1)>' };
  for (const key of ['sleep_hours', 'waist', 'thigh', 'arm', 'neck']) delete required[key];
  render({ ...week, smart_sleep: true, responses: { ...required, sleep_hours: 7, unsupported: 34 } });
  assert.equal(one('[name=sleep_hours],img'), null);
  assert.match(one('.rva-progress-weekly').textContent, /synced device/);
  one('form').requestSubmit();
  assert.deepEqual(submissions, [required]);
});

test('An old or incomplete template cannot show a form. Submitted and reviewed weeks expose only a receipt and history', t => {
  const { one, all, render } = fixture(t);
  for (const checkin of [null, { ...week, version: undefined }, { ...week, fields: fields.slice(1) }]) {
    render(checkin);
    assert.equal(one('.rva-progress-weekly form'), null);
    assert.match(one('.rva-progress-weekly').textContent, /unavailable/);
  }
  for (const status of ['submitted', 'reviewed']) {
    render({ ...week, status, history: [{ period_start: '2026-12-14', value: 7 }, ...week.history] });
    assert.equal(one('.rva-progress-weekly form'), null);
    assert.match(one('[data-checkin-receipt]').textContent, /submitted/);
    all('[role=tab]')[1].click();
    assert.equal(all('.rva-progress-health-history .rva-progress-point').length, 2);
    assert.deepEqual(all('.rva-progress-health-history tbody tr').map(tr => tr.cells[1].textContent), ['7/10', '5/10']);
  }
  for (const history of [null, [{ period_start: '2026-12-08', value: 0 }], [{ period_start: 'not a date', value: 9 }]]) {
    render({ ...week, history });
    all('[role=tab]')[1].click();
    assert.match(one('.rva-progress-health-history').textContent, /unavailable/);
  }
});

test('Submission uses the signed-in RPC and reloads the weekly series and latest metrics from the member views', async t => {
  const { main, one, all, mount } = fixture(t);
  let saved;
  const reads = [];
  const client = {
    rpc(name, args) {
      if (name === 'get_my_health_metric_configuration') return {error:{code:'PGRST202'}};
      if (name === 'get_my_weekly_progress_checkin') {
        return { data: saved ? { ...week, status: 'submitted',
          history: [...week.history, { period_start: week.period_start, value: saved.felt_healthy }] } : { ...week, responses: answers } };
      }
      if (name === 'submit_my_weekly_progress_checkin') {
        saved = { ...args.p_responses };
        return { data: { status: 'submitted' } };
      }
      return { data: null };
    },
    from(view) {
      if (view === 'progress_metric_catalog') return {select(){return this;},eq(){return this;},order(){return {data:null};}};
      return {
        select() { return this; },
        eq(key, value) { reads.push([key, value]); return this; },
        in(_, keys) { this.keys = keys; return this; },
        not() { return this; }, order() { return this; },
        limit() {
          const keys = this.keys.filter(key => ['stress', 'cognitive_clarity', 'energy'].includes(key));
          return { data: !saved ? [] : keys.map(metric_key => ({
            contact_id: 'member-a', metric_key, unit: '1-10', value_numeric: view === 'my_recent_progress' ? saved[metric_key] : 1,
            recorded_at: view === 'my_recent_progress' ? '2026-12-17T16:00:00Z' : '2026-12-16T16:00:00Z',
          })) };
        },
      };
    },
  };
  mount({ root: main, client, contactId: 'member-a', isCurrent: () => true });
  await tick();
  one('.rva-progress-weekly form').requestSubmit();
  await tick();
  assert.deepEqual(saved, answers);
  assert.equal(one('[aria-selected=true]').textContent, 'Metrics');
  assert.equal(one('.rva-progress-weekly form'), null);
  assert.equal(one('.rva-progress-weekly details').open, true);
  assert.equal(one('.rva-progress-health-history strong').textContent, '7/10');
  assert.deepEqual(all('.rva-progress-metric h3').slice(0, 3).map(node => node.textContent), ['Energy', 'Cognitive clarity', 'Stress']);
  assert.deepEqual(all('.rva-progress-metric strong').slice(0, 3).map(node => node.textContent), ['7/10', '9/10', '3/10']);
  assert.ok(reads.length && reads.every(([key, value]) => key === 'contact_id' && value === 'member-a'));
  for (const key of ['cognitive_clarity', 'stress']) {
    const picker = one('.rva-progress-measurement select');
    picker.value = key;
    picker.dispatchEvent(new main.ownerDocument.defaultView.Event('change'));
    const value = one('.rva-progress-measurement input');
    assert.deepEqual([value.min, value.max, value.step], ['1', '10', '1']);
  }
});

test('A device sync during the check-in preserves the answers and requires confirmation before retrying', async t => {
  const { main, one, mount } = fixture(t);
  const submitted = [];
  const client = {
    rpc(name, args) {
      if (name === 'get_my_weekly_progress_checkin') return { data: { ...week, responses: answers } };
      if (name === 'submit_my_weekly_progress_checkin') {
        submitted.push({ ...args.p_responses });
        return { status: 400, error: submitted.length === 1
          ? { code: '22023', message: 'Sleep has synced. Reload this check-in.' } : { code: '23505' } };
      }
      return { data: null };
    }
  };
  mount({ root: main, client, contactId: 'member-a', isCurrent: () => true });
  await tick();
  const form = one('.rva-progress-weekly form');
  form.requestSubmit();
  await tick();
  assert.deepEqual(submitted, [answers]);
  assert.equal(form.elements.sleep_hours, undefined);
  assert.match(form.textContent, /Sleep just synced/);
  form.requestSubmit();
  await tick();
  const retry = { ...answers };
  delete retry.sleep_hours;
  assert.deepEqual(submitted, [answers, retry]);
  assert.match(form.textContent, /already submitted with different answers/);
  assert.equal(form.querySelector('button').disabled, true);
});

const thisWeek = { ...week, period_start: '2026-12-28', period_end: '2027-01-03', status: 'not_started' };
const lastWeek = { ...week, period_start: '2026-12-21', period_end: '2026-12-27', status: 'not_started' };

async function openWeeks(t, rpc) {
  const tools = fixture(t);
  const { main, mount, one, all } = tools;
  const open = async () => {
    mount({ root: main, client: { rpc }, contactId: 'member-a', isCurrent: () => true });
    await tick();
    one('.rva-progress-weekly summary').click();
  };
  await open();
  const switchTo = async index => {
    all('.rva-checkin-weeks button')[index].click();
    await tick();
  };
  return { ...tools, open, switchTo, form: () => one('.rva-progress-weekly form') };
}

test('A missed week saves against its Monday and survives reload without crossing into the current form', async t => {
  const submissions = [];
  let history = week.history;
  let timeZone;
  const { main, one, all, open, switchTo, form } = await openWeeks(t, (name, args) => {
    if (name === 'get_my_weekly_progress_checkin') {
      timeZone = args.p_time_zone;
      return { data: { ...thisWeek, history } };
    }
    if (name === 'get_my_previous_weekly_progress_checkin') {
      assert.equal(args.p_time_zone, timeZone);
      return { data: submissions.length ? { ...lastWeek, status: 'submitted', history } : lastWeek };
    }
    if (name.startsWith('submit_')) {
      submissions.push([name, { ...args, p_responses: { ...args.p_responses } }]);
      history = [...history, { period_start: args.p_period_start, value: args.p_responses.felt_healthy }];
      return { data: { ...lastWeek, status: 'submitted', history } };
    }
    return { data: null };
  });
  assert.deepEqual(all('.rva-checkin-weeks button').map(b => b.textContent), ['This week', 'Last week']);
  assert.match(one('.rva-progress-weekly').textContent, /Dec 28.*Jan 3, 2027/);
  const current = form();
  current.elements.best_health.value = 'A new week.';
  current.elements.best_health.dispatchEvent(new main.ownerDocument.defaultView.Event('input', { bubbles: true }));
  await switchTo(1);
  assert.match(one('.rva-progress-weekly').textContent, /Dec 21.*Dec 27, 2026/);
  const previous = form();
  assert.equal(previous.elements.best_health.value, '');
  assert.equal(previous.querySelector('legend').textContent, 'Last week');
  assert.match(previous.querySelector('.rva-checkin-prompt').textContent, /last week\?$/);
  assert.equal(previous.querySelector('button').textContent, "Submit last week's check-in");
  for (const [key, value] of Object.entries(answers)) previous.elements[key].value = value;
  await switchTo(0);
  assert.equal(form(), current);
  assert.equal(form().elements.best_health.value, 'A new week.');
  await switchTo(1);
  all('[role=tab]')[1].click();
  assert.equal(form(), previous);
  previous.requestSubmit();
  previous.requestSubmit();
  assert.ok(all('.rva-checkin-weeks button').every(b => b.disabled));
  await tick();
  assert.deepEqual(submissions, [['submit_my_previous_weekly_progress_checkin', {
    p_time_zone: timeZone, p_period_start: lastWeek.period_start, p_responses: answers
  }]]);
  assert.equal(form(), null);
  assert.equal(one('.rva-checkin-weeks [aria-pressed=true]').textContent, 'Last week');
  assert.equal(one('[data-checkin-receipt]').dataset.checkinReceipt, lastWeek.period_start);
  assert.equal(main.ownerDocument.activeElement, one('[data-checkin-receipt]'));
  assert.deepEqual(all('.rva-progress-health-history tbody tr').map(tr => [...tr.cells].map(c => c.textContent)),
    [['Dec 21, 2026', '7/10'], ['Dec 7, 2026', '5/10']]);
  await switchTo(0);
  assert.equal(form().elements.best_health.value, 'A new week.');
  await open();
  assert.equal(form().elements.best_health.value, '');
  await switchTo(1);
  assert.equal(form(), null);
  assert.match(one('[data-checkin-receipt]').textContent, /submitted/);
});

test('A submitted current week still allows a previous draft, with its own sleep and dated history', async t => {
  const history = [{ period_start: thisWeek.period_start, value: 9 }];
  const { form, one, switchTo, all } = await openWeeks(t, name => {
    if (name === 'get_my_weekly_progress_checkin') return { data: { ...thisWeek, history, status: 'reviewed' } };
    if (name === 'get_my_previous_weekly_progress_checkin') return { data: {
      ...lastWeek, history, status: history.length === 1 ? 'draft' : 'submitted', responses: answers, smart_sleep: true
    } };
    if (name === 'submit_my_previous_weekly_progress_checkin') {
      history.push({ period_start: lastWeek.period_start, value: answers.felt_healthy });
      return { data: { ...lastWeek, status: 'submitted' } };
    }
  });
  assert.equal(form(), null);
  await switchTo(1);
  assert.equal(form().elements.sleep_hours, undefined);
  assert.equal(form().elements.best_health.value, answers.best_health);
  form().requestSubmit();
  await tick();
  assert.deepEqual(all('.rva-progress-health-history tbody tr').map(tr => tr.cells[1].textContent), ['9/10', '7/10']);
  assert.equal(one('.rva-progress-health-history strong').textContent, '9/10');
  await switchTo(0);
  assert.equal(form(), null);
  assert.equal(one('[data-checkin-receipt]').dataset.checkinReceipt, thisWeek.period_start);
});

test('Last week rejects stale dates, earlier forms and malformed responses without breaking the current week', async t => {
  const cases = [null, { ...week, status: 'not_started' }, thisWeek, { ...lastWeek, period_end: thisWeek.period_end },
    { ...lastWeek, status: 'unknown' }, { ...lastWeek, status: 'reviewed' }];
  let current;
  const { form, one, switchTo } = await openWeeks(t, name => {
    if (name === 'get_my_weekly_progress_checkin') return { data: thisWeek };
    if (name === 'get_my_previous_weekly_progress_checkin') return { data: current };
  });
  for (current of cases) {
    await switchTo(1);
    assert.equal(form(), null);
    assert.match(one('.rva-progress-weekly').textContent, current?.status === 'reviewed' ? /submitted/ : /unavailable/);
    await switchTo(0);
    assert.equal(form().querySelector('legend').textContent, 'This week');
  }
});

test('A previous-week save across a rollover requires a reload and never retries against another period', async t => {
  const writes = [];
  const { form, switchTo } = await openWeeks(t, (name, args) => {
    if (name === 'get_my_weekly_progress_checkin') return { data: thisWeek };
    if (name === 'get_my_previous_weekly_progress_checkin') return { data: { ...lastWeek, responses: answers } };
    if (name.startsWith('submit_')) {
      writes.push([name, args.p_period_start]);
      return { error: { code: 'PT409' }, status: 409 };
    }
  });
  await switchTo(1);
  form().requestSubmit();
  await tick();
  assert.match(form().textContent, /week has changed/);
  assert.equal(form().querySelector('button').disabled, true);
  assert.deepEqual(writes, [['submit_my_previous_weekly_progress_checkin', lastWeek.period_start]]);
});

test('A late read cannot replace a current draft or restore answers after sign-out', async t => {
  const { main, one, all, mount } = fixture(t);
  let active = true;
  let finish;
  const client = { rpc(name) {
    if (name === 'get_my_weekly_progress_checkin') return { data: thisWeek };
    if (name === 'get_my_previous_weekly_progress_checkin') return new Promise(resolve => { finish = resolve; });
  } };
  mount({ root: main, client, contactId: 'member-a', isCurrent: () => active });
  await tick();
  assert.equal(finish, undefined);
  const [current, previous] = all('.rva-checkin-weeks button');
  const form = one('.rva-progress-weekly form');
  form.elements.best_health.value = 'Current draft';
  const reply = { data: { ...lastWeek, status: 'draft', responses: answers } };
  previous.click();
  current.click();
  finish(reply);
  await tick();
  assert.equal(one('.rva-progress-weekly form'), form);
  assert.equal(form.elements.best_health.value, 'Current draft');
  previous.click();
  active = false;
  finish(reply);
  await tick();
  assert.equal(one('.rva-progress-weekly form'), null);
});
