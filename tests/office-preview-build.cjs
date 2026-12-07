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
const { buildPreview, validateConfig, PREVIEW_SUPABASE_URL, HHL_STAFF_PREVIEW_ORIGIN, OFFICE_FILES, ROUTES } = require('../scripts/build-office-preview.cjs');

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
  assert.throws(() => validateConfig({ ...options, repositorySource: true }), /Choose one preview source/);
  assert.equal(validateConfig({ ...options, lockedStaticDir: undefined, repositorySource: true }).lockedStaticDir, null);
  assert.throws(() => validateConfig({ ...options, lockedStaticDir: undefined, repositorySource: true,
    previewSupabaseUrl: 'https://voalfpxiyznnqfcqcymd.supabase.co' }), /approved preview Supabase project/);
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

test('contact assignment preview binds the exact staff scripts and Office function to a dedicated target', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-contact-assignment-preview-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const outputDir = path.join(directory, 'output');
  const assignedOrigin = 'https://rva-contact-assignment--revitalizedacademy.netlify.app';
  const projectRef = 'rvatestcontactassign';
  const project = `https://${projectRef}.supabase.co`;
  const sourceCommit = 'a'.repeat(40);
  const bindings = {
    repositorySource: true, contactAssignments: true, useBuildBindings: true, outputDir, sourceCommit,
    previewOrigin: assignedOrigin, previewSupabaseUrl: project, previewPublicKey: jwt({ role: 'anon', ref: projectRef }),
  };
  for (const existingRef of ['voalfpxiyznnqfcqcymd', 'ferlxtisjxdvkjkgkqiy', 'bvooallokgfktssadsrv']) {
    assert.throws(() => validateConfig({ ...bindings, previewSupabaseUrl: `https://${existingRef}.supabase.co` }), /dedicated Supabase/);
  }
  for (const previewOrigin of ['https://revitalizedacademy.netlify.app', 'https://deploy-preview-277--revitalizedacademy.netlify.app',
    'https://other--revitalizedacademy.netlify.app', 'https://deploy-preview-300--revitalizedacademy.netlify.app']) {
    assert.throws(() => validateConfig({ ...bindings, previewOrigin }));
  }
  assert.doesNotThrow(() => validateConfig({ ...bindings, previewPullRequestNumber: 300,
    previewOrigin: 'https://deploy-preview-300--revitalizedacademy.netlify.app' }));
  assert.throws(() => validateConfig({ ...bindings, previewPullRequestNumber: 277,
    previewOrigin: 'https://deploy-preview-277--revitalizedacademy.netlify.app' }));
  assert.throws(() => validateConfig({ ...bindings, previewPublicKey: jwt({ role: 'service_role', ref: projectRef }) }));
  const evidence = buildPreview(bindings);
  const read = name => fs.readFileSync(path.join(outputDir, name), 'utf8');
  assert.equal(evidence.source_commit, sourceCommit);
  assert.equal(evidence.hosted_acceptance, false);
  assert.equal(evidence.preview_supabase_url, project);
  assert.deepEqual(fs.readdirSync(path.join(outputDir, 'netlify/functions')), ['affiliate-friday-office.mjs']);
  assert.equal(read('netlify/lib/affiliate-office-core.mjs'), fs.readFileSync(path.join(repo, 'netlify/functions/affiliate-friday-office.mjs'), 'utf8'));
  const html = read('public/portal/index.html');
  for (const script of ['portal-people.js', 'portal-people-directory.js', 'portal-coaching.js']) {
    assert.ok(html.includes(`src="${script}?`));
    assert.equal(evidence.files.find(file => file.path === `public/portal/${script}`).source_sha256,
      digest(fs.readFileSync(path.join(repo, 'portal', script))));
  }
  assert.equal(fs.existsSync(path.join(outputDir, 'public/pay')), false);
  assert.equal(fs.existsSync(path.join(outputDir, 'public/member')), false);
  const dom = new JSDOM(html, { url: `${assignedOrigin}/portal/`, runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  dom.window.eval(read('public/runtime-config.js'));
  assert.equal(dom.window.RVA_PUBLIC_CONFIG.notificationOrigin, assignedOrigin);
  assert.equal(dom.window.RVA_PUBLIC_CONFIG.supabaseUrl, project);
  const { default: handler } = await import(pathToFileURL(path.join(outputDir, 'netlify/functions/affiliate-friday-office.mjs')));
  const upstream = t.mock.method(globalThis, 'fetch', async (url, request) => {
    assert.equal(url.origin, project);
    assert.equal(request.headers.apikey, bindings.previewPublicKey);
    if (url.pathname === '/auth/v1/user') return Response.json({ id: actor, email_confirmed_at: confirmedAt });
    assert.equal(url.pathname, '/rest/v1/rpc/my_contact_assignments');
    assert.equal(JSON.parse(request.body).p_role, 'advocate');
    return Response.json({ items: [], next: null });
  });
  const optionsFor = iss => ({ headers: { Authorization: `Bearer ${token({ iss })}` } });
  const requestFor = (host, iss) => new Request(`${host}/api/affiliate-office/contacts`, optionsFor(iss));
  assert.equal((await handler(requestFor('https://revitalizedacademy.com', `${project}/auth/v1`), {})).status, 403);
  assert.equal((await handler(requestFor(assignedOrigin, `${PREVIEW_SUPABASE_URL}/auth/v1`), {})).status, 401);
  assert.equal(upstream.mock.callCount(), 0);
  assert.deepEqual((await (await handler(requestFor(assignedOrigin, `${project}/auth/v1`), {})).json()).data, { items: [], next: null });
  assert.equal(upstream.mock.callCount(), 2);
});

test('workspace preview uses its sample session and ships no live network bindings', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-workspace-fixture-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const outputDir = path.join(directory, 'output');
  const evidence = buildPreview({ ...options, lockedStaticDir: undefined, outputDir, repositorySource: true, workspaceFixture: true });
  const read = name => fs.readFileSync(path.join(outputDir, 'public', name), 'utf8');
  for (const page of ['portal/index.html', 'portal/health-hope-live.html']) {
    const html = read(page);
    assert.match(html, /<script src="\/workspace-preview-fixture\.js" defer>/);
    assert.doesNotMatch(html, /cdn\.jsdelivr\.net|supabase\.min\.js/);
    assert.ok(html.includes("connect-src 'none'"));
  }
  assert.match(read('_redirects'), /\/portal\/\?shell-preview=1/);
  assert.ok(read('_headers').includes("connect-src 'none'"));
  assert.equal(evidence.fixture_only, true);
  assert.deepEqual(evidence.routes, []);
  assert.deepEqual(fs.readdirSync(path.join(outputDir, 'netlify/functions')), []);
});

test('Round B preview ships only its pinned staff API and existing contact actions', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-hhl-staff-preview-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const outputDir = path.join(directory, 'output');
  const bindings = {
    ...options, lockedStaticDir: undefined, outputDir, repositorySource: true,
    previewOrigin: HHL_STAFF_PREVIEW_ORIGIN, hhlStaffPreview: true,
  };
  assert.throws(() => validateConfig({ ...bindings, previewOrigin: origin }), /approved preview origin/);
  assert.throws(() => validateConfig({ ...bindings, workspaceFixture: true }), /approved preview origin/);
  assert.throws(() => validateConfig({ ...bindings, repositorySource: false, lockedStaticDir: options.lockedStaticDir }), /repository source/);
  const evidence = buildPreview(bindings);
  const read = name => fs.readFileSync(path.join(outputDir, name), 'utf8');
  assert.equal(evidence.fixture_only, false);
  assert.deepEqual(evidence.routes, ['/api/health-hope-live/staff']);
  assert.deepEqual(fs.readdirSync(path.join(outputDir, 'netlify/functions')), ['hhl-staff-preview.mjs']);
  assert.equal(read('netlify/lib/hhl-round-b-preview-handler.mjs'), fs.readFileSync(path.join(repo, 'scripts/hhl-round-b-preview-handler.mjs'), 'utf8'));
  const { config, default: handler } = await import(pathToFileURL(path.join(outputDir, 'netlify/functions/hhl-staff-preview.mjs')));
  assert.deepEqual(config, { path: '/api/health-hope-live/staff' });
  assert.equal(typeof handler, 'function');
  assert.match(read('public/portal/index.html'), /portal-messaging\.js/);
  assert.match(read('public/portal/index.html'), /portal-messaging\.css/);
  assert.ok(read('public/portal/portal-messaging.js'));
  assert.ok(read('public/portal/portal-messaging.css'));
  assert.ok(read('public/_headers').includes("connect-src 'self' " + PREVIEW_SUPABASE_URL));
  assert.doesNotMatch(read('public/runtime-config.js'), /voalfpxiyznnqfcqcymd|"affiliateOfficeEnabled":true/);
});

async function exercisePreview(t, source) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'office-preview-actual-source-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const outputDir = path.join(root, 'output');
  const { lockedStaticDir } = source;
  const originalPortal = lockedStaticDir && fs.readFileSync(path.join(lockedStaticDir, 'portal/portal.js'));
  const evidence = buildPreview({ ...options, ...source, outputDir });
  const read = name => fs.readFileSync(path.join(outputDir, name), 'utf8');
  const html = read('public/portal/index.html');

  await t.test('output preserves the source closure and honest hash evidence without broader scripts/routes', () => {
    assert.equal(evidence.hosted_acceptance, false);
    assert.equal(evidence.fixture_only, true);
    if (lockedStaticDir) {
      assert.equal(evidence.source, 'verified_locked_static_with_overlays');
      assert.equal(evidence.locked_deploy_id, '6b08f18e7db6bef5873e5d1e');
      assert.equal(evidence.source_verification.status, 'verified');
      assert.deepEqual(fs.readFileSync(path.join(lockedStaticDir, 'portal/portal.js')), originalPortal);
    } else {
      assert.equal(evidence.source, 'repository');
      assert.equal(evidence.locked_deploy_id, null);
      assert.equal(evidence.source_verification, null);
    }
    assert.deepEqual(fs.readFileSync(path.join(outputDir, 'netlify/lib/affiliate-office-core.mjs')), fs.readFileSync(path.join(repo, 'netlify/functions/affiliate-friday-office.mjs')));
    const previewHandler = evidence.files.find(row => row.path === 'netlify/lib/office-preview-handler.mjs');
    assert.equal(previewHandler.source_kind, 'preview_only');
    assert.equal(previewHandler.source_sha256, digest(fs.readFileSync(path.join(repo, previewHandler.source_path))));
    for (const file of evidence.files) assert.equal(digest(fs.readFileSync(path.join(outputDir, file.path))), file.output_sha256);
    const repositoryKind = lockedStaticDir ? 'repo_overlay' : 'repository';
    for (const file of [...OFFICE_FILES, 'portal/index.html', 'portal/portal.js', 'portal/portal-staff-access.js',
      'portal/portal-shell.js', 'portal/portal-shell.css', 'portal/portal-polish.css', 'portal/health-hope-live.html',
      'portal/health-hope-live.js', 'portal/health-hope-live.css']) {
      const record = evidence.files.find(row => row.path === 'public/' + file);
      assert.equal(record.source_kind, repositoryKind);
      assert.equal(record.source_sha256, digest(fs.readFileSync(path.join(repo, file))));
      assert.equal(Boolean(record.baseline_sha256), Boolean(lockedStaticDir));
    }
    for (const file of ['portal/portal-dashboard-switcher.css', 'portal/portal-dashboard-switcher.js', 'portal/affiliate-office/shell.css']) {
      const record = evidence.files.find(row => row.path === 'public/' + file);
      assert.equal(record.source_kind, lockedStaticDir ? 'repo_addition' : 'repository');
      assert.equal(record.source_sha256, digest(fs.readFileSync(path.join(repo, file))));
      assert.ok(html.includes('/' + file));
    }
    const nda = evidence.files.find(row => row.path === 'public/portal/portal-staff-onboarding.js');
    assert.equal(nda.source_kind, repositoryKind);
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
    assert.equal(read('public/_redirects'), '/ /portal/ 302\n/portal/health-hope-live /portal/health-hope-live.html 200\n');
    assert.match(read('public/portal/health-hope-live.html'), /id="hhl-dashboard-switcher"/);
    for (const name of ['portal/health-hope-live.js', 'portal/health-hope-live.css', 'css/health-hope-live.css']) {
      assert.ok(evidence.files.some(file => file.path === 'public/' + name));
    }
    assert.equal(fs.existsSync(path.join(outputDir, 'netlify/functions/health-hope-live.mjs')), false);
    for (const name of ['runtime-config.js', 'portal/portal.js', 'portal/portal-mfa.js', 'portal/affiliate-office/affiliate-api-transport.mjs']) {
      assert.doesNotMatch(read('public/' + name), /voalfpxiyznnqfcqcymd|https:\/\/revitalizedacademy\.com|09WCwErmz_KpKsI7AtlHyg_SQtHWmZd/);
    }
  });

  await t.test('the staff portal renders the Advocate shell with every existing menu and account control', () => {
    const dom = new JSDOM(html, { url: origin + '/portal/', runScripts: 'outside-only' });
    try {
      const win = dom.window;
      const doc = win.document;
      win.scrollTo = () => {};
      win.requestAnimationFrame = () => {};
      win.eval(read('public/portal/portal-shell.js'));

      const shell = doc.querySelector('#portal-view.office-shell');
      assert.ok(shell);
      const sidebar = shell.querySelector('aside.office-sidebar');
      const header = shell.querySelector('header.office-topbar.office-dashboard-header');
      assert.ok(sidebar);
      assert.ok(header.querySelector('.office-heading'));
      for (const id of ['staff-name', 'staff-role', 'staff-dashboard-switcher', 'logout-button']) {
        assert.ok(header.querySelector('.topbar-actions #' + id), id);
      }
      const switcher = header.querySelector('#staff-dashboard-switcher[data-dashboard-switcher]');
      assert.ok(switcher);
      assert.ok(shell.querySelector('.office-main #portal-workspace-entries'));

      const nav = sidebar.querySelector('nav.office-nav');
      const label = button => (button.querySelector('.ra-nav-text') || button).textContent.trim();
      const main = [...nav.querySelectorAll('button[data-workspace]:not([data-target])')];
      assert.deepEqual(main.map(button => [button.dataset.workspace, label(button)]), [
        ['dashboard', 'Dashboard'], ['people', 'People'], ['journey', 'Journey'], ['coaching', 'Coaching'],
        ['calendar', 'Calendar'], ['messages', 'Messages'], ['programs', 'Programs'],
        ['content-library', 'Content Library'], ['community', 'Community'],
        ['billing', 'Billing & Agreements'], ['team', 'Team'], ['reports', 'Reports'],
      ]);
      assert.deepEqual([...nav.querySelectorAll('.ra-subnav button')].map(button => [button.dataset.workspace, label(button), button.dataset.target]), [
        ['people', 'Directory', '.contacts-panel'], ['people', 'Vitality Assessments', '#vitality-assessments-panel'],
        ['people', 'Referrals', '#referral-admin-panel'], ['people', 'Family Requests', '#family-requests-panel'],
        ['journey', 'Pipeline', '.journey-pipeline-panel'], ['coaching', 'My Clients', '#my-clients-panel'],
        ['coaching', 'Work Desk', '.work-desk-panel'],
        ['coaching', 'Coach Companion', '.companion-panel'], ['calendar', 'Team Calendar', '#team-calendar-panel'],
        ['messages', 'Coach Inbox', '.staff-inbox-panel'], ['programs', 'Program Catalog', '#program-catalog-panel'],
        ['programs', 'Access Rules', '#program-access-panel'],
        ['programs', 'ReFuel', '.refuel-admin-panel'], ['community', 'Announcements', '.community-admin-panel'],
        ['billing', 'Billing', '#billing-operations-panel'], ['billing', 'Agreements', '#agreement-library-panel'],
        ['team', 'Permissions', '#staff-access-panel'], ['team', 'Workload', '#team-workload-panel'],
        ['reports', 'Executive Pulse', '.executive-pulse-panel'],
      ]);
      assert.deepEqual([...nav.querySelectorAll('[data-workspace="content-library"][data-target="#program-content-panel"]')].map(label), [
        'Nutrition', 'Foods', 'Recipes', 'Meal Plans', 'Fitness', 'Exercises', 'Workouts', 'Fitness Programs',
      ]);
      assert.deepEqual([...sidebar.querySelectorAll('.nav-caption')].map(heading => heading.textContent.trim()), [
        'Operations', 'Reusable Content',
      ]);
      main.find(button => button.dataset.workspace === 'content-library').click();
      assert.equal(win.location.hash, '#content-library');
      assert.deepEqual([...nav.querySelectorAll('.ra-nav-item.active')].map(label), ['Content Library']);
      const library = doc.getElementById('program-content-panel');
      assert.equal(library.classList.contains('ra-workspace-hidden'), false);
      assert.equal(doc.getElementById('program-catalog-panel').classList.contains('ra-workspace-hidden'), true);
      assert.equal(library.querySelector('[data-program-content].active').textContent, 'Courses');
      assert.ok(library.querySelector('#companion-manage-knowledge.permission-hidden'));
      assert.equal(doc.querySelector('.companion-panel #companion-manage-knowledge'), null);

      for (const [hash, expected] of [['#programs', '#programs'], ['#program-content-panel', '#content-library']]) {
        const bookmarked = new JSDOM(html, { url: origin + '/portal/' + hash, runScripts: 'outside-only' });
        try {
          const bookmark = bookmarked.window;
          bookmark.scrollTo = () => {};
          bookmark.eval(read('public/portal/portal-shell.js'));
          assert.equal(bookmark.location.hash, expected);
          assert.equal(bookmark.document.getElementById('program-content-panel').classList.contains('ra-workspace-hidden'), false);
        } finally { bookmarked.window.close(); }
      }

      const account = [...sidebar.querySelectorAll('button')].find(button => label(button) === 'Account & Settings');
      assert.ok(account);
      account.click();
      assert.equal(doc.getElementById('account-modal').getAttribute('aria-hidden'), 'false');

      main.find(button => button.dataset.workspace === 'people').click();
      assert.equal(win.location.hash, '#people');
      win.eval(read('public/portal/portal-dashboard-switcher.js'));
      win.RVA_DASHBOARD_SWITCHER.mount(switcher, { current: 'account', staffRole: 'owner', healthHope: true, advocate: true });
      assert.deepEqual([...switcher.querySelectorAll('[data-dashboard]')].map(item => item.dataset.dashboard), [
        'account', 'health-hope-live', 'advocate',
      ]);
      switcher.querySelector('[data-dashboard="account"]').click();
      assert.equal(win.location.hash, '#dashboard');
    } finally { dom.window.close(); }
  });

  await t.test('Health & Hope Live places each existing workflow in the Advocate shell', () => {
    const hhl = read('public/portal/health-hope-live.html');
    const script = read('public/portal/health-hope-live.js');
    const dom = new JSDOM(hhl, { url: origin + '/portal/health-hope-live' });
    try {
      const doc = dom.window.document;
      const shell = doc.querySelector('.office-shell');
      assert.ok(shell);
      assert.ok(doc.querySelector('link[href^="/portal/affiliate-office/office.css"]'));
      assert.match(read('public/portal/affiliate-office/office.css'), /@import "\.\/shell\.css"/);
      const sidebar = shell.querySelector('aside.office-sidebar');
      const header = shell.querySelector('header.office-topbar.office-dashboard-header');
      assert.ok(header.querySelector('.office-heading'));
      assert.ok(header.querySelector('.topbar-actions #hhl-dashboard-switcher[data-dashboard-switcher]'));
      assert.ok(shell.querySelector('main.office-main#hhl-staff-main'));
      assert.deepEqual([...sidebar.querySelectorAll('.nav-caption')].map(heading => heading.textContent.trim()), [
        'Event Operations', 'Participation', 'Attendance & Identity',
      ]);
      const destinations = [...sidebar.querySelectorAll('nav.office-nav a[data-hhl-page]')];
      assert.deepEqual(destinations.map(link => [link.dataset.hhlPage, link.textContent.trim()]), [
        ['event-operations', 'Event Operations'], ['retention', 'Retention & Provider Cleanup'],
        ['thursday-drafts', 'Thursday Drafts'], ['scheduling', 'Scheduling'], ['release-controls', 'Release Controls'],
        ['master-registrants', 'Master Registrants'], ['next-session-registrants', 'Next Session Registrants'],
        ['registered-guests', 'Registered Guests'], ['verified-attendance', 'Verified Attendance'], ['review-queue', 'Review Queue'],
      ]);
      for (const link of destinations) {
        const page = link.dataset.hhlPage;
        assert.equal(link.hash, '#' + page);
        assert.ok(shell.querySelector(`main [data-hhl-view~="${page}"]`), page + ' has a view');
      }
      for (const id of ['hhl-portal-link', 'hhl-staff-logout', 'hhl-sign-in', 'hhl-staff-workspace', 'hhl-staff-management',
        'hhl-staff-status', 'hhl-staff-refresh', 'hhl-review-count', 'hhl-acceptance-panel', 'hhl-acceptance-case',
        'hhl-privacy-refresh', 'hhl-privacy-queue', 'hhl-meeting-setup', 'hhl-weekly-form', 'hhl-session-form',
        'hhl-settings-form', 'hhl-load-reviews', 'hhl-reviews', 'hhl-staff-sessions', 'hhl-people-search',
        'hhl-master-registrants', 'hhl-master-summary', 'hhl-master-more',
        'hhl-next-registrants', 'hhl-next-summary', 'hhl-next-session-date',
        'hhl-people-query', 'hhl-staff-people', 'hhl-history-panel', 'hhl-staff-history', 'hhl-private-join', 'hhl-history-close']) {
        assert.equal(doc.querySelectorAll('#' + id).length, 1, id);
        assert.ok(script.includes("'" + id + "'"), id + ' is referenced by the event client');
      }
      for (const action of ['overview', 'registrants', 'history', 'join-info', 'register', 'prepare-weekly', 'session-save', 'settings',
        'zoom-validate', 'review-list', 'bind-instance', 'identity-resolve', 'attendance-resolve', 'attendance-status',
        'manual-attendance', 'guest-stage', 'withdraw-consent', 'privacy-overview', 'privacy-provider-manifest',
        'privacy-provider-attest', 'privacy-open', 'privacy-export', 'privacy-delete']) {
        assert.ok(script.includes("'" + action + "'"), action + ' remains in the event client');
      }
    } finally { dom.window.close(); }
  });

  await t.test('built Portal and Office use Advocate for visible and accessible names', async () => {
    const dom = new JSDOM(html, { url: origin + '/portal/', runScripts: 'outside-only' });
    const { document } = dom.window;
    const oldCopy = /\baffiliate\b/i;
    function assertNoOldCopy() {
      assert.doesNotMatch(document.title, oldCopy);
      assert.doesNotMatch(document.body.textContent, oldCopy);
      for (const element of document.querySelectorAll('[aria-label], [alt], [title], [placeholder]')) {
        for (const name of ['aria-label', 'alt', 'title', 'placeholder']) {
          assert.doesNotMatch(element.getAttribute(name) || '', oldCopy);
        }
      }
    }
    try {
      dom.window.eval(read('public/portal/portal-dashboard-switcher.js'));
      const switcher = document.querySelector('[data-dashboard-switcher]');
      dom.window.RVA_DASHBOARD_SWITCHER.mount(switcher, { current: 'account', account: true, advocate: true });
      assert.equal(switcher.querySelector('[data-dashboard="advocate"]').textContent.trim(), 'Advocate Office');
      assertNoOldCopy();
      const importBuilt = file => import(pathToFileURL(path.join(outputDir, 'public/portal/affiliate-office', file)));
      const { createOffice } = await importBuilt('app.mjs');
      const { PAGE_DEFINITIONS } = await importBuilt('pages.mjs');
      const mount = document.getElementById('advocate-workspace');
      const office = createOffice(document, dom.window, { root: mount });
      try {
        assert.equal(mount.querySelector('.role-pill').textContent, 'Advocate');
        assert.equal(mount.querySelector('.office-heading strong').textContent, 'Advocate Office');
        assert.equal(mount.querySelector('h1').textContent, 'Your Advocate Dashboard');
        assert.equal(mount.querySelector('.nav-caption').textContent, 'ADVOCATE OPERATIONS');
        for (const { id } of PAGE_DEFINITIONS) {
          office.navigate(id, { hash: false, focus: false });
          assertNoOldCopy();
        }
        office.setIdentity({ ...office.model.identity, active: false });
        assertNoOldCopy();
      } finally { office.destroy(); }
      for (const name of ['app.mjs', 'pages.mjs', 'hhl-adapter.mjs', 'model.mjs', 'live-office.mjs']) {
        assert.doesNotMatch(read('public/portal/affiliate-office/' + name), /\bAffiliate\b/);
      }
    } finally { dom.window.close(); }
  });

  await t.test('preview configuration keeps explicit workspace URLs and rejects other hosts before setting configuration', () => {
    for (const [url, expectedWorkspace] of [
      [origin + '/portal/', null], [origin + '/portal/?workspace=affiliate&test=1#dashboard', 'affiliate'],
    ]) {
      const dom = new JSDOM('', { url, runScripts: 'outside-only' });
      try {
        dom.window.eval(read('public/runtime-config.js'));
        assert.equal(dom.window.location.href, url);
        assert.equal(new URL(dom.window.location.href).searchParams.get('workspace'), expectedWorkspace);
      } finally { dom.window.close(); }
    }
    const dom = new JSDOM('', { url: 'https://revitalizedacademy.com/portal/', runScripts: 'outside-only' });
    try {
      assert.throws(() => dom.window.eval(read('public/runtime-config.js')), /Preview origin mismatch/);
      assert.equal(dom.window.RVA_PUBLIC_CONFIG, undefined);
    } finally { dom.window.close(); }
  });

  await t.test('shared Auth preserves the Portal entry and boots signed-out with its MFA fetch fence', async () => {
    const dom = new JSDOM(html, { url: origin + '/portal/?test=1#dashboard', runScripts: 'outside-only' });
    try {
      const win = dom.window;
      let clientOptions, creates = 0, sessions = 0;
      win.fetch = async () => { throw Error('Unexpected network request in signed-out test'); };
      win.scrollTo = () => {};
      win.Request = Request;
      const client = {
        from(relation) {
          assert.equal(relation, 'my_staff_permissions_view');
          return { select: async () => ({ data: [], error: null }) };
        },
        auth: {
          getSession: async () => { sessions++; return { data: { session: null }, error: null }; },
          getUser: async () => ({ data: { user: null }, error: null }),
          onAuthStateChange: callback => {
            queueMicrotask(() => callback('INITIAL_SESSION', null));
            return { data: { subscription: { unsubscribe() {} } } };
          },
        },
      };
      win.supabase = { createClient: (url, key, config) => {
        creates++; assert.equal(url, PREVIEW_SUPABASE_URL); assert.equal(key, publicKey); clientOptions = config; return client;
      } };
      for (const script of win.document.scripts) {
        const url = new URL(script.src);
        if (url.origin === origin) win.eval(read('public' + url.pathname));
      }
      await new Promise(resolve => setTimeout(resolve, 25));
      assert.equal(creates, 1, 'the recovered shared Auth client is the sole client');
      assert.equal(win.RA_PORTAL.authClient, client);
      assert.equal(clientOptions.global.fetch, win.RA_MFA.requestFetch);
      assert.equal(clientOptions.auth.persistSession, true);
      assert.equal(win.RA_PORTAL.mfaTransportBound, true);
      assert.equal(win.RVA_ENV.environment, 'staging');
      assert.equal(win.RVA_ENV.appOrigin, origin);
      assert.equal(new URL(win.location.href).searchParams.get('workspace'), null);
      assert.equal(new URL(win.location.href).searchParams.get('test'), '1');
      assert.equal(win.location.hash, '#dashboard');
      assert.ok(sessions > 0);
      assert.equal(win.document.getElementById('login-card').classList.contains('hidden'), false);
      assert.equal(win.document.getElementById('advocate-workspace').classList.contains('hidden'), true);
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
      if (url.pathname === '/rest/v1/rpc/get_my_staff_access') return Response.json([]);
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
    assert.deepEqual(calls, ['/auth/v1/user', '/rest/v1/rpc/affiliate_friday_operation', '/rest/v1/rpc/get_my_staff_access']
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

  if (lockedStaticDir) {
    // A second full verification proves the builder left the archive untouched.
    const verified = JSON.parse(execFileSync('python3', [path.join(repo, 'scripts/recover-locked-deploy.py'), '--verify-dir', lockedStaticDir], { encoding: 'utf8' }));
    assert.equal(verified.status, 'verified');
  }
}

test('repository Portal, NDA and Office compose into an isolated preview', t => exercisePreview(t, {
  lockedStaticDir: undefined, repositorySource: true,
}));

test('verified recovered Portal, NDA and Office compose into an isolated preview', {
  skip: !process.env.RVA_LOCKED_STATIC_DIR && 'Set RVA_LOCKED_STATIC_DIR to the complete verified locked deployment',
}, t => exercisePreview(t, { lockedStaticDir: process.env.RVA_LOCKED_STATIC_DIR }));

test('Round B preview only forwards staff read commands to the isolated project', async () => {
  const {createHhlStaffPreview} = await import('../scripts/hhl-round-b-preview-handler.mjs');
  const origin = 'https://deploy-preview-275--revitalizedacademy.netlify.app';
  const project = PREVIEW_SUPABASE_URL;
  const context = {deploy: {context: 'deploy-preview'}, site: {id: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'}};
  const bearer = 'Bearer ' + token();
  const calls = [];
  let providerReply = () => Response.json({people: []});
  const run = createHhlStaffPreview({origin, project, publicKey, fetcher: (url, init) => {
    calls.push({url, input: JSON.parse(init.body), authorization: init.headers.Authorization, key: init.headers.apikey});
    return providerReply();
  }});
  const request = (action, data = {}, authorization = bearer) => new Request(origin + '/api/health-hope-live/staff', {
    method: 'POST', headers: {Origin: origin, 'Content-Type': 'application/json', Authorization: authorization},
    body: JSON.stringify({action, data}),
  });

  assert.throws(() => createHhlStaffPreview({origin, project: 'https://other.example.invalid', publicKey}));
  assert.equal((await run(request('registrants'), { ...context, deploy: {context: 'production'} })).status, 404);
  assert.equal((await run(request('registrants', {}, ''), context)).status, 401);
  assert.equal((await run(request('session-save'), context)).status, 404);
  assert.deepEqual(calls, []);

  const result = await run(request('registrants', {offset: 100}), context);
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await result.json(), {people: []});
  assert.deepEqual(calls.shift(), {
    url: project + '/rest/v1/rpc/hhl_staff_registrants', input: {p_data: {offset: 100}},
    authorization: bearer, key: publicKey,
  });

  providerReply = () => Response.json({code: '42501', message: 'private details'}, {status: 400});
  const denied = await run(request('overview'), context);
  assert.equal(denied.status, 403);
  assert.deepEqual(await denied.json(), {error: 'event_access_denied'});
  assert.deepEqual(calls.shift(), {
    url: project + '/rest/v1/rpc/hhl_staff_command', input: {p_action: 'overview', p_data: {}},
    authorization: bearer, key: publicKey,
  });
});
