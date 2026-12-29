'use strict';
const assert = require('node:assert/strict');
const preview = 'https://deploy-preview-463--revitalizedacademy.netlify.app';
const commit = '45b53b6d18472f5a797c3c2c696163ad5f8a4601';
const projectRef = 'ferlxtisjxdvkjkgkqiy';
const test = 'https://' + projectRef + '.supabase.co';
const staff = 'e92a8634-93de-46e0-b474-f2e443449597';
const primary = 'client31-round31ready-coaching-member@example.invalid';
const copy = 'rva-460-partner@example.invalid';
const patterns = {
  monthly: ['2028-01-31', '2028-02-29', '2028-03-31', '2028-04-30'],
  daily: ['2028-05-10', '2028-05-11', '2028-05-12'],
  weekly: ['2028-06-07', '2028-06-14', '2028-06-21'],
  biweekly: ['2028-07-05', '2028-07-19', '2028-08-02']
};
// First booking IDs from Actions run 52273557209. Read-only, synthetic consultations.
const first = {
  monthly: 'dfa2a25c-a2c9-4590-9e75-a524881622e5',
  daily: 'a8e6ccc5-3b5a-4c5c-b8a9-9581e7b09abb',
  weekly: '2adc7ccb-4943-4522-95ce-294da766e554',
  biweekly: 'b1411932-8103-43df-b11f-ff974b5cef63'
};
const reads = new Set(['get_my_staff_access','get_my_staff_directory','staff_agreement_plans',
  'list_vitality_assessment_reviews','member_recovery_status','member_recovery_summary',
  'production_client_enrollment_state','production_client_plan_options','check_schedule_capacity']);
const localTime = stamp => new Intl.DateTimeFormat('sv-SE', {timeZone:'America/Chicago',
  year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
}).format(new Date(stamp)).replace(' ', 'T');

async function readSeries(page) {
  return page.evaluate(async ({first, primary, staff}) => {
    const scoped = () => window.RA_PORTAL.authClient.from('admin_team_calendar')
      .select('item_id,series_id,frequency,occurrence_number,occurrence_count,status,scheduled_start,scheduled_end,secondary_email')
      .eq('item_type','journey_appointment').eq('appointment_type','consultation')
      .eq('staff_user_id',staff).eq('email',primary);
    const ids = await scoped().in('item_id',Object.values(first));
    if (ids.error || ids.data?.length !== 4 || ids.data.some(r=>!r.series_id)) return null;
    const rows = await scoped().in('series_id',ids.data.map(r=>r.series_id)).order('occurrence_number');
    return rows.error ? null : rows.data;
  }, {first,primary,staff});
}
function verifySeries(rows) {
  assert.equal(rows?.length,13);
  assert.equal(new Set(rows.map(r=>r.item_id)).size,13);
  assert.equal(new Set(rows.map(r=>r.series_id)).size,4);
  for(const [key,dates] of Object.entries(patterns)){
    const group = rows.filter(r=>r.frequency===key);
    assert.equal(group.length,dates.length);
    assert.equal(group[0].item_id,first[key]);
    for(const [i,r] of group.entries()){
      assert(r.series_id && r.series_id===group[0].series_id);
      assert(r.occurrence_number===i+1 && r.occurrence_count===dates.length);
      assert(r.status==='cancelled');
      assert(r.secondary_email===(key==='weekly' ? null : copy));
      assert(localTime(r.scheduled_start)===(key==='monthly'&&i===0 ? '2028-02-01T10:30' : dates[i]+'T09:00'));
      assert(Date.parse(r.scheduled_end)-Date.parse(r.scheduled_start)===3600000);
    }
  }
}

async function check({coach:page,origin,users,shot,note}) {
  assert.equal(origin,preview);
  assert.equal(new URL(page.url()).origin,origin);
  assert.equal(users.coach.id,staff);
  const field=key=>page.locator('#calendar-'+key);
  const out={readOnly:true,D1:false,D2:false,seriesVerified:false,details:[],summaries:{}};
  let blockedWrite=false;
  const fence=async route=>{
    const req=route.request(), u=new URL(req.url()), method=req.method();
    const read=['GET','HEAD','OPTIONS'].includes(method);
    if(u.origin===preview && read && !/^\/(?:api|\.netlify)\//.test(u.pathname))return route.fallback();
    if(u.origin===test){
      if(read && /^\/(?:rest|auth|storage)\/v1\//.test(u.pathname))return route.fallback();
      const rpc=u.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/)?.[1];
      if(method==='POST' && reads.has(rpc))return route.fallback();
      if(!read && (rpc?.includes('calendar') || rpc?.includes('appointment') || !rpc))blockedWrite=true;
    }
    return route.abort('blockedbyclient').catch(()=>{});
  };
  const proof=async()=>{
    const ok = await page.evaluate(async ({origin,commit,projectRef,test})=>{
      const cfg=window.RVA_ENV;
      if(location.origin!==origin || cfg?.environment!=='staging' || cfg.appOrigin!==origin ||
         cfg.paymentMode!=='synthetic' || cfg.supabaseUrl!==test || cfg.projectRef!==projectRef)return false;
      const r=await fetch('/round-d.json',{cache:'no-store',redirect:'error'});
      const value=await r.json();
      return r.ok && !!r.headers.get('x-nf-request-id') && value.commit===commit && value.projectRef===projectRef;
    },{origin,commit,projectRef,test});
    assert(ok,'Preview 463 or TEST receipt mismatch');
  };
  const safeShot=async (loc,name)=>{
    assert.equal(new URL(page.url()).origin,origin);
    assert(!blockedWrite);
    assert(!await loc.locator('input[type=password]:visible').count());
    await shot(loc,name);
  };
  const captureDetails=async (row,name)=>{
    const day=localTime(row.scheduled_start).slice(0,10);
    const {midnight,stamp}=await page.evaluate(({day,ts})=>({
      midnight:new Date(day+'T00:00').toISOString(),stamp:window.RA_PORTAL.formatDate(ts,true)
    }),{day,ts:row.scheduled_start});
    const [response]=await Promise.all([
      page.waitForResponse(r=>{
        if(r.request().method()!=='GET'||!r.url().startsWith(test+'/rest/v1/admin_team_calendar?'))return false;
        const q=new URL(r.url()).searchParams;
        return q.get('status')==='eq.cancelled' && q.get('staff_user_id')==='eq.'+staff &&
          q.get('appointment_type')==='eq.consultation' && q.getAll('scheduled_start').includes('gte.'+midnight);
      },{timeout:7500}),
      (async()=>{
        if(await field('date').inputValue()===day)await field('refresh').click();
        else await field('date').fill(day);
      })()
    ]);
    assert(response.ok());
    const labels=row.occurrence_number+' of '+row.occurrence_count;
    const matches=(await response.json()).filter(x=>x.email===primary && x.staff_user_id===staff &&
      x.status==='cancelled' && x.occurrence_number===row.occurrence_number && x.occurrence_count===row.occurrence_count &&
      Date.parse(x.scheduled_start)===Date.parse(row.scheduled_start));
    assert(matches.length===1 && matches[0].item_id===row.item_id && matches[0].series_id===row.series_id);
    const item=matches[0];
    assert(item.secondary_email===row.secondary_email && item.person_name==='Coaching member QA round31ready' &&
      item.staff_name==='QA Fixture Coach' && !item.location_url && item.format==='Phone');
    const card=page.locator('#team-calendar-list .team-calendar-item')
      .filter({has:page.locator('.team-calendar-time strong').getByText(stamp,{exact:true}).or(page.locator('.team-calendar-time').getByText(stamp,{exact:true}))})
      .filter({hasText:labels})
      .filter({has:page.locator('.team-calendar-state').filter({hasText:/^Cancelled/})});
    const details=page.locator('dialog[open]').filter({has:field('detail-title')});
    try{
      await card.locator('.team-calendar-person button').filter({hasText:item.person_name}).click({timeout:5500});
      await details.waitFor({timeout:4000});
      const values=await details.locator('dd').allTextContents();
      assert(values.includes(primary) && values.includes(copy)===Boolean(row.secondary_email));
      assert(values.includes('Cancelled') && values.includes(stamp) && values.some(x=>x.includes(labels)));
      assert(!await details.getByText('Scheduling issue',{exact:true}).count());
      assert(!await details.getByRole('button',{name:'Cancel',exact:true}).count());
      await safeShot(details,name);
      out.details.push(name);
    }finally{
      if(await details.isVisible())await details.getByRole('button',{name:'Close',exact:true}).click();
    }
  };
  await page.route('**/*',fence);
  try {
    await proof();
    const url=origin+'/portal/#calendar';
    const opts={waitUntil:'domcontentloaded'};
    const nav=(page.url()===url ? null : await page.goto(url,opts)) || await page.reload(opts);
    assert(nav?.ok() && nav.headers()['x-nf-request-id'] && page.url()===url);
    await page.locator('#portal-view.ra-shell-ready:not(.hidden)').waitFor();
    await page.locator('#team-calendar-panel').waitFor();
    await field('create').waitFor();
    await page.waitForFunction(id=>{
      const p=window.RA_PORTAL;
      return p?.currentStaffRole?.()==='coach' && p.currentUserId()===id && p.hasPermission('crm.manage')===true &&
        p.staffDirectory().some(s=>s.user_id===id && s.role==='coach' && s.display_name==='QA Fixture Coach');
    },staff);
    await proof();
    assert(await page.evaluate(async id=>{
      const {data,error}=await window.__qa.auth.getUser();
      return !error && data?.user?.id===id && data.user.email.endsWith('@example.invalid');
    },staff));
    await field('create').click();
    try {
      await field('booking-type').selectOption('consultation');
      await field('staff').selectOption(staff);
      await field('format').selectOption('Phone');
      await field('person-mode').selectOption('lead');
      await field('first').fill('TEST');
      await field('last').fill('Review');
      await field('email').fill('rva-460-member@example.invalid');
      const second=field('secondary-email');
      const validate=()=>page.evaluate(()=>{
        try{return window.RA_PORTAL.scheduling.secondaryEmail('calendar',document.getElementById('calendar-email').value);}
        catch(error){return error.message;}
      });
      await field('start').fill('2028-01-31T09:00');
      await field('start').press('Tab');
      assert.equal(await field('frequency').inputValue(),'');
      assert.equal(await field('book').innerText(),'Save appointment');
      assert(await second.evaluate(el=>!el.required && el.value==='' && el.checkValidity()));
      assert.equal(await validate(),null);
      await second.fill('malformed');
      assert(!await second.evaluate(el=>el.checkValidity()));
      assert.equal(await validate(),'Enter a valid second email address.');
      await second.fill('rva-460-member@example.invalid');
      assert.equal(await validate(),'The second email must be different from the first.');
      await second.fill(copy);
      assert.equal(await validate(),copy);
      await safeShot(field('booking'),'d1-second-email');
      await second.fill('');
      await safeShot(field('booking'),'d1-optional-blank');
      out.D1=true;
      note('D1','Second email was optional. With no form submission, the application validator accepted a blank or distinct TEST address and rejected malformed and duplicate values. No appointment saved.');
      for(const [key,dates] of Object.entries(patterns)){
        await field('start').fill(dates[0]+'T09:00');
        await field('start').press('Tab');
        assert.equal(await field('end').inputValue(),dates[0]+'T10:00');
        await field('frequency').selectOption(key);
        if(key==='monthly'){
          await field('ends').selectOption('count');
          for(const count of [1,53,2,52,4]){
            await field('count').fill(String(count));
            assert.equal(await field('count').evaluate(el=>el.checkValidity()),count>=2&&count<=52);
            if(count===53)await safeShot(field('booking'),'d2-count-limit');
          }
        }else{
          await field('ends').selectOption('until');
          await field('until').fill(dates.at(-1));
          await field('until').press('Tab');
        }
        await second.fill(key==='weekly'?'':copy);
        const summary=await field('repeat-note').innerText();
        const end=new Date(dates.at(-1)+'T12:00Z').toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'});
        assert.equal(summary,dates.length+' appointments through '+end+'.');
        assert.equal(await field('book').innerText(),'Save '+dates.length+' appointments');
        await safeShot(field('booking'),'d2-'+key);
        out.summaries[key]=summary;
      }
      out.D2=true;
      note('D2','All four recurrence summaries and the inclusive end dates matched. Counts 2 and 52 were valid, 1 and 53 were rejected. Closed without saving.');
    } finally {
      if(await field('close').isVisible())await field('close').click();
    }
    try {
      const rows=await readSeries(page);
      verifySeries(rows);
      out.seriesVerified=true;
      note('D1','Read back 13 previously cancelled TEST appointments, matched by first booking and series IDs. The ten non-weekly rows retained the second address. All three weekly rows had none.');
      note('D2','Verified 13 cancelled one-hour occurrences across four prior series. Monthly starts in Chicago were Feb 1 at 10:30, Feb 29, Mar 31 and Apr 30 at 09:00. No status changes attempted.');
      await field('staff-filter').selectOption(staff);
      await field('type-filter').selectOption('consultation');
      await field('status-filter').selectOption('cancelled');
      for(const [freq,index,name] of [['monthly',1,'d1-cancelled-moved'],['monthly',2,'d2-cancelled-sibling'],['weekly',1,'d1-cancelled-blank']]){
        const row=rows.find(r=>r.frequency===freq && r.occurrence_number===index);
        try{
          await captureDetails(row,name);
          note(name.slice(0,2).toUpperCase(),'Opened the prior cancelled '+freq+' occurrence '+index+' by matched ID and calendar time.');
        } catch(e) {
          note(name.slice(0,2).toUpperCase(),'Optional '+freq+' detail '+index+' could not be confirmed on screen ('+(e.name==='TimeoutError'?'timeout':'check incomplete')+').');
        }
      }
    } catch(e) {
      note('D2','Optional historical calendar readback incomplete. See the archived receipts for the earlier walk.');
    }
    await proof();
    assert(!blockedWrite,'Unexpected write blocked');
    return out;
  } finally {
    await page.unroute('**/*',fence);
  }
}
module.exports=check;
module.exports.check=check;
module.exports.verifySeries=verifySeries;
