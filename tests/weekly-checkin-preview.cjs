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
  assert.match(read(out, 'member/progress/index.html'), /weekly-checkin\.css/);
  assert.match(read(out, '_headers'), /X-Robots-Tag: noindex/);
  for (const name of ['member/member110.js', 'netlify', '.netlify', 'supabase', 'scripts', 'tests', 'config', 'production-dist']) {
    assert.equal(fs.existsSync(path.join(out, name)), false, name);
  }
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

test('Round B keeps the member review on its own TEST hosts and out of production', async t => {
  const { build: site } = require('../scripts/build-site.cjs');
  const { previewConfig, receiptFile } = require('../scripts/staging/round-preview/build.cjs');
  const env = {
    NETLIFY: 'true', CONTEXT: 'deploy-preview', SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
    HEAD: 'codex/rva-round-b-20261222', REVIEW_ID: '9999', COMMIT_REF: config.commit,
    DEPLOY_PRIME_URL: 'https://deploy-preview-9999--revitalizedacademy.netlify.app',
    DEPLOY_ID: 'a'.repeat(24), DEPLOY_URL: draft, RVA_R12_PREVIEW_PUBLISHABLE_KEY: config.publishableKey,
  };
  assert.equal(receiptFile(env), 'round-b.json');
  assert.equal(receiptFile({ BRANCH: 'codex/rva-round-a-20261222' }), 'round-a.json');
  const c = previewConfig(env);
  assert.equal(c.projectRef, projectRef);
  assert.equal(c.environment, 'staging');
  assert.equal(c.paymentMode, 'synthetic');
  assert.deepEqual(c.allowedOrigins, [env.DEPLOY_PRIME_URL, draft]);
  for (const change of [{ HEAD: 'main' }, { CONTEXT: 'production' }, { SITE_ID: '' }, { REVIEW_ID: '425' },
    { COMMIT_REF: '' }, { DEPLOY_URL: invalidHosts[0] }, { DEPLOY_PRIME_URL: invalidHosts[0] },
    { RVA_R12_PREVIEW_PUBLISHABLE_KEY: 'sb_secret_fixture' }]) {
    assert.throws(() => previewConfig({ ...env, ...change }));
  }
  const out = output(t);
  await assert.rejects(site({ ...env, RVA_R12_PREVIEW_PUBLISHABLE_KEY: '' }, out), /TEST publishable key/);
  assert(!fs.existsSync(out));
});

const originalD = 'codex/rva-elle-round-d-20261222';
const successorD = 'codex/rva-elle-test-followup-20261227';
const coordinator = 'codex/test-coordinator-calendar-20261228';
const rounds = [[originalD, '428'], [successorD, '9102'], [successorD, '9103'], [coordinator, '9104']];
const previewOrigin = number => 'https://deploy-preview-' + number + '--revitalizedacademy.netlify.app';

test('Calendar previews accept only the reviewed draft branches in isolated TEST', async t => {
  const { build: site } = require('../scripts/build-site.cjs');
  const { previewConfig, receiptFile } = require('../scripts/staging/round-preview/build.cjs');
  const out = output(t);
  for (const [branch, review] of rounds) {
    const env = {
      NETLIFY:'true', CONTEXT:'deploy-preview', SITE_ID:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
      PULL_REQUEST:'true', HEAD:branch, BRANCH:'pull/' + review + '/head', REVIEW_ID:review,
      COMMIT_REF:config.commit, DEPLOY_PRIME_URL:previewOrigin(review), DEPLOY_ID:'a'.repeat(24),
      DEPLOY_URL:draft, RVA_R12_PREVIEW_PUBLISHABLE_KEY:config.publishableKey
    };
    for (const refs of [{}, {HEAD:undefined, BRANCH:branch}, {HEAD:branch, BRANCH:branch}]) {
      const input = {...env,...refs};
      assert.equal(receiptFile(input), 'round-d.json');
      const c = previewConfig(input);
      assert.equal(c.environment, 'staging');
      assert.equal(c.projectRef, projectRef);
      assert.equal(c.paymentMode, 'synthetic');
      assert.deepEqual(c.allowedOrigins, [env.DEPLOY_PRIME_URL, draft]);
    }
    const wrong = branch === originalD ? '9102' : '428';
    for (const change of [
      {NETLIFY:'false'}, {PULL_REQUEST:'false'}, {PULL_REQUEST:undefined}, {CONTEXT:'production'},
      {CONTEXT:'branch-deploy'}, {HEAD:'main',BRANCH:branch}, {BRANCH:'pull/9999/head'}, {SITE_ID:''},
      {REVIEW_ID:wrong,BRANCH:branch,DEPLOY_PRIME_URL:previewOrigin(wrong)},
      {REVIEW_ID:'0'}, {COMMIT_REF:''}, {DEPLOY_URL:'https://revitalizedacademy.com'},
      {DEPLOY_PRIME_URL:previewOrigin('9999')}, {RVA_R12_PREVIEW_PUBLISHABLE_KEY:'sb_secret_fixture'}
    ]) {
      const denied = {...env,...change};
      assert.throws(() => previewConfig(denied));
      await assert.rejects(site(denied,out));
      assert(!fs.existsSync(out));
    }
  }
  assert.equal(receiptFile({HEAD:successorD + '-other'}), undefined);
  assert.equal(receiptFile({HEAD:coordinator + '-other'}), undefined);
});

test('Calendar browser jobs require a same-repository open draft against its approved base at the event SHA', () => {
  const { checkDraft } = require('../scripts/staging/round-preview/round-d.cjs');
  const repo = {full_name:'eaglevisiondigital/revitalizedacademy'};
  const roundC = 'codex/rva-round-c-20261222';
  for (const [branch, review] of rounds) {
    const base = {repo,ref:branch === coordinator ? successorD : roundC};
    const env = {
      GITHUB_ACTIONS:'true', GITHUB_EVENT_NAME:'pull_request', GITHUB_REPOSITORY:repo.full_name,
      REVIEW_ID:review, EXPECTED_COMMIT:config.commit
    };
    const head = {repo,ref:branch,sha:config.commit};
    const pr = {draft:true,state:'open',number:Number(review),base,head};
    checkDraft(env,pr);
    if (branch === coordinator) {
      assert.throws(() => checkDraft(env,{...pr,base:{repo,ref:roundC}}));
      assert.throws(() => checkDraft({...env,REVIEW_ID:'460'},{...pr,number:460}));
    }
    for (const patch of [
      {draft:false}, {state:'closed'}, {base:{...base,ref:'main'}}, {head:{...head,repo:{full_name:'fork'}}},
      {head:{...head,sha:'a'.repeat(40)}}, {head:{...head,ref:'main'}}, {number:9000},
      {head:{...head,ref:branch === originalD ? successorD : originalD}}
    ]) assert.throws(() => checkDraft(env,{...pr,...patch}));
    for (const patch of [{GITHUB_ACTIONS:'false'}, {GITHUB_EVENT_NAME:'push'}, {GITHUB_REPOSITORY:'fork'}]) {
      assert.throws(() => checkDraft({...env,...patch},pr));
    }
  }
});

test('Round D smoke assets stay local and match the reviewed browser sources', t => {
  const {smokeBuild, localOrigin} = require('../scripts/staging/round-preview/round-d-check.cjs');
  const files = smokeBuild(config.commit);
  t.after(files.close);
  const asset = file => files.asset(new URL(file,localOrigin));
  const receipt = JSON.parse(fs.readFileSync(asset('/weekly-build.json'),'utf8'));
  assert.deepEqual(receipt, {commit:config.commit,projectRef});
  assert.match(fs.readFileSync(asset('/portal/'),'utf8'), /id="calendar-frequency"/);
  assert.match(fs.readFileSync(asset('/member/progress/?section=program'),'utf8'), /progress\/cycle\.js/);
  for (const file of ['portal/portal-team-calendar.js','portal/portal-coaching.js',
    'member/progress/cycle.js','member/progress/page.js','member/progress/progress.js']) {
    assert(fs.readFileSync(asset('/'+file)).equals(fs.readFileSync(path.join(__dirname,'..',file))));
  }
  for (const route of ['/round-d.json','/supabase/functions/notification-delivery/index.ts',
    '/../../package.json',previewOrigin('428')+'/portal/','https://revitalizedacademy.com/portal/']) {
    assert.equal(asset(route), null);
  }
});

test('Round D labels a missing preview and rejects a stale, redirected or mismatched build', async () => {
  const {previewAvailable} = require('../scripts/staging/round-preview/round-d-check.cjs');
  const repo = {full_name:'eaglevisiondigital/revitalizedacademy'};
  const env = {GITHUB_ACTIONS:'true', GITHUB_EVENT_NAME:'pull_request', GITHUB_REPOSITORY:repo.full_name,
    REVIEW_ID:'9102', EXPECTED_COMMIT:config.commit};
  const event = {pull_request:{draft:true,state:'open',number:9102,
    base:{repo,ref:'codex/rva-round-c-20261222'},head:{repo,ref:successorD,sha:config.commit}}};
  let calls = 0;
  async function probe(response) {
    calls = 0;
    return previewAvailable(env,event,async (url,options) => {
      assert.equal(url,previewOrigin(env.REVIEW_ID)+'/round-d.json');
      assert.equal(options.redirect,'error');
      calls++;
      return response(calls);
    },async()=>{});
  }
  const missing = () => new Response(null,{status:404});
  assert.equal(await probe(missing),false);
  assert.equal(calls,10);
  assert.equal(await probe(n => n<3?missing():Response.json({commit:config.commit,projectRef})),true);
  assert.equal(calls,3);
  await assert.rejects(probe(()=>Response.json({commit:'0'.repeat(40),projectRef})),/matching deployment/);
  await assert.rejects(probe(()=>Response.json({commit:config.commit,projectRef:'other'})),/Unexpected Round D/);
  for(const status of [301,403,500]) await assert.rejects(probe(()=>new Response(null,{status})));
});
