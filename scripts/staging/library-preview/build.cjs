'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { resolve } = require('../../../js/environment.js');
const root = path.resolve(__dirname, '../../..');
const project = 'ferlxtisjxdvkjkgkqiy';
const branch = 'codex/rva-release-remediation-20261214';
const origin = 'https://deploy-preview-344--revitalizedacademy.netlify.app';
const backend = 'https://' + project + '.supabase.co';

function context(env) {
  assert(env.NETLIFY === 'true' && env.CONTEXT === 'deploy-preview' && env.REVIEW_ID === '344');
  assert(env.SITE_ID === 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' && env.DEPLOY_PRIME_URL === origin);
  assert([env.HEAD, env.BRANCH].some(ref => [branch, 'pull/344/head', 'refs/pull/344/head'].includes(ref)));
  assert(/^[0-9a-f]{40}$/.test(env.COMMIT_REF));
  assert(/^https:\/\/[a-f0-9]{24}--revitalizedacademy\.netlify\.app$/.test(env.DEPLOY_URL));
  return resolve({
    environment: 'staging', supabaseUrl: backend, supabaseKey: env.RVA_R12_PREVIEW_PUBLISHABLE_KEY,
    appOrigin: origin, paymentMode: 'synthetic', fallbackOrigins: [env.DEPLOY_URL],
  });
}

function build(env, output) {
  const config = context(env);
  const files = [
    'assets/fonts/noto-sans/noto-sans-latin-wght-normal.woff2', 'assets/fonts/noto-sans/ofl.txt',
    'assets/images/revitalized-icon-approved.png', 'assets/images/revitalized-logo-dark-approved-v69.png',
    'assets/images/approved-hero-justyn-elle.png', 'js/environment.js',
    'member/index.html', 'member/onboarding/onboarding.css', 'member/onboarding/onboarding.js',
    'member/navigation/local-day.js', 'member/app/client-home.css', 'member/navigation/member-dock.css', 'member/navigation/member-dock.js',
    ...require('../../../config/release-338-public-files.json').program_library,
  ];
  // Netlify can keep the previous publish directory on repeat builds.
  // Move only this preview's own output aside. Never mix old and new assets.
  if (fs.existsSync(output)) {
    const marker = path.join(output, 'library-build.json');
    assert(path.basename(output) === 'dist' && fs.realpathSync(output) === output);
    assert(fs.lstatSync(marker).isFile());
    const previous = JSON.parse(fs.readFileSync(marker, 'utf8'));
    assert(previous.project === project && /^[a-f0-9]{40}$/.test(previous.commit));
    const backup = fs.mkdtempSync(path.join(path.dirname(output), '.staging-private-338-'));
    fs.renameSync(output, path.join(backup, 'previous'));
  }
  fs.mkdirSync(output);
  function write(file, bytes) {
    const dest = path.join(output, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, bytes, { flag: 'wx' });
  }
  for (const file of files) {
    const src = path.join(root, file);
    assert(fs.realpathSync(src) === src && fs.lstatSync(src).isFile());
    let data = fs.readFileSync(src);
    if (file.endsWith('.html')) data = data.toString()
      .replace('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.min.js', '/js/supabase.min.js');
    // Same two synthetic migrated members and server gate as #338. No bypass in the shipping source.
    if (file === 'member/program-library/route.js') {
      const parts = data.toString().split("'member_paid_access_allowed'");
      assert.equal(parts.length, 2);
      data = parts.join("'justyn_test_member_access'");
    }
    write(file, data);
  }
  require('../../member-browser-sdk.cjs').bundle(write);
  // TEST has the migration course API, not production's lesson player API.
  write('member/courses/lesson/index.html', fs.readFileSync(path.join(__dirname, 'lesson.html')));
  write('js/supabase.min.js', fs.readFileSync(path.join(root, 'node_modules/@supabase/supabase-js/dist/umd/supabase.js')));
  write('runtime-config.js', 'window.RVA_PUBLIC_CONFIG=' + JSON.stringify(config) + ';\n');
  write('library-build.json', JSON.stringify({ commit: env.COMMIT_REF, project: config.projectRef }));
  write('_headers', '/*\n  X-Robots-Tag: noindex, nofollow, noarchive\n  Referrer-Policy: no-referrer\n  Cache-Control: no-store\n' +
    "  Content-Security-Policy: connect-src 'self' " + backend + "; form-action 'self'; object-src 'none'; base-uri 'self'; worker-src 'none'\n");
  write('_redirects', '/ /member/program-library/ 302\n');
}

module.exports = { context, build, project, backend, origin };
if (require.main === module) build(process.env, path.join(root, 'dist'));
