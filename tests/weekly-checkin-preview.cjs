'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { build } = require('../scripts/staging/weekly-checkin/build.cjs');

const projectRef = 'ferlxtisjxdvkjkgkqiy';
const local = 'http://127.0.0.1:4197';
const draft = 'https://' + 'a'.repeat(24) + '--revitalizedacademy.netlify.app';
const config = { commit: 'c'.repeat(40), origin: local, publishableKey: 'sb_publishable_fixture' };
const invalidHosts = [
  'https://revitalizedacademy.com', 'https://revitalizedacademy.netlify.app',
  'https://deploy-preview-343--revitalizedacademy.netlify.app',
  draft + '.invalid', draft.replace('https:', 'http:'), draft.replace('aa', 'za'),
  draft.replace('aa', 'a'), draft.replace('.netlify', '-netlify'),
  'http://127.0.0.1.invalid:4197', 'http://0.0.0.0:4197'
];

function output(t) {
  const dir = fs.mkdtempSync(path.join(__dirname, '../.staging-private-338-weekly-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'dist');
}

function read(out, file) {
  return fs.readFileSync(path.join(out, file), 'utf8');
}

function runtime(out, origin) {
  const { window } = new JSDOM(read(out, 'index.html'), { url: origin, runScripts: 'outside-only' });
  try {
    window.eval(read(out, 'runtime-config.js'));
    window.eval(read(out, 'js/environment.js'));
    return window.RVA_ENV;
  } finally {
    window.close();
  }
}

test('weekly preview includes the real member and coach application code with an isolated SDK', t => {
  const out = output(t);
  const expected = { commit: config.commit, projectRef };
  assert.deepEqual(build(config, out), expected);
  assert.deepEqual(JSON.parse(read(out, 'weekly-build.json')), expected);
  assert.equal(runtime(out, local).environment, 'local');
  assert.throws(() => runtime(out, draft), /preview origin/);
  assert.throws(() => build(config, out), /fresh output directory/);
  for (const file of ['member/app/client-shell.js', 'member/progress/page.js', 'member/progress/progress.js',
    'member/progress/biometrics.css', 'member/navigation/member-dock.js',
    'member/progress/weekly-checkin.css', 'portal/portal-coaching.js', 'portal/portal.js']) {
    assert.equal(read(out, file), read(path.resolve(__dirname, '..'), file));
  }
  assert.equal(read(out, 'js/supabase.min.js'), read(path.resolve(__dirname, '..'), 'node_modules/@supabase/supabase-js/dist/umd/supabase.js'));
  for (const file of ['index.html', 'member/index.html', 'member/app/index.html', 'member/progress/index.html', 'portal/index.html']) {
    const { window } = new JSDOM(read(out, file), { url: local + '/' + file });
    const { document } = window;
    const csp = document.querySelector('meta[http-equiv="Content-Security-Policy"]').content;
    assert.ok(csp.includes(`connect-src 'self' https://${projectRef}.supabase.co;`));
    assert.ok(document.querySelector('script[src="/js/supabase.min.js"]'));
    for (const asset of document.querySelectorAll('script[src],link[href]')) {
      const url = new URL(asset.src || asset.href);
      assert.equal(url.origin, local);
      assert.ok(fs.existsSync(path.join(out, url.pathname)), url.pathname);
    }
    window.close();
  }
  assert.match(read(out, 'portal/index.html'), /portal-coaching\.js/);
  assert.match(read(out, 'member/app/index.html'), /href="\/member\/progress\/">Biometrics<\/a>/);
  assert.match(read(out, 'member/progress/index.html'), /biometrics\.css\?v=biometrics-20270101/);
  assert.match(read(out, 'member/progress/index.html'), /weekly-checkin\.css/);
  assert.match(read(out, '_headers'), /X-Robots-Tag: noindex/);
  for (const name of ['member/member110.js', 'netlify', '.netlify', 'supabase', 'scripts', 'tests', 'config', 'production-dist']) {
    assert.equal(fs.existsSync(path.join(out, name)), false, name);
  }
});

test('the Biometrics draft refuses to fall back to generic staging without the TEST key', async t => {
  const { build: site } = require('../scripts/build-site.cjs');
  const env = {
    NETLIFY: 'true', CONTEXT: 'deploy-preview', REVIEW_ID: '99901',
    SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06', COMMIT_REF: config.commit,
    DEPLOY_PRIME_URL: 'https://deploy-preview-99901--revitalizedacademy.netlify.app',
    DEPLOY_URL: draft, DEPLOY_ID: 'a'.repeat(24),
  };
  const out = output(t);
  for (const ref of ['HEAD', 'BRANCH']) {
    await assert.rejects(site({ ...env, [ref]: 'codex/biometrics-progress-split' }, out), /TEST publishable key/);
  }
  assert.equal(fs.existsSync(out), false);
});

test('only TEST is bound on an immutable draft, with synthetic payments', t => {
  for (const origin of [draft, 'draft']) {
    const out = output(t);
    build({ ...config, origin }, out);
    const rva = runtime(out, draft);
    assert.equal(rva.environment, 'staging');
    assert.equal(rva.projectRef, projectRef);
    assert.equal(rva.paymentMode, 'synthetic');
    assert.equal(rva.appOrigin, draft);
    for (const host of [local, ...invalidHosts]) assert.throws(() => runtime(out, host), /preview origin/);
    if (origin === draft) assert.throws(() => runtime(out, draft.replace('aa', 'bb')), /preview origin/);
  }
});

test('unsafe inputs fail before creating any public files', t => {
  const out = output(t);
  const rejected = [
    { commit: 'main' }, { commit: '' }, { publishableKey: 'sb_secret_fixture' }, { publishableKey: undefined },
    { publishableKey: 'sb_publishable_test";alert()' }, { origin: local + '/' }, { origin: draft + '?q=1' },
    ...invalidHosts.map(origin => ({ origin }))
  ];
  for (const patch of rejected) {
    assert.throws(() => build({ ...config, ...patch }, out));
    assert.equal(fs.existsSync(out), false);
  }
});

test('Netlify ties the TEST build to draft 393 and its exact immutable host', t => {
  const { buildReview } = require('../scripts/staging/weekly-checkin/build.cjs');
  const env = {
    NETLIFY: 'true', CONTEXT: 'deploy-preview', REVIEW_ID: '393',
    SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06', HEAD: 'codex/rva-weekly-checkin-20261217',
    DEPLOY_PRIME_URL: 'https://deploy-preview-393--revitalizedacademy.netlify.app',
    DEPLOY_URL: draft, DEPLOY_ID: 'a'.repeat(24), COMMIT_REF: config.commit,
    RVA_R12_PREVIEW_PUBLISHABLE_KEY: config.publishableKey,
  };
  const out = output(t);
  for (const patch of [{ CONTEXT: 'production' }, { HEAD: 'main' }, { REVIEW_ID: '392' },
    { SITE_ID: '' }, { DEPLOY_ID: 'b'.repeat(24) }, { DEPLOY_PRIME_URL: invalidHosts[0] }]) {
    assert.throws(() => buildReview({ ...env, ...patch }, out), /isolated/);
  }
  buildReview(env, out);
  for (const url of [env.DEPLOY_PRIME_URL, draft]) assert.equal(runtime(out, url).projectRef, projectRef);
  for (const host of [...invalidHosts, draft.replace('aa','bb')]) assert.throws(() => runtime(out, host), /preview origin/);
});

test('draft 420 builds only the TEST member preview and accepts only its own two hosts', t => {
  const { build: site } = require('../scripts/build-site.cjs');
  const { buildReview } = require('../scripts/staging/weekly-checkin/build.cjs');
  const env = {
    NETLIFY: 'true', CONTEXT: 'deploy-preview', REVIEW_ID: '420',
    SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06', HEAD: 'codex/rva-bowel-history-20261221',
    DEPLOY_PRIME_URL: 'https://deploy-preview-420--revitalizedacademy.netlify.app',
    DEPLOY_URL: draft, DEPLOY_ID: 'a'.repeat(24), COMMIT_REF: config.commit,
    RVA_R12_PREVIEW_PUBLISHABLE_KEY: config.publishableKey,
    RVA_SUPABASE_SERVICE_ROLE_KEY: 'private-fixture',
  };
  const out = output(t);
  const weekly = env.DEPLOY_PRIME_URL.replace('420', '393');
  for (const patch of [{ CONTEXT: 'production' }, { HEAD: 'main' }, { REVIEW_ID: '393' },
    { SITE_ID: '' }, { HEAD: 'codex/rva-weekly-checkin-20261217' }, { DEPLOY_ID: 'b'.repeat(24) },
    { DEPLOY_PRIME_URL: weekly }, { DEPLOY_URL: invalidHosts[0] }]) {
    assert.throws(() => buildReview({ ...env, ...patch }, out), /isolated/);
  }
  assert.throws(() => site({ ...env, HEAD: 'main' }, out), /isolated/);
  assert.throws(() => site({ ...env, REVIEW_ID: '421' }, out), /isolated/);
  assert.equal(fs.existsSync(out), false);
  site(env, out);
  assert.deepEqual(JSON.parse(read(out, 'weekly-build.json')), {commit: config.commit, projectRef});
  assert.doesNotMatch(read(out, 'runtime-config.js'), /private-fixture/);
  for (const url of [env.DEPLOY_PRIME_URL, draft]) {
    const runtimeConfig = runtime(out, url);
    assert.equal(runtimeConfig.projectRef, projectRef);
    assert.equal(runtimeConfig.environment, 'staging');
    assert.equal(runtimeConfig.paymentMode, 'synthetic');
    assert.equal(runtimeConfig.appOrigin, url);
  }
  for (const url of [weekly, ...invalidHosts, draft.replace('aa', 'bb')]) assert.throws(() => runtime(out, url), /preview origin/);
  assert.match(read(out, 'index.html'), /member\/progress\//);
  assert.doesNotMatch(read(out, 'index.html'), /portal\//);
  assert.match(read(out, 'member/progress/index.html'), /\/js\/supabase\.min\.js/);
  const { window } = new JSDOM(read(out, 'member/intake/index.html'), { url: env.DEPLOY_PRIME_URL + '/member/intake/' });
  t.after(() => window.close());
  const { document } = window;
  assert.equal(document.querySelector('h1').textContent, 'Complete your profile');
  assert.ok(document.querySelector('script[src="/js/supabase.min.js"]'));
  assert.ok(document.querySelector('link[rel="icon"]'));
  assert.ok(document.querySelector('script[src="/js/vitality-question-catalog.js"]'));
  assert.equal(read(out, 'js/vitality-question-catalog.js'), read(path.resolve(__dirname, '..'), 'portal/vitality-question-catalog.js'));
  for (const asset of document.querySelectorAll('script[src],link[href],img[src]')) {
    const url = new URL(asset.src || asset.href);
    assert.equal(url.origin, env.DEPLOY_PRIME_URL);
    assert.ok(fs.existsSync(path.join(out, url.pathname)), url.pathname);
  }
  for (const name of ['intake.js', 'questions.js', 'health-questions.js', 'health-guide.js', 'intake.css']) {
    const file = 'member/intake/' + name;
    assert.equal(read(out, file), read(path.resolve(__dirname, '..'), file));
  }
  assert.match(read(out, '_headers'), new RegExp("connect-src 'self' https://" + projectRef));
  for (const file of ['member/progress/progress.js', 'member/nutrition/bowel-logging.js', 'member/navigation/local-day.js']) {
    assert.equal(read(out, file), read(path.resolve(__dirname, '..'), file));
  }
  for (const file of ['portal', 'scripts', 'netlify', 'supabase']) assert(!fs.existsSync(path.join(out, file)));
});

test('draft 470 uses the shared TEST project and packages member, coach and held Founder views', t => {
  const { build: site } = require('../scripts/build-site.cjs');
  const origin = 'https://deploy-preview-470--revitalizedacademy.netlify.app';
  const env = { NETLIFY:'true', CONTEXT:'deploy-preview', REVIEW_ID:'470', HEAD:'codex/rva-founder-items-20261228',
    SITE_ID:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06', COMMIT_REF:config.commit,
    DEPLOY_PRIME_URL:origin, DEPLOY_URL:draft, DEPLOY_ID:'a'.repeat(24), RVA_R12_PREVIEW_PUBLISHABLE_KEY:config.publishableKey };
  const out = output(t);
  for (const patch of [{ HEAD:'main' }, { REVIEW_ID:'420' }, { DEPLOY_PRIME_URL:local }, { DEPLOY_ID:'b'.repeat(24) }]) {
    assert.throws(() => site({...env, ...patch}, out), /isolated/);
  }
  site(env,out);
  for (const host of [origin,draft]) assert.equal(runtime(out,host).projectRef,projectRef);
  assert.throws(()=>runtime(out,local), /preview origin/);
  for (const file of ['member/roadmap/client-roadmap.js','js/roadmap-copy.js','portal/portal-coaching.js','member/progress/progress.js']) {
    assert.equal(read(out,file),read(path.resolve(__dirname,'..'),file));
  }
  assert.match(read(out,'member/roadmap/index.html'),/roadmap-copy\.js[\s\S]*client-roadmap\.js/);
  assert.match(read(out,'portal/index.html'),/v3-founder-review\/founder\.js/);
  assert.match(read(out,'portal/v3-founder-review/founder.js'), /RVARoadmapCopy\.copy/);
});

test('personal wins preview serves the dashboard, member coaching, feed and staff view only on its TEST hosts', t => {
  const { build: site } = require('../scripts/build-site.cjs');
  const { buildReview } = require('../scripts/staging/weekly-checkin/build.cjs');
  const origin = 'https://deploy-preview-99902--revitalizedacademy.netlify.app';
  const env = {
    NETLIFY: 'true', CONTEXT: 'deploy-preview', REVIEW_ID: '99902', HEAD: 'codex/personal-wins-coaching',
    SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06', COMMIT_REF: config.commit,
    DEPLOY_PRIME_URL: origin, DEPLOY_URL: draft, DEPLOY_ID: 'a'.repeat(24),
    RVA_R12_PREVIEW_PUBLISHABLE_KEY: config.publishableKey,
  };
  const out = output(t);
  for (const patch of [{ NETLIFY: 'false' }, { CONTEXT: 'production' }, { HEAD: 'main' }, { REVIEW_ID: '470' },
    { REVIEW_ID: '99903' }, { SITE_ID: '' }, { DEPLOY_ID: '' }, { DEPLOY_ID: 'b'.repeat(24) },
    { DEPLOY_PRIME_URL: invalidHosts[0] }, { DEPLOY_URL: draft + '.invalid' }]) {
    assert.throws(() => buildReview({ ...env, ...patch }, out), /isolated/);
  }
  assert.throws(() => site({ ...env, RVA_R12_PREVIEW_PUBLISHABLE_KEY: '' }, out), /TEST publishable key/);
  assert.throws(() => site({ ...env, HEAD: '', BRANCH: env.HEAD, DEPLOY_ID: '' }, out), /isolated/);
  assert(!fs.existsSync(out));
  site(env, out);
  assert.deepEqual(JSON.parse(read(out, 'weekly-build.json')), { commit: config.commit, projectRef });
  for (const host of [origin, draft]) {
    const rva = runtime(out, host);
    assert.equal(rva.projectRef, projectRef);
    assert.equal(rva.paymentMode, 'synthetic');
    assert.equal(rva.appOrigin, host);
  }
  for (const host of [...invalidHosts, origin.replace('99902','99903'), local]) assert.throws(() => runtime(out, host), /preview origin/);
  for (const page of ['portal/index.html', 'member/app/index.html', 'member/coaching/index.html', 'member/community/index.html']) {
    const { window } = new JSDOM(read(out, page), { url: origin + '/' + page });
    const doc = window.document;
    if (!page.startsWith('member/community/')) {
      assert.equal(doc.querySelectorAll('script[src="/js/personal-wins.js?v=1"]').length, 1, page);
      assert.equal(doc.querySelectorAll('link[href="/css/personal-wins.css?v=1"]').length, 1, page);
    }
    for (const asset of doc.querySelectorAll('script[src],link[href]')) {
      const url = new URL(asset.src || asset.href);
      assert.equal(url.origin, origin);
      assert.ok(fs.existsSync(path.join(out, url.pathname)), url.pathname);
    }
    window.close();
  }
  for (const file of ['js/personal-wins.js', 'css/personal-wins.css', 'member/app/client-shell.js',
    'member/app/dashboard-view.js', 'member/coaching/coaching.js', 'member/community/page.mjs',
    'member/community/actions.mjs', 'member/community/feed-groups.mjs', 'portal/portal-coaching.js']) {
    assert.equal(read(out, file), read(path.resolve(__dirname, '..'), file), file);
  }
  assert.match(read(out, 'portal/index.html'), /id="coaching-wins"/);
  assert.match(read(out, 'index.html'), /member\/community\/\?tab=wins/);
  for (const file of ['scripts', 'supabase', 'netlify', 'config', 'tests']) assert(!fs.existsSync(path.join(out, file)));
});
