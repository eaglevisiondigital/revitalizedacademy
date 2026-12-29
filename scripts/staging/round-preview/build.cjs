'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { resolve } = require('../../../js/environment.js');
const { reviewedPaths, verifyInventory } = require('../../prepare-release-338.cjs');
const { restore } = require('../../restore-public-assets.cjs');
const profileReminder = require('../../profile-reminder.cjs');

const root = path.resolve(__dirname, '../../..');
const receipts = new Map([
  ['codex/rva-round-a-20261222', 'round-a.json'],
  ['codex/rva-round-b-20261222', 'round-b.json'],
]);
const projectRef = 'ferlxtisjxdvkjkgkqiy';
const suffix = '--revitalizedacademy.netlify.app';
const sdk = 'node_modules/@supabase/supabase-js';
const review = require('../dec26/portal.cjs');
receipts.set('codex/rva-dec26-20261226', 'dec26.json');

function receiptFile(env) {
  return receipts.get(env.HEAD) || receipts.get(env.BRANCH);
}

function previewConfig(env) {
  assert.equal(env.NETLIFY, 'true');
  assert.equal(env.CONTEXT, 'deploy-preview');
  assert.equal(env.SITE_ID, 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06');
  assert(receiptFile(env), 'Unknown member review branch');
  assert.match(env.COMMIT_REF, /^[0-9a-f]{40}$/);
  assert.match(env.REVIEW_ID, /^[1-9]\d*$/);
  assert.match(env.DEPLOY_ID, /^[0-9a-f]{24}$/);
  assert.equal(env.DEPLOY_PRIME_URL, 'https://deploy-preview-' + env.REVIEW_ID + suffix);
  assert.equal(env.DEPLOY_URL, 'https://' + env.DEPLOY_ID + suffix);
  if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(env.RVA_R12_PREVIEW_PUBLISHABLE_KEY || '')) {
    throw Error('Member reviews require the TEST publishable key');
  }
  return resolve({
    environment: 'staging',
    appOrigin: env.DEPLOY_PRIME_URL,
    fallbackOrigins: [env.DEPLOY_URL],
    supabaseUrl: 'https://' + projectRef + '.supabase.co',
    supabaseKey: env.RVA_R12_PREVIEW_PUBLISHABLE_KEY,
    paymentMode: 'synthetic',
  });
}

function memberFiles(inventory) {
  const files = new Set([
    'js/environment.js', 'js/foundations-pricing.js', 'css/dashboard-splash.css', 'css/review-standard.css', 'css/platform-finish.css',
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

function memberHtml(file, source) {
  const html = source
    .replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2(?:\.\d+\.\d+)?(?:\/dist\/umd\/supabase(?:\.min)?\.js)?(?=["'])/g, '/js/supabase.min.js')
    .replace('/portal/vitality-question-catalog.js', '/js/vitality-question-catalog.js');
  assert(html.includes('/runtime-config.js') && html.includes('/js/environment.js') && html.includes('/js/supabase.min.js'), file);
  assert(!/<script\b[^>]*src=["'](?:https?:)?\/\//i.test(html), 'External script in ' + file);
  return html;
}

async function build(env, output) {
  const combined = receiptFile(env) === 'dec26.json';
  const config = { ...previewConfig(env), ...(combined ? {affiliateOfficeEnabled:true,affiliateReferralsEnabled:false} : {}) };
  const target = path.resolve(output);
  assert.equal(target, path.join(root, 'dist'));
  const rows = require('../../../config/release-338-inventory.json');
  const inventory = verifyInventory(rows.map(([file, size, sha]) => ({ path: '/' + file, size, sha })));
  const files = memberFiles(inventory);
  const missing = new Map();
  for (const file of files) {
    if (fs.existsSync(path.join(root, file))) continue;
    assert(inventory.has(file), 'Missing reviewed file ' + file);
    missing.set(file, inventory.get(file));
  }

  // The recovery helper uses the pinned web snapshot on Netlify. Do not fall
  // back to the live site when running with a simulated build environment.
  assert.equal(process.env.NETLIFY, 'true');
  const temp = fs.mkdtempSync(path.join(root, '.staging-private-338-round-'));
  try {
    let source;
    // A transient failure while fetching the locked member snapshot should
    // not strand the complete staff review. Start with an empty directory
    // on each retry. Keep the same asset list, source and hash checks.
    for (let attempt = 1; ; attempt++) {
      source = path.join(temp, 'locked-' + attempt);
      try {
        await restore({ source, baseline: missing, paths: [] });
        break;
      } catch (error) {
        const transient = error.name === 'TimeoutError' || error.message === 'fetch failed' ||
          /^Locked asset unavailable: .* HTTP (429|5\d\d)$/.test(error.message);
        if (!combined || !transient || attempt >= 3) throw error;
        console.warn('Retrying the locked TEST preview assets after a network failure.');
        await new Promise(resolve => setTimeout(resolve, 1500 * attempt));
      }
    }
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
      if (file.endsWith('.html')) data = memberHtml(file, data.toString());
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
    if (combined) review.attach({config,read,write,dist});
    const receipt = { commit: env.COMMIT_REF, projectRef };
    write(receiptFile(env), JSON.stringify(receipt) + '\n');

    // Never mix an earlier deploy's files into this preview.
    if (fs.existsSync(target)) {
      assert.equal(fs.realpathSync(target), target);
      if (fs.readdirSync(target).length) {
        const previous = path.join(target, receiptFile(env));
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

module.exports = { build, receiptFile, previewConfig };
