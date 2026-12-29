'use strict';
// PR 460 revision via preview-only draft 463. The caller provides one-use, operator-approved TEST logins in
// memory. Never read arbitrary target URLs or credentials from environment files.
const {isDeepStrictEqual} = require('node:util');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const origin = 'https://deploy-preview-463--revitalizedacademy.netlify.app';
const commit = '45b53b6d18472f5a797c3c2c696163ad5f8a4601';
const projectRef = 'ferlxtisjxdvkjkgkqiy';
const test = 'https://'+projectRef+'.supabase.co';
const zone = 'America/Chicago';
const rpc = test+'/rest/v1/rpc/';
const uuid = s => typeof s==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(s);
const synthetic = s => typeof s==='string' && /^[a-z0-9_.+-]+@example\.invalid$/.test(s);
const now = () => new Date().toISOString();
const ok = (value,reason) => { if(!value)throw Object.assign(Error('Acceptance condition failed'),{reason}); };
const why = e => e.reason || (e.name==='TimeoutError'?'TIMEOUT':'INCOMPLETE');
const readNames = new Set(['my_cycle_available','get_my_cycle_month','member_paid_access_allowed',
 'get_my_client_dashboard','get_my_client_progress','get_my_client_workout_progress','get_my_progress_measurement_fields',
 'get_my_weekly_progress_checkin','get_my_intake_body_measurements','get_my_staff_access','check_schedule_capacity',
 'staff_agreement_plans','get_my_staff_directory','list_vitality_assessment_reviews','member_recovery_status',
 'member_recovery_summary','production_client_enrollment_state','production_client_plan_options']);
const editNames = new Set(['set_my_cycle_day']);
const receiptCheck = (data) => data.commit===commit && data.projectRef===projectRef;
const configCheck = c => c.appOrigin===origin && c.supabaseUrl===test && c.projectRef===projectRef &&
 c.environment==='staging' && c.paymentMode==='synthetic' && /^sb_publishable_[A-Za-z0-9_-]+$/.test(c.supabaseKey);
async function run({receive,dir='elle-signed-in'}){
 fs.mkdirSync(dir,{recursive:true});
 ok(fs.readdirSync(dir).length===0,'USE_EMPTY_OUTPUT_DIRECTORY');
 const out={origin,commit,projectRef,started:now(),run:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT,
   checks:{D1:{status:'unproven'},D2:{status:'unproven'},D3:{status:'unproven'}},roles:{},requests:[],images:[]};
 const {D1,D2,D3}=out.checks;
 const write=()=>fs.writeFileSync(path.join(dir,'receipt.json'),JSON.stringify(out,null,2)+'\n');
 let browser,stage='deploy',targetContact,month;
 async function proof(){
   const r=await fetch(origin+'/round-d.json',{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
   out.requests.push({path:'/round-d.json',at:now(),status:r.status,request:r.headers.get('x-nf-request-id')});
   ok(r.ok&&r.headers.get('x-nf-request-id')&&receiptCheck(await r.json()),'UNVERIFIED_DEPLOY');
 }
 async function walk(role,spec){
   const coach=role==='coach', f=spec.fixture||{}, id=spec.users[role]?.id;
   const record=out.roles[role]={stage:'identity',started:now()};
   ok(uuid(id)&&typeof spec.codes?.[role]==='string','NO_APPROVED_SEAT');
   const context=await browser.newContext({viewport:coach?{width:1400,height:1080}:{width:390,height:844},
     timezoneId:zone,locale:'en-US',reducedMotion:'reduce',serviceWorkers:'block'});
   const page=await context.newPage();
   page.setDefaultTimeout(25000);
   await page.addInitScript(({origin,test})=>{
     window.addEventListener('DOMContentLoaded',()=>{
       const c=window.RVA_ENV;
       if(location.origin===origin&&c?.appOrigin===origin&&c.supabaseUrl===test&&
          c.environment==='staging'&&c.paymentMode==='synthetic'){
         window.__qa=window.supabase.createClient(test,c.supabaseKey,{auth:{autoRefreshToken:false,detectSessionInUrl:false}});
       }
     });
   },{origin,test});
   let permit;
   await context.route('**/*',async route=>{
     const req=route.request(),url=new URL(req.url()),method=req.method();
     if(url.origin===origin&&method==='GET'&&!url.pathname.startsWith('/.netlify/')&&!url.pathname.startsWith('/api/'))return route.continue();
     if(url.origin===test){
       if(method==='OPTIONS')return route.continue();
       if(['GET','HEAD'].includes(method)&&/^\/(?:auth\/v1\/user$|(?:rest|storage)\/v1\/)/.test(url.pathname))return route.continue();
       if(method==='POST'&&['/auth/v1/verify','/auth/v1/logout'].includes(url.pathname))return route.continue();
       if(method==='POST'&&url.href.startsWith(rpc)){
         const name=url.pathname.split('/').pop();
         if(readNames.has(name))return route.continue();
         let body;
         try{body=req.postDataJSON()}catch{}
         if(['member_health_questions','review_member_profile'].includes(name)&&body?.op==='summary')return route.continue();
         if(editNames.has(name)&&permit?.name===name&&!permit.used&&url.href===rpc+name&&isDeepStrictEqual(body,permit.body)){
           permit.used=true;
           return route.continue();
         }
         if(editNames.has(name))record.unexpectedWriteBlocked=true;
         if(/^[a-z_]+$/.test(name))record.blockedRequests=[...new Set([...(record.blockedRequests||[]),name])];
       }
     }
     return route.abort('blockedbyclient').catch(()=>{});
   });
   page.on('response',r=>{
     const u=new URL(r.url());
     if(u.origin!==test||r.request().method()==='OPTIONS')return;
     if(!/^\/(?:auth\/v1\/(?:verify|logout|user)|rest\/v1\/(?:admin_team_calendar|my_staff_permissions_view|rpc\/(?:get_my_staff_access|get_my_client_progress|.*cycle.*|.*calendar.*|member_paid_access_allowed|check_schedule_capacity)))$/.test(u.pathname))return;
     out.requests.push({role,path:u.pathname,status:r.status(),request:r.headers()['sb-request-id'],at:now()});
   });
   const shot=async (name,loc)=>{
     ok(new URL(page.url()).origin===origin && /^[\w-]+$/.test(name),'UNSAFE_CAPTURE');
     const file=name+'.png';
     const bytes=await loc.screenshot({path:path.join(dir,file),animations:'disabled',mask:[
       page.locator('input[type=password],#calendar-staff,#calendar-search,#calendar-contact,#calendar-reschedule-summary,#calendar-detail-title'),
       page.locator('dialog[open] .calendar-fields div').filter({has:page.locator('dt').filter({hasText:/^(Email|Coach or staff|Scheduling issue)$/})}).locator('dd')
     ]});
     out.images.push({file,role,at:now(),sha256:crypto.createHash('sha256').update(bytes).digest('hex')});
   };
   const submit=async(name,body,action)=>{
     ok(!permit&&editNames.has(name)&&role==='female'&&body.p_expected_contact_id===spec.users.female.contactId&&
       /^2026-11-(04|05|06|07|18)$/.test(body.p_day),'UNREVIEWED_WRITE');
     ok(await auth('identity'),'SESSION_CHANGED');
     permit={name,body,used:false};
     try{
       const [response]=await Promise.all([page.waitForResponse(r=>r.url()===rpc+name&&r.request().method()==='POST'),action()]);
       if(!response.ok()){
         const code=(await response.json().catch(()=>null))?.code;
         const detail=/^[A-Z0-9]{5,10}$/.test(code)?'_'+code:'';
         ok(false,name+'_HTTP_'+response.status()+detail);
       }
       ok(permit.used,'REVIEW_NOT_MATCHED');
       return response.status()===204?null:await response.json();
     }finally{permit=null}
   };
   const auth=async (op,hash)=>page.evaluate(async({origin,test,projectRef,id,op,hash})=>{
     const c=window.RVA_ENV;
     if(location.origin!==origin||c?.appOrigin!==origin||c.projectRef!==projectRef||c.supabaseUrl!==test||
        c.environment!=='staging'||c.paymentMode!=='synthetic')return false;
     const sdk=window.supabase.createClient(test,c.supabaseKey,{auth:{autoRefreshToken:false,detectSessionInUrl:false}});
     if(op==='logout')return !(await sdk.auth.signOut({scope:'local'})).error;
     const {data,error}=op==='verify'?await sdk.auth.verifyOtp({token_hash:hash,type:'email'}):await sdk.auth.getUser();
     return !error&&data?.user?.id===id&&data.user.email.endsWith('@example.invalid');
   },{origin,test,projectRef,id,op,hash});
   async function denyRead(){
     if(!uuid(targetContact)||!month||!['male','coach'].includes(role))return;
     const denied=await page.evaluate(async({targetContact,month})=>{
       const c=window.RVA_ENV;
       const sdk=window.supabase.createClient(c.supabaseUrl,c.supabaseKey,{auth:{autoRefreshToken:false,detectSessionInUrl:false}});
       const r=await sdk.rpc('get_my_cycle_month',{p_expected_contact_id:targetContact,p_month:month});
       return r.status===403&&r.error?.code==='42501'&&r.data===null;
     },{targetContact,month});
     D3[role+'ReadDenied']=denied;
     ok(denied,'PRIVACY_NOT_CONFIRMED');
   }
   try{
     await proof();
     const r=await page.goto(origin+(coach?'/portal/':'/member/'),{waitUntil:'domcontentloaded'});
     ok(r?.ok()&&r.headers()['x-nf-request-id'],'UNVERIFIED_GATE');
     record.gate=r.headers()['x-nf-request-id'];
     await page.waitForFunction(()=>!!window.RVA_ENV&&typeof window.supabase?.createClient==='function');
     record.stage='verify';
     const [login,matched]=await Promise.all([page.waitForResponse(r=>r.url()===test+'/auth/v1/verify'&&r.request().method()==='POST'),auth('verify',spec.codes[role])]);
     ok(login.ok()&&matched&&await auth('identity'),'UNVERIFIED_SYNTHETIC_IDENTITY');
     record.signedIn=login.status();
     record.stage='denial';
     try{await denyRead()}catch(e){record.denialError=why(e)}
     if(!coach){
       const paid=await page.evaluate(async()=>{
         const c=window.RVA_ENV;
         const sdk=window.supabase.createClient(c.supabaseUrl,c.supabaseKey,{auth:{autoRefreshToken:false,detectSessionInUrl:false}});
         const r=await sdk.rpc('member_paid_access_allowed');
         return !r.error&&r.data===true;
       });
       record.paid=paid;
       ok(paid,'PAID_ACCESS_REQUIRED');
     }
     if(!coach){
       await cycle({page,role,f,record,submit,shot,D3,setOwner:(contact,first)=>{targetContact=contact;month=first},
         async verifyPrivacy(){
           // The other two sessions use new contexts. Exercise both denials
           // while the five private observations still exist on the server.
           D3.privacyStarted=now();
           await once('male',spec);
           await once('coach',spec);
           D3.privacyEnded=now();
           await page.bringToFront();
         }});
     }else{
       record.stage='calendar';
       const check=require('./elle-check.cjs');
       out.calendar=await check({coach:page,origin,users:spec.users,
         shot:async(loc,name)=>{ok(await auth('identity'),'SESSION_CHANGED');return shot(name,loc)},
         note:(item,message)=>{(out.notes??=[]).push({item,message})}});
       D1.formChecked=out.calendar.D1;
       D2.formChecked=out.calendar.D2;
       D1.savedSeriesVerified=D2.savedSeriesVerified=out.calendar.seriesVerified;
     }
     record.stage='complete';
   }catch(e){record.error=why(e);record.line=e.stack?.match(/(?:elle-check|signed-walk)\.cjs:(\d+)/)?.[1]}
   finally{
     if(record.stage!=='identity'){
       try{record.signedOut=await auth('logout')}catch{record.signedOut=false}
     }
     await context.close();
     record.ended=now();
     write();
   }
 }
 async function once(role,spec){
   if(out.roles[role]||!spec.users[role])return;
   try{await walk(role,spec)}catch(e){out.roles[role].error=why(e)}
 }
 try{
   await proof();
   stage='runtime';
   const runtime=await fetch(origin+'/runtime-config.js',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
   ok(runtime.ok&&runtime.headers.get('x-nf-request-id'),'MISSING_RUNTIME');
   const config=JSON.parse((await runtime.text()).match(/^window.RVA_PUBLIC_CONFIG = (.*);/)[1]);
   ok(configCheck(config),'WRONG_TEST_RUNTIME');
   stage='approval';
   const spec=await receive(config.supabaseKey);
   ok(spec.fixture?.cycleReady===true && uuid(spec.users.female.contactId),'TEST_FIXTURE_REQUIRED');
   out.runner=process.env.GITHUB_SHA;
   D3.sameHousehold=false;
   const roles=['female','male','member','coach'].filter(role=>spec.users?.[role]&&spec.codes?.[role]);
   ok(roles.length&&new Set(roles.map(r=>spec.users[r].id)).size===roles.length,'DISTINCT_SYNTHETIC_SEATS_REQUIRED');
   await proof();
   stage='browser';
   const {chromium}=require('playwright');
   browser=await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE,
     env:{HOME:process.env.HOME,PATH:process.env.PATH,LANG:'en_US.UTF-8'}});
   for(const role of roles)await once(role,spec);
   await proof();
   const good=r=>out.roles[r]?.signedIn===200&&out.roles[r].signedOut&& !out.roles[r].unexpectedWriteBlocked;
   for(const item of [D1,D2])if(good('coach')&&item.formChecked&&item.savedSeriesVerified)item.status='done';
   if(good('female')&&good('male')&&good('coach')&&D3.fiveRemoved&&D3.savedAfterReload&&D3.corrected&&
      D3.privacyEnded&&D3.maleReadDenied&&D3.coachReadDenied&&D3.male?.every(r=>r.eligible===false&&r.hidden)&&D3.male.length===2)D3.status='done';
   // This readback does not attempt to create, send, move or cancel bookings.
   stage='complete';
 }catch(e){out.error=why(e)}
 finally{await browser?.close();out.ended=now();out.stage=stage;write()}
 return out;
}

async function cycle({page,role,f,record,submit,shot,D3,setOwner,verifyPrivacy}){
 const entries=D3[role]=[];
 const ready=role==='female'&&f.cycleReady===true;
 const days=[4,5,6,7,18];
 const ctl=key=>page.locator('[data-cycle="'+key+'"]');
 const tab=page.locator('[data-cycle-tab]');
 const card=page.locator('.rva-cycle');
 let first,contact;
 const day=n=>first.slice(0,8)+String(n).padStart(2,'0');
 const cell=n=>card.locator('[data-day="'+day(n)+'"]');
 const counts=async()=>[await card.locator('[data-day] .rva-cycle-period').count(),await card.locator('[data-day] .rva-cycle-ovulation').count()];
 const selected=new Map();
 const open=async(route,search=false)=>{
   record.stage=route;
   const url=origin+'/member/progress/'+(route==='progress'?'?section=program':'');
   const [res]=await Promise.all([
     page.waitForResponse(r=>r.url()===rpc+'my_cycle_available'&&r.request().method()==='POST'),
     page.url()===url?page.reload({waitUntil:'domcontentloaded'}):page.goto(url,{waitUntil:'domcontentloaded'})
   ]);
   ok(page.url()===url,'WRONG_MEMBER_PAGE');
   const actor=res.request().postDataJSON().p_expected_contact_id;
   ok(uuid(actor)&&(!contact||contact===actor),'SYNTHETIC_CONTACT_MISMATCH');
   contact=actor;
   const info=await res.json().catch(()=>null);
   const eligible=res.ok()?info:null;
   if(!res.ok())record.blocked='CYCLE_ELIGIBILITY_UNAVAILABLE';
   const evidence={route,eligibilityHTTP:res.status(),code:/^[A-Z0-9]{5,10}$/.test(info?.code)?info.code:null,eligible:typeof eligible==='boolean'?eligible:null};
   entries.push(evidence);
   if(eligible===true)await tab.waitFor();
   await page.locator('#progress-search-toggle').click();
   await page.locator('#progress-search-input').fill('cycle');
   const result=page.locator('#progress-search-results');
   if(eligible!==true){
     await result.locator('p').waitFor();
     evidence.hidden=(await tab.count())===0&&(await result.locator('button').count())===0;
     await shot(role+'-'+route+'-search',page.locator('#progress-search-panel'));
     return false;
   }
   const cycleResult=result.getByRole('button',{name:'Cycle',exact:true});
   await cycleResult.waitFor();
   evidence.searchAndTab=true;
   if(!ready)return false;
   if(search)await cycleResult.click();
   else{await page.locator('#progress-search-toggle').click();await tab.click()}
   await card.locator('[data-day]').first().waitFor();
   const [response]=await Promise.all([
     page.waitForResponse(r=>r.url()===rpc+'get_my_cycle_month'&&r.request().method()==='POST'),
     ctl('previous').click()
   ]);
   const body=response.request().postDataJSON();
   ok(response.ok()&&body.p_expected_contact_id===contact&&/^\d{4}-\d{2}-01$/.test(body.p_month)&&
      (!first||first===body.p_month),'WRONG_MONTH_OR_CONTACT');
   first=body.p_month;
   D3.month=first;
   await cell(4).waitFor();
   setOwner(contact,first);
   return true;
 };
 const values=async n=>{
   await cell(n).click();
   return [await ctl('period').isChecked(),await ctl('ovulation').isChecked()];
 };
 const change=async (n,p,o)=>{
   const previous=await values(n);
   ok(isDeepStrictEqual(previous,selected.get(n)||[false,false]),'PREEXISTING_OR_CHANGED');
   await ctl('period').setChecked(p);
   await ctl('ovulation').setChecked(o);
   const result=await submit('set_my_cycle_day',{p_expected_contact_id:contact,p_day:day(n),p_period:p,p_ovulation:o},()=>ctl('save').click());
   ok(result===true,'UNCONFIRMED_SAVE');
   if(p||o)selected.set(n,[p,o]);else selected.delete(n);
   await card.getByText(p||o?'Entry saved.':'Entry removed.',{exact:true}).waitFor();
 };
 const found=await open('progress');
 if(!found){
   await open('biometrics');
   if(role==='male')ok(entries.every(e=>e.eligible===false&&e.hidden),'PARTNER_NEGATIVE_UNCONFIRMED');
   else if(role==='female'&&!record.blocked)record.blocked='ELIGIBILITY_OR_SETUP_REQUIRED';
   return;
 }
 ok(isDeepStrictEqual(await counts(),[0,0]),'REQUIRES_EMPTY_SYNTHETIC_MONTH');
 try{
   record.stage='log';
   for(const n of days)await change(n,n!==18,n===18);
   ok(await open('progress'),'RELOAD_FAILED');
   ok(isDeepStrictEqual(await counts(),[4,1]),'RELOAD_COUNTS_CHANGED');
   for(const n of days)ok(isDeepStrictEqual(await values(n),selected.get(n)),'MARKERS_CHANGED');
   D3.savedAfterReload=true;
   await shot('female-progress-saved',card);
   ok(await open('biometrics',true),'BIOMETRICS_FAILED');
   ok(isDeepStrictEqual(await counts(),[4,1]),'BIOMETRICS_MISMATCH');
   await shot('female-biometrics-saved',card);
   await change(18,true,false);
   ok(await open('progress'),'CORRECTION_RELOAD_FAILED');
   ok(isDeepStrictEqual(await values(18),[true,false]),'CORRECTION_MISSING');
   D3.corrected=true;
   await shot('female-progress-corrected',card);
   await verifyPrivacy();
 }finally{
   if(selected.size){
     record.stage='remove';
     // Switching contexts can hide Cycle when the tab loses visibility.
     if(D3.privacyStarted||!await card.isVisible())ok(await open('progress'),'CLEANUP_PAGE_FAILED');
     for(const n of [...selected.keys()]){
       try{await change(n,false,false)}catch(e){record.cleanupError=why(e)}
     }
     record.remaining=selected.size;
   }
 }
 ok(await open('biometrics',true)&&selected.size===0&&isDeepStrictEqual(await counts(),[0,0]),'CLEANUP_UNCONFIRMED');
 D3.fiveRemoved=true;
 await shot('female-biometrics-cleared',card);
}


run({receive:require('./review-input.cjs').receive}).then(out=>{
  console.log('Stage',out.stage,'roles',Object.keys(out.roles),'evidence',out.images.length);
  for(const [item,v] of Object.entries(out.checks)) console.log(item,v.status);
  if(out.stage!=='complete'||!Object.values(out.checks).every(c=>c.status==='done'))process.exitCode=1;
}).catch(()=>{console.log('TEST review stopped');process.exitCode=1});
