'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const TEST = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const MEMBER = 'd58fdba5-0a06-4aa8-b18d-c5e217f3942c';
const CONTACT = 'ef8637f6-8b80-4195-a55d-8e17b670924b';
const COACH = 'f520bf03-ddfc-4216-95e2-041262e9cdfa';
const PREFIX = '/rest/v1/';
const retired = /\bp[.\s·-]*a[.\s·-]*t[.\s·-]*h[.\s·-]*s\b|keep these[^\n]{0,48}steps gentle|prayer[\s\S]{0,600}affirmations[\s\S]{0,600}training[\s\S]{0,600}healthy foods/i;
async function absent(locator) { return !retired.test(await locator.innerText()); }
const CURRENT = 'rpc/get_my_weekly_progress_checkin';
const LAST = 'rpc/get_my_previous_weekly_progress_checkin';
const SUBMIT = 'rpc/submit_my_previous_weekly_progress_checkin';
const TIMEOUT = 45000;
const answers = {
  best_health: 'I walked after lunch on three days.',
  could_improve: 'I could have gone to bed earlier.',
  mood: 8, roadblocks: 'Rain kept me indoors on Friday.',
  goal_clarity: 7, energy: 8, athletic: 6, refined: 7, organized: 9, felt_healthy: 8,
  symptoms: 'No changes this week.', coach_support: 'Help me plan a short indoor walk.',
  sleep_hours: 7.25, cognitive_clarity: 8, stress: 3, weight: 164.5, waist: 32.5, thigh: 21, arm: 12, neck: 14
};
const complete = item => ['submitted','reviewed'].includes(item?.status);
const stamp = () => new Date().toISOString();
const write = (dir,name,object) => fs.writeFileSync(path.join(dir,name), JSON.stringify(object,null,2)+'\n');
const read = (dir,name) => JSON.parse(fs.readFileSync(path.join(dir,name),'utf8'));
const exists = (dir,name) => fs.existsSync(path.join(dir,name));
const same = (a,b) => require('node:util').isDeepStrictEqual(a,b);
function prep(origin,dir) {
  origin = origin.replace(/\/$/,'');
  assert(/^https:\/\/(?:[a-f0-9]{24}|deploy-preview-\d+|[a-z0-9-]+)--revitalizedacademy\.netlify\.app$/.test(origin),'Expected the RVA TEST Netlify preview');
  fs.mkdirSync(dir,{recursive:true});
  return origin;
}
async function runtime(page,origin) {
  assert(await page.evaluate(({origin,test}) => location.origin===origin &&
    window.RVA_ENV?.environment==='staging' && window.RVA_ENV.appOrigin===origin &&
    window.RVA_ENV.paymentMode==='synthetic' && window.RVA_ENV.supabaseUrl===test,{origin,test:TEST}),
    'Require the isolated TEST runtime with synthetic payments');
}
function wait(page,origin,endpoint,method='POST',filter=()=>true) {
  return page.waitForResponse(r=>{
    const url = new URL(r.url());
    return url.origin===origin && url.pathname===endpoint && r.request().method()===method && filter(url);
  },{timeout: TIMEOUT});
}
async function checked(r,label) {
  assert(r.ok(),label+' returned HTTP '+r.status());
  return r.json();
}
const dates = (r) => ({
  period_start:r.period_start,period_end:r.period_end,status:r.status,checkin_id:r.checkin_id??null
});
function validRange(current,last) {
  const monday = Date.parse(current.period_start), day = 86400000;
  assert(new Date(monday).getUTCDay()===1 && Date.parse(current.period_end)===monday+6*day &&
    Date.parse(last.period_start)===monday-7*day && Date.parse(last.period_end)===monday-day,
    'The TEST dates must be the immediately preceding Monday to Sunday');
}
function dateLabel(iso) {
  return new Intl.DateTimeFormat('en-US',{timeZone:'UTC',dateStyle:'medium'}).format(Date.parse(iso));
}
async function capture(page, locator, dir, file) {
  await locator.waitFor({state:'visible',timeout:TIMEOUT});
  const original = page.viewportSize();
  const height = Math.ceil((await locator.boundingBox()).height + 230);
  if (original && original.height < height) await page.setViewportSize({width:original.width,height});
  try {
    await locator.evaluate(node=>node.scrollIntoView({behavior:'instant',block:'center'}));
    await locator.screenshot({path:path.join(dir,file),animations:'disabled',timeout:TIMEOUT});
  } finally {
    if (original && original.height < height) await page.setViewportSize(original);
  }
}
function checkReference(row,expected,id) {
  assert(complete(row) && row.checkin_id && (!id || row.checkin_id===id), 'The same completed check-in must be returned');
  assert(same(row.responses,expected),'The check-in does not match the exact synthetic answers');
}
function recordInfo(row,zone) {
  const backfillFields = {};
  for(const [prefix,record] of [['',row],['metadata.',row.metadata||{}]]){
    for(const [key,value] of Object.entries(record)){
      if(/back_?fill|^(?:is_)?late(?:_|$)/i.test(key)){
        backfillFields[prefix+key]=value===null || typeof value==='boolean' || /^\d{4}-\d\d-\d\d(?:T[\d:.+Z-]+)?$/.test(value)
          ? value : 'present';
      }
    }
  }
  const submittedLocalDate = row.submitted_at && new Intl.DateTimeFormat('sv-SE',{
    timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'
  }).format(Date.parse(row.submitted_at));
  return {checkin_id:row.id,status:row.status,period_start:row.period_start,period_end:row.period_end,
    created_at:row.created_at,submitted_at:row.submitted_at,submittedLocalDate,backfillFields,
    submittedAfterPeriod:!!submittedLocalDate && submittedLocalDate>row.period_end};
}
// The browser uses the signed-in member SDK. It never returns session material.
async function signedMember(page,origin,periods,params) {
  return page.evaluate(async ({test,origin,member,contact,periods,params})=>{
    const c=window.RVA_ENV;
    if(location.origin!==origin || c.appOrigin!==origin || c.supabaseUrl!==test ||
       c.environment!=='staging' || c.paymentMode!=='synthetic')throw Error('Unexpected preview');
    const sdk=window.supabase.createClient(test,c.supabaseKey,{auth:{autoRefreshToken:false,detectSessionInUrl:false}});
    const auth=await sdk.auth.getUser();
    if(auth.error||auth.data?.user?.id!==member||!auth.data.user.email?.endsWith('@example.invalid'))throw Error('Wrong TEST identity');
    const result=params
      ? await sdk.rpc('submit_my_previous_weekly_progress_checkin',params)
      : await sdk.from('client_checkins').select('*').eq('contact_id',contact).eq('created_by',member)
          .in('period_start',periods).order('id');
    return {data:result.data,code:result.error?.code??null,status:result.status};
  },{test:TEST,origin,member:MEMBER,contact:CONTACT,periods,params});
}
async function member(page,origin,dir) {
  origin = prep(origin,dir);
  const proof={origin,project:TEST,role:'synthetic member',startedAt:stamp(),route:'/member/progress/',requests:[],screenshots:[]};
  const log=(response,label,data)=>proof.requests.push({at:stamp(),label,method:response.request().method(),
    path:new URL(response.url()).pathname,httpStatus:response.status(),...(data?dates(data):{})});
  const weekly=page.locator('.rva-progress-weekly');
  const back=weekly.getByRole('button',{name:'Last week',exact:true});
  const receipt=weekly.locator('[data-checkin-receipt]');
  const currentButton=weekly.getByRole('button',{name:'This week',exact:true});
  const shot=async(locator,file)=>{await capture(page,locator,dir,file);proof.screenshots.push(file);};
  const weeklyRead=async (response,label)=>{
    if(!response.ok()){
      const detail=await response.json().catch(()=>({}));
      log(response,label);
      proof.failure={step:label,path:new URL(response.url()).pathname,httpStatus:response.status(),
        code:/^[A-Z0-9]{4,16}$/.test(detail?.code)?detail.code:null};
      return null;
    }
    const data=await checked(response,label);
    assert(data?.version==='rva-weekly-v2','Unexpected weekly template');
    log(response,label,data);
    return data;
  };
  let allowed=null, writes=0, periods=[], uiSubmissions=0, phase='member sign-in';
  const persist = () => {
    proof.writeRequestsThisRun=writes;
    proof.uiSubmissions=uiSubmissions;
    proof.additionalRpcChecks=writes-uiSubmissions;
    proof.finishedAt=stamp();
    write(dir,'member.json',proof);
    return proof;
  };
  const rows = async label => {
    const result=await signedMember(page,origin,periods);
    proof.requests.push({at:stamp(),label,method:'GET',path:PREFIX+'client_checkins',httpStatus:result.status,code:result.code});
    assert(!result.code && result.status===200 && Array.isArray(result.data),'Member row read failed');
    assert(result.data.every(row=>row.contact_id===CONTACT && row.created_by===MEMBER && periods.includes(row.period_start)));
    return result.data;
  };
  const verifyRpc=async (label,params,expectedCode=null) => {
    phase=label;
    assert(uiSubmissions===1 && writes>=1 && writes<=3 && proof.savedThroughUi);
    assert(!allowed && params.p_time_zone===proof.timeZone);
    allowed=params;
    const result=await signedMember(page,origin,periods,params);
    assert(!allowed,'No authorized check-in request was observed');
    const receipt={at:stamp(),label,path:PREFIX+SUBMIT,method:'POST',period_start:params.p_period_start,
      httpStatus:result.status,code:result.code,checkin_id:result.data?.checkin_id??null};
    proof.requests.push(receipt);
    if(expectedCode){
      assert(result.status===409 && result.code===expectedCode && !result.data,label+' did not return the expected refusal');
    }else{
      assert(result.status===200 && !result.code && result.data?.period_start===proof.savedThroughUi.period_start);
      checkReference(result.data,params.p_responses,proof.savedThroughUi.checkin_id);
    }
    return {...receipt,result:'PASS'};
  };
  const guard = async route=>{
    const req=route.request(), url=new URL(req.url()), method=req.method();
    if(url.origin===origin && method==='GET' && !url.pathname.startsWith('/.netlify/'))return route.fallback();
    if(url.origin===TEST){
      if(method==='GET' && url.pathname==='/auth/v1/user')return route.fallback();
      if(method==='POST' && url.pathname==='/auth/v1/token' && url.searchParams.get('grant_type')==='refresh_token')return route.fallback();
      if(method==='GET' && url.pathname==='/rest/v1/my_member_dashboard' && url.searchParams.get('user_id')==='eq.'+MEMBER)return route.fallback();
      if(method==='GET' && /^\/rest\/v1\/(my_health_metric_latest|my_recent_progress)$/.test(url.pathname) && url.searchParams.get('contact_id')==='eq.'+CONTACT)return route.fallback();
      if(method==='POST' && /^\/rest\/v1\/rpc\/(member_paid_access_allowed|get_my_client_progress|get_my_client_workout_progress|get_my_progress_measurement_fields|get_my_intake_body_measurements)$/.test(url.pathname))return route.fallback();
      if(method==='POST' && [PREFIX+CURRENT,PREFIX+LAST].includes(url.pathname))return route.fallback();
      if(method==='GET' && url.pathname===PREFIX+'client_checkins' && periods.length===3 &&
         url.searchParams.get('contact_id')==='eq.'+CONTACT && url.searchParams.get('created_by')==='eq.'+MEMBER &&
         url.searchParams.get('period_start')==='in.('+periods.join(',')+')')return route.fallback();
      if(method==='POST' && url.pathname===PREFIX+SUBMIT && allowed && writes<4){
        if(!same(req.postDataJSON(),allowed))return route.abort('blockedbyclient');
        if(writes===0)uiSubmissions++;
        else if(!proof.savedThroughUi)return route.abort('blockedbyclient');
        writes++;
        allowed=null;
        return route.fallback();
      }
    }
    return route.abort('blockedbyclient');
  };
  await page.route('**/*',guard);
  try{
    await page.setViewportSize({width:414,height:896});
    const failed=async ()=>{
      if(proof.failure.path===PREFIX+LAST){
        await weekly.getByText(/Last week.s check-in is unavailable/i).waitFor({timeout:8000});
        await shot(weekly,'02-last-week-unavailable.png');
        proof.unavailableMessage=await weekly.locator('[role=status]').first().innerText();
        await currentButton.click();
        proof.currentStillAvailable=await weekly.locator('form,[data-checkin-receipt]').count()===1;
      }else{
        await shot(weekly,'weekly-unavailable.png');
      }
      proof.retiredTextAbsent=await absent(weekly);
      proof.result='FAIL';
      return persist();
    };
    const open = async reload=>{
      const [user,scope,weekResponse] = await Promise.all([
        wait(page,TEST,'/auth/v1/user','GET'),
        wait(page,TEST,'/rest/v1/my_member_dashboard','GET',u=>u.searchParams.get('user_id')==='eq.'+MEMBER),
        wait(page,TEST,PREFIX+CURRENT),
        reload?page.reload({waitUntil:'domcontentloaded'}):page.goto(origin+proof.route,{waitUntil:'domcontentloaded'})
      ]);
      await runtime(page,origin);
      assert((await checked(user,'Member authentication')).id===MEMBER,'Expected synthetic member');
      const contact=await checked(scope,'Member contact');
      assert((Array.isArray(contact)?contact[0]:contact)?.contact_id===CONTACT,'Expected synthetic member contact');
      log(user,'TEST verified the synthetic member');
      log(scope,'Synthetic member contact matched');
      proof.identityVerified=true;
      const current=await weeklyRead(weekResponse,reload?'Current week after reload':'Current week before submission');
      const params=weekResponse.request().postDataJSON();
      proof.timeZone=params.p_time_zone;
      await weekly.locator('summary').click();
      if(!current)return null;
      await weekly.locator('button[aria-pressed="true"]').filter({hasText:'This week'}).waitFor();
      assert(await weekly.locator('.rva-checkin-weeks button').count()===2,'Only two weekly choices are expected');
      return current;
    };
    const openPrevious=async label=>{
      const [response]=await Promise.all([wait(page,TEST,PREFIX+LAST),back.click()]);
      assert(response.request().postDataJSON().p_time_zone===proof.timeZone);
      return weeklyRead(response,label);
    };
    const before=await open(false);
    if(!before)return await failed();
    proof.currentBefore=dates(before);
    const offset=days=>new Date(Date.parse(before.period_start)-days*86400000).toISOString().slice(0,10);
    periods=[offset(14),offset(7),before.period_start];
    proof.requestedPreviousWeek={period_start:periods[1],period_end:offset(1)};
    proof.olderPeriod=periods[0];
    proof.choices=await weekly.locator('.rva-checkin-weeks button').allTextContents();
    await shot(weekly,'00-current-week.png');
    await capture(page,weekly.locator('.rva-checkin-weeks'),dir,'01-week-toggle.png');
    proof.screenshots.push('01-week-toggle.png');
    phase='previous week eligibility';
    const initial=await openPrevious('Last week before this run');
    if(!initial)return await failed();
    validRange(before,initial);
    proof.previousBefore=dates(initial);
    proof.previousBefore.answerCount=Object.keys(initial.responses||{}).length;
    const initialRows=await rows('Member rows before submission');
    const recorded=items=>items.filter(row=>row.period_start===initial.period_start);
    const otherWeeks=items=>items.filter(row=>row.period_start!==initial.period_start);
    proof.beforeRows=initialRows.map(row=>recordInfo(row,proof.timeZone));
    proof.missedWeek=initial.status==='not_started' && !initial.checkin_id && !proof.previousBefore.answerCount &&
      recorded(initialRows).length===0;
    proof.eligible=proof.missedWeek && initial.eligible!==false && initial.can_submit!==false;
    const expected={...answers};
    if(initial.smart_sleep)delete expected.sleep_hours;
    const savedFile='submission.json';
    let id=initial.checkin_id;
    if(!proof.eligible || exists(dir,savedFile) || exists(dir,'submit-attempt.json')){
      proof.alreadySubmitted=complete(initial);
      if(proof.alreadySubmitted){
        await receipt.waitFor();
        proof.readOnly=await weekly.locator('form').count()===0 &&
          await receipt.getAttribute('data-checkin-receipt')===initial.period_start;
        proof.matchedStoredRow=recorded(initialRows).some(row=>row.id===id && same(row.responses,initial.responses));
      }
      await shot(weekly,'02-previous-week-existing.png');
      proof.retiredTextAbsent=await absent(weekly);
      proof.result='FAIL';
      proof.failure={step:phase,reason:proof.alreadySubmitted
        ? 'Already submitted or reviewed. No new backfill or retry checks were attempted.'
        : 'No fresh empty week was available, or an earlier save attempt is recorded.'};
      return persist();
    }else{
      phase='fill last week';
      const form=weekly.locator('form');
      await form.waitFor();
      assert.equal(await form.locator('.rva-checkin-number').count(),12);
      assert.equal(await form.locator('input, textarea').count(),Object.keys(expected).length);
      const submit=form.getByRole('button',{name:"Submit last week's check-in",exact:true});
      await submit.waitFor();
      await shot(weekly,'01-missed-week.png');
      for(const [key,value] of Object.entries(expected))await form.locator('[name="'+key+'"]').fill(String(value));
      assert(await form.evaluate(node=>node.checkValidity()),'The completed form must pass browser validation');
      await currentButton.click();
      if(!complete(before))await weekly.locator('form').waitFor();
      await back.click();
      for(const [key,value] of Object.entries(expected))assert((await form.locator('[name="'+key+'"]').inputValue())===String(value),'Switching weeks lost '+key);
      await shot(weekly,'02-completed-week.png');
      await runtime(page,origin);
      phase='submit once via the member form';
      allowed={p_responses:expected,p_time_zone:proof.timeZone,p_period_start:initial.period_start};
      write(dir,'submit-attempt.json',{origin,at:stamp(),period_start:initial.period_start,status:initial.status});
      const [response]=await Promise.all([wait(page,TEST,PREFIX+SUBMIT),submit.click()]);
      const saved=await weeklyRead(response,'Previous week saved');
      if(!saved)return await failed();
      checkReference(saved,expected);
      validRange(before,saved);
      assert.equal(writes,1);
      id=saved.checkin_id;
      proof.savedThroughUi={...dates(saved),at:stamp(),httpStatus:response.status(),requestId:response.headers()['sb-request-id']};
      write(dir,savedFile,{origin,...proof.savedThroughUi,answers:expected});
    }
    phase='receipt after submission';
    await receipt.waitFor({timeout:TIMEOUT});
    assert.equal(await receipt.getAttribute('data-checkin-receipt'),initial.period_start);
    assert.equal(await weekly.locator('form').count(),0);
    proof.noFormAfterSubmit=true;
    await shot(weekly,'03-last-week-receipt.png');
    phase='verify exactly one stored row before retry checks';
    const savedRows=await rows('Member rows after one save');
    const savedPeriod=recorded(savedRows);
    assert.equal(savedPeriod.length,1);
    const stored=savedPeriod[0];
    assert(stored.id===id && complete(stored) && same(stored.responses,expected) && stored.period_end===initial.period_end);
    assert(same(otherWeeks(initialRows),otherWeeks(savedRows)),'Unexpected change to another week');
    proof.stored=recordInfo(stored,proof.timeZone);
    assert(proof.stored.submittedAfterPeriod && proof.stored.submittedLocalDate>=before.period_start &&
      proof.stored.submittedLocalDate<=before.period_end,'Submission timestamp must reflect the actual current week');
    const params={p_responses:expected,p_time_zone:proof.timeZone,p_period_start:initial.period_start};
    proof.identicalRetry=await verifyRpc('Identical retry returned the same record',params);
    proof.changedAnswer=await verifyRpc('Changed answer refused',{...params,p_responses:{...expected,energy:5}},'23505');
    proof.changedAnswer.field='energy';
    proof.changedAnswer.attemptedValue=5;
    proof.olderAttempt=await verifyRpc('Two weeks ago refused',{...params,p_period_start:periods[0]},'PT409');
    phase='verify unchanged records after retry checks';
    const finalRows=await rows('Member rows after the three RPC checks');
    assert(same(finalRows,savedRows),'A row changed or was added during the three RPC checks');
    proof.previousRowCount=recorded(finalRows).length;
    proof.storedUnchangedAcrossRetries=true;
    proof.olderPeriodUnchanged=true;
    proof.afterRows=finalRows.map(row=>recordInfo(row,proof.timeZone));
    proof.newRows=finalRows.length-initialRows.length;
    assert.equal(proof.newRows,1);
    phase='reload and verify dates, answers, receipt and history';
    const after=await open(true);
    if(!after)return await failed();
    assert(same(dates(before),dates(after))&&same(before.responses,after.responses),'Current week changed');
    proof.currentAfter=dates(after);
    proof.currentUnchanged=true;
    if(complete(after))await receipt.waitFor();else await weekly.locator('form').waitFor();
    await shot(weekly,'04-current-after-reload.png');
    const latest=await openPrevious('Last week after reload');
    if(!latest)return await failed();
    validRange(after,latest);
    checkReference(latest,expected,id);
    await receipt.waitFor();
    assert.equal(await receipt.getAttribute('data-checkin-receipt'),initial.period_start);
    assert.equal(await weekly.locator('form').count(),0);
    proof.noFormAfterReload=true;
    await shot(weekly,'05-last-week-after-reload.png');
    const matching=after.history.filter(row=>row.period_start===initial.period_start);
    assert.equal(matching.length,1);
    assert.equal(matching[0].value,expected.felt_healthy);
    await page.getByRole('tab',{name:'Metrics',exact:true}).click();
    const history=page.locator('.rva-progress-health-history');
    const details=history.locator('details');
    if(!await details.evaluate(node=>node.open))await details.locator('summary').click();
    const dated=history.locator('tbody tr').filter({hasText:dateLabel(initial.period_start)});
    await dated.waitFor();
    assert.equal(await dated.count(),1);
    assert.equal((await dated.locator('td').nth(1).innerText()).trim(),expected.felt_healthy+'/10');
    await shot(history,'06-weekly-ratings.png');
    proof.retiredTextAbsent=await absent(weekly);
    proof.result='PASS';
    proof.previousAfter=dates(latest);
    proof.question10={period_start:initial.period_start,value:expected.felt_healthy,rows:1};
    proof.answersMatched=Object.keys(expected).length;
    return persist();
  } catch(error) {
    proof.result='FAIL';
    proof.failure??={step:phase,error:error.name,source:error.stack?.match(/(?:live|retest-live)\.cjs:\d+/)?.[0]};
    if(proof.identityVerified && await weekly.isVisible().catch(()=>false)){
      await shot(weekly,'weekly-failure.png').catch(()=>{});
    }
    return persist();
  } finally {await page.unroute('**/*',guard);}
}

async function coach(page,origin,dir) {
  origin=prep(origin,dir);
  const memberProof=read(dir,'member.json');
  const saved=memberProof.previousAfter || memberProof.savedThroughUi;
  assert(memberProof.origin===origin && memberProof.project===TEST && (memberProof.result==='FAIL'||(saved?.checkin_id && complete(saved))),'Require matching TEST member evidence');
  const expected={...answers};
  if(memberProof.answersMatched===19)delete expected.sleep_hours;
  const proof={origin,project:TEST,role:'synthetic coach',startedAt:stamp(),route:'/portal/',requests:[],screenshots:[]};
  const details=['workflow_records','webinar_registrations','refuel_interest','contact_notes','follow_up_tasks','contact_tags','contact_activity',
    'client_access','admin_client_coaching_summary','client_goals','client_habits','client_assignments','progress_entries','coaching_sessions','coaching_session_notes'];
  // Restrict the portal to its real staff session, the one synthetic member
  // record and the two read-only weekly endpoints. No dashboard lists or writes.
  const guard=async route=>{
    const request=route.request(), url=new URL(request.url()), method=request.method();
    const query=url.searchParams;
    if(url.origin===origin && method==='GET' && !url.pathname.startsWith('/.netlify/'))return route.fallback();
    if(url.origin===TEST && method==='GET'){
      if(url.pathname===PREFIX+'checkin_template_fields')return route.fallback();
      if(url.pathname===PREFIX+'client_checkins' && query.get('contact_id')==='eq.'+CONTACT)return route.fallback();
    }
    if(url.origin===TEST){
      if(method==='POST' && url.pathname==='/auth/v1/token' && query.get('grant_type')==='refresh_token')return route.fallback();
      if(method==='GET' && url.pathname==='/auth/v1/user')return route.fallback();
      if(method==='POST' && url.pathname==='/rest/v1/rpc/get_my_staff_access')return route.fallback();
      if(method==='POST' && url.pathname==='/rest/v1/rpc/get_client_health_mission' &&
        request.postDataJSON()?.p_contact_id===CONTACT)return route.fallback();
      if(method==='GET' && url.pathname.startsWith('/rest/v1/')){
        const table=url.pathname.slice('/rest/v1/'.length);
        if(['my_staff_permissions_view','progress_metric_catalog'].includes(table))return route.fallback();
        if(['staff_directory','admin_coach_capacity'].includes(table)){
          query.set('user_id','eq.'+COACH);
          return route.fallback({url:url.href});
        }
        if(table==='contacts' && query.get('id')==='eq.'+CONTACT)return route.fallback();
        if(table==='client_memberships' && /^eq\.[a-f0-9-]{36}$/.test(query.get('id')||''))return route.fallback();
        if(details.includes(table) && query.get('contact_id')==='eq.'+CONTACT)return route.fallback();
      }
    }
    return route.abort('blockedbyclient');
  };
  const log = (response,label)=>proof.requests.push({at:stamp(),label,method:response.request().method(),
    path:new URL(response.url()).pathname,status:response.status()});
  await page.route('**/*',guard);
  try{
    await page.setViewportSize({width:1250,height:1880});
    const [staffResponse,permissionResponse]=await Promise.all([
      wait(page,TEST,'/rest/v1/rpc/get_my_staff_access'),
      wait(page,TEST,'/rest/v1/my_staff_permissions_view','GET'),
      page.goto(origin+'/portal/',{waitUntil:'domcontentloaded'})
    ]);
    await runtime(page,origin);
    const staffRows=await checked(staffResponse,'Staff access');
    const staff=Array.isArray(staffRows)?staffRows[0]:staffRows;
    assert(staff?.status==='active' && staff.role==='coach','An active TEST coach is required');
    assert((await checked(permissionResponse,'Coach permissions')).some(r=>r.permission_key==='health.private.view'&&r.allowed));
    await page.waitForFunction(id=>window.RA_PORTAL?.currentUserId?.()===id &&
      window.RA_PORTAL.hasPermission('coaching.view') && window.RA_PORTAL.hasPermission('health.private.view'),COACH,{timeout:TIMEOUT});
    assert(await page.evaluate(async id=>{
      const {data,error}=await window.RA_PORTAL.authClient.auth.getUser();
      return !error&&data?.user?.id===id;
    },COACH),'Require the synthetic coach authenticated by TEST');
    log(staffResponse,'Active TEST coach');
    log(permissionResponse,'Coaching and private health access');
    proof.identityVerified=true;
    // Open the same contact drawer used by directory results, without loading a directory.
    const [scope]=await Promise.all([
      wait(page,TEST,PREFIX+'admin_client_coaching_summary','GET',url=>url.searchParams.get('contact_id')==='eq.'+CONTACT),
      page.evaluate(id=>window.RA_PORTAL.openContact(id),CONTACT)
    ]);
    log(scope,'Scoped coaching summary');
    const assignment=await checked(scope,'Coach assignment');
    const scoped=Array.isArray(assignment)?assignment[0]:assignment;
    proof.assignedCoachConfirmed=scoped?.coach_user_id===COACH && scoped?.contact_id===CONTACT;
    proof.policy={activeCoach:true,coachingView:true,privateHealthView:true};
    const manager=page.locator('#client-manage-coaching');
    await manager.waitFor({state:'visible',timeout:TIMEOUT});
    const [rowsResponse,fieldsResponse]=await Promise.all([
      wait(page,TEST,PREFIX+'client_checkins','GET',url=>url.searchParams.get('contact_id')==='eq.'+CONTACT),
      wait(page,TEST,PREFIX+'checkin_template_fields','GET'),
      manager.click({timeout:TIMEOUT})
    ]);
    const rows=await checked(rowsResponse,'Coach check-in history');
    const fields=await checked(fieldsResponse,'Check-in template');
    log(rowsResponse,'Assigned synthetic contact only');
    log(fieldsResponse,'Weekly review fields');
    assert(Array.isArray(rows) && Array.isArray(fields));
    const history=page.locator('#coaching-checkin-list');
    const visibleRows=rows.filter(complete);
    if(visibleRows.length)await history.locator('.coaching-item').first().waitFor();
    else await history.getByText('No weekly check-ins submitted yet.').waitFor();
    assert.equal(await history.locator('.coaching-item').count(),visibleRows.length);
    proof.history=visibleRows.map(r=>({period_start:r.period_start,status:r.status}));
    proof.retiredTextAbsent=await absent(history);
    proof.historyRead='PASS';
    proof.backfillVerified=false;
    if(!saved){
      const panel=page.locator('.coaching-block').filter({has:history});
      await capture(page,panel,dir,'07-coach-history.png');
      proof.screenshots.push('07-coach-history.png');
      const target=memberProof.requestedPreviousWeek?.period_start;
      proof.requestedPeriod=target;
      proof.previousRows=visibleRows.filter(r=>r.period_start===target).length;
      if(memberProof.alreadySubmitted){
        const existing=visibleRows.find(r=>r.period_start===target && r.id===memberProof.previousBefore.checkin_id);
        const label='Week of '+dateLabel(target);
        proof.existingReceiptMatched=!!existing && await history.locator('.coaching-item-top strong').filter({hasText:label}).count()===1;
      }
      proof.result='FAIL';
      proof.reason=memberProof.alreadySubmitted?'The member already had a completed check-in. No new backfill was attempted.'
        :'No new backfill to verify. See the member result.';
      proof.finishedAt=stamp();
      write(dir,'coach.json',proof);
      return proof;
    }
    const matches=rows.filter(r=>complete(r)&&r.period_start===saved.period_start);
    assert.equal(matches.length,1);
    const row=matches[0];
    assert(row.id===saved.checkin_id && same(row.responses,expected),'Coach and member must see the same submission and answers');
    proof.previousRows=matches.length;
    proof.sameIdAndAnswers=true;
    const item=page.locator('#coaching-checkin-list .coaching-item').filter({hasText:expected.best_health})
      .filter({hasText:'Week of '+dateLabel(saved.period_start)});
    await item.waitFor({state:'visible',timeout:TIMEOUT});
    assert.equal(await item.count(),1);
    const rendered=await item.locator('p').evaluateAll(nodes=>nodes.map(p=>[p.querySelector('strong')?.textContent,p.lastChild?.textContent?.trim()]));
    let count=0;
    for(const [key,answer] of Object.entries(expected)){
      const field=fields.find(f=>f.template_id===row.template_id && f.field_key===key);
      assert(field?.label,'Missing template definition for '+key);
      const value=String(answer)+(field.metadata?.unit?' '+field.metadata.unit:'');
      assert(rendered.some(([label,text])=>label===field.label && text===value),'Coach display differs for '+key);
      count++;
    }
    assert(await page.evaluate(id=>window.RA_PORTAL.currentUserId()===id,COACH));
    await runtime(page,origin);
    const block=page.locator('.coaching-block').filter({has:page.locator('#coaching-checkin-list')});
    await capture(page,rows.filter(complete).length===1?block:item,dir,'07-coach-review.png');
    proof.screenshots.push('07-coach-review.png');
    proof.backfillVerified=true;
    proof.result=proof.assignedCoachConfirmed?'PASS':'FAIL';
    proof.checkin_id=row.id;
    proof.period_start=row.period_start;
    proof.displayedWeek=await item.locator('.coaching-item-top strong').textContent();
    proof.submissionStatus=row.status;
    proof.answersMatched=count;
    proof.finishedAt=stamp();
    write(dir,'coach.json',proof);
    return proof;
  } catch(error) {
    proof.result='FAIL';
    proof.failure={error:error.name,source:error.stack?.match(/(?:live|retest-live)\.cjs:\d+/)?.[0]};
    proof.finishedAt=stamp();
    write(dir,'coach.json',proof);
    return proof;
  } finally {await page.unroute('**/*',guard);}
}
module.exports={member,coach};
