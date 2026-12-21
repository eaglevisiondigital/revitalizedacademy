'use strict';
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { chromium } = require('playwright-core');

const origin = 'https://deploy-preview-414--revitalizedacademy.netlify.app';
const project = 'bvooallokgfktssadsrv';
const staging = 'https://' + project + '.supabase.co';
const script = '/member/onboarding/onboarding.js';
const expectedScript = '952c7415e2bd181f4dc9d66d9a2e7c940d18629691a2a358b23ce28c09602fae';
// Pin the active TEST identity before any sign-out. Never log the password or Auth responses.
const expectedUser = '93397f1e1ab8aa894dc956bbfd56ca16666f022524ca016e5c13d4584b0f788c';
const email = 'rva' + process.env.REVIEW_NUMBER + 'walk@example.com';
const grant = staging + '/auth/v1/token?grant_type=password';
const localLogout = staging + '/auth/v1/logout?scope=local';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const rpc = name => staging + '/rest/v1/rpc/' + name;
let step = 'preview build';

async function verifyBuild() {
  const result = await fetch(origin + '/agreement-preview-build.json', {redirect: 'error', cache: 'no-store'});
  assert.equal(result.status, 200);
  const receipt = await result.json();
  assert.equal(receipt.commit, process.env.EXPECTED_COMMIT);
  assert.equal(receipt.projectRef, project);
  assert.equal(receipt.onboarding.sha256, expectedScript);
}

async function openSignedOut(context, path) {
  step = 'signed-out ' + path;
  const page = await context.newPage();
  const [asset, response] = await Promise.all([
    page.waitForResponse(r => new URL(r.url()).pathname === script),
    page.goto(origin + path)
  ]);
  // An uninvited, signed-out onboarding page replaces its history entry with
  // /member/ after Auth initializes. Check the response and settled URL separately.
  const location = new URL(response.url());
  const bytes = await asset.body();
  const digest = sha(bytes);
  const source = bytes.toString('utf8');
  assert.ok(source.includes("event==='SIGNED_IN'&&session?.user?.id&&!identity&&!busy"));
  assert.ok(source.includes("!el('agreements').querySelector('form'))load();"));
  assert.ok(source.includes('if((returnHome || plainLogin)'));
  assert.ok(source.includes('window.RVAFoundationsPricing?.tier(enrollment)'));
  const labels = await page.evaluate(() => [9900, 26700, 47400, 82800].map(amount_cents =>
    window.RVAFoundationsPricing.tier({program_code: 'holistic-foundations', currency: 'USD', amount_cents}).label));
  assert.deepEqual(labels, ['USD 99.00/month · 3-month minimum', 'USD 267.00 for 3 months paid up front',
    'USD 474.00 for 6 months', 'USD 828.00 for 12 months']);
  const runtime = await page.evaluate(() => ({
    staging: window.RVA_ENV?.environment === 'staging',
    synthetic: window.RVA_ENV?.paymentMode === 'synthetic',
    project: window.RVA_ENV?.projectRef,
    allowed: window.RVA_ENV?.fallbackOrigins?.includes(window.location.origin)
  }));
  console.log({page: response.status(), sameOrigin: location.origin === origin,
    samePath: location.pathname === path, script: asset.status(), digest, runtime});
  assert.equal(response.status(), 200);
  assert.equal(location.origin + location.pathname, origin + path);
  assert.equal(digest, expectedScript);
  assert.deepEqual(runtime, {staging: true, synthetic: true, project, allowed: true});
  await page.locator('#sign-in').waitFor();
  await page.waitForFunction(() => window.supabase && document.querySelector('#status')?.textContent.trim());
  assert.equal(page.url(), origin + '/member/');
  assert.ok(await page.evaluate(url => window.RVA_ENV.supabaseUrl === url, staging));
  console.log('PASS', step, 'with four pricing tiers, retry, form and dashboard return guards on TEST');
  return page;
}

function verifyMember(user) {
  assert.equal(sha(user.id), expectedUser);
  assert.equal(user.email, email);
}

async function signIn(page, password) {
  assert.equal(page.url(), origin + '/member/');
  await page.locator('#sign-in').waitFor();
  assert.equal(await page.inputValue('#password'), '');
  await page.fill('#email', email);
  await page.fill('#password', password);
  const access = page.waitForResponse(rpc('member_paid_access_allowed')).catch(() => null);
  const [response] = await Promise.all([
    page.waitForResponse(grant),
    page.click('#sign-in')
  ]);
  console.log(step, 'password grant HTTP', response.status());
  assert.equal(response.status(), 200);
  verifyMember((await response.json()).user);
  await page.waitForURL(origin + '/member/app/');
  const allowed = await access;
  assert.ok(allowed?.ok());
  assert.equal(await allowed.json(), true);
  await page.locator('#client-workspace #dashboard-greeting').waitFor();
  console.log('PASS', step, 'verified TEST user, member access and visible dashboard');
}

async function walk(context, password) {
  const first = await openSignedOut(context, '/member/onboarding/');
  const page = await openSignedOut(context, '/member/');
  if (!password) {
    console.log('Signed-out checks complete. No member session used.');
    return;
  }

  // A new runner has no restored session. Establish just the designated TEST session.
  step = 'initial TEST login';
  const retry = first.waitForRequest(rpc('my_onboarding_context')).catch(() => null);
  await signIn(page, password);
  const retried = await retry;
  if (retried) console.log('Waiting tab requested its onboarding context after sign-in');
  await first.close();

  step = 'session-local TEST sign-out';
  await verifyBuild();
  await page.click('[data-panel="more"]');
  // Only the dashboard's local logout is allowed, and only after the ID check.
  await page.route(localLogout, route => route.continue(), {times: 1});
  const [logout, asset] = await Promise.all([
    page.waitForResponse(localLogout),
    page.waitForResponse(r => new URL(r.url()).pathname === script),
    page.click('#client-sign-out')
  ]);
  assert.ok(logout.ok());
  await page.waitForURL(origin + '/member/');
  assert.equal(sha(await asset.body()), expectedScript);
  await page.waitForFunction(url => window.RVA_ENV?.supabaseUrl === url &&
    window.RVA_ENV.environment === 'staging' && window.RVA_ENV.paymentMode === 'synthetic' &&
    window.supabase && document.querySelector('#status')?.textContent.trim(), staging);
  await page.locator('#sign-in').waitFor();
  console.log('PASS', step, 'HTTP', logout.status(), 'and sign-in form visible');
  step = 'fresh password sign-in after logout';
  await signIn(page, password);
}

async function main() {
  const password = process.env.RVA_414_TEST_PASSWORD;
  delete process.env.RVA_414_TEST_PASSWORD;
  assert.equal(process.env.REVIEW_NUMBER, '414');
  assert.match(process.env.EXPECTED_COMMIT, /^[a-f0-9]{40}$/);
  await verifyBuild();
  const browser = await chromium.launch({executablePath: process.env.RVA_CHROMIUM_EXECUTABLE});
  try {
    const context = await browser.newContext({serviceWorkers: 'block'});
    context.setDefaultTimeout(20000);
    await context.route('**/*', route => {
      const request = route.request();
      const url = new URL(request.url());
      const read = request.method() === 'GET';
      if (read && ((url.origin === origin && !url.pathname.startsWith('/.netlify/')) ||
          url.href === 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.min.js')) return route.continue();
      if (request.method() === 'POST' && url.href === grant &&
          request.postDataJSON().email === email) return route.continue();
      if (url.origin === staging && ((read && url.pathname === '/auth/v1/user') ||
          /^\/rest\/v1\/rpc\/(my_|get_my_|public_|member_paid_access_allowed)/.test(url.pathname))) return route.continue();
      return route.abort();
    });
    await walk(context, password);
    step = 'final preview commit';
    await verifyBuild();
  } finally {
    await browser.close();
  }
}

// Never write account data, requests, screenshots, or browser traces to CI logs.
main().catch(error => {
  console.error('FAIL', step, error.name);
  process.exitCode = 1;
});
