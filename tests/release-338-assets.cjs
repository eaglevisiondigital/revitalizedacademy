'use strict';
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');
const { prepare, reviewedPaths } = require('../scripts/prepare-release-338.cjs');
const release = require('../config/release-338-public-files.json');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const digest = (data, algorithm = 'sha256') => createHash(algorithm).update(data).digest('hex');

function temporary(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'release-338-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  return folder;
}

test('invoice actions resolve to private Netlify handlers and the portal ships only browser modules', () => {
  const manifest = read('netlify.toml');
  assert.match(manifest, /\[functions\]\s+directory = "netlify\/functions"\s+node_bundler = "esbuild"/);
  assert.match(manifest, /\[context\.deploy-preview\.functions\]\s+directory = "scripts\/staging\/library-preview\/empty"/);
  const paths = reviewedPaths();
  for (const file of ['portal/portal-invoices.js', 'portal/portal-client-lifecycle.js', 'portal/portal-permissions.js', 'portal/portal-enrollment-adjustments.js']) {
    assert.ok(paths.includes(file), file);
    assert.ok(require('../config/public-files.json').includes(file), file);
  }
  assert.ok(!paths.some(file => /^(?:netlify|supabase)\//.test(file)));
  // Import the actual handler graph without invoking any providers or workers.
  const api = require('../netlify/functions/payments.mts');
  const worker = require('../netlify/functions/payment-worker.mts');
  const webhook = require('../netlify/functions/nmi-payment-webhook.mts');
  for (const entry of [api, worker, webhook]) assert.equal(typeof entry.default, 'function');
  assert.equal(webhook.config.path, '/api/payments/nmi-webhook');
  const calls = new Set([...read('portal/portal-invoices.js').matchAll(/['"](staff-[a-z-]+)['"]/g)].map(m => m[1]));
  for (const action of ['staff-invoice-create', 'staff-invoice-list', 'staff-invoice-send']) assert.ok(calls.has(action), action);
  for (const action of calls) assert.ok(api.config.path.includes('/api/payments/' + action), action);
});

test('the allowlist covers the original 84 changed static assets, with Option B counted separately', () => {
  const nutrition = [
    ...release.meal_capture, ...(release.nutrition_logging || []), ...(release.advisor_nutrition || []),
  ];
  const all = reviewedPaths();
  for (const file of nutrition) {
    assert.ok(all.includes(file));
    assert.ok(fs.lstatSync(path.join(root, file)).isFile(), file);
  }
  assert.equal(all.length, new Set(all).size);
  assert.deepEqual(release.member_progress, ['member/progress/progress.js']);
  assert.deepEqual(all.slice(-1), release.member_progress);
  assert.deepEqual(release.local_day, ['member/navigation/local-day.js', 'member/challenges/index.html']);
  for (const file of release.local_day) assert.ok(all.includes(file));
  for (const file of release.fitness_journal) {
    assert.ok(all.includes(file), file);
    assert.ok(require('../config/public-files.json').includes(file), file);
    assert.ok(fs.lstatSync(path.join(root, file)).isFile(), file);
  }
  assert.deepEqual(release.advocate_assignment, ['portal/portal-referrals.js', 'portal/portal-referrals.css']);
  for (const file of release.advocate_assignment) {
    assert.ok(all.includes(file));
    assert.ok(require('../config/public-files.json').includes(file));
  }
  assert.deepEqual(release.test_account_marker, ['portal/portal-people.css']);
  assert.ok(all.includes('portal/portal-people.css'));
  const separate = new Set([...release.test_account_marker, ...release.fitness_journal, ...nutrition, ...release.local_day, ...release.advocate_assignment]);
  const paths = all.slice(0, -1).filter(file => !separate.has(file));
  const head = '8359afb6a3518ff0c65d0e41e9eb84603cdeb4c4';
  const main = 'dfc919235522376805c90b6cbee633c2b5dfd308';
  // CI checks out full history. An exported tree can use the independent path digest.
  if (spawnSync('git', ['cat-file', '-e', head], { cwd: root }).status === 0) {
    const expected = execFileSync('git', ['diff', '--name-only', main, head, '--',
      'assets', 'css', 'health-hope-live.html', 'js', 'member', 'portal'], { cwd: root, encoding: 'utf8' });
    assert.deepEqual(release.review_338, expected.trim().split('\n'));
  }
  assert.equal(digest(release.review_338.join('\n')), 'd2c15093def5d6bf2cea787c768fe8c9eef1ef0f48d5bbca732612cf857c8953');
  const prior = new Set(require('../config/locked-deploy-6b12a2469d7be62c85611dff.json').files.map(f => f.path));
  assert.equal(release.review_338.filter(file => !prior.has(file)).length, 58);
  assert.deepEqual(release.coaching_checkout, ['pay/coaching/index.html', 'pay/coaching/membership.js']);
  assert.deepEqual(all.filter(file => file.startsWith('pay/coaching/')), release.coaching_checkout);
  assert.deepEqual(all.filter(file => file.includes('invoice')), ['portal/portal-invoices.js']);
  assert.deepEqual(release.program_library, ['client-program-library.css', 'index.html', 'route.js'].map(x => 'member/program-library/' + x));
  assert.deepEqual(release.nmi_only, [
    'journey/index.html', 'journey/journey107.js', 'js/environment.js',
    'member/billing.js', 'member/member110.js', 'pay/index.html', 'pay/payment.js',
    'portal/portal-billing.js', 'portal/portal-client-billing.js',
    'portal/portal-overrides.js', 'portal/portal-payment-requests.js',
  ]);
  assert.deepEqual(release.copy_corrections, ['js/health-profile91-data-2.js']);
  assert.ok(paths.includes('member/community/board.css'));
  assert.deepEqual(release.member_recovery, ['portal/portal-member-recovery.js', 'member/password-reset.html']);
  assert.deepEqual(release.homepage_hero, ['index.html', 'css/hero54.css', 'css/header-glass.css', 'js/app.js']);
  for (const file of release.homepage_hero) assert.ok(paths.includes(file), file);
  assert.deepEqual(release.enrollment_entry, ['portal/portal-permissions.js', 'portal/portal-enrollment-adjustments.js']);
  assert.ok(paths.includes('portal/portal-permissions.js'));
  assert.equal(new Set(paths).size, 84 + 3 + 11 + 1 + 12 + 5 + 1 + 5 + 2 + 4 + 8 + 4 + 2 + 8 + 5 + 4 + 5 + 2 + 1 + 4 + 1 + 1 + release.personal_wins.length + release.vitality_referral.length + release.enrollment_entry.length);
  for (const file of release.foundations_pricing) {
    assert.ok(require('../config/public-files.json').includes(file), file);
    assert.ok(paths.includes(file), file);
  }
  const bridge = 'js/enrollment83-bridge.js';
  const pinned = require('../config/release-338-inventory.json').find(([file]) => file === bridge);
  assert.equal(digest(read(bridge), 'sha1'), pinned[2], 'Preserve the published selector behavior');
  for (const file of ['member/intake/questions.js', ...release.copy_corrections]) {
    assert.match(read(file), /Timing, energy, motivation/);
    assert.doesNotMatch(read(file), /Time[i]ng/i);
  }
  assert.deepEqual(Object.keys(release.preserve).sort(), [...require('../scripts/release-338-portal.cjs').keys()].sort());
  for (const file of all) assert.ok(fs.lstatSync(path.join(root, file)).isFile(), file);
});

test('#411 covers the public changes once and keeps the isolated lesson and Wins previews out', () => {
  const paths = new Set(reviewedPaths());
  const staging = require('../config/public-files.json');
  for (const file of release.audit_411) {
    assert.ok(staging.includes(file), file);
    assert.ok(paths.has(file), file);
  }
  assert.ok(![...paths].some(file => /^(member\/courses\/lesson|previews)\//.test(file)));
  // Compare the application changes before this manifest update when history is available.
  const base = '594961530bc23e0707ddcf1d0bc3365564e81586';
  const head = '9c832ff88d98583be9890cacc45e1531ad11839c';
  if ([base, head].every(ref => spawnSync('git', ['cat-file', '-e', ref], { cwd: root }).status === 0)) {
    const changed = execFileSync('git', ['diff', '--name-only', base, head, '--',
      'css', 'enrollment-thank-you.html', 'health-profile.html', 'js', 'member', 'portal',
      ':(exclude)member/courses/lesson/'], { cwd: root, encoding: 'utf8' }).trim().split('\n');
    assert.equal(changed.length, 28);
    for (const file of changed) assert.ok(paths.has(file), file);
    for (const file of release.audit_411) assert.ok(changed.includes(file), file);
  }
});

test('the release replaces the locked Community readers, composer and manager together', () => {
  const paths = new Set(reviewedPaths());
  for (const file of [
    'member/community/index.html', 'member/community/page.mjs',
    'member/community/feed-groups.mjs', 'member/community/actions.mjs',
    'portal/portal-community.js',
  ]) assert.ok(paths.has(file), file);
  // Keep the published feed typography, button sizes and colors.
  assert.equal(paths.has('portal/portal-community.css'), false);
});

test('Workouts replaces the four locked files together and staging includes the player and Progress', () => {
  const expected = [
    'member/workouts/index.html', 'member/workouts/route.js',
    'member/workouts/client-workouts.js', 'member/workouts/client-workouts.css',
  ];
  const staging = require('../config/public-files.json');
  const locked = new Set(require('../config/release-338-inventory.json').map(([file]) => file));
  assert.deepEqual(release.member_workouts, expected);
  assert.deepEqual(reviewedPaths().filter(file => file.startsWith('member/workouts/')), [
    ...expected, 'member/workouts/fitness.js', 'member/workouts/fitness.css',
    'member/workouts/journal.js', 'member/workouts/journal.css', ...release.workout_demos,
  ]);
  assert.equal(release.workout_demos.length, 5);
  for (const file of release.workout_demos) {
    assert.ok(staging.includes(file));
    assert.equal(fs.readFileSync(path.join(root, file)).toString('ascii', 4, 8), 'ftyp');
  }
  for (const file of expected) assert.ok(locked.has(file), file);
  for (const page of ['member/workouts/index.html', 'member/progress/index.html']) {
    assert.ok(staging.includes(page), page);
    const { window } = new JSDOM(read(page), { url: 'https://example.invalid/' + page });
    const files = [...window.document.querySelectorAll('script[src],link[rel="stylesheet"]')]
      .map(element => new URL(element.src || element.href))
      .filter(url => url.origin === window.location.origin && url.pathname !== '/runtime-config.js')
      .map(url => url.pathname.slice(1));
    for (const file of files) assert.ok(staging.includes(file), file);
    if (page === expected[0]) {
      assert.deepEqual(files.filter(file => file.startsWith('member/workouts/')), [
        'member/workouts/client-workouts.css', 'member/workouts/fitness.css', 'member/workouts/journal.css',
        'member/workouts/fitness.js', 'member/workouts/journal.js', 'member/workouts/client-workouts.js', 'member/workouts/route.js',
      ]);
    }
    window.close();
  }
});

test('Biometrics, My Program progress and weekly coach review ship together', () => {
  const paths = new Set(reviewedPaths());
  for (const file of [
    'member/app/index.html', 'member/navigation/member-dock.js', 'member/progress/biometrics.css',
    'member/progress/index.html', 'member/progress/page.js', 'member/progress/progress.js',
    'member/progress/weekly-checkin.css', 'portal/index.html', 'portal/portal-coaching.js', 'portal/portal-coaching.css',
  ]) assert.ok(paths.has(file), file);
  const locked = require('../config/release-338-inventory.json');
  for (const file of ['member/progress/page.css', 'member/progress/progress.css']) {
    assert.equal(digest(read(file), 'sha1'), locked.find(([name]) => name === file)[2], file);
  }
});

test('personal win assets ship once with each host and the original community feed', () => {
  const paths = reviewedPaths();
  const staging = require('../config/public-files.json');
  assert.deepEqual(release.personal_wins, ['js/personal-wins.js', 'css/personal-wins.css']);
  for (const file of release.personal_wins) assert.equal(staging.filter(asset => asset === file).length, 1);
  for (const file of [...release.personal_wins,
    'member/app/index.html', 'member/app/client-shell.js', 'member/app/dashboard-view.js',
    'member/coaching/index.html', 'member/coaching/coaching.js', 'member/community/index.html',
    'member/community/page.mjs', 'portal/index.html', 'portal/portal-coaching.js',
  ]) assert.equal(paths.filter(asset => asset === file).length, 1, file);
});

test('a stale directory or a symlink cannot be used in place of the pinned deploy', t => {
  const parent = temporary(t);
  const source = path.join(parent, 'stale');
  const output = path.join(parent, 'out');
  fs.mkdirSync(source);
  fs.writeFileSync(path.join(source, 'index.html'), 'stale');
  assert.throws(() => prepare({ source, output }), /inventory differs/);
  fs.symlinkSync(path.join(source, 'index.html'), path.join(source, 'link.html'));
  assert.throws(() => prepare({ source, output }), /Unsafe static asset/);
  assert.equal(fs.existsSync(output), false);
});

test('full builder writes the review overlay, keeps locked sections and all unrelated files, and rejects drift', async t => {
  // Exercise the unmodified entry point against a small, locally pinned snapshot.
  // The actual 719-file Netlify inventory is verified by the separate overlay run.
  const dir = temporary(t);
  const locked = path.join(dir, 'locked');
  const config = structuredClone(release);
  const all = reviewedPaths();
  for (const file of [...all, 'scripts/build-production-vitality.cjs', 'scripts/prepare-release-338.cjs',
    'scripts/release-338-portal.cjs', 'scripts/restore-public-assets.cjs', 'scripts/profile-reminder.cjs']) {
    fs.mkdirSync(path.join(dir, path.dirname(file)), { recursive: true });
    fs.copyFileSync(path.join(root, file), path.join(dir, file));
  }
  // A locked-only footer proves the hero update preserves the rest of the deployed page.
  const expectedHomepage = read('index.html').replace('</footer>', '<!-- locked footer --></footer>');
  // The pinned portal keeps its own existing-link branch. Reproduce its
  // unpaid fallback independently of the new enrollmentPrice section.
  const lockedAction = `  // Only use a checkout supplied by the server
  function showPaymentAction(card,enrollment){
    const href=enrollment.payment_url;
    card.append(node('h3','Payment Required'));
    if(!href){
      card.append(node('p','Awaiting Payment. ReVitalized Academy will send you a payment link.'));
      return;
    }
    card.append(node('a','Pay Now'));
  }
`;
  const lockedRender = text => text.replace(
    "      if(foundationsPayment(card,enrollment))return card;",
    "      showPaymentAction(card,enrollment);return card;"
  );
  const inputs = {
    'member/password-reset.html': '<p>Older locked reset page</p>',
    'portal/affiliate-office/live-office.mjs': '// Previous five-contact page',
    'portal/portal-people.css': '/* Prior People styles */',
    'unrelated.html': 'unrelated locked bytes',
    'portal/portal-invoices.js': '// Locked fixed-price enrollment dialog',
    'index.html': expectedHomepage
      .replace('css/hero54.css?v=55', 'css/hero54.css?v=54')
      .replace(/<h1 id="hero54-title">.*?<\/h1>/, '<h1 id="hero54-title">Chronic Health<br>Struggles Don’t<br>Have to Define Your<br><span>Family’s Future</span></h1>')
      .replace('js/app.js?v=20261218-1', 'js/app.js?v=matrix-popups-20260909'),
    'member/onboarding/onboarding.js': '// Locked account and agreement logic\n' + lockedRender(read('member/onboarding/onboarding.js'))
      .replace(/  function enrollmentPrice\([\s\S]*?(?=  function renderEnrollment\()/,
        '  // The legacy context calls every tier monthly\n' + lockedAction),
    'portal/portal-client-foundation.js': read('portal/portal-client-foundation.js')
      .replace(/    const billing = window.RVAFoundationsPricing[\s\S]*?(?=    el\("client-assigned-coach"\))/,
        '    el("client-billing-summary").textContent = "old summary";\n'),
    'portal/portal-client-lifecycle.js': read('portal/portal-client-lifecycle.js')
      .replace(/    accountInvite.hidden=!canInviteSignedAccount\(\);[\s\S]*?(?=    renderOptions\(\);)/, '')
      .replace('  // Only the authenticated preview', '  // This action never unlocks the ordinary editor.\n  function clearReplacement(){}\n  // Only the authenticated preview')
      .replace(/  const retryEnrollment=[\s\S]*?(?=  function reset\(\))/, '')
      .replace(/  function requiresSchedule\([\s\S]*?(?=  function renderPlanDetail\(\))/, '')
      .replace(/  function externalRequest\([\s\S]*?(?=  async function previewExternal\(\))/, '')
      .replace(/  \/\/ Signed enrollment account invitation[\s\S]*?(?=  el\('lifecycle-prepare-agreement'\).addEventListener)/, '')
      .replace(/  function foundationsTerms\([\s\S]*?(?=  function planText\()/, '')
      .replace(/    const saved=state.enrollment_plan[\s\S]*?(?=\n    const payment=)/, '    const saved=state.enrollment_plan;')
      .replace('Plan:planName,Market:', "Plan:saved?.display_name||state.plan_code||'Not selected',Market:"),
    'portal/portal-agreements.js': read('portal/portal-agreements.js')
      .replace(/  let reader=null;[\s\S]*?(?=  function renderLibrary)/, '')
      .replace(/      addAgreementView.*\n/g, '')
      .replace('meta.textContent=instanceDetails(row);', 'meta.textContent=row.template_version;')
      .replace(/  function prefillFoundations\([\s\S]*?(?=  async function prefillClientContract\()/, '')
      .replace('if(prefillFoundations(intent))return;', 'const agreementBillingInterval=intent.offer_billing_interval_months;'),
    'journey/index.html': read('journey/index.html').replace('  <script defer src="/js/roadmap-copy.js?v=20261228"></script>\n', ''),
    'js/environment.js': read('js/environment.js'),
    'css/dashboard-splash.css': read('css/dashboard-splash.css'),
    'portal/portal.js': '// Locked staff session logic',
    'portal/portal-people.js': '// Locked CRM logic',
    'portal/index.html': read('portal/index.html')
      .replace(/<section id="enrollment-adjustments"[\s\S]*?<\/section>/, '')
      .replace(/<script defer src="portal-enrollment-adjustments\.js[^"]+"><\/script>/, '')
      .replace('  <script defer src="portal-member-recovery.js?v=1"></script>\n', '')
      .replace(/\/css\/review-standard\.css\?v=\d+/, '/portal/portal-coach-workspace.css?v=1')
      .replace('<section id="client-starting-score"', '<section id="coach-record-actions"')
      .replace('REFERRALS &amp; AMBASSADORS', 'REFERRALS &amp; ADVOCATES')
      .replace('portal-payment-requests.js?v=nmi-20261214', 'portal-payment-requests.js?v=locked')
      .replace('portal-coaching.css?v=weekly-20261217', 'portal-coaching.css?v=115')
      .replace('portal-coaching.js?v=weekly-20261228-wins-1', 'portal-coaching.js?v=locked')
      .replace(/^.*(?:id="coaching-wins"|personal-wins\.(?:js|css)).*$/gm, '')
      .replace('src="portal-health-mission.js?v=mission-content-20270102', 'src="/portal/portal-health-mission.js?v=1')
      .replace('portal.js?v=69bbafd9e1dcd7fb', 'portal.js?v=locked'),
    'portal/portal-programs.js': read('portal/portal-programs.js').replace('let courseBuilderModal=null;', 'let courseBuilderModal=null; function saveCourseLesson(){}'),
    'portal/portal-programs.css': '.course-builder-lesson-actions{display:flex}\n',
    'portal/portal-action-center.js': read('portal/portal-action-center.js'),
    'portal/portal-people-directory.js': `  // Existing CRM relation
  async function exportCsv(){
    const snapshot=Object.freeze({...currentConfiguration()});
    await client.rpc("log_people_export",snapshot);
  }
  function closeImport(){}`,
    'portal/portal-coaching.js': read('portal/portal-coaching.js')
      .replace('    loadHabitCheckins();\n    loadClientWins();\n    if (scrollToSessions)', '    if (scrollToSessions)')
      .replace('let access = null;', 'let loadedContactId = null; let loadRevision = 0; let access = null;')
      .replace('!portal.hasPermission("coaching.view")) return;', 'contact.id !== loadedContactId) return;'),
    'portal/portal-documents.js': '/* previous */',
    'portal/portal-member-messaging.js': '/* previous */',
  };
  const inventory = Object.keys(inputs).sort().map(file => {
    const bytes = Buffer.from(inputs[file]);
    fs.mkdirSync(path.dirname(path.join(locked, file)), { recursive: true });
    fs.writeFileSync(path.join(locked, file), bytes);
    if (config.preserve[file]) config.preserve[file] = digest(bytes);
    return [file, bytes.length, digest(bytes, 'sha1')];
  });
  config.static_files = inventory.length;
  config.inventory_sha256 = digest(JSON.stringify(inventory));
  fs.mkdirSync(path.join(dir, 'config'));
  fs.writeFileSync(path.join(dir, 'config/release-338-public-files.json'), JSON.stringify(config));
  const build = context => JSON.parse(execFileSync(process.execPath, ['scripts/build-production-vitality.cjs'], {
    cwd: dir, encoding: 'utf8', stdio: 'pipe', env: { ...process.env, CONTEXT: context, RVA_LOCKED_STATIC_DIR: locked },
  }));
  assert.throws(() => build('deploy-preview'), /not allowed in this deploy context/);
  const receipt = build('production');
  const published = path.join(dir, 'production-dist');
  const output = file => fs.readFileSync(path.join(published, file), 'utf8');
  assert.equal(receipt.production_ready, false);
  assert.deepEqual(receipt.packaged_files.sort(), [...all].sort());
  assert.equal(receipt.files, all.length + 1);
  assert.equal(output('js/vitality-resume.js'), read('js/vitality-resume.js'));
  await t.test('the packaged reset page replaces locked HTML and waits for Continue', t => {
    const file = 'member/password-reset.html';
    const bytes = fs.readFileSync(path.join(published, file));
    assert.deepEqual(bytes, fs.readFileSync(path.join(root, file)));
    const calls = [];
    const { window } = new JSDOM(bytes, {
      url: 'https://example.test/member/password-reset.html?token_hash=fixture',
      runScripts: 'dangerously',
      beforeParse(window) {
        window.RVA_ENV = {};
        window.supabase = { createClient: () => ({ auth: {
          verifyOtp: async ({ token_hash, type }) => {
            calls.push([token_hash, type]);
            return { data: { session: {} } };
          },
        } }) };
      },
    });
    t.after(() => window.close());
    const button = window.document.querySelector('#verify-link');
    assert.equal(button.textContent, 'Continue');
    assert.equal(button.hidden, false);
    assert.equal(window.location.search, '');
    assert.deepEqual(calls, []);
    button.click();
    assert.deepEqual(calls, [['fixture', 'recovery']]);
  });
  await t.test('the packaged homepage keeps four hero lines with single spaces between them', () => {
    assert.equal(output('index.html'), expectedHomepage);
    assert.match(output('js/app.js'), /header-glass\.css\?v=20261218-1/);
    const { window } = new JSDOM(output('index.html'));
    const heading = window.document.querySelector('h1#hero54-title');
    assert.equal(heading.textContent, "Chronic Health Struggles Shouldn't Define Your Family's Future");
    assert.equal(heading.querySelectorAll('br').length, 3);
    assert.equal(heading.querySelector('span').textContent, "Family's Future");
    window.close();
    for (const file of ['css/hero54.css', 'css/header-glass.css']) {
      assert.doesNotMatch(output(file), /#hero54-title\s+br:nth-of-type\(3\)\s*\{[^}]*display\s*:\s*none/i);
      assert.doesNotMatch(output(file), /#hero54-title\s*>?\s*span::?before\s*\{[^}]*content\s*:/i);
    }
  });
  await t.test('both production portal documents load the packaged workspace borders', () => {
    for (const file of ['portal/index.html', 'portal/health-hope-live.html']) {
      const { window } = new JSDOM(output(file));
      const links = window.document.querySelectorAll('link[rel="stylesheet"][href^="/css/review-standard.css"]');
      assert.equal(links.length, 1, file);
      assert.equal(links[0].getAttribute('href'), '/css/review-standard.css?v=338', file);
      assert.equal(window.document.querySelector('#portal-workspace-entries'), null);
      window.close();
    }
    assert.match(output('portal/index.html'), /id="advocate-workspace"/);
    assert.match(output('css/review-standard.css'), /--office-control-border: 2px solid #b29349;/i);
  });
  for (const page of ['journey/index.html', 'member/app/index.html', 'member/roadmap/index.html']) {
    assert.equal(output(page).split('/js/roadmap-copy.js').length, 2);
  }
  assert.equal(output('js/roadmap-copy.js'), read('js/roadmap-copy.js'));
  assert.equal(output('unrelated.html'), inputs['unrelated.html']);
  const invoice = 'portal/portal-invoices.js';
  assert.notEqual(output(invoice), inputs[invoice]);
  assert.equal(output(invoice), read(invoice));
  assert.match(output(invoice), /'invoice-record-signing-receipt'/);
  assert.match(output(invoice), /portal\.authClient\.rpc\('record_intensive_terminal_receipt',/);
  const shell = output('portal/index.html');
  assert.equal(output('portal/affiliate-office/live-office.mjs'), read('portal/affiliate-office/live-office.mjs'));
  assert.equal(shell.split('id="advocate-assignment"').length, 2);
  for (const file of release.advocate_assignment) {
    assert.equal(output(file), read(file));
    assert.equal(shell.split(path.basename(file) + '?v=20270102-marker"').length, 2);
  }
  for (const id of ['advocate-search','advocate-verification','advocate-assignment-switch','referral-history-title','advocate-availability']) {
    assert.equal(shell.split('id="' + id + '"').length, 2);
  }
  assert.ok(shell.indexOf('src="portal-mfa.js?') >= 0 &&
    shell.indexOf('src="portal-mfa.js?') < shell.indexOf('src="portal-referrals.js?'));
  assert.match(output('portal/portal-referrals.js'), /office_assignment_mfa_required/);
  assert.match(output('portal/portal-referrals.js'), /staff_reassign_existing_affiliate_contact/);
  assert.match(output('portal/portal-referrals.js'), /Active Referral Profiles/);
  assert.match(output('portal/portal-referrals.js'), /unavailable_advocates/);
  assert.equal(shell.split('src="portal-invoices.js?v=cad-terms-1-enrollment-20261231"').length, 2);
  assert.equal(shell.split('src="portal-enrollment-adjustments.js?v=20261231-1"').length, 2);
  assert.equal(shell.split('id="enrollment-adjustments"').length, 2);
  assert.equal(output('portal/portal-enrollment-adjustments.js'), read('portal/portal-enrollment-adjustments.js'));
  assert.ok(shell.indexOf('src="/js/foundations-pricing.js') >= 0 &&
    shell.indexOf('src="/js/foundations-pricing.js') < shell.indexOf('src="portal-invoices.js'));
  assert.doesNotMatch(output(invoice), /\$\s*89\b|\b8900\b/);
  for (const file of release.coaching_checkout) assert.equal(output(file), read(file));
  assert.match(output('pay/coaching/index.html'), /name="saved_method_consent" type="checkbox" required/);
  for (const file of ['portal/portal.js', 'portal/portal-people.js']) {
    assert.equal(output(file), inputs[file]);
  }
  assert.equal(output('member/app/pending-agreement.js'), read('member/app/pending-agreement.js'));
  for (const page of ['enrollment-thank-you.html', 'member/app/index.html', 'member/roadmap/index.html']) {
    assert.match(output(page), /src="\/member\/app\/pending-agreement\.js"/);
  }
  assert.ok(output('member/detox/index.html').includes('/member/detox/markers.js?v=5'));
  assert.match(output('member/progress/index.html'), /weekly-checkin\.css\?v=20261228/);
  assert.match(output('member/progress/index.html'), /bowel-logging\.js\?v=20261221[\s\S]+progress\.js\?v=biometrics-20270101/);
  for (const asset of ['app/member-intake.js', 'progress/biometrics.css', 'progress/page.js', 'progress/progress.js', 'navigation/member-dock.js']) {
    assert.ok(output('member/progress/index.html').includes('/member/' + asset + '?v=biometrics-20270101'), asset);
    assert.equal(output('member/' + asset), read('member/' + asset), asset);
  }
  assert.match(output('member/app/index.html'), /href="\/member\/progress\/">Biometrics<\/a>/);
  assert.match(output('portal/index.html'), /href="portal-coaching\.css\?v=weekly-20261217"/);
  assert.match(output('portal/index.html'), /src="portal-coaching\.js\?v=weekly-20261228-wins-1"/);
  for (const asset of [...release.personal_wins, 'member/app/client-shell.js', 'member/app/dashboard-view.js',
    'member/coaching/coaching.js']) assert.equal(output(asset), read(asset), asset);
  for (const [page, consumer] of [['member/app/index.html', 'client-shell.js?v=today-wins-1'],
    ['member/coaching/index.html', 'coaching.js?v=5'], ['portal/index.html', 'portal-coaching.js?v=weekly-20261228-wins-1']]) {
    const html = output(page);
    for (const asset of release.personal_wins) assert.equal(html.split('/' + asset + '?v=1"').length, 2, page + ' ' + asset);
    assert.ok(html.indexOf('/js/personal-wins.js') < html.indexOf(consumer + '"'), page);
  }
  assert.equal(output('portal/index.html').split('id="coaching-wins"').length, 2);
  const openModal = output('portal/portal-coaching.js').match(/function openModal\([\s\S]+?(?=function populateCoachSelect\()/)[0];
  assert.match(openModal, /contact\.id !== loadedContactId \|\| !portal\.hasPermission\("coaching.view"\)/);
  assert.equal(openModal.split('loadClientWins();').length, 2);
  assert.match(output('portal/portal-coaching.js'), /function closeModal\(\) \{\s+clearClientWins\(\);/);
  assert.match(output('portal/index.html'), /src="portal-executive\.js\?v=167-weekly-20261228"/);
  assert.match(output('portal/portal-coaching.js'), /async function loadWeeklyCheckins/);
  assert.match(output('portal/portal-coaching.js'), /clearWeeklyCheckins\(\);/);
  assert.match(output('portal/portal-coaching.js'), /portal\.captureStaffSession\(\)/);
  assert.match(output('portal/portal-coaching.css'), /#coaching-checkin-list/);
  assert.match(output('portal/index.html'), /portal\.js\?v=locked/);
  assert.match(output('portal/index.html'), /portal-community\.js\?v=wins-2"/);
  assert.match(output('portal/index.html'), /portal-programs\.js\?v=343-articles-2-habit-quick-1-fitness-pricing"/);
  assert.match(output('portal/index.html'), /portal-programs\.css\?v=342-habit-quick-1"/);
  assert.match(output('portal/index.html'), /id="habit-assign-clients"/);
  assert.match(output('portal/portal-programs.js'), /habit-assign-search/);
  assert.match(output('portal/portal-programs.css'), /#habit-assign-clients/);
  for (const asset of [
    'member/app/index.html', 'member/app/health-mission.css',
    'member/courses/index.html', 'member/courses/catalog.js',
    'member/detox/index.html', 'member/detox/checkin.js', 'member/detox/markers.js', 'member/detox/markers.css'
  ]) assert.equal(output(asset), read(asset), asset);
  assert.match(output('portal/portal-programs.js'), /\/member\/courses\/\?view=articles/);
  for (const file of release.fitness_journal) assert.equal(output(file), read(file));
  for (const marker of ['coach-exercises-toggle', 'client-fitness-log', 'portal-coach-fitness.js', 'exercise-picker.js',
    'member/workouts/fitness.js', 'portal-content-composition.js?v=103']) {
    assert.ok(output('portal/index.html').includes(marker), marker);
  }
  for (const file of release.coaching_links) assert.equal(output(file), read(file));
  assert.match(output('portal/index.html'), /portal-people-directory\.js\?v=20270102-marker"/);
  const directoryScript = output('portal/portal-people-directory.js');
  assert.match(directoryScript, /staff_set_contact_test_marker/);
  assert.match(directoryScript, /staff_get_contact_test_markers/);
  assert.equal(shell.split('portal-people.css?v=20270102-marker"').length, 2);
  for (const asset of ['portal/portal-people.css', 'portal/affiliate-office/live-operations.mjs',
    'portal/affiliate-office/office.css']) assert.equal(output(asset),read(asset),asset);
  assert.match(output('portal/portal-referrals.js'), /test_advocates/);
  assert.match(directoryScript, /clientRecordUrl/);
  assert.doesNotMatch(directoryScript, /clientRecordUrl\(row\.id\)/);
  assert.match(directoryScript, /button\.textContent=portal\.personName\(row\)/);
  assert.match(directoryScript, /portal\.openContact\(row\.id\)/);
  assert.match(output('portal/index.html'), /portal-team-calendar\.js\?v=20261228-appointments"/);
  await t.test('the standalone switcher and both profile pages ship their reviewed scripts together', () => {
    const onboarding = 'member/onboarding/onboarding.js';
    assert.ok(receipt.packaged_files.includes(onboarding));
    const wiredAction = lockedAction.replace('    if(!href){',
      '    if(!href&&foundationsPayment(card,enrollment))return;\n    if(!href){');
    const expected = '// Locked account and agreement logic\n' + lockedRender(read(onboarding))
      .replace('  function renderEnrollment(', wiredAction + '  function renderEnrollment(');
    assert.equal(output(onboarding).split('foundationsPayment(card,enrollment)').length,2);
    const buildOnboarding = require('../scripts/release-338-portal.cjs').get(onboarding);
    assert.throws(() => buildOnboarding(read(onboarding), inputs[onboarding].replace(lockedAction,'  // Only use a checkout supplied\n')),
      /Expected a single portal marker/);
    assert.equal(output(onboarding), require('../scripts/profile-reminder.cjs')(expected));
    assert.ok(output(onboarding).startsWith('// Locked account and agreement logic\n'));
    assert.ok(output(onboarding).includes('/member/profile-preferences.js'));
    const {existing, added, reconciled} = release.acceptance_corrections;
    assert.deepEqual(reconciled, [onboarding]);
    for (const file of [...existing, ...added]) {
      assert.ok(receipt.packaged_files.includes(file), file);
      assert.equal(output(file), read(file), file);
    }
    const dependencies = {
      'portal/health-hope-live.html': ['portal/health-hope-live.js'],
      'member/app/index.html': ['member/profile-preferences.js', 'member/app/home-profile-photo.js',
        'member/app/member-intake.js', 'member/app/dashboard-view.js', 'member/app/client-shell.js'],
      'member/intake/index.html': ['member/profile-preferences.js', 'member/intake/health-guide.js', 'member/intake/intake.js'],
    };
    for (const [page, scripts] of Object.entries(dependencies)) {
      const { window } = new JSDOM(output(page), { url: 'https://example.invalid/' + page });
      const sources = [...window.document.querySelectorAll('script[src]')].map(script => new URL(script.src).pathname.slice(1));
      for (const file of [page, ...scripts]) assert.ok(receipt.packaged_files.includes(file), file);
      assert.deepEqual(sources.filter(src => scripts.includes(src)), scripts, page);
      window.close();
    }
  });
  assert.match(output('portal/health-hope-live.html'), /health-hope-live\.js\?v=16"/);
  await t.test('the locked contact drawer loads a single functional member recovery action', async t => {
    const { window } = new JSDOM(output('portal/index.html'), { runScripts: 'outside-only' });
    t.after(() => window.close());
    const { document } = window;
    const scripts = document.querySelectorAll('script[defer][src^="portal-member-recovery.js?"]');
    assert.equal(scripts.length, 1);
    const requests = [];
    window.RA_PORTAL = {
      hasPermission: key => key === 'crm.manage',
      currentStaffRole: () => 'coach',
      createAuthenticatedTaskGuard: () => ({ begin: () => ({}), current: () => true, cancel() {} }),
      isStaffSessionCurrent: () => true,
      showStatus: (node, message) => { node.textContent = message; },
      authClient: {
        rpc: async name => ({ data: { can_send: name === 'member_recovery_status' } }),
        functions: { invoke: async (name, { body }) => {
          requests.push([name, body.action, body.contact_id]);
          return { data: { ok: true, outcome: 'accepted' } };
        } }
      }
    };
    window.eval(output('portal/' + scripts[0].src.split('?')[0]));
    document.dispatchEvent(new window.CustomEvent('ra:contact-opened', { detail: { contactId: 'fixture' } }));
    await new Promise(resolve => setImmediate(resolve));
    document.querySelector('#contact-content .contact-actions #contact-member-reset').click();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(requests, [['member-password-reset', 'staff_reset', 'fixture']]);
    assert.match(document.querySelector('#contact-member-reset-status').textContent, /accepted.*Delivery is unconfirmed/);
  });
  await t.test('the packaged Wins control switches in both directions for a manager', async () => {
    const { window } = new JSDOM(output('portal/index.html'), { runScripts: 'outside-only' });
    try {
      const query = { data: [] };
      for (const method of ['select', 'eq', 'order', 'maybeSingle', 'in', 'neq', 'limit']) query[method] = () => query;
      window.RA_PORTAL = {
        authClient: { from: () => query },
        captureStaffSession: () => true,
        hasPermission: key => key === 'community.manage',
        createAuthenticatedTaskGuard: () => ({ begin: () => 1, current: () => true }),
      };
      window.eval(output('portal/portal-community.js'));
      const [feed, wins] = window.document.querySelectorAll('#community-sections button');
      for (const [active, other, empty] of [[wins, feed, /No wins/], [feed, wins, /No community posts/]]) {
        active.click();
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(active.getAttribute('aria-pressed'), 'true');
        assert.equal(other.getAttribute('aria-pressed'), 'false');
        assert.match(window.document.querySelector('#community-admin-feed .empty-state').textContent, empty);
      }
    } finally {
      window.close();
    }
  });
  assert.match(output('portal/index.html'), /id="client-starting-score"/);
  for (const module of ['portal-billing', 'portal-overrides', 'portal-client-billing', 'portal-payment-requests']) {
    const version = module === 'portal-overrides' ? 'nmi-20261214'
      : module === 'portal-payment-requests' ? 'nmi-20261214-pricing' : '20261223-billing-pricing';
    assert.ok(output('portal/index.html').includes(module + '.js?v=' + version));
  }
  await t.test('the released pages load tier labels before rendering pinned staff and member records', () => {
    for (const page of ['member/index.html', 'member/onboarding/index.html', 'portal/index.html', 'pay/index.html']) {
      const scripts = [...output(page).matchAll(/<script defer src="([^"?]+)/g)].map(m => m[1]);
      assert.equal(scripts[0], '/js/foundations-pricing.js', page);
    }
    const agreements = output('portal/portal-agreements.js');
    assert.match(agreements, /meta.textContent=instanceDetails\(row\)/);
    assert.match(agreements, /function instanceText\(row\)/);
    assert.match(agreements, /addAgreementView\(item,actions,row,true\)/);
    assert.match(agreements, /addAgreementView\(item,actions,row,false\)/);
    assert.match(output('portal/index.html'), /portal-agreements\.js\?v=[\w-]+-view-1"/);
    assert.match(output('portal/portal-agreements.js'), /prefillFoundations\(intent,agreementBillingInterval\)/);
    assert.match(output('portal/portal-client-lifecycle.js'), /Plan:planName,Market:/);
    const lifecycle = output('portal/portal-client-lifecycle.js');
    assert.match(lifecycle, /async function load\(\)\{\s*clearReplacement\(\);/);
    for (const item of ['const retryEnrollment=', 'function requiresSchedule(', 'function externalRequest(',
      'issue_signed_account_invitation', 'enroll_with_external_schedule', 'contactUser=portal.currentUserId()']) {
      assert.equal(lifecycle.split(item).length, 2, item);
    }
    assert.match(output('portal/index.html'), /portal-client-lifecycle\.js\?v=[\w-]+-enrollment-20261231"/);
    assert.match(output('portal/index.html'), /portal-permissions\.js\?v=[\w-]+-enrollment-20261231"/);
    assert.equal(output('portal/portal-permissions.js'), read('portal/portal-permissions.js'));
    assert.match(output('portal/portal-client-foundation.js'), /summary\(membership\)/);
    assert.match(output('enroll.html'), /holistic_foundations_3_month">\$267 for 3 months paid up front/);
    assert.doesNotMatch(output('enroll.html'), /\$89|\$79|\$69/);
  });
  assert.match(output('portal/portal-programs.js'), /function saveCourseLesson/);
  assert.match(output('portal/portal-programs.js'), /standard_habits/);
  assert.match(output('portal/portal-programs.js'), /syncChallengeFields/);
  assert.match(output('portal/portal-coaching.js'), /async function saveSession/);
  assert.match(output('portal/index.html'), /id="work-assign-dialog"/);
  assert.match(output('portal/index.html'), /id="work-new-repeat"/);
  assert.match(output('portal/portal-shell.js'), /insertAdjacentElement\("beforebegin",quick\)/);
  assert.match(output('member/challenges/page.mjs'), /member_challenges/);
  for (const page of ['portal', 'member/app', 'member/nutrition', 'member/nutrition/summary', 'member/habits',
    'member/challenges', 'member/community', 'member/program-library']) {
    assert.equal(output(page + '/index.html').split('/member/navigation/local-day.js').length, 2, page);
  }
  assert.match(output('portal/portal-programs.js'), /function openCourseModuleEditor/);
  assert.match(output('portal/portal-programs.css'), /course-builder-module-actions/);
  assert.match(output('portal/index.html'), /portal-health-mission\.js\?v=mission-content-20270102/);
  assert.equal(output('portal/portal-health-mission.js'), read('portal/portal-health-mission.js'));
  assert.match(output('member/app/index.html'), /health-mission\.js\?v=mission-dates-462/);
  assert.match(output('portal/index.html'), /2,000 characters per target/);
  assert.equal(output('portal/index.html').split('portal-health-mission.js').length, 2);
  assert.ok(all.includes('member/intake/health-guide.js') && all.includes('member/intake/health-questions.js'));
  assert.match(output('portal/portal-people-directory.js'), /log_people_export/);
  assert.match(output('portal/portal-people-directory.js'), /filterByPlan/);
  for (const file of all) {
    if (!config.preserve[file]) assert.deepEqual(fs.readFileSync(path.join(published, file)), fs.readFileSync(path.join(root, file)), file);
    if (/\.(?:m?js|html)$/.test(file)) assert.doesNotMatch(output(file), /justyn_test_|review_sync_my_|hhl_test_|deploy-preview-\d+--/);
  }
  // Metadata mode must write the same reviewed files while omitting every
  // unrelated asset. Test the CLI against the very same fixture inventory.
  const manifest = path.join(dir, 'files.json');
  const proof = path.join(dir, 'proof');
  fs.writeFileSync(manifest, JSON.stringify(inventory.map(([name, size, sha]) => ({ path: '/' + name, size, sha }))));
  const overlay = JSON.parse(execFileSync(process.execPath, ['scripts/prepare-release-338.cjs', '--overlay', locked, manifest, proof], {
    cwd: dir, encoding: 'utf8', stdio: 'pipe',
  }));
  assert.deepEqual(overlay.map(entry => entry.path), all);
  for (const file of all) assert.deepEqual(fs.readFileSync(path.join(proof, 'overlay', file)), fs.readFileSync(path.join(published, file)));
  assert.equal(fs.existsSync(path.join(proof, 'public')), false);
  assert.equal(fs.existsSync(path.join(proof, 'overlay/unrelated.html')), false);

  // A clean checkout must generate the same bytes as the full private snapshot.
  const web = structuredClone(require('../config/release-343-web.json'));
  web.reconciler_sha256 = digest(fs.readFileSync(path.join(dir, 'scripts/release-338-portal.cjs')));
  const page = 'portal/index.html';
  web.reconciled[page] = { source: digest(read(page)), output: digest(output(page)) };
  fs.writeFileSync(path.join(dir, 'config/release-343-web.json'), JSON.stringify(web));
  fs.writeFileSync(path.join(dir, 'config/release-338-inventory.json'), JSON.stringify(inventory));
  const { preparePublic } = require(path.join(dir, 'scripts/prepare-release-338.cjs'));
  const recover = name => preparePublic({ source: path.join(dir, name), output: path.join(dir, name + '-out') });
  let broken = false;
  const requests = [];
  t.mock.method(globalThis, 'fetch', async url => {
    requests.push(url);
    const { hostname, pathname } = new URL(url);
    const file = pathname.slice(1);
    if (broken && file === 'unrelated.html') return new Response('wrong bytes');
    if (hostname === 'revitalizedacademy.com' && file === page) return new Response(output(file));
    return new Response(inputs[file]);
  });
  const previous = process.env.NETLIFY;
  t.after(() => {
    if (previous === undefined) delete process.env.NETLIFY;
    else process.env.NETLIFY = previous;
  });
  delete process.env.NETLIFY;
  await recover('local');
  assert.ok(requests.includes('https://revitalizedacademy.com/' + page));
  process.env.NETLIFY = 'true';
  requests.length = 0;
  await recover('netlify');
  assert.ok(requests.includes('https://' + release.deploy_id + '--revitalizedacademy.netlify.app/' + page));
  assert.ok(!requests.some(url => url.endsWith('/' + invoice)), 'Do not fetch the obsolete locked invoice');
  for (const name of ['local', 'netlify']) {
    for (const file of [...all, 'unrelated.html']) {
      assert.deepEqual(fs.readFileSync(path.join(dir, name + '-out/public', file)), fs.readFileSync(path.join(published, file)), file);
    }
  }
  broken = true;
  await assert.rejects(recover('bad'), /Locked asset mismatch: unrelated.html/);
  assert.equal(fs.existsSync(path.join(dir, 'bad-out')), false);
  fs.appendFileSync(path.join(locked, 'unrelated.html'), 'changed');
  assert.throws(() => build('production'), /inventory differs/);
  for (const page of ['journey/index.html', 'member/app/index.html', 'member/roadmap/index.html']) {
    assert.equal(output(page).split('/js/roadmap-copy.js').length, 2);
  }
  assert.equal(output('js/roadmap-copy.js'), read('js/roadmap-copy.js'));
  assert.equal(output('unrelated.html'), inputs['unrelated.html']);
});
