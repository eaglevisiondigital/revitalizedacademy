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

async function fixture(t,setup,url='https://example.invalid/portal/#reports'){
  const dom=new JSDOM(read('index.html'),{runScripts:'outside-only',url});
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

function billingOwner(rpc){
  return portal=>{
    portal.currentStaffRole=()=>'owner';
    portal.authClient.rpc=rpc;
  };
}

function billingData(){
  const sums={currency:'CAD',incoming:4000,refunds:500,voids:125,net:3375,clients:1};
  const manual={currency:'USD',incoming:120,refunds:0,voids:0,net:120,clients:1};
  const entry={at:'2026-11-11T12:00:00.000000Z',book:'Online payments',category:'Webinar',
    currency:'CAD',status:'succeeded',plan:'No linked plan',source:'Facebook'};
  return {data:{rows:[
    {...sums,kind:'total',label:'Period total'},
    {...manual,kind:'total',label:'Period total'},
    {...sums,kind:'category',label:'Webinar'},
    {...sums,kind:'source',label:'Facebook'},
    {...sums,kind:'plan',label:'No linked plan'},
    {...sums,kind:'day',label:'2026-11-11'},
    {...manual,kind:'book',label:'Manual receipts'}
  ],ledger:[
    {...entry,event:'Charge',amount:4000,net:4000},
    {...entry,event:'Refund',amount:500,net:-500},
    {...entry,event:'Void',amount:125,net:-125},
    {...entry,book:'Manual receipts',currency:'USD',category:'Manual receipt',event:'Receipt',amount:120,net:120,status:'recorded'},
  ],under_review:1,failed_reversals:2}};
}

test('Owner requests a dated report, reads separated totals and sees reconciliation warnings',async t=>{
  const calls=[];
  const {d,el,w}=await fixture(t,billingOwner(async(name,args)=>{
    calls.push([name,{...args}]);
    return billingData();
  }));
  assert.equal(el('executive-billing').hidden,false);
  assert.equal(calls.length,0);
  el('executive-billing-from').value='2026-11-01';
  el('executive-billing-through').value='2026-11-30';
  el('executive-billing-form').requestSubmit();
  await tick();
  assert.deepEqual(calls,[['owner_billing_report',{p_from:'2026-11-01',p_through:'2026-11-30',p_export:false}]]);
  const result=el('executive-billing-results');
  assert.equal(result.querySelectorAll('.executive-program').length,7);
  assert.match(result.textContent,/1 under review and 2 failed reversal attempts/);
  assert.match(result.textContent,/CAD\s*40\.00.*CAD\s*5\.00.*CAD\s*1\.25.*CAD\s*33\.75/);
  assert.match(result.textContent,/Manual receipts.*USD\s*1\.20/);
  assert.match(result.textContent,/income categoryWebinar/);
  assert.match(result.textContent,/lead sourceFacebook/);
  assert.match(el('executive-billing').textContent,/Daily totals need settlement data/);
  el('executive-billing-through').value='2025-11-30';
  el('executive-billing-through').dispatchEvent(new w.Event('input',{bubbles:true}));
  assert.equal(result.textContent,'');
  d.querySelector('#executive-billing-form button').click();
  assert.match(el('executive-billing-status').textContent,/start date/);
  assert.equal(calls.length,1);
});

test('Nonowners and owners missing financial permission cannot request billing data',async t=>{
  let reads=0;
  const {el,portal,send}=await fixture(t,billingOwner(async()=>{reads++;return billingData();}));
  for(const role of ['coach','advocate','admin',null]){
    portal.currentStaffRole=()=>role;
    send('ra:permissions-loaded');
    await tick();
    assert.equal(el('executive-billing').hidden,true);
    el('executive-billing-form').requestSubmit();
    assert.equal(reads,0);
  }
  portal.currentStaffRole=()=>'owner';
  portal.denied.add('finance.manage');
  send('ra:permissions-loaded');
  await tick();
  assert.equal(el('executive-billing').hidden,true);
  el('executive-billing-form').requestSubmit();
  assert.equal(reads,0);
});

test('Billing clears stale data on date changes, access loss and late responses',async t=>{
  const pending=[];
  const {w,el,send,portal}=await fixture(t,billingOwner(()=>new Promise(resolve=>pending.push(resolve))));
  const form=el('executive-billing-form');
  const result=el('executive-billing-results');
  form.requestSubmit();
  el('executive-billing-from').dispatchEvent(new w.Event('input',{bubbles:true}));
  form.requestSubmit();
  pending.shift()(billingData());
  await tick();
  assert.equal(result.textContent,'');
  pending.shift()(billingData());
  await tick();
  assert.match(result.textContent,/Facebook/);
  form.requestSubmit();
  assert.equal(result.textContent,'');
  portal.denied.add('finance.view');
  send('ra:permissions-loaded');
  pending.shift()(billingData());
  await tick();
  assert.equal(result.textContent,'');
  assert.equal(el('executive-billing').hidden,true);
  portal.denied.clear();
  send('ra:permissions-loaded');
  form.requestSubmit();
  send('ra:staff-access-reset');
  pending.shift()(billingData());
  await tick();
  assert.equal(result.textContent,'');
  assert.equal(el('executive-billing').hidden,true);
});

test('Billing errors, inconsistent amounts and empty periods remain distinct',async t=>{
  const invalid=billingData();
  invalid.data.rows[0].net=0;
  const replies=[{error:{message:'sensitive detail'}},invalid,{data:{rows:[],ledger:[],under_review:0,failed_reversals:0}}];
  const {el}=await fixture(t,billingOwner(async()=>replies.shift()));
  for(const expected of [/unavailable/,/unavailable/,/No successful/]){
    el('executive-billing-form').requestSubmit();
    await tick();
    assert.match(el('executive-billing-status').textContent,expected);
    assert.equal(el('executive-billing-results').textContent,'');
    assert.doesNotMatch(el('executive-billing').textContent,/sensitive detail/);
  }
});

test('Named roster is on demand, separate from history, and cleared on close or lost permission',async t=>{
  const pending=[];
  const {el,send,portal}=await fixture(t,billingOwner(name=>{
    assert.equal(name,'owner_billing_roster');
    return new Promise(resolve=>pending.push(resolve));
  }));
  const data=[{name:'Private Member',program:'Foundations',plan:'Monthly',membership:'active',payment:'paid',
    subscriptions:[{status:'past_due',name:'Schedule'}]}];
  const button=el('executive-roster-button'),panel=el('executive-roster');
  assert.equal(pending.length,0);
  button.click();
  pending.shift()({data});
  await tick();
  assert.match(panel.textContent,/Foundations · Monthly \(1\).*Private Member.*paid.*past_due/);
  assert.equal(el('executive-billing-results').textContent,'');
  button.click();
  assert.equal(panel.textContent,'');
  button.click();
  portal.denied.add('crm.view');
  send('ra:permissions-loaded');
  pending.shift()({data});
  await tick();
  assert.equal(panel.textContent,'');
  assert.equal(panel.hidden,true);
});

test('CSV refreshes server authorization, includes each event and quotes spreadsheet formulas',async t=>{
  const calls=[];
  const {w,el,portal}=await fixture(t,billingOwner(async(name,args)=>{
    calls.push(args.p_export);
    const report=billingData();
    report.data.ledger[0].plan='=1,"example"';
    return report;
  }));
  let csv,downloads=0;
  w.Blob=class{constructor(parts){csv=parts[0];}};
  w.URL.createObjectURL=()=> 'blob:fixture';
  w.URL.revokeObjectURL=()=>{};
  w.HTMLAnchorElement.prototype.click=()=>downloads++;
  const run=el('executive-billing-form');
  const button=el('executive-billing-export');
  portal.denied.add('people.export');
  run.requestSubmit();
  await tick();
  assert.equal(button.hidden,true);
  button.click();
  assert.equal(downloads,0);
  portal.denied.clear();
  run.requestSubmit();
  await tick();
  assert.equal(button.hidden,false);
  button.click();
  await tick();
  assert.deepEqual(calls,[false,false,true]);
  assert.equal(downloads,1);
  assert.equal(csv.split('\r\n').length,5);
  assert.match(csv,/"'=1,""example"""/);
  assert.match(csv,/"Refund".*"-500"/);
  assert.match(csv,/"Void".*"-125"/);
  assert.doesNotMatch(csv,/Private Member|@|provider|merchant|transaction_id/i);
});

test('Revoking export during refresh prevents a late file download',async t=>{
  let release;
  const {w,el,portal}=await fixture(t,billingOwner(async(name,args)=>args.p_export?
    new Promise(resolve=>{release=resolve;}):billingData()));
  let saved=false;
  w.URL.createObjectURL=()=>{saved=true;};
  el('executive-billing-form').requestSubmit();
  await tick();
  el('executive-billing-export').click();
  portal.denied.add('people.export');
  release(billingData());
  await tick();
  assert.equal(saved,false);
});

test('The coach shortcut opens only my active assignments and intersects plan and course filters',async t=>{
  const {d,w,el,change,portal,send}=await fixture(t,p=>{
    p.data.admin_people_directory[0].assigned_to='different-owner';
    p.data.admin_people_directory[1].assigned_to='owner';
    p.data.client_coach_assignments=[
      {id:'1',coach_user_id:'owner',contact_id:'r',status:'active'},
      {id:'2',coach_user_id:'other',contact_id:'m',status:'active'},
      {id:'3',coach_user_id:'owner',contact_id:'d',status:'inactive'}
    ];
  },'https://example.invalid/portal/?view=my-coaching-clients#people');
  const rows=()=>[...d.querySelectorAll('#contacts-body strong')].map(e=>e.textContent);
  const quick=d.querySelector('[data-people-quick="coaching"]');
  assert.equal(w.location.hash,'#people');
  assert.equal(w.location.search,'');
  assert.equal(quick.hidden,false);
  assert.equal(quick.classList.contains('active'),true);
  assert.equal(el('people-coaching-guidance').hidden,false);
  assert.deepEqual(rows(),['Rowan Testgarden']);
  d.querySelector('#contacts-body tr').click();
  assert.deepEqual(portal.opened,['r']);
  assert.ok(el('people-export').classList.contains('hidden'));
  let warning;
  w.alert=message=>{warning=message;};
  el('people-export').click();
  assert.match(warning,/coaching filter/);
  await change('course:course');
  assert.deepEqual(rows(),[]);
  await change('plan:foundations');
  assert.deepEqual(rows(),['Rowan Testgarden']);
  portal.denied.add('coaching.view');
  send('ra:permissions-loaded');
  await tick();
  assert.equal(quick.hidden,true);
  assert.equal(el('people-coaching-guidance').hidden,true);
  assert.match(el('people-result-count').textContent,/Coaching access is unavailable/);
  assert.deepEqual(rows(),[]);
  el('people-clear-filters').click();
  await tick();
  assert.equal(rows().length,3);
  assert.equal(el('people-export').classList.contains('hidden'),false);
});

test('Empty assignments show guidance and never fall back to all directory records',async t=>{
  const {d,el}=await fixture(t);
  d.querySelector('.people-row-select').click();
  d.querySelector('[data-people-quick="coaching"]').click();
  await tick();
  assert.equal(el('people-selected-count').textContent,'0 selected');
  assert.match(el('people-result-count').textContent,/My coaching clients · 0 total/);
  assert.equal(el('people-coaching-guidance').hidden,false);
  assert.equal(d.querySelector('#contacts-body strong'),null);
});
