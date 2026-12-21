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

async function openProgress(t, query, paid = true) {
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
    from: () => ({
      select() { return this; }, eq() { return this; }, in() { return this; },
      not() { return this; }, order() { return this; }, limit: () => ({data:[]}),
      maybeSingle: () => ({data:{contact_id:'member'}}),
    }),
    async rpc(name, args) {
      calls.push([name, args]);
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
  run('progress/progress');
  run('progress/page');
  await settle();
  return {w, find, calls, signOut: () => authChange('SIGNED_OUT', null)};
}

test('My Program opens four tracking tools and summarizes seven days without changing Dashboard Progress', async t => {
  const {find, calls, signOut} = await openProgress(t, '?section=program');
  assert.equal(calls.find(([name]) => name === 'get_my_client_progress')[1].p_days, 7);
  assert.deepEqual([...find('.rva-quick-track').querySelectorAll('a')].map(a => [a.textContent, a.pathname + a.search]), [
    ['Water', '/member/nutrition/?action=water'], ['Meal', '/member/nutrition/?action=meal'],
    ['Workout', '/member/workouts/?action=start'], ['Bowel movement', '/member/progress/?section=program&action=daily'],
  ]);
  assert.equal(find('.rva-program-week .rva-progress-habits strong').textContent, '75%');
  assert.match(find('.rva-program-week .rva-progress-habits').textContent, /1 of 2 scheduled days/);
  assert.equal(find('.rva-program-week .rva-progress-nutrition strong').textContent, '40%');
  assert.equal(find('.rva-progress-measurement details').open, false);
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

test('The daily shortcut respects member access and opens a blank Bristol choice without saving', async t => {
  const query = '?section=program&action=daily';
  const denied = await openProgress(t, query, false);
  assert.deepEqual(denied.calls.map(([name]) => name), ['member_paid_access_allowed']);
  assert.equal(denied.find('.rva-quick-track, .rva-progress-measurement'), null);
  const {find, calls, w} = await openProgress(t, query);
  assert.equal(find('.rva-progress-measurement details').open, true);
  assert.equal(find('.rva-progress-measurement select').value, 'bristol_stool_type');
  assert.equal(w.document.activeElement, find('.rva-progress-measurement select:required'));
  assert.equal(w.document.activeElement.value, '');
  assert(!calls.some(([name]) => name === 'record_my_progress'));
  find('[role=tab]:nth-child(2)').click();
  find('[role=tab]:first-child').click();
  assert.equal(find('.rva-progress-measurement details').open, false);
});

test('Progress reserves 100% for all scheduled check-ins and meals, including graph and labels', t => {
  const {w, find, run} = page(t);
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
