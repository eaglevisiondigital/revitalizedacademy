#!/usr/bin/env node
'use strict';

// Prepare reviewed static overlays on the verified locked release.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Script } = require('node:vm');
const { execFileSync } = require('node:child_process');
const { ADVOCATE_OFFICE_EDITS, applyAdvocateOfficeEdits } = require('./advocate-workspace-label-edits.cjs');
const root = path.resolve(__dirname, '..');
const officeManifest = path.join(root, 'config/locked-deploy-6b08f18e7db6bef5873e5d1e.json');
const productionManifest = path.join(root, 'config/locked-deploy-6b12a2469d7be62c85611dff.json');
const ENROLLMENT_RELEASE_OVERLAYS = Object.freeze([
  'enroll.html', 'js/enrollment88-family.js', 'plans.html', 'member/index.html',
  'member/onboarding/index.html', 'member/onboarding/onboarding.js',
  'pay/index.html', 'pay/payment.css', 'pay/payment.js',
  'portal/index.html', 'portal/portal-client-lifecycle.js', 'portal/portal-payment-requests.js',
  'portal/portal-journey.js',
]);
// Locked modules include separate navigation, activation-link, CRM export and
// session guard changes. Only transplant the reviewed sections between markers.
// Each entry names [locked start, locked end, optional source start, source end].
const ENROLLMENT_EDITS = new Map([
  ['portal/portal.js', [
    ['    document.dispatchEvent(new CustomEvent("ra:contact-opened"', '  function closeContact()'],
  ]],
  ['portal/portal-client-foundation.js', [
    ['  let currentJourneyId = null;', '  function title(value)'],
    ['  async function loadFoundation(', '  async function copyActivationLink()'],
    ['  document.addEventListener("ra:contact-closed"', '  el("client-copy-activation").addEventListener'],
  ]],
  ['portal/portal-programs.js', [
    ['  const describe=(row)=>', '  async function load(){', '  const canEditCatalog='],
    ['    const {data,error}=await client.from("program_catalog")', '    if(!catalogTasks.current(task))',
     '    const session=portal.captureStaffSession?.();\n    if(!session)return;', '    if(error){summary.replaceChildren();'],
    ['    if(error){root.innerHTML=', '  const accessRoot=', '    if(error){summary.replaceChildren();'],
  ]],
  ['portal/portal-people-directory.js', [
    ['  let currentRows=[];', '  const selectedIds='],
    ['  async function load(){', '    const task=directoryTasks.begin();', '  function searchFilter(search){', '    const search=el("people-search-input")'],
    ['    if(search){', '    const type=el("people-type-filter")', '    if(search)q=q.or('],
    ['    const {data,error,count}=await q;', '    if(!directoryTasks.current(task)', undefined, '    if(error){\n      el("people-result-count")'],
  ]],
]);

function applyEnrollmentEdits(locked, file) {
  if (!ENROLLMENT_EDITS.has(file)) throw Error('Unexpected enrollment module: ' + file);
  const sourceFile = path.join(root, file);
  rejectSymlinks(sourceFile);
  if (!fs.lstatSync(sourceFile).isFile()) throw Error('Nonregular enrollment source file: ' + file);
  const source = fs.readFileSync(sourceFile, 'utf8');
  let text = locked.toString('utf8');
  function section(input, begin, end) {
    const left = input.indexOf(begin), right = input.indexOf(end);
    if (left < 0 || right <= left || left !== input.lastIndexOf(begin) || right !== input.lastIndexOf(end)) {
      throw Error('Expected one enrollment section in ' + file + ' from ' + begin + ' to ' + end);
    }
    return input.slice(left, right);
  }
  for (const [begin, end, from = begin, to = end] of ENROLLMENT_EDITS.get(file)) {
    const before = section(text, begin, end);
    const after = section(source, from, to);
    text = text.replace(before, () => after);
  }
  new Script(text, { filename: file });
  return Buffer.from(text);
}

const lockedPortalAssets = /src="portal(?:-mfa|-account)?\.js\?v=[^"]+"/g;

function portalAssetVersions(overlay, locked, coreHash) {
  const original = locked.toString('utf8').match(lockedPortalAssets);
  const candidate = overlay.toString('utf8');
  if (original?.length !== 3 || candidate.match(lockedPortalAssets)?.length !== original.length) {
    throw Error('Expected three locked portal asset references');
  }
  const versions = new Map(original.map(reference => [reference.split('?')[0], reference]));
  return Buffer.from(candidate.replace(lockedPortalAssets, reference => {
    const existing = versions.get(reference.split('?')[0]);
    if (!existing) throw Error('Missing locked portal asset reference');
    return existing.startsWith('src="portal.js?') ? 'src="portal.js?v=' + coreHash.slice(0, 16) + '"' : existing;
  }));
}
const OVERLAYS = Object.freeze([
  'portal/index.html',
  'portal/portal.js',
  'portal/portal-staff-onboarding.js',
  'portal/portal-staff-access.js',
  'portal/portal-permissions.js',
  'portal/portal-shell.js',
  'portal/portal-shell.css',
  'portal/portal-polish.css',
  'portal/health-hope-live.html',
  'portal/health-hope-live.js',
  'portal/health-hope-live.css',
  'portal/affiliate-office/app.mjs',
  'portal/affiliate-office/office.css',
  'portal/affiliate-office/live-office.mjs',
  'portal/affiliate-office/pages.mjs',
  'portal/affiliate-office/model.mjs',
  'portal/affiliate-office/hhl-adapter.mjs',
]);
const PORTAL_ADDITIONS = Object.freeze([
  'portal/portal-dashboard-switcher.js',
  'portal/portal-dashboard-switcher.css',
  'portal/affiliate-office/shell.css',
]);
const PAYMENT_OVERLAYS = Object.freeze([
  'member/onboarding/index.html',
  'member/onboarding/onboarding.js',
  'pay/index.html',
  'pay/payment.js',
  'pay/payment.css',
  'portal/portal-client-lifecycle.js',
  'portal/portal-payment-requests.js',
]);
const PAYMENT_ADDITIONS = Object.freeze([
  'pay/nmi-card.js',
  'pay/coaching/index.html',
  'pay/coaching/membership.js',
  'portal/portal-invoices.js',
  'portal/portal-coaching-membership.js',
]);
const RELEASE_ADDITIONS = Object.freeze([
  'brand-guide/index.html',
]);
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const lockedRecipeOptions = '<option value="breakfast">Breakfast</option><option value="lunch">Lunch</option>' +
  '<option value="dinner">Dinner</option><option value="snack">Snack</option><option value="beverage">Beverage</option>' +
  '<option value="other">Other</option>';
const additionalRecipeOptions = '<option value="remedy">Remedy</option><option value="desserts">Desserts</option>';
const recipeEdits = new Map([
  ['portal/portal-programs.js', [
    '<select id="content-meal-type">' + lockedRecipeOptions + '</select>',
    '<select id="content-meal-type">' + lockedRecipeOptions + additionalRecipeOptions + '</select>',
  ]],
]);

function applyRecipeEdit(bytes, file, [before, after]) {
  const text = bytes.toString('utf8');
  const start = text.indexOf(before);
  if (start < 0 || start !== text.lastIndexOf(before)) throw Error('Expected one locked meal-type marker in ' + file);
  return Buffer.from(text.slice(0, start) + after + text.slice(start + before.length));
}

function rejectSymlinks(value) {
  let current = path.resolve(value);
  while (true) {
    if (fs.existsSync(current) && fs.lstatSync(current).isSymbolicLink()) throw Error('Symlink paths are not accepted');
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
}

function prepare({
  source, output, includeRecipeMealTypes = false, includeReferralShareCards = false,
  includePortalAdditions = false, includeReleaseAdditions = false, productionPaymentRelease = false,
}) {
  if (!source || !output) throw Error('Explicit source and fresh output directories are required');
  source = path.resolve(source);
  output = path.resolve(output);
  rejectSymlinks(output);
  if (fs.existsSync(output)) throw Error('Output already exists; choose a fresh directory');
  if (!fs.statSync(path.dirname(output)).isDirectory()) throw Error('Output parent must exist');
  if (output === source || output.startsWith(source + path.sep)) throw Error('Output must be outside the locked snapshot');
  const manifestPath = productionPaymentRelease ? productionManifest : officeManifest;
  const verified = JSON.parse(execFileSync('python3', [
    path.join(__dirname, 'recover-locked-deploy.py'), '--manifest', manifestPath, '--verify-dir', source,
  ], { encoding: 'utf8' }));
  const manifestBytes = fs.readFileSync(manifestPath);
  if (digest(manifestBytes) !== verified.manifest_sha256) throw Error('Manifest changed during baseline verification');
  const baseline = JSON.parse(manifestBytes);
  if (verified.file_count !== baseline.file_count) throw Error('Verified file count mismatch');
  const overlays = new Set(productionPaymentRelease
    ? [...ENROLLMENT_RELEASE_OVERLAYS, ...ENROLLMENT_EDITS.keys()]
    : [...OVERLAYS, ...(includePortalAdditions ? PAYMENT_OVERLAYS : [])]);
  const expectedChanges = new Set([...overlays, ...(includeRecipeMealTypes ? recipeEdits.keys() : [])]);
  const planned = baseline.files.map(entry => {
    const overlay = overlays.has(entry.path);
    // These two Office modules have unrelated behavior changes in the repository.
    const officeEdit = !productionPaymentRelease && overlay && ADVOCATE_OFFICE_EDITS.has(entry.path);
    const enrollmentEdit = productionPaymentRelease && ENROLLMENT_EDITS.has(entry.path);
    const useRepoCopy = overlay && !officeEdit && !enrollmentEdit;
    const file = path.join(useRepoCopy ? root : source, entry.path);
    rejectSymlinks(file);
    if (!fs.lstatSync(file).isFile()) throw Error('Nonregular source file: ' + entry.path);
    const original = fs.readFileSync(file);
    const originalSha256 = digest(original);
    if (!useRepoCopy && (originalSha256 !== entry.sha256 || original.length !== entry.bytes)) throw Error('Baseline changed during preparation: ' + entry.path);
    const edit = includeRecipeMealTypes && recipeEdits.get(entry.path);
    let bytes = original;
    if (officeEdit) bytes = applyAdvocateOfficeEdits(original, entry.path);
    if (enrollmentEdit) bytes = applyEnrollmentEdits(original, entry.path);
    if (edit) bytes = applyRecipeEdit(bytes, entry.path, edit);
    return { path: entry.path, bytes, sha256: bytes === original ? originalSha256 : digest(bytes), before: entry.sha256 };
  });
  if (productionPaymentRelease) {
    const index = planned.find(entry => entry.path === 'portal/index.html');
    const core = planned.find(entry => entry.path === 'portal/portal.js');
    if (!index || !core) throw Error('Missing portal entry point or core module');
    const locked = fs.readFileSync(path.join(source, index.path));
    if (digest(locked) !== index.before) throw Error('Baseline changed during portal preparation');
    index.bytes = portalAssetVersions(index.bytes, locked, core.sha256);
    index.sha256 = digest(index.bytes);
  }
  const changes = planned.filter(entry => entry.sha256 !== entry.before).map(entry => ({
    path: entry.path, before_sha256: entry.before, after_sha256: entry.sha256, bytes: entry.bytes.length,
  }));
  if (changes.length !== expectedChanges.size || changes.some(entry => !expectedChanges.has(entry.path))) {
    throw Error('Prepared static changes do not match the reviewed overlay paths');
  }
  const baselinePaths = new Set(baseline.files.map(entry => entry.path));
  const shareCards = [];
  if (includeReferralShareCards) {
    const destinations = Object.keys(require('../config/referral-social-share.json'));
    for (const destination of destinations) {
      const asset = `assets/social-share/${destination}.png`;
      if (baselinePaths.has(asset)) throw Error('Share card would replace a locked asset: ' + asset);
      const file = path.join(root, asset);
      rejectSymlinks(file);
      if (!fs.lstatSync(file).isFile()) throw Error('Nonregular share card: ' + asset);
      const bytes = fs.readFileSync(file);
      shareCards.push({ path: asset, bytes, sha256: digest(bytes) });
    }
  }
  const additionGroups = [
    [productionPaymentRelease ? ['js/program-package.js'] : [], 'Program display'],
    [includePortalAdditions ? [...PORTAL_ADDITIONS, ...PAYMENT_ADDITIONS] : [], 'Portal addition'],
    [includeReleaseAdditions ? RELEASE_ADDITIONS : [], 'Release addition'],
  ];
  const additions = additionGroups.flatMap(([paths, label]) => paths.map(asset => {
    if (baselinePaths.has(asset)) throw Error(label + ' would replace a locked asset: ' + asset);
    const file = path.join(root, asset);
    rejectSymlinks(file);
    if (!fs.lstatSync(file).isFile()) throw Error('Nonregular ' + label.toLowerCase() + ': ' + asset);
    const bytes = fs.readFileSync(file);
    return { path: asset, bytes, sha256: digest(bytes) };
  }));
  fs.mkdirSync(output, { mode: 0o700 });
  try {
    const publicDirectory = path.join(output, 'public');
    fs.mkdirSync(publicDirectory);
    for (const directory of baseline.directories) fs.mkdirSync(path.join(publicDirectory, directory), { recursive: true });
    for (const entry of [...shareCards, ...additions]) {
      fs.mkdirSync(path.dirname(path.join(publicDirectory, entry.path)), { recursive: true });
    }
    for (const entry of [...planned, ...shareCards, ...additions]) {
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
      candidate_files: planned.length + shareCards.length + additions.length,
      unchanged_files: planned.length - changes.length,
      added_files: [...shareCards, ...additions].map(entry => ({ path: entry.path, sha256: entry.sha256, bytes: entry.bytes.length })),
      removed_files: [], changes,
      remaining_release_gates: [
        'Hosted synthetic Office session, response contract and render acceptance',
        ...(includeRecipeMealTypes ? ['Confirmed production recipe constraint and hosted Remedy and Desserts acceptance'] : []),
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

module.exports = { prepare, OVERLAYS, ENROLLMENT_EDITS, applyEnrollmentEdits };
