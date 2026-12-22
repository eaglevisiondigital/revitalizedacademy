'use strict';

// Use only the two pinned TEST deployments. Never substitute local files or API responses.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { setTimeout: pause } = require('node:timers/promises');
const project = 'ferlxtisjxdvkjkgkqiy';
const before = 'https://6b2afc6deeaef8f9f98b9d92--revitalizedacademy.netlify.app';
const after = 'https://deploy-preview-425--revitalizedacademy.netlify.app';
const baseSHA = '725edac3bf216f6568c6ccdc0c9aa3b9cda39b22';
const headSHA = process.env.EXPECTED_COMMIT;
const options = { viewport: { width:390, height:844 }, timezoneId:'America/Chicago',
  locale:'en-US', reducedMotion:'reduce', serviceWorkers:'block' };

async function check(origin, commit) {
  const r = await fetch(origin + '/round-a.json', { redirect:'error', cache:'no-store', signal:AbortSignal.timeout(10000) });
  assert.equal(r.status,200);
  assert.deepEqual(await r.json(), {commit, projectRef:project});
  const runtime = await fetch(origin + '/runtime-config.js', {redirect:'error'});
  const config = JSON.parse((await runtime.text()).match(/^window.RVA_PUBLIC_CONFIG = (.*);/)[1]);
  assert(config.allowedOrigins.includes(origin) && config.environment === 'staging' && config.paymentMode === 'synthetic');
  assert.equal(config.supabaseUrl, 'https://' + project + '.supabase.co');
  assert.match(config.supabaseKey, /^sb_publishable_/);
}

async function open(page, origin, route) {
  const url = origin + '/member/' + route;
  const response = await page.goto(url, {waitUntil:'domcontentloaded'});
  assert.equal(response.status(),200);
  assert.equal(new URL(page.url()).origin,origin);
  assert.equal(await page.evaluate(() => window.RVA_ENV?.projectRef),project);
  return response.headers()['x-nf-request-id'];
}

async function gates(browser) {
  const page = await browser.newPage(options);
  page.setDefaultTimeout(15000);
  const routes = [
    ['app/', 'Sign in through your account to continue.'],
    ['progress/', 'Sign in through your account to view your progress.'],
    ['habits/', 'Sign in through your account to track your habits.'],
    ['courses/?view=detox', 'Sign in through your account to view your courses.'],
    ['workouts/', 'Sign in through your account to continue.']
  ];
  for (const origin of [before, after]) {
    await open(page, origin, '');
    await page.locator('#login-form').waitFor();
    for (const [route, message] of routes) {
      const id = await open(page, origin, route);
      await page.getByText(message, {exact:true}).first().waitFor();
      assert.equal(await page.locator('.shell-dock:visible, #health-score:visible, [data-workout-id]:visible').count(),0);
      console.log('Signed out', origin, route, id);
    }
    assert.equal(await page.locator('#shell-menu nav[aria-label="Sections"] a').count(),5);
    const js = await fetch(origin + '/member/progress/progress.js', {redirect:'error'});
    assert(js.ok);
    const source = await js.text();
    assert.equal(source.includes('Weight history') && source.includes('Habit history'), origin === after);
  }
  await page.close();
}

async function main() {
  assert.match(headSHA, /^[a-f0-9]{40}$/);
  await check(before,baseSHA);
  for (let attempt=0; ; attempt++) {
    try { await check(after,headSHA); break; }
    catch (error) { if (attempt >= 30) throw error; await pause(5000); }
  }
  const browser = await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE, headless:true});
  try {
    await gates(browser);
    await check(after,headSHA);
    console.log('Verified both hosted TEST builds and their signed-out gates.',baseSHA,headSHA);
  } finally { await browser.close(); }
}
main().catch(error => {console.error(error);process.exitCode=1;});
