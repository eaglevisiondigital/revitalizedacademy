'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const {chromium} = require('playwright');
const {origin, test, projectRef, commit, receive, roles} = require('./review.cjs');
const walk = require('./live.cjs');
const dir = 'walk-470';
fs.mkdirSync(dir, {recursive:true});
const now = () => new Date().toISOString();
const report = {origin, test, commit, started:now(), run:process.env.GITHUB_RUN_ID, roles:{}, requests:[], checks:{}};
const digest = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');
const actors = {owner:'68141214-0000-4000-8000-000000000001',member:'d58fdba5-0a06-4aa8-b18d-c5e217f3942c',coach:'f520bf03-ddfc-4216-95e2-041262e9cdfa'};
const contact = 'ef8637f6-8b80-4195-a55d-8e17b670924b';
const retired = /\bp[.\s·-]*a[.\s·-]*t[.\s·-]*h[.\s·-]*s\b|keep these[^\n]{0,48}steps gentle|prayer[\s\S]{0,600}affirmations[\s\S]{0,600}training[\s\S]{0,600}healthy foods/i;
const save = () => fs.writeFileSync(dir+'/run.json',JSON.stringify(report,null,2)+'\n');
function failed(e) {
  return {result:'FAIL',error:e.name,lines:(e.stack||'').split('\n').map(l=>l.match(/[-\w]+\.cjs:\d+/)?.[0]).filter(Boolean).slice(0,4)};
}
async function check(name,fn){
  try{report.checks[name]=await fn();}
  catch(e){report.checks[name]=failed(e);}
  console.log(name,report.checks[name].result);
  save();
}
async function receipt(){
  const r=await fetch(origin+'/weekly-build.json',{redirect:'error',cache:'no-store'});
  assert(r.ok && r.headers.get('x-nf-request-id'));
  assert.deepEqual(await r.json(),{commit,projectRef});
  return r.headers.get('x-nf-request-id');
}
async function road(page){
  const route='/member/roadmap/';
  const [response]=await Promise.all([page.waitForResponse(r=>r.url()===test+'/rest/v1/rpc/get_my_client_roadmap' && r.request().method()==='POST'),
    page.goto(origin+route,{waitUntil:'domcontentloaded'})]);
  assert(response.ok());
  const snapshot=await response.json();
  const section=page.locator('.rva-client-roadmap');
  await section.waitFor();
  const text=await section.innerText();
  assert(text.includes('Vitality Roadmap')&&!retired.test(text));
  await section.screenshot({path:dir+'/roadmap.png'});
  return {result:'PASS',route,status:response.status(),retiredTextAbsent:true,reportPresent:!!snapshot.report,journeys:snapshot.journeys?.length,sha256:digest(snapshot)};
}
async function mission(page){
  const route='/member/app/';
  const [r]=await Promise.all([page.waitForResponse(r=>r.url()===test+'/rest/v1/rpc/get_my_health_mission'&&r.request().method()==='POST'),
    page.goto(origin+route,{waitUntil:'domcontentloaded'})]);
  assert(r.ok());
  const data=await r.json();
  const card=page.locator('#health-mission');
  const count=[];
  for(const day of [10,20,30,40]){
    const item=card.locator('[data-mission-day="'+day+'"]');
    await item.click();
    assert.equal(await item.getAttribute('aria-pressed'),'true');
    const text=await card.innerText();
    assert(!retired.test(text));
    assert.equal(await card.locator('.mission-habit').count(),4);
    count.push(day);
    if(day===10)await card.screenshot({path:dir+'/member-mission.png'});
  }
  return {result:'PASS',route,milestones:count,retiredTextAbsent:true,storedMission:digest(data)};
}
async function review(page) {
  const panel=page.locator('#client-health-mission');
  await panel.waitFor({timeout:6000});
  const details=panel.locator('details');
  if(!await details.evaluate(n=>n.open))await details.locator('summary').click();
  const values=await panel.locator('textarea').evaluateAll(nodes=>nodes.map(n=>n.value));
  assert.equal(values.length,20);
  assert(values.every(v=>v.trim()&&!retired.test(v)));
  await panel.locator('fieldset').first().screenshot({path:dir+'/coach-mission.png'});
  return {result:'PASS',retiredTextAbsent:true,fields:values.length,storedText:digest(values)};
}
async function exercise(page,role) {
  const fixture=await page.evaluate(role=>{
    const labels=['Prayer','Affirmations','Training','Healthy foods','Supplements','Sleep'];
    const rows=labels.map((l,i)=>l[0]+' | '+l+': retired-fixture-'+i);
    const section=['P.A.T.H.S. · DAILY REGIMEN',...rows].join('\n');
    const input={report:{status:'sent',message:['before-control',section,'Daily tracker','after-control'].join('\n')},
      journeys:[{name:'Keep these P.A.T.H.S. steps gentle this week',steps:[{name:'retired-fixture-journey'}]},
        {name:'control',steps:[...labels,'independent-control'].map(name=>({name}))}]};
    const original=JSON.stringify(input);
    let copy;
    if(role==='member'){
      const target=document.createElement('div');
      window.RVAClientRoadmap.render(target,input);
      copy=target.textContent;
    }else copy=window.RVARoadmapCopy.copy(input.report.message);
    return {intact:original===JSON.stringify(input),copy,inputBefore:original,inputAfter:JSON.stringify(input),
      controls:['before-control','after-control',...(role==='member'?['independent-control']:[])].every(s=>copy.includes(s)),
      singleHidden:window.RVARoadmapCopy.copy(section)===''};
  },role);
  assert(fixture.intact && fixture.controls && fixture.singleHidden && !retired.test(fixture.copy) && !fixture.copy.includes('retired-fixture'));
  return {result:'PASS',method:'In-memory legacy fixture on hosted '+role+' page',originalIntact:true,
    before:digest(fixture.inputBefore),after:digest(fixture.inputAfter),renderedText:fixture.copy,
    controlsVisible:true,retiredSectionAbsent:true};
}
async function visit(browser,role,hash) {
  const context=await browser.newContext({viewport:{width:1250,height:1140},locale:'en-US',timezoneId:'America/Chicago',reducedMotion:'reduce',serviceWorkers:'block'});
  await context.route('**/*',r=>{
    const u=new URL(r.request().url());
    const allow=(u.origin===origin&&!u.pathname.startsWith('/.netlify/')&&r.request().method()==='GET')||
      (u.origin===test&&/^\/(auth|rest)\/v1\//.test(u.pathname));
    return allow?r.continue():r.abort();
  });
  const page=await context.newPage();
  page.setDefaultTimeout(21000);
  const actor=report.roles[role]={};
  page.on('response',r=>{
    const u=new URL(r.url());
    if(r.request().method()==='OPTIONS')return;
    if(u.origin===test && /\/(user|verify|logout|get_my_client_roadmap|get_my_health_mission|get_client_health_mission|client_checkins|get_my_staff_access|roadmap_saved_case|[^/]*weekly_progress_checkin)$/.test(u.pathname)){
      report.requests.push({role,path:u.pathname,status:r.status(),request:r.headers()['sb-request-id'],at:now()});
    }
  });
  try{
    actor.receipt=await receipt();
    const gate=await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
    assert(gate.ok()&&gate.headers()['x-nf-request-id']);
    const [auth,matched]=await Promise.all([
      page.waitForResponse(r=>r.url()===test+'/auth/v1/verify' && r.request().method()==='POST'),
      page.evaluate(async ({origin,test,id,hash})=>{
        const c=window.RVA_ENV;
        if(location.origin!==origin||c.appOrigin!==origin||c.supabaseUrl!==test||c.environment!=='staging'||c.paymentMode!=='synthetic')return false;
        const sdk=window.supabase.createClient(test,c.supabaseKey,{auth:{autoRefreshToken:false,detectSessionInUrl:false}});
        const {data,error}=await sdk.auth.verifyOtp({token_hash:hash,type:'email'});
        return !error&&data.user.id===id&&data.user.email.endsWith('@example.invalid');
      },{origin,test,id:actors[role],hash})]);
    actor.signIn=auth.status();
    actor.matchedSyntheticIdentity=matched;
    assert(auth.ok()&&matched);
    if(role==='owner'){
      await check('privateFounder',()=>require('./held.cjs')(page,origin,dir));
    }else if(role==='member'){
      await check('memberRoadmap',()=>road(page));
      await check('memberLegacyFixture',()=>exercise(page,role));
      await check('memberMission',()=>mission(page));
      await check('memberWeekly',async()=>{
        const proof=await walk.member(page,origin,dir);
        return {result:proof.result,details:'member.json',explicitBackfillField:Object.keys(proof.stored?.backfillFields||{}).length>0,
          submittedAfterPeriod:proof.stored?.submittedAfterPeriod,oneNewRow:proof.newRows===1};
      });
    } else {
      // Hash original rows in place. Raw documents never enter the evidence.
      const history=async()=>page.evaluate(async ({test,contact})=>{
        const c=window.RVA_ENV;
        if(c.supabaseUrl!==test||c.environment!=='staging')throw Error();
        const sdk=window.supabase.createClient(test,c.supabaseKey,{auth:{autoRefreshToken:false,detectSessionInUrl:false}});
        const {data,error}=await sdk.from('client_checkins').select('*').eq('contact_id',contact).order('id');
        if(error||!data.length)throw Error();
        return data;
      },{test,contact});
      const before=await history();
      await check('coaching',async()=>{
        const proof=await walk.coach(page,origin,dir);
        assert(proof.historyRead==='PASS'&&proof.retiredTextAbsent);
        return {result:'PASS',details:'coach.json',backfillVerified:proof.backfillVerified};
      });
      await check('portal',async()=>{
        assert(new URL(page.url()).pathname==='/portal/');
        assert(await page.evaluate(id=>window.RA_PORTAL.currentUserId()===id,actors.coach));
        const list=page.locator('#coaching-checkin-list');
        await list.waitFor({timeout:6500});
        assert(!retired.test(await page.locator('body').innerText()));
        return {result:'PASS',retiredTextAbsent:true,role:'coach',route:'/portal/'};
      });
      await check('coachingMission',()=>review(page));
      await check('portalLegacyFixture',()=>exercise(page,role));
      await check('storedCheckins',async()=>{
        const after=await history();
        assert.equal(digest(before),digest(after));
        return {result:'PASS',count:before.length,before:digest(before),after:digest(after),periods:after.map(r=>r.period_start).sort()};
      });
    }
    actor.endReceipt=await receipt();
    return {result:'PASS'};
  } finally {
    try{
      await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
      actor.signedOut=await page.evaluate(async test=>{
        const c=window.RVA_ENV;
        if(c.supabaseUrl!==test||c.environment!=='staging')return false;
        const sdk=window.supabase.createClient(test,c.supabaseKey,{auth:{autoRefreshToken:false,detectSessionInUrl:false}});
        return !(await sdk.auth.signOut({scope:'local'})).error;
      },test);
    }catch{actor.signedOut=false;}
    await context.close();
    save();
  }
}
(async()=>{
  for(let i=0;i<36;i++){
    try{report.receipt=await receipt();break;}catch{await new Promise(resolve=>setTimeout(resolve,4000));}
  }
  assert(report.receipt);
  const config=await (await fetch(origin+'/runtime-config.js',{redirect:'error'})).text();
  assert(config.includes(test));
  const key=config.match(/sb_publishable_[A-Za-z0-9_-]+/)[0];
  const spec=await receive(key);
  const browser=await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE,headless:true});
  try{for(const role of roles)await check(role,()=>visit(browser,role,spec.codes[role]));}
  finally{await browser.close();}
  report.finished=now();
  save();
  if(Object.values(report.checks).some(c=>c.result!=='PASS')||roles.some(role=>!report.roles[role]?.signedOut))process.exitCode=1;
})().catch(e=>{report.failure=failed(e);save();console.log(report.failure);process.exitCode=1;});
