#!/usr/bin/env node
'use strict';

// Prepare only the static part of the Office repair. This does not publish or
// rebuild the unrelated functions from an older source tree.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const manifestPath = path.join(root, 'config/locked-deploy-6b08f18e7db6bef5873e5d1e.json');
const OVERLAYS = Object.freeze(['portal/portal-staff-onboarding.js']);
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

function rejectSymlinks(value) {
  let current = path.resolve(value);
  while (true) {
    if (fs.existsSync(current) && fs.lstatSync(current).isSymbolicLink()) throw Error('Symlink paths are not accepted');
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
}

function prepare({ source, output }) {
  if (!source || !output) throw Error('Explicit source and fresh output directories are required');
  source = path.resolve(source);
  output = path.resolve(output);
  rejectSymlinks(output);
  if (fs.existsSync(output)) throw Error('Output already exists; choose a fresh directory');
  if (!fs.statSync(path.dirname(output)).isDirectory()) throw Error('Output parent must exist');
  if (output === source || output.startsWith(source + path.sep)) throw Error('Output must be outside the locked snapshot');
  const verified = JSON.parse(execFileSync('python3', [
    path.join(__dirname, 'recover-locked-deploy.py'), '--verify-dir', source,
  ], { encoding: 'utf8' }));
  const manifestBytes = fs.readFileSync(manifestPath);
  if (digest(manifestBytes) !== verified.manifest_sha256) throw Error('Manifest changed during baseline verification');
  const baseline = JSON.parse(manifestBytes);
  if (verified.file_count !== baseline.file_count) throw Error('Verified file count mismatch');
  const changes = [];
  const planned = baseline.files.map(entry => {
    const overlay = OVERLAYS.includes(entry.path);
    const file = path.join(overlay ? root : source, entry.path);
    rejectSymlinks(file);
    if (!fs.lstatSync(file).isFile()) throw Error('Nonregular source file: ' + entry.path);
    const bytes = fs.readFileSync(file);
    const sha256 = digest(bytes);
    if (!overlay && (sha256 !== entry.sha256 || bytes.length !== entry.bytes)) throw Error('Baseline changed during preparation: ' + entry.path);
    if (sha256 !== entry.sha256) changes.push({ path: entry.path, before_sha256: entry.sha256, after_sha256: sha256, bytes: bytes.length });
    return { path: entry.path, bytes, sha256 };
  });
  if (changes.length !== 1 || changes[0].path !== OVERLAYS[0]) throw Error('Expected the single reviewed onboarding-copy delta');
  fs.mkdirSync(output, { mode: 0o700 });
  try {
    const publicDirectory = path.join(output, 'public');
    fs.mkdirSync(publicDirectory);
    for (const directory of baseline.directories) fs.mkdirSync(path.join(publicDirectory, directory), { recursive: true });
    for (const entry of planned) {
      const target = path.join(publicDirectory, entry.path);
      fs.writeFileSync(target, entry.bytes, { flag: 'wx' });
      if (digest(fs.readFileSync(target)) !== entry.sha256) throw Error('Written file mismatch: ' + entry.path);
    }
    const receipt = {
      schema_version: 1,
      stage: 'static-only-candidate',
      production_ready: false,
      function_bundles_included: false,
      baseline_deploy_id: baseline.deploy_id,
      baseline_archive_sha256: baseline.archive_sha256,
      baseline_manifest_sha256: digest(manifestBytes),
      verified_baseline_files: verified.file_count,
      candidate_files: planned.length,
      unchanged_files: planned.length - changes.length,
      added_files: [], removed_files: [], changes,
      remaining_release_gates: [
        'Hosted synthetic Office session, response contract and render acceptance',
        'Exact non-Office production function bundles and release inventory parity',
        'Final reviewed release package and current authorization',
      ],
    };
    fs.writeFileSync(path.join(output, 'static-recovery-evidence.json'), JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
    return receipt;
  } catch (error) {
    // Only the fresh directory created by this invocation is eligible for cleanup.
    fs.rmSync(output, { recursive: true, force: true });
    throw error;
  }
}

if (require.main === module) {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 4 || args[0] !== '--source' || args[2] !== '--output') throw Error('Usage: node scripts/prepare-office-static.cjs --source PATH --output PATH');
    console.log(JSON.stringify(prepare({ source: args[1], output: args[3] })));
  } catch (error) {
    console.error(JSON.stringify({ status: 'error', error: error.message }));
    process.exitCode = 1;
  }
}

module.exports = { prepare, OVERLAYS };
