'use strict';

// Optional post-deploy check. Only the synthetic member's single-use sign-in
// and a private upload grant for one receipt enter this preview build.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const exec = require('node:util').promisify(require('node:child_process').execFile);
const ref = 'ferlxtisjxdvkjkgkqiy';
const backend = 'https://' + ref + '.supabase.co';

exports.onSuccess = async ({ utils, constants }) => {
  const env = process.env;
  const signedIn = !!env.RVA_420_WALK_6FCD12;
  let stage = 'preview guard', dir, browser, session;
  const origin = env.DEPLOY_URL, commit = env.COMMIT_REF;
  const receipt = { origin, commit, ref, steps: [], requests: [], images: {}, ok: false };
  let upload;
  try {
    assert(env.NETLIFY === 'true' && env.CONTEXT === 'deploy-preview' && env.REVIEW_ID === '420');
    assert([env.HEAD, env.BRANCH].some(r => ['codex/rva-bowel-history-20261221','pull/420/head','refs/pull/420/head'].includes(r)));
    assert(env.SITE_ID === 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06');
    assert(env.DEPLOY_PRIME_URL === 'https://deploy-preview-420--revitalizedacademy.netlify.app');
    assert(/^[0-9a-f]{24}$/.test(env.DEPLOY_ID) && origin === 'https://' + env.DEPLOY_ID + '--revitalizedacademy.netlify.app');
    assert(/^[a-f0-9]{40}$/.test(commit));
    assert(/^sb_publishable_[\w-]+$/.test(env.RVA_R12_PREVIEW_PUBLISHABLE_KEY));
    const spec = signedIn && JSON.parse(env.RVA_420_WALK_6FCD12);
    if (signedIn) {
      assert(spec.commit === commit && /^[a-f0-9]{32,128}$/.test(spec.otp));
      assert(/^\/object\/upload\/sign\/review-338-private\/bowel-420-[a-f0-9]{24}\/receipt\.json\?token=[\w.-]+$/.test(spec.upload));
      upload = spec.upload;
    }
    stage = 'hosted files';
    for (const file of ['weekly-build.json', 'runtime-config.js', 'member/progress/progress.js', 'member/nutrition/bowel-logging.js']) {
      const response = await fetch(origin + '/' + file, { redirect: 'error', signal: AbortSignal.timeout(15000) });
      assert(response.ok);
      const contents = await response.text();
      assert(contents === await fs.readFile(path.join(constants.PUBLISH_DIR, file), 'utf8'));
      if (file === 'weekly-build.json') assert.deepEqual(JSON.parse(contents), { commit, projectRef: ref });
    }
    stage = 'Chromium setup';
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'rva-bowel-'));
    const clean = { PATH: env.PATH, TMPDIR: dir, HOME: dir, CI: 'true', LANG: 'C.UTF-8' };
    const command = (file, args) => exec(file, args, { env: clean, cwd: dir, timeout: 90000 });
    await command('npm', ['install', '--ignore-scripts', '--no-save', '--no-audit', '--no-fund',
      'playwright-core@1.56.1', '@sparticuz/chromium@141.0.0']);
    const { chromium } = require(path.join(dir, 'node_modules/playwright-core'));
    const bin = await command(process.execPath, ['--input-type=module', '-e',
      'import chrome from "@sparticuz/chromium"; console.log(await chrome.executablePath())']);
    browser = await chromium.launch({ executablePath: bin.stdout.trim(), env: clean,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
    receipt.browser = browser.version();
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, timezoneId: 'America/Chicago',
      locale: 'en-US', reducedMotion: 'reduce', serviceWorkers: 'block' });
    page.setDefaultTimeout(18000);
    stage = 'signed-out access gate';
    const gate = await page.goto(origin + '/member/progress/?section=program');
    assert(gate.ok() && new URL(page.url()).origin === origin);
    await page.getByText('Sign in through your account to view your progress.', { exact: true }).waitFor();
    assert(await page.evaluate(ref => window.RVA_ENV?.projectRef === ref && window.RVA_ENV.environment === 'staging', ref));
    if (!signedIn) {
      receipt.ok = true;
      return;
    }
    stage = 'synthetic TEST sign-in';
    const response = await fetch(backend + '/auth/v1/verify', { method: 'POST', redirect: 'error',
      headers: { apikey: env.RVA_R12_PREVIEW_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'email', token_hash: spec.otp }) });
    assert(response.ok);
    session = await response.json();
    assert(session.user.id === 'd58fdba5-0a06-4aa8-b18d-c5e217f3942c' && /^rva-.*@example\.invalid$/i.test(session.user.email));
    receipt.synthetic = true;
    await page.addInitScript(({ origin, ref, session }) => {
      const key = 'sb-' + ref + '-auth-token';
      if (location.origin === origin && !localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(session));
    }, { origin, ref, session });
    await require('./walk.cjs')(page, receipt, next => { stage = next; });
    receipt.ok = true;
    stage = 'complete';
  } catch {
    // Browser exceptions can contain session data. Only export named stages.
    receipt.ok = false;
  } finally {
    if (browser) await browser.close();
    if (dir) await fs.rm(dir, { recursive: true, force: true });
    if (session) {
      const result = await fetch(backend + '/auth/v1/logout?scope=local', { method: 'POST', redirect: 'error',
        headers: { apikey: env.RVA_R12_PREVIEW_PUBLISHABLE_KEY, Authorization: 'Bearer ' + session.access_token }
      }).catch(() => null);
      receipt.signedOut = !!result?.ok;
    }
    receipt.stage = stage;
    if (upload) {
      const body = JSON.stringify(receipt);
      const result = body.length < 1500000 && await fetch(backend + '/storage/v1' + upload, {
        method: 'PUT', redirect: 'error', headers: { apikey: env.RVA_R12_PREVIEW_PUBLISHABLE_KEY,
          'Content-Type': 'application/json' }, body,
      }).catch(() => null);
      if (!result?.ok) return utils.build.failPlugin('Private receipt upload failed at ' + stage);
    }
    if (!receipt.ok || (signedIn && !receipt.signedOut)) {
      utils.status.show({ title: 'TEST preview check failed', summary: stage });
      return utils.build.failPlugin('Hosted TEST failed at ' + stage);
    }
    if (!signedIn) return utils.status.show({ title: 'Hosted TEST access gate passed',
      summary: 'Chromium verified the signed-out Progress gate on TEST and matched the deployed diary files to ' + commit });
    utils.status.show({ title: 'Hosted TEST diary passed', summary: 'Saved, reloaded, deleted and reloaded. Totals returned to zero.' });
  }
};
