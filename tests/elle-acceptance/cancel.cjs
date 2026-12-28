'use strict';
// One assigned, synthetic TEST coach on the pinned #459 preview. This runner
// never creates a booking. The operator must isolate the TEST mail queue before
// authorizing a walk. Only the app's exact cancellation request may leave the page.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const walk=require('./cancel-walk.cjs');
const origin='https://deploy-preview-459--revitalizedacademy.netlify.app';
const projectRef='ferlxtisjxdvkjkgkqiy';
const commit='dc2b6eada6f3732f6ecbb18008d074aeea2dbd91';
const test='https://'+projectRef+'.supabase.co';
const role='coach';
const now=()=>new Date().toISOString();
const label='coach-cancellation';
const gateReads=new Set(['get_my_staff_access','get_my_staff_directory','staff_agreement_plans',
  'list_vitality_assessment_reviews','member_recovery_status','member_recovery_summary',
  'production_client_enrollment_state','production_client_plan_options','check_schedule_capacity']);
const configOK=c=>c?.appOrigin===origin&&c.projectRef===projectRef&&c.supabaseUrl===test&&
  c.environment==='staging'&&c.paymentMode==='synthetic'&&/^sb_publishable_[\w-]+$/.test(c.supabaseKey);
const validSpec=s=>s?.fixture?.isolatedMail===true&&s.users?.coach?.id===s.fixture.coach?.id&&
  /^[a-f0-9-]{36}$/.test(s.users?.coach?.id)&&/^[a-f0-9]{32,128}$/.test(s.codes?.coach)&&
  /^[a-z0-9._+-]+@example\.invalid$/i.test(s.fixture.member?.email);

async function run({receive,dir='walk-459',readOnly=false}){
  const label=readOnly?'cleanup-readback':'coach-cancellation';
  fs.mkdirSync(dir,{recursive:true});
  assert.equal(fs.readdirSync(dir).length,0);
  const report={origin,commit,projectRef,started:now(),run:process.env.GITHUB_RUN_ID,
    workflow:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT,
    roles:{},checks:{[label]:{outcome:'unproven'}},requests:[],images:[]};
  const record=report.roles.coach={};
  const check=report.checks[label];
  async function load(file){
    const r=await fetch(origin+file,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
    const request=r.headers.get('x-nf-request-id');
    report.requests.push({path:file,status:r.status,request,at:now()});
    assert(r.ok&&request);
    return r;
  }
  async function receipt(){
    const r=await load('/dec26.json');
    assert.deepEqual(await r.json(),{commit,projectRef});
    return r.headers.get('x-nf-request-id');
  }
  let stage='deployment',browser,context,page,verifyAttempted=false,walking=false;
  // The approved coach identity and one-use code stay only in memory.
  async function auth(op,id,hash){
    return page.evaluate(async({origin,test,projectRef,op,id,hash})=>{
      const c=window.RVA_ENV;
      if(location.origin!==origin||c?.appOrigin!==origin||c?.environment!=='staging'||
         c.projectRef!==projectRef||c.supabaseUrl!==test||c.paymentMode!=='synthetic')return false;
      const sdk=window.supabase.createClient(test,c.supabaseKey,{auth:{autoRefreshToken:false,detectSessionInUrl:false}});
      if(op==='logout')return !(await sdk.auth.signOut({scope:'local'})).error;
      const {data,error}=op==='verify'?await sdk.auth.verifyOtp({type:'email',token_hash:hash}):await sdk.auth.getUser();
      return !error&&data?.user?.id===id&&data.user.email.endsWith('@example.invalid');
    },{origin,test,projectRef,op,id,hash});
  }
  const shot=async(name,loc)=>{
    assert(/^cancel-(coaching_session|journey_appointment)-(scheduled|cancelled)$/.test(name)&&new URL(page.url()).origin===origin);
    await page.locator('.rva-dashboard-splash:visible').first().waitFor({state:'hidden'});
    assert.equal(await page.locator('input[type=password]:visible').count(),0);
    const file=name+'.png';
    const buffer=await loc.screenshot({path:path.join(dir,file),animations:'disabled',
      mask:[loc.locator('.team-calendar-person strong,.team-calendar-staff strong,.calendar-recipients')]});
    const image={name:file,file,role,at:now(),sha256:createHash('sha256').update(buffer).digest('hex')};
    const previous=report.images.findIndex(row=>row.file===file);
    if(previous===-1)report.images.push(image);else report.images[previous]=image;
  };
  try{
    report.before=await receipt();
    stage='runtime';
    const runtime=await load('/runtime-config.js');
    const config=JSON.parse((await runtime.text()).match(/^window.RVA_PUBLIC_CONFIG = (.*);/)[1]);
    assert(configOK(config));
    stage='approval';
    const spec=await receive(config.supabaseKey);
    assert(validSpec(spec)&&spec.fixture.scope===(readOnly?'cleanup':'cancel'));
    const id=spec.users.coach.id;
    report.authorized=await receipt();
    report.mailIsolationConfirmedByOperator=true;
    stage='browser';
    const {chromium}=require('playwright');
    browser=await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE,
      env:{HOME:process.env.HOME,PATH:process.env.PATH,LANG:'en_US.UTF-8'}});
    context=await browser.newContext({viewport:{width:1440,height:1100},locale:'en-US',
      timezoneId:'America/Chicago',reducedMotion:'reduce',serviceWorkers:'block'});
    await context.route('**/*',route=>{
      const req=route.request(),method=req.method(),url=new URL(req.url());
      const read=method==='GET'||method==='HEAD';
      if(url.origin===origin&&read&&!/^\/(?:api|\.netlify)\//.test(url.pathname))return route.continue();
      if(url.origin===test){
        if(method==='OPTIONS')return route.continue();
        if(read&&/^\/(?:auth\/v1\/user$|(?:rest|storage)\/v1\/)/.test(url.pathname))return route.continue();
        if(method==='POST'){
          if(['/auth/v1/verify','/auth/v1/logout'].includes(url.pathname))return route.continue();
          const rpc=url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/)?.[1];
          // The page-level fence admits only vetted reads and the exact
          // expected cancellation during walk(). No delivery or booking creation.
          if(gateReads.has(rpc)||!readOnly&&walking&&rpc==='update_team_calendar_item')return route.continue();
        }
      }
      return route.abort('blockedbyclient');
    });
    page=await context.newPage();
    page.setDefaultTimeout(30000);
    page.setDefaultNavigationTimeout(45000);
    page.on('response',r=>{
      const u=new URL(r.url());
      if(u.origin!==test||r.request().method()==='OPTIONS')return;
      if(!/^\/(?:auth\/v1\/(?:verify|user|logout)|rest\/v1\/(?:admin_team_calendar|contacts|rpc\/(?:check_schedule_capacity|update_team_calendar_item|get_my_staff_access)))$/.test(u.pathname))return;
      report.requests.push({role,path:u.pathname,status:r.status(),request:r.headers()['sb-request-id'],at:now()});
    });
    stage='gate';
    const gate=await page.goto(origin+'/portal/',{waitUntil:'domcontentloaded'});
    record.gate=gate?.headers()['x-nf-request-id'];
    assert(gate?.ok()&&record.gate&&new URL(page.url()).origin===origin);
    await page.waitForFunction(()=>!!window.RVA_ENV&&typeof window.supabase?.createClient==='function');
    stage='authentication';
    verifyAttempted=true;
    const [response,matched]=await Promise.all([
      page.waitForResponse(r=>r.url()===test+'/auth/v1/verify'&&r.request().method()==='POST'),
      auth('verify',id,spec.codes.coach)
    ]);
    record.signIn=record.signedIn=response.status();
    record.at=now();
    record.matched=matched&&await auth('identity',id);
    assert(response.ok()&&record.matched);
    stage=readOnly?'cleanup-readback':'cancellation';
    await receipt();
    walking=true;
    try{check.details=await walk({page,role,origin,fixture:spec.fixture,shot,verifyDeploy:receipt})}
    finally{walking=false}
    check.at=now();
    stage='receipt';
    report.after=await receipt();
    stage='complete';
  }catch(error){
    report.error=error.name==='TimeoutError'?'TIMEOUT':'CHECK_STOPPED';
  }finally{
    if(verifyAttempted){
      try{
        if(!await page.evaluate(()=>!!window.supabase?.createClient).catch(()=>false)){
          await page.goto(origin+'/portal/',{waitUntil:'domcontentloaded'});
          await page.waitForFunction(()=>!!window.RVA_ENV&&typeof window.supabase?.createClient==='function');
        }
        record.signedOut=await auth('logout');
      }catch{record.signedOut=false}
    }
    await context?.close().catch(()=>{});
    await browser?.close().catch(()=>{});
    const details=check.details;
    const count=details?.slots?.length;
    if(readOnly){
      if(stage==='complete'&&record.signedOut&&details?.ok&&details.scheduled===0&&
        details.checked===14&&count===2&&details.slots.every(s=>s.after==='cancelled'&&s.reloaded)&&
        report.images.length===2&&!details.requests.some(r=>r.name==='update_team_calendar_item')){
        check.outcome='pass';
      }
    }else if(stage==='complete'&&record.signedOut&&details?.ok&&count>0&&
       details.slots.every(s=>s.before==='scheduled'&&s.promptAccepted&&s.after==='cancelled'&&s.reloaded)&&
       report.images.length===2*count&&details.requests.filter(r=>r.name==='update_team_calendar_item'&&
         [200,204].includes(r.status)&&r.request).length===count){
      check.outcome='pass';
    }else if(details?.slots.some(s=>s.cancelRequest&&s.cancelRequest.status>=400)){
      check.outcome='fail';
    }
    report.stage=stage;
    report.ended=now();
    fs.writeFileSync(path.join(dir,'receipt.json'),JSON.stringify(report,null,2)+'\n');
  }
  return report;
}
module.exports=run;
module.exports.guard={configOK,validSpec};
if(require.main===module) run({receive:require('./review.cjs').receive}).then(result=>{
  console.log('Stage',result.stage,'cancellation',result.checks[label].outcome,'evidence',result.images.length);
  if(result.checks[label].outcome!=='pass')process.exitCode=1;
}).catch(()=>{console.log('TEST cancellation review stopped');process.exitCode=1});
