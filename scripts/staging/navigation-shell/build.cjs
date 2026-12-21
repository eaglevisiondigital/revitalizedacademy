'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { config, deploymentGuard } = require('../config.cjs');
const { verifyInventory } = require('../../prepare-release-338.cjs');
const { restore } = require('../../restore-public-assets.cjs');
const root = path.resolve(__dirname, '../../..');
const branch = 'codex/rva-navigation-shell-20261221';

function guard(env) {
  assert.equal(env.NETLIFY, 'true');
  assert.equal(env.CONTEXT, 'deploy-preview');
  assert.equal(env.SITE_ID, 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06');
  assert([env.HEAD, env.BRANCH].includes(branch));
  assert.match(env.COMMIT_REF, /^[a-f0-9]{40}$/);
  assert.match(env.REVIEW_ID, /^[1-9]\d*$/);
  assert.equal(env.DEPLOY_PRIME_URL, 'https://deploy-preview-' + env.REVIEW_ID + '--revitalizedacademy.netlify.app');
  deploymentGuard(config(env), env);
}

// Keep both account destinations, but never ask for credentials in the sample app.
function accessPage(html, staff) {
  const { document } = new JSDOM(html).window;
  if (staff) {
    const card = document.querySelector('#login-card');
    card.classList.remove('hidden');
    const auth = document.querySelector('#auth-view');
    auth.replaceChildren(auth.querySelector('header'), auth.querySelector('.auth-brand'), card);
    document.querySelector('main').replaceChildren(auth);
    for (const link of document.querySelectorAll('link')) {
      if (!['portal.css', '/css/review-standard.css'].includes(link.href.split('?')[0])) link.remove();
    }
  } else {
    document.querySelector('main').replaceChildren(document.querySelector('h1'));
  }
  document.querySelectorAll('script, form').forEach(el => el.remove());
  const box = document.querySelector(staff ? '#login-card' : 'main');
  const message = document.createElement('p');
  message.textContent = 'Sign-in is off for this preview. You can explore the app with a sample account.';
  const link = document.createElement('a');
  link.href = '/member/app/';
  link.textContent = 'Open the sample dashboard';
  box.append(message, link);
  return '<!doctype html>\n' + document.documentElement.outerHTML;
}

function memberPage(html) {
  // Leave the member pages and their access checks intact. Replace the network
  // client at build time so even a signed-in reviewer only sees sample records.
  const page = html.replace('<script src="/runtime-config.js"></script>', '<script src="/sample-member.js"></script>')
    .replace(/<script [^>]*src="(?:\/js\/(?:environment|supabase\.min)\.js|https:\/\/cdn\.jsdelivr\.net\/[^"]+)"[^>]*><\/script>/g, '');
  assert(page.includes('/sample-member.js') && !/runtime-config|<script [^>]*src="https?:/i.test(page));
  return page.includes('/member/navigation/member-dock.js')
    ? page.replace('</head>', '<link rel="stylesheet" href="/shell.css">\n  <script defer src="/shell.js"></script>\n</head>')
    : page;
}

async function build(env, output) {
  guard(env);
  const rows = require('../../../config/release-338-inventory.json');
  const inventory = verifyInventory(rows.map(([file, size, sha]) => ({ path: '/' + file, size, sha })));
  const files = new Set([
    'css/dashboard-splash.css', 'css/review-standard.css', 'portal/vitality-question-catalog.js',
    'portal/index.html', 'portal/portal.css', 'member/onboarding/onboarding.css',
    'assets/images/revitalized-icon-approved.png', 'assets/images/revitalized-logo-dark-approved-v69.png',
    'assets/images/revitalized-logo-light-approved.png', 'assets/images/approved-hero-justyn-elle.png',
    'assets/images/justyn-elle-approved-untouched.png', 'assets/social-share/website.png',
    'assets/social-share/vitality-roadmap.png', 'assets/fonts/noto-sans/ofl.txt'
  ]);
  for (const file of [...inventory.keys(), ...require('../../prepare-release-338.cjs').reviewedPaths(),
    'member/courses/lesson/lesson.js', 'member/courses/lesson/lesson.css']) {
    if (/^member\/(?!activate\/|onboarding\/|password-reset|member110|courses\/lesson\/player\.)(?:[\w-]+\/)*[\w-]+\.(html|m?js|css|png)$/.test(file) ||
        /^assets\/fonts\/noto-sans\/[\w-]+\.woff2$/.test(file)) files.add(file);
  }

  // Advisor, Workouts and several secondary pages live in the locked public
  // inventory. The existing recovery helper checks every missing file's bytes.
  const temp = fs.mkdtempSync(path.join(root, '.staging-private-338-nav-'));
  const source = path.join(temp, 'assets');
  const missing = [...files].filter(file => !fs.existsSync(path.join(root, file)));
  assert(missing.every(file => inventory.has(file)));
  await restore({ source, baseline: new Map(missing.map(file => [file, inventory.get(file)])), paths: [] });

  const dist = path.join(temp, 'dist');
  function write(file, data) {
    const dest = path.join(dist, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, data, { flag: 'wx' });
  }
  for (const file of files) {
    const src = path.join(missing.includes(file) ? source : root, file);
    assert.equal(fs.realpathSync(src), src);
    const data = fs.readFileSync(src);
    if (file === 'portal/index.html' || file === 'member/index.html') write(file, accessPage(String(data), file.startsWith('portal/')));
    else write(file, file.endsWith('.html') ? memberPage(String(data)) : data);
  }
  for (const file of ['sample-member.js', 'shell.js', 'shell.css']) write(file, fs.readFileSync(path.join(__dirname, file)));
  write('_redirects', '/ /member/app/ 302\n');
  write('_headers', "/*\n  Content-Security-Policy: default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'none'; form-action 'none'; frame-src 'none'; object-src 'none'; worker-src 'none'; base-uri 'none'\n  X-Robots-Tag: noindex, nofollow, noarchive\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n");
  const receipt = { commit: env.COMMIT_REF, mode: 'navigation-sample', review: env.REVIEW_ID };
  write('preview.json', JSON.stringify(receipt) + '\n');
  if (fs.existsSync(output)) {
    assert.equal(output, path.join(root, 'dist'));
    assert.equal(fs.realpathSync(output), output);
    assert.equal(JSON.parse(fs.readFileSync(path.join(output, 'preview.json'))).mode, receipt.mode);
    fs.renameSync(output, path.join(temp, 'previous'));
  }
  fs.renameSync(dist, output);
  return receipt;
}
module.exports = { build, guard };
