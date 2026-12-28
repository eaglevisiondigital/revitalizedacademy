'use strict';

// Optional, commit-bound check of the immutable #432 preview. The sign-in and
// upload grant exist only in the build process and never enter the website.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const exec = require('node:util').promisify(require('node:child_process').execFile);


async function launch(dir) {
  const clean = { PATH: process.env.PATH, TMPDIR: dir, HOME: dir, CI: 'true', LANG: 'C.UTF-8' };
  const command = (file, args) => exec(file, args, { env: clean, cwd: dir, timeout: 90000 });
  await command('npm', ['install', '--ignore-scripts', '--no-save', '--no-audit', '--no-fund',
    'playwright-core@1.56.1', '@sparticuz/chromium@141.0.0']);
  const { chromium } = require(path.join(dir, 'node_modules/playwright-core'));
  const bin = await command(process.execPath, ['--input-type=module', '-e',
    'import chrome from "@sparticuz/chromium"; console.log(await chrome.executablePath())']);
  return chromium.launch({ executablePath: bin.stdout.trim(), env: clean,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
}

exports.onSuccess = async ({ utils, constants }) => {
  const env = process.env;
  if (env.REVIEW_ID === '461') {
    if (env.RVA_MATRIX_461_WALK_B83D734C) await require('./matrix.cjs')({env, utils, constants, launch});
    return;
  }
  if (!env.RVA_432_QUEUE_RUN) return;
  const origin = env.DEPLOY_URL, commit = env.COMMIT_REF;
  let config, spec;
  try {
    assert.equal(env.REVIEW_ID, '432');
    config = require('./build.cjs').previewConfig(env);
    spec = JSON.parse(env.RVA_432_QUEUE_RUN);
    assert(spec.commit === commit && /^rva-queue-[a-f0-9]+@example\.com$/.test(spec.email));
    assert(typeof spec.password === 'string' && spec.password.length > 0);
    assert(/^\/object\/upload\/sign\/review-338-private\/queue-432-[a-f0-9]{24}\/receipt\.json\?token=[\w.-]+$/.test(spec.upload));
  } catch {
    return utils.build.failPlugin('The TEST check does not match this preview.');
  }
  const receipt = { commit, origin, steps: [], ok: false, images: {}, signedOut: false, stage: 'hosted files', errors: [] };
  let dir, browser, page, signedIn = false, passed = false;
  const backend = config.supabaseUrl;
  try {
    for (const file of ['founder-queue-build.json', 'runtime-config.js', 'portal/portal.js', 'portal/v3-founder-review/founder.js']) {
      const response = await fetch(origin + '/' + file, { redirect: 'error', signal: AbortSignal.timeout(15000) });
      assert(response.ok);
      const contents = await response.text();
      assert(contents === await fs.readFile(path.join(constants.PUBLISH_DIR, file), 'utf8'));
      if (file === 'founder-queue-build.json') assert.deepEqual(JSON.parse(contents), { commit, projectRef: config.projectRef });
    }
    receipt.stage = 'Chromium setup';
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'rva-queue-'));
    browser = await launch(dir);
    page = await browser.newPage({ viewport: { width: 1440, height: 960 }, timezoneId: 'America/Chicago',
      locale: 'en-US', reducedMotion: 'reduce', serviceWorkers: 'block' });
    page.setDefaultTimeout(20000);
    // Record status codes only. URLs, response bodies and exceptions can contain private data.
    function observe(url, status) {
      const target = new URL(url);
      const known = ['/auth/v1/token', '/auth/v1/logout', '/rest/v1/rpc/get_my_staff_access',
        '/rest/v1/my_staff_permissions_view', '/rest/v1/rpc/roadmap_saved_case'];
      const resource = target.origin === origin ? 'portal'
        : target.origin !== backend ? 'other' : known.includes(target.pathname) ? target.pathname : 'TEST';
      if (resource === '/auth/v1/token' && status === 200) signedIn = true;
      if (!status || status >= 400) {
        if (receipt.errors.length < 30) receipt.errors.push({ resource, status });
      }
    }
    // Signing out can navigate immediately after a successful 204 response.
    // Do not overwrite an observed status with a later navigation cancellation.
    const responded = new WeakSet();
    page.on('response', res => {
      responded.add(res.request());
      observe(res.url(), res.status());
    });
    page.on('requestfailed', req => {
      if (!responded.has(req)) observe(req.url(), 0);
    });
    const proof = async (name, current, locator) => {
      assert(current === page && new URL(page.url()).origin === origin);
      assert(/^0[1-6]-[a-z]+$/.test(name) && !Object.hasOwn(receipt.images, name));
      // Keep long score forms within the scrolling dialog's viewport.
      const size = page.viewportSize();
      const box = await locator.boundingBox();
      if (box && box.height > size.height - 100) {
        await page.setViewportSize({ width: size.width, height: Math.ceil(box.height) + 160 });
      }
      const bytes = await locator.screenshot({ animations: 'disabled', type: 'png' });
      receipt.images[name] = bytes.toString('base64');
      await page.setViewportSize(size);
    };
    receipt.stage = 'staff portal';
    const result = await require('../../../tests/founder-queue-walk.cjs')({ page, origin, email: spec.email, password: spec.password, proof });
    Object.assign(receipt, result);
    assert(signedIn && Object.keys(receipt.images).length === 6);
    passed = true;
  } catch (error) {
    if (Array.isArray(error.steps)) {
      receipt.steps = error.steps.map(({ name, status }) => ({ name, status }));
      receipt.stage = receipt.steps.find(step => step.status === 'FAIL')?.name || receipt.stage;
    }
  } finally {
    if (signedIn) {
      if (passed) receipt.stage = 'sign out';
      try {
        await page.goto(origin + '/portal/', { waitUntil: 'domcontentloaded' });
        const [logout] = await Promise.all([
          page.waitForResponse(res => res.url().split('?')[0] === backend + '/auth/v1/logout'),
          page.locator('#logout-button, #pending-logout').filter({ visible: true }).click(),
        ]);
        await page.locator('#login-form').waitFor();
        receipt.signedOut = logout.ok();
      } catch {
        receipt.errors.push({ resource: 'sign out', status: 0 });
      }
    }
    if (browser) await browser.close().catch(() => {});
    if (dir) await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
  receipt.ok = passed && receipt.signedOut;
  if (receipt.ok) receipt.stage = 'complete';
  const result = await fetch(backend + '/storage/v1' + spec.upload, {
    method: 'PUT', redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: { apikey: config.supabaseKey, 'Content-Type': 'application/json' },
    body: JSON.stringify(receipt),
  }).catch(() => null);
  if (!result?.ok) return utils.build.failPlugin('The private TEST receipt could not be saved.');
  if (!receipt.ok) return utils.build.failPlugin('The hosted TEST check failed. See the private receipt.');
  utils.status.show({ title: 'Staff portal TEST check passed', summary: 'The private receipt was saved.' });
};
