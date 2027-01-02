'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { ADVOCATE_OFFICE_EDITS } = require('../scripts/advocate-workspace-label-edits.cjs');

const deployId = '6b08f18e7db6bef5873e5d1e';
const index = 'portal/index.html';
const programs = 'portal/portal-programs.js';
const sharedShell = 'portal/affiliate-office/shell.css';
const brandGuide = 'brand-guide/index.html';
const shareCatalog = 'config/referral-social-share.json';
const shareCards = Object.keys(require('../' + shareCatalog)).map(destination => `assets/social-share/${destination}.png`);
const officeOverlays = [
  index,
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
  'portal/affiliate-office/office.css',
  'portal/affiliate-office/pages.mjs',
  'portal/affiliate-office/model.mjs',
  'portal/affiliate-office/hhl-adapter.mjs',
];
const officeModuleEdits = [
  'portal/affiliate-office/app.mjs',
  'portal/affiliate-office/live-office.mjs',
];
const portalAdditions = [
  'portal/portal-dashboard-switcher.js',
  'portal/portal-dashboard-switcher.css',
  sharedShell,
];
const paymentOverlays = [
  'member/onboarding/index.html',
  'member/onboarding/onboarding.js',
  'pay/index.html',
  'pay/payment.js',
  'pay/payment.css',
  'portal/portal-client-lifecycle.js',
  'portal/portal-payment-requests.js',
];
const paymentAdditions = [
  'pay/nmi-card.js', 'pay/coaching/index.html', 'pay/coaching/membership.js',
  'portal/portal-invoices.js', 'portal/portal-coaching-membership.js',
];
const labels = ['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Beverage', 'Other'];
const options = names => names.map(label => '<option value="' + label.toLowerCase() + '">' + label + '</option>').join('');
const selector = html => html.match(/<select id="content-meal-type">[\s\S]*?<\/select>/)[0];

function fixture(t, additionalLockedFiles = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-meal-recovery-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const locked = path.join(root, 'locked');
  const lockedDirectories = [...new Set([
    'member', 'member/onboarding', 'portal', 'portal/affiliate-office', 'pay',
    ...Object.keys(additionalLockedFiles).map(path.dirname).filter(dir => dir !== '.'),
  ])];
  for (const directory of ['config', 'scripts', 'member/onboarding', 'portal/affiliate-office', 'pay/coaching', 'brand-guide', ...lockedDirectories.map(dir => 'locked/' + dir)]) {
    fs.mkdirSync(path.join(root, directory), { recursive: true });
  }
  for (const script of ['prepare-office-static.cjs', 'advocate-workspace-label-edits.cjs', 'recover-locked-deploy.py']) {
    fs.copyFileSync(path.join(__dirname, '../scripts', script), path.join(root, 'scripts', script));
  }
  fs.mkdirSync(path.join(root, 'assets/social-share'), { recursive: true });
  for (const file of [
    ...officeOverlays, ...officeModuleEdits, ...portalAdditions, ...paymentOverlays, ...paymentAdditions,
    shareCatalog, ...shareCards, brandGuide,
  ]) {
    fs.copyFileSync(path.join(__dirname, '..', file), path.join(root, file));
  }
  const baseline = {
    ...Object.fromEntries([...officeOverlays, ...paymentOverlays].map(file => [file, '// locked ' + file + '\n'])),
    ...Object.fromEntries(officeModuleEdits.map(file => [file, [
      '// Preserve locked Office behavior',
      ...ADVOCATE_OFFICE_EDITS.get(file).map(([before]) => before),
    ].join('\n')])),
    [index]: '<script defer src="portal-programs.js?v=180"></script>\n<!-- locked portal markup -->\n',
    [programs]: 'const guard = portal.createAuthenticatedTaskGuard();\nconst form = \'<select id="content-meal-type">' + options(labels) + '</select>\';\n',
    'index.html': 'unrelated locked static file',
    ...additionalLockedFiles,
  };
  const files = Object.entries(baseline).map(([pathName, bytes]) => {
    fs.writeFileSync(path.join(locked, pathName), bytes);
    return { path: pathName, bytes: Buffer.byteLength(bytes), sha256: createHash('sha256').update(bytes).digest('hex') };
  });
  fs.writeFileSync(path.join(root, 'config', 'locked-deploy-' + deployId + '.json'), JSON.stringify({
    schema_version: 1, deploy_id: deployId, archive_sha256: '0'.repeat(64), archive_bytes: 1,
    file_count: files.length, directory_count: lockedDirectories.length,
    total_bytes: files.reduce((sum, file) => sum + file.bytes, 0),
    directories: lockedDirectories, files,
  }));
  return { root, locked, baseline };
}

test('the Office release stages the exact reviewed overlays and additions', t => {
  const { root, locked, baseline } = fixture(t);
  const { prepare } = require(path.join(root, 'scripts/prepare-office-static.cjs'));
  const output = path.join(root, 'office-release');
  const evidence = prepare({
    source: locked, output, includeRecipeMealTypes: true, includeReferralShareCards: true,
    includePortalAdditions: true, includeReleaseAdditions: true,
  });
  const built = file => fs.readFileSync(path.join(output, 'public', file), 'utf8');
  const additions = [...shareCards, ...portalAdditions, ...paymentAdditions, brandGuide];
  assert.deepEqual(evidence.changes.map(change => change.path).sort(), [...officeOverlays, ...officeModuleEdits, ...paymentOverlays, programs].sort());
  assert.deepEqual(evidence.added_files.map(file => file.path), additions);
  assert.equal(evidence.candidate_files, Object.keys(baseline).length + additions.length);
  assert.equal(evidence.production_ready, false);
  for (const file of [...officeOverlays, ...paymentOverlays, ...additions]) {
    assert.deepEqual(fs.readFileSync(path.join(output, 'public', file)), fs.readFileSync(path.join(root, file)), file);
  }
  for (const change of evidence.changes) {
    const before = fs.readFileSync(path.join(locked, change.path));
    const after = fs.readFileSync(path.join(output, 'public', change.path));
    assert.equal(change.before_sha256, createHash('sha256').update(before).digest('hex'), change.path);
    assert.equal(change.after_sha256, createHash('sha256').update(after).digest('hex'), change.path);
    assert.equal(change.bytes, after.length, change.path);
  }
  assert.deepEqual(evidence.added_files, additions.map(file => {
    const bytes = fs.readFileSync(path.join(output, 'public', file));
    return { path: file, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length };
  }));
  assert.deepEqual(evidence.removed_files, []);
  const guide = built(brandGuide);
  assert.match(guide, /<meta\b[^>]*\bname="robots"[^>]*\bcontent="noindex,\s*nofollow"/i);
  const pdf = guide.match(/href="data:application\/pdf;base64,([A-Za-z0-9+/=]+)"\s+download="RVA-Brand-Guide\.pdf"/);
  const markdown = guide.match(/href="data:text\/markdown;charset=utf-8;base64,([A-Za-z0-9+/=]+)"\s+download="RVA-Brand-Guide\.md"/);
  assert.ok(pdf, 'the packaged guide embeds a PDF download');
  assert.ok(markdown, 'the packaged guide embeds a Markdown download');
  assert.equal(Buffer.from(pdf[1], 'base64').toString('ascii', 0, 5), '%PDF-');
  assert.ok(Buffer.from(markdown[1], 'base64').toString('utf8').trim(), 'the embedded Markdown is non-empty');
  assert.match(built('portal/health-hope-live.html'), /id="hhl-dashboard-switcher" data-dashboard-switcher/);
  for (const file of officeModuleEdits) {
    assert.equal(built(file), [
      '// Preserve locked Office behavior',
      ...ADVOCATE_OFFICE_EDITS.get(file).map(([, after]) => after),
    ].join('\n'));
    assert.equal(fs.readFileSync(path.join(locked, file), 'utf8'), baseline[file]);
  }
  assert.match(built('portal/affiliate-office/live-office.mjs'), /root: host,\s+dashboardControls,/);
  assert.match(built('portal/affiliate-office/app.mjs'), /signOut\.before\(dashboardControls\)/);
  const html = built(index);
  assert.match(html, /Advocate Office/);
  assert.doesNotMatch(html, /Affiliate Office/);
  assert.match(html, /src="portal-programs\.js\?v=182-articles-2-habit-quick-1-fitness"/);
  const expected = '<select id="content-meal-type">' + options([...labels, 'Remedy', 'Desserts']) + '</select>';
  assert.equal(built(programs), baseline[programs].replace(selector(baseline[programs]), expected));
  assert.equal(selector(fs.readFileSync(path.join(__dirname, '..', programs), 'utf8')), expected);
  assert.equal(built('index.html'), baseline['index.html']);
  assert.equal(fs.readFileSync(path.join(locked, programs), 'utf8'), baseline[programs]);
});

test('a release addition cannot replace a locked file', t => {
  const { root, locked, baseline } = fixture(t, { [brandGuide]: 'locked brand guide' });
  const { prepare } = require(path.join(root, 'scripts/prepare-office-static.cjs'));
  const output = path.join(root, 'office-static');
  assert.throws(() => prepare({ source: locked, output, includeReleaseAdditions: true }), {
    message: 'Release addition would replace a locked asset: ' + brandGuide,
  });
  assert.equal(fs.existsSync(output), false);
  assert.equal(fs.readFileSync(path.join(locked, brandGuide), 'utf8'), baseline[brandGuide]);
});

test('standalone Office recovery copies the reviewed Office files and keeps locked recipes', t => {
  const { root, locked, baseline } = fixture(t);
  const output = path.join(root, 'office-static');
  const receipt = JSON.parse(execFileSync(process.execPath, ['scripts/prepare-office-static.cjs', '--source', locked, '--output', output], {
    cwd: root, encoding: 'utf8',
  }));
  assert.deepEqual(receipt.changes.map(change => change.path).sort(), [...officeOverlays, ...officeModuleEdits].sort());
  assert.deepEqual(receipt.added_files, []);
  for (const file of officeOverlays) {
    assert.deepEqual(fs.readFileSync(path.join(output, 'public', file)), fs.readFileSync(path.join(root, file)), file);
  }
  assert.equal(fs.readFileSync(path.join(output, 'public', programs), 'utf8'), baseline[programs]);
});

test('prepare rejects a reviewed shell overlay whose bytes do not change the locked snapshot', t => {
  const { root, locked } = fixture(t);
  const shell = 'portal/portal-shell.css';
  fs.copyFileSync(path.join(locked, shell), path.join(root, shell));
  const { prepare } = require(path.join(root, 'scripts/prepare-office-static.cjs'));
  const output = path.join(root, 'office-static');
  assert.throws(() => prepare({ source: locked, output, includePortalAdditions: true }),
    /Prepared static changes do not match the reviewed overlay paths/);
  assert.equal(fs.existsSync(output), false);
});

test('prepare rejects a new shell asset if its path already exists in the locked snapshot', t => {
  const { root, locked } = fixture(t, { [sharedShell]: 'existing locked stylesheet' });
  const { prepare } = require(path.join(root, 'scripts/prepare-office-static.cjs'));
  const output = path.join(root, 'office-static');
  assert.throws(() => prepare({ source: locked, output, includePortalAdditions: true }),
    { message: 'Portal addition would replace a locked asset: ' + sharedShell });
  assert.equal(fs.existsSync(output), false);
});

test('historical enrollment overlay preserves locked session guards on its original snapshot', t => {
  const releaseId = '6b12a2469d7be62c85611dff';
  const directory = 'portal/portal-people-directory.js';
  const foundation = 'portal/portal-client-foundation.js';
  const core = 'portal/portal.js';
  const journey = 'portal/portal-journey.js';
  const extraOverlays = ['enroll.html', 'js/enrollment88-family.js', 'plans.html', 'member/index.html', journey];
  const lockedScripts = {
    [core]: `function dispatch() {
    document.dispatchEvent(new CustomEvent("ra:contact-opened", { detail: { contactId, contact } }));
  }
  function closeContact() { lockedNavigation(); }`,
    [foundation]: `  let currentJourneyId = null;
  function title(value) { return value; }
  async function loadFoundation() {}
  async function copyActivationLink() { lockedActivation(); }
  document.addEventListener("ra:contact-closed", () => {});
  el("client-copy-activation").addEventListener("click", copyActivationLink);`,
    [programs]: `  const describe=(row)=>row.name;
  async function load(){
    const task=catalogTasks.begin();
    if(!task)return;
    const {data,error}=await client.from("program_catalog");
    if(!catalogTasks.current(task))return;
    if(error){root.innerHTML="error";}
  }
  const accessRoot=lockedProgramAccess();`,
    [directory]: `  let currentRows=[];
  const selectedIds=new Set();
  async function load(){
    const task=directoryTasks.begin();
    if(!task||portal.hasPermission?.("crm.view")!==true)return;
    const search=el("people-search-input").value.trim();
    let q=client.from("admin_people_directory");
    if(search){q=q.or("oldFilter");}
    const type=el("people-type-filter").value;
    const {data,error,count}=await q;
    if(!directoryTasks.current(task)||portal.hasPermission?.("crm.view")!==true)return;
  }
  function exportCsv(){ lockedCsvAudit(); }`,
  };
  const versions = [
    '<script src="portal-mfa.js?v=locked-mfa"></script>',
    '<script src="portal.js?v=locked-portal"></script>',
    '<script src="portal-account.js?v=locked-account"></script>',
  ];
  const { root, locked, baseline } = fixture(t, {
    ...Object.fromEntries(extraOverlays.map(file => [file, 'locked ' + file])),
    ...lockedScripts,
    [index]: versions.join('\n'),
  });
  for (const file of [...extraOverlays, ...Object.keys(lockedScripts), 'js/program-package.js']) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.copyFileSync(path.join(__dirname, '..', file), path.join(root, file));
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'config', 'locked-deploy-' + deployId + '.json')));
  manifest.deploy_id = releaseId;
  fs.writeFileSync(path.join(root, 'config', 'locked-deploy-' + releaseId + '.json'), JSON.stringify(manifest));
  const { prepare } = require(path.join(root, 'scripts/prepare-office-static.cjs'));
  const output = path.join(root, 'enrollment-candidate');
  const receipt = prepare({ source: locked, output, productionPaymentRelease: true });
  const built = file => fs.readFileSync(path.join(output, 'public', file), 'utf8');
  assert.equal(receipt.baseline_deploy_id, releaseId);
  assert.deepEqual(receipt.changes.map(change => change.path).sort(), [index, ...extraOverlays, ...paymentOverlays, ...Object.keys(lockedScripts)].sort());
  assert.deepEqual(receipt.added_files.map(change => change.path), ['js/program-package.js']);
  assert.match(built('js/program-package.js'), /public_program_packages/);
  assert.equal(built('index.html'), baseline['index.html']);
  assert.equal(built(journey), fs.readFileSync(path.join(root, journey), 'utf8'));
  assert.match(built(core), /enrollmentStatus: enrollment\?\.status/);
  assert.match(built(core), /lockedNavigation/);
  assert.match(built(foundation), /ra:client-foundation-loaded/);
  assert.match(built(foundation), /lockedActivation/);
  assert.match(built(programs), /staff_update_program/);
  assert.match(built(programs), /catalogTasks\.begin\(\)[\s\S]*metadata,updated_at[\s\S]*catalogTasks\.current\(task\)/);
  assert.match(built(programs), /lockedProgramAccess/);
  assert.match(built(directory), /directoryTasks\.begin\(\)[\s\S]*q\.or\(searchFilter\(search\)\)[\s\S]*directoryTasks\.current\(task\)/);
  assert.match(built(directory), /lockedCsvAudit/);
  assert.doesNotMatch(built(directory), /oldFilter/);
  const portal = built(index);
  const coreVersion = createHash('sha256').update(built(core)).digest('hex').slice(0, 16);
  assert.ok(portal.includes('src="portal.js?v=' + coreVersion + '"'));
  for (const reference of versions.filter(line => !line.includes('portal.js?'))) {
    assert.ok(portal.includes(reference.match(/src="[^"]+"/)[0]));
  }
  for (const [asset, version] of [[programs, '182-articles-2-habit-quick-1-fitness'], [directory, '20270102-marker'], [journey, 119], [foundation, 'primary-20270101'], ['portal/portal-client-lifecycle.js', 106]]) {
    assert.ok(portal.includes('src="' + path.basename(asset) + '?v=' + version + '"'), asset);
  }
  assert.match(portal, /id="lifecycle-request-payment"/);
  const { applyEnrollmentEdits } = require(path.join(root, 'scripts/prepare-office-static.cjs'));
  assert.throws(() => applyEnrollmentEdits(Buffer.from(lockedScripts[core].repeat(2)), core), /Expected one enrollment section/);
  assert.throws(() => applyEnrollmentEdits(Buffer.from('missing catalog'), programs), /Expected one enrollment section/);
});
