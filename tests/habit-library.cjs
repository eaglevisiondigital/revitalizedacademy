'use strict';
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {test} = require('node:test');
const {JSDOM} = require('jsdom');
const {installBetaFixture} = require('./helpers/beta-core-fixture.cjs');

const source = file => readFileSync(resolve(__dirname, '..', file), 'utf8');
const settle = () => new Promise(done => setImmediate(done));
function page(t, route) {
  const dom = new JSDOM(source(route + '/index.html'), {
    url:'https://example.invalid/' + route + '/', runScripts:'outside-only'
  });
  t.after(() => dom.window.close());
  const w = dom.window;
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.HTMLDialogElement.prototype.close = function () { this.open = false; };
  return {w, d:w.document, el:id => w.document.getElementById(id)};
}

test('creating a standard alone assigns nothing, then exact rosters and defaults follow the selected scope', async t => {
  const {w, d, el} = page(t, 'portal');
  const clientA = {contact_id:'a', member_name:'Member A', program_code:'p', program_name:'Program',
    plan_code:'monthly', plan_name:'Monthly', phase_id:'f', phase_name:'Phase'};
  const clientB = {...clientA, contact_id:'b', member_name:'Member B', phase_id:null};
  const legacy = {contact_id:'c', member_name:'Member C', program_code:'legacy', program_name:'Legacy'};
  const library = [];
  const calls = [];
  const db = {
    from(table) {
      const query = {
        order:() => query, select:() => query, eq:() => query,
        insert(payload) {
          assert.equal(table, 'standard_habits');
          library.push({id:'standard', ...payload});
          return query;
        },
        then(ok, fail) {
          return Promise.resolve({data:table === 'standard_habits' ? [...library] : []}).then(ok, fail);
        }
      };
      return query;
    },
    async rpc(name,args) {
      if (name === 'habit_assignment_targets') return {data:[clientA, {...clientA,phase_id:'other'}, clientB, legacy]};
      if (name === 'habit_plan_matrix') return {data:[
        {scope:'plan',code:'monthly',name:'Monthly',habit_ids:[]},
        {scope:'program',code:'p',name:'Program',habit_ids:[]},
        {scope:'program',code:'legacy',name:'Legacy',habit_ids:[]}
      ]};
      assert.equal(name, 'assign_habit_templates');
      calls.push(args);
      return {data:args.p_expected.length};
    }
  };
  w.RA_PORTAL = {
    authClient:db, currentUserId:() => 'staff', hasPermission:() => true, titleCase:value=>value,
    currentStaffRole:() => 'owner', captureStaffSession:() => 'staff', isStaffSessionCurrent:() => true,
    showStatus:(node,message) => { node.textContent=message; }
  };
  w.eval(source('portal/portal-programs.js'));
  await settle();
  d.querySelector('[data-program-content="habits"]').click();
  assert.match(el('program-content-list').textContent,/No standard habits/);
  el('program-content-new').click();
  el('program-content-title-input').value = 'Synthetic habit';
  el('content-habit-frequency').value = 'weekly';
  el('content-habit-target').value = '2';
  el('content-habit-unit').value = 'times';
  el('content-habit-instructions').value = '<b>Fixture</b>';
  el('program-content-form').requestSubmit();
  await settle();
  assert.equal(library.length,1);
  assert.equal(calls.length,0);
  assert.equal(library[0].target_per_period,2);
  assert.equal(library[0].instructions,'<b>Fixture</b>');
  assert.equal(library[0].created_by,'staff');
  assert.equal(el('program-content-list').querySelector('b'),null);
  el('program-content-list').querySelector('button').click();
  await settle();
  for (const [scope,target,ids] of [['member','a',['a']],['program','p',['a','b']],['phase','f',['a']],['plan','monthly',['a','b']]]) {
    el('habit-assign-scope').value = scope;
    el('habit-assign-scope').dispatchEvent(new w.Event('change'));
    assert.equal(el('habit-assign-submit').disabled,true);
    el('habit-assign-target').value = target;
    el('habit-assign-target').dispatchEvent(new w.Event('change'));
    el('habit-assign-submit').click();
    el('habit-assign-submit').click();
    await settle();
    assert.deepEqual(JSON.parse(JSON.stringify(calls.at(-1))),{
      p_template_ids:['standard'],p_scope:scope,p_target:target,p_expected:ids,
      p_defaults:scope === 'plan' || scope === 'program'
    });
  }
  assert.equal(calls.length,4);
  assert.equal(el('habit-assign-target').querySelector('option[value="program:p"]'),null);
  el('habit-assign-target').value='program:legacy';
  el('habit-assign-target').dispatchEvent(new w.Event('change'));
  assert.match(el('habit-assign-target').selectedOptions[0].textContent,/Legacy · whole program/);
  assert.equal(el('habit-assign-roster').textContent,'Member C');
  el('habit-assign-submit').click();
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(calls.at(-1))), {
    p_template_ids:['standard'],p_scope:'program',p_target:'legacy',p_expected:['c'],p_defaults:true
  });
  d.dispatchEvent(new w.Event('ra:staff-access-reset'));
  assert.equal(el('habit-assign').open,false);
  assert.equal(el('habit-assign-roster').textContent,'');
});

async function habitLibrary(t, role = 'owner') {
  const {w,d,el} = page(t,'portal');
  const {state} = installBetaFixture(w);
  for (const key of ['coaching.manage','coaching.view','crm.view']) state.rights.add(key);
  state.tables.standard_habits = ['Water','Walk','Sleep','Stretch'].map(title => ({title,id:title.toLowerCase()}));
  state.overrides.habit_assignment_targets = {data:[]};
  state.overrides.habit_plan_matrix = {data:[{scope:'plan',code:'m',name:'Monthly',habit_ids:['water']}]};
  let session = {};
  w.RA_PORTAL.captureStaffSession = () => session;
  w.RA_PORTAL.isStaffSessionCurrent = token => token && token === session;
  w.RA_PORTAL.currentStaffRole = () => role;
  w.eval(source('portal/portal-programs.js'));
  await settle();
  d.querySelector('[data-program-content="habits"]').click();
  return {
    w,d,el,state,
    calls:name => state.calls.filter(call => call.name === name).map(call => call.args),
    select(id,value) { el(id).value = value; el(id).dispatchEvent(new w.Event('change')); },
    signOut() { session = null; d.dispatchEvent(new w.Event('ra:staff-access-reset')); }
  };
}

test('multi-select works before the first enrollment and recovers from a denied or stale save', async t => {
  const {d,el,state,calls,select} = await habitLibrary(t);
  state.overrides.assign_habit_templates = {error:{message:'Roster changed'}};
  d.querySelectorAll('.habit-select').forEach(box => box.click());
  el('habit-select-assign').click();
  await settle();
  select('habit-assign-scope','plan');
  select('habit-assign-target','m');
  assert.match(el('habit-assign-roster').textContent,/No current members/);
  assert.match(el('habit-assign-effect').textContent,/future members/);
  el('habit-assign-submit').click();
  el('habit-assign-submit').click();
  await settle();
  assert.deepEqual(calls('assign_habit_templates'),[{
    p_template_ids:['water','walk','sleep','stretch'],p_scope:'plan',p_target:'m',p_expected:[],p_defaults:true
  }]);
  assert.match(el('habit-assign-status').textContent,/Roster changed/);
  assert.equal(el('habit-assign-submit').disabled,false);
  assert.equal(d.querySelectorAll('.habit-select:checked').length,4);
  state.overrides.assign_habit_templates = {data:0};
  el('habit-assign-submit').click();
  await settle();
  assert.match(el('habit-assign-status').textContent,/Defaults saved/);
  assert.equal(d.querySelectorAll('.habit-select:checked').length,0);
});

test('a scoped admin can assign to the reviewed roster once and cannot create empty plans or set defaults', async t => {
  const {d,el,state,calls,select} = await habitLibrary(t,'admin');
  state.overrides.habit_plan_matrix = {data:[]};
  state.overrides.habit_assignment_targets = {data:[{contact_id:'a',member_name:'A',plan_code:'m',plan_name:'Monthly'}]};
  state.overrides.assign_habit_templates = {data:1};
  el('habit-matrix-open').click();
  await settle();
  assert.equal(el('habit-matrix-grid').hidden,true);
  el('habit-matrix-close').click();
  d.querySelector('.habit-select').click();
  el('habit-select-assign').click();
  await settle();
  select('habit-assign-scope','plan');
  select('habit-assign-target','m');
  assert.match(el('habit-assign-effect').textContent,/One-time/);
  el('habit-assign-submit').click();
  await settle();
  assert.deepEqual(calls('assign_habit_templates'),[{
    p_template_ids:['water'],p_scope:'plan',p_target:'m',p_expected:['a'],p_defaults:false
  }]);
});

test('the matrix and assignment review include every page of habits and recipients', async t => {
  const {w,d,el,state,calls,select} = await habitLibrary(t);
  const client = w.RA_PORTAL.authClient;
  const from = client.from;
  const rpc = client.rpc;
  function pageOf(rows, options) {
    assert.equal(options.count,'exact');
    let start = 0;
    return {
      order() { return this; },
      range(offset,last) { assert.equal(last,rows.length-1); start=offset; return this; },
      then(done) { done({count:rows.length, data:rows.slice(start,start+1)}); }
    };
  }
  client.from = table => table === 'standard_habits'
    ? {select:(_,options) => pageOf(state.tables.standard_habits,options)} : from(table);
  client.rpc = (name,args,options) => name === 'habit_assignment_targets'
    ? pageOf(['a','b','c'].map(contact_id => ({contact_id,member_name:contact_id,plan_code:'m'})),options)
    : rpc(name,args);
  state.overrides.assign_habit_templates = {data:4};
  el('habit-matrix-open').click();
  await settle();
  assert.equal(d.querySelectorAll('#habit-matrix-grid input').length,4);
  el('habit-matrix-close').click();
  d.querySelector('.habit-choice button').click();
  await settle();
  select('habit-assign-scope','plan');
  select('habit-assign-target','m');
  assert.equal(el('habit-assign-roster').textContent,'a, b, c');
  el('habit-assign-submit').click();
  await settle();
  assert.deepEqual(calls('assign_habit_templates')[0].p_expected,['a','b','c']);
  assert.match(el('habit-assign-status').textContent,/4 assignments added/);
});

test('matrix protects pending edits and the previous set, including removal and manual resync', async t => {
  const {w,d,el,state,calls} = await habitLibrary(t);
  state.overrides.save_habit_plan = {error:{message:'Plan changed. Reopen the matrix.'}};
  el('habit-matrix-open').click();
  await settle();
  const water = d.querySelector('[data-habit="water"]');
  const walk = d.querySelector('[data-habit="walk"]');
  const save = d.querySelector('.habit-sync');
  assert.equal(water.checked,true);
  assert.equal(walk.checked,false);
  water.click();
  walk.click();
  w.confirm = () => false;
  el('habit-matrix-close').click();
  assert.equal(el('habit-matrix').open,true);
  save.click();
  save.click();
  await settle();
  assert.match(el('habit-matrix-status').textContent,/Plan changed/);
  assert.equal(walk.checked,true);
  assert.equal(water.checked,false);
  const expected = {p_scope:'plan',p_target:'m',p_expected:['water'],p_habit_ids:['walk']};
  assert.deepEqual(calls('save_habit_plan'),[expected]);
  state.overrides.save_habit_plan = {data:1};
  save.click();
  await settle();
  assert.equal(save.textContent,'Sync members');
  save.click();
  await settle();
  assert.deepEqual(calls('save_habit_plan'),[expected,expected,{...expected,p_expected:['walk']}]);
});

test('revocation clears selections and a delayed matrix response cannot repopulate a signed-out page', async t => {
  const {w,d,el,state,signOut} = await habitLibrary(t);
  let finish;
  state.overrides.habit_plan_matrix = () => new Promise(done => {finish=done;});
  d.querySelector('.habit-select').click();
  el('habit-matrix-open').click();
  state.rights.delete('coaching.manage');
  d.dispatchEvent(new w.Event('ra:permissions-loaded'));
  assert.equal(el('habit-tools').hidden,true);
  assert.equal(el('habit-matrix').open,false);
  assert.equal(d.querySelectorAll('.habit-select:checked').length,0);
  signOut();
  finish({data:[{scope:'plan',code:'secret',name:'Secret',habit_ids:[]}]});
  await settle();
  assert.equal(el('habit-matrix-grid').textContent,'');
  assert.equal(el('program-content-list').textContent,'');
});

test('Home reads completion progress independently, refreshes after mission writes, and ignores delayed sign-out replies', async t => {
  const {w, el} = page(t,'member/app');
  let onSaved, authEvent, level=0, finish;
  w.RVA_ENV = {};
  w.RVAHealthMission = {connect(client, options) { onSaved=options.onSaved; return {reset(){},load(){}}; }};
  w.supabase = {createClient:() => ({
    auth:{getUser:async()=>({data:{user:{id:'actor'}}}),onAuthStateChange(fn){ authEvent=fn; }},
    async rpc(name,args) {
      if(name==='member_paid_access_allowed') return {data:true};
      if(name==='get_my_client_dashboard') return {data:{first_name:'Member',streak:9}};
      if(name==='get_my_habit_progress') {
        if (level===2) await new Promise(resolve => { finish = resolve; });
        return {data:{streak:level,dashboard_level:String(level),date:args.p_date,habits:[]}};
      }
      return {data:null};
    }
  })};
  w.eval(source('member/app/dashboard-view.js'));
  w.eval(source('member/app/client-shell.js'));
  await settle();
  assert.equal(el('streak-value').textContent,'0');
  assert.equal(el('level-value').textContent,'0');
  level=1;
  onSaved();
  await settle();
  assert.equal(el('streak-value').textContent,'1');
  assert.equal(el('level-value').textContent,'1');
  level=2;
  onSaved();
  authEvent('SIGNED_OUT',null);
  finish();
  await settle();
  assert.equal(el('client-workspace').hidden,true);
  assert.equal(el('level-value').textContent,'');
});
