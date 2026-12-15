'use strict';
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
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
  const paths = reviewedPaths();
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
  assert.equal(new Set(paths).size, 84 + 3 + 11 + 1 + 12 + 5);
  for (const file of ['member/intake/questions.js', ...release.copy_corrections]) {
    assert.match(read(file), /Timing, energy, motivation/);
    assert.doesNotMatch(read(file), /Time[i]ng/i);
  }
  assert.deepEqual(Object.keys(release.preserve).sort(), [...require('../scripts/release-338-portal.cjs').keys()].sort());
  for (const file of paths) assert.ok(fs.lstatSync(path.join(root, file)).isFile(), file);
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
  for (const file of [...all, 'scripts/build-production-vitality.cjs', 'scripts/prepare-release-338.cjs', 'scripts/release-338-portal.cjs', 'scripts/netlify-locked-static/index.js']) {
    fs.mkdirSync(path.join(dir, path.dirname(file)), { recursive: true });
    fs.copyFileSync(path.join(root, file), path.join(dir, file));
  }
  const inputs = {
    'unrelated.html': 'unrelated locked bytes',
    'journey/index.html': read('journey/index.html'),
    'js/environment.js': read('js/environment.js'),
    'css/dashboard-splash.css': read('css/dashboard-splash.css'),
    'portal/index.html': read('portal/index.html')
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
  const build = (context, source = locked) => JSON.parse(execFileSync(process.execPath, ['scripts/build-production-vitality.cjs'], {
    cwd: dir, encoding: 'utf8', stdio: 'pipe', env: { ...process.env, CONTEXT: context, RVA_LOCKED_STATIC_DIR: source },
  }));
  assert.throws(() => build('deploy-preview'), /not allowed in this deploy context/);
  const receipt = build('production');
  const published = path.join(dir, 'production-dist');
  const output = file => fs.readFileSync(path.join(published, file), 'utf8');
  assert.equal(receipt.production_ready, false);
  assert.deepEqual([...receipt.packaged_files].sort(), [...all].sort());
  assert.equal(receipt.files, all.length + 1);
  assert.equal(output('unrelated.html'), inputs['unrelated.html']);
  assert.match(output('portal/index.html'), /portal\.js\?v=locked/);
  assert.match(output('portal/index.html'), /id="client-starting-score"/);
  for (const module of ['portal-billing', 'portal-overrides', 'portal-client-billing', 'portal-payment-requests']) {
    assert.ok(output('portal/index.html').includes(module + '.js?v=nmi-20261214'));
  }
  assert.match(output('portal/portal-programs.js'), /function saveCourseLesson/);
  assert.match(output('portal/portal-programs.js'), /standard_habits/);
  assert.match(output('portal/portal-programs.js'), /syncChallengeFields/);
  assert.match(output('portal/portal-coaching.js'), /async function saveSession/);
  assert.match(output('portal/index.html'), /id="work-assign-dialog"/);
  assert.match(output('portal/index.html'), /id="work-new-repeat"/);
  assert.match(output('portal/portal-shell.js'), /insertAdjacentElement\("beforebegin",quick\)/);
  assert.match(output('member/challenges/page.mjs'), /member_challenges/);
  assert.match(output('portal/portal-programs.js'), /function openCourseModuleEditor/);
  assert.match(output('portal/portal-programs.css'), /course-builder-module-actions/);
  assert.match(output('portal/index.html'), /portal-health-mission\.js\?v=2/);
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

  // A clean Netlify checkout must produce exactly the same output as the explicit snapshot.
  const plugin = require(path.join(dir, 'scripts/netlify-locked-static'));
  const original = process.env.RVA_LOCKED_STATIC_DIR;
  t.after(() => {
    plugin.onEnd();
    if (original === undefined) delete process.env.RVA_LOCKED_STATIC_DIR;
    else process.env.RVA_LOCKED_STATIC_DIR = original;
  });
  const api = 'https://api.netlify.com/api/v1/deploys/' + release.deploy_id + '/files';
  const requested = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.Authorization, 'Bearer test-only');
    if (url === api) return new Response(fs.readFileSync(manifest));
    assert.ok(url.startsWith(api + '/'));
    assert.equal(options.headers['Content-Type'], 'application/vnd.bitballoon.v1.raw');
    const file = url.slice(api.length + 1);
    requested.push(file);
    return new Response(inputs[file]);
  });
  process.env.RVA_LOCKED_STATIC_DIR = locked;
  await plugin.onPreBuild({});
  assert.equal(process.env.RVA_LOCKED_STATIC_DIR, locked);
  delete process.env.RVA_LOCKED_STATIC_DIR;
  await plugin.onPreBuild({ constants: { NETLIFY_API_TOKEN: 'test-only' }, utils: { status: { show() {} } } });
  const recovered = process.env.RVA_LOCKED_STATIC_DIR;
  assert.ok(requested.includes('unrelated.html') && requested.includes('portal/index.html'));
  assert.ok(!requested.includes('css/dashboard-splash.css'));
  assert.deepEqual(build('production', recovered), receipt);
  plugin.onEnd();
  assert.equal(fs.existsSync(recovered), false);
  fs.appendFileSync(path.join(locked, 'unrelated.html'), 'changed');
  assert.throws(() => build('production'), /inventory differs/);
  assert.equal(output('unrelated.html'), inputs['unrelated.html']);
});
