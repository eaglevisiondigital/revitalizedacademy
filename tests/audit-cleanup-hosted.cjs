'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');

// Only the already-readable rows are simulated. The owner list, query filters,
// role checks and hint renderer run in the preview's actual directory script.
function syntheticDirectory() {
  const rows=[
    {id:'domain',first_name:'Alex',last_name:'Lane',email:'alex@example.invalid'},
    {id:'mailbox',first_name:'Pat',last_name:'Lee',email:'junk@school.edu'},
    {id:'name',first_name:'Demo',last_name:'Client 3'},
    {id:'all',first_name:'Sample',last_name:'User',email:'test+12@example.invalid'},
    {id:'clean1',first_name:'Tess',last_name:'Testerman',email:'contest@school.edu'},
    {id:'clean2',first_name:'Pat',last_name:'Sample',email:'tester@school.edu'},
    {id:'clean3',first_name:'Alex',last_name:'Lane',email:'alex@example.org.school.edu'}
  ].map(row=>Object.freeze(row));
  const appointments=rows.map(({id,first_name,last_name,email})=>Object.freeze({
    item_type:'journey_appointment',item_id:'appointment-'+id,contact_id:id,email,
    person_name:first_name+' '+last_name,scheduled_start:'2026-12-20T16:00:00Z',
    appointment_type:'consultation',status:'scheduled'
  }));
  const client={from(table){
    const q={
      select(columns){this.columns=columns;return this;},
      then(resolve){
        const data=table==='admin_team_calendar'?appointments:
          table==='admin_due_tasks'?rows.map(r=>({...r,contact_id:r.id,id:'task-'+r.id})):
          (table==='admin_people_directory'&&this.columns==='*') ||
          ['admin_followup_queue','admin_contact_overview','contacts'].includes(table)?rows:[];
        resolve({data,count:data.length});
      }
    };
    for(const op of ['order','range','not','limit','eq','is','in','gte','lt','single','or']) q[op]=()=>q;
    return q;
  }};
  window.RA_PORTAL={
    authClient:client,hasPermission:k=>['crm.view','crm.manage'].includes(k),
    captureStaffSession:()=>true,staffDirectory:()=>[],currentStaffRole:()=>'owner',
    currentUserId:()=>null,personName:r=>r.first_name+' '+r.last_name,
    titleCase:s=>s,formatDate:s=>s,showStatus(){},
    createAuthenticatedTaskGuard:()=>({begin:()=>true,current:()=>true,cancel(){}})
  };
}

function measure(selector) {
  const container=document.querySelector(selector);
  const flags=Array.from(container.querySelectorAll('[data-review-id]'),el=>({
    id:el.dataset.reviewId,reasons:(el.label||el.textContent).match(/R[123]\b/g)||[]
  }));
  return {flags,selected:container.querySelectorAll('.people-row-select:checked').length,
    rows:container.querySelectorAll('.people-row-select,.team-calendar-person').length};
}

async function hosted(browser,origin) {
  assert.equal(origin,'https://deploy-preview-411--revitalizedacademy.netlify.app');
  const scripts=['/js/environment.js','/portal/portal-people-directory.js','/portal/portal-team-calendar.js'];
  const allowed=new Set(['/portal/','/runtime-config.js',...scripts]);
  const context=await browser.newContext({serviceWorkers:'block'});
  let blockedDataRequests=0;
  const verified=new Set();
  try {
    await context.routeWebSocket('**/*',socket=>{blockedDataRequests++;return socket.close();});
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url());
      if(req.method()!=='GET'||!['document','script'].includes(req.resourceType())){
        if(['xhr','fetch','ping','eventsource'].includes(req.resourceType())||req.method()!=='GET')blockedDataRequests++;
        return route.abort();
      }
      if(url.origin!==origin || !allowed.has(url.pathname)) return route.abort();
      try {
        const response=await route.fetch({maxRedirects:0,timeout:9000});
        if(response.status()!==200)return route.abort();
        if(scripts.includes(url.pathname)){
          if(!fs.readFileSync(url.pathname.slice(1)).equals(await response.body()))return route.abort();
          verified.add(url.pathname);
        }
        return await route.fulfill({response});
      } catch {return route.abort().catch(()=>{});}
    });
    await context.addInitScript(syntheticDirectory);
    const page=await context.newPage();
    page.setDefaultTimeout(9000);
    await page.goto(origin+'/portal/');
    assert.equal(await page.evaluate(()=>window.RVA_ENV?.environment==='staging' &&
      window.RVA_ENV.projectRef==='bvooallokgfktssadsrv' &&
      window.RVA_ENV.supabaseUrl==='https://bvooallokgfktssadsrv.supabase.co'),true);
    assert.equal(verified.size,scripts.length);
    await page.evaluate(()=>document.dispatchEvent(new Event('ra:dashboard-loaded')));
    await page.waitForFunction(()=>document.querySelectorAll('.people-row-select').length===7 &&
      document.querySelectorAll('.team-calendar-person').length===7);
    const directory=await page.evaluate(measure,'#contacts-body');
    const calendar=await page.evaluate(measure,'#team-calendar-list');
    await page.evaluate(()=>{
      window.RA_PORTAL.currentStaffRole=()=>'coach';
      document.dispatchEvent(new Event('ra:permissions-loaded'));
    });
    await page.waitForFunction(()=>document.querySelectorAll('.people-row-select').length===7);
    const coachFlags=await page.locator('[data-review-id]').count();
    return {syntheticRows:true,signedIn:false,verifiedScripts:[...verified],directory,calendar,
      coachFlags,blockedDataRequests};
  } finally {await context.close();}
}
module.exports=hosted;
module.exports.syntheticDirectory=syntheticDirectory;
module.exports.measure=measure;
