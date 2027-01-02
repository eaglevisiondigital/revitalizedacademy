'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { Script } = require('node:vm');
const release = require('../config/release-338-public-files.json');
const reconcile = require('./release-338-portal.cjs');
const root = path.resolve(__dirname, '..');
const sha = (bytes, algorithm = 'sha256') => createHash(algorithm).update(bytes).digest('hex');

function regularFile(base, file) {
  const name = path.join(base, file);
  if (!name.startsWith(base + path.sep) || fs.realpathSync(name) !== name || !fs.lstatSync(name).isFile()) {
    throw Error('Unsafe static asset: ' + file);
  }
  return fs.readFileSync(name);
}

function readInventory(source) {
  // Full release builds require every locked byte. Keep Netlify's internal
  // function bundles out of the static publish tree.
  const files = [];
  for (const file of fs.readdirSync(source, { recursive: true })) {
    if (file.startsWith('.netlify/')) continue;
    if (fs.lstatSync(path.join(source, file)).isDirectory()) continue;
    const data = regularFile(source, file);
    files.push({ path: '/' + file, size: data.length, sha: sha(data, 'sha1') });
  }
  return files;
}

function verifyInventory(files) {
  // Netlify identifies immutable deploy files by SHA-1. Pin the complete
  // ordered [path, byte length, SHA-1] inventory with SHA-256, including
  // every file outside the overlay. A different deploy must be reviewed.
  if (files.some(entry => !entry.path.startsWith('/') || (entry.deploy_id && entry.deploy_id !== release.deploy_id))) {
    throw Error('Unexpected Netlify deploy or file path');
  }
  const inventory = files.filter(entry => !entry.path.startsWith('/.netlify/'))
    .map(({ path: name, size, sha }) => [name.slice(1), size, sha])
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  if (inventory.length !== release.static_files || sha(JSON.stringify(inventory)) !== release.inventory_sha256) {
    throw Error('Static inventory differs from locked deploy ' + release.deploy_id);
  }
  return new Map(inventory.map(([file, size, hash]) => [file, { size, hash }]));
}

function reviewedPaths() {
  if (release.community_like.length !== 1 || release.community_like[0] !== 'member/community/board.css') {
    throw Error('Unexpected Community Like replacement');
  }
  // The Wins controls in portal/index.html require both the manager and member modules.
  if (release.community_wins.length !== 5) throw Error('Incomplete Community Wins replacement');
  if (JSON.stringify(release.member_recovery) !== JSON.stringify([
    'portal/portal-member-recovery.js', 'member/password-reset.html',
  ])) {
    throw Error('Unexpected member recovery assets');
  }
  const paths = [...release.review_338, ...release.program_library, ...release.review_342, ...release.review_343,
    ...release.community_like, ...release.community_wins, ...release.member_recovery];
  if (release.review_338.length !== 84 || release.program_library.length !== 3 || release.review_342.length !== 12 || release.review_343.length !== 5 || new Set(paths).size !== paths.length) {
    throw Error('Incomplete or duplicate release paths');
  }
  // Validate each additional overlay against its own exact list.
  function addReviewedFiles(files, approved) {
    if (JSON.stringify(files) !== JSON.stringify(approved) || files.some(file => paths.includes(file))) {
      throw Error('Unexpected reviewed assets');
    }
    paths.push(...files);
  }
  addReviewedFiles(release.vitality_referral, ['js/vitality-resume.js']);
  addReviewedFiles(release.roadmap_copy, ['js/roadmap-copy.js']);
  addReviewedFiles(release.local_day, ['member/navigation/local-day.js', 'member/challenges/index.html']);
  const corrections = release.acceptance_corrections;
  // Check the existing groups without adding duplicate entries to the overlay.
  for (const file of corrections.existing) {
    if (!paths.includes(file)) throw Error('Missing acceptance correction: ' + file);
  }
  addReviewedFiles(corrections.added, ['member/profile-preferences.js']);
  addReviewedFiles(release.coaching_links, [
    'member/coaching/index.html', 'member/coaching/coaching.js', 'member/coaching/coaching.css',
    'member/messages/links.js',
  ]);
  addReviewedFiles(release.meal_capture, ['member/client-meal-photo.js']);
  if (release.nutrition_logging) addReviewedFiles(release.nutrition_logging, [
    'member/detox/index.html',
    'member/detox/markers.css',
    'member/detox/markers.js',
    'member/detox/checkin.js',
    'member/nutrition/food-search.css',
    'member/nutrition/food-search.js',
    'js/diary-preferences.js',
    'member/nutrition/highlights.css',
    'member/nutrition/highlights.js',
    'member/nutrition/bowel-logging.js',
    'member/nutrition/personal-foods.js', 'portal/portal-coach-meals.js', 'portal/portal-nutrition-review.js',
  ]);
  if (release.advisor_nutrition) addReviewedFiles(release.advisor_nutrition, ['member/ai-coach/ai-coach.js']);
  addReviewedFiles(release.member_workouts, [
    'member/workouts/index.html', 'member/workouts/route.js',
    'member/workouts/client-workouts.js', 'member/workouts/client-workouts.css',
  ]);
  addReviewedFiles(release.fitness_journal, [
    'js/exercise-picker.js',
    'member/workouts/fitness.js',
    'portal/portal-coach-fitness.js',
    'member/workouts/fitness.css',
    'member/workouts/journal.js',
    'member/workouts/journal.css',
    'portal/portal-content-composition.js',
  ]);
  // The Progress module and coach scripts are already reviewed separately.
  const weekly = [
    'member/progress/index.html', 'member/progress/page.js',
    'member/progress/weekly-checkin.css', 'portal/portal-coaching.css',
  ];
  if (JSON.stringify(release.weekly_checkin) !== JSON.stringify(weekly) || weekly.some(file => paths.includes(file))) {
    throw Error('Incomplete or unexpected weekly check-in assets');
  }
  paths.push(...weekly);
  addReviewedFiles(release.test_account_marker, ['portal/portal-people.css']);
  addReviewedFiles(release.advocate_assignment, ['portal/portal-referrals.js', 'portal/portal-referrals.css']);
  addReviewedFiles(release.personal_wins, ['js/personal-wins.js', 'css/personal-wins.css']);
  addReviewedFiles(release.biometrics, ['member/progress/biometrics.css']);
  addReviewedFiles(release.justyn_round, [
    'portal/portal-contact-details.js', 'portal/affiliate-office/live-operations.mjs',
    'plans.html', 'js/enrollment88-family.js', 'health-profile.html', 'js/health-profile107-bridge.js', 'js/health-profile91-data-3.js', 'js/health-profile91-engine.js',
  ]);
  const publicFile = /^(?:assets\/fonts\/noto-sans\/[\w-]+\.(?:woff2|txt)|health-hope-live\.html|health-profile\.html|plans\.html|css\/[\w-]+\.css|js\/[\w-]+\.js|member\/(?:[\w-]+\/)*[\w-]+\.(?:html|m?js|css|png)|portal\/(?:affiliate-office\/)?[\w-]+\.(?:html|m?js|css))$/;
  for (const file of paths) {
    if (!publicFile.test(file) || file.includes('..') || /(?:payment|invoice|billing|checkout|onboarding)/i.test(file)) {
      throw Error('Unapproved release path: ' + file);
    }
  }
  // Keep the media exception limited to these five local movement examples.
  addReviewedFiles(release.workout_demos, [
    'member/workouts/demos/calf-raise.mp4', 'member/workouts/demos/hollow-hold.mp4',
    'member/workouts/demos/pull-up.mp4', 'member/workouts/demos/push-up.mp4', 'member/workouts/demos/squat.mp4',
  ]);
  // Permit the root homepage only in this exact group, without broadening publicFile.
  addReviewedFiles(release.homepage_hero, ['index.html', 'css/hero54.css', 'css/header-glass.css', 'js/app.js']);
  // The optional profile prompt uses the pinned onboarding file as its base.
  addReviewedFiles(corrections.reconciled, ['member/onboarding/onboarding.js']);
  // Only these entry pages and styles extend the onboarding allowlist.
  // The isolated lesson player and Wins import stay in the preview build.
  addReviewedFiles(release.audit_411, [
    'enrollment-thank-you.html', 'member/app/pending-agreement.js', 'member/index.html',
    'member/onboarding/index.html', 'member/onboarding/onboarding.css',
    'portal/portal-dashboard-switcher.js', 'portal/portal-people.js', 'portal/portal.js',
  ]);
  // Keep the live tier selector and the locked staff modules' independent changes.
  addReviewedFiles(release.foundations_pricing, [
    'enroll.html', 'js/foundations-pricing.js', 'portal/portal-client-foundation.js',
    'portal/portal-client-lifecycle.js', 'portal/portal-agreements.js',
  ]);
  // These exact replacements are outside the original review. Do not relax
  // the exclusion of other billing, checkout, invoice or payment files.
  addReviewedFiles(release.coaching_checkout, ['pay/coaching/index.html', 'pay/coaching/membership.js']);
  // Ship the reviewed invoice handler instead of restoring the old fixed-price dialog.
  addReviewedFiles(release.enrollment_invoice, ['portal/portal-invoices.js']);
  const nmi = release.nmi_only;
  const approved = new Set([
    'journey/index.html', 'journey/journey107.js', 'js/environment.js',
    'member/billing.js', 'member/member110.js', 'pay/index.html', 'pay/payment.js',
    'portal/portal-billing.js', 'portal/portal-client-billing.js',
    'portal/portal-overrides.js', 'portal/portal-payment-requests.js',
  ]);
  if (nmi.length !== approved.size || nmi.some(file => !approved.delete(file) || paths.includes(file))) {
    throw Error('Incomplete or unapproved NMI replacement');
  }
  const copy = release.copy_corrections;
  if (copy.length !== 1 || copy[0] !== 'js/health-profile91-data-2.js' || paths.includes(copy[0])) {
    throw Error('Unexpected intake copy correction');
  }
  const progress = release.member_progress;
  if (progress.length !== 1 || progress[0] !== 'member/progress/progress.js' || paths.includes(progress[0])) {
    throw Error('Unexpected member progress replacement');
  }
  return [...paths, ...nmi, ...copy, ...progress];
}

function overlayAsset(file, source, before) {
  const bytes = regularFile(root, file);
  if (/\.(?:html|m?js)$/.test(file) && /justyn_test_|review_sync_my_|hhl_test_|deploy-preview-\d+--/.test(bytes)) {
    throw Error('Preview code in production overlay: ' + file);
  }
  if (!reconcile.has(file)) return bytes;
  const locked = regularFile(source, file);
  if (!before || sha(locked) !== release.preserve[file] || sha(locked, 'sha1') !== before.hash) {
    throw Error('Review changed locked module: ' + file);
  }
  const text = reconcile.get(file)(bytes.toString('utf8'), locked.toString('utf8'));
  if (file.endsWith('.js')) new Script(text, { filename: file });
  if (file === 'portal/portal-client-lifecycle.js') {
    // Preserve the locked enrollment permissions and steps, adding the same
    // contact-level review used when the drawer starts or refreshes locally.
    const step = "status('lifecycle-next',nextStep())";
    if (!text.includes('function enrollmentNextStep()') || !text.includes(step)) throw Error('Review the locked payment guidance');
    const reviewed = text.replaceAll(step, "status('lifecycle-next',enrollmentNextStep())");
    new Script(reviewed, { filename: file });
    return Buffer.from(reviewed);
  }
  return Buffer.from(text);
}

// Overlay-only proof consumes the pinned Netlify files listing plus the
// raw locked inputs. It cannot produce a publish directory. The regular
// production builder always supplies a full verified directory, never metadata.
function prepare({ source, output, inventoryFile }) {
  source = path.resolve(source);
  output = path.resolve(output);
  if (fs.realpathSync(source) !== source || fs.realpathSync(path.dirname(output)) !== path.dirname(output) ||
      output === source || output.startsWith(source + path.sep) || fs.existsSync(output)) {
    throw Error('Use a fresh output outside the locked snapshot and no symlinks');
  }
  const files = inventoryFile ? JSON.parse(fs.readFileSync(inventoryFile, 'utf8')) : readInventory(source);
  const baseline = verifyInventory(files);
  const overlay = new Map();
  for (const file of reviewedPaths()) {
    const bytes = overlayAsset(file, source, baseline.get(file));
    overlay.set(file, bytes);
  }

  return writeCandidate({ source, output, baseline, overlay, inventoryFile });
}

function writeCandidate({ source, output, baseline, overlay, inventoryFile }) {
  // The Founder queue is a locked asset. Extend the same script in a full
  // candidate and include the edit in the static receipt. Inventory-only
  // reviews lack its bytes and cannot stand in for this build.
  const queue = 'portal/v3-founder-review/founder.js';
  if (!inventoryFile && baseline.has(queue)) {
    const input = regularFile(source, queue);
    if (sha(input, 'sha1') !== baseline.get(queue).hash) throw Error('Changed Founder queue input');
    const script = Buffer.from(require('./founder-queue.cjs').compose(input.toString('utf8')));
    const page = overlay.get('portal/index.html').toString('utf8');
    const reference = queue + '?v=' + sha(input).slice(0, 16);
    if (page.split(reference).length !== 2) throw Error('Missing or duplicate Founder queue');
    overlay.set(queue, script);
    overlay.set('portal/index.html', Buffer.from(page.replace(reference, queue + '?v=' + sha(script).slice(0, 16))));
  }
  const receipt = {
    stage: inventoryFile ? 'overlay-only' : 'static-only-candidate',
    production_ready: false, function_bundles_included: false,
    baseline_deploy_id: release.deploy_id, baseline_inventory_sha256: release.inventory_sha256,
    baseline_static_files: baseline.size, candidate_files: 0, unchanged_files: 0,
    changes: [], added_files: [], removed_files: [], packaged: [],
  };
  fs.mkdirSync(output, { mode: 0o700 });
  try {
    const directory = path.join(output, inventoryFile ? 'overlay' : 'public');
    const paths = inventoryFile ? overlay.keys() : new Set([...baseline.keys(), ...overlay.keys()]);
    for (const file of paths) {
      const before = baseline.get(file);
      const bytes = overlay.get(file) ?? regularFile(source, file);
      const after = sha(bytes, 'sha1');
      if (!overlay.has(file) && (after !== before.hash || bytes.length !== before.size)) {
        throw Error('Locked file changed during preparation: ' + file);
      }
      const target = path.join(directory, file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, bytes, { flag: 'wx' });
      const written = regularFile(directory, file);
      if (!written.equals(bytes)) throw Error('Written file mismatch: ' + file);
      receipt.candidate_files++;
      if (overlay.has(file)) {
        const record = { path: file, bytes: written.length, sha256: sha(written) };
        if (!before) receipt.added_files.push(record);
        else if (before.hash !== after) receipt.changes.push({ ...record, before_sha1: before.hash });
        receipt.packaged.push({ ...record, operation: !before ? 'add' : before.hash === after ? 'retain' : 'update' });
      }
      if (before?.hash === after) receipt.unchanged_files++;
    }
    if (receipt.packaged.length !== overlay.size) throw Error('Incomplete review overlay');
    fs.writeFileSync(path.join(output, 'static-recovery-evidence.json'), JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
    return receipt;
  } catch (error) {
    fs.rmSync(output, { recursive: true, force: true });
    throw error;
  }
}

// Git builds have no private snapshot. Verify the same inventory and materialize
// only the bytes actually consumed by the release. Explicit snapshots above
// still require the entire original tree, including Netlify's generated config.
async function preparePublic({ source, output }) {
  const rows = require('../config/release-338-inventory.json');
  const baseline = verifyInventory(rows.map(([file, size, sha]) => ({ path: '/' + file, size, sha })));
  baseline.delete('netlify.toml'); // generated by Netlify, never served as a site asset
  const paths = reviewedPaths();
  const { restore } = require('./restore-public-assets.cjs');
  const cached = await restore({ source, baseline, paths });
  const overlay = new Map();
  for (const file of paths) {
    overlay.set(file, cached.get(file) ?? overlayAsset(file, source, baseline.get(file)));
  }
  return writeCandidate({ source, output, baseline, overlay });
}

module.exports = { prepare, preparePublic, reviewedPaths, verifyInventory };
if (require.main === module) {
  const [mode, source, inventoryFile, output] = process.argv.slice(2);
  if (mode !== '--overlay' || !output || process.argv.length !== 6) {
    throw Error('Usage: node scripts/prepare-release-338.cjs --overlay LOCKED_ROOT NETLIFY_FILES_JSON FRESH_OUTPUT');
  }
  const result = prepare({ source, output, inventoryFile });
  console.log(JSON.stringify(result.packaged, null, 2));
}
