'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { JSDOM } = require('jsdom');
const { installBetaFixture } = require('./helpers/beta-core-fixture.cjs');

const read = path => readFileSync(path, 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const original = {
  id:'00000000-0000-4000-a000-000000000001', challenge_key:'close-the-loop', title:'Walking goal', description:null,
  status:'published', scope:'both', aggregation:'latest', goal_type:'metric', target_key:'steps',
  starts_on:'2026-12-10', ends_on:'2026-12-20', target_value:5000, unit:'Steps',
  points_available:35, created_by:'staff-a', updated_at:'2026-12-12T06:00:00.123456+00:00',
};

async function portal(t, manage=true) {
  const { window } = new JSDOM(read('portal/index.html'),{ runScripts:'outside-only' });
  t.after(() => window.close());
  const { state } = installBetaFixture(window);
  const doc = window.document;
  if (!manage) state.rights.delete('learning.manage');
  const item = {...original};
  state.tables.wellness_challenges = [item];
  window.eval(read('portal/portal-programs.js'));
  await tick();
  doc.querySelector('[data-program-content="challenges"]').click();
  const edit = doc.querySelector('#program-content-list button.edit');
  const form = doc.getElementById('program-content-form');
  const field = id => doc.getElementById(id);
  const writes = () => state.calls.filter(c => c.table === 'wellness_challenges' && c.op === 'update');
  return { window, item, form, field, edit, writes };
}

test('staff can edit published challenges and preserve their key, scope, points, aggregation, and creator',async t=>{
  const { window,item,form,field,edit,writes } = await portal(t);
  edit.click();
  await tick();
  assert.equal(field('content-points').value,'35');
  assert.equal(field('content-scope').disabled,true);
  field('content-goal-type').value='custom';
  field('content-goal-type').dispatchEvent(new window.Event('change'));
  field('program-content-title-input').value='10k Steps Challenge';
  field('content-starts-on').value='2026-12-14';
  field('content-ends-on').value='2026-12-13';
  field('content-target-value').value='10000';
  form.requestSubmit();
  await tick();
  assert.equal(writes().length,0);
  assert.match(field('program-content-form-status').textContent,/end date/);
  field('content-ends-on').value='2026-12-21';
  form.requestSubmit();
  await tick();
  assert.deepEqual(writes()[0].filters,[['id',original.id],['updated_at',original.updated_at]]);
  assert.notEqual(item.updated_at,original.updated_at);
  assert.deepEqual(item,{...original,updated_at:item.updated_at,title:'10k Steps Challenge',goal_type:'custom',
    target_key:null,target_value:10000,starts_on:'2026-12-14',ends_on:'2026-12-21'});
});

test('no Edit for staff without learning.manage, and stale edits do not overwrite another change',async t=>{
  assert.equal((await portal(t,false)).edit,null);
  const { item,form,field,edit } = await portal(t);
  edit.click();
  await tick();
  item.updated_at='2026-12-13T06:00:00.000Z';
  item.title='Another edit';
  form.requestSubmit();
  await tick();
  assert.equal(item.title,'Another edit');
  assert.match(field('program-content-form-status').textContent,/changed or access/);
});

async function member(t) {
  const { window } = new JSDOM(read('member/challenges/index.html'));
  global.window=window;
  global.document=window.document;
  t.after(() => {window.close();delete global.window;delete global.document;});
  const { renderDetail } = await import('../member/challenges/page.mjs');
  const { state,client } = installBetaFixture(window);
  const body=window.document.querySelector('[data-walk-body]');
  let current=true;
  const row={...original,challenge_id:original.id,name:original.title,actor:'user',enrollment_id:'00000000-0000-4000-a000-000000000002',
    enrollment_status:'active',current_value:0,completion_percent:0,can_record:true,can_edit:false,
    day:'2026-12-14',revision:'rev1',definition:original.updated_at};
  const show = overrides=>renderDetail({client,body,isCurrent:()=>current},{...row,...overrides});
  const close = () => { current=false; body.replaceChildren(); };
  return { row,show,close,state,body,window };
}

test('detail saves a daily entry, corrects it with the next revision, handles stale responses, hides edit from members',async t=>{
  const { row,show,state,body }=await member(t);
  show();
  assert.equal(body.querySelector('summary'),null);
  let count=1;
  state.overrides.member_challenges=args=>({data:[{ ...row,entry:args.p_value,revision:'rev'+(++count),
    current_value:args.p_value,completion_percent:args.p_value/50 }]});
  const value=()=>body.querySelector('#challenge-progress-value');
  const submit=()=>body.querySelector('form').requestSubmit();
  value().value='-1'; submit();
  assert.equal(state.calls.length,0);
  for (const n of [1500,2500]) {
    value().value=String(n);
    submit();submit();
    await tick();
    assert.equal(value().value,String(n));
    assert.equal(body.querySelector('progress').value,n/50);
    assert.match(body.textContent,/Progress saved/);
  }
  assert.equal(state.calls.length,2);
  assert.deepEqual(state.calls[1].args, {p_enrollment:row.enrollment_id,p_day:row.day,p_value:2500,
    p_actor:row.actor,p_definition:row.definition,p_revision:'rev2',p_time_zone:Intl.DateTimeFormat().resolvedOptions().timeZone});
  for (const code of ['40001','PT409']) {
    state.overrides.member_challenges={error:{code}};
    submit();await tick();
    assert.match(body.textContent,/Reload before/);
  }
  assert.equal(body.querySelector('button').disabled,false);
  show({can_record:false,enrollment_status:'paused'});
  assert.equal(body.querySelector('form'),null);
  assert.match(body.textContent,/paused/);
});

test('enrolled staff edit through existing challenge RLS and the original revision, and late results stay cleared',async t=>{
  const { row,show,state,body,window,close }=await member(t);
  state.tables.wellness_challenges=[{...original}];
  state.overrides.member_challenges={data:[{...row,title:'Changed by staff',can_edit:true}]};
  show({can_edit:true});
  const form=body.querySelector('.challenge-editor form');
  form.elements.title.value='Changed by staff';
  form.elements.goal_type.value='custom';
  form.elements.goal_type.dispatchEvent(new window.Event('change',{bubbles:true}));
  form.requestSubmit();await tick();
  assert.deepEqual(state.calls[0].filters,[['id',original.id],['updated_at',original.updated_at]]);
  assert.equal(state.calls[0].payload.target_key,null);
  assert.match(body.textContent,/Changed by staff/);
  assert.match(body.textContent,/Challenge saved/);
  body.querySelector('#challenge-progress-value').value='750';
  body.querySelector('#challenge-progress-form').requestSubmit();
  close();await tick();
  assert.equal(body.childElementCount,0);
});

test('contact publish keeps the submitted form across the write and clears on staff reset',async t=>{
  const { window } = new JSDOM(read('portal/index.html'),{ runScripts:'outside-only' });
  t.after(()=>window.close());
  const { state }=installBetaFixture(window);
  const doc=window.document;
  state.tables.progress_metric_catalog=[{metric_key:'steps',label:'Steps',active:true}];
  window.eval(read('portal/portal-challenges.js'));
  doc.dispatchEvent(new window.CustomEvent('ra:contact-opened',{detail:{contactId:'contact-a',contact:{id:'contact-a'}}}));
  await tick();
  doc.getElementById('client-manage-challenges').click();
  doc.getElementById('challenge-key').value='steps';
  doc.getElementById('challenge-title-input').value='Walk this week';
  doc.getElementById('challenge-target').value='10000';
  doc.getElementById('challenge-create-form').requestSubmit();
  await tick();
  assert.equal(doc.getElementById('challenge-title-input').value,'');
  assert.match(doc.getElementById('challenge-create-status').textContent,/published/);
  assert.match(doc.getElementById('challenges-available-list').textContent,/Walk this week/);
  doc.dispatchEvent(new window.CustomEvent('ra:staff-access-reset'));
  assert.equal(doc.getElementById('challenges-available-list').textContent,'');
});

test('challenge creator can edit from the contact drawer or log private progress without selecting a client',async t=>{
  const { window } = new JSDOM(read('portal/index.html'),{runScripts:'outside-only'});
  t.after(()=>window.close());
  const {state} = installBetaFixture(window);
  const d = window.document;
  window.HTMLDialogElement.prototype.showModal = function(){this.open=true;};
  window.HTMLDialogElement.prototype.close = function(){this.open=false;};
  state.tables.wellness_challenges = [{...original}, {...original,id:'peer',created_by:'staff-b',title:'Peer challenge'}];
  state.tables.challenge_enrollments = [{id:'enrolled',challenge_id:original.id,contact_id:'contact-a',status:'active'}];
  for (const file of ['portal-challenges.js','portal-programs.js']) window.eval(read('portal/'+file));
  d.dispatchEvent(new window.CustomEvent('ra:contact-opened',{detail:{contactId:'contact-a',contact:{id:'contact-a'}}}));
  await tick();
  d.getElementById('client-manage-challenges').click();
  const available = d.getElementById('challenges-available-list');
  const mine = () => [...available.querySelectorAll('button')].filter(b=>b.textContent==='My progress');
  assert.equal(mine().length,1);
  const edit = [...available.querySelectorAll('button')].find(b=>b.textContent==='Edit challenge');
  edit.click();
  await tick();
  const title = d.getElementById('program-content-title-input');
  assert.equal(title.value,original.title);
  title.value = 'Walk with us';
  d.getElementById('program-content-form').requestSubmit();
  await tick();
  assert.match(available.textContent,/Walk with us/);
  const status = () => d.querySelector('.challenge-owner [role=status]');
  const data = {title:'Walk with us',entry:null,day:'2026-12-15',definition:'rev1',revision:null,
    target:5000,total:0,can_record:true,aggregation:'sum',unit:'steps'};
  const calls = [];
  state.overrides.challenge_owner_progress = args=>{
    calls.push({...args});
    return args.p_value == null ? {data} : {error:{code:'PT409'}};
  };
  mine()[0].click();
  await tick();
  const form = d.querySelector('.challenge-owner form');
  form.elements.amount.value='1250';
  form.requestSubmit();
  form.requestSubmit();
  await tick();
  const p_time_zone = window.Intl.DateTimeFormat().resolvedOptions().timeZone;
  assert.deepEqual(calls,[{p_challenge:original.id,p_time_zone},
    {p_challenge:original.id,p_value:1250,p_day:data.day,p_definition:'rev1',p_revision:null,p_time_zone}]);
  assert.match(status().textContent,/Reopen My progress/);
  assert.equal(form.querySelector('button').disabled,true);
  Object.assign(data,{day:'2026-12-16',entry:null});
  window.dispatchEvent(new window.CustomEvent('rva:local-day'));
  await tick();
  assert.equal(form.elements.amount.value,'');
  assert.match(form.textContent,/2026-12-16 \(local time\)/);
  assert.equal(form.querySelector('button').disabled,false);
  assert.equal(state.calls.filter(c=>c.table==='challenge_enrollments' && c.op!=='select').length,0);
  d.querySelector('.challenge-owner .program-content-close').click();
  let finish;
  state.overrides.challenge_owner_progress = () => new Promise(resolve=>{finish=resolve;});
  mine()[0].click();
  d.dispatchEvent(new window.CustomEvent('ra:staff-access-reset'));
  finish({data});
  await tick();
  assert.equal(d.querySelector('.challenge-owner'),null);
  state.rights.delete('learning.manage');
  assert.equal(window.RA_CHALLENGES.progressButton(original),null);
});
