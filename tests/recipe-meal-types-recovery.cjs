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
const onboarding = 'portal/portal-staff-onboarding.js';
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
  fs.writeFileSync(path.join(root, onboarding), 'reviewed onboarding');
  const baseline = {
    [index]: '<script defer src="portal-programs.js?v=180"></script>\n<!-- locked portal markup -->\n',
    [programs]: 'const guard = portal.createAuthenticatedTaskGuard();\nconst form = \'<select id="content-meal-type">' + options(labels) + '</select>\';\n',
    [onboarding]: 'locked onboarding',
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

test('the ordinary production build overlays the meal selector without replacing locked Portal files', t => {
  const { root, locked, baseline } = fixture(t);
  const receipt = JSON.parse(execFileSync(process.execPath, ['scripts/build-production-vitality.cjs'], {
    cwd: root, env: { ...process.env, CONTEXT: 'production', RVA_LOCKED_STATIC_DIR: locked }, encoding: 'utf8',
  }));
  const built = file => fs.readFileSync(path.join(root, 'production-dist', file), 'utf8');
  assert.deepEqual(receipt.changed_files.sort(), [index, programs, onboarding].sort());
  assert.equal(receipt.production_ready, false);
  assert.equal(built(index), baseline[index].replace('v=180', 'v=181'));
  const expected = '<select id="content-meal-type">' + options([...labels, 'Remedy', 'Desserts']) + '</select>';
  assert.equal(built(programs), baseline[programs].replace(selector(baseline[programs]), expected));
  assert.equal(selector(fs.readFileSync(path.join(__dirname, '..', programs), 'utf8')), expected);
  assert.equal(built('index.html'), baseline['index.html']);
  assert.equal(fs.readFileSync(path.join(locked, programs), 'utf8'), baseline[programs]);
});

test('standalone Office recovery still prepares its single reviewed static change', t => {
  const { root, locked, baseline } = fixture(t);
  const output = path.join(root, 'office-static');
  const receipt = JSON.parse(execFileSync(process.execPath, ['scripts/prepare-office-static.cjs', '--source', locked, '--output', output], {
    cwd: root, encoding: 'utf8',
  }));
  assert.deepEqual(receipt.changes.map(change => change.path), [onboarding]);
  assert.equal(fs.readFileSync(path.join(output, 'public', index), 'utf8'), baseline[index]);
  assert.equal(fs.readFileSync(path.join(output, 'public', programs), 'utf8'), baseline[programs]);
});
