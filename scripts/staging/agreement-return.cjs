'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { preparePublic } = require('../prepare-release-338.cjs');

// Public pages on this alias share Netlify Forms with production. Disable
// discovery, browser submission and JS submit handlers in the preview only.
function previewPage(html) {
  const head = `<head>
<meta http-equiv="Content-Security-Policy" content="form-action 'none'">
<script src="/runtime-config.js"></script>
<script src="/js/environment.js"></script>
<script>
  window.addEventListener('submit', event => {
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
</script>`;
  const page = html
    .replace(/<script src="\/(?:runtime-config|js\/environment)\.js"><\/script>\s*/g, '')
    .replace('<head>', head)
    .replace(/<script src="js\/(?:revitalized-data|vitality-resume)\.js[^"]*"[^>]*><\/script>/g, '')
    .replace(/ (?:data-netlify|netlify-honeypot)="[^"]*"/g, '')
    .replace(/<input[^>]*name="form-name"[^>]*>/g, '')
    .replace(/(<button[^>]*type="submit")(?: disabled)?>[\s\S]*?<\/button>/g, '$1 disabled>Preview only</button>')
    .replace('data-hhl-registration="enabled"', 'data-hhl-registration="disabled"');
  assert(page.includes(head));
  assert(!/data-netlify|netlify-honeypot|name="form-name"|<button[^>]*type="submit"(?! disabled)|data-hhl-registration="enabled"/i.test(page));
  return page;
}

// Use the staging pages and their assets, never the locked runtime or site root.
// Include styles and galleries loaded by JS as well as the initial HTML links.
function addEntryPages(output) {
  const root = path.resolve(__dirname, '../..');
  const manifest = new Set(require('../../config/public-files.json'));
  // The global /webinar redirect lands on Health & Hope Live. Its three
  // public files are listed only in the reviewed release-338 manifest.
  const webinar = ['health-hope-live.html', 'css/health-hope-live.css', 'js/health-hope-live.js'];
  const release = require('../../config/release-338-public-files.json').review_338;
  for (const file of webinar) {
    assert(release.includes(file), file);
    manifest.add(file);
  }
  const pages = ['enroll', 'founders', 'families', 'stories', 'free-help', 'consult', 'plans', 'disclaimer'];
  const files = new Set([
    'index.html', ...pages.map(name => name + '.html'), ...webinar, 'js/environment.js',
    'js/app.js', 'js/transformation-stories.js', 'js/social-proof-mini.js', 'js/vitality55.js', 'js/vitality-report-preview.js',
    'js/enrollment82.js', 'js/enrollment83-bridge.js', 'js/enrollment88-family.js',
    'js/program-package.js', 'js/vitality-child.js', 'js/family-health77.js', 'js/family-health79.js', 'js/free-help80.js',
    'assets/data/social-proof-mini.json', 'assets/data/transformation-stories.json',
    'css/styles.css', 'css/hero54.css', 'css/hero102-portrait.css', 'css/vitality55.css',
    'css/founders103.css', 'css/family-health77.css', 'css/family-health78.css', 'css/family-health79.css',
    'css/free-help80.css', 'css/plans85-premium.css', 'css/plans85-base.css', 'css/plans86-readability.css',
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
    if (file.endsWith('.html')) {
      text = previewPage(text);
    } else if (file === 'css/styles.css') {
      text = text.replaceAll('url("assets/images/revitalized-shield.png")', 'url("/assets/images/revitalized-shield.png")');
    } else if (file === 'js/vitality-report-preview.js') {
      // The report dialog checks the filename, even on Netlify's clean URLs.
      const filename = "location.pathname.split('/').pop() || 'index.html'";
      assert(text.includes(filename));
      text = text.replace(filename, "(location.pathname.split('/').pop() || 'index').replace(/\\.html$/, '').replace(/^about$/, 'founders') + '.html'");
    }
    fs.writeFileSync(target, text, { flag: 'wx' });
  }
  fs.copyFileSync(path.join(output, 'founders.html'), path.join(output, 'about.html'));
  const routes = [...pages, 'about'].map(name => `/${name}  /${name}.html  200`);
  fs.writeFileSync(path.join(output, '_redirects'), routes.join('\n') + '\n');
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
    assert.equal(onboarding.sha256, '952c7415e2bd181f4dc9d66d9a2e7c940d18629691a2a358b23ce28c09602fae');
    const files = [
      'js/foundations-pricing.js',
      'member/index.html', 'member/onboarding/index.html', 'member/onboarding/onboarding.css', script,
      'member/profile-preferences.js', 'member/profile-photo/profile-photo.js',
      'member/navigation/member-dock.css', 'member/navigation/member-dock.js', 'member/navigation/local-day.js',
      'member/app/index.html', 'member/app/client-home.css', 'member/app/client-shell.js',
      'member/app/dashboard-view.js', 'member/app/health-mission.css', 'member/app/health-mission.js',
      'member/app/home-profile-photo.js', 'member/app/member-intake.css', 'member/app/member-intake.js',
      'member/app/member-profile-age.css', 'member/app/pending-agreement.js',
      'css/dashboard-splash.css', 'css/review-standard.css', 'css/platform-finish.css', 'assets/images/revitalized-icon-approved.png',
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
