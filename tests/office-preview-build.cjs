'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { JSDOM } = require('jsdom');
const { buildPreview, validateConfig, PREVIEW_SUPABASE_URL, OFFICE_FILES, ROUTES } = require('../scripts/build-office-preview.cjs');

const repo = path.resolve(__dirname, '..');
const origin = 'https://office.example.invalid';
const publicKey = 'sb_publishable_OfficePreviewFixtureOnly0000';
const options = {
  lockedStaticDir: '/unread-test-source', outputDir: '/unwritten-test-output',
  previewOrigin: origin, previewSupabaseUrl: PREVIEW_SUPABASE_URL,
  previewPublicKey: publicKey, allowFixtureOrigin: true,
};
const jwt = claims => [Buffer.from('{"alg":"HS256"}').toString('base64url'), Buffer.from(JSON.stringify(claims)).toString('base64url'), 'synthetic_signature'].join('.');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const actor = '11111111-1111-4111-8111-111111111111';
const otherActor = '22222222-2222-4222-8222-222222222222';
const token = (overrides = {}) => jwt({ iss: PREVIEW_SUPABASE_URL + '/auth/v1', aud: 'authenticated',
  role: 'authenticated', sub: actor, exp: Math.floor(Date.now() / 1000) + 180, ...overrides });
const confirmedAt = '2026-11-25T17:00:00Z';

test('preview configuration rejects absent bindings, production, secrets, wrong projects and ambiguous origins', () => {
  for (const field of ['lockedStaticDir', 'outputDir', 'previewOrigin', 'previewSupabaseUrl', 'previewPublicKey']) {
    assert.throws(() => validateConfig({ ...options, [field]: undefined }));
  }
  for (const previewOrigin of [
    'https://revitalizedacademy.com', 'https://revitalizedacademy.netlify.app',
    'https://unrelated.netlify.app', 'https://deploy-preview-163--revitalizedacademy.netlify.app.evil.invalid',
    'https://deploy-preview-163--revitalizedacademy.netlify.app/', 'http://office.example.invalid',
    'https://user:password@office.example.invalid', 'https://office.example.invalid:9443',
  ]) assert.throws(() => validateConfig({ ...options, previewOrigin }));
  assert.throws(() => validateConfig({ ...options, allowFixtureOrigin: false }));
  for (const previewSupabaseUrl of ['https://voalfpxiyznnqfcqcymd.supabase.co', PREVIEW_SUPABASE_URL + '/', 'https://other.supabase.co']) {
    assert.throws(() => validateConfig({ ...options, previewSupabaseUrl }));
  }
  for (const previewPublicKey of [
    'sb_secret_NEVER_LOG_THIS_VALUE', 'sb_publishable_09WCwErmz_KpKsI7AtlHyg_SQtHWmZd',
    jwt({ role: 'service_role', ref: 'ferlxtisjxdvkjkgkqiy' }),
    jwt({ role: 'anon', ref: 'voalfpxiyznnqfcqcymd' }), 'not-an-api-key',
  ]) assert.throws(() => validateConfig({ ...options, previewPublicKey }), error => !error.message.includes(previewPublicKey));
  assert.equal(validateConfig({ ...options, allowFixtureOrigin: false, previewOrigin: 'https://deploy-preview-163--revitalizedacademy.netlify.app' }).fixtureOnly, false);
  assert.doesNotThrow(() => validateConfig({ ...options, previewPublicKey: jwt({ role: 'anon', ref: 'ferlxtisjxdvkjkgkqiy' }) }));
});

test('a nonverified archive or existing output is rejected without touching existing files', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'office-preview-reject-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, 'source'), output = path.join(root, 'output');
  fs.mkdirSync(source);
  assert.throws(() => buildPreview({ ...options, lockedStaticDir: source, outputDir: output }), /verification failed/);
  assert.equal(fs.existsSync(output), false);
  fs.mkdirSync(output);
  fs.writeFileSync(path.join(output, 'keep.txt'), 'keep');
  assert.throws(() => buildPreview({ ...options, lockedStaticDir: source, outputDir: output }), /must be fresh/);
  assert.equal(fs.readFileSync(path.join(output, 'keep.txt'), 'utf8'), 'keep');
  assert.throws(() => buildPreview({ ...options, lockedStaticDir: source, outputDir: path.join(source, 'nested') }), /inside the locked source/);
});

// This integration test deliberately requires the real, complete locked source.
// It never substitutes a mocked archive or labels a local test hosted acceptance.
test('verified recovered Portal, NDA and Office compose into an isolated preview', {
  skip: !process.env.RVA_LOCKED_STATIC_DIR && 'Set RVA_LOCKED_STATIC_DIR to the complete verified locked deployment',
}, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'office-preview-actual-source-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const outputDir = path.join(root, 'output');
  const lockedStaticDir = process.env.RVA_LOCKED_STATIC_DIR;
  const originalPortal = fs.readFileSync(path.join(lockedStaticDir, 'portal/portal.js'));
  const evidence = buildPreview({ ...options, lockedStaticDir, outputDir });
  const read = name => fs.readFileSync(path.join(outputDir, name), 'utf8');
  const html = read('public/portal/index.html');

  await t.test('output preserves the source closure and honest hash evidence without broader scripts/routes', () => {
    assert.equal(evidence.hosted_acceptance, false);
    assert.equal(evidence.fixture_only, true);
    assert.equal(evidence.locked_deploy_id, '6b08f18e7db6bef5873e5d1e');
    assert.equal(evidence.source_verification.status, 'verified');
    assert.deepEqual(fs.readFileSync(path.join(lockedStaticDir, 'portal/portal.js')), originalPortal);
    assert.deepEqual(fs.readFileSync(path.join(outputDir, 'netlify/lib/affiliate-office-core.mjs')), fs.readFileSync(path.join(repo, 'netlify/functions/affiliate-friday-office.mjs')));
    const previewHandler = evidence.files.find(row => row.path === 'netlify/lib/office-preview-handler.mjs');
    assert.equal(previewHandler.source_kind, 'preview_only');
    assert.equal(previewHandler.source_sha256, digest(fs.readFileSync(path.join(repo, previewHandler.source_path))));
    for (const file of evidence.files) assert.equal(digest(fs.readFileSync(path.join(outputDir, file.path))), file.output_sha256);
    for (const file of OFFICE_FILES) assert.ok(evidence.files.some(row => row.path === 'public/' + file && row.source_kind === 'repo_overlay' && row.baseline_sha256));
    const nda = evidence.files.find(row => row.path === 'public/portal/portal-staff-onboarding.js');
    assert.equal(nda.source_kind, 'repo_overlay');
    assert.equal(nda.source_sha256, digest(fs.readFileSync(path.join(repo, nda.source_path))));
    assert.equal(read('public/portal/portal-staff-onboarding.js'), fs.readFileSync(path.join(repo, nda.source_path), 'utf8'));
    assert.match(read('public/portal/portal-staff-onboarding.js'), /get_my_staff_access/);
    assert.match(read('public/portal/portal-staff-onboarding.js'), /my_staff_agreements/);
    assert.match(read('public/portal/portal-staff-onboarding.js'), /staff-agreement-sign/);
    assert.ok(evidence.excluded_scripts.some(name => name.includes('v3-founder-review')));
    assert.equal(fs.existsSync(path.join(outputDir, 'public/consult.html')), false);
    assert.equal(fs.existsSync(path.join(outputDir, 'public/member')), false);
    const dom = new JSDOM(html, { url: origin + '/portal/' });
    for (const script of dom.window.document.scripts) {
      assert.doesNotMatch(script.src, /founder|roadmap|owner-|tus-js/);
      if (script.src.startsWith(origin)) assert.ok(fs.existsSync(path.join(outputDir, 'public', new URL(script.src).pathname)));
      else assert.equal(script.src, 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.min.js');
    }
    for (const file of OFFICE_FILES.filter(name => name.endsWith('.mjs'))) {
      for (const match of read('public/' + file).matchAll(/from\s+['"](\.\/[^'"]+)['"]/g)) {
        assert.ok(fs.existsSync(path.resolve(outputDir, 'public', path.dirname(file), match[1])), file + ' import resolves');
      }
    }
    dom.window.close();
    assert.match(read('public/_headers'), /connect-src 'self' https:\/\/ferlxtisjxdvkjkgkqiy\.supabase\.co;/);
    assert.doesNotMatch(read('public/_headers'), /voalfpxiyznnqfcqcymd|gateway|connect-src[^\n;]*\*/);
    assert.match(read('public/_headers'), /X-Robots-Tag: noindex, nofollow, noarchive/);
    for (const name of ['runtime-config.js', 'portal/portal.js', 'portal/portal-mfa.js', 'portal/affiliate-office/affiliate-api-transport.mjs']) {
      assert.doesNotMatch(read('public/' + name), /voalfpxiyznnqfcqcymd|https:\/\/revitalizedacademy\.com|09WCwErmz_KpKsI7AtlHyg_SQtHWmZd/);
    }
  });

  await t.test('actual recovered shared Auth boots signed-out with its MFA fetch fence and no Office access', async () => {
    const dom = new JSDOM(html, { url: origin + '/portal/?test=1#dashboard', runScripts: 'outside-only' });
    try {
      const win = dom.window;
      let clientOptions, creates = 0, sessions = 0;
      win.fetch = async () => { throw Error('Unexpected network request in signed-out test'); };
      win.Request = Request;
      const client = { auth: {
        getSession: async () => { sessions++; return { data: { session: null }, error: null }; },
        getUser: async () => ({ data: { user: null }, error: null }),
        onAuthStateChange: callback => {
          queueMicrotask(() => callback('INITIAL_SESSION', null));
          return { data: { subscription: { unsubscribe() {} } } };
        },
      } };
      win.supabase = { createClient: (url, key, config) => {
        creates++; assert.equal(url, PREVIEW_SUPABASE_URL); assert.equal(key, publicKey); clientOptions = config; return client;
      } };
      for (const name of ['runtime-config.js', 'js/environment.js', 'portal/portal-mfa.js', 'portal/portal.js', 'portal/portal-permissions.js', 'portal/portal-staff-onboarding.js', 'portal/portal-account.js']) win.eval(read('public/' + name));
      await new Promise(resolve => setTimeout(resolve, 25));
      assert.equal(creates, 1, 'the recovered shared Auth client is the sole client');
      assert.equal(win.RA_PORTAL.authClient, client);
      assert.equal(clientOptions.global.fetch, win.RA_MFA.requestFetch);
      assert.equal(clientOptions.auth.persistSession, true);
      assert.equal(win.RA_PORTAL.mfaTransportBound, true);
      assert.equal(win.RVA_ENV.environment, 'staging');
      assert.equal(win.RVA_ENV.appOrigin, origin);
      assert.equal(new URL(win.location.href).searchParams.get('workspace'), 'affiliate');
      assert.equal(new URL(win.location.href).searchParams.get('test'), '1');
      assert.equal(win.location.hash, '#dashboard');
      assert.ok(sessions > 0);
      assert.equal(win.document.getElementById('login-card').classList.contains('hidden'), false);
      assert.equal(win.document.getElementById('affiliate-workspace').classList.contains('hidden'), true);
      assert.equal(win.RA_PORTAL.captureStaffSession(), null);
      assert.match(read('public/portal/portal.js'), /await import\("\/portal\/affiliate-office\/connected\.mjs"\)/);
      assert.match(read('public/portal/portal.js'), /await authClient\.auth\.getSession\(\)/);
    } finally { dom.window.close(); }
  });

  await t.test('preview wrapper rejects wrong hosts/runtime bindings before the unchanged handler can fetch', async st => {
    const module = await import(pathToFileURL(path.join(outputDir, 'netlify/functions/affiliate-friday-office.mjs')));
    assert.deepEqual(module.config.path, ROUTES);
    const originalNetlify = globalThis.Netlify;
    st.after(() => { globalThis.Netlify = originalNetlify; });
    const values = {
      RVA_AFFILIATE_OFFICE_ENABLED: 'true', RVA_AFFILIATE_OFFICE_SUPABASE_URL: PREVIEW_SUPABASE_URL,
      RVA_AFFILIATE_OFFICE_SUPABASE_PUBLIC_KEY: publicKey,
    };
    globalThis.Netlify = { env: { get: name => values[name] } };
    let fetches = 0;
    st.mock.method(globalThis, 'fetch', async () => { fetches++; throw Error('must not fetch'); });
    const request = (url = origin, headers = {}) => new Request(url + '/api/affiliate-office/session', { headers: { Authorization: 'Bearer synthetic-test-token', ...headers } });
    assert.equal((await module.default(request('https://revitalizedacademy.com'), {})).status, 403);
    assert.equal((await module.default(request(origin, { Origin: 'https://revitalizedacademy.com' }), {})).status, 403);
    for (const [field, value] of [
      ['RVA_AFFILIATE_OFFICE_ENABLED', undefined], ['RVA_AFFILIATE_OFFICE_SUPABASE_URL', 'https://voalfpxiyznnqfcqcymd.supabase.co'],
      ['RVA_AFFILIATE_OFFICE_SUPABASE_PUBLIC_KEY', 'sb_secret_must_never_be_forwarded'],
      ['RVA_AFFILIATE_OFFICE_SUPABASE_PUBLIC_KEY', 'sb_publishable_other_public_key_0000'],
    ]) {
      const old = values[field]; values[field] = value;
      assert.equal((await module.default(request(), {})).status, 503);
      values[field] = old;
    }
    assert.equal((await module.default(new Request(origin + '/api/affiliate-office/session'), {})).status, 401);
    assert.equal(fetches, 0);
  });

  await t.test('generated real Office transport composes with the fenced candidate and forwards only the caller token', async st => {
    const { default: handler } = await import(pathToFileURL(path.join(outputDir, 'netlify/functions/affiliate-friday-office.mjs')));
    const { createLiveAffiliateOperations } = await import(pathToFileURL(path.join(outputDir, 'public/portal/affiliate-office/live-operations.mjs')));
    const { createAffiliateApiTransport } = await import(pathToFileURL(path.join(outputDir, 'public/portal/affiliate-office/affiliate-api-transport.mjs')));
    const originalNetlify = globalThis.Netlify;
    st.after(() => { globalThis.Netlify = originalNetlify; });
    const values = { RVA_AFFILIATE_OFFICE_ENABLED: 'true', RVA_AFFILIATE_OFFICE_SUPABASE_URL: PREVIEW_SUPABASE_URL, RVA_AFFILIATE_OFFICE_SUPABASE_PUBLIC_KEY: publicKey };
    globalThis.Netlify = { env: { get: name => values[name] } };
    const bearer = token();
    const fetches = [];
    st.mock.method(globalThis, 'fetch', async (url, init) => {
      fetches.push(url.pathname);
      assert.equal(url.origin, PREVIEW_SUPABASE_URL);
      assert.equal(init.headers.Authorization, 'Bearer ' + bearer);
      assert.equal(init.headers.apikey, publicKey);
      assert.equal(init.redirect, 'error');
      if (url.pathname === '/auth/v1/user') {
        assert.equal(init.body, undefined);
        return Response.json({ id: actor, email_confirmed_at: confirmedAt });
      }
      assert.equal(url.pathname, '/rest/v1/rpc/affiliate_friday_operation');
      assert.equal(JSON.parse(init.body).p_action, 'session');
      return Response.json({ access: 'limited', profile: { referral_code: 'RVA-0123456789' },
        capabilities: ['contacts', 'tasks', 'personal_links'] });
    });
    const api = createLiveAffiliateOperations({
      getSession: async () => ({ user: { id: actor }, access_token: bearer }),
      fetchImpl: async (url, init) => {
        assert.equal(new URL(url).origin, origin);
        return handler(new Request(url, init), { params: {} });
      },
    });
    try { assert.equal(await api.verifyAccess(), 'RVA-0123456789'); } finally { api.dispose(); }
    assert.deepEqual(fetches, ['/auth/v1/user', '/rest/v1/rpc/affiliate_friday_operation']);
    assert.throws(() => createAffiliateApiTransport({ getSession: async () => null, origin: 'https://revitalizedacademy.com' }), error => error.code === 'invalid_origin');
  });

  await t.test('same-project Auth establishes the response subject and RPC owns access and NDA denials', async st => {
    const { default: handler } = await import(pathToFileURL(path.join(outputDir, 'netlify/functions/affiliate-friday-office.mjs')));
    const originalNetlify = globalThis.Netlify;
    st.after(() => { globalThis.Netlify = originalNetlify; });
    const values = { RVA_AFFILIATE_OFFICE_ENABLED: 'true', RVA_AFFILIATE_OFFICE_SUPABASE_URL: PREVIEW_SUPABASE_URL, RVA_AFFILIATE_OFFICE_SUPABASE_PUBLIC_KEY: publicKey };
    globalThis.Netlify = { env: { get: name => values[name] } };
    const calls = [];
    const approvedUser = { id: actor, email_confirmed_at: confirmedAt };
    let authResult = () => Response.json(approvedUser);
    let rpcResult = () => Response.json({ code: '42501', message: 'private reason' }, { status: 403 });
    st.mock.method(globalThis, 'fetch', async (url, init) => {
      assert.equal(url.origin, PREVIEW_SUPABASE_URL);
      calls.push({ path: url.pathname, authorization: init.headers.Authorization });
      return url.pathname === '/auth/v1/user' ? authResult() : rpcResult();
    });
    const call = (bearer = token(), suffix = '/session', method = 'GET') => handler(new Request(origin + '/api/affiliate-office' + suffix,
      { method, headers: { Authorization: 'Bearer ' + bearer, Origin: origin } }), {});
    for (const claim of [{ iss: 'https://voalfpxiyznnqfcqcymd.supabase.co/auth/v1' }, { exp: 1 }, { role: 'anon' }, { aud: 'anon' }, { sub: 'unknown' }]) {
      assert.equal((await call(token(claim))).status, 401);
    }
    for (const suffix of ['/links', '/links/']) {
      const result = await call(token(), suffix, 'POST');
      assert.equal(result.status, 403);
      assert.deepEqual(await result.json(), { error: 'preview_link_issuance_unavailable' });
    }
    assert.deepEqual(calls, [], 'no foreign, invalid or link-issuance request reaches the provider');

    for (const result of [
      () => Response.json({ message: 'invalid session' }, { status: 401 }),
      () => Response.json({ ...approvedUser, id: otherActor }),
      () => Response.json({ id: actor }),
    ]) {
      authResult = result;
      calls.length = 0;
      const response = await call();
      assert.equal(response.status, 401);
      assert.deepEqual(calls.map(item => item.path), ['/auth/v1/user']);
    }

    authResult = () => Response.json(approvedUser);
    calls.length = 0;
    const bearer = token();
    const response = await call(bearer);
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: 'affiliate_access_unavailable' });
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
    assert.deepEqual(calls, ['/auth/v1/user', '/rest/v1/rpc/affiliate_friday_operation']
      .map(path => ({ path, authorization: 'Bearer ' + bearer })));

    authResult = () => { throw Error('provider details that must not leave handler'); };
    calls.length = 0;
    const unavailable = await call(bearer);
    assert.equal(unavailable.status, 503);
    assert.deepEqual(await unavailable.json(), { error: 'preview_binding_unavailable' });
    assert.deepEqual(calls.map(item => item.path), ['/auth/v1/user']);

    authResult = () => Response.json(approvedUser);
    rpcResult = () => Response.json({ schema_version: 1, subject_user_id: otherActor, request_id: 'fixture_wrong_subject', data: {} });
    assert.equal((await call(bearer)).status, 503);
    const alreadyBound = { schema_version: 1, subject_user_id: actor, request_id: 'fixture_request', data: { access: 'limited' } };
    rpcResult = () => Response.json(alreadyBound);
    assert.deepEqual(await (await call(bearer)).json(), alreadyBound);
  });

  // A second full verification proves the builder left the archive untouched.
  const verified = JSON.parse(execFileSync('python3', [path.join(repo, 'scripts/recover-locked-deploy.py'), '--verify-dir', lockedStaticDir], { encoding: 'utf8' }));
  assert.equal(verified.status, 'verified');
});
