'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const deployId = '6b08f18e7db6bef5873e5d1e';
const index = 'portal/index.html';
const programs = 'portal/portal-programs.js';
const shareCatalog = 'config/referral-social-share.json';
const shareCards = Object.keys(require('../' + shareCatalog)).map(destination => `assets/social-share/${destination}.png`);
const officeOverlays = [
  index,
  'portal/portal.js',
  'portal/portal-staff-onboarding.js',
  'portal/portal-staff-access.js',
  'portal/portal-permissions.js',
];
const labels = ['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Beverage', 'Other'];
const options = names => names.map(label => '<option value="' + label.toLowerCase() + '">' + label + '</option>').join('');
const selector = html => html.match(/<select id="content-meal-type">[\s\S]*?<\/select>/)[0];

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-meal-recovery-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const locked = path.join(root, 'locked');
  for (const directory of ['config', 'scripts', 'portal', 'locked/portal']) fs.mkdirSync(path.join(root, directory), { recursive: true });
  for (const script of ['build-production-vitality.cjs', 'prepare-office-static.cjs', 'recover-locked-deploy.py']) {
    fs.copyFileSync(path.join(__dirname, '../scripts', script), path.join(root, 'scripts', script));
  }
  fs.mkdirSync(path.join(root, 'assets/social-share'), { recursive: true });
  for (const file of [...officeOverlays, shareCatalog, ...shareCards]) {
    fs.copyFileSync(path.join(__dirname, '..', file), path.join(root, file));
  }
  const baseline = {
    ...Object.fromEntries(officeOverlays.map(file => [file, '// locked ' + file + '\n'])),
    [index]: '<script defer src="portal-programs.js?v=180"></script>\n<!-- locked portal markup -->\n',
    [programs]: 'const guard = portal.createAuthenticatedTaskGuard();\nconst form = \'<select id="content-meal-type">' + options(labels) + '</select>\';\n',
    'index.html': 'unrelated locked static file',
  };
  const files = Object.entries(baseline).map(([pathName, bytes]) => {
    fs.writeFileSync(path.join(locked, pathName), bytes);
    return { path: pathName, bytes: Buffer.byteLength(bytes), sha256: createHash('sha256').update(bytes).digest('hex') };
  });
  fs.writeFileSync(path.join(root, 'config', 'locked-deploy-' + deployId + '.json'), JSON.stringify({
    schema_version: 1, deploy_id: deployId, archive_sha256: '0'.repeat(64), archive_bytes: 1,
    file_count: files.length, directory_count: 1, total_bytes: files.reduce((sum, file) => sum + file.bytes, 0),
    directories: ['portal'], files,
  }));
  return { root, locked, baseline };
}

test('the production build stages the reviewed Office, recipe and referral share changes', t => {
  const { root, locked, baseline } = fixture(t);
  const receipt = JSON.parse(execFileSync(process.execPath, ['scripts/build-production-vitality.cjs'], {
    cwd: root, env: { ...process.env, CONTEXT: 'production', RVA_LOCKED_STATIC_DIR: locked }, encoding: 'utf8',
  }));
  const built = file => fs.readFileSync(path.join(root, 'production-dist', file), 'utf8');
  assert.deepEqual(receipt.changed_files.sort(), [...officeOverlays, programs].sort());
  assert.deepEqual(receipt.added_files, shareCards);
  assert.equal(receipt.files, Object.keys(baseline).length + shareCards.length);
  assert.equal(receipt.production_ready, false);
  for (const file of [...officeOverlays, ...shareCards]) {
    assert.deepEqual(fs.readFileSync(path.join(root, 'production-dist', file)), fs.readFileSync(path.join(root, file)), file);
  }
  const evidence = JSON.parse(fs.readFileSync(path.join(root, 'production-dist-recovery-evidence.json'), 'utf8'));
  assert.deepEqual(evidence.added_files, shareCards.map(card => {
    const bytes = fs.readFileSync(path.join(root, 'production-dist', card));
    return { path: card, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length };
  }));
  const html = built(index);
  assert.match(html, /Advocate Office/);
  assert.doesNotMatch(html, /Affiliate Office/);
  assert.match(html, /src="portal-programs\.js\?v=181"/);
  const expected = '<select id="content-meal-type">' + options([...labels, 'Remedy', 'Desserts']) + '</select>';
  assert.equal(built(programs), baseline[programs].replace(selector(baseline[programs]), expected));
  assert.equal(selector(fs.readFileSync(path.join(__dirname, '..', programs), 'utf8')), expected);
  assert.equal(built('index.html'), baseline['index.html']);
  assert.equal(fs.readFileSync(path.join(locked, programs), 'utf8'), baseline[programs]);
});

test('standalone Office recovery copies the reviewed Office files and keeps locked recipes', t => {
  const { root, locked, baseline } = fixture(t);
  const output = path.join(root, 'office-static');
  const receipt = JSON.parse(execFileSync(process.execPath, ['scripts/prepare-office-static.cjs', '--source', locked, '--output', output], {
    cwd: root, encoding: 'utf8',
  }));
  assert.deepEqual(receipt.changes.map(change => change.path).sort(), [...officeOverlays].sort());
  assert.deepEqual(receipt.added_files, []);
  for (const file of officeOverlays) {
    assert.deepEqual(fs.readFileSync(path.join(output, 'public', file)), fs.readFileSync(path.join(root, file)), file);
  }
  assert.equal(fs.readFileSync(path.join(output, 'public', programs), 'utf8'), baseline[programs]);
});
