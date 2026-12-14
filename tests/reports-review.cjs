'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const read=file=>fs.readFileSync(path.join(__dirname,'..','portal',file),'utf8');
const tick=()=>new Promise(done=>setImmediate(done));

function samplePortal(){
  const data={
    admin_platform_health_metrics:[{active_memberships:44,stalled_journeys:77}],
    admin_program_performance:[{program_code:'foundations',program_name:'Foundations',active_members:99}],
    admin_conversion_funnel:[{stage_name:'Active Members',stage_count:44}],
    admin_journey_pipeline:[
      {journey_id:'J1',contact_id:'r',stalled:true,journey_status:'active',journey_name:'Onboarding',current_step_name:'Check details',current_step_due_at:'2026-10-10'},
      {journey_id:'J2',contact_id:'m',stalled:true,journey_status:'closed',journey_name:'Inactive'},
    ],
    admin_people_directory:[
      {id:'r',first_name:'Rowan',last_name:'Testgarden'},
      {id:'m',first_name:'Morgan',last_name:'Testgarden'},
      {id:'d',first_name:'Dummy',last_name:'Tester'}
    ],
    program_catalog:[
      {program_code:'foundations',name:'Foundations',active:true},
      {program_code:'trial-test',name:'Test course',active:false}
    ],
    client_memberships:[
      {id:'1',primary_contact_id:'r',status:'active',program_code:'foundations'},
      {id:'2',primary_contact_id:'m',status:'active',program_code:'foundations'},
      {id:'3',primary_contact_id:'d',status:'active',program_code:'trial-test'},
      {id:'4',primary_contact_id:'m',status:'completed',program_code:'trial-test'}
    ],
    client_checkins:[
      {id:'C1',contact_id:'r',status:'submitted',submitted_at:new Date().toISOString()},
      {id:'C2',contact_id:'r',status:'reviewed',submitted_at:new Date().toISOString(),reviewed_at:new Date().toISOString()},
      {id:'C3',contact_id:'m',status:'submitted',submitted_at:'2019-01-01'},
      {id:'C4',contact_id:'m',status:'draft',submitted_at:new Date().toISOString()}
    ],
    learning_courses:[{id:'course',title:'Demo lessons'}],
    client_course_enrollments:[{id:'E1',course_id:'course',contact_id:'d',status:'active'},{id:'E2',course_id:'course',contact_id:'r',status:'cancelled'}]
  };
  const denied=new Set();
  const opened=[];
  const client={from(table){
    let rows=data[table]||[],start=0,end=Infinity,single=false;
    return {
      select(){return this;},limit(){return this;},not(){return this;},order(){return this;},
      eq(key,value){rows=rows.filter(row=>row[key]===value);return this;},
      in(key,values){rows=rows.filter(row=>values.includes(row[key]));return this;},
      or(value){if(table==='admin_people_directory'&&value.includes('Rowan'))rows=rows.filter(r=>r.first_name==='Rowan');return this;},
      maybeSingle(){single=true;return this;},
      range(a,b){start=a;end=b;return this;},
      then(resolve){return resolve({data:single?rows[0]:rows.slice(start,end+1).map(r=>({...r})),count:rows.length,error:null});}
    };
  }};
  return {data,opened,denied,authClient:client,hasPermission:p=>!denied.has(p),
    personName:person=>[person.first_name,person.last_name].join(' '),formatDate:value=>value?.slice(0,10),
    showStatus:()=>{},staffDirectory:()=>[],titleCase:value=>value,openContact:id=>opened.push(id),
    captureStaffSession:()=>({userId:'owner'}),createAuthenticatedTaskGuard:()=>{
      let generation=0;
      return {begin:()=>++generation,current:t=>t===generation,cancel:()=>generation++};
    }};
}

async function fixture(t,setup){
  const dom=new JSDOM(read('index.html'),{runScripts:'outside-only',url:'https://example.invalid/portal/#reports'});
  const w=dom.window;
  const d=w.document;
  t.after(()=>w.close());
  const portal=w.RA_PORTAL=samplePortal();
  setup?.(portal);
  w.eval(read('portal-executive.js'));
  w.eval(read('portal-people-directory.js'));
  const send=name=>d.dispatchEvent(new w.Event(name));
  send('ra:dashboard-loaded');
  await tick();
  const el=id=>d.getElementById(id);
  const change=async value=>{
    el('people-program-filter').value=value;
    el('people-program-filter').dispatchEvent(new w.Event('change'));
    await tick();
  };
  return {w,d,el,change,portal,send};
}

test('One active membership set drives the header, enabled and disabled plans and the named discrepancy list',async t=>{
  const {d,el,portal}=await fixture(t);
  assert.equal(d.querySelector('#executive-pulse-metrics strong').textContent,'3');
  assert.deepEqual([...d.querySelectorAll('#executive-reconciliation button[data-count]')].map(b=>b.dataset.count),['2','1']);
  assert.match(el('executive-reconciliation').textContent,/2 on enabled plans \+ 1 on disabled/);
  assert.match(el('executive-reconciliation').textContent,/Dummy TesterTest course · Disabled plan · Possible test/);
  assert.doesNotMatch(el('executive-programs').textContent,/99 active/);
  d.querySelector('#executive-pulse-metrics button').click();
  assert.equal(el('executive-detail').querySelectorAll('li').length,3);
  el('executive-detail').querySelector('.report-name').click();
  assert.deepEqual(portal.opened,['r']);
  d.querySelector('#executive-reconciliation button[data-program="trial-test"]').click();
  el('executive-detail').querySelector('.report-heading button:last-child').click();
  await tick();
  assert.equal(el('people-program-filter').value,'plan:trial-test');
  assert.equal(el('contacts-body').querySelectorAll('.people-directory-name').length,1);
  assert.match(el('contacts-body').textContent,/Dummy Tester/);
});

test('Directory supports active plans, courses, clear and intersections above the per-request ID cap',async t=>{
  const {el,change,portal,d}=await fixture(t);
  await change('course:course');
  assert.match(el('contacts-body').textContent,/Dummy Tester/);
  assert.doesNotMatch(el('contacts-body').textContent,/Rowan/);
  await change('plan:foundations');
  assert.match(el('people-result-count').textContent,/2 total/);
  await change('members');
  assert.match(el('people-result-count').textContent,/3 total/);
  el('people-clear-filters').click();
  assert.equal(el('people-program-filter').value,'');
  for(let i=0;i<300;i++){
    portal.data.client_memberships.push({id:'bulk-'+i,primary_contact_id:'bulk-'+i,status:'active',program_code:'foundations'});
    portal.data.admin_people_directory.push({id:'bulk-'+i,first_name:'Test',last_name:String(i)});
  }
  await change('plan:foundations');
  assert.match(el('people-result-count').textContent,/302 total/);
  assert.equal(d.querySelectorAll('.people-directory-name').length,100);
  el('people-next').click();
  await tick();
  assert.equal(d.querySelectorAll('.people-directory-name').length,100);
  assert.equal(el('people-page-label').textContent,'Page 2');
});

test('Stalled journeys, distinct members and unreviewed submissions use separate visible lists',async t=>{
  const {el,d,send,portal}=await fixture(t);
  const cards=d.querySelectorAll('#executive-pulse-metrics button');
  assert.equal(cards[1].querySelector('strong').textContent,'1');
  cards[1].click();
  assert.match(el('executive-detail').textContent,/Check details/);
  assert.doesNotMatch(el('executive-detail').textContent,/Inactive/);
  cards[2].click();
  assert.equal(el('executive-detail').querySelectorAll('li').length,2);
  const [checked,missing,unreviewed]=el('executive-checkins').querySelectorAll('button');
  checked.click();
  assert.equal(el('executive-detail').querySelectorAll('li').length,1);
  missing.click();
  assert.match(el('executive-detail').textContent,/Morgan/);
  assert.doesNotMatch(el('executive-detail').textContent,/Rowan/);
  unreviewed.click();
  assert.match(el('executive-detail').textContent,/2019-01-01/);
  assert.equal(el('executive-detail').querySelectorAll('li').length,2);
  portal.denied.add('coaching.view');
  send('ra:permissions-loaded');
  await tick();
  assert.equal(el('executive-checkins').hidden,true);
  send('ra:staff-access-reset');
  assert.equal(el('executive-detail').textContent,'');
  assert.equal(el('executive-reconciliation').textContent,'');
  assert.equal(el('contacts-body').textContent,'');
});

test('A restricted directory cannot reveal names through reports',async t=>{
  const {d,el}=await fixture(t,p=>p.denied.add('crm.view'));
  d.querySelector('#executive-pulse-metrics button').click();
  assert.match(el('executive-detail').textContent,/Outside directory scope/);
  assert.doesNotMatch(el('executive-detail').textContent,/Rowan/);
  assert.equal(el('executive-detail').querySelector('.report-name'),null);
});
