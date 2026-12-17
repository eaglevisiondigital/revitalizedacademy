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

test('the allowlist covers the original 84 changed static assets, with Option B counted separately', () => {
  const nutrition = [
    ...release.personalized_plans, ...release.meal_capture, ...(release.nutrition_logging || []), ...(release.advisor_nutrition || []),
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
  assert.equal(release.shared_scheduling.length, 7);
  for (const file of release.shared_scheduling) assert.ok(all.includes(file) && fs.existsSync(path.join(root,file)));
  const paths = all.slice(0, -1).filter(file => !nutrition.includes(file) && !release.shared_scheduling.includes(file) && !release.local_day.includes(file));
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
  assert.deepEqual(release.program_library, ['client-program-library.css', 'index.html', 'route.js'].map(x => 'member/program-library/' + x));
  assert.deepEqual(release.nmi_only, [
    'journey/index.html', 'journey/journey107.js', 'js/environment.js',
    'member/billing.js', 'member/member110.js', 'pay/index.html', 'pay/payment.js',
    'portal/portal-billing.js', 'portal/portal-client-billing.js',
    'portal/portal-overrides.js', 'portal/portal-payment-requests.js',
  ]);
  assert.deepEqual(release.copy_corrections, ['js/health-profile91-data-2.js']);
  assert.ok(paths.includes('member/community/board.css'));
  assert.deepEqual(release.member_recovery, ['portal/portal-member-recovery.js']);
  assert.deepEqual(release.lesson_player, ['index.html', 'player.css', 'player.js'].map(name => 'member/courses/lesson/' + name));
  assert.equal(new Set(paths).size, 84 + 3 + 11 + 1 + 12 + 5 + 1 + 5 + 1 + 3);
  for (const file of ['member/intake/questions.js', ...release.copy_corrections]) {
    assert.match(read(file), /Timing, energy, motivation/);
    assert.doesNotMatch(read(file), /Time[i]ng/i);
  }
  assert.deepEqual(Object.keys(release.preserve).sort(), [...require('../scripts/release-338-portal.cjs').keys()].sort());
  for (const file of all) assert.ok(fs.lstatSync(path.join(root, file)).isFile(), file);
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
  const sdk = require('../scripts/member-browser-sdk.cjs');
  const sdkFiles = ['scripts/member-browser-sdk.cjs','node_modules/@rva/member-sdk/dist/umd/supabase.js','node_modules/@rva/member-sdk/LICENSE'];
  // The advisor now has its own reviewed overlay. Use a still-locked
  // signed-in page to isolate the SDK-only substitution.
  const sdkOnly = 'member/help/index.html';
  assert.ok(sdk.pages.has(sdkOnly) && !all.includes(sdkOnly));
  const shipped = [...all, sdkOnly, sdk.asset, sdk.license];
  for (const file of [...all, ...sdkFiles, 'scripts/build-production-vitality.cjs', 'scripts/prepare-release-338.cjs',
    'scripts/release-338-portal.cjs', 'scripts/restore-public-assets.cjs']) {
    fs.mkdirSync(path.join(dir, path.dirname(file)), { recursive: true });
    fs.copyFileSync(path.join(root, file), path.join(dir, file));
  }
  const inputs = {
    'unrelated.html': 'unrelated locked bytes',
    [sdkOnly]: '<script defer src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.min.js"></script><p>Locked page</p>',
    'journey/index.html': read('journey/index.html'),
    'js/environment.js': read('js/environment.js'),
    'css/dashboard-splash.css': read('css/dashboard-splash.css'),
    'portal/index.html': read('portal/index.html')
      .replace('  <script defer src="portal-member-recovery.js?v=1"></script>\n', '')
      .replace('/css/review-standard.css?v=338', '/portal/portal-coach-workspace.css?v=1')
      .replace('<section id="client-starting-score"', '<section id="coach-record-actions"')
      .replace('REFERRALS &amp; AMBASSADORS', 'REFERRALS &amp; ADVOCATES')
      .replace('portal-payment-requests.js?v=nmi-20261214', 'portal-payment-requests.js?v=locked')
      .replace('src="portal-health-mission.js?v=2', 'src="/portal/portal-health-mission.js?v=1')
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
  assert.deepEqual(receipt.packaged_files.sort(), [...shipped].sort());
  assert.equal(receipt.files, shipped.length + 1);
  assert.equal(output(sdkOnly), '<script defer ' + sdk.tag + '></script><p>Locked page</p>');
  assert.ok(output('member/app/index.html').includes(sdk.tag));
  assert.equal(output(sdk.asset), read(sdkFiles[1]));
  assert.equal(output(sdk.license), read(sdkFiles[2]));
  assert.equal(output('unrelated.html'), inputs['unrelated.html']);
  assert.match(output('portal/index.html'), /portal\.js\?v=locked/);
  assert.match(output('portal/index.html'), /portal-community\.js\?v=wins-2"/);
  assert.match(output('portal/index.html'), /portal-programs\.js\?v=343-articles-2"/);
  assert.match(output('portal/portal-programs.js'), /\/member\/courses\/\?view=articles/);
  assert.match(output('portal/index.html'), /portal-team-calendar\.js\?v=20261217-shared"/);
  assert.match(output('portal/health-hope-live.html'), /health-hope-live\.js\?v=13"/);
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
    assert.ok(output('portal/index.html').includes(module + '.js?v=nmi-20261214'));
  }
  assert.match(output('portal/portal-programs.js'), /function saveCourseLesson/);
  assert.match(output('portal/portal-programs.js'), /standard_habits/);
  assert.match(output('portal/portal-programs.js'), /syncChallengeFields/);
  assert.match(output('portal/portal-coaching.js'), /async function saveSession/);
  assert.match(output('portal/index.html'), /portal-coaching\.js\?v=reschedule-20261216/);
  assert.match(output('portal/portal-coaching.js'), /function editSessionTime/);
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
  assert.match(output('portal/index.html'), /portal-health-mission\.js\?v=2/);
  assert.match(output('portal/index.html'), /2,000 characters per target/);
  assert.equal(output('portal/index.html').split('portal-health-mission.js').length, 2);
  for (const asset of ['portal-client-plans.css', 'portal-client-plans.js']) {
    assert.equal(output('portal/index.html').split(asset).length, 2);
    assert.ok(output('portal/' + asset).length);
  }
  assert.match(output('member/workouts/index.html'), /client-workouts\.js/);
  assert.match(output('member/ai-coach/index.html'), /ai-coach\.js\?v=4/);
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
  assert.deepEqual(overlay.map(entry => entry.path), shipped);
  for (const file of shipped) assert.deepEqual(fs.readFileSync(path.join(proof, 'overlay', file)), fs.readFileSync(path.join(published, file)));
  assert.equal(fs.existsSync(path.join(proof, 'public')), false);
  assert.equal(fs.existsSync(path.join(proof, 'overlay/unrelated.html')), false);

  // A clean checkout must generate the same bytes as the full private snapshot.
  const web = structuredClone(require('../config/release-343-web.json'));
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
  for (const name of ['local', 'netlify']) {
    for (const file of [...shipped, 'unrelated.html']) {
      assert.deepEqual(fs.readFileSync(path.join(dir, name + '-out/public', file)), fs.readFileSync(path.join(published, file)), file);
    }
  }
  broken = true;
  await assert.rejects(recover('bad'), /Locked asset mismatch: unrelated.html/);
  assert.equal(fs.existsSync(path.join(dir, 'bad-out')), false);
  fs.appendFileSync(path.join(locked, 'unrelated.html'), 'changed');
  assert.throws(() => build('production'), /inventory differs/);
  assert.equal(output('unrelated.html'), inputs['unrelated.html']);
});

test('member browser SDK substitution is pinned to signed-in pages and rejects tag drift', () => {
  const sdk = require('../scripts/member-browser-sdk.cjs');
  const before = Buffer.from('<script defer src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.min.js"></script>');
  for (const page of ['portal/index.html', 'member/index.html', 'member/onboarding/index.html',
    'member/account/index.html', 'member/activate/index.html', 'member/password-reset.html', 'pay/index.html']) {
    assert.equal(sdk.updatePage(page, before), before, page);
  }
  for (const page of sdk.pages) {
    const after = sdk.updatePage(page, before);
    assert.equal(after.toString(), '<script defer ' + sdk.tag + '></script>');
    assert.equal(sdk.updatePage(page, after), after);
    if (fs.existsSync(path.join(root, page))) assert.ok(read(page).includes(sdk.tag), page);
  }
  const page = 'member/ai-coach/index.html';
  assert.throws(() => sdk.updatePage(page, Buffer.concat([before, before])), /Duplicate/);
  assert.throws(() => sdk.updatePage(page, Buffer.from(before.toString().replace('2.57.4', 'latest'))), /Unexpected/);
  const tampered = sdk.tag.replace('sha384-', 'sha384-x');
  assert.throws(() => sdk.updatePage(page, Buffer.from(tampered)), /Unexpected/);
});
