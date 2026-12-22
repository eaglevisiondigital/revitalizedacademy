'use strict';

// Public checks only. The authenticated walk runs separately.
const { chromium } = require('playwright-core');
const { setTimeout: delay } = require('node:timers/promises');
const assert = require('node:assert/strict');
const origin = 'https://deploy-preview-420--revitalizedacademy.netlify.app';
const previous = 'https://6b29f09392fdd9886a796d30--revitalizedacademy.netlify.app';
const ref = 'ferlxtisjxdvkjkgkqiy';
const commit = process.env.EXPECTED_COMMIT;

async function check() {
  assert(/^[a-f0-9]{40}$/.test(commit));
  const baseline = await fetch(previous + '/member/intake/', { redirect: 'manual' });
  console.log('Previous intake', baseline.status, baseline.url, baseline.headers.get('x-nf-request-id'));
  for (let i = 0; i < 48; i++) {
    const response = await fetch(origin + '/weekly-build.json', { redirect: 'error', cache: 'no-store' });
    const build = response.ok && await response.json();
    if (build.commit === commit && build.projectRef === ref) break;
    assert(i < 47, 'Preview did not serve the expected TEST build');
    await delay(5000);
  }
  console.log('Verified TEST build', commit, ref);
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const failures = [];
    for (const [path, gate] of [
      ['/member/progress/?section=program', 'Sign in through your account to view your progress.'],
      ['/member/intake/', 'Return to your account to sign in again.'],
    ]) {
      // Keep each tab alive so its icon request can finish during the next navigation.
      const page = await browser.newPage({ timezoneId: 'America/Chicago', serviceWorkers: 'block' });
      page.on('response', r => { if (r.status() >= 400) failures.push([new URL(r.url()).pathname, r.status()]); });
      page.on('pageerror', e => failures.push(e.name));
      page.on('requestfailed', r => failures.push([new URL(r.url()).pathname, r.failure()?.errorText]));
      const r = await page.goto(origin + path);
      await page.waitForLoadState('networkidle');
      console.log('Hosted document', r.status(), page.url(), await r.headerValue('x-nf-request-id'));
      assert.equal(r.status(), 200);
      assert.equal(page.url(), origin + path);
      await page.getByText(gate, { exact: true }).waitFor();
      assert(await page.evaluate(ref => window.RVA_ENV?.projectRef === ref && window.RVA_ENV.environment === 'staging', ref));
      console.log('Signed out', await page.title(), gate);
      assert.deepEqual(failures, []);
    }
    const icon = await fetch(origin + '/assets/images/revitalized-icon-approved.png');
    assert.equal(icon.status, 200);
    console.log('Icon', icon.status, icon.headers.get('x-nf-request-id'));
    assert.deepEqual(failures, []);
    console.log('No failed requests, 404s or page errors on the two public routes.');
  } finally {
    await browser.close();
  }
}
check();
