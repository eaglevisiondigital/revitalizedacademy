'use strict';

// Static TEST preview only. This script neither invokes Netlify nor reads a server key.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { resolve } = require('../../../js/environment.js');
const root = path.resolve(__dirname, '../../..');
const project = 'ferlxtisjxdvkjkgkqiy';
const backend = 'https://' + project + '.supabase.co';
const draft = /^https:\/\/[0-9a-f]{24}--revitalizedacademy\.netlify\.app$/;
const loopback = /^http:\/\/(?:localhost|127\.0\.0\.1):5173$/;
const assets = new Set([
  ...require('../../../config/public-files.json').filter(file =>
    /^(?:portal\/(?:[^/]+\.(?:js|css)|index\.html|affiliate-office\/[\w-]+\.(?:css|mjs))|member\/(?:index\.html|onboarding\/onboarding\.(?:css|js))|css\/review-standard\.css|js\/environment\.js)$/.test(file)),
  ...require('../../../config/release-338-public-files.json').review_338.filter(file =>
    /^(?:assets\/fonts\/noto-sans\/|member\/(?:app|events|habits|navigation|profile-photo)\/|portal\/health-hope-live\.|css\/dashboard-splash\.css$)/.test(file)),
  'portal/manifest.webmanifest', 'assets/images/justyn-elle-professional-approved-102.png',
  'assets/images/revitalized-icon-approved.png', 'assets/images/revitalized-logo-dark-approved-v69.png',
  'assets/images/revitalized-logo-light-approved.png', 'assets/images/revitalized-shield-approved-v69.png',
]);

function runtime(origin, env) {
  const local = loopback.test(origin);
  const review = origin === 'https://deploy-preview-395--revitalizedacademy.netlify.app';
  if (review) {
    assert(env.NETLIFY==='true' && env.CONTEXT==='deploy-preview' && env.DEPLOY_PRIME_URL===origin && draft.test(env.DEPLOY_URL));
  } else {
    assert(origin === 'draft' || draft.test(origin) || local, 'Use a TEST draft or loopback origin');
    assert(!env.NETLIFY && env.CONTEXT !== 'production' && env.RVA_ENVIRONMENT !== 'production',
      'Only manual TEST builds are supported');
    assert(!env.RVA_PAYMENT_MODE || env.RVA_PAYMENT_MODE === 'synthetic', 'TEST payments must be synthetic');
  }
  const key = env.RVA_R12_PREVIEW_PUBLISHABLE_KEY;
  assert(typeof key === 'string' && /^sb_publishable_[A-Za-z0-9_-]{6,160}$/.test(key) && key !== require('../../../config/production.json').supabaseKey,
    'A TEST publishable key is required');
  // A zipped draft receives its immutable URL only after upload. Check the host
  // before exposing even the public config, including on the standalone HHL page.
  const check = origin === 'draft' ? draft + '.test(location.origin)'
    : JSON.stringify(review ? [origin,env.DEPLOY_URL] : [origin])+'.includes(location.origin)';
  const values = {
    environment: local ? 'local' : 'staging', supabaseUrl: backend, supabaseKey: key,
    paymentMode: 'synthetic', affiliateOfficeEnabled: true, affiliateReferralsEnabled: false,
    hhlClassGroupsPreview: true,
  };
  resolve({...values, appOrigin:origin === 'draft' ? 'https://' + '0'.repeat(24) + '--revitalizedacademy.netlify.app' : origin});
  return 'if(!(' + check + ')) throw Error("TEST origin required");\n' +
    'window.RVA_PUBLIC_CONFIG=Object.freeze({...'+JSON.stringify(values)+', appOrigin:location.origin});\n';
}

function page(file, html) {
  return html.replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2\.57\.4\/dist\/umd\/supabase(?:\.min)?\.js/g, '/js/supabase.min.js')
    .replace(/((?:portal-programs|health-hope-live|review-standard)\.(?:js|css))\?v=[\w-]+/g, '$1?v=habits-20261217')
    // Drop the unrelated uploader and archived owner-only scripts missing from source.
    .replace(/<(?:script [^>]*src|link [^>]*href)="([^"?]+)(?:\?[^"]*)?"[^>]*>(?:<\/script>)?/g, (tag, url) => {
      const asset = path.posix.resolve('/', path.dirname(file), url).slice(1);
      if (assets.has(asset) || ['runtime-config.js', 'js/supabase.min.js'].includes(asset)) return tag;
      assert(file === 'portal/index.html' && /(?:roadmap|v3-founder-review|owner-|tus-js-client)/.test(asset),
        'Unreviewed preview dependency: ' + asset);
      return '';
    });
}

function previewSource(file, bytes) {
  if (file.endsWith('.html')) return page(file, bytes.toString());
  // Strip both legacy production fallbacks. Leave js/environment.js (the production denylist) intact.
  if (file === 'portal/portal.js') return bytes.toString().replace(
    /  const productionOrigins = [\s\S]*?\n    } : null;/,
    '  const binding = environment?.allowedOrigins?.includes(location.origin) ? environment : null;');
  if (file === 'portal/portal-mfa.js') return bytes.toString().replace(
    /  const productionOrigins=[\s\S]*?  const projectUrl=.*?;/,
    '  if (!environment) return;\n  const projectUrl = environment.supabaseUrl;');
  // Static previews have no API proxies. Keep the original user token, database
  // permissions and response checks for the dashboard switcher and Office reads.
  if (file === 'portal/portal-dashboard-switcher.js') return bytes.toString()
    .replace('"/api/health-hope-live/staff"', JSON.stringify(backend + '/rest/v1/rpc/hhl_event_operations'))
    .replace('headers: { "Content-Type"', 'headers: { apikey: window.RVA_PUBLIC_CONFIG.supabaseKey, "Content-Type"')
    .replace('action: "overview", data:', 'p_action: "overview", p_data:')
    .replace('href: "/portal/health-hope-live"', 'href: "/portal/health-hope-live.html"');
  if (file === 'portal/affiliate-office/affiliate-api-transport.mjs') {
    return "import { readOffice } from './preview-reads.mjs';\n" + bytes.toString()
      .replace("PRODUCTION_ORIGIN = 'https://revitalizedacademy.com'", 'PRODUCTION_ORIGIN = window.RVA_PUBLIC_CONFIG.appOrigin')
      .replace("canonical.protocol !== 'https:'", "(canonical.protocol !== 'https:' && window.RVA_PUBLIC_CONFIG.environment !== 'local')")
      .replace('await fetchImpl(`${origin}/api/affiliate-office${route}`, {', 'await readOffice(fetchImpl, route, {');
  }
  return bytes;
}

function build(origin, output, env = process.env) {
  const config = runtime(origin, env);
  const dir = path.resolve(output);
  assert(path.basename(dir) === 'dist' && !fs.existsSync(dir) &&
    fs.realpathSync(path.dirname(dir)) === path.dirname(dir), 'Use a fresh dist directory');
  fs.mkdirSync(dir);
  function copy(file, data) {
    const dest = path.join(dir, file);
    assert(dest.startsWith(dir + path.sep));
    fs.mkdirSync(path.dirname(dest), {recursive:true});
    fs.writeFileSync(dest, data, {flag:'wx'});
  }
  for (const file of assets) {
    const src = path.join(root, file);
    assert(!file.includes('..') && fs.realpathSync(src) === src && fs.lstatSync(src).isFile());
    const bytes = previewSource(file, fs.readFileSync(src));
    assert(!bytes.includes('voalfpxiyznnqfcqcymd.supabase.co'), 'Production URL in ' + file);
    copy(file, bytes);
  }
  copy('portal/affiliate-office/preview-reads.mjs', fs.readFileSync(path.join(__dirname, 'preview-reads.mjs')));
  copy('js/supabase.min.js', fs.readFileSync(path.join(root, 'node_modules/@supabase/supabase-js/dist/umd/supabase.js')));
  copy('runtime-config.js', config);
  copy('_headers', "/*\n  Content-Security-Policy: default-src 'self'; connect-src 'self' " + backend +
    "; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: " + backend +
    "; form-action 'self'; base-uri 'self'; object-src 'none'; worker-src 'none'; frame-ancestors 'none'\n" +
    "  X-Robots-Tag: noindex, nofollow, noarchive\n  Referrer-Policy: no-referrer\n  Cache-Control: no-store\n");
  copy('_redirects', '/ /portal/ 302\n/login /portal/ 302\n');
  return {project, origin, files: assets.size + 5};
}
module.exports = {build, project, runtime};
if (require.main === module) console.log(build(process.argv[2], process.argv[3]));
