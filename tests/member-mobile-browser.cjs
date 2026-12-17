'use strict';
// Local, synthetic requests only. Both tabs run official unmodified Supabase
// browser clients. Delay the portal Account getUser() response.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const sdk = require('../scripts/member-browser-sdk.cjs');
const assets = new Map();
sdk.bundle((name, bytes) => assets.set('/' + name, bytes));
const legacy = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.min.js';
const origin = 'http://127.0.0.1:3997';
const output = process.env.RVA_MOBILE_EVIDENCE;
const user = { id:'51111111-0000-4000-8000-000000000001', role:'authenticated', aud:'authenticated' };
const config = { environment:'local', appOrigin:origin, supabaseUrl:origin, supabaseKey:'sb_publishable_fixture', paymentMode:'synthetic' };
const key = 'sb-127-auth-token';
const formats = {'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.png':'image/png','.woff2':'font/woff2'};
const json = value => ({ contentType:'application/json', body:JSON.stringify(value) });
const auth = serial => ({ user, access_token:'synthetic-token-'+serial, refresh_token:'synthetic-refresh-'+serial,
  expires_in:3600, expires_at:Math.floor(Date.now()/1000)+3600, token_type:'bearer' });

async function tap(page, route) {
  const link = page.locator('nav a[href="/member/'+route+'/"]').first();
  if (!await link.isVisible()) await page.locator('nav summary[aria-label="More"], .dock button[data-panel="more"]').first().tap();
  await page.locator('nav a[href="/member/'+route+'/"]:visible').first().tap();
  await page.waitForURL(origin+'/member/'+route+'/');
}

async function fixture(t, withPortalUI = false) {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless:true});
  t.after(()=>browser.close());
  const context = await browser.newContext({ isMobile:true,hasTouch:true,viewport:{width:390,height:844},
    deviceScaleFactor:1,serviceWorkers:'block',timezoneId:'America/Chicago',reducedMotion:'reduce' });
  context.setDefaultTimeout(6000);
  const portal = await context.newPage();
  const member = await context.newPage();
  const errors = [];
  for (const page of [portal,member]) page.on('pageerror',e=>errors.push(e.message));
  const state = { errors, portal, member, context, token:1, allowed:true, old:false, checks:0, validations:0, refreshes:0 };
  await context.route('**/*',async route=>{
    const request = route.request(), url = new URL(request.url()), name = url.pathname;
    const tab = request.frame().page();
    if (url.href === legacy) return route.fulfill({path:'node_modules/@supabase/supabase-js/dist/umd/supabase.js',contentType:'text/javascript'});
    if (url.origin !== origin) return route.abort();
    if (name === '/portal/' && withPortalUI) {
      // Retain the real portal bootstrap and Account module. Leave out
      // unrelated staff modules, styles and third-party assets.
      const keep = ['runtime-config.js','js/environment.js','portal/portal.js','portal/portal-account.js'];
      const body = fs.readFileSync('portal/index.html','utf8')
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, tag=>{
          const src = tag.match(/src="([^"]+)"/)?.[1];
          return src && (src === legacy || keep.includes(new URL(src,url).pathname.slice(1))) ? tag : '';
        })
        .replace(/<link\b[^>]*>/gi, '');
      return route.fulfill({contentType:'text/html',body});
    }
    if (name === '/portal/' || name === '/member/test-client/') {
      const src = name === '/portal/' ? 'src="'+legacy+'"' : sdk.tag;
      return route.fulfill({contentType:'text/html',body:'<!doctype html><script '+src+'></script><script>window.client=supabase.createClient(location.origin,"sb_publishable_fixture",{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}})</script>'});
    }
    if (name === '/runtime-config.js') return route.fulfill({contentType:'text/javascript',body:'window.RVA_PUBLIC_CONFIG='+JSON.stringify(config)});
    if (name === '/auth/v1/token') {
      if (url.searchParams.get('grant_type') === 'refresh_token') {
        state.refreshes++;
        if (state.refresh) return state.refresh(route,tab);
      }
      return route.fulfill(json(auth(state.token)));
    }
    if (name === '/auth/v1/logout') return route.fulfill({status:204,body:''});
    if (name === '/auth/v1/user') {
      if (tab === portal && state.hold) return state.hold(route);
      if (tab === member) state.validations++;
      return route.fulfill(json(user));
    }
    if (name.startsWith('/rest/v1/')) {
      if (request.headers().authorization !== 'Bearer synthetic-token-'+state.token) return route.fulfill({status:401,...json({message:'denied'})});
      const op = name.split('/').pop();
      if (op === 'member_paid_access_allowed') state.checks++;
      const sample = {
        get_my_staff_access:{status:'active',role:'owner',display_name:'Morgan',contact_scope:'all',onboarding_status:'complete'},
        member_paid_access_allowed:state.allowed,member_course_trial_ready:false,
        get_my_client_dashboard:{first_name:'Morgan',health_score:84,health_score_caption:'Today',unread_messages:0},
        get_my_member_profile_photo:null,get_my_health_mission:null,my_app_dashboard_summary:{},
        member_health_questions:{items:{},roadmap_state:'completed'},
        get_my_client_workouts:{workouts:[]},get_my_migration_courses:[],
        get_my_course_catalog:{enrolled:[],available:[]},
        my_member_events:[],my_community_feed:[],my_community_spaces:[]
      };
      if (op === 'get_my_habit_progress') return route.fulfill(json({date:request.postDataJSON().p_date,streak:3,dashboard_level:'4',habits:[]}));
      return route.fulfill(json(Object.hasOwn(sample,op) ? sample[op] : []));
    }
    if (assets.has(name)) return route.fulfill({body:assets.get(name),contentType:'text/javascript'});
    const file = name.slice(1)+(name.endsWith('/')?'index.html':'');
    if (!/^(?:css|js|member|assets|portal)\/[\w./-]+$/.test(file) || file.includes('..') || !fs.existsSync(file)) return route.fulfill({status:404,body:''});
    let body = fs.readFileSync(file);
    if (state.old && file.endsWith('.html')) body = Buffer.from(body.toString().replace(sdk.tag,'src="'+legacy+'"'));
    return route.fulfill({body,contentType:formats[path.extname(file)]});
  });
  await portal.goto(origin+'/portal/');
  assert.equal(await portal.evaluate(async id=>{
    localStorage.setItem('rva:profile-photo:skipped:'+id,'1');
    const result = await (window.RA_PORTAL?.authClient || window.client).auth.signInWithPassword({email:'member@example.invalid',password:'local-fixture'});
    return result.data?.user?.id;
  },user.id),user.id);
  return state;
}

test('member navigation proceeds even while another tab is waiting on auth', {timeout:60000}, async t=>{
  const state = await fixture(t,true);
  const { member, portal, errors } = state;
  const record = { scope:'Local mobile Chromium, real portal bootstrap and Account module, synthetic HTTP responses, official browser SDKs', viewport:'390×844', images:{}, walk:[] };
  async function shot(name){
    if (!output) return;
    fs.mkdirSync(output,{recursive:true});
    const bytes = await member.screenshot({path:path.join(output,name+'.png')});
    record.images[name+'.png'] = createHash('sha256').update(bytes).digest('hex');
  }
  async function hold(){
    const started = Promise.withResolvers();
    const finish = Promise.withResolvers();
    state.hold = async route=>{
      started.resolve();
      await finish.promise;
      await route.fulfill(json(user)).catch(()=>{});
    };
    await portal.waitForFunction(()=>window.RA_ACCOUNT && window.RA_PORTAL.currentUserId());
    await portal.evaluate(()=>{void window.RA_ACCOUNT.open()});
    await started.promise;
    return ()=>{state.hold=null;finish.resolve()};
  }
  const locks = ()=>member.evaluate(async name=>{
    const state = await navigator.locks.query();
    return Object.fromEntries(['held','pending'].map(type=>[type,state[type].filter(e=>e.name===name).length]));
  },'lock:'+key);
  // A/B at the same origin. The one changed input is the browser SDK.
  state.old = true;
  await member.goto(origin+'/member/app/');
  await member.locator('#client-workspace').waitFor();
  const release = await hold();
  const before = state.checks, priorValidations = state.validations;
  await tap(member,'events');
  await member.waitForTimeout(1200);
  record.baseline = await locks();
  assert.ok(record.baseline.held === 1 && record.baseline.pending >= 1);
  assert.equal(await member.locator('#schedule').isVisible(),false);
  assert.equal(state.checks,before);
  assert.equal(state.validations,priorValidations);
  await shot('01-blocked');
  await portal.reload();
  await member.locator('#schedule').waitFor();
  release();
  record.baseline.portalReloadReleased = true;
  state.old = false;
  const done = await hold();
  const open = async (route,selector)=>{
    const before = state.checks, priorValidations = state.validations;
    if (record.walk.length) await tap(member,route);
    else await member.goto(origin+'/member/'+route+'/');
    await member.locator(selector).waitFor();
    assert.ok(state.validations>priorValidations, 'Server-side user verification on '+route);
    assert.ok(state.checks>before, 'Membership gate on '+route);
    const snapshot = await locks();
    assert.deepEqual(snapshot, {held:1,pending:0});
    record.walk.push({route, ...snapshot, userChecks:state.validations-priorValidations, membershipChecks:state.checks-before});
  };
  await open('app','#client-workspace');
  await open('events','#schedule');
  await open('community','[data-walk-dock]');
  await open('events','#schedule');
  await shot('02-loaded');
  await open('courses','#course-workspace');
  await open('program-library','#client-section-workspace');
  await open('app','#client-workspace');
  await member.reload();
  await member.locator('#client-workspace').waitFor();
  await member.goBack();
  await member.locator('#client-section-workspace').waitFor();
  assert.deepEqual(await locks(),{held:1,pending:0});
  record.reloadAndBack = true;
  done();
  state.allowed = false;
  await member.goto(origin+'/member/app/');
  await member.getByText('Your account will show the remaining steps for member access.').waitFor();
  assert.equal(await member.locator('#client-workspace').isVisible(),false);
  record.deniedMembership = true;
  state.allowed = true;
  await member.reload();
  await member.locator('#client-workspace').waitFor();
  await portal.evaluate(()=>{void window.RA_PORTAL.authClient.auth.signOut({scope:'local'})});
  await member.locator('#client-workspace').waitFor({state:'hidden'});
  record.portalSignOutHidesMember = true;
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify(record));
  if (output) fs.writeFileSync(path.join(output,'walk.json'),JSON.stringify(record,null,2)+'\n');
});

test('member drops late refresh responses after portal rotation or sign-out', {timeout:60000}, async t=>{
  const state = await fixture(t);
  const {member,portal} = state;
  await member.goto(origin+'/member/test-client/');
  const active = (page, expected)=>page.evaluate(async token=>{
    const {data,error} = await window.client.auth.getSession();
    if (error) throw error;
    return token === null ? data.session === null : data.session.access_token === token;
  },expected);
  assert.ok(await active(member,auth(1).access_token));
  const rotate = async (action,expected)=>{
    const started = Promise.withResolvers(), finish = Promise.withResolvers();
    state.refresh = async (route,tab)=>{
      if (tab === member) {
        started.resolve();
        await finish.promise;
        return route.fulfill(json(auth('stale')));
      }
      return route.fulfill(json(auth(2)));
    };
    const requests = member.evaluate(async ()=>{
      const results = await Promise.all([window.client.auth.refreshSession(),window.client.auth.refreshSession()]);
      return results.map(r=>r.error?.name);
    });
    await started.promise;
    try { await action(); } finally { finish.resolve(); }
    assert.deepEqual(await requests,['AuthRefreshDiscardedError','AuthRefreshDiscardedError']);
    assert.ok(await active(member,expected));
    assert.ok(await active(portal,expected));
  };
  await rotate(()=>portal.evaluate(()=>window.client.auth.refreshSession().then(r=>{if(r.error)throw r.error})),auth(2).access_token);
  assert.equal(state.refreshes,2);
  await rotate(()=>portal.evaluate(()=>window.client.auth.signOut({scope:'local'}).then(r=>{if(r.error)throw r.error})),null);
  assert.equal(state.refreshes,3);
  assert.deepEqual(state.errors,[]);
});

test('member sign-out ends the active legacy portal while its refresh is in flight', {timeout:30000}, async t=>{
  const state = await fixture(t,true);
  const {member,portal} = state;
  await portal.waitForFunction(()=>window.RA_PORTAL?.currentUserId());
  await member.goto(origin+'/member/app/');
  await member.locator('#client-workspace').waitFor();
  const started = Promise.withResolvers(), finish = Promise.withResolvers();
  state.refresh = async (route,tab)=>{
    assert.equal(tab,portal);
    started.resolve();
    await finish.promise;
    await route.fulfill(json(auth('stale'))).catch(()=>{});
  };
  await portal.evaluate(()=>{void window.RA_PORTAL.authClient.auth.refreshSession()});
  await started.promise;
  try {
    await member.locator('.dock button[data-panel="more"]').tap();
    await member.locator('#client-sign-out').tap();
    await member.waitForURL(origin+'/member/');
    await portal.waitForURL(/staff_session=/);
  } finally {
    finish.resolve();
  }
  await portal.waitForFunction(()=>window.RA_PORTAL && !document.querySelector('#login-card').classList.contains('hidden'));
  assert.equal(await portal.evaluate(async ()=>(await window.RA_PORTAL.authClient.auth.getSession()).data.session),null);
  assert.equal(await member.evaluate(key=>localStorage.getItem(key),key),null);
  assert.deepEqual(state.errors,[]);
});
