'use strict';
// Signed-in acceptance runs only against the two pinned Netlify drafts.
// Reuse the Round C one-use TEST review flow, with a different ticket per site.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const {chromium}=require('playwright');
const {origin,test,projectRef,commit,receive,roles,isB}=require('./review.cjs');
const dir='walk-'+process.env.WALK;
const now=()=>new Date().toISOString();
const report={origin,commit,projectRef,started:now(),workflow:process.env.GITHUB_RUN_ID,
  attempt:process.env.GITHUB_RUN_ATTEMPT,roles:{},checks:{},requests:[],images:[]};
let stage='receipt';
fs.mkdirSync(dir,{recursive:true});

async function receipt(){
  const r=await fetch(origin+(isB?'/round-b.json':'/dec26.json'),{redirect:'error',cache:'no-store'});
  assert(r.ok&&r.headers.get('x-nf-request-id'));
  assert.deepEqual(await r.json(),{commit,projectRef});
  return r.headers.get('x-nf-request-id');
}
async function check(label,fn){
  try {
    await receipt();
    const details=await fn();
    report.checks[label]={outcome:details?.ok===false?'unproven':'pass',at:now(),details};
  }catch(e){
    const error=(e.stack||'').split('\n').filter(x=>/\.cjs:\d+/.test(x)).slice(0,3)
      .map(x=>x.match(/[-\w]+\.cjs:\d+/)?.[0]).filter(Boolean);
    report.checks[label]={outcome:'unproven',error,timeout:e.name==='TimeoutError',at:now()};
  }
  console.log(label,report.checks[label].outcome);
}
async function setup(browser,role,spec,visit){
  const context=await browser.newContext({viewport:{width:1440,height:1100},locale:'en-US',
    timezoneId:'America/Chicago',reducedMotion:'reduce',serviceWorkers:'block'});
  await context.route('**/*',r=>{
    const url=new URL(r.request().url());
    const allow=url.origin===origin&&!url.pathname.startsWith('/.netlify/')||
      url.origin===test&&/^\/(auth|rest|storage)\/v1\//.test(url.pathname);
    return allow?r.continue():r.abort();
  });
  const page=await context.newPage();
  page.setDefaultTimeout(30000);
  page.setDefaultNavigationTimeout(45000);
  page.on('response',res=>{
    const url=new URL(res.url());
    if(res.request().method()==='OPTIONS')return;
    if((url.origin===test && /^\/rest\/v1\/rpc\/(?:.*detox.*|.*bowel.*|.*nutrition.*|.*workout.*|.*dashboard.*|roadmap_saved_case|shared_coach_teams|.*weekly_progress.*)$/.test(url.pathname))||
         (url.origin===origin && url.pathname.startsWith('/api/affiliate-office/'))){
      report.requests.push({role,path:url.pathname,status:res.status(),request:res.headers()['sb-request-id']||res.headers()['x-nf-request-id'],at:now()});
    }
  });
  const route=role==='member'?'/member/':'/portal/';
  async function client(){
    return page.evaluate(async ({origin,test,id})=>{
      const c=window.RVA_ENV;
      if(location.origin!==origin||c.appOrigin!==origin||c.supabaseUrl!==test||c.environment!=='staging'||c.paymentMode!=='synthetic')return false;
      const sdk=window.supabase.createClient(test,c.supabaseKey,{auth:{autoRefreshToken:false,detectSessionInUrl:false}});
      const {data}=await sdk.auth.getUser();
      return data.user?.id===id && data.user.email.endsWith('@example.invalid');
    },{origin,test,id:spec.users[role].id});
  }
  // Wait for the sign-in client independently of the rest of the portal.
  // A navigation can be retried before authentication. Never replay an OTP.
  let gate;
  for(let attempt=1;attempt<=2;attempt++){
    try{
      gate=await page.goto(origin+route,{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>window.RVA_ENV && typeof window.supabase?.createClient==='function');
      break;
    }catch(error){
      if(attempt===2){await context.close();throw error}
    }
  }
  assert(gate.ok()&&gate.headers()['x-nf-request-id']&&new URL(page.url()).origin===origin);
  const [auth,matched]=await Promise.all([
    page.waitForResponse(r=>r.url()===test+'/auth/v1/verify'&&r.request().method()==='POST'),
    page.evaluate(async ({origin,test,id,hash,role})=>{
      const c=window.RVA_ENV;
      if(location.origin!==origin||c.appOrigin!==origin||c.supabaseUrl!==test||c.environment!=='staging'||c.paymentMode!=='synthetic')return false;
      const sdk=window.supabase.createClient(test,c.supabaseKey,{auth:{autoRefreshToken:false,detectSessionInUrl:false}});
      const {data,error}=await sdk.auth.verifyOtp({token_hash:hash,type:'email'});
      return !error&&data.user.id===id&&data.user.email.endsWith('@example.invalid');
    },{origin,test,id:spec.users[role].id,hash:spec.codes[role],role})
  ]);
  assert(auth.ok()&&matched);
  const record=report.roles[role]={signIn:auth.status(),gate:gate.headers()['x-nf-request-id'],matched,at:now()};
  async function logout(){
    try {
      // Use the existing same-origin client even if the dashboard is still loading.
      if(new URL(page.url()).origin!==origin||!await page.evaluate(()=>!!window.supabase?.createClient)){
        await page.goto(origin+route,{waitUntil:'domcontentloaded'});
        await page.waitForFunction(()=>window.RVA_ENV&&window.supabase?.createClient);
      }
      record.signedOut=await page.evaluate(async test=>{
        const c=window.RVA_ENV;
        if(c.supabaseUrl!==test||c.environment!=='staging')return false;
        const sdk=window.supabase.createClient(test,c.supabaseKey,{auth:{autoRefreshToken:false,detectSessionInUrl:false}});
        return !(await sdk.auth.signOut({scope:'local'})).error;
      },test);
    }catch{record.signedOut=false}
    await context.close();
    assert(record.signedOut);
  }
  const shot=async(name,loc)=>{
    assert(/^[\w-]+$/.test(name)&&new URL(page.url()).origin===origin);
    await page.locator('.rva-dashboard-splash:visible').first().waitFor({state:'hidden'});
    assert.equal(await page.locator('input[type=password]:visible').count(),0);
    await loc.screenshot({path:dir+'/'+name+'.png',animations:'disabled',mask:[page.locator('input[type=email], #staff-email')]});
  };
  const proof=(name,_page,loc)=>shot(name,loc);
  try{
    assert(await client());
    if(visit)return await visit(page,shot);
    if(isB){
      await check('11-round-b',()=>require('../../round-b-source/tests/round-b-acceptance.cjs')({page,commit,proof:shot}));
      return;
    }
    if(spec.followUp){
      if(role==='member'){
        await check('3-markers',()=>require('../member-tracking-hosted.cjs').detox(page,dir));
      }else if(role==='owner'){
        await check('founder-reopen',()=>require('./founder.cjs')({page,origin,verifySaved:true}));
      }else if(role==='coach'){
        await check('1-appointment',()=>require('./coaching-walk.cjs')({page,role,origin,shot,item:1,fixture:spec.fixture}));
      }
      return;
    }
    if(spec.fixture && (role==='owner'||role==='coach')){
      const fixture=spec.fixture;
      const coaching=require('./coaching-walk.cjs');
      assert(['owner','coach','delegate'].every(k=>fixture[k].id===spec.users[k].id));
      if(role==='coach'){
        await check('5-active-mission',()=>coaching({page,role,origin,shot,item:5,fixture}));
        await check('1-appointment',()=>coaching({page,role,origin,shot,item:1,fixture}));
      }else{
        await check('2-team',()=>setup(browser,'delegate',spec,(delegatePage,delegateShot)=>
          coaching({page,role,origin,shot,item:2,fixture,delegatePage,delegateShot})));
      }
      await page.goto(origin+route,{waitUntil:'domcontentloaded'});
    }
    await check('10-'+role,()=>require('../platform-finish-hosted.cjs')(page,role,dir));
    await page.setViewportSize({width:1440,height:1100});
    if(role==='owner'||role==='coach'){
      await check('readiness-'+role,()=>require('./coaching-read.cjs')({page,role,origin}));
    }
    if(role==='advocate' && await page.locator('#advocate-unavailable').isVisible()){
      await shot('10-office-unavailable',page.locator('#advocate-unavailable'));
    }
    if(role==='owner'){
      await check('founder',async()=>{
        await page.goto(origin+'/portal/');
        return require('./founder.cjs')({page,origin});
      });
      await check('8-owner-example',()=>require('./chart.cjs')({page,origin,shot}));
      await page.setViewportSize({width:1440,height:1100});
      await check('13-offer',()=>require('../foundations-pricing-hosted.cjs')({page,origin,proof}));
      await check('13-catalog',async()=>{
        await page.setViewportSize({width:1440,height:1100});
        await page.goto(origin+'/portal/#programs');
        await page.waitForFunction(()=>window.RA_PORTAL?.currentStaffRole?.()==='owner');
        const card=page.locator('.program-catalog-card').filter({hasText:'Holistic Foundations'}).first();
        const verify=async(key,loc)=>{
          await loc.waitFor();
          const terms=(await loc.innerText()).replace(/\s+/g,' ');
          assert.match(terms,/\$99 a month/i);
          assert.match(terms,/\$267 for the first three months/i);
          assert.doesNotMatch(terms,/\$\s*89\b/);
          await shot('pricing-'+key,loc);
        };
        await verify('staff-catalog',card);
        await card.getByRole('button',{name:'Edit Program'}).click();
        const dialog=page.getByRole('dialog',{name:'Edit Program'});
        await verify('staff-editor',dialog.locator('.program-content-intro'));
        await dialog.getByRole('button',{name:'Cancel'}).click();
        await dialog.waitFor({state:'hidden'});
        return {staff:'owner',catalog:true,editor:true,cancelled:true};
      });
    }
    if(role==='coach'){
      await check('1-calendar-read',async()=>{
        await page.goto(origin+'/portal/#calendar');
        await page.locator('#team-calendar-panel').waitFor();
        const available=await page.locator('#team-calendar-list .team-calendar-person button').count();
        return {available};
      });
    }
    if(role==='member'){
      await check('7-web',()=>require('../founder-tabs-walk.cjs').matrix({page,origin,proof}));
      await check('4-meals',()=>require('../member-tracking-hosted.cjs').nutrition(page,dir));
      await check('3-markers',()=>require('../member-tracking-hosted.cjs').detox(page,dir));
      const unavailable=page.locator('[data-marker="status"]').filter({hasText:'Unable to load your entries.'});
      if(await unavailable.isVisible())await shot('03-unavailable',unavailable.locator('..'));
      await check('12-test-only',async()=>{
        await page.goto(origin+'/member/workouts/');
        await page.getByRole('tab',{name:'Library',exact:true}).click();
        const target=page.locator('[data-workout-id]:visible').filter({hasText:/Round A TEST 5x15/i}).first();
        await target.click();
        const stage=page.locator('.client-workouts-stage');
        await stage.waitFor();
        const observed={};
        for(const name of ['Bodyweight Squat','Pull-Up','Push-Up','Bodyweight Calf Raise']){
          const choice=page.locator('.client-workouts-choice').filter({has:page.getByText(name,{exact:true})}).first();
          if(!await choice.isVisible())continue;
          await choice.click();
          assert.equal(await stage.locator('h3').textContent(),name);
          observed[name]=await stage.locator('.client-workouts-targets').innerText();
          await shot('12-test-'+name.toLowerCase().replaceAll(' ','-'),stage);
        }
        assert(Object.keys(observed).length>0);
        return {fixtureOnly:true,actionProof:false,observed};
      });
    }
  }finally{await logout()}
}
async function main(){
  report.before=await receipt();
  const runtime=await (await fetch(origin+'/runtime-config.js',{redirect:'error'})).text();
  const config=JSON.parse(runtime.match(/^window.RVA_PUBLIC_CONFIG = (.*);/)[1]);
  assert(config.appOrigin===origin&&config.supabaseUrl===test&&config.environment==='staging'&&config.paymentMode==='synthetic');
  stage='TEST approval';
  const spec=await receive(config.supabaseKey);
  report.authorized=await receipt();
  stage='browser';
  const browser=await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE,
    env:{HOME:process.env.HOME,PATH:process.env.PATH,LANG:'en_US.UTF-8'}});
  try{
    const walkRoles=spec.followUp ? [...(spec.skipDiary?[]:['member']),'owner',...(spec.repeatAppointment?['coach']:[])] : roles;
    for(const role of walkRoles)await check('session-'+role,()=>setup(browser,role,spec));
    report.after=await receipt();
    stage='complete';
  }finally{await browser.close()}
}
main().catch(()=>{console.log('Stopped at',stage);process.exitCode=1}).finally(()=>{
  for(const name of fs.readdirSync(dir).filter(f=>f.endsWith('.png'))){
    report.images.push({name,sha256:createHash('sha256').update(fs.readFileSync(dir+'/'+name)).digest('hex')});
  }
  report.stage=stage;
  report.ended=now();
  fs.writeFileSync(dir+'/receipt.json',JSON.stringify(report,null,2)+'\n');
});
