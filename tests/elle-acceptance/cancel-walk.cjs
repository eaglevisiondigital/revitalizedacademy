'use strict';
// The operator reserves dedicated, isolated TEST slots. There is no create,
// fallback cancellation, direct table update, or automated retry in this walk.
const {isDeepStrictEqual:same}=require('node:util');
const preview='https://deploy-preview-459--revitalizedacademy.netlify.app';
const project='ferlxtisjxdvkjkgkqiy';
const test='https://'+project+'.supabase.co';
const rest=test+'/rest/v1/';
const cancel='update_team_calendar_item';
const reads=new Set(['get_my_staff_access','get_my_staff_directory','staff_agreement_plans',
  'list_vitality_assessment_reviews','member_recovery_status','member_recovery_summary',
  'production_client_enrollment_state','production_client_plan_options','check_schedule_capacity']);
const uuid=id=>typeof id==='string'&&/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/.test(id);
const validStart=v=>typeof v==='string'&&/(Z|[+-]\d\d:\d\d)$/.test(v)&&Number.isFinite(Date.parse(v))&&
  Date.parse(v)>Date.now()&&Date.parse(v)%60000===0;
const now=()=>new Date().toISOString();
function check(truth,reason){if(!truth)throw Object.assign(Error('TEST check stopped'),{reason})}
const button=(loc,name)=>loc.getByRole('button',{name,exact:true});
const note='Cancel this synthetic TEST appointment through Team Calendar';
const message='Optional internal note for this schedule change:';

function slots(f){
  const result=[];
  if(f?.appointment)result.push({type:'coaching_session',kind:'coaching_session',...pick(f.appointment)});
  if(f?.consultation)result.push({type:'journey_appointment',kind:'consultation',...pick(f.consultation)});
  check(result.length&&new Set(result.map(a=>a.id)).size===result.length,'EXPECTED_UNIQUE_SYNTHETIC_SLOTS');
  return result;
  function pick({id,start}){
    check(uuid(id)&&validStart(start),'INVALID_SLOT');
    return {id,start};
  }
}
function allowed(permit,body){
  return !!permit?.slot.promptAccepted&&!permit.sent&&same(body,{
    p_item_type:permit.slot.type,p_item_id:permit.slot.id,p_status:'cancelled',p_reason:note
  });
}

module.exports=async function walk({page,role,origin,fixture,shot,verifyDeploy}){
  const report={ok:false,role,started:now(),slots:[],requests:[],steps:[]};
  const {coach,member}=fixture||{};
  let phase='fixture',permit,blocked=false;
  const pass=name=>report.steps.push({name,at:now()});
  const fence=async route=>{
    const req=route.request(),url=new URL(req.url()),method=req.method();
    if(['GET','HEAD','OPTIONS'].includes(method))return route.fallback();
    if(method==='POST'&&url.href.startsWith(rest+'rpc/')){
      const name=url.pathname.split('/').pop();
      if(reads.has(name))return route.fallback();
      if(url.href===rest+'rpc/'+cancel){
        let body;
        try{body=req.postDataJSON()}catch{}
        if(allowed(permit,body)){
          permit.sent=true;
          return route.fallback();
        }
      }
      if([cancel,'edit_calendar_appointment','schedule_calendar_appointment','reschedule_calendar_item'].includes(name))blocked=true;
    }
    return route.abort('blockedbyclient').catch(()=>{});
  };
  const dialog=async d=>{
    const slot=permit?.slot;
    if(slot&&!slot.promptAccepted&&!permit.sent&&d.type()==='prompt'&&d.message()===message&&d.defaultValue()===''){
      slot.promptAccepted=true;
      await d.accept(note).catch(()=>{blocked=true});
    }else{
      if(d.type()==='alert'&&permit?.sent)slot.appAlert=true;
      else blocked=true;
      await d.dismiss().catch(()=>{});
    }
  };
  async function identify(type){
    const ok=await page.evaluate(async ({origin,project,test,id,type})=>{
      const c=window.RVA_ENV,p=window.RA_PORTAL;
      if(location.origin!==origin||c?.environment!=='staging'||c.appOrigin!==origin||c.projectRef!==project||
        c.supabaseUrl!==test||c.paymentMode!=='synthetic')return false;
      const current=()=>p?.isStaffSessionCurrent?.(p.captureStaffSession())&&p.currentUserId()===id&&
        p.currentStaffRole()==='coach'&&document.getElementById('staff-role')?.textContent.trim().toLowerCase()==='coach'&&
        p.hasPermission(type==='coaching_session'?'coaching.manage':'crm.manage')===true;
      if(!current())return false;
      const {data,error}=await p.authClient.auth.getUser();
      return !error&&data.user?.id===id&&data.user.email?.endsWith('@example.invalid')&&current();
    },{origin,project,test,id:coach.id,type});
    check(ok,'STAFF_NOT_ELIGIBLE');
  }
  function record(r,name){
    const request=r.headers()['sb-request-id'];
    const entry={name,status:r.status(),request:uuid(request)?request:null,at:now()};
    report.requests.push(entry);
    return entry;
  }
  async function inspect(slot,status){
    phase=slot.kind+' '+status+' calendar';
    const url=preview+'/portal/#calendar';
    let nav=page.url()===url?await page.reload({waitUntil:'domcontentloaded'}):
      await page.goto(url,{waitUntil:'domcontentloaded'});
    if(!nav)nav=await page.reload({waitUntil:'domcontentloaded'});
    check(nav?.ok()&&nav.headers()['x-nf-request-id']&&page.url()===url,'UNVERIFIED_CALENDAR');
    if(status==='cancelled')slot.reloadRequest=nav.headers()['x-nf-request-id'];
    await page.locator('#portal-view.ra-shell-ready:not(.hidden)').waitFor();
    await page.waitForFunction(({id,key})=>{
      const p=window.RA_PORTAL;
      return p?.currentStaffRole?.()==='coach'&&p.currentUserId()===id&&
        p.staffDirectory().some(s=>s.user_id===id)&&p.hasPermission(key)===true&&
        p.isStaffSessionCurrent(p.captureStaffSession())&&
        document.getElementById('staff-role')?.textContent.trim().toLowerCase()==='coach';
    },{id:coach.id,key:slot.type==='coaching_session'?'coaching.manage':'crm.manage'});
    await identify(slot.type);
    await page.locator('#team-calendar-panel').waitFor();
    const {date,day,time}=await page.evaluate(start=>{
      const t=new Date(start);
      return {date:new Date(+t-t.getTimezoneOffset()*60000).toISOString().slice(0,10),
        day:new Date(t.getFullYear(),t.getMonth(),t.getDate()).toISOString(),
        time:window.RA_PORTAL.formatDate(start,true)};
    },slot.start);
    await page.selectOption('#calendar-staff-filter',coach.id);
    await page.selectOption('#calendar-type-filter',slot.kind);
    await page.selectOption('#calendar-status-filter',status);
    const [response]=await Promise.all([
      page.waitForResponse(r=>{
        if(r.request().method()!=='GET'||!r.url().startsWith(rest+'admin_team_calendar?'))return false;
        const q=new URL(r.url()).searchParams;
        return q.get('staff_user_id')==='eq.'+coach.id&&q.get('appointment_type')==='eq.'+slot.kind&&
          q.get('status')==='eq.'+status&&q.getAll('scheduled_start').includes('gte.'+day);
      }),
      (async()=>{
        if(await page.inputValue('#calendar-date')===date)await page.click('#calendar-refresh');
        else await page.fill('#calendar-date',date);
      })()
    ]);
    const read=record(response,'admin_team_calendar');
    check(response.ok()&&read.request,'NO_CALENDAR_READ');
    const rows=await response.json();
    const targets=rows.filter(r=>r.item_type===slot.type&&r.item_id===slot.id);
    const row=targets[0];
    check(targets.length===1&&row.status===status&&row.appointment_type===slot.kind&&
      row.staff_user_id===coach.id&&row.contact_id===member.contact&&row.email===member.email&&
      row.person_name===member.name&&row.staff_name===coach.name&&row.format==='Phone'&&
      !row.location_url&&!row.journey_id&&!row.journey_step_id&&(slot.series?slot.series===row.series_id:!row.series_id)&&
      Date.parse(row.scheduled_start)===Date.parse(slot.start)&&Date.parse(row.scheduled_end)>Date.parse(slot.start),
      'WRONG_APPOINTMENT');
    if(status==='scheduled'){
      slot.before=row.status;
      slot.end=row.scheduled_end;
      slot.beforeRequest=read.request;
    }else{
      check(Date.parse(row.scheduled_end)===Date.parse(slot.end),'DURATION_CHANGED');
      slot.after=row.status;
      slot.afterRequest=read.request;
    }
    phase=slot.kind+' '+status+' card';
    const state=status==='scheduled'?'Scheduled':'Cancelled';
    const card=page.locator('#team-calendar-list .team-calendar-item')
      .filter({has:button(page,'Open client: '+member.name)})
      .filter({has:page.locator('.team-calendar-time').getByText(time,{exact:true})})
      .filter({has:page.locator('.team-calendar-state').filter({hasText:new RegExp('^'+state)})});
    await card.waitFor();
    check(await card.locator('.team-calendar-staff strong').innerText()===coach.name,'COACH_MISMATCH');
    check(await button(card,'Cancel').count()===(status==='scheduled'?1:0),'STATUS_CONTROL_MISMATCH');
    await shot('cancel-'+slot.type+'-'+status,card);
    if(status==='cancelled')slot.reloaded=true;
    pass(slot.kind+' '+state+' on the exact synthetic booking ID');
    return card;
  }
  try{
    check(role==='coach'&&origin===preview&&fixture?.isolatedMail===true&&uuid(coach?.id)&&coach.name&&
      uuid(member?.contact)&&member.name&&/^[a-z0-9._+-]+@example\.invalid$/i.test(member.email),'INVALID_FIXTURE');
    report.slots=slots(fixture);
    await page.route('**/*',fence);
    page.on('dialog',dialog);
    if(fixture.scope==='cleanup'){
      // A read of previously retired fixtures can never prove a Cancel action.
      phase='read-only cleanup';
      report.readOnly=true;
      const nav=await page.goto(preview+'/portal/#calendar',{waitUntil:'domcontentloaded'})||await page.reload({waitUntil:'domcontentloaded'});
      check(nav?.ok()&&nav.headers()['x-nf-request-id'],'NO_PREVIEW_READ');
      await page.locator('#portal-view.ra-shell-ready:not(.hidden)').waitFor();
      await page.waitForFunction(()=>window.RA_PORTAL?.hasPermission('coaching.manage')===true);
      await identify('coaching_session');
      const rows=await page.evaluate(async({coach,member})=>{
        const r=await window.RA_PORTAL.authClient.from('admin_team_calendar')
          .select('item_id,item_type,status,scheduled_start,scheduled_end,series_id,frequency,occurrence_number')
          .eq('staff_user_id',coach.id).eq('contact_id',member.contact).eq('email',member.email);
        return r.error?null:r.data;
      },{coach,member});
      check(Array.isArray(rows)&&rows.length<1000,'SCOPED_CALENDAR_READ_FAILED');
      report.scheduled=rows.filter(r=>r.status==='scheduled').length;
      report.series=[];
      for(const [frequency,count] of Object.entries({monthly:4,daily:3,weekly:3,biweekly:3})){
        const first=rows.find(x=>x.item_id===fixture.first[frequency]);
        check(first?.frequency===frequency&&uuid(first.series_id)&&first.occurrence_number===1,'SERIES_NOT_FOUND');
        const all=rows.filter(r=>r.series_id===first.series_id);
        check(all.length===count&&new Set(all.map(r=>r.item_id)).size===count&&
          all.every(r=>r.status==='cancelled'&&r.item_type==='journey_appointment'),'SERIES_NOT_CANCELLED');
        report.series.push({frequency,first:first.item_id,cancelled:all.length});
      }
      for(const slot of report.slots){
        const row=rows.find(r=>r.item_id===slot.id&&r.item_type===slot.type);
        check(row?.status==='cancelled','PRIOR_SLOT_NOT_CANCELLED');
        slot.end=row.scheduled_end;
        slot.series=row.series_id;
        await inspect(slot,'cancelled');
      }
      check(report.scheduled===0&&fixture.consultation.id===fixture.first.monthly,'NOT_CLEAN');
      report.checked=report.series.reduce((n,entry)=>n+entry.cancelled,1);
      report.ok=!blocked;
      return report;
    }
    for(const slot of report.slots){
      const card=await inspect(slot,'scheduled');
      phase=slot.kind+' cancel';
      await verifyDeploy();
      await identify(slot.type);
      check(!blocked,'UNEXPECTED_REQUEST');
      permit={slot,sent:false};
      const [r]=await Promise.all([
        page.waitForResponse(r=>r.request().method()==='POST'&&r.url()===rest+'rpc/'+cancel),
        button(card,'Cancel').click()
      ]);
      const req=slot.cancelRequest=record(r,cancel);
      check(permit.sent&&slot.promptAccepted,'CANCEL_NOT_CONFIRMED');
      if(!r.ok()){
        const code=(await r.json().catch(()=>null))?.code;
        if(/^[0-9A-Z]{5,10}$/.test(code))req.code=code;
        check(false,'HTTP_'+r.status());
      }
      check([200,204].includes(r.status())&&req.request,'UNCONFIRMED_STATUS');
      permit=null;
      pass(slot.kind+' Cancel button and internal note prompt submitted');
      await inspect(slot,'cancelled');
      check(!blocked&&!slot.appAlert,'UNEXPECTED_RESPONSE');
    }
    report.ok=true;
  }catch(e){
    report.failure={phase,code:e.reason||(e.name==='TimeoutError'?'TIMEOUT':'CHECK_FAILED')};
  }finally{
    permit=null;
    page.off('dialog',dialog);
    await page.unroute('**/*',fence);
    if(blocked){report.ok=false;report.unexpectedRequest=true}
    report.ended=now();
  }
  return report;
};
module.exports.guard={slots,allowed};
