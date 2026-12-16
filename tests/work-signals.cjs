'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const root=process.env.RVA_REVIEW_ASSET_ROOT||path.join(__dirname,'..');
const script=readFileSync(path.join(root,'portal/portal-coach-meals.js'),'utf8');
const turn=()=>new Promise(resolve=>setImmediate(resolve));

function fixture(t){
  const w=new JSDOM(`
    <button id="work-tab-team"></button><button id="work-tab-history"></button>
    <button id="work-refresh"></button><div id="work-desk-list">Existing work</div>
  `,{runScripts:'outside-only'}).window;
  t.after(()=>w.close());
  const d=w.document;
  const history=d.getElementById('work-tab-history');
  history.addEventListener('click',()=>history.setAttribute('aria-selected','true'));
  d.getElementById('work-tab-team').addEventListener('click',()=>history.setAttribute('aria-selected','false'));
  const roles=new Set(['crm.view','coaching.view','health.private.view']);
  const requests=[],contacts=[];
  let run=0;
  const emit=name=>d.dispatchEvent(new w.Event('ra:'+name));
  w.RA_PORTAL={
    hasPermission:key=>roles.has(key),
    createAuthenticatedTaskGuard:()=>({begin:()=>++run,current:id=>id===run,cancel:()=>++run}),
    authClient:{rpc:name=>new Promise(resolve=>requests.push({name,resolve}))},
    openContact:id=>contacts.push(id)
  };
  w.eval(script);
  const panel=d.getElementById('work-nutrition-signals');
  async function open(){
    const toggled=new Promise(resolve=>panel.addEventListener('toggle',resolve,{once:true}));
    panel.open=true;
    await toggled;
  }
  return {w,d,roles,panel,emit,open,requests,contacts};
}

function response(name='Synthetic client'){
  const nutrient={nutrient_key:'protein_g',goal_type:'minimum',source:'coach',goal:60,
    measured_days:1,below_days:1,days:[{date:'2035-03-01',amount:0}]};
  return {data:[{contact_id:'fixture',first_name:name,signals:{
    start_date:'2035-03-01',end_date:'2035-03-07',logged_days:2,
    nutrients:[nutrient,{...nutrient,source:'program_reference'},{...nutrient,below_days:0}]
  }}]};
}

test('Work Desk never fetches signals until requested and only with all three permissions',async t=>{
  const h=fixture(t);
  for(const permission of [...h.roles]){
    h.roles.delete(permission);
    h.emit('permissions-loaded');
    assert.equal(h.panel.hidden,true);
    await h.open();
    assert.equal(h.requests.length,0);
    h.roles.add(permission);
    h.emit('permissions-loaded');
    assert.equal(h.panel.hidden,false);
  }
  h.d.getElementById('work-tab-history').click();
  assert.equal(h.panel.hidden,true);
  h.d.getElementById('work-tab-team').click();
  assert.equal(h.requests.length,0);
});

test('Only actual goals appear, zero stays measured and client content is text only',async t=>{
  const h=fixture(t);
  await h.open();
  assert.equal(h.requests[0].name,'coach_work_nutrition_signals');
  h.requests[0].resolve(response('<img src=x>'));
  await turn();
  assert.equal(h.panel.querySelectorAll('article').length,1);
  assert.equal(h.panel.querySelector('img'),null);
  assert.match(h.panel.textContent,/1 of 1 measured day\./);
  assert.match(h.panel.textContent,/2035-03-01 · 0 g/);
  assert.match(h.panel.textContent,/Incomplete logs/);
  assert.equal(h.d.getElementById('work-desk-list').textContent,'Existing work');
  const old=h.panel.querySelector('button');
  h.emit('staff-access-reset');
  old.click();
  assert.deepEqual(h.contacts,[]);
  assert.doesNotMatch(h.panel.textContent,/2035|<img/);
});

for(const event of ['staff-access-reset','staff-access-refreshing','staff-access-unavailable',
  'permissions-refresh','workspace-changed','contact-opened']){
  test('Late signal results are discarded after '+event,async t=>{
    const h=fixture(t);
    await h.open();
    h.emit(event);
    h.requests[0].resolve(response());
    await turn();
    assert.equal(h.panel.open,false);
    assert.doesNotMatch(h.panel.textContent,/Synthetic|2035|Loading/);
  });
}

test('Refresh supersedes stale reads and an access denial never masquerades as an empty result',async t=>{
  const h=fixture(t);
  await h.open();
  h.d.getElementById('work-refresh').click();
  h.requests[1].resolve({error:{message:'PRIVATE raw error'}});
  h.requests[0].resolve(response());
  await turn();
  assert.match(h.panel.textContent,/could not be loaded/);
  assert.doesNotMatch(h.panel.textContent,/Synthetic|PRIVATE|No below-goal/);
  h.d.getElementById('work-refresh').click();
  h.requests[2].resolve({data:[]});
  await turn();
  assert.match(h.panel.textContent,/No below-goal readings/);
});

test('Malformed amounts cannot be shown as zero or included in a comparison',async t=>{
  const h=fixture(t);
  await h.open();
  const invalid=response();
  invalid.data[0].signals.nutrients[0].days[0].amount=null;
  h.requests[0].resolve(invalid);
  await turn();
  assert.match(h.panel.textContent,/could not be loaded/);
  assert.equal(h.panel.querySelector('article'),null);
});
