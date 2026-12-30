'use strict';

// Static TEST build only. No deployment, database setup or sign-in.
// node scripts/staging/mission-editor/build.cjs http://127.0.0.1:4197 dist
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { resolve } = require('../../../js/environment.js');
const production = require('../../../config/production.json');
const { staffAssets } = require('../founder-queue/build.cjs');
const root = path.resolve(__dirname, '../../..');
const projectRef = 'ferlxtisjxdvkjkgkqiy';
const supabaseUrl = 'https://' + projectRef + '.supabase.co';
const immutable = /^https:\/\/[a-f0-9]{24}--revitalizedacademy\.netlify\.app$/;
const alias = /^https:\/\/deploy-preview-[1-9]\d*--revitalizedacademy\.netlify\.app$/;
const loopback = /^http:\/\/(?:localhost|127\.0\.0\.1):[1-9]\d{0,4}$/;

function preview(env, output) {
  assert.equal(env.CONTEXT, 'deploy-preview');
  assert.equal(env.NETLIFY, 'true');
  assert.equal(env.SITE_ID, 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06');
  assert.equal(env.REVIEW_ID, '462');
  const refs = ['codex/rva-mission-editor-20261227', 'pull/462/head', 'refs/pull/462/head'];
  assert([env.HEAD, env.BRANCH].some(ref => refs.includes(ref)));
  assert.match(env.COMMIT_REF, /^[a-f0-9]{40}$/);
  assert.match(env.DEPLOY_ID, /^[a-f0-9]{24}$/);
  const suffix = '--revitalizedacademy.netlify.app';
  assert.equal(env.DEPLOY_URL, 'https://' + env.DEPLOY_ID + suffix);
  assert.equal(env.DEPLOY_PRIME_URL, 'https://deploy-preview-' + env.REVIEW_ID + suffix);
  return build(env.DEPLOY_PRIME_URL, output, env.RVA_R12_PREVIEW_PUBLISHABLE_KEY, env.DEPLOY_URL, env.COMMIT_REF);
}

function build(origin, output, key = process.env.RVA_R12_PREVIEW_PUBLISHABLE_KEY, fallback, commit) {
  assert(immutable.test(origin) || alias.test(origin) || loopback.test(origin),
    'Use an RVA TEST preview or loopback URL');
  if (!/^sb_publishable_[\w-]{16,160}$/.test(key) || key === production.supabaseKey) {
    throw Error('The TEST publishable key is required');
  }
  const environment = loopback.test(origin) ? 'local' : 'staging';
  const settings = { environment, supabaseUrl, supabaseKey: key, paymentMode: 'synthetic' };
  if (fallback) assert(immutable.test(fallback));
  const config = resolve({ ...settings, appOrigin: origin, fallbackOrigins: fallback ? [fallback] : [] });
  const assets = staffAssets(config, { coaching: true });

  // Limit the member site to the sign-in and dashboard routes, using the
  // same SDK, auth, paid access check and TEST database as the staff portal.
  const files = [
    'js/foundations-pricing.js', 'js/roadmap-copy.js', 'css/dashboard-splash.css', 'assets/images/revitalized-logo-light-approved.png',
    'assets/fonts/noto-sans/ofl.txt', 'member/index.html', 'member/onboarding/onboarding.css',
    'member/onboarding/onboarding.js', 'member/navigation/member-dock.css', 'member/navigation/member-dock.js',
    'member/profile-photo/profile-photo.js', 'member/profile-preferences.js',
    'member/app/index.html', 'member/app/client-home.css', 'member/app/client-shell.js', 'member/app/dashboard-view.js',
    'member/app/health-mission.css', 'member/app/health-mission.js', 'member/app/home-profile-photo.js',
    'member/app/member-intake.css', 'member/app/member-intake.js', 'member/app/member-profile-age.css',
    'member/app/pending-agreement.js'
  ];
  for (const file of files) {
    const src = path.resolve(root, file);
    assert(fs.realpathSync(src) === src && fs.lstatSync(src).isFile());
    assets.set(file, fs.readFileSync(src));
  }

  // Disallow Edge functions, email, password recovery, signups and third-party scripts.
  const allowed = ['/rest/v1/', '/auth/v1/token', '/auth/v1/verify', '/auth/v1/user', '/auth/v1/logout',
    '/auth/v1/factors', '/auth/v1/factors/', '/auth/v1/.well-known/jwks.json'];
  const policy = [
    "default-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
    "connect-src 'self' " + allowed.map(p => supabaseUrl + p).join(' '),
    "form-action 'none'", "object-src 'none'", "base-uri 'none'", "worker-src 'none'"
  ].join('; ');
  for (const file of ['portal/index.html', 'member/index.html', 'member/app/index.html']) {
    const html = assets.get(file).toString()
      .replace('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.min.js', '/js/supabase.min.js')
      .replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="${policy}">
<style>#create-account,#open-recovery,#forgot-password,#pending-password,#contact-email-action,
#contact-call-action,a[href^="mailto:"],[data-canonical-workflow] form{display:none!important}</style>`)
      .replace('<title>', '<title>TEST | ');
    assert(html.includes('/js/supabase.min.js') && html.includes('/js/environment.js') && html.includes('/runtime-config.js'));
    for (const [, src] of html.matchAll(/<(?:script|link|img)\b[^>]*?\b(?:src|href)="([^"]+)"/gi)) {
      const url = new URL(src, config.appOrigin + '/' + file);
      assert(url.origin === config.appOrigin && assets.has(url.pathname.slice(1)), 'Unexpected asset ' + src);
    }
    assets.set(file, html);
  }
  assets.set('_headers', `/*
  Content-Security-Policy: ${policy}; frame-ancestors 'none'
  Cache-Control: private, no-store
  X-Robots-Tag: noindex, nofollow, noarchive
  Referrer-Policy: no-referrer
`);
  assets.set('_redirects', '/ /portal/ 302\n/login /portal/ 302\n');
  const sha256 = Object.fromEntries([...assets].map(([file, data]) =>
    [file, createHash('sha256').update(data).digest('hex')]));
  assets.set('mission-editor-build.json', JSON.stringify({ projectRef, commit, sha256 }, null, 2) + '\n');

  const target = path.resolve(output);
  fs.mkdirSync(target, { recursive: true });
  assert(fs.realpathSync(target) === target && !fs.readdirSync(target).length, 'Use a clean output directory');
  for (const [file, data] of assets) {
    const dest = path.join(target, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, data, { flag: 'wx' });
  }
  return { projectRef, origin, target, files: assets.size };
}

module.exports = { build, preview };
if (require.main === module) {
  const [, , origin, out] = process.argv;
  if (origin === '--preview') {
    const target = path.join(root, 'dist', 'mission-editor');
    if (fs.existsSync(target)) {
      // Isolate a previous build from this one. Never reuse another manifest.
      assert.equal(fs.realpathSync(target), target);
      const receipt = path.join(target, 'mission-editor-build.json');
      assert(fs.lstatSync(receipt).isFile());
      assert.equal(JSON.parse(fs.readFileSync(receipt)).projectRef, projectRef);
      const backup = fs.mkdtempSync(path.join(root, '.staging-private-338-'));
      fs.renameSync(target, path.join(backup, 'previous'));
    }
    console.log(preview(process.env, target));
    return;
  }
  if (!out) throw Error('Usage: node scripts/staging/mission-editor/build.cjs PREVIEW_ORIGIN FRESH_DIRECTORY');
  console.log(build(origin, out));
}
