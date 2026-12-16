'use strict';
// Read-only after-state check for the two existing TEST fixtures. No admin
// key, email sender, local fallback, injected app response or plan writes.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const site = 'https://deploy-preview-382--revitalizedacademy.netlify.app';
const backend = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';

test('signed-in plan review on the deployed TEST build', {timeout:120000}, async t => {
  const {chromium} = require('playwright-core');
  const { RVA_PLANS_COMMIT:sha, RVA_PLANS_PROOF_DIR:dir } = process.env;
  assert(/^[a-f0-9]{40}$/.test(sha) && dir && path.isAbsolute(dir));
  const actors = ['A','B'].map(key => ({
    key, id:process.env['RVA_PLANS_' + key + '_USER'], otp:process.env['RVA_PLANS_' + key + '_OTP']
  }));
  for (const actor of actors) {
    assert(/^[a-f0-9-]{36}$/.test(actor.id) && /^[a-f0-9]{32,128}$/.test(actor.otp));
    delete process.env['RVA_PLANS_' + actor.key + '_OTP'];
  }
  assert(actors[0].id !== actors[1].id);
  const receipt = async () => {
    const res = await fetch(site+'/justyn-preview-build.json',{redirect:'error',cache:'no-store'});
    const body = await res.json();
    assert(res.ok && body.commit === sha && 'https://' + body.projectRef + '.supabase.co' === backend);
  };
  await receipt();
  await fs.mkdir(dir,{mode:0o700});
  const browser = await chromium.launch({
    executablePath:process.env.RVA_CHROMIUM_EXECUTABLE || '/usr/bin/chromium',
    env:{HOME:process.env.HOME, PATH:process.env.PATH, LANG:'en_US.UTF-8'}
  });
  t.after(() => browser.close());
  for (const {key,id,otp} of actors) {
    const context = await browser.newContext({ viewport:{width:390,height:900}, serviceWorkers:'block', timezoneId:'America/Chicago' });
    context.setDefaultTimeout(15000);
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === site && !url.pathname.startsWith('/.netlify/')) return route.continue();
      if (url.origin === backend && /^\/(auth|rest)\/v1\//.test(url.pathname)) return route.continue();
      return route.abort();
    });
    const page = await context.newPage();
    const shot = name => page.screenshot({path:path.join(dir,key+'-'+name+'.png'),fullPage:true});
    await page.goto(site+'/member/workouts/');
    const ok = await page.evaluate(async ({site,backend,id,otp})=>{
      const env = window.RVA_ENV;
      if (location.origin !== site || env?.environment !== 'staging' ||
          env.appOrigin !== site || env.supabaseUrl !== backend || env.paymentMode !== 'synthetic') return false;
      const client = window.supabase.createClient(backend,env.supabaseKey,{auth:{autoRefreshToken:false,detectSessionInUrl:false}});
      const {data,error} = await client.auth.verifyOtp({type:'email',token_hash:otp});
      return !error && data.user?.id === id && data.user.email.endsWith('@example.invalid');
    }, {site,backend,id,otp});
    assert(ok,'TEST identity mismatch');
    try {
      await page.reload();
      await page.locator('#client-section-workspace:visible').waitFor();
      if (key==='A') {
        const plan=page.locator('.client-workouts-plan');
        await plan.getByText('Strength and walking · TEST 382',{exact:true}).first().waitFor();
        assert.equal(await plan.locator('progress').getAttribute('value'),'1');
        assert.equal(await plan.locator('progress').getAttribute('max'),'2');
        await shot('workout');
        await plan.getByRole('button',{name:'Start Workout'}).click();
        await page.locator('.client-workouts-exercises li').first().waitFor();
        await shot('exercise');
      } else {
        await page.getByText('No upcoming workouts are assigned to your account.').waitFor();
        assert.equal(await page.locator('.client-workouts-plan').count(),0);
        await shot('workout');
      }
      await page.goto(site+'/member/nutrition/?date=2026-12-16');
      const meal = page.locator('[data-nutrition="plan"]');
      if (key==='A') {
        await meal.getByText('Lunch routine · TEST 382',{exact:true}).waitFor();
        await meal.getByRole('button',{name:'Log meal'}).waitFor();
        assert.match(await meal.locator('[data-goal=energy_kcal]').innerText(),/420\s*\/\s*2,?100/);
        assert.match(await meal.locator('[data-goal=protein_g]').innerText(),/34\s*\/\s*140/);
      } else {
        await meal.getByText('No meal plan assigned').waitFor();
        assert.doesNotMatch(await meal.innerText(),/TEST 382/);
      }
      await shot('meal');
    } finally {
      await page.evaluate(async backend=>{
        const app = window.supabase.createClient(backend,window.RVA_ENV.supabaseKey);
        await app.auth.signOut({scope:'local'});
      },backend);
      await context.close();
    }
  }
  await receipt();
});
