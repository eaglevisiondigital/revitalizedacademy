'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { preparePublic } = require('../prepare-release-338.cjs');

// Check the complete static candidate privately. Only the two member screens
// and their dependencies belong on the PR preview, with staging bindings.
module.exports = async function agreementPreview(env, config, output) {
  assert.equal(env.NETLIFY, 'true');
  assert.equal(env.SITE_ID, 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06');
  assert.match(env.COMMIT_REF, /^[a-f0-9]{40}$/);
  assert.equal(config.environment, 'staging');
  assert.equal(config.projectRef, 'bvooallokgfktssadsrv');
  assert.deepEqual(config.fallbackOrigins, [env.DEPLOY_PRIME_URL]);
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'agreement-preview-'));
  try {
    const candidate = path.join(temp, 'candidate');
    const receipt = await preparePublic({ source: path.join(temp, 'locked'), output: candidate });
    const script = 'member/onboarding/onboarding.js';
    const onboarding = receipt.packaged.find(entry => entry.path === script);
    assert.equal(onboarding.sha256, 'c1342ce93c7b374955dbdc79e1b7708d4c1b09f2eccbb5c1bd4a120b681cfe72');
    const files = [
      'member/index.html', 'member/onboarding/index.html', 'member/onboarding/onboarding.css', script,
      'member/profile-preferences.js', 'member/profile-photo/profile-photo.js',
      'member/navigation/member-dock.css', 'member/navigation/member-dock.js',
      'member/app/index.html', 'member/app/client-home.css', 'member/app/client-shell.js',
      'member/app/dashboard-view.js', 'member/app/health-mission.css', 'member/app/health-mission.js',
      'member/app/home-profile-photo.js', 'member/app/member-intake.css', 'member/app/member-intake.js',
      'member/app/member-profile-age.css', 'member/app/pending-agreement.js',
      'css/dashboard-splash.css', 'css/review-standard.css', 'assets/images/revitalized-icon-approved.png',
      'assets/images/revitalized-logo-dark-approved-v69.png', 'assets/images/revitalized-logo-light-approved.png',
      ...receipt.packaged.map(entry => entry.path).filter(file => file.startsWith('assets/fonts/noto-sans/')),
    ];
    fs.mkdirSync(output);
    for (const file of files) {
      const target = path.join(output, file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(path.join(candidate, 'public', file), target);
    }
    fs.mkdirSync(path.join(output, 'js'));
    fs.copyFileSync(require.resolve('../../js/environment.js'), path.join(output, 'js/environment.js'));
    fs.writeFileSync(path.join(output, 'runtime-config.js'), 'window.RVA_PUBLIC_CONFIG = ' + JSON.stringify(config) + ';\n');
    fs.writeFileSync(path.join(output, '_headers'), '/*\n  X-Robots-Tag: noindex, nofollow, noarchive\n');
    const proof = { commit: env.COMMIT_REF, projectRef: config.projectRef, onboarding,
      baseline: receipt.baseline_deploy_id, candidateFiles: receipt.candidate_files,
      unchanged: receipt.unchanged_files, packaged: receipt.packaged.length };
    fs.writeFileSync(path.join(output, 'agreement-preview-build.json'), JSON.stringify(proof) + '\n');
    return proof;
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
};
