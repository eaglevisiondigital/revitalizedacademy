'use strict';
// Local, disposable database only. Synthetic fixture identity, real PostgREST,
// Supabase JS, staff booking and Team Calendar. No hosted or customer inputs.
const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const { randomBytes, createHmac } = require('node:crypto');
const { existsSync, readFileSync, readdirSync, mkdirSync } = require('node:fs');
const { setTimeout: delay } = require('node:timers/promises');
const { Client } = require('pg');
const { chromium } = require(process.env.RVA_PLAYWRIGHT_PATH || 'playwright');

const db = {host:'127.0.0.1',port:Number(process.env.RVA_TEST_PGPORT || 55439),user:'postgres'};
const apiPort = Number(process.env.RVA_POSTGREST_PORT || 55463);
const origin = 'http://127.0.0.1:' + apiPort;
const actor = '68141214-0000-4000-8000-000000000002';
const link = 'https://zoom.us/j/00000000000';
const agenda = 'Review weekly walking goals';
const proof = process.env.RVA_BOOKING_PROOF;
const read = file => readFileSync(file, 'utf8');
const historical = rev => execFileSync('git',['show',rev+':portal/portal-coaching.js'],{encoding:'utf8'});
const secret = randomBytes(48).toString('hex');

function token() {
  const part = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const payload = part({alg:'HS256',typ:'JWT'}) + '.' +
    part({role:'authenticated',sub:actor,exp:Math.floor(Date.now()/1000)+600});
  return payload+'.'+createHmac('sha256',secret).update(payload).digest('base64url');
}

async function seed(database) {
  const migrations = readdirSync('supabase/migrations').filter(file=>file.endsWith('.sql')).sort();
  const conn = new Client({...db,database});
  await conn.connect();
  try {
    await conn.query(read('tests/backend/platform.sql'));
    await conn.query(read('supabase/baselines/2026-09-26/schema.sql'));
    for(const migration of migrations){
      if(migration==='20261007224150_production_client_lifecycle_v1.sql'){
        // The same required catalog row as scripts/backend/run-tests.cjs.
        await conn.query(`insert into public.program_catalog(program_code,name,program_type,default_commitment_months)
          values ('holistic-foundations','Holistic Foundations','membership',6) on conflict do nothing`);
      }
      await conn.query(read('supabase/migrations/'+migration));
    }
    // Run the calendar SQL regression and its rollback before the persistent fixture.
    await conn.query(read('tests/backend/team-calendar-fixture.sql'));
    await conn.query(read('tests/backend/team-calendar.sql'));
    await conn.query(read('tests/backend/team-calendar-fixture.sql'));
    const {rows:[{id}]} = await conn.query("select current_setting('calendar.member_id') id");
    await conn.query("update public.contacts set first_name='Rowan', last_name='Testgarden' where id=$1",[id]);
    // Bridge the fixture's legacy per-claim auth helpers to PostgREST's JSON claims.
    await conn.query(`
      create function auth.local_claims() returns void language sql as $$
        select set_config('request.jwt.claim.sub',auth.jwt()->>'sub',true),
               set_config('request.jwt.claim.role',auth.jwt()->>'role',true);
      $$;
      commit`);
    return id;
  } finally { await conn.end(); }
}

async function runAll(browser, database, contact) {
  const api = spawn('postgrest',[],{env:{
    PATH:process.env.PATH, PGPASSWORD:process.env.PGPASSWORD || '',
    PGRST_DB_URI:'postgresql://postgres@127.0.0.1:'+db.port+'/'+database,
    PGRST_DB_PRE_REQUEST:'auth.local_claims', PGRST_DB_SCHEMAS:'public',
    PGRST_JWT_SECRET:secret, PGRST_SERVER_HOST:'127.0.0.1', PGRST_SERVER_PORT:String(apiPort),
    PGRST_LOG_LEVEL:'error',
  },stdio:['ignore','ignore','inherit']});
  const exited = new Promise(resolve=>api.once('exit',resolve));
  try {
    const auth = token();
    for(let i=0;i<100;i++){
      const ping = await fetch(origin+'/client_access?select=contact_id',{headers:{Authorization:'Bearer '+auth}}).catch(()=>null);
      if(ping?.ok && (await ping.json()).some(row=>row.contact_id===contact))break;
      if(i===99 || api.exitCode!==null)throw Error('Local PostgREST unavailable for fixture coach: '+ping?.status);
      await delay(500);
    }
    for(const width of [390,1440]){
      for(const mode of (proof?['before','after','normal']:['after','normal'])){
        await run(browser,database,contact,width,mode,auth);
      }
    }
  } finally {
    api.kill();
    await exited;
  }
}

async function run(browser,database,contact,width,mode,auth) {
  const page = await browser.newPage({viewport:{width,height:width===390?844:960},timezoneId:'America/Chicago'});
  try {
    const before = mode==='before';
    const stalled = before || mode==='after';
    const errors = [];
    let inserts=0, lookups=0, updates=0, responseCode, sessionId;
    const html = read('portal/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'')
      .replace(/<link(?! rel="stylesheet")[^>]*>/gi,'')
      .replace(/<link rel="stylesheet" href="([^"]+)">/g,(_,href)=>{
        const file=new URL(href,origin+'/portal/').pathname.slice(1);
        return existsSync(file)?'<style>'+read(file)+'</style>':'';
      });
    const script = before ? historical('48d0a0d') : read('portal/portal-coaching.js');
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
    page.on('response',response=>{
      if(response.status()>=400)errors.push([new URL(response.url()).pathname,response.status()]);
    });
    await page.route('**/*',async route=>{
      const req=route.request(), url=new URL(req.url());
      if(url.origin!==origin)return route.abort();
      if(url.pathname==='/portal/')return route.fulfill({body:html,contentType:'text/html'});
      if(/^\/(?:portal|css|assets)\/[\w.-]+(?:\/[\w.-]+)*\.(css|woff2|png)$/.test(url.pathname)){
        return route.fulfill({path:url.pathname.slice(1)}).catch(()=>route.abort());
      }
      if(!url.pathname.startsWith('/rest/v1/'))return route.abort();
      url.pathname=url.pathname.slice('/rest/v1'.length);
      if(url.pathname!=='/coaching_sessions')return route.continue({url:url.href});
      const response=await route.fetch({url:url.href});
      assert(response.ok(),url.pathname+' HTTP '+response.status());
      if(url.pathname==='/coaching_sessions' && req.method()==='POST'){
        inserts++;
        responseCode=response.status();
        const row = await response.json();
        sessionId = row.id;
        assert.equal(row.contact_id,contact);
        assert.equal(row.coach_user_id,actor);
        assert.equal(row.location_url,link);
        assert.equal(row.client_agenda,agenda);
        assert.equal(Date.parse(row.scheduled_start),Date.parse('2035-03-12T19:00:00Z'));
        assert.equal(Date.parse(row.scheduled_end),Date.parse('2035-03-12T19:30:00Z'));
        if(stalled)return; // Committed, but the browser will never receive this response.
      }
      if(req.method()==='PATCH'){
        updates++;
        const rows = await response.json();
        const row = Array.isArray(rows) ? rows[0] : rows;
        assert.equal(row.id, sessionId);
        assert.equal(row.contact_id, contact);
        assert.equal(row.coach_user_id, actor);
        assert.equal(row.format, 'Zoom / video');
        assert.equal(row.location_url, link);
        assert.equal(row.client_agenda, agenda);
        assert.equal(row.status, 'scheduled');
        assert.equal(Date.parse(row.scheduled_start), Date.parse('2035-03-13T20:00:00Z'));
        assert.equal(Date.parse(row.scheduled_end), Date.parse('2035-03-13T20:30:00Z'));
      }
      if(req.method()==='GET' && url.searchParams.has('id')){
        lookups++;
        assert.equal(url.searchParams.get('contact_id'),'eq.'+contact);
        assert.equal(url.searchParams.get('created_by'),'eq.'+actor);
      }
      await route.fulfill({response});
    });
    page.setDefaultTimeout(45000);
    const el = id=>page.locator('#'+id);
    const open = async (calendar=false)=>{
      if(page.url()==='about:blank')await page.goto(origin+'/portal/');
      else await page.reload();
      await page.addScriptTag({path:'node_modules/@supabase/supabase-js/dist/umd/supabase.js'});
      await page.evaluate(({auth,actor,calendar})=>{
        const client=window.supabase.createClient(location.origin,auth,{accessToken:async()=>auth});
        // Supply the session, contact entry point and visible workspace.
        // Both the form and calendar use the original portal markup and scripts.
        const el=id=>document.getElementById(id);
        el('shared-portal-page').hidden=true;
        document.body.append(el('client-coaching-section'),el('coaching-modal'),el('team-calendar-panel'));
        el('client-coaching-section').hidden=calendar;
        window.RA_PORTAL={
          authClient:client,currentUserId:()=>actor,
          staffDirectory:()=>[{user_id:actor,display_name:'Calendar coach',role:'coach'}],
          hasPermission:key=>['coaching.view','coaching.manage','crm.view','crm.manage'].includes(key),
          createAuthenticatedTaskGuard(){let rev=0;return {begin:()=>++rev,current:n=>n===rev,cancel:()=>rev++};},
          titleCase:s=>s.replaceAll('_',' ').replace(/\b\w/g,l=>l.toUpperCase()),
          formatDate:s=>new Date(s).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}),
          showStatus:(node,msg)=>node.textContent=msg,loadDashboard:async()=>{}
        };
      },{auth,actor,calendar});
      await page.addScriptTag({path:'portal/portal-team-calendar.js'});
      await page.addScriptTag({content:script});
      if(calendar){
        await page.evaluate(()=>document.dispatchEvent(new CustomEvent('ra:workspace-changed',{detail:{workspace:'calendar'}})));
        return;
      }
      await page.evaluate(id=>document.dispatchEvent(new CustomEvent('ra:contact-opened',{detail:{contact:{id},contactId:id}})),contact);
      await el('client-schedule-session').click();
      await el('coaching-session-form').waitFor();
      assert.equal(await el('coaching-session-coach').inputValue(),actor);
    };
    async function shot(name,target){
      if(!proof)return;
      await target.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
      await page.screenshot({path:proof+'/'+width+'-'+name+'.png',animations:'disabled'});
    }
    console.log('Starting',width,mode);
    await open();
    await el('coaching-session-start').fill('2035-03-12T14:00');
    await el('coaching-session-end').fill('2035-03-12T14:30');
    await el('coaching-session-format').selectOption('Zoom / video');
    await el('coaching-link-choice').selectOption('custom');
    await el('coaching-session-link').fill(link);
    await el('coaching-session-agenda').fill(agenda);
    await el('coaching-capacity').filter({hasText:'Within capacity'}).waitFor();
    const submit = el('coaching-session-form').locator('[type=submit]');
    const start = Date.now();
    await submit.click();
    const status = el('coaching-session-status');
    await status.filter({hasText:before?'Could not confirm':'Coaching session scheduled'}).waitFor();
    const elapsedMs = Date.now()-start;
    assert(await submit.isEnabled());
    assert.equal(responseCode,201);
    assert.equal(inserts,1);
    assert.equal(lookups,mode==='after'?1:0);
    const match=el('coaching-session-list').locator('.coaching-item').filter({hasText:agenda});
    assert.equal(await match.count(),before?0:1);
    await shot(mode,el('coaching-sessions-block'));
    await open();
    await match.waitFor();
    assert.equal(await match.count(),1);
    const move = mode==='normal';
    if(move){
      await match.getByRole('button',{name:'Reschedule'}).click();
      const startInput = match.getByLabel('New start');
      const endInput = match.getByLabel('New end');
      assert.equal(await startInput.inputValue(),'2035-03-12T14:00');
      assert.equal(await endInput.inputValue(),'2035-03-12T14:30');
      await startInput.fill('2035-03-13T15:00');
      await startInput.press('Tab');
      assert.equal(await endInput.inputValue(),'2035-03-13T15:30');
      await shot('edit',match);
      await match.getByRole('button',{name:'Save new time'}).click();
      await match.getByText('Session rescheduled.').waitFor();
      await open();
      await match.waitFor();
      assert.equal(await match.count(),1);
      assert.match(await match.innerText(),/Mar 13.*3:00\s*PM/);
      assert.equal(updates,1);
      assert.equal(inserts,1);
      await shot('rescheduled',match);
    }
    await open(true);
    await el('calendar-date').fill(move?'2035-03-13':'2035-03-12');
    await el('calendar-date').press('Tab');
    await el('calendar-refresh').click();
    const appointment=page.locator('.team-calendar-item').filter({hasText:'Rowan Testgarden'});
    await appointment.waitFor();
    assert.equal(await appointment.count(),1);
    const summary=await appointment.innerText();
    assert.match(summary,/Calendar coach/);
    assert.match(summary,move?/3:00\s*PM/:/2:00\s*PM/);
    assert.match(summary,move?/3:30\s*PM/:/2:30\s*PM/);
    assert.match(summary,/scheduled/i);
    assert.equal(await appointment.locator('a').getAttribute('href'),link);
    if(mode==='after')await shot('calendar',appointment);
    if(move)await shot('rescheduled-calendar',appointment);
    const conn = new Client({...db,database});
    await conn.connect();
    try{
      await conn.query('begin; set local role authenticated');
      await conn.query(`select set_config('request.jwt.claim.sub',$1,true),
        set_config('request.jwt.claim.role','authenticated',true)`,[actor]);
      const {rows:[counts]}=await conn.query(`select
        (select count(*)::int from public.coaching_sessions where contact_id=$1) sessions,
        (select count(*)::int from public.admin_team_calendar where contact_id=$1) appointments,
        (select count(*)::int from public.admin_work_desk where contact_id=$1 and assigned_to=$2
           and title='Prepare for coaching session') prep`,[contact,actor]);
      if(move){
        const {rows} = await conn.query(`select c.item_id, c.scheduled_start, c.scheduled_end, t.due_at
          from public.admin_team_calendar c join public.admin_work_desk t on t.contact_id=c.contact_id
          where c.contact_id=$1 and t.assigned_to=$2 and t.title='Prepare for coaching session'`,[contact,actor]);
        assert.equal(rows.length,1);
        assert.equal(rows[0].item_id,sessionId);
        assert.equal(rows[0].scheduled_start.toISOString(),'2035-03-13T20:00:00.000Z');
        assert.equal(rows[0].scheduled_end.toISOString(),'2035-03-13T20:30:00.000Z');
        assert.equal(rows[0].due_at.toISOString(),'2035-03-12T20:00:00.000Z');
      }
      await conn.query('rollback');
      assert.deepEqual(counts,{sessions:1,appointments:1,prep:1});
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({width,mode,responseCode,elapsedMs,inserts,updates,lookups,...counts}));
      // Reset this synthetic booking between comparisons in our throwaway database.
      await conn.query('delete from public.coaching_sessions where contact_id=$1',[contact]);
      await conn.query("delete from public.follow_up_tasks where contact_id=$1 and title='Prepare for coaching session'",[contact]);
    } finally {await conn.end();}
  } catch(e) {
    console.error(await page.locator('#client-coaching-status,#coaching-session-status').allTextContents());
    throw e;
  } finally {
    await page.close();
  }
}

(async()=>{
  const template='rva_booking_'+process.pid+'_'+Date.now();
  const admin=new Client({...db,database:'postgres'});
  if(proof)mkdirSync(proof,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE});
  try {
    await admin.connect();
    await admin.query('create database '+template);
    try{
      const contact=await seed(template);
      await runAll(browser,template,contact);
    } finally {await admin.query('drop database '+template+' with (force)');}
  } finally {await browser.close();await admin.end();}
})().catch(e=>{console.error(e);process.exitCode=1;});
