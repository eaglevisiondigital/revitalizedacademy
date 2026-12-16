'use strict';
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {test} = require('node:test');
const {JSDOM} = require('jsdom');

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

test('new standard is reusable across assignment scopes, with an exact roster and no auto-assignment', async t => {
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
      assert.equal(name, 'assign_habit_template');
      calls.push(args);
      return {data:args.p_expected.length};
    }
  };
  w.RA_PORTAL = {
    authClient:db, currentUserId:() => 'staff', hasPermission:() => true, titleCase:value=>value,
    captureStaffSession:() => 'staff', isStaffSessionCurrent:() => true,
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
      p_template_id:'standard',p_scope:scope,p_target:target,p_expected:ids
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
    p_template_id:'standard',p_scope:'program',p_target:'legacy',p_expected:['c']
  });
  d.dispatchEvent(new w.Event('ra:staff-access-reset'));
  assert.equal(el('habit-assign').open,false);
  assert.equal(el('habit-assign-roster').textContent,'');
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

test('Home More keeps personal Coaching and checks the signed-in coach before showing the staff link', async t => {
  const {w,d,el}=page(t,'member/app');
  let staff, authEvent, allow=true, hold, finish;
  w.RVA_ENV={};
  w.supabase={createClient:()=>({
    auth:{getUser:async()=>({data:{user:{id:'actor'}}}),onAuthStateChange(fn){authEvent=fn;}},
    async rpc(name){
      if(name==='member_paid_access_allowed')return {data:true};
      if(name==='get_my_staff_access')return {data:staff?[staff]:[]};
      return {data:null};
    },
    from(table){
      assert.equal(table,'my_staff_permissions_view');
      return {select(){return this;},async in(){
        if(hold)await new Promise(resolve=>{finish=resolve;});
        return {data:[{permission_key:'crm.view',allowed:true},{permission_key:'coaching.view',allowed:allow}]};
      }};
    }
  })};
  w.eval(source('member/navigation/member-dock.js'));
  w.eval(source('member/app/dashboard-view.js'));
  w.eval(source('member/app/client-shell.js'));
  await settle();
  const shortcut=el('my-coaching-clients');
  const open=async()=>{
    el('home-panel').close();
    d.querySelector('[data-panel="more"]').click();
    await settle();
  };
  await open();
  assert.equal(shortcut.hidden,true);
  assert.ok(d.querySelector('#more-links a[href="/member/coaching/"]'));
  staff={role:'coach',status:'active',onboarding_status:'pending'};
  await open();
  assert.equal(shortcut.hidden,true);
  staff.onboarding_status='complete';
  await open();
  assert.equal(shortcut.hidden,false);
  assert.equal(shortcut.getAttribute('href'),'/portal/?view=my-coaching-clients#people');
  allow=false;
  await open();
  assert.equal(shortcut.hidden,true);
  allow=true;
  hold=true;
  await open();
  authEvent('SIGNED_OUT',null);
  finish();
  await settle();
  assert.equal(shortcut.hidden,true);
  assert.equal(el('client-workspace').hidden,true);
});
