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
const editNames = new Set(['schedule_calendar_appointment','reschedule_calendar_item','update_team_calendar_item','set_my_cycle_day']);
const receiptCheck = (data) => data.commit===commit && data.projectRef===projectRef;
const configCheck = c => c.appOrigin===origin && c.supabaseUrl===test && c.projectRef===projectRef &&
 c.environment==='staging' && c.paymentMode==='synthetic' && /^sb_publishable_[A-Za-z0-9_-]+$/.test(c.supabaseKey);
const canBook = (f,actor) => f?.calendarReady===true && f.isolatedMail===true && uuid(f.contact?.id) &&
 synthetic(f.contact?.email) && f.contact.email!==copy && (!f.staffId || uuid(f.staffId)&&f.staffId===actor);
const patterns = {
 monthly:['2028-01-31','2028-02-29','2028-03-31','2028-04-30'],
 daily:['2028-05-10','2028-05-11','2028-05-12'],
 weekly:['2028-06-07','2028-06-14','2028-06-21'],
 biweekly:['2028-07-05','2028-07-19','2028-08-02']
};
const copy='rva-460-partner@example.invalid';
const expected = (frequency,n,moved=false) => {
 const firstMoved=moved&&frequency==='monthly'&&n===0;
 return firstMoved ? '2028-02-01T10:30' : patterns[frequency][n]+'T09:00';
};
const chicago = stamp => new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(stamp)).replace(' ','T');
const fullSeries = (rows,first,freq) => uuid(first)&&patterns[freq]?.length>0&&
 Array.isArray(rows)&&rows.length===patterns[freq].length&&rows[0].item_id===first&&
 new Set(rows.map(r=>r.item_id)).size===rows.length&&rows.every((row,i)=>
   uuid(row.item_id)&&uuid(row.series_id)&&row.series_id===rows[0].series_id&&row.frequency===freq&&
   row.occurrence_number===i+1&&row.occurrence_count===rows.length);
const checksComplete = D2 => D2.countLimits===true&&D2.siblingsUnchanged===true&&
 Object.keys(patterns).every(k=>D2[k]?.cancelled===patterns[k].length&&
   D2[k].reloadVerified===true&&!D2[k].error&&!D2[k].cleanupError);

async function run({receive,dir='walk-460'}){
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
     ok(!permit&&editNames.has(name),'UNREVIEWED_WRITE');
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
       await calendar({page,id,f,record,submit,shot,D1,D2});
     }
     record.stage='complete';
   }catch(e){record.error=why(e)}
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
   if(spec.fixture?.calendarOnly===true){
     out.scope='D1-D2';
     ok(Object.keys(spec.users).length===1&&spec.users.coach,'COACH_ONLY');
     D3.skipped=true;
   }else D3.sameHousehold=spec.fixture?.sameHousehold===true;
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
   if(good('coach')&&checksComplete(D2))D2.status='done';
   D1.browserChecksPassed=Boolean(good('coach')&&D1.malformedRejected&&D1.duplicateRejected&&
     D1.blankValid&&D1.blankAccepted&&D1.persistedAfterReload&&D1.persistedAfterMove);
   if(good('female')&&good('male')&&good('coach')&&D3.fiveRemoved&&D3.savedAfterReload&&D3.corrected&&
      D3.sameHousehold&&D3.privacyEnded&&D3.maleReadDenied&&D3.coachReadDenied&&D3.male?.every(r=>r.eligible===false&&r.hidden)&&D3.male.length===2)D3.status='done';
   // Even a successful D1 UI walkthrough needs independent TEST queue receipts.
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

async function calendar({page,id,f,record,submit,shot,D1,D2}){
 const field=k=>page.locator('#calendar-'+k);
 const button=(root,name)=>root.getByRole('button',{name,exact:true});
 const staff=id, write=canBook(f,id);
 const url=origin+'/portal/#calendar';
 const panel=page.locator('#team-calendar-panel');
 const primary=write?f.contact.email:'rva-460-member@example.invalid';
 const contact=write?f.contact.id:null;
 const goto=async()=>{
   if(page.url()===url)await page.reload({waitUntil:'domcontentloaded'});
   else if(!await page.goto(url,{waitUntil:'domcontentloaded'}))await page.reload({waitUntil:'domcontentloaded'});
   await page.locator('#portal-view.ra-shell-ready:not(.hidden)').waitFor();
   await panel.waitFor();
   await field('create').waitFor();
   await page.waitForFunction(id=>window.RA_PORTAL?.currentStaffRole?.()==='coach'&&
     window.RA_PORTAL.currentUserId()===id&&window.RA_PORTAL.hasPermission('crm.manage')===true&&
     window.RA_PORTAL.staffDirectory().some(s=>s.user_id===id&&s.role==='coach'),id);
 };
 const at=async stamp=>page.evaluate(value=>new Date(value).toISOString(),stamp);
 const times=async stamp=>{
   const start=await at(stamp);
   return {p_start:start,p_end:new Date(Date.parse(start)+3600000).toISOString(),p_zone:zone};
 };
 const setStart=async stamp=>{
   await field('start').fill(stamp);
   await field('start').press('Tab');
   const values=await times(stamp);
   ok(await at(await field('end').inputValue())===values.p_end,'WRONG_END_TIME');
   return values;
 };
 const configure=async freq=>{
   const dates=patterns[freq];
   const t=await setStart(expected(freq,0));
   await field('frequency').selectOption(freq);
   if(freq==='monthly'){
     await field('ends').selectOption('count');
     for(const k of [1,53]){
       await field('count').fill(String(k));
       ok(!await field('count').evaluate(el=>el.checkValidity()),'COUNT_BOUNDS');
     }
     D2.countLimits=true;
     await field('count').fill('4');
     await field('count').press('Tab');
   }else{
     await field('ends').selectOption('until');
     await field('until').fill(dates.at(-1));
     await field('until').press('Tab');
   }
   await field('book').filter({hasText:'Save '+dates.length+' appointments'}).waitFor();
   const second=freq==='weekly'?null:copy;
   await field('secondary-email').fill(second||'');
   return {...t,p_secondary_email:second,p_staff_id:staff,p_type:'consultation',p_format:'Phone',p_location_url:null,
      p_contact_id:contact,p_first:null,p_last:null,p_email:null,p_frequency:freq,
      p_count:freq==='monthly'?4:null,p_until:freq==='monthly'?null:dates.at(-1)};
 };
 const open=async()=>{
   await field('create').click();
   await field('booking-type').selectOption('consultation');
   await field('staff').selectOption(staff);
   await field('format').selectOption('Phone');
   if(write){
     await field('person-mode').selectOption('existing');
     await field('search').fill(primary);
     await field('contact').selectOption(contact);
     ok(await field('contact').evaluate(el=>el.selectedOptions[0]?.dataset.email)===primary,'WRONG_CONTACT');
   }else{
     await field('person-mode').selectOption('lead');
     await field('first').fill('TEST');
     await field('last').fill('Review');
     await field('email').fill(primary);
   }
 };
 record.stage='coach';
 await goto();
 D1.signedInCoach=D2.signedInCoach=true;
 const seen=async fields=>page.evaluate(async cols=>{
   const r=await window.RA_PORTAL.authClient.from('admin_team_calendar').select(cols).limit(0);
   return {fields:cols,status:r.status,code:r.error?.code??null};
 },fields);
 D1.schema=await seen('secondary_email');
 D2.schema=await seen('series_id,frequency,occurrence_number,occurrence_count');
 D2.summaries={};
 try{
 await open();
 record.stage='email-validation';
 await configure('monthly');
 await field('secondary-email').fill('malformed');
 ok(!await field('secondary-email').evaluate(el=>el.checkValidity()),'MALFORMED_ACCEPTED');
 D1.malformedRejected=true;
 await field('secondary-email').fill(primary);
 await field('book').click();
 await field('booking-status').filter({hasText:'The second email must be different from the first.'}).waitFor();
 D1.duplicateRejected=true;
 await shot('coach-duplicate',field('booking'));
 }catch(e){D1.validationError=why(e)}
 finally{if(await field('close').isVisible())await field('close').click()}
 D2.formPatterns=[];
 for(const freq of Object.keys(patterns)){
   record.stage=freq+' form';
   await open();
   await configure(freq);
   D2.formPatterns.push(freq);
   D2.summaries[freq]=await field('repeat-note').innerText();
   if(freq==='weekly')D1.blankValid=await field('secondary-email').evaluate(el=>el.value===''&&el.checkValidity());
   await shot('coach-'+freq+'-form',field('booking'));
   await field('close').click();
 }
 if(!write||D1.schema.status!==200||D2.schema.status!==200){
   record.blocked='ISOLATED_MAIL_AND_MIGRATED_CALENDAR_REQUIRED';
   return;
 }
 // This section is reachable only for an existing approved synthetic contact and
 // an operator-verified isolated queue. Never create a new contact in TEST.
 const series=async(first,freq,moved=false,cleanup=false)=>{
   const rows=await page.evaluate(async({first,staff,contact,primary})=>{
     const scoped=()=>window.RA_PORTAL.authClient.from('admin_team_calendar')
       .select('item_id,series_id,frequency,occurrence_number,occurrence_count,status,scheduled_start,scheduled_end,secondary_email')
       .eq('item_type','journey_appointment').eq('appointment_type','consultation')
       .eq('staff_user_id',staff).eq('contact_id',contact).eq('email',primary);
     const one=await scoped().eq('item_id',first).single();
     if(one.error||!one.data?.series_id)return null;
     const all=await scoped().eq('series_id',one.data.series_id).order('occurrence_number');
     return all.error?null:all.data;
   },{first,staff,contact,primary});
   ok(fullSeries(rows,first,freq),'SERIES_MISMATCH');
   for(const [i,row] of rows.entries()){
     if(!cleanup){
       ok(row.status==='scheduled'&&chicago(row.scheduled_start)===expected(freq,i,moved),'INCORRECT_APPOINTMENT_TIME');
       ok(Date.parse(row.scheduled_end)-Date.parse(row.scheduled_start)===3600000,'INCORRECT_DURATION');
       ok(row.secondary_email===(freq==='weekly'?null:copy),'INCORRECT_SECOND_ADDRESS');
     }
   }
   return rows;
 };
 let cleanupDenied=false;
 const show=async(row,name)=>{
   record.atStep='filter '+name;
   const day=chicago(row.scheduled_start).slice(0,10);
   // Old cancelled fixtures can share the same time and recipient. Only open
   // a scheduled occurrence after the live calendar returned the exact ID.
   await field('staff-filter').selectOption(staff);
   await field('type-filter').selectOption('consultation');
   await field('status-filter').selectOption('scheduled');
   const midnight=await at(day+'T00:00');
   const [result]=await Promise.all([
     page.waitForResponse(r=>{
       if(r.request().method()!=='GET'||!r.url().startsWith(test+'/rest/v1/admin_team_calendar?'))return false;
       const q=new URL(r.url()).searchParams;
       return q.get('status')==='eq.scheduled'&&q.get('staff_user_id')==='eq.'+staff&&
         q.get('appointment_type')==='eq.consultation'&&q.getAll('scheduled_start').includes('gte.'+midnight);
     }),
     field('date').fill(day)
   ]);
   ok(result.ok()&&(await result.json()).some(r=>r.item_id===row.item_id&&r.contact_id===contact&&
     r.email===primary&&r.secondary_email===row.secondary_email),'MISSING_SCHEDULED_CARD');
   record.atStep='card '+name;
   const card=page.locator('.team-calendar-item').filter({hasText:row.occurrence_number+' of '+row.occurrence_count})
     .filter({has:page.locator('.team-calendar-state').filter({hasText:/^Scheduled/})});
   const target=row.secondary_email?card.filter({hasText:copy}).filter({hasText:primary}):card;
   await target.locator('.team-calendar-person button').click();
   const details=page.locator('dialog[open]').filter({has:field('detail-title')});
   record.atStep='dialog '+name;
   await details.waitFor();
   const labels=await details.locator('dd').allTextContents();
   ok(labels.includes(primary)&&labels.includes(copy)===Boolean(row.secondary_email)&&
     labels.some(s=>s.includes(row.occurrence_number+' of '+row.occurrence_count)),'SAVED_ADDRESSES_NOT_SHOWN');
   await shot(name,details);
   return details;
 };
 const cancel=async (first,freq,entry)=>{
   const rows=await series(first,freq,false,true);
   for(const row of rows){
     if(cleanupDenied)break;
     if(row.status!=='scheduled')continue;
     const body={p_item_type:'journey_appointment',p_item_id:row.item_id,p_status:'cancelled',p_reason:'Remove synthetic 460 review fixture'};
     try{
       await submit('update_team_calendar_item',body,()=>page.evaluate(async args=>{
         await window.RA_PORTAL.authClient.rpc('update_team_calendar_item',args);
       },body));
     }catch(e){
       // No duplicate cancellation. A scoped readback below covers every row.
       (entry.cancelErrors??=[]).push({number:row.occurrence_number,error:why(e)});
       // Do not keep attempting a status RPC after a permission denial.
       // Verify every affected series against TEST separately before grading.
       if(/^update_team_calendar_item_HTTP_403/.test(why(e)))cleanupDenied=true;
       if(record.unexpectedWriteBlocked||why(e)==='SESSION_CHANGED'||cleanupDenied)break;
     }
   }
   entry.cancelled=(await series(first,freq,false,true)).filter(r=>r.status==='cancelled').length;
   if(cleanupDenied&&entry.cancelled!==rows.length){
     entry.requiresOperatorCleanup=true;
     return;
   }
   ok(rows.length===entry.cancelled,'CANCELLATION_UNCONFIRMED');
 };
 for(const freq of Object.keys(patterns)){
   record.stage=freq+' booking';
   const entry=D2[freq]={};
   let first;
   try{
     await goto();
     await open();
     const args=await configure(freq);
     record.atStep='save '+freq;
     first=await submit('schedule_calendar_appointment',args,()=>field('book').click());
     ok(uuid(first),'MISSING_BOOKING_ID');
     entry.firstBooking=first;
     await field('booking').waitFor({state:'hidden'});
     await goto();
     record.atStep='read '+freq;
     const rows=await series(first,freq);
     entry.starts=rows.map(r=>chicago(r.scheduled_start));
     const dialog=await show(rows[0],freq==='monthly'?'coach-saved-after-reload':'coach-'+freq+'-after-reload');
     entry.reloadVerified=true;
     if(freq==='weekly')D1.blankAccepted=true;
     if(freq==='monthly'){
       record.stage='single move';
       D1.persistedAfterReload=true;
       record.atStep='move';
       await button(dialog,'Reschedule').click();
       await field('reschedule-summary').filter({hasText:'Only this appointment will change.'}).waitFor();
       ok(await field('secondary-email').inputValue()===copy,'MOVE_ADDRESS_LOST');
       const move={...await setStart(expected(freq,0,true)),p_secondary_email:copy,p_item_type:'journey_appointment',
         p_item_id:first,p_expected_start:rows[0].scheduled_start};
       await shot('coach-single-move',field('booking'));
       await submit('reschedule_calendar_item',move,()=>field('book').click());
       await field('booking').waitFor({state:'hidden'});
       await goto();
       const after=await series(first,freq,true);
       ok(isDeepStrictEqual(after.slice(1),rows.slice(1)),'SIBLING_WAS_CHANGED');
       entry.after=after.map(r=>chicago(r.scheduled_start));
       D2.siblingsUnchanged=true;
       const moved=await show(after[0],'coach-moved-after-reload');
       await button(moved,'Close').click();
       D1.persistedAfterMove=true;
       const sibling=await show(after[1],'coach-unchanged-after-move');
       await button(sibling,'Close').click();
     }else await button(dialog,'Close').click();
   }catch(e){entry.error=why(e);entry.failedStep=record.atStep}
   finally{
     if(uuid(first)){
       try{await cancel(first,freq,entry)}catch(e){entry.cleanupError=why(e)}
     }
   }
   if(entry.error||entry.cleanupError||record.unexpectedWriteBlocked)break;
 }
 D2.browserChecksPassed=Boolean(D2.countLimits&&D2.siblingsUnchanged&&!record.unexpectedWriteBlocked&&
   Object.keys(patterns).every(k=>D2[k]?.reloadVerified&&!D2[k].error&&!D2[k].cleanupError));
 D1.requiresIsolatedQueueReceipt=true;
}
module.exports=run;
module.exports.guard={canBook,receiptCheck,configCheck,chicago,patterns,expected,fullSeries,checksComplete};
if (require.main===module) run({receive:require('./review.cjs').receive}).then(out=>{
  console.log('Stage',out.stage,'roles',Object.keys(out.roles),'evidence',out.images.length);
  for(const [item,v] of Object.entries(out.checks)) console.log(item,v.status);
  if(out.stage!=='complete'||!(out.scope==='D1-D2'?['coach']:['coach','male','female']).every(k=>out.roles[k]?.signedIn===200&&out.roles[k]?.signedOut))process.exitCode=1;
}).catch(()=>{console.log('TEST review stopped');process.exitCode=1});
