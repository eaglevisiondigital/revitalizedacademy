'use strict';
// #459 only. The caller owns sign-in, logout, fixture provisioning and retirement.
// Never pass credentials or a ticket to this helper. All mutations come from the
// actual portal controls and are matched against a single expected request.
const {isDeepStrictEqual: same}=require('node:util');
const preview='https://deploy-preview-459--revitalizedacademy.netlify.app';
const project='ferlxtisjxdvkjkgkqiy';
const test='https://'+project+'.supabase.co';
const rest=test+'/rest/v1/';
const uuid=id=>typeof id==='string'&&/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/.test(id);
const instant=value=>typeof value==='string'&&/(Z|[+-]\d\d:\d\d)$/.test(value)&&Number.isFinite(Date.parse(value))&&!(Date.parse(value)%60000);
const now=()=>new Date().toISOString();
const requireThat=(ok,code)=>{if(!ok){const e=Error('Check failed');e.reason=code;throw e}};
const button=(scope,name)=>scope.getByRole('button',{name,exact:true});
const at=(a,b)=>Number.isFinite(Date.parse(a))&&Date.parse(a)===Date.parse(b);
const isFixture=email=>typeof email==='string'&&/^[a-z0-9._+-]+@example\.invalid$/i.test(email);
const edit='edit_calendar_appointment';
const getMission='get_client_health_mission',teams='shared_coach_teams';
const reads=new Set(['get_my_staff_access','check_schedule_capacity',teams,getMission,'read_coaching_habit_checkins',
  'coach_member_profile','coach_work_nutrition_signals','coach_get_bowel_day','coach_get_client_meals',
  'admin_get_client_health_metric_configuration','admin_get_client_health_metric_trend','admin_get_client_health_progress_review',
  'admin_get_client_nutrition_day','admin_get_client_nutrition_targets','admin_get_client_nutrition_trends',
  'list_vitality_assessment_reviews','member_recovery_status','member_recovery_summary','production_client_enrollment_state',
  'production_client_plan_options','staff_agreement_plans','owner_billing_report','owner_billing_roster']);

module.exports=async function walk({page,role,origin,item,fixture,shot}){
  const report={ok:false,item,role,started:now(),steps:[],requests:[],images:[],cleanup:{}};
  const {coach,member,appointment}=fixture||{};
  const pages=new Map();
  let phase='fixture',permission,blocked=false;
  const step=name=>{phase=name};
  const pass=name=>report.steps.push({name,time:now()});
  const failed=error=>({phase,code:error?.reason||(error?.name==='TimeoutError'?'TIMEOUT':'CHECK_FAILED')});
  const cleanup=[];
  async function screenshot(name,locator){
    for(let tries=0;;tries++){
      requireThat(new URL(locator.page().url()).origin===preview,'WRONG_PAGE');
      try{await shot(name,locator);break}
      catch(e){if(tries>=2||!/not attached to the DOM/i.test(e.message))throw e}
    }
    report.images.push(name);
  }
  function record(response,name){
    const request=response.headers()['sb-request-id'];
    report.requests.push({name,status:response.status(),request:uuid(request)?request:null,time:now()});
    requireThat(response.ok(),'HTTP_'+response.status());
  }
  async function watch(p,name,action){
    const [r]=await Promise.all([
      p.waitForResponse(r=>r.url()===rest+'rpc/'+name&&r.request().method()==='POST'),action()
    ]);
    record(r,name);
    return r.json();
  }
  // The context also restricts requests. This additional page handler excludes
  // mail, invites, edge functions, table writes and unplanned or repeated RPCs.
  function fence(p){
    return async route=>{
      const req=route.request(),url=new URL(req.url()),method=req.method();
      if(method==='OPTIONS')return route.fallback();
      if(['GET','HEAD'].includes(method)&&(url.origin===preview||url.origin===test))return route.fallback();
      if(method==='POST'&&url.origin===test&&url.pathname==='/auth/v1/token'&&url.searchParams.get('grant_type')==='refresh_token')return route.fallback();
      if(method==='POST'&&url.href.startsWith(rest+'rpc/')){
        const name=url.pathname.split('/').pop();
        if(reads.has(name))return route.fallback();
        if(permission&&name===edit&&p===page&&url.href===rest+'rpc/'+permission.name&&!permission.sent){
          let body;
          try{body=req.postDataJSON()}catch{}
          if(same(body,permission.body)){
            permission.sent=true;
            permission.onSend?.();
            return route.fallback();
          }
        }
        if([edit,'schedule_calendar_appointment','reschedule_calendar_item','update_team_calendar_item'].includes(name))blocked=true;
      }
      return route.abort('blockedbyclient').catch(()=>{});
    };
  }
  async function identify(p){
    const {key,seat}=pages.get(p);
    const valid=await p.evaluate(async ({origin,project,test,role,id})=>{
      const c=window.RVA_ENV,portal=window.RA_PORTAL;
      if(location.origin!==origin||c?.environment!=='staging'||c.appOrigin!==origin||c.projectRef!==project||
         c.supabaseUrl!==test||c.paymentMode!=='synthetic')return false;
      const label=document.getElementById('staff-role')?.textContent.trim().toLowerCase();
      const needed=['crm.view','coaching.view','coaching.manage'];
      const active=()=>portal?.isStaffSessionCurrent?.(portal.captureStaffSession())&&portal.currentUserId()===id&&
        portal.currentStaffRole()===role&&label===role&&needed.every(k=>portal.hasPermission(k)===true);
      if(!active())return false;
      const {data,error}=await portal.authClient.auth.getUser();
      return !error&&data.user?.id===id&&data.user.email?.endsWith('@example.invalid')&&active();
    },{origin,project,test,role:key,id:seat.id});
    requireThat(valid,'STAFF_NOT_ELIGIBLE');
  }
  async function submit(name,body,action,onSend){
    await identify(page);
    const permit={name,body,onSend,sent:false};
    permission=permit;
    try{
      const data=await watch(page,name,action);
      requireThat(permit.sent,'REQUEST_NOT_MATCHED');
      return data;
    }finally{permission=null}
  }
  function card(p){
    return p.locator('#team-calendar-list .team-calendar-item').filter({
      has:button(p,'Open client: '+member.name)
    }).filter({has:button(p,'Edit or reschedule')});
  }
  async function local(p,when){
    return p.evaluate(iso=>{
      const t=new Date(iso);
      return new Date(+t-t.getTimezoneOffset()*60000).toISOString().slice(0,16);
    },when);
  }
  async function calendar(p,when){
    const response=await p.goto(origin+'/portal/#calendar',{waitUntil:'domcontentloaded'});
    if(!response)await p.reload({waitUntil:'domcontentloaded'});
    await p.locator('#portal-view.ra-shell-ready:not(.hidden)').waitFor();
    await p.waitForFunction(()=>Object.keys(window.RA_PORTAL?.permissions?.()||{}).length>0);
    await identify(p);
    await p.locator('#team-calendar-panel').waitFor();
    const date=(await local(p,when)).slice(0,10);
    const day=await p.evaluate(value=>new Date(value+'T00:00').toISOString(),date);
    const [r]=await Promise.all([
      p.waitForResponse(r=>{
        if(r.request().method()!=='GET'||!r.url().startsWith(rest+'admin_team_calendar?'))return false;
        return new URL(r.url()).searchParams.getAll('scheduled_start').includes('gte.'+day);
      }),
      (async()=>{
        if(await p.inputValue('#calendar-date')!==date)await p.fill('#calendar-date',date);
        else await p.click('#calendar-refresh');
      })()
    ]);
    record(r,'admin_team_calendar');
    if(p===page)await card(p).waitFor();
  }
  async function appointmentRow(){
    // Re-read only the exact synthetic record. Do not export a calendar or
    // select a similarly named client from another person's schedule.
    const row=await page.evaluate(async ({id,contact,email,coach})=>{
      const {data,error}=await window.RA_PORTAL.authClient.from('admin_team_calendar')
        .select('person_name,staff_name,scheduled_start,scheduled_end,updated_at,format,location_url,journey_step_id')
        .eq('item_type','coaching_session').eq('item_id',id).eq('contact_id',contact).eq('email',email)
        .eq('staff_user_id',coach).eq('status','scheduled').maybeSingle();
      if(error||!data||data.location_url||data.journey_step_id)return null;
      return {name:data.person_name,staff:data.staff_name,start:data.scheduled_start,end:data.scheduled_end,
        version:data.updated_at,format:data.format};
    },{id:appointment.id,contact:member.contact,email:member.email,coach:coach.id});
    requireThat(row&&row.name===member.name&&row.staff===coach.name&&row.version&&instant(row.start)&&
      instant(row.end)&&Date.parse(row.end)>Date.parse(row.start),'WRONG_APPOINTMENT');
    return row;
  }
  async function client(){
    const [r]=await Promise.all([
      page.waitForResponse(r=>r.url().startsWith(rest+'contacts?')&&r.request().method()==='GET'&&
        new URL(r.url()).searchParams.get('id')==='eq.'+member.contact),
      card(page).locator('.team-calendar-person button').click()
    ]);
    record(r,'contacts');
    await page.locator('#contact-content:not(.hidden)').waitFor();
    requireThat((await page.textContent('#contact-title')).trim()===member.name&&
      (await page.textContent('#contact-email')).trim()===member.email,'WRONG_CONTACT');
  }
  async function appointments(){
    step('scheduled appointment');
    await calendar(page,appointment.start);
    const original=await appointmentRow();
    requireThat(at(original.start,appointment.start)&&original.format==='Phone','ORIGINAL_MISMATCH');
    const zone=await page.evaluate(()=>Intl.DateTimeFormat().resolvedOptions().timeZone);
    const duration=Date.parse(original.end)-Date.parse(original.start);
    const matches=(row,start,format)=>at(row.start,start)&&row.format===format&&
      Date.parse(row.end)-Date.parse(row.start)===duration;
    let attempted=false,lastVersion;
    report.slot={originalStart:original.start,durationMinutes:duration/60000,originalFormat:original.format};
    await screenshot('01-original',card(page));
    async function open(row){
      await button(card(page),'Edit or reschedule').click();
      await page.locator('#calendar-booking[open]').waitFor();
      for(const [id,value] of Object.entries({contact:member.contact,staff:coach.id,format:row.format,
        start:await local(page,row.start),end:await local(page,row.end)})){
        requireThat(await page.inputValue('#calendar-'+id)===value,'EDITOR_MISMATCH');
      }
    }
    async function close(){
      await page.click('#calendar-close');
      await page.locator('#calendar-booking').waitFor({state:'hidden'});
    }
    async function change(row,start,format){
      await open(row);
      const end=new Date(Date.parse(start)+duration).toISOString();
      if(row.format!==format)await page.selectOption('#calendar-format',format);
      if(!at(row.start,start))await page.fill('#calendar-start',await local(page,start));
      requireThat(await page.inputValue('#calendar-end')===await local(page,end),'DURATION_CHANGED');
      const body={p_type:'coaching_session',p_id:appointment.id,p_version:row.version,
        p_start:new Date(start).toISOString(),p_end:end,p_zone:zone,p_format:format,p_location_url:null};
      const saved=await submit(edit,body,()=>page.click('#calendar-book'),()=>{attempted=true;lastVersion=null});
      requireThat(saved===appointment.id,'APPOINTMENT_ID_CHANGED');
      await page.locator('#calendar-booking').waitFor({state:'hidden'});
      const updated=await appointmentRow();
      requireThat(matches(updated,start,format)&&updated.version!==row.version,'CHANGE_NOT_SAVED');
      lastVersion=updated.version;
      return updated;
    }
    cleanup.push(['appointment',async()=>{
      if(!attempted)return;
      await identify(page);
      const current=await appointmentRow();
      if(matches(current,original.start,original.format))return;
      requireThat((!lastVersion||lastVersion===current.version)&&
        [original.start,appointment.next].some(t=>matches(current,t,'In person')),'UNEXPECTED_CHANGE');
      await calendar(page,current.start);
      await change(current,original.start,original.format);
      const restored=await appointmentRow();
      requireThat(matches(restored,original.start,original.format),'RESTORE_NOT_VERIFIED');
      report.slot.restoredStart=restored.start;
      report.slot.restoredFormat=restored.format;
      pass('Original appointment time, duration and format restored');
    }]);
    await open(original);
    await page.selectOption('#calendar-format','In person');
    await close();
    requireThat(same(await appointmentRow(),original)&&!blocked,'CANCEL_CHANGED_ROW');
    pass('Closed an unsaved edit without changing the appointment');
    step('format edit');
    const edited=await change(original,original.start,'In person');
    await card(page).locator('.team-calendar-staff').getByText('In Person',{exact:true}).waitFor();
    await screenshot('01-edited',card(page));
    pass('Changed Phone to In person on the same appointment');
    step('reschedule');
    const moved=await change(edited,appointment.next,edited.format);
    await calendar(page,moved.start);
    requireThat(same(await appointmentRow(),moved),'RELOAD_MISMATCH');
    report.slot.movedStart=moved.start;
    report.slot.movedFormat=moved.format;
    await open(moved);
    await screenshot('01-rescheduled',page.locator('#calendar-booking'));
    await close();
    pass('Reloaded the new time with the same client, coach, format, duration and booking ID');
    step('client link');
    await client();
    await screenshot('01-client',page.locator('.contact-drawer-topbar'));
    await page.click('#contact-close');
    pass('Clicked the appointment name and verified the exact client record');
  }

  try{
    requireThat(origin===preview&&item===1&&role==='coach'&&fixture?.isolatedMail===true,'UNEXPECTED_TARGET');
    requireThat(isFixture(member?.email)&&member.name&&uuid(member.contact)&&uuid(coach?.id)&&coach.name&&
      uuid(appointment?.id)&&instant(appointment.start),'INVALID_FIXTURE');
    if(item===1)requireThat(instant(appointment.next)&&!at(appointment.next,appointment.start),'INVALID_NEW_TIME');
    pages.set(page,{key:role,seat:coach});
    for(const [p,meta] of pages){
      requireThat(new URL(p.url()).origin===origin,'WRONG_PAGE');
      meta.route=fence(p);
      await p.route('**/*',meta.route);
    }
    await appointments();
    requireThat(!blocked,'UNEXPECTED_REQUEST');
    report.ok=true;
  }catch(error){report.failure=failed(error)}
  finally{
    for(const [name,restore] of cleanup.reverse()){
      step('restore '+name);
      try{await restore();report.cleanup[name]=true}
      catch(error){report.ok=false;report.cleanup[name]=false;report.restoreFailure=failed(error)}
    }
    for(const [p,meta] of pages){
      if(!meta.route)continue;
      try{
        for(const id of ['#calendar-close','#coaching-modal .coaching-close','#contact-close','#calendar-shared[open] summary']){
          const control=p.locator(id);
          if(await control.isVisible())await control.click({timeout:3000});
        }
      }catch{report.dialogCloseFailed=true}
      finally{await p.unroute('**/*',meta.route)}

    }
    if(blocked){report.ok=false;report.unexpectedRequest=true}
    report.ended=now();
  }
  return report;
};
