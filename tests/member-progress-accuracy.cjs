'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {JSDOM} = require('jsdom');

function page(t, route) {
  const {window} = new JSDOM(route ? readFileSync(route+'/index.html', 'utf8') : '<main></main>', {
    url:'https://example.invalid/', runScripts:'outside-only'
  });
  t.after(() => window.close());
  return {w:window, find:selector=>window.document.querySelector(selector),
    run:file=>window.eval(readFileSync('member/'+file+'.js', 'utf8'))};
}

const makeHabits = count => Array.from({length:200}, (_,i)=>({id:String(i),name:'Task '+i,completed:i<count}));
const settle = () => new Promise(done => setImmediate(done));

async function openProgress(t, query, paid = true, intercept = () => undefined, options = {}) {
  const {w, find, run} = page(t, 'member/progress');
  w.history.replaceState(null, '', '/member/progress/' + query);
  const calls = [];
  let authChange;
  w.RVA_ENV = {};
  w.supabase = {createClient: () => ({
    auth: {
      getUser: async () => ({data:{user:{id:'member'}}}),
      onAuthStateChange(callback) { authChange = callback; },
    },
    from(view) {
      if (view === 'progress_metric_catalog') {
        return {select() {return this;},eq() {return this;},order() {return options.manual ?? {data:null};}};
      }
      const request = {view, filters:{}, order:[]};
      options.reads?.push(request);
      return {
        select() { return this; }, eq(key, value) { request.filters[key] = value; return this; },
        in(key, values) { request.filters[key] = [...values]; return this; }, not() { return this; },
        order(key, options) { request.order.push([key, options?.ascending]); return this; },
        limit: () => options.metrics ?? {data:[]},
        maybeSingle: () => options.contact ?? {data:{contact_id:'member'}},
        range: (first, last) => options.history(request, first, last),
      };
    },
    async rpc(name, args) {
      calls.push([name, args]);
      const response = intercept(name, args);
      if (response) return response;
      if (name === 'get_my_health_metric_configuration') return {error:{code:'PGRST202'}};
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
  run('app/member-intake');
  run('progress/progress');
  run('progress/page');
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
  assert.equal(find('.rva-progress-habits'), null);
  assert.ok(find('.rva-bio-score'));
  assert.equal(find('.rva-progress-metrics'), null);
  find('[role=tab]:nth-child(2)').click();
  const input = find('.rva-progress-measurement input');
  input.value = '161';
  metrics.resolve({data:[{contact_id:'member', metric_key:'energy', value_numeric:7, unit:'1-10', recorded_at:'2026-12-17T12:00:00Z'}]});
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
  const options = {history(request, first, last) {
    requests.push({request, first, last});
    return {data:(request.view === 'my_health_metric_timeline' ? weights : habits).slice(first, last+1)};
  }};
  const {find} = await openProgress(t, '', true, undefined, options);
  const program = await openProgress(t, '?section=program', true, undefined, options);
  assert.equal(requests.length, 0);
  const weight = find('.rva-progress-weight details');
  const habit = program.find('.rva-progress-habits details');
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
  program.find('[role=tab]:nth-child(2)').click();
  assert.match(program.find('.rva-progress-habits').textContent, /Habit history/);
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
  signOut();
  const program = await openProgress(t, '?section=program', true, undefined, {history:() => results.shift()});
  const habit = program.find('.rva-progress-habits details');
  await expand(habit);
  program.signOut();
  late.resolve({data:[{contact_id:'member', checkin_date:'2026-11-29', value:5, client_habits:{title:'Walk'}}]});
  await settle();
  assert.equal(habit.querySelector('tbody tr'), null);
  assert.equal(find('#progress-workspace').childElementCount, 0);
});

test('My Program opens four tracking tools and summarizes seven days separately from dashboard Biometrics', async t => {
  const {find, calls, signOut} = await openProgress(t, '?section=program');
  assert.equal(calls.find(([name]) => name === 'get_my_client_progress')[1].p_days, 7);
  assert.deepEqual([...find('.rva-quick-track').querySelectorAll('a')].map(a => [a.textContent, a.pathname + a.search]), [
    ['Water', '/member/nutrition/?action=water'], ['Meal', '/member/nutrition/?action=meal'],
    ['Workout', '/member/workouts/?action=start'], ['Bowel movement', '/member/detox/'],
  ]);
  assert.equal(find('.rva-program-week .rva-progress-habits strong').textContent, '75%');
  assert.match(find('.rva-program-week .rva-progress-habits').textContent, /1 of 2 scheduled days/);
  assert.equal(find('.rva-program-week .rva-progress-nutrition strong').textContent, '40%');
  assert.equal(find('.rva-progress-weekly details').open, false);
  assert.equal(find('.bio-content, .rva-progress-weight, .rva-bio-score'), null);
  signOut();
  assert.equal(find('.rva-quick-track, .rva-program-week'), null);
  const dashboard = await openProgress(t, '');
  assert.equal(dashboard.calls.find(([name]) => name === 'get_my_client_progress')[1].p_days, 30);
  assert.equal(dashboard.find('.rva-quick-track, .rva-program-week'), null);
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

test('Saved bowel and daily links still open the member log without saving, after the paid access check', async t => {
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

test('Metrics requests only my Detox history on selection and links the seven-day totals to the same day', async t => {
  const counts = [
    {log_date:'2026-12-14', bowel:5, urine:7},
    {log_date:'2026-12-15', bowel:1, urine:2},
    {log_date:'2026-12-21', bowel:2, urine:4},
  ];
  const {find, calls} = await openProgress(t, '', true, name => {
    if (name === 'get_my_detox_markers') return {data:{
      date:'2026-12-21', counts, items:[{note:'private note'}], checkin:{symptoms:'private answer'},
    }};
  });
  const reads = () => calls.filter(([name]) => name === 'get_my_detox_markers');
  assert.equal(reads().length, 0);
  find('[role=tab]:nth-child(2)').click();
  await settle();
  assert.deepEqual(reads().map(([,args]) => ({...args})), [{p_date:'2026-12-21'}]);
  const card = find('.rva-progress-detox');
  assert.equal(find('.rva-progress-nutrition'), null);
  assert.match(card.querySelector('[role=status]').textContent, /Last 7 days.*Dec 15.*21/);
  assert.deepEqual([...card.querySelectorAll('dt,dd')].map(node => node.textContent),
    ['Bowel movements logged','3','Urinations logged','6']);
  assert.equal(card.querySelector('a').getAttribute('href'), '/member/detox/?date=2026-12-21#frequency');
  assert.equal(card.querySelector('a').textContent, 'View Detox frequency graphs');
  assert.equal(card.querySelector('a:last-child').textContent, 'Bowel movement');
  assert.equal(card.querySelector('a:last-child').getAttribute('href'), '/member/detox/');
  assert.doesNotMatch(card.outerHTML, /private|input|textarea/);
  counts.length = 0;
  find('[role=tab]:first-child').click();
  find('[role=tab]:nth-child(2)').click();
  await settle();
  assert.deepEqual([...find('.rva-progress-detox').querySelectorAll('dd')].map(node => node.textContent), ['0','0']);
});

test('Denied and invalid marker reads leave other Metrics available without displaying misleading zeros', async t => {
  const day = {log_date:'2026-12-21', bowel:1, urine:3};
  const results = [
    {error:{code:'42501'}}, {data:{date:'2026-12-20', counts:[]}},
    ...[[day, day], [{...day, urine:-1}], [{...day, log_date:'2026-12-22'}], [null]]
      .map(counts => ({data:{date:'2026-12-21', counts}})),
  ];
  let response;
  const {find} = await openProgress(t, '', true, name => {
    if (name === 'get_my_detox_markers') return response;
  });
  for (response of results) {
    find('[role=tab]:nth-child(2)').click();
    await settle();
    assert.match(find('.rva-progress-detox').textContent, /unavailable/);
    assert.equal(find('.rva-progress-detox dl'), null);
    assert.ok(find('.rva-progress-metrics'));
    find('[role=tab]:first-child').click();
  }
});

test('Late Detox reads never populate a previous tab or a signed-out workspace', async t => {
  for (const leave of ['tab', 'sign-out']) {
    const late = Promise.withResolvers();
    const {find, signOut} = await openProgress(t, '', true, name => {
      if (name === 'get_my_detox_markers') return late.promise;
    });
    find('[role=tab]:nth-child(2)').click();
    const card = find('.rva-progress-detox');
    if (leave === 'tab') find('[role=tab]:first-child').click();
    else signOut();
    late.resolve({data:{date:'2026-12-21', counts:[{log_date:'2026-12-21', bowel:1, urine:3}]}});
    await settle();
    assert.equal(card.querySelector('dl'), null);
    assert.equal(find('.rva-progress-detox'), null);
  }
});

test('Only Metrics requests optional intake height, once per Progress mount', async t => {
  const {find, calls} = await openProgress(t, '', true, name => {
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
  assert.equal(find('.bio-content'), null);
  assert(!calls.some(([name]) => name === 'get_my_intake_body_measurements'));
  const bio = await openProgress(t, '', true, name => {
    if (name === 'get_my_intake_body_measurements') return {status:404,error:{code:'PGRST202'}};
  });
  bio.find('[role=tab]:nth-child(2)').click();
  await settle();
  assert.ok(bio.find('.bio-content .rva-progress-measurement'));
  assert.match(bio.find('.bio-intake').textContent, /HeightUnavailable/);
});

test('Late intake height cannot populate a previous tab or a signed-out workspace', async t => {
  for (const leave of ['tab', 'sign-out']) {
    let finish;
    const {find, signOut} = await openProgress(t, '', true, name => {
      if (name === 'get_my_intake_body_measurements') return new Promise(resolve => { finish = resolve; });
    });
    find('[role=tab]:nth-child(2)').click();
    await settle();
    const grid = find('.bio-intake');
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
  assert.equal(find('.rva-progress-measurement option[value="bristol_stool_type"]'), null);
  assert.ok(find('.bio-trends option[value="bristol_stool_type"]'));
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
  run('progress/progress');
  for (const [completed, rate] of [[199,99],[200,100],[125,63],[0,0]]) {
    w.RVAClientProgress.render(find('main'), {
      habits:[{date:'2026-12-14', completed, total:200}], nutrition:{completed, planned:200}
    }, {program:true});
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
  run('progress/progress');
  const valid = {date:'2026-12-14',completed:1,total:1};
  for (const habits of [null, [valid, {date:'2026-12-15',completed:null,total:2}],
    [valid,{date:'2026-12-15',completed:1,total:0}]]) {
    w.RVAClientProgress.render(find('main'), {habits}, {program:true});
    assert.match(find('.rva-progress-habits').textContent,/unavailable/);
    assert.equal(find('.rva-progress-habit-bar'), null);
  }
  w.RVAClientProgress.render(find('main'), {habits:[{...valid,total:0,completed:0}]}, {program:true});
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

test('Biometrics keeps a genuine zero, labels the released baseline and never substitutes a weekly rating', async t => {
  const {find, calls} = await openProgress(t,'',true,name=>{
    if (name === 'get_my_client_dashboard') return {data:{health_score:0}};
    if (name === 'member_health_questions') return {error:{code:'PGRST202'}};
    if (name === 'review_member_profile') return {data:{starting_score:72, score_source:'coach'}};
  });
  assert.equal(find('h1').textContent,'Biometrics');
  assert.equal(find('.bio-score-number').textContent,'0 / 100');
  assert.match(find('.bio-baseline').textContent,/Starting score72Coach/);
  assert.equal(find('.bio-link').pathname,'/member/intake/');
  assert.equal(calls.filter(([name])=> name==='review_member_profile').length,1);
  const denied = await openProgress(t,'',true,name=>{
    if (name === 'member_health_questions') return {error:{code:'42501'}};
    if (name === 'get_my_client_dashboard') return {data:{health_score:110}};
    if (name === 'get_my_health_metric_configuration') return {error:{code:'42501'}};
  });
  assert.equal(denied.find('.bio-score-number,.bio-content'),null);
  assert.equal(denied.calls.some(([name])=>name==='review_member_profile'),false);
  assert.match(denied.find('#progress-workspace').textContent,/Measurement settings are unavailable/);
  const locked = await openProgress(t,'',false);
  assert.deepEqual(locked.calls.map(([name])=>name),['member_paid_access_allowed']);
  assert.equal(locked.find('#progress-workspace').hidden, true);
});

test('History excludes mismatched units from the graph and discards late or foreign score rows', async t => {
  const pending = Promise.withResolvers();
  const rows = [160,72,158].map((value_numeric,i)=>({
    recorded_at:'2026-12-1'+(9-i)+'T13:20:00Z', value_numeric, unit:i===1?'kg':'lb',
    metric_key:'weight',contact_id:'member',origin:'manual'
  }));
  const {find, w, signOut} = await openProgress(t,'',true,undefined,{history(request) {
    assert.equal(request.filters.contact_id, 'member');
    if (request.view==='wellness_score_snapshots') {
      assert.equal(request.filters.score_type,'revitalized_health_score');
      return pending.promise;
    }
    assert.deepEqual([...request.filters.metric_key],['weight']);
    return {data:rows};
  }});
  find('[role=tab]:nth-child(2)').click();
  const picker = find('.bio-trends select');
  picker.value = 'weight';
  picker.dispatchEvent(new w.Event('change'));
  await settle();
  assert.equal(find('.bio-trends tbody').rows.length,3);
  assert.equal(w.document.querySelectorAll('.bio-trends .rva-progress-point').length,2);
  assert.match(find('.bio-trends table').textContent,/72 kg/);
  find('[role=tab]:first-child').click();
  await expand(find('.rva-bio-score details'));
  const privateTable = find('.rva-bio-score tbody');
  signOut();
  pending.resolve({data:[{contact_id:'member',score_type:'revitalized_health_score',score:84,calculated_at:rows[0].recorded_at}]});
  await settle();
  assert.equal(privateTable.rows.length,0);
  const foreign = await openProgress(t,'',true,undefined,{history:()=>({data:[
    {contact_id:'elsewhere',score_type:'revitalized_health_score',score:84,calculated_at:rows[0].recorded_at}
  ]})});
  await expand(foreign.find('.rva-bio-score details'));
  assert.equal(foreign.find('.rva-bio-score tbody').rows.length,0);
  assert.match(foreign.find('.rva-bio-score').textContent,/Couldn’t load/);
});

test('Effective visibility, recording permissions and connected sources apply to cards and history', async t => {
  const settings = [
    {metric_key:'energy_level',tracking_mode:'hidden',source_preference:'manual',allow_manual:true},
    {metric_key:'steps',label:'Steps',tracking_mode:'highlighted',source_preference:'connected',allow_manual:false,display_order:0},
    {metric_key:'mood_score',label:'Mood',tracking_mode:'available',source_preference:'manual',allow_manual:true}
  ];
  const measurements = ['manual','wearable'].map((origin,i)=>({
    metric_key:'steps',recorded_at:'2026-12-1'+(9-i)+'T14:00:00Z',unit:'steps',contact_id:'member',value_numeric:i?6012:8000,origin
  }));
  const {find,w}=await openProgress(t,'',true,name=>name==='get_my_health_metric_configuration'?{data:settings}:undefined,{
    metrics:{data:measurements},
    manual:{data:['energy','mood','steps'].map(metric_key=>({metric_key,value_type:'number',unit:'1-10',minimum_value:1,maximum_value:10}))}
  });
  assert.match(find('.rva-progress-metric').textContent,/Steps6,?012 steps/);
  assert.deepEqual([...find('.bio-content select').options].map(o=>o.value),['mood']);
  find('[role=tab]:nth-child(2)').click();
  assert.equal(w.document.querySelector('option[value=energy]'),null);
  assert.ok(find('.bio-trends option[value=steps]'));
  assert.doesNotMatch(find('.bio-content').textContent,/8,?000/);
});

test('Biometrics verifies profile saves and guards blood pressure, duplicate submissions and lost responses', async t=>{
  const write = Promise.withResolvers();
  const {find,calls}=await openProgress(t,'',true,name=>{
    if (name==='get_my_biometrics_vitals') return {data:{systolic:120,diastolic:80,resting_pulse:61}};
    if (name==='save_my_member_intake_vitals') return write.promise;
  });
  find('[role=tab]:nth-child(2)').click();
  await settle();
  const form = find('.bio-intake input[name=systolic]').form;
  form.closest('details').open = true;
  form.elements.systolic.value = '60';
  form.elements.diastolic.value = '80';
  const saves = () => calls.filter(([name])=>name==='save_my_member_intake_vitals');
  form.requestSubmit();
  assert.equal(saves().length,0);
  form.elements.systolic.value = '119';
  form.requestSubmit();
  form.requestSubmit();
  assert.equal(saves().length,1);
  assert.equal(saves()[0][1].p_systolic,119);
  assert.match(saves()[0][1].p_submission_id,/^[0-9a-f-]{36}$/);
  write.resolve({data:true});
  await settle();
  assert.match(form.closest('section').textContent,/Save unconfirmed/);
  assert.equal(form.querySelector('button').disabled,true);
  assert.match(form.closest('section').textContent,/120\/80 mmHg/);
});
