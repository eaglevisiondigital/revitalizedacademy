'use strict';
// Opt-in. Supply fresh @example.invalid TEST fixtures and one-use email hashes.
// A loopback UI is diagnostic only, even when Auth and the database are hosted.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const hosted = 'https://deploy-preview-382--revitalizedacademy.netlify.app';
const local = 'http://127.0.0.1:3098';
const backend = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const read = 'coach_get_personalized_plans';
const save = 'coach_save_personalized_plan';

test('assigned and unassigned TEST coaches on one workout record', { timeout:240000 }, async t => {
  const { chromium } = require('playwright-core');
  const {
    RVA_PLANS_COMMIT:commit, RVA_PLANS_PROOF_DIR:dir, RVA_PLANS_ORIGIN:site = hosted,
    RVA_PLANS_CONTACT:contact, RVA_PLANS_NO_PLAN:noPlan, RVA_PLANS_PROXY:proxy
  } = process.env;
  assert(site === hosted || site === local);
  assert(/^[a-f0-9]{40}$/.test(commit) && dir && path.isAbsolute(dir));
  assert(uuid.test(contact) && (!noPlan || (uuid.test(noPlan) && noPlan !== contact)));
  const actors = ['COACH','OTHER'].map(key => {
    const prefix = 'RVA_PLANS_' + key;
    const id = process.env[prefix + '_USER'];
    const otp = process.env[prefix + '_OTP'];
    delete process.env[prefix + '_OTP'];
    assert(uuid.test(id) && /^[a-f0-9]{32,128}$/.test(otp));
    return { id, otp };
  });
  assert(actors[0].id !== actors[1].id);
  async function receipt() {
    const response = await fetch(site + '/justyn-preview-build.json', { redirect:'error', cache:'no-store' });
    const build = await response.json();
    assert(response.ok && build.commit === commit && 'https://' + build.projectRef + '.supabase.co' === backend);
  }
  await receipt();
  await fs.mkdir(dir, { mode:0o700 });
  const result = { site, hosted:site === hosted, backend, commit, started:new Date(), auth:[] };
  const browser = await chromium.launch({
    executablePath:process.env.RVA_CHROMIUM_EXECUTABLE || '/usr/bin/chromium',
    proxy:proxy ? { server:proxy, bypass:'127.0.0.1' } : undefined,
    env:{ HOME:process.env.HOME, PATH:process.env.PATH, LANG:'en_US.UTF-8' }
  });
  const pages = [];
  t.after(async () => {
    for (const p of pages) {
      await p.evaluate(() => window.RA_PORTAL?.authClient.auth.signOut({scope:'local'})).catch(() => {});
    }
    await browser.close();
  });
  const shot = (locator, name) => locator.screenshot({
    path:path.join(dir, name + '.png'), animations:'disabled',
    mask:[locator.locator('.plan-heading h3')], maskColor:'#dde6e0'
  });
  async function login({id,otp}) {
    const context = await browser.newContext({
      viewport:{width:1480,height:1540}, timezoneId:'America/Chicago', serviceWorkers:'block', reducedMotion:'reduce'
    });
    context.setDefaultTimeout(25000);
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === site && !url.pathname.startsWith('/.netlify/') && !url.pathname.startsWith('/pay/')) return route.continue();
      if (url.origin === backend && /^\/(auth|rest)\/v1\//.test(url.pathname) &&
          !/payment|nmi|finance|merchant|billing|checkout|invoice/i.test(url.pathname)) return route.continue();
      return route.abort();
    });
    const page = await context.newPage();
    pages.push(page);
    await page.goto(site + '/portal/', {waitUntil:'domcontentloaded'});
    const [auth,verified] = await Promise.all([
      page.waitForResponse(r => r.url() === backend + '/auth/v1/verify' && r.request().method() === 'POST'),
      page.evaluate(async ({site,backend,id,otp,environment}) => {
        const env = window.RVA_ENV;
        if (location.origin !== site || env?.environment !== environment || env.appOrigin !== site ||
            env.supabaseUrl !== backend || env.paymentMode !== 'synthetic') return false;
        const {data,error} = await window.RA_PORTAL.authClient.auth.verifyOtp({type:'email',token_hash:otp});
        return !error && data.user?.id === id && data.user.email.endsWith('@example.invalid');
      }, {site,backend,id,otp,environment:site === hosted ? 'staging' : 'local'})
    ]);
    assert(verified && auth.ok(), 'Expected a signed-in synthetic TEST coach');
    result.auth.push({ role:'coach', verifyHTTP:auth.status(), distinctIdentityVerified:true });
    return page;
  }
  async function open(page, id) {
    await page.goto(site + '/portal/?contact=' + id, {waitUntil:'domcontentloaded'});
    const role = page.locator('#portal-view:not(.hidden) #staff-role');
    await role.waitFor({state:'attached'});
    assert.equal((await role.textContent()).trim().toLowerCase(), 'coach');
    assert(await page.evaluate(expected => window.RA_PORTAL.currentUserId() === expected, actors[pages.indexOf(page)].id));
    await page.waitForFunction(() => ['coaching.manage','health.private.view','crm.view'].every(window.RA_PORTAL.hasPermission));
    await page.locator('.rva-dashboard-splash:visible').first().waitFor({state:'hidden'});
  }
  async function plans(page, id) {
    await open(page, id);
    const toggle = page.locator('#client-plans-open');
    await toggle.waitFor();
    assert((await page.locator('#contact-email').textContent()).endsWith('@example.invalid'), 'Synthetic contact required');
    const response = page.waitForResponse(r => r.url() === backend + '/rest/v1/rpc/' + read && r.request().method() === 'POST');
    await toggle.click();
    const reply = await response;
    assert(reply.ok() && reply.request().postDataJSON().p_contact_id === id, 'Expected assigned contact read');
    return reply.json();
  }
  const assigned = await login(actors[0]);
  const panel = assigned.locator('#client-plans');
  const form = assigned.locator('#client-plan-workout');
  const title = 'Coach workout · TEST ' + contact.slice(0,8);
  const start = await plans(assigned, contact);
  assert(start.can_workout && start.workouts.length > 0, 'No workout options for assigned coach');
  assert(!start.workout_plan || start.workout_plan.title === title, 'Refusing to replace a plan');
  const workout = start.workouts.find(w => /Full Body Strength/i.test(w.title)) || start.workouts[0];
  const picker = form.locator('select[name=workout_id]');
  let payload, planId;
  if (!start.workout_plan) {
    await form.locator('[name=title]').fill(title);
    await picker.selectOption(workout.id);
    await shot(panel, '01-selected');
    const saved = assigned.waitForResponse(r => r.url() === backend + '/rest/v1/rpc/' + save && r.request().method() === 'POST');
    await form.getByRole('button', {name:'Save workout plan'}).click();
    const response = await saved;
    payload = response.request().postDataJSON();
    planId = await response.json();
    assert(response.ok() && uuid.test(planId) && payload.p_contact_id === contact && payload.p_previous_id === null);
    await panel.getByText('Workout plan saved.', {exact:true}).waitFor();
    await shot(panel, '02-saved');
    result.saveHTTP = response.status();
  } else {
    // A previous attempt may have stopped after saving. Never replace that plan.
    result.readbackOnly = true;
    planId = start.workout_plan.id;
    payload = {p_contact_id:contact,p_kind:'workout',p_title:title,p_notes:null,p_starts_on:start.workout_plan.starts_on,
      p_items:[{day_number:1,workout_id:workout.id,notes:null}],p_targets:{}};
  }
  async function confirm() {
    const { workout_plan:plan } = await plans(assigned, contact);
    assert(plan.id === planId && plan.title === title && plan.starts_on === payload.p_starts_on);
    assert(plan.items.length === 1 && plan.items[0].workout_id === workout.id && plan.items[0].status === 'assigned');
    await panel.getByText(title, {exact:true}).waitFor();
    assert.equal(await picker.inputValue(), workout.id);
    assert((await picker.locator('option:checked').innerText()).includes(workout.title));
  }
  await confirm();
  await shot(panel, '03-reopened');
  result.reopened = { workout:workout.title, date:payload.p_starts_on, sessions:1 };
  // The Schedule workout screen uses a different RPC from the plan editor.
  // It must see this same session, and reject unrelated coaches before disclosing access.
  result.scheduler = await assigned.evaluate(async ({contact,title,date}) => {
    const {data,status} = await window.RA_PORTAL.authClient.rpc('get_coach_activity_programming', {
      p_contact_id:contact, p_area:'workouts'
    });
    return {status, matches:data?.items.filter(row => row.title === title && row.date === date).length};
  }, {contact,title:workout.title,date:payload.p_starts_on});
  assert.deepEqual(result.scheduler,{status:200,matches:1});

  const other = await login(actors[1]);
  await open(other, contact);
  const blocked = other.locator('#contact-loading').filter({hasText:'This contact record could not be loaded'});
  const toggle = other.locator('#client-plans-open');
  await blocked.or(toggle).first().waitFor();
  if (await blocked.isVisible()) {
    await shot(blocked, '04-denied');
  } else {
    await toggle.click();
    await other.getByText(/Plan access is unavailable/).waitFor();
    await shot(other.locator('#client-plans'), '04-denied');
  }
  assert.equal(await other.locator('#client-plan-workout').count(), 0);
  // Replay a valid replacement against the current plan, so a stale revision
  // cannot accidentally satisfy the negative check.
  result.denial = await other.evaluate(async ({read,save,payload}) => {
    const client = window.RA_PORTAL.authClient;
    const answer = {};
    const p_contact_id = payload.p_contact_id;
    for (const [method, args] of [
      [read, {p_contact_id}], [save, payload],
      ['get_coach_activity_programming',{p_contact_id,p_area:'workouts'}],
      ['schedule_coach_client_workout',{p_contact_id,p_workout_id:payload.p_items[0].workout_id,
        p_scheduled_date:payload.p_starts_on,p_assignment_id:crypto.randomUUID()}]
    ]) {
      const {data,error,status} = await client.rpc(method,args);
      answer[method] = { status, code:error?.code, noData:data === null };
    }
    return answer;
  }, {read,save,payload:{...payload,p_previous_id:planId,p_title:'Denied replacement · TEST'}});
  for (const denial of Object.values(result.denial)) {
    assert.deepEqual(denial, {status:403,code:'42501',noData:true});
  }
  await confirm();
  result.unchangedAfterDenial = true;
  await shot(panel, '05-unchanged');
  if (noPlan) {
    const denied = await plans(assigned, noPlan);
    assert(denied.can_workout === false && !denied.workout_plan && !denied.workouts.length);
    await panel.locator('.plan-heading, .form-status.error').first().waitFor();
    assert.equal(await panel.locator('[data-plan-kind=workout], #client-plan-workout').count(), 0);
    await shot(panel, '06-no-access');
    result.noWorkoutOption = true;
    result.noPlanWrite = await assigned.evaluate(async ({save,body}) => {
      const {data,error,status} = await window.RA_PORTAL.authClient.rpc(save,body);
      return {status,code:error?.code,noData:data === null};
    }, { save, body:{...payload,p_contact_id:noPlan,p_previous_id:null} });
    assert.deepEqual(result.noPlanWrite, {status:403,code:'42501',noData:true});
    result.noPlanScheduler = await assigned.evaluate(async p_contact_id => {
      const {error,status} = await window.RA_PORTAL.authClient.rpc('get_coach_activity_programming', {
        p_contact_id,p_area:'workouts'
      });
      return {status,code:error?.code,message:error?.message};
    },noPlan);
    assert.deepEqual(result.noPlanScheduler, {status:400,code:'22023',message:'The client has no active workout access'});
  }
  await receipt();
  await fs.writeFile(path.join(dir, 'coach-check.json'), JSON.stringify(result, null, 2) + '\n', {mode:0o600});
  t.diagnostic(JSON.stringify(result));
});
