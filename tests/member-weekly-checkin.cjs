'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { JSDOM } = require('jsdom');

// The TEST template still returns the original wording for question 10.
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
const healthQuestion = 'How healthy did you feel this week?';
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

test('Weekly check-in question 10 and its history use the same prompt with the rating scale separate', t => {
  const { render, one, all } = fixture(t);
  render({ ...week, responses: { felt_healthy: 7 } });
  one('.rva-progress-weekly summary').click();
  const input = one('input[name="felt_healthy"]');
  const prompt = one('#' + input.getAttribute('aria-labelledby'));
  assert.equal(prompt, all('.rva-checkin-prompt')[9]);
  assert.equal(prompt.textContent, healthQuestion);
  assert.equal(one('#' + input.getAttribute('aria-describedby')).textContent, '1–10');
  assert.deepEqual([input.min, input.max, input.step, input.value], ['1', '10', '1', '7']);
  all('[role=tab]')[1].click();
  assert.equal(one('.rva-progress-health-history .rva-progress-card-heading').textContent, healthQuestion);
  assert.equal(one('.rva-progress-health-history tbody td:last-child').textContent, '5/10');
});

test('The 12 prompts and closing values stay together across tab changes and an unsuccessful submission', async t => {
  const { render, all, one, submissions } = fixture(t);
  render({ ...week, fields: [...fields].reverse() });
  one('.rva-progress-weekly summary').click();
  const form = one('.rva-progress-weekly form');
  assert.deepEqual(all('.rva-checkin-prompt').map(el => el.textContent), Object.values({ ...prompts, felt_healthy: healthQuestion }));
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
      return {
        select() { return this; },
        eq(key, value) { reads.push([key, value]); return this; },
        in(_, keys) { this.keys = keys; return this; },
        not() { return this; }, order() { return this; },
        limit() {
          const keys = this.keys.filter(key => ['stress', 'cognitive_clarity', 'energy'].includes(key));
          return { data: !saved ? [] : keys.map(metric_key => ({
            metric_key, unit: '1-10', value_numeric: view === 'my_recent_progress' ? saved[metric_key] : 1,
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
