'use strict';

// The older checked-in public-file manifest predates the locked manual deploy.
// Build from the verified private snapshot to preserve current Founder,
// referral and site assets when applying the reviewed static overlays.
const fs = require('node:fs');
const path = require('node:path');
const { prepare } = require('./prepare-office-static.cjs');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'production-dist');
const source = process.env.RVA_LOCKED_STATIC_DIR;

if (!source) throw Error('RVA_LOCKED_STATIC_DIR is required. Recover the locked deploy with npm run recover:locked-static; the historical public-file manifest is not a safe recovery build input.');
if (process.env.CONTEXT && process.env.CONTEXT !== 'production') throw Error('Production recovery output is not allowed in this deploy context. Use build:office-preview with explicit isolated bindings.');
const sourcePath = path.resolve(source);
if (sourcePath === output || sourcePath.startsWith(output + path.sep)) throw Error('The locked input must remain outside the generated production output');
try {
  const existing = fs.lstatSync(output);
  if (existing.isSymbolicLink() || !existing.isDirectory()) throw Error('Production output must be a regular directory');
} catch (error) { if (error.code !== 'ENOENT') throw error; }

const temporary = fs.mkdtempSync(path.join(root, '.office-static-build-'));
try {
  const candidate = path.join(temporary, 'candidate');
  const receipt = prepare({
    source, output: candidate, includeRecipeMealTypes: true, includeReferralShareCards: true,
    includePortalAdditions: true, includeReleaseAdditions: true,
  });
  // Validation finishes before the previously generated output is replaced.
  fs.rmSync(output, { recursive: true, force: true });
  fs.renameSync(path.join(candidate, 'public'), output);
  fs.copyFileSync(path.join(candidate, 'static-recovery-evidence.json'), path.join(root, 'production-dist-recovery-evidence.json'));
  console.log(JSON.stringify({
    files: receipt.candidate_files,
    unchanged_files: receipt.unchanged_files,
    changed_files: receipt.changes.map(entry => entry.path),
    added_files: receipt.added_files.map(entry => entry.path),
    environment: 'production',
    baseline_deploy_id: receipt.baseline_deploy_id,
    production_ready: false,
    reason: 'Static candidate only; hosted acceptance and function preservation remain required',
  }));
} finally { fs.rmSync(temporary, { recursive: true, force: true }); }
