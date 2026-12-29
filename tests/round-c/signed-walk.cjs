'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const {chromium} = require('playwright');
const {origin, test, projectRef, commit, receive} = require('./review-input.cjs');
const checks = require('./index.cjs');
const mealCheck = require('./meal-check.cjs');
const items = ['C1','C2','C3','C4','C5','C6','D4','C7','C8'];

const dir = 'round-c-signed-in';
const roles = ['a','b','coach','owner'];
const now = () => new Date().toISOString();
const report = {
  origin, projectRef, commit, runner:process.env.GITHUB_SHA, started:now(), workflow:process.env.GITHUB_RUN_ID,
  attempt:process.env.GITHUB_RUN_ATTEMPT, sessions:{}, notes:[], screenshots:[], results:{},
};
let stage = 'hosted receipt';

async function read(file) {
  const response = await fetch(origin + '/' + file, {redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
  assert(response.ok && response.headers.get('x-nf-request-id'));
  return response;
}
async function checkDeploy() {
  const response = await read('round-c.json');
  assert.deepEqual(await response.json(), {commit,projectRef});
  return response.headers.get('x-nf-request-id');
}

async function login(browser, role, spec, pages) {
  const context = await browser.newContext({
    viewport:{width:['coach','owner'].includes(role) ? 1460 : 1050, height:1080},
    timezoneId:'America/Chicago', locale:'en-US', reducedMotion:'reduce', serviceWorkers:'block'
  });
  // No mocked routes. Allow only the preview and its isolated TEST APIs.
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    const allowed = url.origin === origin && !url.pathname.startsWith('/.netlify/') ||
      url.origin === test && /^\/(auth|rest|storage)\/v1\//.test(url.pathname);
    return allowed ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  pages.set(page, role);
  page.setDefaultTimeout(25000);
  await page.addInitScript(({origin,test}) => {
    window.addEventListener('DOMContentLoaded', () => {
      const c = window.RVA_ENV;
      if (location.origin === origin && c?.appOrigin === origin && c.supabaseUrl === test &&
          c.environment === 'staging' && c.paymentMode === 'synthetic') {
        window.__qa = window.supabase.createClient(test,c.supabaseKey,{
          auth:{autoRefreshToken:false,detectSessionInUrl:false}
        });
      }
    });
  },{origin,test});
  const route = ['coach','owner'].includes(role) ? '/portal/' : '/member/';
  const gate = await page.goto(origin + route,{waitUntil:'domcontentloaded'});
  assert(gate.ok() && gate.headers()['x-nf-request-id'] && new URL(page.url()).origin === origin);
  await page.waitForFunction(() => !!window.__qa?.auth);
  const [response, matched] = await Promise.all([
    page.waitForResponse(r => r.url() === test + '/auth/v1/verify' && r.request().method() === 'POST'),
    page.evaluate(async ({hash,id}) => {
      const {data,error} = await window.__qa.auth.verifyOtp({token_hash:hash,type:'email'});
      return !error && data.user?.id === id && data.user.email?.endsWith('@example.invalid');
    },{hash:spec.codes[role],id:spec.users[role].id})
  ]);
  assert(response.ok() && matched);
  report.sessions[role] = {route,gate:gate.headers()['x-nf-request-id'],verified:response.status(),matched,at:now()};
  return page;
}

// Use a neutral synthetic fixture only when the signed-in member has no photo.
// The API is the app's own profile upload flow, including its private bucket.
async function preparePhoto(ctx) {
  const {visit} = require('./signed-checks.cjs');
  await visit(ctx,'a',ctx.a,'/member/community/');
  const created = await ctx.a.evaluate(async id => {
    const client = window.__qa;
    const prior = await client.rpc('get_my_member_profile_photo');
    if (prior.error || !window.RVAProfilePhoto) throw Error('Profile unavailable');
    if (prior.data) return false;
    const canvas = document.createElement('canvas');
    canvas.width=canvas.height=160;
    const pen=canvas.getContext('2d');
    pen.fillStyle='#195996';
    pen.fillRect(0,0,160,160);
    pen.font='bold 100px sans-serif';
    pen.fillStyle='white';
    pen.textAlign='center';
    pen.fillText('A',80,115);
    const image = await new Promise(resolve => canvas.toBlob(resolve,'image/jpeg'));
    await window.RVAProfilePhoto.save(client,id,image);
    return true;
  },ctx.users.a.id);
  ctx.note('C4',created ? 'Member A saved a blue A avatar on the synthetic TEST profile.' : 'Member A used the existing TEST profile photo.');
}

async function main() {
  fs.mkdirSync(dir,{recursive:true});
  report.before = await checkDeploy();
  const runtime = await (await read('runtime-config.js')).text();
  const config = JSON.parse(runtime.match(/^window\.RVA_PUBLIC_CONFIG = (.*);/)[1]);
  assert(config.appOrigin === origin && config.environment === 'staging' && config.paymentMode === 'synthetic');
  assert(config.supabaseUrl === test && config.hhlClassGroupsPreview === true);
  assert(/^sb_publishable_[\w-]+$/.test(config.supabaseKey));
  stage = 'TEST approval';
  const spec = await receive(config.supabaseKey);
  assert(/^[0-9a-f-]{36}$/.test(spec.postId));
  assert.equal(new Set(roles.map(role => spec.users[role].id)).size, roles.length);
  report.run = spec.run;
  report.latestStoredScore = spec.healthScore;
  report.authorized = await checkDeploy();
  stage = 'browser';
  const browser = await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE,
    env:{HOME:process.env.HOME,PATH:process.env.PATH,LANG:'en_US.UTF-8'}});
  report.browser = browser.version();
  const pages = new Map();
  const ctx = {
    origin,run:spec.run,users:spec.users,
    post:{id:spec.postId, body:'Round C ' + spec.run + ' · Walk after lunch'},
    note(item,message) { report.notes.push({item,message,at:now()}); },
    async shot(target, name) {
      const page = typeof target.url === 'function' ? target : target.page();
      const role = pages.get(page);
      const url = new URL(page.url());
      assert(role && url.origin === origin && /^(?:c[1-8]|d4)-[a-z-]+$/.test(name));
      await page.bringToFront();
      await page.locator('.rva-dashboard-splash:visible').first().waitFor({state:'hidden'});
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.locator('input[type=password]:visible').count(),0);
      assert(await page.evaluate(async id => (await window.__qa.auth.getUser()).data.user?.id === id,
        spec.users[role].id));
      const file = name + '.png';
      const bytes = await target.screenshot({path:dir+'/'+file,animations:'disabled',
        mask:[page.locator('input[type=email]:visible,#contact-email:visible,#contact-phone:visible,#staff-email:visible'),
          page.getByText(/\S+@\S+\.\w+/)], maskColor:'#35495e'});
      report.screenshots.push({file,role,at:now(),url:origin+url.pathname+
        (['?section=program','?view=resources'].includes(url.search) ? url.search : '')+url.hash,sha256:createHash('sha256').update(bytes).digest('hex')});
    }
  };
  try {
    for (const role of roles) {
      stage = 'TEST login ' + role;
      try {
        ctx[role] = await login(browser,role,spec,pages);
      } catch {
        report.notes.push({item:stage,message:'Authentication check did not complete',at:now()});
        process.exitCode = 1;
      }
    }
    for (const item of items) {
      stage = item;
      (report.deploymentChecks ??= {})[item] = await checkDeploy();
      try {
        if (item === 'D4') {
          report.recipe = await mealCheck(ctx.owner, origin, ctx.shot);
          assert.equal(report.recipe.status,'PASS');
        } else if (item === 'C7' || item === 'C8') {
          const type = item === 'C7' ? 'challenges' : 'exercises';
          report[type] = await mealCheck(ctx.owner, origin, ctx.shot, type);
          ctx.note(item,'Inspected the current '+type+' editor only. No save, publication, prizes or uploads.');
        } else {
          if (item === 'C4') await preparePhoto(ctx);
          await checks[item](ctx);
        }
        report.results[item] = 'PASS';
      } catch (error) {
        // Full Playwright errors can contain signed URLs or private contact details.
        const line = error.stack?.match(/(?:signed-(?:metrics|ping|checks|walk)|meal-check)\.cjs:(\d+)/)?.[1];
        report.results[item] = 'FAIL';
        report.notes.push({item,line,source:error.stack?.match(/([a-z-]+\.cjs):\d+/)?.[1],timeout:error.name === 'TimeoutError',at:now()});
        process.exitCode = 1;
      }
      console.log(item,report.results[item]);
    }
    stage = 'final receipt';
    report.after = await checkDeploy();
    stage = 'complete';
  } finally {
    for (const [page,role] of pages) {
      const ok = await page.evaluate(async () =>
        !(await window.__qa.auth.signOut({scope:'local'})).error).catch(() => false);
      if (report.sessions[role]) report.sessions[role].signedOut = ok;
      if (!ok) process.exitCode = 1;
    }
    await browser.close();
  }
}
main().catch(() => { console.log('Stopped at',stage); process.exitCode = 1; }).finally(() => {
  for (const item of items) report.results[item] ??= 'BLOCKED';
  report.stage = stage;
  report.ended = now();
  fs.writeFileSync(dir+'/receipt.json',JSON.stringify(report,null,2)+'\n');
});
