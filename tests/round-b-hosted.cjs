'use strict';

// Check only the hosted PR alias and signed-out pages here. The sample walk
// runs separately, without a network connection or any TEST credentials.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { setTimeout: pause } = require('node:timers/promises');
const { chromium } = require('playwright');
const { REVIEW_ID, EXPECTED_COMMIT } = process.env;
const projectRef = 'ferlxtisjxdvkjkgkqiy';
const origin = 'https://deploy-preview-' + REVIEW_ID + '--revitalizedacademy.netlify.app';

async function read(file) {
  const response = await fetch(origin + '/' + file, {
    redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10000),
  });
  assert.equal(response.status, 200, file);
  return response;
}

async function checkCommit() {
  const receipt = await (await read('round-b.json')).json();
  assert.deepEqual(receipt, { commit: EXPECTED_COMMIT, projectRef });
}

async function main() {
  assert.match(REVIEW_ID, /^[1-9]\d*$/);
  assert.match(EXPECTED_COMMIT, /^[a-f0-9]{40}$/);
  const deadline = Date.now() + 180000;
  for (;;) {
    try { await checkCommit(); break; }
    catch (error) { if (Date.now() >= deadline) throw error; await pause(5000); }
  }
  const runtime = await (await read('runtime-config.js')).text();
  const config = JSON.parse(runtime.match(/^window.RVA_PUBLIC_CONFIG = (.*);/)[1]);
  assert.equal(config.appOrigin, origin);
  assert.equal(config.environment, 'staging');
  assert.equal(config.paymentMode, 'synthetic');
  assert.equal(config.supabaseUrl, 'https://' + projectRef + '.supabase.co');
  assert.match(config.supabaseKey, /^sb_publishable_/);

  for (const file of ['app/client-home.css', 'app/member-intake.js', 'navigation/member-dock.js',
    'navigation/member-dock.css', 'nutrition/diary.js', 'nutrition/meal-plans.css',
    'nutrition/nutrition.js', 'nutrition/bowel-logging.js',
    'member-recipes.js', 'progress/page.js', 'progress/progress.js']) {
    const name = 'member/' + file;
    const bytes = Buffer.from(await (await read(name)).arrayBuffer());
    assert(bytes.equals(fs.readFileSync(name)), name + ' differs from the PR head');
    console.log('Matches PR head', name);
  }

  const browser = await chromium.launch({ executablePath: process.env.RVA_CHROMIUM_EXECUTABLE });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    page.setDefaultTimeout(15000);
    if (REVIEW_ID === '426') {
      const script = await read('round-b-sign-in.js');
      assert.equal(await script.text(), fs.readFileSync('scripts/staging/round-preview/sign-in.js', 'utf8'));
      const signIn = origin + '/round-b-sign-in/';
      await page.goto(signIn);
      assert.equal(await page.locator('button').isHidden(), true);
      await page.goto(signIn + '?check=1#member=A&token_hash=' + 'a'.repeat(64));
      await page.getByRole('button', { name: 'Sign in as Member A' }).waitFor();
      assert.equal(page.url(), signIn);
      const endpoint = config.supabaseUrl + '/auth/v1/verify';
      let attempts = 0;
      await page.route(endpoint, async route => {
        attempts++;
        const request = route.request();
        assert.equal(request.method(), 'POST');
        assert.deepEqual(request.postDataJSON(), { type: 'email', token_hash: 'a'.repeat(64) });
        await route.fulfill({ status: 400, headers: { 'Access-Control-Allow-Origin': origin }, json: {} });
      });
      await page.locator('button').click();
      await page.getByText('Sign-in failed.', { exact: false }).waitFor();
      assert.equal(attempts, 1);
      assert.equal(page.url(), signIn);
      console.log('The TEST sign-in waits for a click, clears the fragment and rejects an invalid code.');
    }
    for (const [route, guard] of [
      ['', '#login-form'],
      ['app/', '#client-status'],
      ['messages/', '#messages-gate-status'],
      ['progress/', '#progress-access-status'],
      ['progress/?section=program', '#progress-access-status'],
      ['nutrition/', '#nutrition-access-status'],
      ['nutrition/?view=recipes', '#nutrition-access-status'],
      ['recipes/', '#recipes-access-status'],
      ['habits/', '#habit-access-status'],
    ]) {
      const url = origin + '/member/' + route;
      const response = await page.goto(url, { waitUntil: 'domcontentloaded' });
      assert.equal(response.status(), 200);
      assert.equal(page.url(), url);
      assert.equal(await page.evaluate(() => window.RVA_ENV?.projectRef), projectRef);
      const status = page.locator(guard);
      await (route ? status.filter({ hasText: /^Sign in\b/ }) : status).waitFor();
      if (route === 'nutrition/?view=recipes') assert.equal(await status.innerText(), 'Sign in to open the recipe library.');
      if (route.startsWith('progress/')) {
        assert.equal(await page.locator('.progress-page-header h1').innerText(), route === 'progress/' ? 'Biometrics' : 'Progress');
      }
      assert.equal(await page.locator('.shell-dock:visible, .shell-toggle:visible').count(), 0);
      console.log('Signed out', url, response.headers()['x-nf-request-id']);
    }
    await checkCommit();
    console.log('Hosted TEST preview verified at', EXPECTED_COMMIT);
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
