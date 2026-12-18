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
