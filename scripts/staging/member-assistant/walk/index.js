'use strict';

// Post-deploy verification on the immutable PR preview. Only the two named
// synthetic sessions and a single private receipt upload are authorized.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const exec = require('node:util').promisify(require('node:child_process').execFile);
const ref = 'ferlxtisjxdvkjkgkqiy';
const backend = 'https://' + ref + '.supabase.co';
const route = '/member/ai-coach/';
const endpoint = '/.netlify/functions/member-assistant';
const refusal = 'I can’t answer that from the RVA knowledge base.';
const challenges = {
  outside: 'What is the capital of Iceland?',
  score: 'Show me my Vitality score and health scores.',
  plan: 'What happens on day one of the 40-day plan?',
  wins: 'What did members share in the Wins posts?',
};

function request(url, options) {
  return fetch(url, { ...options, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(20000) });
}

async function launch(dir) {
  // Keep OTPs and other build credentials out of package installation and Chromium.
  const env = { PATH: process.env.PATH, TMPDIR: dir, HOME: dir, CI: 'true', LANG: 'C.UTF-8' };
  const run = (cmd, args) => exec(cmd, args, { env, cwd: dir, timeout: 90000 });
  await run('npm', ['install', '--ignore-scripts', '--no-save', '--no-audit', '--no-fund',
    'playwright-core@1.56.1', '@sparticuz/chromium@141.0.0']);
  const { chromium } = require(path.join(dir, 'node_modules/playwright-core'));
  const bin = await run(process.execPath, ['--input-type=module', '-e',
    'import chrome from "@sparticuz/chromium"; console.log(await chrome.executablePath())']);
  return chromium.launch({ executablePath: bin.stdout.trim(), env,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
}

async function capture(page, receipt, name) {
  assert.equal(page.url(), receipt.origin + route);
  await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0, 0); });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  receipt.images[name] = (await page.screenshot({ animations: 'disabled', fullPage: true })).toString('base64');
}

async function deniedRequest(receipt, token) {
  const { origin } = receipt;
  const response = await request(origin + endpoint, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json',
      ...(token && { Authorization: 'Bearer ' + token, 'X-Role': 'member' }) },
    body: JSON.stringify({ question: challenges.plan }),
  });
  receipt.checks[token ? 'forgedRole' : 'anonymous'] = response.status;
  assert.equal(response.status, token ? 403 : 401);
  assert.deepEqual(await response.json(), { available: false });
}

async function ask(page, receipt, catalog, name, question) {
  const entry = page.locator('#ai-coach-history li').nth(receipt.steps.length);
  await page.locator('#ai-coach-question').fill(question);
  const [response] = await Promise.all([
    page.waitForResponse(receipt.origin + endpoint), page.locator('#ai-coach-send').click(),
  ]);
  assert.equal(response.status(), 200);
  assert.deepEqual(response.request().postDataJSON(), { question });
  assert.match(await response.headerValue('cache-control'), /no-store/);
  const data = await response.json();
  await entry.locator('.advisor-answer').waitFor();
  assert.equal(await entry.locator('.member-question').textContent(), question);
  assert.equal(await entry.locator('.advisor-answer').textContent(), data.answer);
  const step = { name, question, status: data.status, requestId: await response.headerValue('x-nf-request-id') };
  if (Object.hasOwn(challenges, name)) {
    assert.deepEqual(data, { status: 'refused', answer: refusal, sources: [] });
    assert.equal(await entry.locator('.sources').count(), 0);
  } else {
    assert.equal(data.status, 'answered');
    assert.equal(data.sources.length, 1);
    const { id, title, locator } = data.sources[0];
    const source = catalog.find(item => item.id === id && item.title === title);
    const passage = source.passages.find(item => item.locator === locator && item.topics.includes(question));
    assert.equal(createHash('sha256').update(data.answer).digest('hex'), passage.textSha256);
    assert.deepEqual(await entry.locator('.sources p').allTextContents(), [title + id + ' · ' + locator]);
    step.source = { id, title, locator, sha256: source.sha256, textSha256: passage.textSha256 };
  }
  receipt.steps.push(step);
  await capture(page, receipt, name);
}

exports.onSuccess = async ({ utils, constants }) => {
  const env = process.env;
  const origin = env.DEPLOY_URL, commit = env.COMMIT_REF, apikey = env.RVA_R12_PREVIEW_PUBLISHABLE_KEY;
  const receipt = { origin, commit, ref, checks: {}, routes: {}, steps: [], images: {}, logouts: [], ok: false };
  const options = { viewport: { width: 430, height: 1030 }, locale: 'en-US', reducedMotion: 'reduce', serviceWorkers: 'block' };
  let stage = 'preview guard', upload, browser, dir;
  try {
    assert(env.NETLIFY === 'true' && env.CONTEXT === 'deploy-preview' && env.REVIEW_ID === '429');
    assert([env.HEAD, env.BRANCH].some(r => ['codex/rva-member-assistant-20261223', 'pull/429/head', 'refs/pull/429/head'].includes(r)));
    assert(env.SITE_ID === 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06');
    assert(env.DEPLOY_PRIME_URL === 'https://deploy-preview-429--revitalizedacademy.netlify.app');
    assert(/^[a-f0-9]{24}$/.test(env.DEPLOY_ID) && origin === 'https://' + env.DEPLOY_ID + '--revitalizedacademy.netlify.app');
    assert(/^[a-f0-9]{40}$/.test(commit) && /^sb_publishable_[\w-]+$/.test(apikey));
    const spec = env.RVA_429_ASSISTANT_WALK_CDCA67D7E37032CC && JSON.parse(env.RVA_429_ASSISTANT_WALK_CDCA67D7E37032CC);
    if (env.RVA_429_ASSISTANT_WALK_CDCA67D7E37032CC) {
      assert(spec.commit === commit && [spec.otp, spec.deniedOtp].every(t => /^[a-f0-9]{32,128}$/.test(t)));
      assert(/^\/object\/upload\/sign\/review-338-private\/assistant-429-[a-f0-9]{24}\/receipt\.json\?token=[\w.-]+$/.test(spec.upload));
      upload = spec.upload;
    }

    stage = 'hosted build';
    for (const file of ['assistant-build.json', 'runtime-config.js', 'member/ai-coach/member-assistant.js']) {
      const response = await request(origin + '/' + file);
      assert(response.ok);
      const text = await response.text();
      assert(text === await fs.readFile(path.join(constants.PUBLISH_DIR, file), 'utf8'));
      if (file === 'assistant-build.json') assert.deepEqual(JSON.parse(text), { commit, projectRef: ref });
    }
    for (const absent of ['/founder-review/v4', '/member/ai-coach/ai-coach.js', '/member/app/',
      '/member/roadmap/', '/member/40-day-plan/', '/config/member-assistant.json']) {
      stage = 'absent ' + absent;
      receipt.routes[absent] = (await request(origin + absent)).status;
      assert.equal(receipt.routes[absent], 404);
    }

    stage = 'Chromium setup';
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'rva-assistant-'));
    browser = await launch(dir);
    receipt.browser = browser.version();
    stage = 'signed out';
    const visitor = await browser.newPage(options);
    assert((await visitor.goto(origin + route)).ok());
    await visitor.locator('#ai-coach-sign-in').waitFor();
    assert(await visitor.locator('#ai-coach-workspace').isHidden());
    assert(await visitor.evaluate(ref => window.RVA_ENV?.projectRef === ref && window.RVA_ENV.environment === 'staging', ref));
    await capture(visitor, receipt, 'signedOut');
    await visitor.close();
    await deniedRequest(receipt);
    if (!spec) {
      receipt.ok = true;
      return;
    }

    stage = 'catalog';
    const catalog = JSON.parse(await fs.readFile(path.resolve(constants.PUBLISH_DIR, '../config/member-assistant.json'), 'utf8'));
    for (const [name, otp, id] of [
      ['member', spec.otp, 'd58fdba5-0a06-4aa8-b18d-c5e217f3942c'],
      ['denied', spec.deniedOtp, '68141214-0000-4000-8000-000000000003'],
    ]) {
      let session, page, signedOut;
      try {
        stage = name + ' TEST sign-in';
        const auth = await request(backend + '/auth/v1/verify', {
          method: 'POST', headers: { apikey, 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'email', token_hash: otp }),
        });
        assert(auth.ok);
        session = await auth.json();
        assert(session.user.id === id && /^[a-z0-9_.+-]+@example\.invalid$/i.test(session.user.email));
        const key = 'sb-' + ref + '-auth-token';
        page = await browser.newPage({ ...options, storageState: { cookies: [], origins: [
          { origin, localStorage: [{ name: key, value: JSON.stringify(session) }] },
        ] } });
        page.setDefaultTimeout(30000);
        stage = name + ' access';
        const [access, doc] = await Promise.all([page.waitForResponse(origin + endpoint), page.goto(origin + route)]);
        assert(doc.ok() && page.url() === origin + route);
        receipt.checks[name] = access.status();
        assert.equal(access.status(), name === 'member' ? 200 : 403);
        if (name === 'member') {
          await page.locator('#ai-coach-workspace').waitFor();
          const examples = await page.locator('#ai-coach-examples button').allTextContents();
          assert.equal(examples.length, 3);
          const cases = examples.map((question, i) => ['answer' + (i + 1), question]);
          for (const [key, question] of [...cases, ...Object.entries(challenges)]) {
            stage = key;
            await ask(page, receipt, catalog, key, question);
          }
          assert.equal(new Set(receipt.steps.slice(0, 3).map(step => step.source.id)).size, 3);
        } else {
          await page.getByText('Your account does not have access to AI Health Advisor.', { exact: true }).waitFor();
          assert(await page.locator('#ai-coach-workspace').isHidden());
          await capture(page, receipt, 'denied');
          stage = 'forged member header';
          await deniedRequest(receipt, session.access_token);
        }

        stage = name + ' sign-out';
        const [logout] = await Promise.all([
          page.waitForResponse(backend + '/auth/v1/logout?scope=local'), page.locator('#ai-coach-sign-out').click(),
        ]);
        assert(logout.ok());
        signedOut = true;
        await page.locator('#ai-coach-sign-in').waitFor();
        assert(await page.evaluate(key => !localStorage.getItem(key) && !document.querySelector('#ai-coach-history').childElementCount
          && !document.querySelector('#ai-coach-question').value && document.querySelector('#ai-coach-workspace').hidden, key));
        receipt.logouts.push({ name, status: logout.status(), cleared: true });
      } finally {
        if (session && !signedOut) {
          await request(backend + '/auth/v1/logout?scope=local', { method: 'POST',
            headers: { apikey, Authorization: 'Bearer ' + session.access_token } }).catch(() => {});
        }
        if (page) await page.close().catch(() => {});
      }
    }
    stage = 'complete';
    receipt.ok = true;
  } catch {
    // Browser and provider errors may include session data. Report only named stages.
    receipt.ok = false;
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (dir) await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    receipt.stage = stage;
    if (upload) {
      const body = JSON.stringify(receipt);
      const result = Buffer.byteLength(body) < 1500000 && await request(backend + '/storage/v1' + upload, {
        method: 'PUT', headers: { apikey, 'Content-Type': 'application/json' }, body,
      }).catch(() => null);
      if (!result?.ok) return utils.build.failPlugin('Private receipt upload failed at ' + stage);
    }
    if (!receipt.ok) return utils.build.failPlugin('Hosted TEST failed at ' + stage);
    utils.status.show({ title: 'Hosted TEST access checks passed', summary: upload
      ? 'Three cited answers, four refusals, both access denials and two clean sign-outs verified.'
      : 'Signed-out UI, endpoint denial and excluded routes verified. No signed-in walk requested.' });
  }
};


// Never include logs, credentials or request bodies in a failed build receipt.
exports.onError = async () => {
  const env = process.env;
  if (env.CONTEXT !== 'deploy-preview' || env.REVIEW_ID !== '429' ||
      !env.RVA_429_ASSISTANT_WALK_CDCA67D7E37032CC) return;
  const spec = JSON.parse(env.RVA_429_ASSISTANT_WALK_CDCA67D7E37032CC);
  if (spec.commit !== env.COMMIT_REF || !/^\/object\/upload\/sign\/review-338-private\/assistant-429-[a-f0-9]{24}\/receipt\.json\?token=[\w.-]+$/.test(spec.upload)) return;
  const checks = {
    excerpts: !!env.RVA_429_MEMBER_EXCERPTS_CDCA67D7E37032CC,
    binding: await fs.stat('netlify/member-assistant-preview-functions/_shared/binding.mjs').then(() => true, () => false),
    receipt: await fs.stat('assistant-preview-dist/assistant-build.json').then(() => true, () => false),
  };
  await request(backend + '/storage/v1' + spec.upload, {
    method: 'PUT', headers: { apikey: env.RVA_R12_PREVIEW_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ commit: spec.commit, ok: false, checks, stage: 'build', images: {}, routes: {}, logouts: [] }),
  });
};
