'use strict';

// Run the same code in a guarded draft preview and against its local build.
// Only synthetic, one-time TEST sign-ins are accepted. No admin client here.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const projectRef = 'ferlxtisjxdvkjkgkqiy';
const backend = 'https://' + projectRef + '.supabase.co';
const origin465 = 'https://deploy-preview-465--revitalizedacademy.netlify.app';
const date = '2026-12-27';
const request = (url, options = {}) => fetch(url, {
  ...options, redirect: 'error', signal: AbortSignal.timeout(30000),
});

function nutritionOrigin() {
  const number = process.env.RVA_NUTRITION_REVIEW;
  assert(/^[1-9]\d*$/.test(number) && number!=='465');
  return 'https://deploy-preview-'+number+'--revitalizedacademy.netlify.app';
}

async function verifyBuild(origin, commit, loopback, priorities=false) {
  assert.equal(origin, loopback ? 'http://127.0.0.1:4197' : priorities ? nutritionOrigin() : origin465);
  assert.match(commit, /^[a-f0-9]{40}$/);
  const marker = await request(origin + '/tracking-build.json');
  assert.equal(marker.status, 200);
  if (!loopback) assert(marker.headers.get('x-nf-request-id'));
  const build = await marker.json();
  assert.equal(build.commit, commit);
  assert.equal(build.projectRef, projectRef);
  const runtime = await request(origin + '/runtime-config.js');
  assert.equal(runtime.status, 200);
  const config = JSON.parse((await runtime.text()).match(/^window.RVA_PUBLIC_CONFIG = (.*);/)[1]);
  assert(config.environment === (loopback ? 'local' : 'staging') && config.paymentMode === 'synthetic');
  assert(config.allowedOrigins.includes(origin) && config.supabaseUrl === backend);
  assert(/^sb_publishable_/.test(config.supabaseKey));
  return config.supabaseKey;
}

async function run({browser, origin, commit, folder, receipt, users, loopback=false}) {
  const apikey = await verifyBuild(origin, commit, loopback);
  assert(users.length === (loopback ? 3 : 4) && new Set(users.map(u => u.id)).size === users.length);
  if (!loopback) {
    // The designated paid diary member is separate from the read-only intake fixture.
    assert.equal(users[3].id,'d58fdba5-0a06-4aa8-b18d-c5e217f3942c');
    assert.match(users[3].email,/^[a-z0-9_.+-]+@example\.invalid$/i);
  }
  const runId = users[0].email.match(/^rva-tracking-([a-f0-9-]{36})-0@example\.invalid$/)?.[1];
  assert(runId && users[1].email === 'rva-tracking-' + runId + '-1@example.invalid');
  assert.equal(users[2].id, '68141214-0000-4000-8000-000000000003');
  assert.match(users[2].email, /^test-justyn-member-[a-f0-9]{18}@example\.invalid$/);
  return signedSessions({browser, origin, commit, folder, receipt, users, loopback, apikey},
    async (pages, sessions) => {
      const track = require('./tracking-walk.cjs');
      const [a,b,intake,paid] = pages;
      if (!loopback) {
        const walk = require('./paid-progress-food-walk.cjs');
        receipt.stage = 'paid Progress history';
        await progress(paid,folder,receipt,users[3],sessions[3],3);
        receipt.stage = 'expanded USDA catalog';
        await walk.food(a,folder,receipt,users[0].email);
      }
      receipt.stage = 'Detox without intake';
      await track.checkIntakeAbsent(intake, receipt);
      receipt.stage = 'nutrition';
      receipt.nutrition = await require('./food-search-walk.cjs')(a,folder,date);
      receipt.stage = 'markers and isolation';
      await track(a,b,folder,receipt,date);
      receipt.stage = 'supplements';
      await require('./detox-supplement-walk.cjs')(a,b,folder,receipt,date);
      receipt.stage = 'check-ins';
      await require('./detox-checkin-walk.cjs')(a,b,folder,receipt,date);
    });
}

async function progress(paid, folder, receipt, user, session, actor) {
  const walk = require('./paid-progress-food-walk.cjs');
  const rpc = async (name,args) => {
    assert(['get_my_detox_markers','save_my_detox_marker','delete_my_bowel_entry','delete_my_urination'].includes(name));
    const result = await request(backend+'/rest/v1/rpc/'+name,{
      method:'POST', headers:{...session.headers,'content-type':'application/json'},
      body:JSON.stringify(args),
    });
    receipt.requests.push({actor,rpc:name,status:result.status,request:result.headers.get('sb-request-id')});
    assert(result.ok);
    return result.json();
  };
  await walk.progress(paid,folder,receipt,{id:user.id,email:session.email,rpc});
}

// The release check must follow the same paid member from Progress to
// the diary. Keep the separate four-account isolation walk available.
async function paidDiary({browser, origin, commit, folder, receipt, users}) {
  const apikey = await verifyBuild(origin, commit, false);
  assert.equal(users.length,1);
  const [member] = users;
  assert.equal(member.id,'d58fdba5-0a06-4aa8-b18d-c5e217f3942c');
  assert.equal(member.email,'rva-item2-791a80cec1d6-client@example.invalid');
  return signedSessions({browser,origin,commit,folder,receipt,users,loopback:false,apikey}, async ([paid],[session]) => {
    receipt.stage = 'paid Progress history';
    await progress(paid,folder,receipt,member,session,0);
    receipt.stage = 'paid diary search';
    await require('./paid-progress-food-walk.cjs').food(paid,folder,receipt,member.email);
  });
}

async function signedSessions({browser, origin, commit, folder, receipt, users, loopback, apikey, priorities=false}, walk) {
  fs.mkdirSync(folder, {recursive:true,mode:0o700});
  const pages = [], sessions = [];

  Object.assign(receipt, {origin,commit,projectRef,browser:browser.version(),date,
    members:users.map(u => u.email),logins:[],cleanup:[],requests:[],ok:false});
  try {
    for (const {email,id,otp} of users) {
      assert(/^[a-f0-9-]{36}$/.test(id) && /^[a-f0-9]{32,128}$/.test(otp));
      receipt.stage = 'sign-in ' + pages.length;
      const page = await browser.newPage({
        viewport:{width:390,height:844}, locale:'en-US', timezoneId:'America/Chicago',
        reducedMotion:'reduce', serviceWorkers:'block',
      });
      pages.push(page);
      await page.context().route('**/*', route => {
        const url = new URL(route.request().url());
        const allow = url.origin === origin && (!url.pathname.startsWith('/.netlify/') ||
          priorities && url.pathname === '/.netlify/functions/diary-highlights') ||
          url.origin === backend && /^\/(auth|rest)\/v1\//.test(url.pathname);
        return allow ? route.continue() : route.abort();
      });
      page.on('response', response => {
        const url = new URL(response.url());
        if (url.origin === backend && url.pathname.startsWith('/rest/v1/rpc/') &&
            response.request().method() === 'POST') {
          receipt.requests.push({actor:users.findIndex(u=>u.id===id), rpc:url.pathname.split('/').at(-1),
            status:response.status(), request:response.headers()['sb-request-id']});
        }
      });
      const gate = await page.goto(origin + '/member/', {waitUntil:'domcontentloaded'});
      assert(gate.ok() && page.url() === origin + '/member/');
      if (!loopback) assert(gate.headers()['x-nf-request-id']);
      const [auth, matched] = await Promise.all([
        page.waitForResponse(r => r.url() === backend + '/auth/v1/verify' && r.request().method() === 'POST'),
        page.evaluate(async ({backend,apikey,origin,id,otp}) => {
          const config = window.RVA_ENV;
          if (location.origin !== origin || config?.supabaseUrl !== backend ||
              config.supabaseKey !== apikey || config.paymentMode !== 'synthetic') return false;
          const client = window.supabase.createClient(backend,apikey,
            {auth:{autoRefreshToken:false,detectSessionInUrl:false}});
          const {data,error} = await client.auth.verifyOtp({token_hash:otp,type:'email'});
          return !error && data.user.id === id;
        }, {backend,apikey,origin,id,otp}),
      ]);
      assert(auth.ok() && matched);
      const {user,access_token} = await auth.json();
      assert(user.id === id && user.email === email && access_token);
      sessions.push({email,headers:{apikey,Authorization:'Bearer ' + access_token}});
      receipt.logins.push({email,gate:gate.headers()['x-nf-request-id'],status:auth.status(),
        requestId:auth.headers()['sb-request-id']});
    }
    await walk(pages,sessions);
    await verifyBuild(origin,commit,loopback,priorities);
    receipt.stage = 'sign-out';
  } finally {
    await Promise.allSettled(pages.map(page => page.close()));
    for (const {email,headers} of sessions) {
      const result = await request(backend + '/auth/v1/logout?scope=local', {method:'POST',headers}).catch(() => null);
      receipt.cleanup.push({email,logout:result?.status,requestId:result?.headers.get('sb-request-id')});
    }
    assert(receipt.cleanup.every(item => item.logout === 204), 'TEST sign-out incomplete');
  }
  receipt.stage = 'complete';
  receipt.ok = true;
}
async function nutritionReview(options) {
  const {origin,commit,loopback,users,receipt,folder} = options;
  assert.equal(users.length,2);
  assert.equal(users[0].id,'d58fdba5-0a06-4aa8-b18d-c5e217f3942c');
  assert.equal(users[0].email,'rva-item2-791a80cec1d6-client@example.invalid');
  assert.equal(users[1].id,'f520bf03-ddfc-4216-95e2-041262e9cdfa');
  assert.equal(users[1].email,'rva-clientwave-v2-coach@example.invalid');
  const apikey = await verifyBuild(origin,commit,loopback,true);
  return signedSessions({...options,apikey,priorities:true},(pages,sessions)=>
    require('./nutrition-priorities-walk.cjs')({pages,sessions,origin,folder,receipt,loopback}));
}
module.exports = {run,paidDiary,verifyBuild,origin465,projectRef,backend,nutritionReview,nutritionOrigin};
