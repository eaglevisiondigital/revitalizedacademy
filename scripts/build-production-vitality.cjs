'use strict';

// The older checked-in public-file manifest predates the locked manual deploy.
// Use the verified snapshot when supplied, otherwise reconstruct the same
// public inputs from the pinned inventory before replacing the output.
const fs = require('node:fs');
const path = require('node:path');
const { prepare, preparePublic } = require('./prepare-release-338.cjs');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'production-dist');
const source = process.env.RVA_LOCKED_STATIC_DIR;

if (process.env.CONTEXT && process.env.CONTEXT !== 'production') throw Error('Production recovery output is not allowed in this deploy context. Use build:office-preview with explicit isolated bindings.');
const sourcePath = source && path.resolve(source);
if (sourcePath === output || sourcePath?.startsWith(output + path.sep)) throw Error('The locked input must remain outside the generated production output');
try {
  const existing = fs.lstatSync(output);
  if (existing.isSymbolicLink() || !existing.isDirectory()) throw Error('Production output must be a regular directory');
} catch (error) { if (error.code !== 'ENOENT') throw error; }

async function build() {
  const temporary = fs.mkdtempSync(path.join(root, '.office-static-build-'));
  try {
    const candidate = path.join(temporary, 'candidate');
    const receipt = source
      ? prepare({ source, output: candidate })
      : await preparePublic({ source: path.join(temporary, 'locked'), output: candidate });
    // Validation finishes before the previously generated output is replaced.
    fs.rmSync(output, { recursive: true, force: true });
    fs.renameSync(path.join(candidate, 'public'), output);
    fs.copyFileSync(path.join(candidate, 'static-recovery-evidence.json'), path.join(root, 'production-dist-recovery-evidence.json'));
    console.log(JSON.stringify({
      files: receipt.candidate_files,
      unchanged_files: receipt.unchanged_files,
      packaged_files: receipt.packaged.map(entry => entry.path),
      changed_files: receipt.changes.map(entry => entry.path),
      added_files: receipt.added_files.map(entry => entry.path),
      environment: 'production',
      baseline_deploy_id: receipt.baseline_deploy_id,
      production_ready: false,
      reason: 'Static candidate only; hosted acceptance and function preservation remain required',
    }));
  } finally { fs.rmSync(temporary, { recursive: true, force: true }); }
}

build().catch(error => { console.error(error); process.exitCode = 1; });
