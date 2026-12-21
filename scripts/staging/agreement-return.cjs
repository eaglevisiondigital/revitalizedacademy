'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { preparePublic } = require('../prepare-release-338.cjs');

// Use the staging pages and their assets, never the locked runtime or site root.
// Include styles and galleries loaded by JS as well as the initial HTML links.
function addEntryPages(output) {
  const root = path.resolve(__dirname, '../..');
  const manifest = new Set(require('../../config/public-files.json'));
  const files = new Set([
    'index.html', 'enroll.html', 'js/environment.js',
    'js/app.js', 'js/transformation-stories.js', 'js/social-proof-mini.js', 'js/vitality55.js', 'js/vitality-report-preview.js',
    'js/enrollment82.js', 'js/enrollment83-bridge.js', 'js/enrollment88-family.js',
    'js/program-package.js', 'js/revitalized-data.js',
    'assets/data/social-proof-mini.json', 'assets/data/transformation-stories.json',
    'css/styles.css', 'css/hero54.css', 'css/hero102-portrait.css', 'css/vitality55.css',
    'css/coaching76.css', 'css/coaching76-base.css', 'css/coaching99-brand-layers.css', 'css/webinar81.css',
    'css/vitality-report-preview.css', 'css/social-proof-mini.css', 'css/story-video95.css',
    'css/home-programs-banner89.css', 'css/header-glass.css', 'css/header87-continuity.css',
    'css/enrollment82.css', 'css/enrollment82-program-picker.css', 'css/enrollment83-premium.css',
    'css/enrollment84-premium.css', 'css/enrollment88-refinement.css', 'css/enrollment93-program-modal.css',
  ]);
  for (const file of files) {
    assert(manifest.has(file) && !file.includes('..'), file);
    const source = path.join(root, file);
    assert.equal(fs.realpathSync(source), source);
    const target = path.join(output, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (file.startsWith('assets/images/')) {
      // Keep the verified logos already copied with the member screens.
      if (!fs.existsSync(target)) fs.copyFileSync(source, target);
      continue;
    }
    let text = fs.readFileSync(source, 'utf8');
    // Each referenced image passes the same manifest and real-path checks above.
    for (const image of text.match(/assets\/images\/[\w./-]+\.(?:png|jpe?g|webp|svg)/g) || []) files.add(image);
    if (file === 'index.html') {
      text = text.replace('<head>', '<head>\n<script src="/runtime-config.js"></script>\n<script src="/js/environment.js"></script>');
    } else if (file === 'css/styles.css') {
      text = text.replaceAll('url("assets/images/revitalized-shield.png")', 'url("/assets/images/revitalized-shield.png")');
    } else if (file === 'enroll.html') {
      // This alias shares a Netlify site with production. Keep its form out of Forms.
      text = text.replace('data-netlify="true" netlify-honeypot="bot-field"', '')
        .replace('<input type="hidden" name="form-name" value="enrollment">', '')
        .replace('id="enrollment-submit" type="submit"', 'id="enrollment-submit" type="submit" disabled')
        .replace('Save Step 1 &amp; Continue', 'Preview only');
      assert(!/data-netlify|netlify-honeypot|name="form-name"/i.test(text));
      assert(text.includes('id="enrollment-submit" type="submit" disabled'));
    }
    fs.writeFileSync(target, text, { flag: 'wx' });
  }
  fs.writeFileSync(path.join(output, '_redirects'), '/enroll  /enroll.html  200\n');
}

// Check the complete static candidate privately and retain the verified member screens.
module.exports = async function agreementPreview(env, config, destination) {
  assert.equal(env.NETLIFY, 'true');
  assert.equal(env.REVIEW_ID, '414');
  assert.equal(env.SITE_ID, 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06');
  assert.match(env.COMMIT_REF, /^[a-f0-9]{40}$/);
  assert.equal(config.environment, 'staging');
  assert.equal(config.projectRef, 'bvooallokgfktssadsrv');
  assert.deepEqual(config.fallbackOrigins, [env.DEPLOY_PRIME_URL]);
  assert.equal(fs.realpathSync(path.dirname(destination)), path.dirname(destination));
  const temp = fs.mkdtempSync(path.join(path.dirname(destination), '.staging-private-338-agreement-'));
  try {
    const output = path.join(temp, 'preview');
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
    addEntryPages(output);
    fs.writeFileSync(path.join(output, 'runtime-config.js'), 'window.RVA_PUBLIC_CONFIG = ' + JSON.stringify(config) + ';\n');
    fs.writeFileSync(path.join(output, '_headers'), '/*\n  X-Robots-Tag: noindex, nofollow, noarchive\n');
    const proof = { commit: env.COMMIT_REF, projectRef: config.projectRef, onboarding,
      baseline: receipt.baseline_deploy_id, candidateFiles: receipt.candidate_files,
      unchanged: receipt.unchanged_files, packaged: receipt.packaged.length };
    fs.writeFileSync(path.join(output, 'agreement-preview-build.json'), JSON.stringify(proof) + '\n');
    // A repeat build may find the last preview in dist. Replace only our
    // own output, after all inputs and the new staging tree have passed.
    if (fs.existsSync(destination)) {
      assert.equal(path.basename(destination), 'dist');
      assert.equal(fs.realpathSync(destination), destination);
      if (fs.readdirSync(destination).length) {
        const previous = path.join(destination, 'agreement-preview-build.json');
        assert(fs.lstatSync(previous).isFile());
        assert.equal(JSON.parse(fs.readFileSync(previous, 'utf8')).projectRef, config.projectRef);
      }
      fs.renameSync(destination, path.join(temp, 'previous'));
    }
    fs.renameSync(output, destination);
    return proof;
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
};
