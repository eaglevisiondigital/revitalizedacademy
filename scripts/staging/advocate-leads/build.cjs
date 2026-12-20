'use strict';

// Build into a fresh directory. Only public/ is static. The two files under
// functions/ belong at the root of one advocate-office function archive.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '../../..');
const projectRef = 'ferlxtisjxdvkjkgkqiy';
const project = 'https://' + projectRef + '.supabase.co';
const immutable = /^https:\/\/[0-9a-f]{24}--revitalizedacademy\.netlify\.app$/;
const reviewOrigin = 'https://deploy-preview-396--revitalizedacademy.netlify.app';
const local = 'https://localhost:4123';
const publicFiles = require('../../../config/public-files.json');
const assets = publicFiles.filter(name =>
  /^portal\/portal(?:-(?:account|action-center|advocate-assignment|dashboard-switcher|journey|mfa|people|people-directory|permissions|polish|shell|staff-onboarding|team-calendar))?\.(?:js|css)$/.test(name)
  || /^portal\/affiliate-office\/[\w-]+\.(?:mjs|css)$/.test(name)
  || /^assets\/images\/(?:revitalized-icon-approved|revitalized-logo-dark-approved-v69|justyn-elle-professional-approved-102)\.png$/.test(name)
  || ['portal/index.html','css/review-standard.css','assets/fonts/noto-sans/noto-sans-latin-wght-normal.woff2'].includes(name));

function read(name) {
  const file = path.join(root, name);
  if (!file.startsWith(root + path.sep) || fs.realpathSync(file) !== file) throw Error('Unsafe source path');
  return fs.readFileSync(file);
}
const text = file => read(file).toString();
function patch(source, pattern, replacement) {
  const result = source.replace(pattern, replacement);
  if (result === source) throw Error('Unrecognized preview input: ' + pattern);
  return result;
}

function officeSource(key, allowed) {
  // Compose the existing handler and its verified-subject preview wrapper. Do
  // not include the default production entry or the mock Office used by PR 338.
  let core = text('netlify/functions/affiliate-friday-office.mjs');
  core = patch(core, /function runtimeBindings\(\)[\s\S]*?export function createAffiliateOfficeHandler/, 'function createAffiliateOfficeHandler');
  core = patch(core, /export default function productionOffice[\s\S]*?async function office\(/, 'async function office(');
  const wrap = patch(text('scripts/office-preview-handler.mjs'), 'export function createPreviewOffice', 'function createPreviewOffice');
  return [
    core,
    'const preview = (() => {',
    wrap,
    'return createPreviewOffice; })();',
    'const validOrigin = ' + allowed + ';',
    'const bindings = ' + JSON.stringify({project, publicKey:key, useBuildBindings:true}) + ';',
    text('scripts/staging/advocate-leads/office-adapter.mjs')
  ].join('\n');
}

function build(out, origin, key = process.env.RVA_R12_PREVIEW_PUBLISHABLE_KEY, reviewCommit) {
  if (!out || fs.existsSync(out)) throw Error('Use a fresh output directory');
  if (reviewCommit !== undefined) {
    if (origin !== reviewOrigin || !/^[0-9a-f]{40}$/.test(reviewCommit)) throw Error('Invalid PR 396 binding');
  } else if (origin !== undefined && origin !== local && !immutable.test(origin)) throw Error('Use an immutable TEST origin or ' + local);
  if (!/^sb_publishable_[A-Za-z0-9_-]{16,160}$/.test(key) || text('portal/portal.js').includes(key)) throw Error('TEST publishable key required');
  // Before a digest deploy is created, Netlify has not assigned its URL yet.
  const allowed = origin === undefined ? 'origin => ' + immutable + '.test(origin)' : 'origin => origin === ' + JSON.stringify(origin);
  const config = {environment:'staging', supabaseUrl:project, supabaseKey:key, paymentMode:'synthetic',
    affiliateOfficeEnabled:true, affiliateReferralsEnabled:false, advocateTestDelivery:true,
    advocateReassignment:origin === reviewOrigin && Boolean(reviewCommit)};
  const runtime = `(() => {
    const allowed = ${allowed};
    if (!allowed(location.origin)) throw Error("Unexpected preview origin");
    window.RVA_PUBLIC_CONFIG = Object.freeze({ ...${JSON.stringify(config)}, appOrigin:location.origin });
  })();\n`;
  const outputs = new Map([
    ['runtime-config.js', runtime],
    ['js/environment.js', text('js/environment.js')],
    ['js/supabase.min.js', read('node_modules/@supabase/supabase-js/dist/umd/supabase.js')]
  ]);
  const names = new Set([...assets,...outputs.keys()]);
  for (const name of assets) {
    let data = read(name);
    if (name === 'portal/index.html') {
      data = data.toString().replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2\.57\.4\/dist\/umd\/supabase(?:\.min)?\.js/g, '/js/supabase.min.js')
        .replace(/<(?:script [^>]*src|link [^>]*href)="([^"?]+)(?:\?[^"]*)?"[^>]*>(?:<\/script>)?/g,
          (tag, url) => names.has(path.posix.resolve('/portal',url).slice(1)) ? tag : '')
        .replace('<title>','<title>TEST · ')
        .replace('ReVitalized Academy Operations','TEST · People and Advocate Office')
        .replace('>STAFF PORTAL<','>TEST · STAFF PORTAL<');
      for (const asset of ['portal-advocate-assignment.js','portal-people-directory.js','portal-team-calendar.js','/js/supabase.min.js']) {
        if (!data.includes(asset)) throw Error('Missing preview script: ' + asset);
      }
    } else if (name === 'portal/portal.js') {
      data = patch(data.toString(), /  const productionOrigins =[\s\S]*? : null;/,
        '  const binding = environment?.allowedOrigins?.includes(window.location.origin) ? environment : null;');
    } else if (name === 'portal/portal-mfa.js') {
      data = patch(data.toString(), /  const productionOrigins=[\s\S]*?const api=factory/,
        '  if (!environment) return;\n  const projectUrl=environment.supabaseUrl;\n  const api=factory');
    } else if (name === 'portal/portal-dashboard-switcher.js') {
      data = patch(data.toString(), /  async function checkHealthHope[\s\S]*?\n  }/, '  async function checkHealthHope() { return false; }');
    } else if (name === 'portal/portal-shell.js') {
      data = data.toString().replace('nav.forEach((item) => {', 'nav.filter(i=>["dashboard","people","calendar"].includes(i.key)).forEach((item) => {')
        .replace('item.subs.forEach(', 'item.subs.slice(0,1).forEach(')
        .replace(/  const contentNavigation=[\s\S]*?navEl.append\(contentNavigation\);/,'')
        .replace('qa.forEach(', 'qa.filter(([,key])=>["people","calendar"].includes(key)).forEach(')
        .replace('if(!Object.hasOwn(workspaceMap,key))', 'if(!["dashboard","people","calendar"].includes(key))')
        .replaceAll('(workspaceMap[key]||[]).filter(Boolean)', '(workspaceMap[key]||[]).slice(0,key==="dashboard"?2:1).filter(Boolean)');
    } else if (name.startsWith('portal/affiliate-office/') && name.endsWith('.mjs')) {
      data = data.toString().replaceAll("'https://revitalizedacademy.com'", 'globalThis.RVA_ENV.appOrigin');
    }
    if (data.includes('voalfpxiyznnqfcqcymd') || data.includes('https://revitalizedacademy.com')) throw Error('Unexpected production binding in ' + name);
    outputs.set(name,data);
  }
  outputs.set('_headers', `/*
  Content-Security-Policy: default-src 'self'; connect-src 'self' ${project}; img-src 'self' data:; style-src 'self' 'unsafe-inline'; base-uri 'none'; object-src 'none'; worker-src 'none'; frame-ancestors 'none'; form-action 'self'
  X-Robots-Tag: noindex, nofollow, noarchive
  Referrer-Policy: no-referrer
  Cache-Control: no-store
`);
  // In PR builds the V2 handler has literal API routes. Only a manual archive
  // needs a Lambda shim and a path rewrite.
  let fn = officeSource(key,allowed);
  if (reviewCommit) {
    // Keep Auth storage, the Office handler and every asset on the PR alias.
    outputs.set('_redirects', '/ /portal/ 302\n/login /portal/ 302\n');
    const [source,legacy] = fn.split('// Direct function ZIP uploads');
    if (!legacy || !source.includes('export const config') || !source.includes('export default')) throw Error('Office handler unavailable');
    fn = source;
  } else {
    outputs.set('_redirects', '/api/affiliate-office/* /.netlify/functions/advocate-office/:splat 200!\n/ /portal/ 302\n/login /portal/ 302\n');
  }
  const digest = createHash('sha256').update(fn);
  for (const [file, data] of outputs) digest.update(file).update(data);
  const marker = {environment:'TEST', projectRef, origin:origin || 'immutable', sha256:digest.digest('hex')};
  if (reviewCommit) marker.commit = reviewCommit;
  outputs.set('advocate-leads-build.json', JSON.stringify(marker) + '\n');
  fs.mkdirSync(out,{recursive:true});
  function write(name,data) {
    const dest = path.join(out,name);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,data,{flag:'wx'});
  }
  for (const [name,data] of outputs) write('public/'+name,data);
  write('functions/advocate-office.mjs',fn);
  if (!reviewCommit) write('functions/advocate-office.js', "exports.handler = async (...args) => (await import('./advocate-office.mjs')).handler(...args);\n");
  return marker;
}

module.exports = {build, projectRef, reviewOrigin};
if (require.main === module) console.log(build(process.argv[2],process.argv[3]));
