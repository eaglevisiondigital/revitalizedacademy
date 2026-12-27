'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {JSDOM} = require('jsdom');

function page(t, route, url = 'https://example.invalid/') {
  const {window} = new JSDOM(route ? readFileSync(route+'/index.html', 'utf8') : '<main></main>', {
    url, runScripts:'outside-only'
  });
  t.after(() => window.close());
  return {w:window, find:selector=>window.document.querySelector(selector),
    run:file=>window.eval(readFileSync('member/'+file+'.js', 'utf8'))};
}

const makeHabits = count => Array.from({length:200}, (_,i)=>({id:String(i),name:'Task '+i,completed:i<count}));
const settle = () => new Promise(done => setImmediate(done));

async function openProgress(t, query, paid = true, intercept = () => undefined, options = {}) {
  const {w, find, run} = page(t, 'member/progress', options.url);
  w.history.replaceState(null, '', '/member/progress/' + query);
  const calls = [];
  let authChange;
  w.RVA_ENV = options.env || {};
  w.supabase = {createClient: () => ({
    auth: {
      getUser: async () => ({data:{user:{id:'member'}}}),
      onAuthStateChange(callback) { authChange = callback; },
    },
    from(view) {
      const request = {view, filters:{}, order:[]};
      options.reads?.push(request);
      return {
        select(fields, opts) { request.fields = fields; request.count = opts?.count; return this; },
        gte(key, value) { request.start = [key, value]; return this; },
        lte(key, value) { request.end = [key, value]; return this; },
        eq(key, value) { request.filters[key] = value; return this; },
        in(key, values) { request.filters[key] = [...values]; return this; }, not() { return this; },
        order(key, options) { request.order.push([key, options?.ascending]); return this; },
        limit: () => options.metrics ?? {data:[]},
        maybeSingle: () => options.contact ?? {data:{contact_id:'member'}},
        range: (first, last) => view === 'bowel_entries'
          ? (options.diary?.(request, first, last) ?? {data:[],count:0}) : options.history(request, first, last),
      };
    },
    async rpc(name, args) {
      calls.push([name, args]);
      const response = intercept(name, args);
      if (response) return response;
      if (name === 'get_my_bowel_day') return {data:{items:[], count_7:0, count_30:0}};
      if (name === 'member_paid_access_allowed') return {data:paid};
      if (name === 'get_my_client_progress') return {data:{
        start_date:'2026-12-15', end_date:'2026-12-21', weight:[],
        habits:[{date:'2026-12-19',completed:2,total:2}, {date:'2026-12-20',completed:1,total:2}],
        nutrition:{planned:5,completed:2},
      }};
      return {data:null};
    },
  })};
  run('navigation/member-dock');
  if (find('script[src^="/member/nutrition/bowel-logging.js"]')) run('nutrition/bowel-logging');
  if (find('script[src^="/member/progress/cycle.js"]')) run('progress/cycle');
  run('progress/progress');
  if (options.preview) {
    const {biometricsPage} = require('../scripts/staging/round-preview/biometrics.cjs');
    w.eval(biometricsPage(readFileSync('member/progress/page.js','utf8')));
  } else run('progress/page');
  await settle();
  return {w, find, calls, signOut: () => authChange('SIGNED_OUT', null)};
}

async function expand(details) {
  const toggled = new Promise(resolve => details.addEventListener('toggle', resolve, {once:true}));
  details.querySelector('summary').click();
  await toggled;
  await settle();
}

test('Progress loads the period alongside contact lookup after paid access. Slow metrics leave the overview usable', async t => {
  const reads = [];
  const contact = Promise.withResolvers();
  const metrics = Promise.withResolvers();
  const {find, calls} = await openProgress(t, '', true, undefined, {reads, contact:contact.promise, metrics:metrics.promise});
  assert.deepEqual(calls.map(([name]) => name), ['member_paid_access_allowed', 'get_my_client_progress']);
  assert.deepEqual(reads.map(read => read.view), ['my_member_dashboard']);
  assert.equal(find('.rva-progress-weight'), null);
  contact.resolve({data:{contact_id:'member'}});
  await settle();
  assert.deepEqual(reads.slice(1).map(read => read.view), ['my_health_metric_latest', 'my_recent_progress']);
  for (const {filters} of reads.slice(1)) {
    assert.equal(filters.contact_id, 'member');
    assert.ok(['energy','cognitive_clarity','stress','sleep_hours','mood','body_fat'].every(key => filters.metric_key.includes(key)));
  }
  assert.equal(find('.rva-progress-habits strong').textContent, '75%');
  assert.equal(find('.rva-progress-metrics'), null);
  find('[role=tab]:nth-child(2)').click();
  const input = find('.rva-progress-measurement input');
  input.value = '161';
  metrics.resolve({data:[{metric_key:'energy', value_numeric:7, unit:'1-10', recorded_at:'2026-12-17T12:00:00Z'}]});
  await settle();
  assert.equal(find('.rva-progress-metric strong').textContent, '7/10');
  assert.equal(find('.rva-progress-measurement input'), input);
  assert.equal(input.value, '161');
  assert.equal(find('[role=tab][aria-selected=true]').textContent, 'Metrics');
});

test('Weight and habit history reach older entries outside the chart window, including two weights on one day', async t => {
  const requests = [];
  const weights = Array.from({length:26}, (_,i) => ({
    contact_id:'member', metric_key:'weight', value_numeric:160+i, unit:'lb',
    recorded_at:new Date(Date.UTC(2026, 11, 21 - 2*i, 12)).toISOString(),
  }));
  weights.splice(1, 0, {...weights[0], value_numeric:160.5, recorded_at:'2026-12-21T11:00:00Z'});
  const habits = [
    {contact_id:'member', checkin_date:'2026-12-21', value:1, client_habits:{title:'Read <img>', unit:null}},
    {contact_id:'member', checkin_date:'2025-10-10', value:20, client_habits:{title:'Walk', unit:'minutes'}},
  ];
  const {find} = await openProgress(t, '?section=program', true, undefined, {history(request, first, last) {
    requests.push({request, first, last});
    return {data:(request.view === 'my_health_metric_timeline' ? weights : habits).slice(first, last+1)};
  }});
  assert.equal(requests.length, 0);
  const weight = find('.rva-progress-weight details');
  const habit = find('.rva-progress-habits details');
  await expand(weight);
  const rows = weight.querySelector('tbody').rows;
  assert.equal(rows.length, 25);
  assert.equal(rows[0].cells[1].textContent, '160 lb');
  assert.equal(rows[1].cells[1].textContent, '160.5 lb');
  assert.equal(weight.querySelector('button').hidden, false);
  weight.querySelector('button').click();
  await settle();
  assert.equal(rows.length, weights.length);
  assert.equal(rows[26].cells[0].textContent, new Intl.DateTimeFormat(undefined, {dateStyle:'medium'}).format(Date.parse(weights.at(-1).recorded_at)));
  assert.equal(rows[26].cells[1].textContent, '185 lb');
  assert.equal(weight.querySelector('button').hidden, true);
  await expand(habit);
  assert.deepEqual([...habit.querySelectorAll('tbody tr')].map(row => [...row.cells].map(cell => cell.textContent)), [
    ['Dec 21, 2026', 'Read <img> · 1'], ['Oct 10, 2025', 'Walk · 20 minutes'],
  ]);
  assert.equal(habit.querySelector('img'), null);
  assert.deepEqual(requests.map(({request, first, last}) => [request.view, request.filters, request.order[0], first, last]), [
    ['my_health_metric_timeline', {contact_id:'member',metric_key:'weight'}, ['recorded_at',false], 0, 25],
    ['my_health_metric_timeline', {contact_id:'member',metric_key:'weight'}, ['recorded_at',false], 25, 50],
    ['habit_checkins', {contact_id:'member'}, ['checkin_date',false], 0, 25],
  ]);
  find('[role=tab]:nth-child(2)').click();
  assert.equal(find('.rva-progress-weight summary').textContent, 'Weight history');
  assert.match(find('.rva-progress-habits').textContent, /Habit history/);
});

test('History distinguishes empty data from a failed read, refuses another member and drops a late response', async t => {
  const row = {contact_id:'other', metric_key:'weight', recorded_at:'2026-12-14T01:00:00Z', value_numeric:185, unit:'lb'};
  const late = Promise.withResolvers();
  const results = [{error:{code:'42501'}}, {data:[row]}, {data:[]}, late.promise];
  const {find, signOut} = await openProgress(t, '', true, undefined, {history:() => results.shift()});
  const weight = find('.rva-progress-weight details');
  await expand(weight);
  const retry = weight.querySelector('button');
  assert.equal(retry.textContent, 'Try again');
  retry.click();
  await settle();
  assert.doesNotMatch(weight.textContent, /185/);
  assert.match(weight.textContent, /Couldn’t load/);
  retry.click();
  await settle();
  assert.match(weight.textContent, /No weights recorded yet/);
  const habit = find('.rva-progress-habits details');
  await expand(habit);
  signOut();
  late.resolve({data:[{contact_id:'member', checkin_date:'2026-11-29', value:5, client_habits:{title:'Walk'}}]});
  await settle();
  assert.equal(habit.querySelector('tbody tr'), null);
  assert.equal(find('#progress-workspace').childElementCount, 0);
});

test('Dashboard opens Biometrics for health data. My Program keeps Progress for tracking meals and habits', async t => {
  const {find, calls, signOut} = await openProgress(t, '?section=program');
  assert.equal(find('.progress-page-header h1').textContent, 'Progress');
  assert.equal(find('title').textContent, 'Progress | ReVitalized Academy');
  assert.equal(find('[role=tablist]').getAttribute('aria-label'), 'Progress views');
  assert.equal(calls.find(([name]) => name === 'get_my_client_progress')[1].p_days, 7);
  assert.deepEqual([...find('.rva-quick-track').querySelectorAll('a')].map(a => [a.textContent, a.pathname + a.search]), [
    ['Water', '/member/nutrition/?action=water'], ['Meal', '/member/nutrition/?action=meal'],
    ['Workout', '/member/workouts/?action=start'], ['Bowel movement', '/member/progress/?section=program&action=bowel'],
  ]);
  assert.equal(find('.rva-program-week .rva-progress-habits strong').textContent, '75%');
  assert.equal(find('.rva-program-week .rva-progress-habits a').pathname, '/member/habits/');
  assert.match(find('.rva-program-week .rva-progress-habits').textContent, /1 of 2 scheduled days/);
  assert.equal(find('.rva-program-week .rva-progress-nutrition strong').textContent, '40%');
  assert.equal(find('.rva-progress-measurement details').open, false);
  signOut();
  assert.equal(find('.rva-quick-track, .rva-program-week'), null);
  const dashboard = await openProgress(t, '');
  assert.equal(dashboard.find('.progress-page-header h1').textContent, 'Biometrics');
  assert.equal(dashboard.w.document.title, 'Biometrics | ReVitalized Academy');
  assert.equal(dashboard.find('[role=tablist]').getAttribute('aria-label'), 'Biometrics views');
  assert.equal(dashboard.find('#progress-search-toggle').getAttribute('aria-label'), 'Find a Biometrics view');
  assert.equal(dashboard.find('.rva-progress-weight summary').textContent, 'Weight history');
  assert.ok(dashboard.find('.rva-progress-measurement select option[value=weight]'));
  assert.equal(dashboard.calls.find(([name]) => name === 'get_my_client_progress')[1].p_days, 30);
  assert.equal(dashboard.find('.rva-quick-track, .rva-program-week'), null);
});

test('Metrics uses the exact weekly summary question on both routes with or without an answer', async t => {
  for (const query of ['', '?section=program']) {
    const {find} = await openProgress(t, query, true, name => {
      if (name === 'get_my_weekly_progress_checkin') {
        return {data:{history:query ? [] : [{period_start:'2026-12-14', value:7}]}};
      }
    });
    find('[role=tab]:nth-child(2)').click();
    assert.equal(find('.rva-progress-health-history h2').textContent, 'How healthy did you feel this week?');
    if (query) assert.match(find('.rva-progress-health-history').textContent, /first weekly check-in/);
    else assert.equal(find('.rva-progress-health-history strong').textContent, '7/10');
  }
});

test('A local midnight keeps the drawer and the selected Progress range', async t => {
  for (const [query, days] of [['?section=program', 7], ['', 30]]) {
    const {w, find, calls} = await openProgress(t, query);
    const drawer = find('#shell-menu');
    assert.ok(drawer);
    w.Date = class extends Date {
      constructor(...args) { super(...(args.length ? args : [2026, 11, 22])); }
    };
    w.dispatchEvent(new w.CustomEvent('rva:local-day'));
    await settle();
    const reads = calls.filter(([name]) => name === 'get_my_client_progress');
    assert.equal(reads.length, 2);
    assert.equal(reads[1][1].p_days, days);
    assert.equal(reads[1][1].p_end_date, '2026-12-22');
    assert.equal(find('#shell-menu'), drawer);
    assert.equal(w.document.querySelectorAll('.shell-toggle').length, 1);
    assert.equal(w.document.querySelectorAll('.rva-quick-track a').length, days === 7 ? 4 : 0);
  }
});

test('Quick track and the previous daily link open the member log without saving, after the paid access check', async t => {
  for (const action of ['bowel', 'daily']) {
    const query = '?section=program&action=' + action;
    const denied = await openProgress(t, query, false);
    assert.deepEqual(denied.calls.map(([name]) => name), ['member_paid_access_allowed']);
    assert.equal(denied.find('[data-bowel], .rva-quick-track'), null);
    const {find, calls, w} = await openProgress(t, query);
    const tab = find('[role=tab][aria-selected=true]');
    assert.equal(tab.textContent, 'Bowel log');
    assert.equal(w.document.activeElement, tab);
    assert.equal(find('[data-bowel=actions]').hidden, false);
    assert.equal(find('.rva-progress-measurement details'), null);
    assert.deepEqual(calls.filter(([name]) => /bowel|record_my_progress/.test(name)).map(([name]) => name), ['get_my_bowel_day']);
  }
});

test('Progress reads the selected day and server totals after save, edit and confirmed delete', async t => {
  let saved;
  const {find, w, calls} = await openProgress(t, '?section=program&action=bowel', true, (name, args) => {
    if (name === 'get_my_bowel_day') {
      const items = saved && saved.log_date === args.p_date ? [saved] : [];
      return {data:{items, count_7:3 + items.length, count_30:12 + items.length}};
    }
    if (name === 'save_my_bowel_entry') {
      saved = {id:'entry', log_date:args.p_date, log_time:args.p_time, note:args.p_note, bristol_type:args.p_bristol_type};
      return {data:saved.id};
    }
    if (name === 'delete_my_bowel_entry') {
      saved = null;
      return {data:true};
    }
  });
  const b = key => find('[data-bowel=' + key + ']');
  const day = b('day').value;
  assert.match(b('counts').textContent, /0 entries · 3 in 7 days · 12 in 30 days/);
  b('details').click();
  b('time').value = '08:30';
  b('type').value = '4';
  b('note').value = 'TEST <b>note</b>';
  b('save').click();
  b('save').click();
  await settle();
  assert.equal(saved.log_date, day);
  assert.match(b('list').textContent, /08:30 · Bristol type 4TEST <b>note<\/b>/);
  assert.equal(b('list').querySelector('b'), null);
  assert.match(b('counts').textContent, /1 entry · 4 in 7 days · 13 in 30 days/);
  b('edit').click();
  b('time').value = '09:15';
  b('save').click();
  await settle();
  assert.deepEqual(calls.filter(([name]) => name === 'save_my_bowel_entry').map(([, args]) => args.p_id), [null, 'entry']);
  b('prev').click();
  await settle();
  assert.notEqual(b('day').value, day);
  assert.equal(b('list').childElementCount, 0);
  b('next').click();
  await settle();
  assert.equal(b('day').value, day);
  assert.match(b('list').textContent, /09:15/);
  w.confirm = () => false;
  b('delete').click();
  assert(!calls.some(([name]) => name === 'delete_my_bowel_entry'));
  w.confirm = () => true;
  b('delete').click();
  await settle();
  assert.deepEqual(structuredClone(calls.slice(-2)), [
    ['delete_my_bowel_entry', {p_id:'entry'}], ['get_my_bowel_day', {p_date:day}],
  ]);
  assert.equal(b('list').childElementCount, 0);
  assert.match(b('counts').textContent, /0 entries · 3 in 7 days · 12 in 30 days/);
  assert(!calls.some(([name]) => name === 'record_my_progress'));
});

test('A failed delete clears stale counts and requires a fresh member read, even after changing tabs', async t => {
  const {find, w, calls, signOut} = await openProgress(t, '?section=program&action=bowel', true, (name, args) => {
    if (name === 'get_my_bowel_day') return {data:{
      items:[{id:'first', log_date:args.p_date, log_time:'06:20:00', note:'private'}], count_7:1, count_30:1,
    }};
    if (name === 'delete_my_bowel_entry') return {data:false};
  });
  w.confirm = () => true;
  find('[data-bowel=delete]').click();
  await settle();
  assert.equal(find('[data-bowel=counts]').textContent, '');
  assert.equal(find('[data-bowel=delete]'), null);
  assert.match(find('[data-bowel=status]').textContent, /unconfirmed/);
  find('[data-bowel=retry]').click();
  await settle();
  const button = find('[data-bowel=delete]');
  find('[role=tab]:first-child').click();
  button.click();
  assert.equal(find('[data-bowel=list]'), null);
  find('[role=tab]:last-child').click();
  await settle();
  assert.match(find('[data-bowel=list]').textContent, /private/);
  const current = find('[data-bowel=delete]');
  signOut();
  current.click();
  assert.equal(find('#progress-workspace').textContent, '');
  assert.equal(calls.filter(([name]) => name === 'delete_my_bowel_entry').length, 1);
});

test('Progress search finds the log, protects an open entry at midnight and rejects late reads after sign-out', async t => {
  let finish;
  const {find, w, calls, signOut} = await openProgress(t, '', true, (name, args) => {
    if (name === 'get_my_bowel_day' && args.p_date === '2020-01-01') {
      return new Promise(resolve => { finish = resolve; });
    }
  });
  assert(!calls.some(([name]) => name === 'get_my_bowel_day'));
  find('#progress-search-toggle').click();
  const search = find('#progress-search-input');
  for (const term of ['Bristol', 'bowel movement', 'bowel history']) {
    search.value = term;
    search.dispatchEvent(new w.Event('input'));
    assert.equal(find('#progress-search-results button').textContent, 'Bowel log');
  }
  find('#progress-search-results button').click();
  await settle();
  find('[data-bowel=details]').click();
  find('[data-bowel=note]').value = 'unfinished';
  w.dispatchEvent(new w.CustomEvent('rva:local-day'));
  await settle();
  assert.equal(find('[data-bowel=note]').value, 'unfinished');
  find('[data-bowel=cancel]').click();
  await settle();
  const day = find('[data-bowel=day]');
  day.value = '2020-01-01';
  day.dispatchEvent(new w.Event('change'));
  const list = find('[data-bowel=list]');
  signOut();
  finish({data:{items:[{id:'test', log_date:day.value, log_time:'06:20:00', note:'private'}], count_7:1, count_30:1}});
  await settle();
  assert.equal(list.textContent, '');
  assert.equal(find('#progress-workspace').textContent, '');
});

test('The log follows today after a midnight cancel, keeps a chosen day and clears a hidden editor on sign-out', async t => {
  const {w, find, signOut} = await openProgress(t, '?section=program&action=bowel');
  const b = key => find('[data-bowel=' + key + ']');
  const original = b('day').value;
  const tomorrow = new Date(original + 'T12:00:00');
  tomorrow.setDate(tomorrow.getDate() + 1);
  b('details').click();
  w.Date = class extends Date {
    constructor(...args) { super(...(args.length ? args : [tomorrow])); }
  };
  w.dispatchEvent(new w.CustomEvent('rva:local-day'));
  assert.equal(b('date').value, original);
  b('cancel').click();
  await settle();
  assert.notEqual(b('day').value, original);
  b('prev').click();
  await settle();
  assert.equal(b('day').value, original);
  w.dispatchEvent(new w.CustomEvent('rva:local-day'));
  await settle();
  assert.equal(b('day').value, original);
  b('details').click();
  const note = b('note');
  note.value = 'private draft';
  find('[role=tab]:first-child').click();
  signOut();
  assert.equal(note.value, '');
});

test('Only Metrics requests optional intake height, once per Progress mount', async t => {
  const {find, calls} = await openProgress(t, '?section=program', true, name => {
    if (name === 'get_my_intake_body_measurements') return {data:{height_cm:172}};
  });
  const reads = () => calls.filter(([name]) => name === 'get_my_intake_body_measurements').length;
  const tab = index => find('[role=tab]:nth-child(' + index + ')').click();
  tab(3);
  tab(4);
  await settle();
  assert.equal(reads(), 0);
  for (let i = 0; i < 2; i++) {
    tab(2);
    await settle();
    assert.match(find('.rva-progress-panel').textContent, /Height172 cm/);
    tab(1);
  }
  assert.equal(reads(), 1);
});

test('An absent intake module leaves Metrics usable and the direct bowel route makes no intake request', async t => {
  const {find, calls} = await openProgress(t, '?section=program&action=bowel', true, name => {
    if (name === 'get_my_intake_body_measurements') return {status:404,error:{code:'PGRST202'}};
  });
  assert(!calls.some(([name]) => name === 'get_my_intake_body_measurements'));
  assert.ok(find('[data-bowel=details]'));
  find('[role=tab]:nth-child(2)').click();
  await settle();
  assert.ok(find('.rva-progress-measurement'));
  assert.doesNotMatch(find('.rva-progress-panel').textContent, /Height/);
});

test('Late intake height cannot populate a previous tab or a signed-out workspace', async t => {
  for (const leave of ['tab', 'sign-out']) {
    let finish;
    const {find, signOut} = await openProgress(t, '', true, name => {
      if (name === 'get_my_intake_body_measurements') return new Promise(resolve => { finish = resolve; });
    });
    find('[role=tab]:nth-child(2)').click();
    await settle();
    const grid = find('.rva-progress-habits').parentElement;
    if (leave === 'tab') find('[role=tab]:last-child').click();
    else signOut();
    finish({data:{height_cm:172}});
    await settle();
    assert.doesNotMatch(grid.textContent, /172 cm/);
    assert.doesNotMatch(find('#progress-workspace').textContent, /172 cm/);
  }
});

test('Other measurements keep their numeric form and earlier Bristol readings stay read-only', async t => {
  const {find, w, calls} = await openProgress(t, '', true, name => {
    if (name === 'get_my_progress_measurement_fields') return {data:[{
      metric_key:'bristol_stool_type', value_numeric:3, recorded_at:'2026-12-11T12:00:00Z',
    }]};
    if (name === 'record_my_progress') return {data:true};
  });
  find('[role=tab]:nth-child(2)').click();
  assert.match(find('.rva-progress-reading-list').textContent, /Bristol.*Type 3/);
  assert.equal(find('option[value="bristol_stool_type"]'), null);
  find('.rva-progress-measurement summary').click();
  const select = find('.rva-progress-measurement select');
  select.value = 'waist';
  select.dispatchEvent(new w.Event('change'));
  find('.rva-progress-measurement input').value = '31.5';
  find('.rva-progress-measurement button').click();
  await settle();
  assert.deepEqual(structuredClone(calls.filter(([name]) => name === 'record_my_progress')),
    [['record_my_progress', {p_metric_key:'waist', p_value_numeric:31.5}]]);
  assert.equal(find('[role=tab][aria-selected=true]').textContent, 'Metrics');
  assert.match(find('.rva-progress-measurement [role=status]').textContent, /Measurement saved/);
  assert(!calls.some(([name]) => name.includes('bowel')));
});

test('Progress reserves 100% for all scheduled check-ins and meals, including graph and labels', t => {
  const {w, find, run} = page(t);
  if (find('script[src^="/member/progress/cycle.js"]')) run('progress/cycle');
  run('progress/progress');
  for (const [completed, rate] of [[199,99],[200,100],[125,63],[0,0]]) {
    w.RVAClientProgress.render(find('main'), {
      habits:[{date:'2026-12-14', completed, total:200}], nutrition:{completed, planned:200}
    });
    assert.equal(find('.rva-progress-habits strong').textContent,rate+'%');
    assert.equal(find('.rva-progress-habit-bar').position,completed/200);
    find('[role=tab]:nth-child(2)').click();
    assert.equal(find('.rva-progress-habits strong').textContent,rate+'%');
    assert.equal(Number(find('.rva-progress-bar').getAttribute('y')) === 0, completed === 200);
    assert.equal(find('.rva-progress-nutrition strong').textContent,rate+'%');
    assert.equal(find('.rva-progress-nutrition meter').value,completed);
  }
});

test('Missing or invalid habit counts cannot turn a partial history into perfect completion', t => {
  const {w, find, run} = page(t);
  if (find('script[src^="/member/progress/cycle.js"]')) run('progress/cycle');
  run('progress/progress');
  const valid = {date:'2026-12-14',completed:1,total:1};
  for (const habits of [null, [valid, {date:'2026-12-15',completed:null,total:2}],
    [valid,{date:'2026-12-15',completed:1,total:0}]]) {
    w.RVAClientProgress.render(find('main'), {habits});
    assert.match(find('.rva-progress-habits').textContent,/unavailable/);
    assert.equal(find('.rva-progress-habit-bar'), null);
  }
  w.RVAClientProgress.render(find('main'), {habits:[{...valid,total:0,completed:0}]});
  assert.match(find('.rva-progress-habits').textContent,/No habit check-ins/);
});

test('Home uses today’s complete habit list and suppresses stale fallback totals on a failed read', async t => {
  const {w, find, run} = page(t,'member/app');
  let current = makeHabits(199);
  let refresh;
  w.RVA_ENV = {};
  w.RVAHealthMission = {connect(_,options) {refresh=options.onSaved; return {load(){},reset(){}};}};
  w.supabase = {createClient:() => ({
    auth:{getUser:async()=>({data:{user:{id:'member'}}}),onAuthStateChange(){}},
    async rpc(name,args) {
      if (name==='member_paid_access_allowed') return {data:true};
      if (name==='get_my_client_dashboard') return {data:{first_name:'Member',habits:makeHabits(200)}};
      if (name==='get_my_habit_progress') return current ? {data:{date:args.p_date,habits:current}} : {error:{}};
      return {data:null};
    }
  })};
  run('app/dashboard-view');
  run('app/client-shell');
  await settle();
  assert.equal(find('#journey-progress').textContent, '99% Complete');
  current = makeHabits(200);
  refresh();
  await settle();
  assert.equal(find('#journey-progress').textContent,'100% Complete');
  for (current of [null,[current[0],{}]]) {
    refresh();
    await settle();
    assert.equal(find('#journey-progress').hidden,true);
    assert.match(find('#journey-empty').textContent,/unavailable/);
    assert.match(find('#member-name').textContent,/Member/);
  }
});

test('Habit Tracker meter uses exact check-in counts', async t => {
  const {w, find, run} = page(t,'member/habits');
  w.RVA_ENV = {};
  w.supabase = {createClient:() => ({
    auth:{getUser:async()=>({data:{user:{id:'member'}}}),onAuthStateChange(){}},
    from:()=>({select:()=>({gte:()=>({lte:async()=>({data:[]})})})}),
    async rpc(name,args) {
      if (name==='member_paid_access_allowed') return {data:true};
      if (name==='get_my_habit_progress') return {data:{date:args.p_date,habits:makeHabits(199)}};
      return {data:null};
    }
  })};
  run('habits/habits');
  await settle();
  assert.equal(find('#habit-completion-label').textContent,'199 of 200 complete');
  assert.equal(find('#habit-completion-progress').position,199/200);
});

test('Detox history groups the member’s diary days beside meals and preserves untyped entries', async t => {
  const requests = [];
  const rows = [
    ['2026-12-21', 2], ['2026-12-21', 4], ['2026-12-20', null], ['2026-12-19', 5], ['2026-12-15', 1]
  ].map(([log_date,bristol_type]) => ({contact_id:'member',created_by:'member',log_date,bristol_type}));
  const {find, calls} = await openProgress(t, '?section=program', true, undefined, {diary(request, first) {
    requests.push(request);
    return {data:rows.slice(first, first + 3), count:rows.length};
  }});
  assert.equal(requests.length, 2);
  assert.equal(requests[0].fields, 'contact_id,created_by,log_date,bristol_type');
  assert.equal(requests[0].count, 'exact');
  assert.deepEqual(requests[0].filters, {contact_id:'member',created_by:'member'});
  assert.deepEqual(requests[0].start, ['log_date','2026-12-15']);
  assert.deepEqual(requests[0].end, ['log_date','2026-12-21']);
  const card = find('.rva-progress-nutrition + .rva-progress-detox');
  assert.equal(card.querySelector('strong').textContent, '5');
  assert.match(card.textContent, /logged on 4 days/);
  assert.match(card.querySelector('dd').textContent, /2 entriesBristol types 2, 4/);
  assert.equal(card.querySelectorAll('dd')[1].textContent, '1 entry');
  assert.equal(card.querySelector('details dt').textContent, 'Dec 15');
  assert.equal(find('.rva-progress-drivers'), null);
  assert.ok(!calls.some(([name]) => name === 'get_my_client_dashboard'));
  rows.splice(1);
  find('[role=tab]:nth-child(2)').click();
  await settle();
  assert.equal(find('.rva-progress-detox strong').textContent, '1');
});

test('Detox history never shows a partial, malformed or out-of-scope diary as a valid total', async t => {
  const row = {contact_id:'member', created_by:'member', log_date:'2026-12-16', bristol_type:3};
  const late = Promise.withResolvers();
  const replies = [
    {data:[],count:0}, {error:{code:'42501'}}, {data:[],count:1},
    ...[{contact_id:'other'}, {created_by:'other'}, {bristol_type:9}, {log_date:'2026-12-22'}]
      .map(change => ({data:[row,{...row,...change}],count:2})), late.promise
  ];
  const {find, signOut} = await openProgress(t, '', true, undefined, {diary:()=>replies.shift()});
  assert.equal(find('.rva-progress-detox'), null);
  const metrics = find('[role=tab]:nth-child(2)');
  metrics.click();
  await settle();
  assert.match(find('.rva-progress-detox').textContent, /No bowel movements/);
  while (replies.length > 1) {
    metrics.click();
    await settle();
    assert.match(find('.rva-progress-detox').textContent, /Couldn’t load/);
    assert.equal(find('.rva-progress-detox strong'), null);
    assert.equal(find('.rva-progress-nutrition strong').textContent, '40%');
  }
  metrics.click();
  const pending = find('.rva-progress-detox');
  signOut();
  late.resolve({data:[row], count:1});
  await settle();
  assert.equal(pending.querySelector('strong'), null);
});

test('Biometrics uses Today’s recorded score, and matches sparse calibrated results by driver, never position', async t => {
  const {find} = await openProgress(t, '', true, name => {
    if (name === 'get_my_client_dashboard') return {data:{health_score:79.6,driver_scores:[99]}};
    if (name === 'member_health_questions') return {data:{
      items:{}, starting_score:62, chart:[{label:'Cellular Hydration',score:90}],
      calibrated_driver_scores:[
        {label:'Electrobiology Regulation',score:65}, {label:'wise_budgeting',score:0}, {label:'G.I. Renovation',score:92.25},
        {label:'the_living_diet',score:73}, {label:'The Living Diet',score:81},
        {label:'Systemic Detoxification',score:'80'}, {label:'Stress',score:72},
        {label:'Hormone Balancing',score:101}, {label:'Mentality Realignment',score:-1}
      ],
    }};
  });
  const card = find('.rva-progress-panel > .rva-progress-drivers:first-child');
  assert.equal(card.querySelector('strong').textContent, '80');
  assert.equal(card.querySelectorAll('circle').length, 12);
  assert.deepEqual([...card.querySelectorAll('.rva-driver-scored')].map(node=>node.dataset.driver),
    ['electrobiology_rhythms','gastrointestinal_renovation','wise_budgeting']);
  assert.deepEqual([...card.querySelectorAll('text')].map(node=>node.textContent), ['65','92.25','0']);
  assert.deepEqual([...card.querySelectorAll('dt')].map(node=>node.textContent), ['Electrobiology Rhythms','G.I. Renovation','Wise Budgeting']);
});

test('Biometrics keeps the dashboard score when the profile summary denies access', async t => {
  const {find, calls} = await openProgress(t, '', true, name => {
    if (name === 'get_my_client_dashboard') return {data:{health_score:92}};
    if (name === 'member_health_questions') return {status:403,error:{code:'42501'}};
  });
  const card = find('.rva-progress-panel > .rva-progress-drivers:first-child');
  assert.equal(card.querySelector('.rva-driver-ring strong').textContent, '92');
  assert.equal(card.querySelectorAll('circle[data-driver]').length, 12);
  assert.equal(card.querySelector('.rva-driver-scored, svg text, dd'), null);
  assert.ok(calls.some(([name, args]) => name === 'member_health_questions' && args.op === 'summary'));
  assert.ok(!calls.some(([name]) => name === 'review_member_profile'));
});

test('Biometrics preserves starting zero, omits missing results and drops late reads on sign-out', async t => {
  const absent = await openProgress(t, '', true, name => {
    if (name === 'member_health_questions') return {error:{code:'PGRST202'}};
    if (name === 'review_member_profile') return {data:{items:{},starting_score:0}};
    if (name === 'get_my_client_dashboard') return {data:{health_score:101}};
  });
  assert.equal(absent.find('.rva-driver-ring strong').textContent, '0');
  assert.match(absent.find('.rva-driver-ring').textContent, /Starting score/);
  assert.equal(absent.find('.rva-driver-scored, .rva-driver-ring text'), null);
  const denied = await openProgress(t, '', true, () => undefined);
  assert.equal(denied.find('.rva-driver-ring strong'), null);
  assert.equal(denied.find('.rva-driver-scored'), null);
  assert.ok(!denied.calls.some(([name])=>name === 'review_member_profile'));
  const late = Promise.withResolvers();
  const session = await openProgress(t, '', true, name => name === 'member_health_questions' ? late.promise : undefined);
  session.signOut();
  late.resolve({data:{items:{},starting_score:73}});
  await settle();
  assert.equal(session.find('#progress-workspace').childElementCount, 0);
});

test('Only #427 Biometrics accepts a server-confirmed migrated TEST membership', async t => {
  const url = 'https://deploy-preview-427--revitalizedacademy.netlify.app';
  const env = {environment:'staging', paymentMode:'synthetic', appOrigin:url,
    supabaseUrl:'https://ferlxtisjxdvkjkgkqiy.supabase.co'};
  const rpc = (name) => name === 'justyn_test_member_access' ? {data:true} : undefined;
  const opts = {url,env,preview:true};
  const reads = [];
  const session = await openProgress(t,'',false,rpc,{...opts,reads});
  assert.deepEqual(session.calls.slice(0,2).map(([k]) => k), ['member_paid_access_allowed','justyn_test_member_access']);
  assert.equal(reads[0].view,'profiles');
  assert.deepEqual(reads[0].filters,{user_id:'member'});
  assert(session.calls.some(([k]) => k === 'member_health_questions'));
  const standard = [];
  const paid = await openProgress(t,'',true,rpc,{...opts,reads:standard});
  assert.equal(standard[0].view,'my_member_dashboard');
  assert(!paid.calls.some(([k]) => k === 'justyn_test_member_access'));
  for (const [query,config] of [['?section=program',opts],['?view=photos',opts],
    ['',{...opts,preview:false}],['',{...opts,url:'https://example.invalid'}],
    ['',{...opts,env:{...env,environment:'production'}}],['',{...opts,env:{...env,supabaseUrl:'https://other.invalid'}}]]) {
    const denied = await openProgress(t,query,false,rpc,config);
    assert.deepEqual(denied.calls.map(([k])=>k),['member_paid_access_allowed']);
    assert(denied.find('#progress-workspace').hidden);
  }
  for (const response of [{data:false},{error:{code:'42501'}},{data:null}]) {
    const denied = await openProgress(t,'',false,name=>name==='justyn_test_member_access'?response:undefined,opts);
    assert(denied.find('#progress-workspace').hidden);
    assert(!denied.calls.some(([k])=>k==='member_health_questions'));
  }
});

test('Cycle is absent from the page and search unless the server explicitly grants access', async t => {
  for (const response of [{data:false}, {data:'true'}, {data:true,error:{code:'42501'}}, {error:{code:'PGRST202'}}]) {
    const {find, calls} = await openProgress(t, '?section=program&action=cycle', true,
      name => name === 'my_cycle_available' ? response : undefined);
    assert.equal(find('[data-cycle-tab]'), null);
    find('#progress-search-toggle').click();
    assert.doesNotMatch(find('#progress-search-results').textContent, /cycle|period|ovulation/i);
    assert.deepEqual(structuredClone(calls.filter(([name]) => name.includes('cycle'))),
      [['my_cycle_available', {p_expected_contact_id:'member'}]]);
  }
  const delayed = Promise.withResolvers();
  const {find, signOut} = await openProgress(t, '', true,
    name => name === 'my_cycle_available' ? delayed.promise : undefined);
  assert.equal(find('[data-cycle-tab]'), null);
  assert.ok(find('.rva-progress-weight'));
  signOut();
  delayed.resolve({data:true});
  await settle();
  assert.equal(find('[data-cycle-tab]'), null);
});

test('Cycle opens on demand, supports calendar navigation, logs both markers and removes an entry', async t => {
  const writes = [];
  const rows = new Map();
  const {w, find, calls} = await openProgress(t, '?section=program', true, (name, args) => {
    if (name === 'my_cycle_available') return {data:true};
    if (name === 'get_my_cycle_month') return {data:[...rows.values()].filter(row => row.day.startsWith(args.p_month.slice(0,7)))};
    if (name === 'set_my_cycle_day') {
      writes.push(structuredClone(args));
      if (args.p_period || args.p_ovulation) rows.set(args.p_day, {day:args.p_day,period:args.p_period,ovulation:args.p_ovulation});
      else rows.delete(args.p_day);
      return {data:true};
    }
  });
  assert.ok(find('[data-cycle-tab]'));
  assert(!calls.some(([name]) => name === 'get_my_cycle_month'));
  find('#progress-search-toggle').click();
  const search = find('#progress-search-input');
  search.value = 'ovulation';
  search.dispatchEvent(new w.Event('input'));
  assert.equal(find('#progress-search-results button').textContent, 'Cycle');
  find('#progress-search-results button').click();
  await settle();
  const cycle = key => find('[data-cycle="' + key + '"]');
  const selected = () => find('.rva-cycle-grid [aria-pressed=true]');
  const today = selected().dataset.day;
  cycle('previous').click();
  await settle();
  const first = selected();
  assert.notEqual(first.dataset.day.slice(0,7), today.slice(0,7));
  assert.equal(first.dataset.day.slice(-2), '01');
  first.dispatchEvent(new w.KeyboardEvent('keydown', {key:'ArrowDown'}));
  const day = selected().dataset.day;
  assert.equal(day.slice(-2), '08');
  assert.equal(cycle('save').disabled, true);
  cycle('period').click();
  cycle('ovulation').click();
  cycle('save').click();
  cycle('save').click();
  assert.equal(cycle('next').disabled, true);
  await settle();
  assert.deepEqual(writes, [{p_expected_contact_id:'member',p_day:day,p_period:true,p_ovulation:true}]);
  assert.match(selected().getAttribute('aria-label'), /period, ovulation/);
  cycle('today').click();
  await settle();
  assert.equal(selected().dataset.day, today);
  assert.equal(find('.rva-cycle-grid .rva-cycle-period'), null);
  cycle('previous').click();
  await settle();
  find('[data-day="' + day + '"]').click();
  assert.equal(cycle('period').checked, true);
  assert.equal(cycle('ovulation').checked, true);
  cycle('period').click();
  cycle('save').click();
  await settle();
  assert.equal(selected().querySelector('.rva-cycle-period'), null);
  assert.ok(selected().querySelector('.rva-cycle-ovulation'));
  cycle('ovulation').click();
  assert.equal(cycle('save').textContent, 'Remove entry');
  cycle('save').click();
  await settle();
  assert.equal(rows.size, 0);
  assert.equal(find('.rva-cycle [role=status]').textContent, 'Entry removed.');
  assert.equal(w.localStorage.length + w.sessionStorage.length, 0);
});

test('Cycle fails closed on revoked access, preserves failed saves for retry and drops late responses', async t => {
  const reads = [{error:{}}, {data:[{day:12,period:true,ovulation:false}]}, {data:[]}];
  const writes = [{error:{}}, {error:{code:'42501'}}];
  const late = Promise.withResolvers();
  const {find, signOut, w} = await openProgress(t, '', true, name => {
    if (name === 'my_cycle_available') return {data:true};
    if (name === 'get_my_cycle_month') return reads.shift() || late.promise;
    if (name === 'set_my_cycle_day') return writes.shift();
  });
  const cycle = key => find('[data-cycle="' + key + '"]');
  find('[data-cycle-tab]').click();
  await settle();
  assert.equal(find('.rva-cycle fieldset').hidden, true);
  cycle('retry').click();
  await settle();
  assert.equal(find('.rva-cycle fieldset').hidden, true);
  cycle('retry').click();
  await settle();
  cycle('period').click();
  cycle('save').click();
  await settle();
  assert.equal(cycle('period').checked, true);
  assert.match(find('.rva-cycle [role=status]').textContent, /couldn’t confirm/);
  assert.equal(find('.rva-cycle-grid .rva-cycle-period'), null);
  cycle('save').click();
  await settle();
  assert.equal(find('[data-cycle-tab]'), null);
  assert.equal(find('.rva-cycle'), null);
  Object.defineProperty(w.document, 'visibilityState', {value:'visible'});
  w.document.dispatchEvent(new w.Event('visibilitychange'));
  await settle();
  find('[data-cycle-tab]').click();
  const card = find('.rva-cycle');
  signOut();
  late.resolve({data:[]});
  await settle();
  assert.equal(card.querySelector('[data-day]'), null);
  assert.equal(find('#progress-workspace').childElementCount, 0);
});
