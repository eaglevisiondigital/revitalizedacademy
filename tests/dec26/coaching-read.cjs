'use strict';
// Diagnostics only. No write RPCs, grants, contact drawers, screenshots or credentials.
// A successful read does not prove any edit, reassignment or sharing action.
const assert = require('node:assert/strict');
const project = 'ferlxtisjxdvkjkgkqiy';
const test = 'https://' + project + '.supabase.co';

module.exports = async function ({page,role,origin}) {
  assert.equal(origin,'https://deploy-preview-459--revitalizedacademy.netlify.app');
  assert(['coach','owner'].includes(role) && new URL(page.url()).origin===origin);
  if(new URL(page.url()).pathname!=='/portal/')await page.goto(origin+'/portal/');
  await page.locator('#portal-view.ra-shell-ready:not(.hidden)').waitFor();
  await page.waitForFunction(()=>Object.keys(window.RA_PORTAL?.permissions?.()||{}).length>0,
    null,{timeout:8000}).catch(()=>{});
  return page.evaluate(async ({origin,role,project,test})=>{
    const env=window.RVA_ENV, p=window.RA_PORTAL;
    const current=()=>location.origin===origin && env?.appOrigin===origin && env.environment==='staging' &&
      env.projectRef===project && env.supabaseUrl===test && env.paymentMode==='synthetic' &&
      p?.captureStaffSession?.() && p.currentStaffRole?.()===role &&
      document.getElementById('staff-role')?.textContent.trim().toLowerCase()===role;
    if(!current())throw Error('TEST staff session required');
    const client=p.authClient;
    const {data,error}=await client.auth.getUser();
    const actor=data?.user;
    if(error||!actor?.email?.endsWith('@example.invalid')||actor.id!==p.currentUserId())
      throw Error('Synthetic TEST identity required');

    const has=id=>!!document.getElementById(id);
    const permissions=Object.fromEntries(['crm.view','coaching.view','coaching.manage','staff.manage','health.private.view']
      .map(k=>[k,p.hasPermission(k)===true]));
    const seats=p.staffDirectory().filter(s=>/^(?:QA Fixture\b|RVA (?:Owner|Coach|Delegate) [a-f0-9]{6}$)/i.test(s.display_name));
    const coaches=seats.filter(s=>s.role==='coach');
    const report={
      readOnly:true,actionProof:false,role,permissions,
      fixtureLabels:{coaches:coaches.length,owners:seats.filter(s=>s.role==='owner').length,
        secondCoach:coaches.length>=2,labelsOnly:true},
      controls:{calendar:has('team-calendar-panel')&&has('calendar-date'),edit:typeof p.scheduling?.edit==='function'&&has('calendar-booking'),
        sharing:has('calendar-shared')&&has('calendar-share-form'),switchCoach:has('coaching-primary-coach')&&has('coaching-save-coach'),
        mission:has('client-health-mission-form')&&has('client-health-mission-stages')},
      schema:{status:null,advertised:null},mission:{checked:0,active:0,revision:0,revisable:0}
    };
    const signal=()=>AbortSignal.timeout(8000);
    const read=async query=>{
      try{return await query.abortSignal(signal())}catch{return {error:true,status:0}}
    };
    const result=r=>({status:r.status||0,ok:!r.error && r.status>=200 && r.status<300});
    // Inspect only the published contracts for this feature. An unavailable
    // schema is unknown, never evidence that a migration is missing.
    async function contracts(){
      try{
        const response=await client.rest.fetch(test+'/rest/v1/',{method:'GET',redirect:'error',cache:'no-store',
          headers:{Accept:'application/openapi+json'},signal:signal()});
        report.schema.status=response.status;
        if(!response.ok)return;
        const {paths}=await response.json();
        if(!paths?.['/admin_team_calendar'])return;
        const names=['edit_calendar_appointment','shared_coach_teams','set_coach_team_share',
          'switch_primary_coach','get_client_health_mission','set_client_health_mission'];
        report.schema.advertised=Object.fromEntries(names.map(name=>[name,!!paths['/rpc/'+name]]));
      }catch{/* No schema access for this role. */}
    }
    async function calendar(){
      // HEAD returns counts, never appointments, client names or roster details.
      const rows=client.from('admin_team_calendar').select('item_id',{head:true,count:'exact'})
        .ilike('email','%@example.invalid').eq('status','scheduled');
      if(role==='coach')rows.eq('staff_user_id',actor.id);
      const now=Date.now();
      const [appointments,shared]=await Promise.all([
        read(rows),
        read(client.rpc('shared_coach_teams',{p_start:new Date(now).toISOString(),
          p_end:new Date(now+86400000).toISOString()},{head:true}))
      ]);
      report.calendar={...result(appointments),scheduledSynthetic:appointments.count??null,ownOnly:role==='coach'};
      report.sharedRead=result(shared);
    }
    async function mission(){
      // Restrict the query on the server before retrieving even a synthetic ID.
      const q=client.from('contacts').select('id').eq('record_kind','crm').ilike('email','%@example.invalid')
        .or('and(first_name.eq.QA,last_name.ilike.Fixture*),email.like.dec26-member-*@example.invalid')
        .limit(10);
      if(role==='coach')q.eq('assigned_to',actor.id);
      const contacts=await read(q);
      const m=report.mission;
      m.contactsRead=result(contacts);
      if(!m.contactsRead.ok)return;
      const ids=contacts.data.map(row=>row.id);
      m.fixtureContacts=ids.length;
      if(!ids.length)return;
      const active=await read(client.from('client_access').select('contact_id').in('contact_id',ids)
        .eq('status','active').not('membership_id','is',null));
      m.accessRead=result(active);
      if(!m.accessRead.ok)return;
      const eligible=active.data.filter(row=>ids.includes(row.contact_id));
      m.activeAccess=eligible.length;
      if(role!=='coach'||!permissions['coaching.view']||!permissions['health.private.view'])return;
      m.readStatuses=[];
      for(const row of eligible.slice(0,3)){
        if(!current()||p.currentUserId()!==actor.id)throw Error('Session changed');
        const r=await read(client.rpc('get_client_health_mission',{p_contact_id:row.contact_id},{get:true}));
        m.readStatuses.push(result(r));
        if(r.error)continue;
        m.checked++;
        if(r.data?.state!=='active')continue;
        m.active++;
        if(r.data.revision)m.revision++;
        if(r.data.can_manage && r.data.revision && r.data.milestones?.some(x=>x.status==='active'&&x.can_revise===true))m.revisable++;
      }
    }
    await Promise.all([contracts(),calendar(),mission()]);
    if(!current()||p.currentUserId()!==actor.id)throw Error('Session changed');
    return report;
  },{origin,role,project,test});
};
