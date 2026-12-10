const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const script = readFileSync('member/client-community.js', 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

function mount(rpc, environment = 'staging') {
  const dom = new JSDOM('<main></main>', { runScripts: 'outside-only', url: 'https://preview.example.invalid/member/app/' });
  const { window } = dom;
  const root = window.document.querySelector('main');
  window.RVA_ENV = { environment, projectRef: 'ferlxtisjxdvkjkgkqiy', appOrigin: window.location.origin };
  window.RVACommunityGroups = { mount: () => ({ destroy() {} }) };
  window.eval(script);
  window.RVAClientCommunity.mount({ root, userId: 'fixture', isCurrent: () => true, client: { rpc } });
  return { dom, root };
}

const inputs = {
  classes_attended: 0, community_posts: 2, community_replies: 1,
  coach_reply_minutes: 15, coach_replies: 1, peer_connections: 1, through: '2026-12-09',
};

test('member views four inputs, logs a class and removes it through own-account RPCs', async t => {
  const calls = [];
  let attendance = [];
  const { dom, root } = mount(async (name, parameters) => {
    calls.push(name);
    if (name === 'get_my_wave2_lifestyle') return { data: { inputs: { ...inputs, classes_attended: attendance.length }, attendance } };
    if (name === 'get_my_wave2_score_movement') return { data: { status: 'awaiting_assessment', placeholder: true } };
    if (name === 'save_my_wave2_class_attendance') {
      attendance = [{ id: 'class-id', class_name: parameters.p_class_name, attended_on: parameters.p_attended_on }];
      return { data: 'class-id' };
    }
    if (name === 'remove_my_wave2_class_attendance') {
      assert.equal(parameters.p_attendance_id, 'class-id');
      attendance = [];
      return { data: null };
    }
    throw new Error(`Unexpected RPC ${name}`);
  });
  t.after(() => dom.window.close());
  assert.equal(calls.length, 0);
  root.querySelector('.rva-lifestyle-open').click();
  await settle();
  assert.equal(root.querySelector('[data-lifestyle-classes]').textContent, '0');
  assert.match(root.querySelector('[data-lifestyle-community]').textContent, /2 posts/);
  assert.match(root.querySelector('[data-lifestyle-coach]').textContent, /15 min/);
  assert.equal(root.querySelector('[data-lifestyle-peers]').textContent, '1');
  assert.match(root.querySelector('[data-lifestyle-history]').textContent, /No classes/);

  root.querySelector('[name="className"]').value = 'Balance <b>class</b>';
  root.querySelector('[data-lifestyle-save]').click();
  await settle();
  const history = root.querySelector('[data-lifestyle-history]');
  assert.match(history.textContent, /Balance <b>class<\/b>.*Self-reported/);
  assert.equal(history.querySelector('b'), null);
  assert.equal(root.querySelector('[data-lifestyle-classes]').textContent, '1');
  history.querySelector('button').click();
  await settle();
  assert.match(history.textContent, /No classes/);
  assert.deepEqual(calls, ['get_my_wave2_lifestyle', 'get_my_wave2_score_movement', 'save_my_wave2_class_attendance',
    'get_my_wave2_lifestyle', 'get_my_wave2_score_movement', 'remove_my_wave2_class_attendance',
    'get_my_wave2_lifestyle', 'get_my_wave2_score_movement']);
  assert.match(root.querySelector('.rva-lifestyle-score').textContent, /once your Vitality Assessment results are released/);
});

test('shows placeholder points, own baseline, recalibration, and why the score moved', async t => {
  const data = {
    status: 'ready', placeholder: true, score: 61.5, previous_score: 60, moved: 1.5,
    baseline_score: 57.2, baseline_date: '2026-12-01', reassessment_due_on: '2027-02-12',
    recalibrated: true, configuration_changed: true, adjustment: -.5,
    factors: [
      { group: 'behavior', label: 'Daily habits', current: 70, baseline: 50, unit: '%', change_points: 2, status: 'included' },
      { group: 'outcome', label: '<b>Resting pulse</b>', status: 'disabled' },
      { group: 'milestone', label: 'Roadmap steps', status: 'missing', change_points: -.5 },
    ],
  };
  const { dom, root } = mount(async name => ({ data: name === 'get_my_wave2_score_movement' ? data : { inputs, attendance: [] } }));
  t.after(() => dom.window.close());
  root.querySelector('.rva-lifestyle-open').click();
  await settle();
  const card = root.querySelector('.rva-lifestyle-score');
  assert.equal(card.hidden, false);
  assert.match(card.textContent, /Placeholder weights.*61\.5.*\+1\.5 pts/);
  assert.match(card.textContent, /Assessment baseline 57\.2/);
  assert.equal(card.querySelector('time').dateTime, '2026-12-01');
  assert.equal(card.querySelectorAll('time')[1].dateTime, '2027-02-12');
  assert.equal(card.querySelector('summary').textContent, 'Why your score moved');
  assert.match(card.textContent, /latest Vitality Assessment recalibrated your baseline/);
  assert.match(card.textContent, /configuration changed/);
  assert.match(card.textContent, /Behaviors.*Daily habits.*50% at baseline · 70% now.*\+2 pts/s);
  assert.match(card.textContent, /Outcomes.*<b>Resting pulse<\/b>.*Weight off/s);
  assert.equal(card.querySelector('b'), null);
  assert.match(card.textContent, /Milestones.*Roadmap steps.*Needs comparable entries.*-0\.5 pts/s);
  assert.match(card.textContent, /Assessment recalibration -0\.5 pts/);

  card.querySelector('details').open = true;
  root.querySelector('[data-lifestyle-refresh]').click();
  await settle();
  assert.equal(card.querySelector('details').open, true);
});

test('a pending score cannot replace fresher results or repaint after navigation', async t => {
  const pending = [];
  const { dom, root } = mount(async name => name === 'get_my_wave2_score_movement'
    ? new Promise(resolve => pending.push(resolve)) : { data: { inputs, attendance: [] } });
  t.after(() => dom.window.close());
  root.querySelector('.rva-lifestyle-open').click();
  await settle();
  root.querySelector('[data-lifestyle-refresh]').click();
  await settle();
  pending[1]({ data: { status: 'ready', score: 63, placeholder: true } });
  await settle();
  pending[0]({ data: { status: 'ready', score: 65, placeholder: true } });
  await settle();
  const card = root.querySelector('.rva-lifestyle-score');
  assert.equal(card.querySelector('.rva-lifestyle-score-value strong').textContent, '63');

  root.querySelector('[data-lifestyle-refresh]').click();
  await settle();
  root.querySelector('.rva-client-pills button').click();
  pending[2]({ data: { status: 'ready', score: 70, placeholder: true } });
  await settle();
  assert.equal(root.querySelector('.rva-lifestyle-score'), null);
  assert.equal(card.querySelector('.rva-lifestyle-score-value strong').textContent, '63');
});

test('score errors keep existing engagement history and actions available', async t => {
  const { dom, root } = mount(async name => name === 'get_my_wave2_score_movement'
    ? { error: { message: 'internal detail' } } : { data: { inputs, attendance: [] } });
  t.after(() => dom.window.close());
  root.querySelector('.rva-lifestyle-open').click();
  await settle();
  assert.match(root.querySelector('.rva-lifestyle-score').textContent, /preview is unavailable/);
  assert.doesNotMatch(root.textContent, /internal detail/);
  assert.equal(root.querySelector('[data-lifestyle-status]').textContent, '');
  assert.equal(root.querySelector('[data-lifestyle-save]').disabled, false);
});

test('late engagement results cannot repaint Community after navigation', async t => {
  let finish;
  const { dom, root } = mount(() => new Promise(resolve => { finish = resolve; }));
  t.after(() => dom.window.close());
  root.querySelector('.rva-lifestyle-open').click();
  root.querySelector('.rva-client-pills button').click();
  finish({ data: { inputs, attendance: [] } });
  await settle();
  assert.equal(root.querySelector('[data-community-view]').dataset.communityView, 'feed');
  assert.equal(root.querySelector('[data-lifestyle-history]'), null);
});

test('the production-bound Community mount never invokes engagement RPCs', t => {
  const { dom, root } = mount(() => assert.fail('Unexpected RPC'), 'production');
  t.after(() => dom.window.close());
  assert.equal(root.querySelector('.rva-lifestyle-open'), null);
});
