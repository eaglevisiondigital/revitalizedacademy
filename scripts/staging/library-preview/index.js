'use strict';

// Optional, one-use hosted walkthrough. No admin credentials in the build.
// Only the synthetic member's OTP and private, path-scoped upload grants are supplied.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { promisify } = require('node:util');
const exec = promisify(require('node:child_process').execFile);
const { context, backend, project } = require('./build.cjs');

exports.onSuccess = async ({ utils }) => {
  if (!process.env.RVA_LIBRARY_PROOF) return;
  let stage = 'context', dir, browser;
  try {
    const config = context(process.env);
    const { otp, uploads } = JSON.parse(process.env.RVA_LIBRARY_PROOF);
    const origin = process.env.DEPLOY_URL;
    const commit = process.env.COMMIT_REF;
    async function request(url, options = {}) {
      const r = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw Error('Request failed');
      return r;
    }
    async function upload(name, bytes) {
      const route = uploads[name];
      assert(/^\/object\/upload\/sign\/review-338-private\/library-[a-f0-9]+\/(desktop\.png|mobile\.png|receipt\.json)\?token=[\w.-]+$/.test(route));
      assert(bytes.length > 0 && bytes.length < 1500000);
      await request(backend + '/storage/v1' + route, {
        method: 'PUT', headers: { apikey: config.supabaseKey,
          'Content-Type': name.endsWith('.png') ? 'image/png' : 'application/json' }, body: bytes,
      });
    }
    stage = 'hosted receipt';
    const marker = await (await request(origin + '/library-build.json')).json();
    assert(marker.commit === commit && marker.project === project);
    const runtime = await (await request(origin + '/runtime-config.js')).text();
    assert(runtime === 'window.RVA_PUBLIC_CONFIG=' + JSON.stringify(config) + ';\n');

    stage = 'browser installation';
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'rva-library-'));
    const env = { PATH: process.env.PATH, TMPDIR: dir, HOME: dir, CI: 'true' };
    await exec('npm', ['install', '--no-save', '--no-audit', '--no-fund', '--ignore-scripts',
      'playwright-core@1.56.1', '@sparticuz/chromium@141.0.0'], { env, cwd: dir, timeout: 90000 });
    const { chromium } = require(path.join(dir, 'node_modules/playwright-core'));
    const unpack = await exec(process.execPath, ['--input-type=module', '-e',
      'import chrome from "@sparticuz/chromium"; console.log(await chrome.executablePath())'],
    { env, cwd: dir, timeout: 30000 });
    stage = 'browser startup';
    browser = await chromium.launch({ executablePath: unpack.stdout.trim(), env,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
    stage = 'TEST member sign-in';
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const url = origin + '/member/program-library/';
    const session = await (await request(backend + '/auth/v1/verify', {
      method: 'POST', headers: { apikey: config.supabaseKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'email', token_hash: otp }),
    })).json();
    assert(session.user.id === '68141214-0000-4000-8000-000000000003');
    const calls = new Set();
    page.on('response', response => {
      const prefix = backend + '/rest/v1/rpc/';
      if (response.ok() && response.url().startsWith(prefix)) calls.add(response.url().slice(prefix.length).split('?')[0]);
    });
    stage = 'signed-in library';
    const fragment = new URLSearchParams({ access_token: session.access_token, refresh_token: session.refresh_token,
      expires_in: String(session.expires_in), token_type: 'bearer', type: 'magiclink' });
    await page.goto(url + '#' + fragment, { waitUntil: 'domcontentloaded' });
    const action = page.locator('.resume-action');
    await action.waitFor();
    assert(page.url().replace(/#$/, '') === url);
    const receipt = { origin, commit, project, url, at: new Date().toISOString(), screenshots: [] };
    for (const [name, width, height] of [['desktop.png', 1280, 900], ['mobile.png', 390, 844]]) {
      stage = 'check ' + name;
      await page.setViewportSize({ width, height });
      const metrics = await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(Array.from(document.images, image => image.decode()));
        const find = selector => document.querySelector(selector);
        return {
          course: find('#library-resume h3').textContent,
          next: find('.resume-next').textContent, percent: find('progress').value,
          resumeBottom: find('#library-resume').getBoundingClientRect().bottom,
          browseTop: find('#library-browse').getBoundingClientRect().top,
          heading: find('#browse-heading').textContent,
          types: Array.from(document.querySelectorAll('.library-tools button'), el => el.textContent),
          overflow: document.documentElement.scrollWidth > innerWidth,
        };
      });
      assert(metrics.course === 'Longevity Matrix · TEST' && metrics.next === 'Weekly check-in' && metrics.percent === 50);
      assert(metrics.browseTop >= metrics.resumeBottom && !metrics.overflow && metrics.heading === 'Browse by type');
      assert.deepEqual(metrics.types, ['All programs', 'Courses', 'Workouts']);
      const bytes = await page.screenshot({ fullPage: true });
      receipt.screenshots.push({ name, width, height, ...metrics, sha256: createHash('sha256').update(bytes).digest('hex') });
      stage = 'store ' + name;
      await upload(name, bytes);
    }
    stage = 'browse and resume';
    await page.locator('button[value="workout"]').click();
    assert(await page.locator('.library-list details:visible').count() === 0 && await action.isVisible());
    await page.locator('button[value="course"]').click();
    assert(await page.locator('.library-list details:visible').count() > 0);
    await action.click();
    await page.getByRole('heading', { name: 'Weekly check-in' }).waitFor();
    assert(new URL(page.url()).pathname === '/member/courses/lesson/');
    for (const rpc of ['justyn_test_member_access', 'get_my_migration_courses', 'get_my_migration_course']) assert(calls.has(rpc));
    receipt.calls = [...calls];
    receipt.filterCheck = 'Workouts hides the course and keeps resume visible. Courses restores the course.';
    receipt.destination = '/member/courses/lesson/ · Weekly check-in';
    stage = 'store receipt';
    await upload('receipt.json', Buffer.from(JSON.stringify(receipt, null, 2) + '\n'));
    utils.status.show({ title: 'Program Library hosted TEST passed', summary: 'Desktop and mobile captured. Resume opened Weekly check-in.' });
  } catch {
    // Exceptions from the browser or transport may contain short-lived credentials.
    utils.build.failPlugin('Program Library walkthrough failed at ' + stage);
  } finally {
    if (browser) await browser.close();
    if (dir) await fs.rm(dir, { recursive: true, force: true });
  }
};
