'use strict';
// Credential-free mobile rendering of the unmodified preview assets. Synthetic
// HTTP responses exist only in Chromium. Only the static preview receives GETs.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const origin = process.env.PREVIEW_ORIGIN;
const expected = process.env.EXPECTED_COMMIT;
const local = origin === 'http://localhost:4191';
if (!local) {
  assert.match(origin, /^https:\/\/deploy-preview-[1-9]\d*--revitalizedacademy\.netlify\.app$/);
  assert.match(expected, /^[0-9a-f]{40}$/);
}
const project = 'ferlxtisjxdvkjkgkqiy';
const api = 'https://' + project + '.supabase.co';
const authKey = 'sb-' + project + '-auth-token';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const output = path.resolve('artifacts');
fs.mkdirSync(output, {recursive:true});
const result = {
  scope: (local ? 'Local' : 'Netlify preview') + ' application assets, mobile Chromium. Browser-only simulated authentication and records. No live API access.',
  started:new Date().toISOString(), origin, project, viewport:{width:390,height:844}, outcome:'incomplete',
  images:{}, walk:[], assets:{}, denied:[], pageErrors:[], staticRequests:0
};
function save() { fs.writeFileSync(path.join(output,'receipt.json'),JSON.stringify(result,null,2)+'\n'); }

async function getBuild() {
  const deadline = Date.now() + (local ? 1 : 220000);
  do {
    try {
      const r = await fetch(origin+'/mobile-proof.json', { redirect:'error', cache:'no-store', signal:AbortSignal.timeout(10000) });
      if (r.ok) {
        const bytes = await r.text(), b = JSON.parse(bytes);
        if (b.project === project && b.base === '8eded8b' && (local || b.commit === expected)) {
          result.commit = b.commit || 'local';
          result.receiptHash = sha256(bytes);
          return b;
        }
      }
    } catch (e) { console.log('Preview pending.',e.name); }
    if (local) break;
    await delay(4500);
  } while (Date.now() < deadline);
  throw Error('No staging-only mobile-proof.json for the requested commit');
}
const user = { id:'51111111-0000-4000-8000-000000000001', role:'authenticated', aud:'authenticated', email:'preview@example.invalid' };
const fixture = {user, access_token:'fixture-not-a-jwt', refresh_token:'fixture-not-a-secret', token_type:'bearer', expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600};
const records = {
  get_my_staff_access:{status:'active',role:'owner',display_name:'Morgan Testgarden',contact_scope:'all',onboarding_status:'complete'},
  justyn_test_member_access:true, member_paid_access_allowed:true, member_course_trial_ready:false,
  justyn_test_member_dashboard:{first_name:'Morgan',health_score:84,health_score_caption:'Today',unread_messages:0},
  get_my_member_profile_photo:null,get_my_health_mission:null,my_app_dashboard_summary:{},
  member_health_questions:{items:{},roadmap_state:'completed'},
  get_my_client_workouts:{available:true,plans:[],workouts:[]},
  get_my_migration_courses:[{title:'Daily movement · TEST',status:'active',enrollment_id:'demo-enrollment',progress_percent:50,last_lesson_id:'demo-lesson'}],
  get_my_migration_course:{lessons:[{lesson_id:'demo-lesson',lesson_title:'A short walk after lunch',progress_status:'in_progress'}]},
  hhl_test_member_events:[],my_community_feed:[],my_community_spaces:[]
};
async function run() {
  const build = await getBuild();
  const browser = await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined});
  result.browser = browser.version();
  let hold=false,release,waiting=false,memberAuth=0,memberGate=0;
  const paused = new Promise(resolve=>release=resolve);
  try {
    const mobile = {viewport:result.viewport,deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce',timezoneId:'America/Chicago'};
    const context=await browser.newContext({...mobile,storageState:{cookies:[],origins:[{origin,localStorage:[
      {name:authKey,value:JSON.stringify(fixture)},{name:'rva:profile-photo:skipped:'+user.id,value:'1'}
    ]}]}});
    context.setDefaultTimeout(18000);
    const portal=await context.newPage(), member=await context.newPage();
    const hashes = [];
    const inspect = page => {
      page.on('pageerror',e=>result.pageErrors.push(e.message.slice(0,100)));
      page.on('response',r=>{
        const u=new URL(r.url()), f=u.pathname.slice(1);
        if(u.origin!==origin || !(f in build.hashes) || !/\.(?:m?js|css)$/.test(f) || r.request().method()!=='GET')return;
        hashes.push(r.body().then(b=>{result.assets[f]=sha256(b)}).catch(()=>{}));
      });
    };
    inspect(portal);inspect(member);
    const onlyStatic = async route=>{
      const r=route.request(),u=new URL(r.url()), name=u.pathname.slice(1);
      if(u.origin===origin && ['GET','HEAD'].includes(r.method()) &&
        (Object.hasOwn(build.hashes,name)||Object.hasOwn(build.hashes,name+'index.html'))) {
        result.staticRequests++;return route.continue();
      }
      const label=r.method()+' '+(u.origin===origin?u.pathname:'external');
      if(!result.denied.includes(label))result.denied.push(label);
      return route.abort();
    };
    await context.route('**/*',async route=>{
      const req=route.request(),u=new URL(req.url());
      if(u.origin!==api)return onlyStatic(route);
      const tab=req.frame().page(), name=u.pathname, rpc=name.split('/').at(-1);
      if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':origin,'access-control-allow-methods':'GET, HEAD, POST, OPTIONS','access-control-allow-headers':'*'}});
      const respond=data=>route.fulfill({headers:{'access-control-allow-origin':origin},contentType:'application/json',body:JSON.stringify(data)});
      if(req.headers().authorization!=='Bearer '+fixture.access_token)return route.abort();
      if(name==='/auth/v1/user'&&req.method()==='GET'){
        if(tab===portal&&hold){waiting=true;await paused;}
        if(tab===member)memberAuth++;
        return respond(user);
      }
      if(!name.startsWith('/rest/v1/'))return route.abort();
      if(tab===member&&['justyn_test_member_access','member_paid_access_allowed'].includes(rpc))memberGate++;
      if(rpc==='get_my_habit_progress')return respond({date:req.postDataJSON().p_date,streak:3,dashboard_level:'4',habits:[]});
      return respond(Object.hasOwn(records,rpc)?records[rpc]:[]);
    });
    async function snap(page,id,clip){
      await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(300);
      const data=await page.screenshot({path:path.join(output,id+'.png'),animations:'disabled',clip});
      result.images[id+'.png']={sha256:sha256(data),route:new URL(page.url()).pathname,at:new Date().toISOString()};
      save();
    }
    await portal.goto(origin+'/portal/');
    assert.equal(await portal.evaluate(()=>window.RVA_ENV?.projectRef),project);
    assert.equal(await portal.evaluate(()=>window.RVA_ENV?.paymentMode),'synthetic');
    const menu=portal.locator('#portal-view .ra-mobile-menu:visible').first();
    await menu.waitFor();
    await portal.waitForTimeout(850);
    const rect=await menu.boundingBox();
    await snap(portal,'01-portal',{x:0,y:0,width:390,height:Math.ceil(rect.y+rect.height+15)});
    await menu.tap();
    await portal.waitForFunction(()=>document.querySelector('#portal-view .ra-mobile-menu')?.getAttribute('aria-expanded')==='true');
    result.menuOpened=true;
    hold=true;
    await portal.evaluate(()=>{void window.RA_PORTAL.authClient.auth.getUser()});
    for(let n=0;n<100&&!waiting;n++)await delay(50);
    assert.ok(waiting,'Portal auth fetch stalled under test control');
    await member.bringToFront();
    const check=async (name,selector,perform)=>{
      const priorAuth=memberAuth, priorGate=memberGate, start=Date.now();
      await perform();
      await member.locator(selector).first().waitFor();
      await member.locator('nav > a[href="/member/program-library/"]:visible').first().waitFor();
      const active=member.locator('nav:visible > a[href="/member/program-library/"]').first();
      assert.equal((await active.innerText()).trim(),'My Program');
      assert.equal(await active.evaluate(a=>[...a.parentElement.children].indexOf(a)),3);
      if(name==='My Program')assert.equal(await active.getAttribute('aria-current'),'page');
      assert.equal(await member.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
      const counts=await member.evaluate(async key=>{
        const locks=await navigator.locks.query();
        return Object.fromEntries(['held','pending'].map(k=>[k,locks[k].filter(l=>l.name===key).length]));
      },'lock:'+authKey);
      assert.deepEqual(counts,{held:1,pending:0});
      const step={name,route:new URL(member.url()).pathname,...counts,authChecks:memberAuth-priorAuth,accessChecks:memberGate-priorGate,ms:Date.now()-start};
      if(!['Back','Foreground'].includes(name))assert.ok(step.authChecks>0&&step.accessChecks>0,'Synthetic user and membership validated on '+name);
      result.walk.push(step);console.log(step);save();
    };
    const tap=route=>async()=>{
      const url='/member/'+route+'/';
      await member.locator('nav a[href="'+url+'"]:visible').first().tap();
      await member.waitForURL(origin+url);
    };
    await check('Home','#client-workspace',()=>member.goto(origin+'/member/app/'));
    assert.equal(await member.evaluate(()=>window.RVALocalDay.current().zone),'America/Chicago');
    assert.equal(await member.locator('script[src="/member/navigation/local-day.js"]').count(),1);
    await member.waitForTimeout(700);await snap(member,'02-home');
    await check('Community','[data-walk-dock]',tap('community'));await snap(member,'03-community');
    await check('Events','#schedule',tap('events'));await snap(member,'04-events');
    await check('My Program','#library-title',tap('program-library'));
    assert.equal(await member.locator('#library-title').innerText(),'My Program');
    await member.locator('#library-resume img').evaluate(i=>i.decode());
    await snap(member,'05-my-program');
    await member.locator('details.rva-dock-more summary').tap();
    await member.locator('details[open] a[href="/member/courses/"]').waitFor();
    await snap(member,'06-more');
    await check('Learn','#course-workspace',tap('courses'));await snap(member,'07-learn');
    await check('Back','#library-title',()=>member.goBack());
    await check('Reload','#library-title',()=>member.reload());
    await check('Foreground','#library-title',async()=>{await portal.bringToFront();await member.bringToFront()});
    await check('Return Home','#client-workspace',tap('app'));
    hold=false;release();
    // Verify the paid fixture entry against the original member client too.
    const paidShell='previews/paid-mission/client-shell.js';
    const paid=await fetch(origin+'/'+paidShell,{redirect:'error',cache:'no-store'});
    assert.equal(paid.status,200);
    result.assets[paidShell]=sha256(Buffer.from(await paid.arrayBuffer()));
    assert.equal(result.assets[paidShell],build.hashes[paidShell]);
    assert.equal(result.assets[paidShell],build.hashes['previews/local-day/client-shell.js']);
    result.calendarSource=build.calendarSource;
    assert.equal(result.calendarSource,'8b8002d1a5d78ad83dd85e3ccc41572ce6ac870e');
    const winsBrowser=await browser.newContext(mobile);
    const wins=await winsBrowser.newPage();inspect(wins);
    await winsBrowser.route('**/*',onlyStatic);
    await wins.goto(origin+'/previews/wins-import/');
    const requests=[];wins.on('request',r=>requests.push(r.method()));
    await wins.locator('#sample').tap();
    await wins.getByText('2 eligible · 2 skipped').waitFor();
    const eligible=wins.locator('#rows input[type=checkbox]:enabled');
    assert.equal(await eligible.count(),2);
    for(let i=0;i<2;i++)await eligible.nth(i).check();
    assert.ok(await wins.locator('#import').isDisabled());
    await wins.locator('#permission').check();await wins.locator('#import').tap();
    await wins.locator('#feed article').nth(1).waitFor();
    await wins.locator('#wins').scrollIntoViewIfNeeded();await snap(wins,'08-wins');
    await wins.locator('#sample').tap();await wins.getByText('No new eligible posts.').waitFor();
    assert.equal(await wins.locator('#feed article').count(),2);assert.equal(await eligible.count(),0);assert.deepEqual(requests,[]);
    result.wins={eligible:2,skipped:2,eligibleOnReplay:0,requestsDuringImport:0};
    const clock=await browser.newContext({...mobile,timezoneId:'America/Los_Angeles',deviceScaleFactor:1});
    await clock.route('**/*',onlyStatic);
    const timer=await clock.newPage();inspect(timer);timer.setDefaultTimeout(7000);
    result.clock={zone:'America/Los_Angeles',network:[],features:{}};
    timer.on('request',r=>{if(r.method()!=='GET'||['xhr','fetch'].includes(r.resourceType()))result.clock.network.push(r.method())});
    for(const [key,feature,selector,before,after] of [
      ['09','mission','#health-mission',/Day 10 of 40.*4 of 4 done today/s,/Day 11 of 40.*0 of 4 done today/s],
      ['10','habits','#habit-completion-label',/1 of 1 complete/,/0 of 1 complete/],
      ['11','diary','[data-nutrition=date]',/2026-12-15/,/2026-12-16/],
      ['12','summary','.rvan-summary-day',/December 15/,/December 16/],
    ]){
      await timer.goto(origin+'/previews/local-day/'+feature+'/');
      const current=timer.locator(selector);
      await current.waitFor();
      const read=async()=>feature==='diary'?current.inputValue():current.textContent();
      const checkDate=async day=>{
        assert.equal(await timer.evaluate(()=>window.RVALocalDay.current().zone),result.clock.zone);
        assert.equal(await timer.evaluate(()=>window.RVALocalDay.current().date),day);
      };
      await checkDate('2026-12-15');
      assert.match(await read(),before);
      await snap(timer,key+'-'+feature+'-before');
      await timer.locator('#clock-review button').tap();
      await timer.locator('#clock-review output').filter({hasText:'Dec 16'}).waitFor();
      await checkDate('2026-12-16');
      assert.match(await read(),after);
      if(feature==='habits')assert.equal(await timer.locator('#habit-history time[datetime="2026-12-15"] + meter').getAttribute('value'),'1');
      if(feature==='mission')assert.equal(await timer.locator('#journey-progress').textContent(),'0% Complete');
      await snap(timer,key+'-'+feature+'-after');
      const calls=await timer.evaluate(()=>window.calls.map(([name,args])=>[name,args?.p_time_zone]).filter(([,z])=>z));
      assert(calls.length>=2 && calls.every(([,z])=>z===result.clock.zone));
      console.log(feature,'crossed local midnight, zoned reads',calls.length);
      result.clock.features[feature]={advanced:true,reads:calls.length};
    }
    assert.deepEqual(result.clock.network,[]);
    assert.ok(!result.denied.some(item=>item.includes('/previews/local-day/')));
    await Promise.all(hashes);
    for(const file of ['member/navigation/local-day.js','member/app/health-mission.js','member/app/client-shell.js','previews/local-day/local-day.js','previews/local-day/health-mission.js','previews/local-day/client-shell.js','previews/local-day/habits.js','previews/local-day/diary.js','previews/local-day/nutrition.js','member/navigation/member-dock.js','member/navigation/member-dock.css','member/navigation/supabase-2.120.1.js','member/program-library/route.js','css/review-standard.css','previews/wins-import/import.mjs']){
      assert.ok(result.assets[file],'Served '+file);assert.equal(result.assets[file],build.hashes[file],file);
    }
    assert.equal(result.assets['member/navigation/local-day.js'],result.assets['previews/local-day/local-day.js']);
    assert.equal(result.assets['member/app/health-mission.js'],result.assets['previews/local-day/health-mission.js']);
    assert.deepEqual(result.pageErrors,[]);
    result.outcome='passed';
  } finally {release();await browser.close();result.finished=new Date().toISOString();save()}
}
run().catch(e=>{console.error(e);process.exitCode=1;save()});
