'use strict';
// Read-only acceptance on the deployed draft. Only the TEST sign-in and
// session-local sign-out are allowed outside the reviewed application reads.
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const assert=require('node:assert/strict');
const {configOK}=require('./booking.cjs').guard;
const {staffEditor,staffPricing,memberPricing,workouts,reason,uuid,synthetic,need}=require('./remaining-checks.cjs');
const origin='https://deploy-preview-459--revitalizedacademy.netlify.app';
const projectRef='ferlxtisjxdvkjkgkqiy';
const commit='dc2b6eada6f3732f6ecbb18008d074aeea2dbd91';
const test='https://'+projectRef+'.supabase.co';
const reads=new Set(['get_my_staff_access','get_my_staff_directory','staff_agreement_plans',
  'list_vitality_assessment_reviews','member_recovery_status','member_recovery_summary',
  'production_client_enrollment_state','production_client_plan_options','preview_enrollment_plans',
  'get_my_client_workouts','get_my_client_workout_detail','member_paid_access_allowed',
  'get_my_client_dashboard','get_my_member_billing','my_program_packages']);
const tables=new Set(['contacts','client_access','client_memberships','my_staff_permissions_view',
  'program_catalog','admin_billing_overview','billing_plans','membership_subscriptions','admin_people_directory']);
// The staging builder transforms only the onboarding profile reminder among these files.
const assets={
  "/portal/portal-programs.js": "d3875ab2bb5a3fbe10b05b9c94e61f8cb4eb5504b8556d6abeba80d874d03344",
  "/portal/portal-client-lifecycle.js": "9a34b035cf3090fe3779c4de282527f28fd4d41044c47b4db6b29a6d5c3724b3",
  "/portal/portal-client-foundation.js": "f12e3b2ab81fc9f1797e78f6ab41a252246d65f520d26f547f4fe682ce2d566d",
  "/portal/portal-client-billing.js": "b4182ceae099ae79fd13722ab370edaf3ff0e7be004ac9d04b5065c33865f40e",
  "/portal/portal-billing.js": "65aa2f783ff6000ccf421a22888c5769b48df3a4a3ffb518ed9a388e58eab6bf",
  "/js/foundations-pricing.js": "c4e21985c84d05eff859f53b45b61fdc6b555623d53587d5d83ce562925c7f00",
  "/member/billing.js": "349db44a2129aea0e34969b1ce938e683a15d691402b958c1f384c8251fc36e3",
  "/member/workouts/client-workouts.js": "282c83ae98839c300b757125a3261573987b9db4174034995c555823fae57165",
  "/member/workouts/route.js": "24974c2e64438fa8b0d34cd421b5c121c95f2a1989164ed8b77e85b22cda4c39",
  "/member/onboarding/onboarding.js": "e5841548478ade48066d02df3fedeb745df14db6f52fd148b20c5d1a5c9f06bd"
};
const now=()=>new Date().toISOString();
const names=['staff-editor','private-pricing','workouts'];
const permittedSeats=s=>s.fixture?.only==='staff-editor'?['owner']:
  s.fixture?.only==='workouts'?['member']:['owner','member',...(s?.users?.pricing?['pricing']:[])];
function validate(s){
  const f=s.fixture;
  assert(s?.origin===origin&&s.revision===commit&&s.projectRef===projectRef);
  assert(f?.isolatedMail===true&&f.scope==='remaining');
  if(f.only!==undefined)assert(names.includes(f.only));
  const seats=permittedSeats(s);
  assert(seats.length===Object.keys(s.users).length&&seats.length===new Set(seats.map(k=>s.users[k]?.id)).size);
  assert(seats.every(k=>uuid(s.users[k]?.id)&&/^[a-f0-9]{32,128}$/.test(s.codes[k])));
  for(const person of [f.contact,f.picker])if(person)assert(uuid(person.id)&&synthetic(person.email));
  if(f.workoutIds)assert(Array.isArray(f.workoutIds)&&f.workoutIds.length<=24&&f.workoutIds.every(uuid));
}
async function run({receive,dir='walk-459'}){
  fs.mkdirSync(dir,{recursive:true});
  assert.equal(fs.readdirSync(dir).length,0);
  const out={origin,projectRef,commit,started:now(),workflow:process.env.GITHUB_RUN_ID,
    run:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT,scope:'remaining',
    roles:{},checks:Object.fromEntries(names.map(n=>[n,{outcome:'BLOCKED',parts:{}}])),requests:[],images:[]};
  out.assets={};
  const write=()=>fs.writeFileSync(path.join(dir,'receipt.json'),JSON.stringify(out,null,2)+'\n');
  async function load(file){
    const r=await fetch(origin+file,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
    const request=r.headers.get('x-nf-request-id');
    out.requests.push({path:file,status:r.status,request,at:now()});
    assert(r.ok&&request);
    return r;
  }
  async function verify(){
    const r=await load('/dec26.json');
    assert.deepEqual(await r.json(),{commit,projectRef});
    return r.headers.get('x-nf-request-id');
  }
  let stage='deployment',browser;
  async function visit(role,spec){
    const owner=role==='owner', id=spec.users[role].id, f=spec.fixture;
    const pricing=role===(spec.users.pricing?'pricing':'member');
    const gate=owner?'/portal/':'/member/workouts/';
    const record=out.roles[role]={started:now(),stage:'gate',blockedReads:[]};
    const context=await browser.newContext({viewport:owner?{width:1440,height:1100}:{width:390,height:844},
      locale:'en-US',timezoneId:'America/Chicago',serviceWorkers:'block',reducedMotion:'reduce'});
    let attempted=false,activePart='login';
    await context.route('**/*',route=>{
      const req=route.request(),u=new URL(req.url()),method=req.method();
      const read=['GET','HEAD'].includes(method);
      if(u.origin===origin&&read&&!/^\/(?:api|\.netlify)\//.test(u.pathname))return route.continue();
      if(u.origin===test){
        if(method==='OPTIONS')return route.continue();
        if(read&&/^\/(?:auth\/v1\/user$|(?:rest|storage)\/v1\/)/.test(u.pathname))return route.continue();
        if(method==='POST'){
          if(['/auth/v1/verify','/auth/v1/logout'].includes(u.pathname))return route.continue();
          const rpc=u.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/)?.[1];
          if(reads.has(rpc))return route.continue();
          // This page can claim an enrollment. Only operator-cleared, already
          // linked accounts with no outstanding claim may load its context.
          if(pricing&&f.onboardingReady===true&&rpc==='my_onboarding_context')return route.continue();
          if(rpc&&!record.blockedReads.includes(rpc))record.blockedReads.push(rpc);
        }
      }
      return route.abort('blockedbyclient').catch(()=>{});
    });
    const page=await context.newPage();
    page.setDefaultTimeout(13500);
    page.setDefaultNavigationTimeout(35000);
    page.on('response',r=>{
      const u=new URL(r.url());
      if(r.request().method()==='OPTIONS')return;
      const rpc=u.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/)?.[1];
      const table=u.pathname.split('/').at(-1);
      if(u.origin===test&&(tables.has(table)||reads.has(rpc)||rpc==='my_onboarding_context'||
          /^\/auth\/v1\/(?:verify|logout|user)$/.test(u.pathname))||
          u.origin===origin&&r.request().isNavigationRequest()&&/^\/(?:portal|member)(?:\/[a-z-]+)?\/$/.test(u.pathname)){
        out.requests.push({role,part:activePart,path:u.pathname,status:r.status(),
          request:r.headers()[u.origin===test?'sb-request-id':'x-nf-request-id'],at:now()});
      }
    });
    const navigate=async route=>{
      assert(/^\/(?:portal\/(?:#(?:programs|people|billing))?|member\/(?:workouts|onboarding|account)\/(?:#billing)?)$/.test(route));
      const r=await page.goto(origin+route,{waitUntil:'domcontentloaded'});
      need(new URL(page.url()).origin===origin,'ORIGIN_CHANGED');
      if(r)need(r.headers()['x-nf-request-id'],'NO_NETLIFY_REQUEST');
      return r;
    };
    const auth=(mode,code)=>page.evaluate(async({mode,code,origin,id,test,projectRef})=>{
      const c=window.RVA_ENV;
      if(location.origin!==origin||c?.appOrigin!==origin||c?.supabaseUrl!==test||c?.projectRef!==projectRef||
        c?.environment!=='staging'||c?.paymentMode!=='synthetic')return false;
      const sdk=window.supabase.createClient(test,c.supabaseKey,{auth:{autoRefreshToken:false,detectSessionInUrl:false}});
      if(mode==='logout')return !(await sdk.auth.signOut({scope:'local'})).error;
      const {data,error}=mode==='verify'?await sdk.auth.verifyOtp({type:'email',token_hash:code}):await sdk.auth.getUser();
      return !error&&data.user?.id===id&&data.user.email?.endsWith('@example.invalid');
    },{mode,code,origin,id,test,projectRef});
    const ready=()=>page.waitForFunction(()=>!!window.RVA_ENV&&typeof window.supabase?.createClient==='function');
    const shot=async(name,loc)=>{
      assert(/^[a-z0-9-]+$/.test(name)&&new URL(page.url()).origin===origin);
      await page.locator('.rva-dashboard-splash:visible').first().waitFor({state:'hidden'});
      assert.equal(await page.locator('input[type=password]:visible').count(),0);
      const file=name+'.png';
      assert(!fs.existsSync(path.join(dir,file)));
      const buffer=await loc.screenshot({path:path.join(dir,file),animations:'disabled',mask:[
        page.locator('input[type=email],#account-email,#contact-email,#client-assigned-coach,#people-search-input,.billing-subscription-person'),
        page.locator('#lifecycle-state > div').filter({has:page.locator('dt').filter({hasText:'Recipient'})}).locator('dd')
      ]});
      out.images.push({file,name:file,role,part:activePart,at:now(),sha256:createHash('sha256').update(buffer).digest('hex')});
    };
    const check=async(label,key,fn)=>{
      activePart=key;
      const part=out.checks[label].parts[key]={role,started:now(),outcome:'BLOCKED',details:{}};
      try{
        await verify();
        await fn(part.details);
        part.outcome='PASS';
      }catch(e){
        part.reason=reason(e);
        if(e.mismatch)part.outcome='FAIL';
      }finally{part.ended=now();write()}
    };
    try{
      const entrance=await navigate(gate);
      record.gate=entrance?.headers()['x-nf-request-id'];
      need(entrance?.ok()&&record.gate,'PREVIEW_GATE_FAILED');
      await ready();
      attempted=true;
      record.stage='sign-in';
      const [r,match]=await Promise.all([
        page.waitForResponse(r=>r.url()===test+'/auth/v1/verify'&&r.request().method()==='POST'),
        auth('verify',spec.codes[role])
      ]);
      record.signedIn=r.status();
      record.matched=match&&await auth('identity');
      need(r.ok()&&record.matched,'IDENTITY_UNCONFIRMED');
      record.at=now();
      const env={page,record,check,shot,f,id,navigate,auth,ready,test,origin};
      if(owner){
        record.stage='staff';
        if(out.checks['staff-editor'])await staffEditor(env);
        if(out.checks['private-pricing'])await staffPricing(env);
      }
      if(pricing&&out.checks['private-pricing']){
        record.stage='member-pricing';
        await memberPricing(env);
      }
      if(role==='member'&&out.checks.workouts){
        record.stage='workouts';
        await workouts(env);
      }
      record.stage='complete';
    }catch(e){record.reason=reason(e)}
    finally{
      activePart='logout';
      if(attempted){
        try{
          if(!await page.evaluate(()=>!!window.supabase?.createClient).catch(()=>false)){
            await navigate(gate);
            await ready();
          }
          record.signedOut=await auth('logout');
        }catch{record.signedOut=false}
      }
      record.ended=now();
      await context.close().catch(()=>{});
      write();
    }
  }
  try{
    out.before=await verify();
    stage='runtime';
    const runtime=await load('/runtime-config.js');
    const config=JSON.parse((await runtime.text()).match(/^window.RVA_PUBLIC_CONFIG = (.*);/)[1]);
    assert(configOK(config));
    stage='approval';
    const spec=await receive(config.supabaseKey);
    validate(spec);
    if(spec.fixture.only){
      out.only=spec.fixture.only;
      out.checks={[out.only]:out.checks[out.only]};
    }
    out.authorized=await verify();
    out.mailIsolationConfirmedByOperator=true;
    stage='browser';
    browser=await require('playwright').chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE,
      env:{HOME:process.env.HOME,PATH:process.env.PATH,LANG:'en_US.UTF-8'}});
    for(const role of permittedSeats(spec))await visit(role,spec);
    stage='assets';
    await Promise.all(Object.entries(assets).map(async([file,expected])=>{
      const entry=out.assets[file]={expected,matched:false};
      try{
        const response=await load(file);
        entry.sha256=createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex');
        entry.matched=entry.sha256===expected;
      }catch{entry.unavailable=true}
    }));
    out.after=await verify();
    for(const [name,check] of Object.entries(out.checks)){
      const required=name==='private-pricing'?['owner',spec.users.pricing?'pricing':'member']:[name==='workouts'?'member':'owner'];
      const parts=Object.values(check.parts);
      const complete=required.every(role=>out.roles[role]?.matched&&out.roles[role].signedOut&&out.roles[role].stage==='complete'&&
        parts.some(p=>p.role===role));
      const relevant=name==='workouts'?Object.keys(assets).filter(k=>k.includes('/workouts/')):
        name==='staff-editor'?['/portal/portal-programs.js','/js/foundations-pricing.js']:
        Object.keys(assets).filter(k=>!k.includes('/workouts/')&&!k.includes('/portal-programs.'));
      check.unverifiedFiles=relevant.filter(k=>!out.assets[k].matched);
      if(parts.some(p=>p.outcome==='FAIL'))check.outcome='FAIL';
      else if(complete&&!check.unverifiedFiles.length&&parts.every(p=>p.outcome==='PASS'))check.outcome='PASS';
      check.status=check.outcome;
    }
    stage='complete';
  }catch(e){out.error=reason(e)}
  finally{await browser?.close().catch(()=>{});out.ended=now();out.stage=stage;write()}
  return out;
}
module.exports=run;
module.exports.guard={validate};
if(require.main===module)run({receive:require('./review.cjs').receive}).then(out=>{
  console.log('Stage',out.stage,'images',out.images.length);
  for(const [name,check] of Object.entries(out.checks))console.log(name,check.outcome);
  if(out.stage!=='complete'||!Object.values(out.roles).every(r=>r.matched&&r.signedOut))process.exitCode=1;
}).catch(()=>{console.log('Hosted TEST review stopped');process.exitCode=1});
