'use strict';
// #459 only. The caller owns sign-in, logout, fixture provisioning and retirement.
// Never pass credentials or a ticket to this helper. All mutations come from the
// actual portal controls and are matched against a single expected request.
const {isDeepStrictEqual: same}=require('node:util');
const {randomUUID}=require('node:crypto');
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
const edit='edit_calendar_appointment',share='set_coach_team_share',switchCoach='switch_primary_coach',saveMission='set_client_health_mission';
const getMission='get_client_health_mission',teams='shared_coach_teams';
const reads=new Set(['get_my_staff_access','check_schedule_capacity',teams,getMission,'read_coaching_habit_checkins',
  'coach_member_profile','coach_work_nutrition_signals','coach_get_bowel_day','coach_get_client_meals',
  'admin_get_client_health_metric_configuration','admin_get_client_health_metric_trend','admin_get_client_health_progress_review',
  'admin_get_client_nutrition_day','admin_get_client_nutrition_targets','admin_get_client_nutrition_trends',
  'list_vitality_assessment_reviews','member_recovery_status','member_recovery_summary','production_client_enrollment_state',
  'production_client_plan_options','staff_agreement_plans','owner_billing_report','owner_billing_roster']);

module.exports=async function walk({page,role,origin,item,fixture,shot,delegatePage,delegateShot=shot}){
  const report={ok:false,item,role,started:now(),steps:[],requests:[],images:[],cleanup:{}};
  const {owner,coach,delegate,member,membership,mission,appointment}=fixture||{};
  const pages=new Map();
  let phase='fixture',permission,blocked=false;
  const step=name=>{phase=name};
  const pass=name=>report.steps.push({name,time:now()});
  const failed=error=>({phase,code:error?.reason||(error?.name==='TimeoutError'?'TIMEOUT':'CHECK_FAILED')});
  const cleanup=[];
  async function screenshot(name,locator){
    for(let tries=0;;tries++){
      requireThat(new URL(locator.page().url()).origin===preview,'WRONG_PAGE');
      try{await (locator.page()===delegatePage?delegateShot:shot)(name,locator);break}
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
        if(permission&&p===page&&url.href===rest+'rpc/'+permission.name&&!permission.sent){
          let body;
          try{body=req.postDataJSON()}catch{}
          if(same(body,permission.body)){
            permission.sent=true;
            permission.onSend?.();
            return route.fallback();
          }
        }
        if([edit,share,switchCoach,saveMission,'schedule_calendar_appointment','update_team_calendar_item'].includes(name))blocked=true;
      }
      return route.abort('blockedbyclient').catch(()=>{});
    };
  }
  async function identify(p){
    const {key,seat}=pages.get(p);
    const valid=await p.evaluate(async ({origin,project,test,role,id,item})=>{
      const c=window.RVA_ENV,portal=window.RA_PORTAL;
      if(location.origin!==origin||c?.environment!=='staging'||c.appOrigin!==origin||c.projectRef!==project||
         c.supabaseUrl!==test||c.paymentMode!=='synthetic')return false;
      const label=document.getElementById('staff-role')?.textContent.trim().toLowerCase();
      const needed=['crm.view','coaching.view','coaching.manage'];
      if(role==='owner')needed.push('staff.manage');
      if(item===5)needed.push('health.private.view');
      const active=()=>portal?.isStaffSessionCurrent?.(portal.captureStaffSession())&&portal.currentUserId()===id&&
        portal.currentStaffRole()===role&&label===role&&needed.every(k=>portal.hasPermission(k)===true);
      if(!active())return false;
      const {data,error}=await portal.authClient.auth.getUser();
      return !error&&data.user?.id===id&&data.user.email?.endsWith('@example.invalid')&&active();
    },{origin,project,test,role:key==='owner'?'owner':'coach',id:seat.id,item});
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
  async function confirm(trigger,text,accept=true){
    let matched=false;
    const handle=async dialog=>{
      matched=dialog.type()==='confirm'&&dialog.message()===text;
      if(matched&&accept)await dialog.accept();else await dialog.dismiss();
    };
    page.once('dialog',handle);
    try{await trigger.click();requireThat(matched,'WRONG_CONFIRMATION')}
    finally{page.off('dialog',handle)}
  }
  function card(p){
    return p.locator('#team-calendar-list .team-calendar-item').filter({
      has:button(p,'Open client: '+member.name)
    });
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
    await open(moved);
    await screenshot('01-rescheduled',page.locator('#calendar-booking'));
    await close();
    pass('Reloaded the new time with the same client, coach, format, duration and booking ID');
    step('client link');
    await client();
    await screenshot('01-client',page.locator('.contact-drawer-topbar'));
    pass('Clicked the appointment name and verified the exact client record');
  }

  async function healthMission(){
    const labels=['Non-negotiable habit 1','Focus areas','Recommendations'];
    const stage=page.locator('#client-health-mission fieldset').filter({hasText:'Current milestone.'});
    const stageOf=data=>data.milestones.find(s=>s.status==='active');
    const textOf=s=>[s.habits[0].title,s.focus_areas,s.recommendations];
    const contents=data=>data.milestones.map(s=>({day:s.day,target:s.target,
      habits:s.habits.map(h=>h.title),focus_areas:s.focus_areas,recommendations:s.recommendations}));
    const progress=data=>data.milestones.map(s=>s.habits.map(h=>[h.id,h.completed_days]));
    async function load(){
      await calendar(page,appointment.start);
      await appointmentRow();
      const data=await watch(page,getMission,client);
      requireThat(data?.id===mission&&data.state==='active'&&data.can_manage&&data.can_view_completion&&
        data.revision&&!data.can_edit_start&&same(data.milestones.map(m=>m.day),[10,20,30,40])&&
        data.milestones.every(m=>m.habits.length===4)&&stageOf(data)?.can_revise,'ACTIVE_MISSION_REQUIRED');
      await page.click('#client-manage-coaching');
      await page.click('#client-health-mission summary');
      await stage.waitFor();
      requireThat(await page.isDisabled('#client-health-mission-start'),'START_NOT_LOCKED');
      for(const [i,ms] of data.milestones.entries()){
        if(ms.status==='elapsed')requireThat(await page.locator('#client-health-mission fieldset').nth(i)
          .locator('textarea').first().isDisabled(),'PAST_STAGE_UNLOCKED');
      }
      for(const [i,label] of labels.entries()){
        requireThat(await stage.getByLabel(label).inputValue()===textOf(stageOf(data))[i],'GUIDANCE_MISMATCH');
      }
      return data;
    }
    step('active mission eligibility');
    const original=await load();
    const before=contents(original), after=contents(original);
    const day=stageOf(original).day;
    const values=textOf(stageOf(original));
    const marker=randomUUID().slice(0,8);
    const edits=['Take a short walk outside.','Daily movement.','Choose a quiet route.'].map(s=>s+' TEST '+marker);
    const next=after.find(m=>m.day===day);
    [next.habits[0],next.focus_areas,next.recommendations]=edits;
    const matches=(data,expected)=>data.id===original.id&&data.starts_on===original.starts_on&&
      stageOf(data)?.day===day&&same(contents(data),expected)&&same(progress(data),progress(original));
    let attempted=false,revision;
    async function save(data,words,expected){
      for(const [i,label] of labels.entries())await stage.getByLabel(label).fill(words[i]);
      const body={p_contact_id:member.contact,p_starts_on:data.starts_on,
        p_milestones:expected.map(m=>({...m,revision:data.revision}))};
      const result=await submit(saveMission,body,()=>page.click('#client-health-mission-form button[type=submit]'),
        ()=>{attempted=true});
      requireThat(result?.revision&&result.revision!==data.revision&&matches(result,expected),'MISSION_SAVE_MISMATCH');
      await page.locator('#client-health-mission-status').filter({hasText:'Health Mission saved.'}).waitFor();
      return result.revision;
    }
    cleanup.push(['mission',async()=>{
      if(!attempted)return;
      const current=await load();
      if(matches(current,before))return;
      requireThat(matches(current,after)&&(!revision||revision===current.revision),'UNEXPECTED_CHANGE');
      await save(current,values,before);
      requireThat(matches(await load(),before),'RESTORE_MISMATCH');
      pass('Restored all original mission text and verified the check-ins after reload');
    }]);
    requireThat(Number.isInteger(original.current_day)&&original.current_day>=1&&original.current_day<=40,'INVALID_MISSION_DAY');
    report.activeDay=original.current_day;
    report.priorCheckIn=stageOf(original).habits[0].completed_days>0;
    pass('Verified the active editable stage and locked start date');
    step('mission changes');
    revision=await save(original,edits,after);
    pass('Saved one non-negotiable habit, focus areas and recommendations');
    step('mission reload');
    const reloaded=await load();
    requireThat(revision===reloaded.revision&&matches(reloaded,after),'RELOAD_MISMATCH');
    await screenshot('05-active-mission',stage);
    pass('Reopened all three changes with the original start, habit IDs and completion counts');
  }

  async function teamAccess(){
    step('team eligibility');
    await Promise.all([calendar(page,appointment.start),calendar(delegatePage,appointment.start)]);
    const slot=await appointmentRow();
    requireThat(at(slot.start,appointment.start),'APPOINTMENT_TIME_MISMATCH');
    const eligible=await page.evaluate(async ({coach,contact})=>{
      // Only a dedicated synthetic roster is eligible for this grant.
      const client=window.RA_PORTAL.authClient;
      const [otherClients,otherBookings]=await Promise.all([
        client.from('client_coach_assignments').select('contact_id',{head:true,count:'exact'})
          .eq('coach_user_id',coach).eq('status','active').neq('contact_id',contact),
        client.from('admin_team_calendar').select('item_id',{head:true,count:'exact'})
          .eq('staff_user_id',coach).eq('status','scheduled').neq('contact_id',contact)
      ]);
      return [otherClients,otherBookings].every(r=>!r.error&&r.count===0);
    },{coach:coach.id,contact:member.contact});
    requireThat(eligible,'ROSTER_NOT_ISOLATED');
    async function assignment(){
      return page.evaluate(async ({contact,membership})=>{
        const client=window.RA_PORTAL.authClient;
        const [m,a,link]=await Promise.all([
          client.from('client_memberships').select('assigned_coach_id').eq('id',membership)
            .eq('primary_contact_id',contact).eq('status','active').single(),
          client.from('client_access').select('membership_id').eq('membership_id',membership)
            .eq('contact_id',contact).eq('status','active').single(),
          client.from('client_coach_assignments').select('coach_user_id').eq('membership_id',membership)
            .eq('contact_id',contact).eq('role','primary').eq('status','active').single()
        ]);
        if(m.error||a.error||link.error||a.data?.membership_id!==membership||
           m.data?.assigned_coach_id!==link.data?.coach_user_id)return null;
        return m.data.assigned_coach_id;
      },{contact:member.contact,membership});
    }
    requireThat(await assignment()===coach.id,'PRIMARY_COACH_MISMATCH');
    async function shared(p){
      const open=await p.locator('#calendar-shared').evaluate(node=>node.open);
      return watch(p,teams,()=>p.click(open?'#calendar-refresh':'#calendar-shared summary'));
    }
    const granted=list=>list.manager&&list.grants.some(g=>g.coach_id===coach.id&&g.staff_id===delegate.id);
    const received=list=>list.teams.find(t=>t.coach===coach.name);
    const [start,prior]=await Promise.all([shared(page),shared(delegatePage)]);
    requireThat(start.manager&&!granted(start)&&!received(prior),'PREEXISTING_OR_INELIGIBLE_GRANT');
    const grant=page.locator('#calendar-grants p').filter({hasText:delegate.name}).filter({hasText:coach.name});
    const section=delegatePage.locator('#calendar-rosters section').filter({hasText:coach.name});
    const form=page.locator('#calendar-share-form button');
    const prompt=enabled=>(enabled?'Share':'Stop sharing')+' '+coach.name+'’s calendar and client list with '+delegate.name+'?';
    let attempted=false;
    async function change(enabled){
      const result=await submit(share,{p_coach:coach.id,p_staff:delegate.id,p_enabled:enabled},
        ()=>confirm(enabled?form:button(grant,'Remove access'),prompt(enabled)),()=>{attempted=true});
      requireThat(result===true,'SHARE_NOT_CONFIRMED');
      await grant.waitFor({state:enabled?'visible':'hidden'});
    }
    async function revoke(){
      if(!attempted)return;
      await identify(page);
      if(granted(await shared(page)))await change(false);
      requireThat(!granted(await shared(page))&&!received(await shared(delegatePage)),'SHARE_NOT_REVOKED');
      await section.waitFor({state:'detached'});
      attempted=false;
      pass('Revoked access and confirmed its removal as both seats');
    }
    cleanup.push(['sharing',revoke]);
    step('calendar and roster grant');
    await page.selectOption('#calendar-share-coach',coach.id);
    await page.selectOption('#calendar-share-staff',delegate.id);
    await change(true);
    await screenshot('02-granted',grant);
    pass('Granted the named synthetic staff seat access to the coach calendar and roster');
    step('recipient read');
    const team=received(await shared(delegatePage));
    requireThat(team?.roster?.length===1&&team.roster[0]===member.name&&
      team.appointments?.every(a=>a.name===member.name)&&
      team.appointments.some(a=>at(a.start,slot.start)&&at(a.end,slot.end)),'DELEGATED_VIEW_MISMATCH');
    await section.locator('p').filter({hasText:member.name}).waitFor();
    await section.locator('li').filter({hasText:member.name}).first().waitFor();
    requireThat(await section.locator('button,a').count()===0,'UNEXPECTED_DELEGATED_CONTROL');
    await screenshot('02-delegated-team',section);
    pass('Recipient saw the synthetic client in the roster and the appointment at the correct time');
    step('revoke');
    await revoke();

    const coachName=page.locator('#client-assigned-coach');
    const selector=page.locator('#coaching-primary-coach');
    const save=page.locator('#coaching-save-coach');
    let switched=false;
    async function switchTo(from,to,decline=false){
      await coachName.filter({hasText:from.name}).waitFor();
      await page.click('#client-manage-coaching');
      requireThat(await selector.inputValue()===from.id&&await selector.isEnabled(),'ASSIGNMENT_NOT_EDITABLE');
      await selector.selectOption(to.id);
      const message='Switch this client’s coach from '+from.name+' to '+to.name+'?';
      if(decline){
        await confirm(save,message,false);
        requireThat(!blocked&&await assignment()===from.id,'CANCEL_CHANGED_ASSIGNMENT');
        pass('Declining confirmation kept the assigned coach');
      }
      const result=await submit(switchCoach,{p_contact:member.contact,p_membership:membership,p_previous:from.id,p_coach:to.id},
        ()=>confirm(save,message),()=>{switched=true});
      requireThat(result===to.id,'SWITCH_NOT_CONFIRMED');
      await coachName.filter({hasText:to.name}).waitFor();
      requireThat(await assignment()===to.id,'ASSIGNMENT_MISMATCH');
    }
    cleanup.push(['assignment',async()=>{
      if(!switched)return;
      await identify(page);
      const assigned=await assignment();
      if(assigned===coach.id)return;
      requireThat(assigned===delegate.id,'UNEXPECTED_ASSIGNEE');
      await calendar(page,slot.start);
      await appointmentRow();
      await client();
      await switchTo(delegate,coach);
      await screenshot('02-restored',coachName.locator('..'));
      pass('Restored the original primary coach and verified the active assignment');
    }]);
    step('switch primary coach');
    await client();
    await switchTo(coach,delegate,true);
    await calendar(page,slot.start);
    requireThat(same(await appointmentRow(),slot),'APPOINTMENT_REASSIGNED');
    await client();
    await coachName.filter({hasText:delegate.name}).waitFor();
    await screenshot('02-switched',coachName.locator('..'));
    pass('Reopened the client with the new coach and confirmed the booked appointment stayed with its coach');
  }

  try{
    requireThat(origin===preview&&[1,2,5].includes(item)&&role===(item===2?'owner':'coach'),'UNEXPECTED_TARGET');
    requireThat(isFixture(member?.email)&&member.name&&uuid(member.contact)&&uuid(coach?.id)&&coach.name&&
      uuid(appointment?.id)&&instant(appointment.start),'INVALID_FIXTURE');
    if(item===1)requireThat(instant(appointment.next)&&!at(appointment.next,appointment.start),'INVALID_NEW_TIME');
    if(item===5)requireThat(uuid(mission),'INVALID_MISSION');
    pages.set(page,{key:role,seat:role==='owner'?owner:coach});
    if(item===2){
      requireThat(uuid(owner?.id)&&uuid(delegate?.id)&&delegate.name&&coach.name!==delegate.name&&uuid(membership)&&
        new Set([owner.id,delegate.id,coach.id]).size===3&&delegatePage&&page.context()!==delegatePage.context(),'SEPARATE_SEATS_REQUIRED');
      pages.set(delegatePage,{key:'delegate',seat:delegate});
    }
    for(const [p,meta] of pages){
      requireThat(new URL(p.url()).origin===origin,'WRONG_PAGE');
      meta.route=fence(p);
      await p.route('**/*',meta.route);
    }
    if(item===1)await appointments();
    if(item===2)await teamAccess();
    if(item===5)await healthMission();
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
