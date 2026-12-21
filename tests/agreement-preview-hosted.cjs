'use strict';
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { chromium } = require('playwright-core');

const origin = 'https://deploy-preview-414--revitalizedacademy.netlify.app';
const project = 'bvooallokgfktssadsrv';
const staging = 'https://' + project + '.supabase.co';
const script = '/member/onboarding/onboarding.js';
const expectedScript = 'c1342ce93c7b374955dbdc79e1b7708d4c1b09f2eccbb5c1bd4a120b681cfe72';
// Binds the one TEST user, activation, agreement and nonbinding text without publishing their IDs.
const fixture = 'b3d90a85d60133f0ad194e9112207fbd983ec4eab990e7dbe7d6ad381c752c0e';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const rpc = name => staging + '/rest/v1/rpc/' + name;
const nameField = '#agreements form input:not([type=checkbox]):not([type=hidden])';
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
  const location = new URL(page.url());
  const digest = sha(await asset.body());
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
  assert.ok(await page.evaluate(url => window.RVA_ENV.supabaseUrl === url, staging));
  console.log('PASS', step, 'with verified onboarding script and TEST runtime');
  return page;
}

async function pending(page, data, user) {
  assert.equal(data.access_state, 'onboarding');
  assert.equal(data.full_access, false);
  assert.equal(data.enrollments.length, 1);
  assert.equal(data.agreements.length, 1);
  const [enrollment] = data.enrollments;
  const [agreement] = data.agreements;
  assert.ok(enrollment.amount_cents === 0 && enrollment.payment_satisfied && !enrollment.requirements_complete);
  assert.ok(['sent', 'viewed'].includes(agreement.status) && !agreement.already_signed);
  assert.equal(agreement.signer_role, 'primary_client');
  assert.equal(sha([user.id, enrollment.activation_id, agreement.client_agreement_id,
    agreement.content_text].join('\n')), fixture);
  assert.equal(sha(agreement.content_text), agreement.content_hash);
  await page.locator(nameField).waitFor();
  assert.equal(await page.locator('#agreements form').count(), 1);
  assert.ok((await page.locator('#agreements').textContent()).includes(agreement.content_text));
  return agreement;
}

async function walk(context, password) {
  const first = await openSignedOut(context, '/member/onboarding/');
  const second = await openSignedOut(context, '/member/');
  if (!password) {
    console.log('::warning::BLOCKED signed-in steps. The dedicated TEST password was unavailable. No sign-in or signing attempted.');
    return;
  }
  step = 'TEST sign-in';
  let navigations = 0;
  first.on('framenavigated', frame => { if (frame === first.mainFrame()) navigations++; });
  const email = 'rva' + process.env.REVIEW_NUMBER + 'walk@example.com';
  await second.fill('#email', email);
  await second.fill('#password', password);
  // Watch the existing tab before sign-in so a fast SIGNED_IN event cannot be missed.
  const retry = first.waitForResponse(rpc('my_onboarding_context')).catch(() => null);
  const [auth] = await Promise.all([
    second.waitForResponse(staging + '/auth/v1/token?grant_type=password'),
    second.click('#sign-in')
  ]);
  assert.equal(auth.status(), 200);
  const { user } = await auth.json();
  assert.equal(user.email, email);
  await second.locator('#account-email').waitFor();
  assert.equal((await second.textContent('#account-email')).trim(), email);
  console.log('PASS', step);
  step = 'onboarding and cross-tab sign-in retry';
  await first.bringToFront();
  const retried = await retry;
  assert.ok(retried?.ok());
  await pending(first, await retried.json(), user);
  assert.equal(navigations, 0);
  console.log('PASS', step, 'without navigation');

  step = 'unfinished agreement in the second tab';
  await first.fill(nameField, 'TEST draft');
  await second.bringToFront();
  const [resumed] = await Promise.all([
    second.waitForResponse(rpc('my_onboarding_context')),
    second.goto(origin + '/member/onboarding/')
  ]);
  const agreement = await pending(second, await resumed.json(), user);
  await first.bringToFront();
  assert.equal(await first.inputValue(nameField), 'TEST draft');
  console.log('PASS', step, 'with original draft retained in first tab');

  step = 'complete TEST agreement';
  await second.bringToFront();
  await verifyBuild();
  await second.fill(nameField, 'Synthetic TEST Member');
  await second.check('#agreements form input[type=checkbox]');
  const sign = rpc('sign_client_agreement_atomic');
  let sent = false;
  await second.route(sign, route => {
    const payload = route.request().postDataJSON();
    if (sent || payload.p_client_agreement_id !== agreement.client_agreement_id ||
        payload.p_expected_content_hash !== agreement.content_hash) return route.abort();
    sent = true;
    return route.continue();
  });
  const paid = second.waitForResponse(rpc('member_paid_access_allowed')).catch(() => null);
  const [signed] = await Promise.all([
    second.waitForResponse(sign),
    second.locator('#agreements form button[type=submit]').click()
  ]);
  assert.ok(signed.ok());
  console.log('PASS', step, 'HTTP', signed.status());
  step = 'automatic dashboard return';
  await second.waitForURL(origin + '/member/app/');
  const access = await paid;
  assert.ok(access?.ok());
  assert.equal(await access.json(), true);
  await second.locator('#client-workspace #dashboard-greeting').waitFor();
  console.log('PASS', step, 'at /member/app/ with member access and visible greeting');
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
      // The second tab permits just one matching signature in its page route.
      if (url.origin === staging && (url.pathname === '/auth/v1/user' ||
          url.pathname === '/auth/v1/token' || /^\/rest\/v1\/rpc\/(my_|get_my_|public_|member_paid_access_allowed)/.test(url.pathname))) return route.continue();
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
