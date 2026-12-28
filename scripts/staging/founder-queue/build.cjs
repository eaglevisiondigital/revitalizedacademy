'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { resolve } = require('../../../js/environment.js');
const production = require('../../../config/production.json');
const manifest = new Set(require('../../../config/public-files.json'));
const root = path.resolve(__dirname, '../../..');
const projectRef = 'ferlxtisjxdvkjkgkqiy';
const suffix = '--revitalizedacademy.netlify.app';
const reviewDir = 'portal/v3-founder-review/';
const receiptName = 'founder-queue-build.json';

const matrixBranch = 'codex/rva-matrix-chart-dropdown-20261227';

function previewConfig(env) {
  assert.equal(env.NETLIFY, 'true');
  assert.equal(env.CONTEXT, 'deploy-preview');
  assert.equal(env.SITE_ID, 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06');
  const refs = ['codex/rva-founder-queue-v4-20261223', 'pull/432/head', 'refs/pull/432/head'];
  if (env.HEAD === matrixBranch) {
    assert.equal(env.REVIEW_ID, '461');
    assert(!refs.includes(env.BRANCH));
  } else {
    assert([env.HEAD, env.BRANCH].some(ref => refs.includes(ref)));
    assert.equal(env.REVIEW_ID, '432');
  }
  assert.match(env.COMMIT_REF, /^[a-f0-9]{40}$/);
  assert.match(env.DEPLOY_URL, /^https:\/\/[a-f0-9]{24}--revitalizedacademy\.netlify\.app$/);
  assert.equal(env.DEPLOY_PRIME_URL, 'https://deploy-preview-' + env.REVIEW_ID + suffix);
  if (env.DEPLOY_ID) assert.equal(env.DEPLOY_URL, 'https://' + env.DEPLOY_ID + suffix);
  const key = env.RVA_R12_PREVIEW_PUBLISHABLE_KEY;
  if (!/^sb_publishable_[\w-]{16,160}$/.test(key) || key === production.supabaseKey) {
    throw Error('The TEST publishable key is required');
  }
  return resolve({
    environment: 'staging', appOrigin: env.DEPLOY_PRIME_URL, fallbackOrigins: [env.DEPLOY_URL],
    supabaseUrl: 'https://' + projectRef + '.supabase.co', supabaseKey: key, paymentMode: 'synthetic',
  });
}

function read(file) {
  const source = path.join(root, file);
  assert.equal(fs.realpathSync(source), source);
  assert(fs.lstatSync(source).isFile());
  return fs.readFileSync(source);
}

// Add only the web pages, member entry and Roadmap needed for the MK11 walk.
// The staff queue stays on its existing transport. No reports ship in the build.
function addMatrixPages(assets, config) {
  const pages = ['index.html', 'families.html', 'webinar.html', 'vitality-next.html',
    'member/index.html', 'member/roadmap/index.html', 'brand-guide/index.html'];
  const files = new Set(['member/app/pending-agreement.js', 'assets/images/longevity-matrix-mk11.svg',
    'assets/social-share/website.png', 'assets/images/vitality-roadmap-results-sample-v2.svg',
    'assets/data/transformation-stories.json','assets/data/social-proof-mini.json',
    'css/header-glass.css','css/coaching76-base.css','css/coaching99-brand-layers.css',
    'css/home-programs-banner89.css','css/story-video95.css',
    ...[...manifest].filter(name => /^assets\/images\/(icon-|revitalized-shield|story-|coaching76\/|coaching99\/|family-health77\/)/.test(name))]);
  for (const file of pages) {
    assert(manifest.has(file) || file === 'brand-guide/index.html');
    const html = read(file).toString()
      .replace(/<script src="\/(?:runtime-config|js\/environment)\.js"><\/script>/g, '')
      .replace(/<head>/i, '<head>\n<script src="/runtime-config.js"></script>\n<script src="/js/environment.js"></script>')
      .replace('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.min.js', '/js/supabase.min.js')
      .replace(/\s(?:data-netlify|netlify)(?:="true")?(?=\s|>)/g, '');
    // The site's permanent /webinar redirect stays intact. Keep this legacy
    // layout available for artwork review under a TEST-only URL.
    assets.set(file === 'webinar.html' ? 'matrix-webinar.html' : file, html);
    for (const [, src] of html.matchAll(/\b(?:src|href|poster)="([^"]+)"/g)) {
      if (src.startsWith('data:')) continue;
      const url = new URL(src, config.appOrigin + '/' + file);
      if (url.origin !== config.appOrigin || !/\.(?:css|js|png|jpe?g|webp|svg)$/.test(url.pathname)) continue;
      files.add(url.pathname.slice(1));
    }
  }
  for (const file of files) {
    if (assets.has(file)) continue;
    assert(manifest.has(file), 'Unlisted Matrix asset ' + file);
    const data = read(file);
    assets.set(file, file === 'js/revitalized-data.js'
      ? data.toString().replace(/const productionOrigins\s*=\s*\[[^\]]+\];/, 'const productionOrigins = [];')
        .replaceAll(production.supabaseUrl, config.supabaseUrl).replaceAll(production.supabaseKey, config.supabaseKey)
      : data);
  }
}

function build(env, output) {
  const config = previewConfig(env);
  const target = path.resolve(output);
  const assets = new Map();
  // Keep the normal staff sign-in, session checks, People menu and review queue.
  // Other portal tools and payment code are not packaged.
  const files = [
    'portal/index.html', 'portal/affiliate-office/shell.css', 'js/environment.js', 'css/review-standard.css',
    'assets/fonts/noto-sans/noto-sans-latin-wght-normal.woff2',
    'assets/images/revitalized-icon-approved.png', 'assets/images/revitalized-logo-dark-approved-v69.png',
    'portal/portal-mfa.js', 'portal/portal.js', 'portal/portal-permissions.js',
    'portal/portal-staff-onboarding.js', 'portal/portal-shell.js', 'portal/portal-account.js',
    'portal/portal-people-directory.js', 'portal/vitality-question-catalog.js', 'portal/portal-vitality-assessments.js',
    ...[...manifest].filter(file => /^portal\/portal(?:-[\w-]+)?\.css$/.test(file)),
  ];
  for (const file of files) {
    assert(manifest.has(file), 'Missing staff asset in public manifest: ' + file);
    let data = read(file);
    // Strip the older sign-in scripts' production fallback in the preview.
    // environment.js retains its own checks that reject production origins.
    if (file === 'portal/portal.js' || file === 'portal/portal-mfa.js') {
      data = data.toString().replace(/const productionOrigins\s*=\s*\[[^\]]+\];/, 'const productionOrigins = [];')
        .replaceAll(production.supabaseUrl, config.supabaseUrl)
        .replaceAll(production.supabaseKey, config.supabaseKey)
        .replaceAll(production.appOrigin, config.appOrigin);
    }
    assets.set(file, data);
  }
  for (const name of ['workspace.css', 'vitality-roadmap-view.js', 'v3-numeric-review.js']) {
    assets.set(reviewDir + name, read(reviewDir + name));
  }
  const source = read('scripts/staging/founder-queue/founder.source').toString('utf8');
  assets.set(reviewDir + 'founder.js', require('../../founder-queue.cjs').compose(source, { preview: true }));
  const sdk = 'node_modules/@supabase/supabase-js/';
  assert.equal(JSON.parse(read(sdk + 'package.json')).version, '2.57.4');
  assets.set('js/supabase.min.js', read(sdk + 'dist/umd/supabase.js'));
  assets.set('runtime-config.js', 'window.RVA_PUBLIC_CONFIG = ' + JSON.stringify(config) + ';\n');
  const linked = new Set();
  const html = assets.get('portal/index.html').toString()
    .replace('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.min.js', '/js/supabase.min.js')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>|<link\b[^>]*>/gi, tag => {
      const url = tag.match(/\b(?:src|href)="([^"]+)"/)?.[1];
      if (!url) return '';
      const { origin, pathname } = new URL(url, config.appOrigin + '/portal/');
      if (origin !== config.appOrigin || !assets.has(pathname.slice(1))) return '';
      linked.add(pathname.slice(1));
      return tag;
    });
  for (const file of assets.keys()) {
    if (file.endsWith('.js') || file === reviewDir + 'workspace.css') assert(linked.has(file), 'Missing script or stylesheet: ' + file);
  }
  assets.set('portal/index.html', html);
  const policy = [
    "default-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
    "connect-src 'self' " + config.supabaseUrl, "form-action 'self'", "frame-ancestors 'none'",
    "base-uri 'none'", "object-src 'none'", "worker-src 'none'",
  ].join('; ');
  assets.set('_headers', '/*\n  Content-Security-Policy: ' + policy +
    '\n  Cache-Control: private, no-store\n  Referrer-Policy: no-referrer\n  X-Robots-Tag: noindex, nofollow, noarchive\n');
  if (env.HEAD === matrixBranch) {
    addMatrixPages(assets, config);
    assets.set('_redirects', '/login /portal/ 302\n/css/assets/images/revitalized-shield.png /assets/images/revitalized-shield.png 200\n');
  } else assets.set('_redirects', '/ /portal/ 302\n/login /portal/ 302\n');
  const receipt = { commit: env.COMMIT_REF, projectRef };
  assets.set(receiptName, JSON.stringify(receipt) + '\n');

  // A reused build directory must never add files from a different preview.
  if (fs.existsSync(target)) {
    assert.equal(fs.realpathSync(target), target);
    if (fs.readdirSync(target).length) {
      assert.equal(target, path.join(root, env.HEAD === matrixBranch ? 'dist' : 'queue-review-dist'));
      const previous = path.join(target, receiptName);
      assert(fs.lstatSync(previous).isFile());
      assert.equal(JSON.parse(fs.readFileSync(previous)).projectRef, projectRef);
      fs.renameSync(target, path.join(fs.mkdtempSync(path.join(root, '.staging-private-338-')), 'previous'));
    }
  }
  for (const [file, data] of assets) {
    const destination = path.join(target, file);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, data, { flag: 'wx' });
  }
  return receipt;
}

module.exports = { build, previewConfig };

if (require.main === module) {
  console.log(build(process.env, path.join(root, 'queue-review-dist')));
}
