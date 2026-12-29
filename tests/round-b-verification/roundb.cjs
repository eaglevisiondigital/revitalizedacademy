'use strict';
// B3, B4 and B5. The TEST member identity is the same as the application
// review in tests/round-b-acceptance.cjs at the pinned #426 revision.
const assert=require('node:assert/strict');
const {isDeepStrictEqual:same}=require('node:util');
const {createHash,randomUUID}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const origin='https://deploy-preview-426--revitalizedacademy.netlify.app';
const projectRef='ferlxtisjxdvkjkgkqiy';
const commit='37acae39ba546f37ae8f7d5222da9bb5a146dad9';
const test='https://'+projectRef+'.supabase.co';
const member='d58fdba5-0a06-4aa8-b18d-c5e217f3942c';
const question='How healthy did you feel this week?';
const readNames=new Set(['member_paid_access_allowed','get_my_client_dashboard','get_my_client_progress',
  'get_my_weekly_progress_checkin','get_my_client_workout_progress','get_my_intake_body_measurements',
  'get_my_progress_measurement_fields','get_my_bowel_day','get_my_habit_progress','get_my_health_mission','get_my_member_intake_age',
  'my_app_dashboard_summary','get_my_member_profile_photo','member_intake_state',
  'my_onboarding_context','get_my_client_recipes','get_my_client_recipe','get_my_client_nutrition_contact',
  'get_my_client_nutrition_access','get_my_client_nutrition','get_my_meal_templates','get_my_nutrition_library']);
const save='save_my_bowel_entry',remove='delete_my_bowel_entry',rpc=test+'/rest/v1/rpc/';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const now=()=>new Date().toISOString();
const validSpec=s=>s?.fixture?.isolatedMail===true&&s.users?.member?.id===member&&
  Object.keys(s.users).length===1&&/^[a-f0-9]{32,128}$/.test(s.codes?.member);
const configOK=c=>c?.appOrigin===origin&&c.projectRef===projectRef&&c.supabaseUrl===test&&
  c.environment==='staging'&&c.paymentMode==='synthetic'&&/^sb_publishable_[\w-]+$/.test(c.supabaseKey);
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(s);
const why=e=>e.reason||(e.name==='TimeoutError'?'TIMEOUT':'INCOMPLETE');
const expect=(value,reason)=>{if(!value)throw Object.assign(Error('Acceptance mismatch'),{reason,status:'FAIL'})};
const permits=(permit,url,body)=>permit&&!permit.used&&[save,remove].includes(permit.name)&&
  url===rpc+permit.name&&same(permit.body,body);
const summary=d=>[d.items.length,d.count_7,d.count_30];
const owns=(row,id,marker)=>uuid(id)&&row.id===id&&row.note===marker;
const deployFiles={
  '/member/nutrition/nutrition.js':'cb952d129248e43477dd931f49b472f2dc2dd42ff57739c2505c14e3921077b0',
  '/member/member-recipes.js':'5bbf624d79df55e8b4b27162830ec55762f6efc1d51a8dd4bf5ceadba15d4038',
  '/member/navigation/member-dock.js':'e97f4cf12062825f7cee94648abf6f00c72cf87059e4be2a93a76c5cbd544607',
  '/member/habits/habits.js':'8d8a78f2d4f1956acd70258d71b6a782d56765df852ff33d82cbfb4b28cd4e72',
  '/member/app/client-shell.js':'e9c27407f88923a219e1ce0847abf876ac96dc2dc2ca226dac700c0dc23bf11a',
  '/member/progress/page.js':'e468e0d814abb988d464c38b75a89b80832927494002f3e5ac9fc7c05d46c793',
  '/member/progress/progress.js':'f581d3ab52a0fda5a954e8a4cf7e3cdd52226ea692a0d21cbae5debc4fd2bba0',
  '/member/nutrition/bowel-logging.js':'2fcc62c9164795c5a57b5611d017a3c055f1a1da924c78628c2c29ab78d4ab6e'
};

async function run({receive,dir='walk-426'}){
  fs.mkdirSync(dir,{recursive:true});
  assert.equal(fs.readdirSync(dir).length,0);
  const record={},B3={status:'BLOCKED',routes:{}},B4={status:'BLOCKED'},B5={status:'BLOCKED'};
  const report={origin,commit,projectRef,started:now(),run:process.env.GITHUB_RUN_ID,
    workflow:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT,
    roles:{member:record},checks:{B3,B4,B5},requests:[],images:[],files:{}};
  let stage='deployment',browser,context,page,verifyAttempted=false,permit;
  const write=()=>fs.writeFileSync(path.join(dir,'receipt.json'),JSON.stringify(report,null,2)+'\n');
  async function load(file){
    const r=await fetch(origin+file,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
    const request=r.headers.get('x-nf-request-id');
    report.requests.push({path:file,status:r.status,request,at:now()});
    assert(r.ok&&request);
    return r;
  }
  async function receipt(){
    const r=await load('/round-b.json');
    assert.deepEqual(await r.json(),{commit,projectRef});
    return r.headers.get('x-nf-request-id');
  }
  const auth=(op,code)=>page.evaluate(async({origin,test,projectRef,member,op,code})=>{
    const c=window.RVA_ENV;
    if(location.origin!==origin||c?.appOrigin!==origin||c?.environment!=='staging'||
       c.projectRef!==projectRef||c.supabaseUrl!==test||c.paymentMode!=='synthetic')return false;
    const sdk=window.supabase.createClient(test,c.supabaseKey,{auth:{autoRefreshToken:false,detectSessionInUrl:false}});
    const {data,error}=op==='verify'?await sdk.auth.verifyOtp({type:'email',token_hash:code}):await sdk.auth.getUser();
    if(error||data?.user?.id!==member||!data.user.email.endsWith('@example.invalid'))return false;
    if(op!=='paid')return true;
    const r=await sdk.rpc('member_paid_access_allowed');
    return !r.error&&r.data===true;
  },{origin,test,projectRef,member,op,code});
  async function visit(route){
    const url=origin+'/member/progress/'+route;
    const result=await page.goto(url,{waitUntil:'domcontentloaded'});
    assert(result.ok()&&result.headers()['x-nf-request-id']&&page.url()===url);
    await page.waitForFunction(()=>!!window.RVA_ENV&&typeof window.supabase?.createClient==='function');
    assert(await auth('identity'));
    return result.headers()['x-nf-request-id'];
  }
  async function shot(name,loc){
    assert(new URL(page.url()).origin===origin&&/^[a-z-]+$/.test(name));
    await page.locator('.rva-dashboard-splash:visible').first().waitFor({state:'hidden'});
    assert.equal(await page.locator('input[type=password]:visible').count(),0);
    const file=name+'.png';
    const bytes=await loc.screenshot({path:path.join(dir,file),animations:'disabled',
      mask:[page.locator('input[type=email],input[name=felt_healthy]')]});
    report.images.push({name:file,file,role:'member',at:now(),sha256:hash(bytes)});
  }
  const responseFor=name=>page.waitForResponse(r=>r.url()===rpc+name&&r.request().method()==='POST');
  async function submit(name,body,action){
    assert(!permit&&await auth('identity'));
    permit={name,body,used:false};
    try{
      const [r]=await Promise.all([responseFor(name),action()]);
      expect(permit.used,'UNMATCHED_WRITE');
      expect(r.ok(),name+'_HTTP_'+r.status());
      const request=r.headers()['sb-request-id'];
      assert(request);
      return {request,value:await r.json()};
    }finally{permit=null}
  }
  async function wording(){
    for(const [key,route] of [['biometrics',''],['program','?section=program']]){
      const view=B3.routes[key]={};
      view.page=await visit(route);
      const weekly=page.locator('.rva-progress-weekly');
      await weekly.locator('summary').click();
      const input=weekly.locator('input[name="felt_healthy"]');
      await input.waitFor();
      const label=input.locator('xpath=ancestor::label');
      const prompt=label.locator('.rva-checkin-prompt'),unit=label.locator('.rva-checkin-unit');
      await shot(key+'-question',label);
      view.prompt=await prompt.textContent();
      view.scale=await unit.textContent();
      expect(view.prompt===question&&await label.locator('.rva-checkin-number').textContent()==='10','QUESTION_MISMATCH');
      expect(view.scale==='1–10'&&await input.getAttribute('aria-describedby')===await unit.getAttribute('id')&&
        await input.getAttribute('aria-labelledby')===await prompt.getAttribute('id'),'SCALE_MISMATCH');
      await page.getByRole('tab',{name:'Metrics',exact:true}).click();
      const heading=page.locator('.rva-progress-health-history .rva-progress-card-heading');
      await heading.waitFor();
      // Capture the heading only. No saved health ratings are exported.
      await shot(key+'-history',heading);
      view.history=await heading.textContent();
      expect(view.history===question,'HISTORY_MISMATCH');
    }
  }
  async function diary(){
    const marker='Round B TEST '+randomUUID();
    const field=(key,root=page)=>root.locator('[data-bowel="'+key+'"]');
    const row=field('list').locator('article').filter({hasText:marker});
    let day,id,inserted=false,deleteSent=false;
    const open=async()=>{
      const [r]=await Promise.all([responseFor('get_my_bowel_day'),visit('?section=program&action=bowel')]);
      assert(r.ok()&&r.headers()['sb-request-id']);
      await field('details').waitFor();
      const current=await field('day').inputValue();
      assert(/^\d{4}-\d{2}-\d{2}$/.test(current)&&(!day||day===current)&&r.request().postDataJSON().p_date===current);
      day=current;
      const data=await r.json();
      assert(Array.isArray(data?.items)&&data.items.every(i=>uuid(i.id)&&i.log_date===day));
      assert([data.count_7,data.count_30].every(Number.isInteger));
      return {data,counts:summary(data),shown:await field('counts').innerText(),request:r.headers()['sb-request-id']};
    };
    const before=await open();
    B4.countsBefore=before.counts;
    assert(!before.data.items.some(i=>i.note===marker));
    B4.day=day;
    B4.before=before.shown;
    B4.beforeRequest=before.request;
    await shot('before',field('counts'));
    const erase=async current=>{
      assert(uuid(id)&&current.data.items.filter(i=>owns(i,id,marker)).length===1&&await row.count()===1);
      await field('delete',row).click();
      await field('remove',row).waitFor();
      deleteSent=true;
      const removed=await submit(remove,{p_id:id},()=>field('remove',row).click());
      B4.deleteRequest=removed.request;
      B4.deleted=removed.value===true;
      expect(B4.deleted,'DELETE_NOT_CONFIRMED');
      await row.waitFor({state:'detached'});
      // The app clears its list while refreshing. Wait for that read to
      // finish before taking the independent post-navigation day receipt.
      await field('details').waitFor();
      await field('status').filter({hasText:'Entry deleted.'}).waitFor();
    };
    try{
      await field('details').click();
      await field('note').fill(marker);
      const time=await field('time').inputValue();
      assert(/^\d\d:\d\d$/.test(time));
      const body={p_id:null,p_date:day,p_time:time,p_bristol_type:null,p_note:marker};
      inserted=true;
      const result=await submit(save,body,()=>field('save').click());
      id=result.value;
      assert(uuid(id)&&!before.data.items.some(i=>i.id===id));
      B4.savedIdDigest=hash(id);
      B4.saveRequest=result.request;
      await row.waitFor();
      await field('delete',row).click();
      await field('keep',row).waitFor();
      await shot('cancel',row);
      await field('keep',row).click();
      expect(!record.unexpectedWriteBlocked&&!report.requests.some(r=>r.path.endsWith('/'+remove)),'CANCEL_SENT_DELETE');
      const added=await open();
      B4.added=added.shown;
      B4.countsAfterCancel=added.counts;
      B4.addedRequest=added.request;
      expect(same(added.counts,before.counts.map(n=>n+1))&&added.shown!==before.shown&&
        added.data.items.some(i=>owns(i,id,marker))&&await row.count()===1,'CANCEL_DID_NOT_PRESERVE_ROW');
      B4.cancelKeptEntry=true;
      await shot('after-cancel',row);
      await erase(added);
      B4.deletedSameId=true;
      const after=await open();
      B4.after=after.shown;
      B4.countsAfterDelete=after.counts;
      B4.afterRequest=after.request;
      B4.sameContents=same(before.data,after.data);
      B4.absent=!after.data.items.some(i=>i.id===id||i.note===marker)&&await row.count()===0;
      expect(B4.absent&&B4.sameContents&&after.shown===before.shown,'DELETE_RELOAD_MISMATCH');
      await shot('after-reload',field('counts'));
    }finally{
      if(inserted&&!B4.absent){
        // If a later step was interrupted, retire only this tagged new row
        // through the same app controls. Never replay a deletion or a save.
        try{
          const current=await open();
          const own=current.data.items.filter(i=>i.note===marker&&!before.data.items.some(x=>x.id===i.id));
          if(!deleteSent&&own.length===1){
            if(!id)id=own[0].id;
            await erase(current);
          }
          B4.cleanupRestored=same((await open()).data,before.data);
        }catch{B4.cleanupRestored=false}
      }
    }
  }
  try{
    report.before=await receipt();
    stage='runtime';
    const config=JSON.parse((await (await load('/runtime-config.js')).text()).match(/^window.RVA_PUBLIC_CONFIG = (.*);/)[1]);
    assert(configOK(config));
    for(const [name,expected] of Object.entries(deployFiles)){
      report.files[name]=hash(Buffer.from(await (await load(name)).arrayBuffer()));
      assert.equal(report.files[name],expected);
    }
    stage='approval';
    const spec=await receive(config.supabaseKey);
    assert(validSpec(spec));
    report.authorized=await receipt();
    report.noEmailDelivery=true;
    stage='browser';
    const {chromium}=require('playwright');
    browser=await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE,
      env:{HOME:process.env.HOME,PATH:process.env.PATH,LANG:'en_US.UTF-8'}});
    context=await browser.newContext({viewport:{width:1440,height:1100},locale:'en-US',
      timezoneId:'America/Chicago',reducedMotion:'reduce',serviceWorkers:'block'});
    await context.route('**/*',route=>{
      const req=route.request(),url=new URL(req.url()),method=req.method();
      const read=['GET','HEAD'].includes(method);
      if(url.origin===origin&&read&&!/^\/(?:api|\.netlify)\//.test(url.pathname))return route.continue();
      if(url.origin===test){
        if(method==='OPTIONS'||(read&&/^\/(?:auth\/v1\/user$|rest\/v1\/)/.test(url.pathname)))return route.continue();
        if(method==='POST'){
          if(url.pathname==='/auth/v1/verify' && stage==='authentication' && !verifyAttempted){
            verifyAttempted=true;
            return route.continue();
          }
          const name=url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/)?.[1];
          if(readNames.has(name))return route.continue();
          if(['member_health_questions','review_member_profile'].includes(name)&&
             same(req.postDataJSON(),{op:'summary'}))return route.continue();
          if(name===save||name===remove){
            let body;
            try{body=req.postDataJSON()}catch{}
            if(permits(permit,url.href,body)){permit.used=true;return route.continue()}
            record.unexpectedWriteBlocked=true;
          }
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
      const name=u.pathname.split('/').pop();
      if(!['verify','user',save,remove,'get_my_bowel_day','get_my_weekly_progress_checkin','member_paid_access_allowed'].includes(name))return;
      report.requests.push({role:'member',path:u.pathname,status:r.status(),request:r.headers()['sb-request-id'],at:now()});
    });
    stage='gate';
    const gate=await page.goto(origin+'/member/',{waitUntil:'domcontentloaded'});
    record.gate=gate?.headers()['x-nf-request-id'];
    assert(gate?.ok()&&record.gate&&new URL(page.url()).origin===origin);
    await page.waitForFunction(()=>!!window.RVA_ENV&&typeof window.supabase?.createClient==='function');
    stage='authentication';
    const [response,matched]=await Promise.all([
      page.waitForResponse(r=>r.url()===test+'/auth/v1/verify'&&r.request().method()==='POST'),
      auth('verify',spec.codes.member)
    ]);
    record.signIn=record.signedIn=response.status();
    record.at=now();
    record.matched=matched&&await auth('identity');
    assert(response.ok()&&record.matched);
    record.paid=await auth('paid');
    assert(record.paid);
    for(const [key,check,walk] of [['B3',B3,wording],['B4',B4,diary],['B5',B5,()=>require('./b5.cjs')({page,origin,auth,shot,expect,B5,responseFor})]]){
      stage=key;
      await receipt();
      check.started=now();
      try{
        await walk();
        check.status='PASS';
      }catch(e){
        check.status=e.status==='FAIL'?'FAIL':'BLOCKED';
        check.reason=why(e);
        check.line=e.stack?.match(/(?:roundb|b5)\.cjs:(\d+)/)?.[0];
      }
      check.ended=now();
      write();
    }
    stage='receipt';
    record.stillSignedIn=await auth('identity');
    assert(record.stillSignedIn);
    report.after=await receipt();
    stage='complete';
  }catch(e){report.error=why(e)}
  finally{
    // No account sign-out. Dispose only this job's temporary browser.
    await context?.close().catch(()=>{});
    await browser?.close().catch(()=>{});
    for(const check of [B3,B4,B5]){
      if(check.status==='PASS'&&(stage!=='complete'||!record.stillSignedIn||record.unexpectedWriteBlocked)){
        check.status='BLOCKED';
        check.reason='INCOMPLETE_SIGNED_WALK';
      }
      check.outcome=check.status.toLowerCase();
    }
    report.stage=stage;
    report.ended=now();
    write();
  }
  return report;
}
module.exports=run;
module.exports.guard={validSpec,configOK,permits,owns,deployFiles};
if(require.main===module)run({receive:require('./review.cjs').receive}).then(result=>{
  console.log('Stage',result.stage,'B3',result.checks.B3.status,'B4',result.checks.B4.status,'B5',result.checks.B5.status,'evidence',result.images.length);
  if(!Object.values(result.checks).every(c=>c.status==='PASS'))process.exitCode=1;
}).catch(()=>{console.log('TEST Round B walk stopped');process.exitCode=1});
