'use strict';
// Chromium never reaches a network service. Baseline and candidate public files
// are fulfilled individually, using an in-memory HHL fixture and synthetic Auth.
const {readFileSync, mkdirSync} = require('node:fs');
const {join, extname} = require('node:path');
const {execFileSync} = require('node:child_process');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {db, setup, id, role, first, staff} = require('./health-hope-review-db.cjs');
const root = join(__dirname,'..');
const proof = join(root,'docs/engineering/founder-b6');
const origin='http://127.0.0.1:3966';
const source = name => readFileSync(join(root,name));
const fixture = {supabaseUrl:origin,supabaseKey:'sb_publishable_local',appOrigin:origin,
  environment:'local',paymentMode:'synthetic'};
const before = name => execFileSync('git',['show','48d0a0d3059b3a5a099b7fbee091875a9bbc12aa:'+name],{cwd:root,maxBuffer:5000000});
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.png':'image/png','.woff2':'font/woff2'};

async function run() {
  mkdirSync(proof,{recursive:true});
  const {createHealthHopeApp} = await import('../netlify/functions/_shared/health-hope-live.mjs');
  await db.exec(setup);
  for (const file of ['migrations/20261215015537_restore_hhl_registrants_and_roadmap_results.sql',
    'environment-migrations/hhl-preview/20261214173518_hhl_guest_sessions.sql',
    'environment-migrations/hhl-preview/20261215170240_hhl_member_class_registration.sql']) {
    await db.exec(source('supabase/'+file).toString());
  }
  await role(1);
  await db.exec(`update private.hhl_sessions set starts_at=
      (date_trunc('week',now() at time zone 'America/New_York') + interval '10 days 18 hours 30 minutes') at time zone 'America/New_York',
      public_note='Bring a question about making time for a daily walk.' where status='published';`);
  await staff('session-save',{id:id(5),guest_name:'Avery Lane',guest_topic:'Starting a walking routine'});
  const firstClass = await first("to_char(date_trunc('week', now() at time zone 'America/New_York')+interval '14 days 19 hours', 'YYYY-MM-DD HH24:MI')");
  await staff('class-save',{title:'Monday mobility',repeat:'weekly',minutes:45,status:'published',
    description:'A guided mobility class. Bring a chair and a mat.',eastern_start:firstClass});
  await role(2);
  await db.exec('set role authenticated');
  const [session] = await first('public.my_member_events()');
  assert.equal(session.kind,'health_hope');
  const open={...session,status:'published',closes_at:session.starts_at,registered:0,attended:0};
  let requests=[];
  const api = createHealthHopeApp(new Map(Object.entries({
    RVA_HHL_MODE:'test',RVA_HHL_ORIGIN:origin,RVA_HHL_SUPABASE_URL:origin,RVA_HHL_RATE_SECRET:'local-only',
    RVA_HHL_REGISTRATION_ENABLED:'true',RVA_HHL_SUPABASE_SERVICE_ROLE_KEY:'fixture',RVA_HHL_SUPABASE_ANON_KEY:'fixture'
  })),{context:{ip:'127.0.0.1',site:{id:'local-review'}},fetcher:async (url,options)=>{
    const body=JSON.parse(options.body);
    if(url.endsWith('/hhl_public_sessions'))return Response.json({sessions:[open]});
    if(url.endsWith('/hhl_event_operations') && body.p_action==='overview')
      return Response.json({can_manage:true,sessions:[open],classes:[],settings:{},people:[],review_count:0});
    assert.ok(url.endsWith('/hhl_service_command'));
    assert.equal(body.p_action,'register');
    requests.push(body.p_data);
    return Response.json({received:true});
  }});
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true});
  try {
    for (const width of [390,1440]) for(const variant of ['before','after']) {
      const old=variant==='before';
      const page=await browser.newPage({viewport:{width,height:width===390?844:1000},timezoneId:'America/New_York',serviceWorkers:'block'});
      const errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      page.setDefaultTimeout(20000);
      await db.exec('reset role; truncate private.hhl_class_registrations; set role authenticated;');
      const user={id:id(2),role:'authenticated',aud:'authenticated'};
      const auth={user,access_token:'local.synthetic.token',refresh_token:'local',expires_at:Date.now()/1000+86400};
      await page.addInitScript(value=>localStorage.setItem('sb-127-auth-token',JSON.stringify(value)),auth);
      await page.route('**/*',async route=>{
        const request=route.request(), url=new URL(request.url()), path=url.pathname;
        if (url.origin==='https://cdn.jsdelivr.net' && path.includes('/@supabase/supabase-js@2.57.4/'))
          return route.fulfill({body:source('node_modules/@supabase/supabase-js/dist/umd/supabase.js'),contentType:'text/javascript'});
        if(url.origin!==origin) return route.abort();
        if(path==='/'+require('../scripts/member-browser-sdk.cjs').asset)
          return route.fulfill({body:source('node_modules/@rva/member-sdk/dist/umd/supabase.js'),contentType:'text/javascript'});
        if(path==='/runtime-config.js') return route.fulfill({body:'window.RVA_PUBLIC_CONFIG='+JSON.stringify(fixture),contentType:'text/javascript'});
        if(path==='/auth/v1/user') return route.fulfill({json:user});
        if(path==='/rest/v1/rpc/member_paid_access_allowed') return route.fulfill({json:true});
        if(path==='/rest/v1/rpc/my_member_events') return route.fulfill({json:await first('public.my_member_events()')});
        if(path==='/rest/v1/rpc/register_my_group_class'){
          const {p_class_id,p_starts_at}=request.postDataJSON();
          return route.fulfill({json:await first('public.register_my_group_class($1,$2)',[p_class_id,p_starts_at])});
        }
        if(path.startsWith('/api/health-hope-live/')){
          const response=await api.handle(new Request(url,{method:request.method(),headers:request.headers(),body:request.postData()}));
          return route.fulfill({status:response.status,json:await response.json()});
        }
        const file=path.slice(1).replace(/\/$/,'/index.html').replace(/health-hope-live$/,'health-hope-live.html');
        const contentType=mime[extname(file)];
        if(!contentType || !/^(assets\/|css\/|js\/|member\/(?:events|navigation)\/|portal\/|health-hope-live.html)/.test(file))return route.abort();
        return route.fulfill({body:(old ? before : source)(file),contentType});
      });
      const capture=async name=>{
        await page.evaluate(()=>document.fonts.ready);
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,name+' overflow');
        await page.screenshot({path:join(proof,`${name}-${variant}-${width}.png`),animations:'disabled'});
      };
      try {
        await page.goto(origin+'/member/events/');
        const card=page.locator('#events article').first();
        await card.waitFor();
        await card.getByRole('heading',{name:'Health & Hope Live'}).click();
        if (old) assert.equal(await card.locator('a,button,summary').count(),0);
        else await card.locator('.register').waitFor();
        await capture('events');
        if(old) await page.goto(origin+'/health-hope-live?session='+session.id+'#hhl-registration-form');
        else await card.locator('a.register').click();
        await page.locator('#hhl-session:enabled').waitFor();
        assert.equal(await page.inputValue('#hhl-session'),old?'':session.id);
        await page.locator('#hhl-registration-form').evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
        await capture('registration');
        if (!old) {
          await page.fill('#hhl-first','Rowan');
          await page.fill('#hhl-last','Preview');
          await page.fill('#hhl-email','rowan@example.invalid');
          await page.check('[name="event_notifications"]');
          await page.click('#hhl-registration-form button[type=submit]');
          await page.locator('#hhl-confirmation').waitFor();
          assert.equal(requests.at(-1).session_id,session.id);
          assert.equal(requests.at(-1).marketing_requested,false);
        }
        await page.goto(origin+'/member/events/');
        await page.click('[data-kind="class"]');
        await card.waitFor();
        if (!old) {
          await card.locator('summary').press('Enter');
          await card.locator('button.register').click();
          await card.getByText('You’re registered for this class.').waitFor();
          await page.reload();
          await page.click('[data-kind="class"]');
          await card.locator('summary').press('Space');
          await card.getByText('You’re registered for this class.').waitFor();
          assert.equal(await page.locator('.type').filter({hasText:'Registered'}).count(),1);
        }
        await capture('classes');
        await page.goto(origin+'/portal/health-hope-live');
        await page.locator('#hhl-staff-workspace').waitFor();
        await capture('staff');
        if(!old){
          await page.locator('.hhl-workspace-actions a[href="#scheduling"]').click();
          assert.ok(page.url().endsWith('#scheduling'));
          await page.locator('#hhl-class-form').waitFor();
          await page.locator('#hhl-session-form').waitFor();
        }
        assert.deepEqual(errors,[]);
        console.log('Founder B6',variant,width,'passed');
      } catch(error){
        console.error(page.url(),errors,(await page.locator('body').innerText()).slice(0,500)); throw error;
      } finally {await page.close();}
    }
    assert.equal(requests.length,2);
  } finally {await browser.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>db.close());
