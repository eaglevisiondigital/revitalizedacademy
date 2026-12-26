'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { resolve } = require('../../../js/environment.js');
const { reviewedPaths, verifyInventory } = require('../../prepare-release-338.cjs');
const { restore } = require('../../restore-public-assets.cjs');
const profileReminder = require('../../profile-reminder.cjs');

const root = path.resolve(__dirname, '../../..');
const coachingBranch = 'codex/brandy-coaching-message-links';
const suffix = '--revitalizedacademy.netlify.app';
const sdk = 'node_modules/@supabase/supabase-js';

function previewConfig(env) {
  assert.equal(env.NETLIFY, 'true');
  assert.equal(env.CONTEXT, 'deploy-preview');
  assert.equal(env.SITE_ID, 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06');
  assert([env.HEAD, env.BRANCH].some(ref => ['codex/rva-round-a-20261222', coachingBranch].includes(ref)));
  assert.match(env.COMMIT_REF, /^[0-9a-f]{40}$/);
  assert.match(env.REVIEW_ID, /^[1-9]\d*$/);
  assert.match(env.DEPLOY_ID, /^[0-9a-f]{24}$/);
  assert.equal(env.DEPLOY_PRIME_URL, 'https://deploy-preview-' + env.REVIEW_ID + suffix);
  assert.equal(env.DEPLOY_URL, 'https://' + env.DEPLOY_ID + suffix);
  // #434 must never inherit the Round A project or its key, even on a retry.
  const coaching = [env.HEAD, env.BRANCH].includes(coachingBranch);
  assert.equal(coaching, env.REVIEW_ID === '434', 'Coaching branch and review must match');
  const backend = coaching ? require('../../../config/coaching-preview.json') : {
    supabaseUrl: 'https://ferlxtisjxdvkjkgkqiy.supabase.co',
    supabaseKey: env.RVA_R12_PREVIEW_PUBLISHABLE_KEY,
  };
  if (coaching) assert.equal(backend.supabaseUrl, 'https://nqijwrtgnivvkocwqkmh.supabase.co');
  if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(backend.supabaseKey || '')) {
    throw Error('A browser publishable key is required');
  }
  return resolve({
    environment: 'staging',
    appOrigin: env.DEPLOY_PRIME_URL,
    fallbackOrigins: [env.DEPLOY_URL],
    supabaseUrl: backend.supabaseUrl,
    supabaseKey: backend.supabaseKey,
    paymentMode: 'synthetic',
  });
}

function memberFiles(inventory) {
  const files = new Set([
    'js/environment.js', 'js/foundations-pricing.js', 'css/dashboard-splash.css', 'css/review-standard.css',
    'assets/images/revitalized-icon-approved.png', 'assets/images/revitalized-logo-dark-approved-v69.png',
    'assets/images/revitalized-logo-light-approved.png', 'assets/images/approved-hero-justyn-elle.png',
    'assets/images/justyn-elle-approved-untouched.png', 'assets/social-share/website.png',
    'assets/social-share/vitality-roadmap.png', 'assets/fonts/noto-sans/ofl.txt',
    'member/manifest.webmanifest', 'member/courses/lesson/lesson.js', 'member/courses/lesson/lesson.css',
  ]);
  for (const file of [...inventory.keys(), ...reviewedPaths()]) {
    if (/^member\/(?!activate\/|password-reset|member110|courses\/lesson\/player\.)(?:[\w-]+\/)*[\w-]+\.(?:html|m?js|css|png)$/.test(file) ||
        /^member\/workouts\/demos\/[\w-]+\.mp4$/.test(file) ||
        /^assets\/fonts\/noto-sans\/[\w-]+\.woff2$/.test(file)) files.add(file);
  }
  return files;
}

function memberHtml(file, source, files) {
  if (file === 'portal/index.html') {
    // Only load scripts and styles that ship in this TEST preview.
    source = source.replace(/<(?:script [^>]*src|link [^>]*href)="([^"?]+)(?:\?[^"]*)?"[^>]*>(?:<\/script>)?/g, (tag, url) => {
      const asset = path.posix.resolve('/portal', url).slice(1);
      return files.has(asset) || url === '/runtime-config.js' ||
        url === 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.min.js' ? tag : '';
    });
  }
  const html = source
    .replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2(?:\.\d+\.\d+)?(?:\/dist\/umd\/supabase(?:\.min)?\.js)?(?=["'])/g, '/js/supabase.min.js')
    .replace('/portal/vitality-question-catalog.js', '/js/vitality-question-catalog.js');
  assert(html.includes('/runtime-config.js') && html.includes('/js/environment.js') && html.includes('/js/supabase.min.js'), file);
  assert(!/<script\b[^>]*src=["'](?:https?:)?\/\//i.test(html), 'External script in ' + file);
  return html;
}

async function build(env, output) {
  const config = previewConfig(env);
  const { projectRef } = config;
  const target = path.resolve(output);
  assert.equal(target, path.join(root, 'dist'));
  const rows = require('../../../config/release-338-inventory.json');
  const inventory = verifyInventory(rows.map(([file, size, sha]) => ({ path: '/' + file, size, sha })));
  const files = memberFiles(inventory);
  const coaching = [env.HEAD, env.BRANCH].includes(coachingBranch);
  const receiptFile = coaching ? 'coaching-links.json' : 'round-a.json';
  if (coaching) {
    files.add('portal/manifest.webmanifest');
    for (const file of require('../../../config/public-files.json')) {
      if (/^portal\/(?:[\w-]+\.(?:css|js)|index\.html|affiliate-office\/(?:shell|office)\.css)$/.test(file)) files.add(file);
    }
  }
  const missing = new Map();
  for (const file of files) {
    if (fs.existsSync(path.join(root, file))) continue;
    assert(inventory.has(file), 'Missing reviewed file ' + file);
    missing.set(file, inventory.get(file));
  }

  // The recovery helper uses the pinned web snapshot on Netlify. Do not fall
  // back to the live site when running with a simulated build environment.
  assert.equal(process.env.NETLIFY, 'true');
  const temp = fs.mkdtempSync(path.join(root, '.staging-private-338-round-a-'));
  try {
    const source = path.join(temp, 'locked');
    await restore({ source, baseline: missing, paths: [] });
    const dist = path.join(temp, 'dist');
    function read(file) {
      const src = path.join(missing.has(file) ? source : root, file);
      assert.equal(fs.realpathSync(src), src);
      assert(fs.lstatSync(src).isFile());
      return fs.readFileSync(src);
    }
    function write(file, data) {
      const dest = path.join(dist, file);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, data, { flag: 'wx' });
    }

    // Use the same pinned client for sign-in and every dashboard destination.
    assert.equal(JSON.parse(read(sdk + '/package.json')).version, '2.57.4');
    write('js/supabase.min.js', read(sdk + '/dist/umd/supabase.js'));
    write('js/vitality-question-catalog.js', read('portal/vitality-question-catalog.js'));
    for (const file of files) {
      let data = read(file);
      if (file.endsWith('.html')) data = memberHtml(file, data.toString(), files);
      if (file === 'member/onboarding/onboarding.js') data = profileReminder(data.toString());
      write(file, data);
    }
    write('runtime-config.js', 'window.RVA_PUBLIC_CONFIG = ' + JSON.stringify(config) + ';\n');
    write('_redirects', '/ /member/ 302\n');
    const policy = [
      "default-src 'self'", "style-src 'self' 'unsafe-inline'",
      "connect-src 'self' " + config.supabaseUrl + ' wss://' + projectRef + '.supabase.co',
      "img-src 'self' blob: data: " + config.supabaseUrl, "media-src 'self' blob: " + config.supabaseUrl,
      "form-action 'self'", "object-src 'none'", "base-uri 'none'", "worker-src 'none'", "frame-ancestors 'none'",
    ];
    write('_headers', '/*\n  Content-Security-Policy: ' + policy.join('; ') +
      '\n  X-Robots-Tag: noindex, nofollow, noarchive\n  Cache-Control: no-store\n');
    const receipt = { commit: env.COMMIT_REF, projectRef };
    write(receiptFile, JSON.stringify(receipt) + '\n');

    // Netlify can restore dist from the previous #434 deploy, including
    // its obsolete backend receipt. Keep it outside the new publish tree.
    if (coaching) {
      replaceCoachingOutput(root, dist);
      return receipt;
    }
    if (fs.existsSync(target)) {
      assert.equal(fs.realpathSync(target), target);
      if (fs.readdirSync(target).length) {
        const previous = path.join(target, receiptFile);
        assert(fs.lstatSync(previous).isFile());
        assert.equal(JSON.parse(fs.readFileSync(previous)).projectRef, projectRef);
      }
      fs.renameSync(target, path.join(temp, 'previous'));
    }
    fs.renameSync(dist, target);
    return receipt;
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

function replaceCoachingOutput(base, staged) {
  const target = path.join(base, 'dist');
  const old = fs.lstatSync(target, { throwIfNoEntry: false });
  if (old) {
    assert(old.isDirectory(), 'Unsafe preview output path');
    const cache = path.join(base, '.netlify');
    fs.mkdirSync(cache, { recursive: true });
    assert(fs.lstatSync(cache).isDirectory(), 'Unsafe preview cache path');
    const backup = fs.mkdtempSync(path.join(cache, 'previous-434-'));
    fs.renameSync(target, path.join(backup, 'dist'));
  }
  fs.renameSync(staged, target);
}

module.exports = { build, previewConfig, replaceCoachingOutput };
