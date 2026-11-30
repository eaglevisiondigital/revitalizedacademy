#!/usr/bin/env node
'use strict';

// This overlay targets the recovered serving-source lineage, not the older
// reconstructed referral entry in this checkout. It never deploys a package.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SOURCE_PATH = 'netlify/functions/_shared/affiliate-public-referrals.mjs';
const SOURCE_SHA256 = '101d34fb05c7a6b7abd1c9f2a636a9ed83f8d4843306113580811d84a98fc9d9';
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

const helpers = `// Sharing platforms append these non-authoritative tracking parameters.
// They never select a destination or enter the attribution RPC payload.
const REFERRAL_TRACKING_KEYS = new Set([
 'fbclid','gclid','dclid','gbraid','wbraid','msclkid','ttclid','twclid','li_fat_id','igshid',
 'utm_source','utm_medium','utm_campaign','utm_term','utm_content','utm_id',
 'utm_source_platform','utm_creative_format','utm_marketing_tactic'
]);
const referralQueryAllowed = url => url.searchParams.getAll('to').length <= 1 &&
 [...url.searchParams.keys()].every(key => key === 'to' || REFERRAL_TRACKING_KEYS.has(key));
const publicReferralNavigation = request => request.method === 'GET' && new URL(request.url).pathname.startsWith('/r/');
const referralUnavailablePage = status => new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Referral link unavailable | ReVitalized Academy</title></head><body><main><h1>This referral link is unavailable</h1><p>Please ask your Health Advocate for a current link, or visit ReVitalized Academy.</p><p><a href="/">Visit ReVitalized Academy</a></p></main></body></html>', {status,headers:{
 'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store',
 'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Vary':'Cookie',
 'X-Robots-Tag':'noindex, nofollow',
 'Content-Security-Policy':"default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
}});
`;

function replaceOnce(source, oldText, newText) {
  if (source.split(oldText).length !== 2) throw Error('Recovered referral source anchor mismatch');
  return source.replace(oldText, newText);
}

function patchSource(bytes) {
  if (sha256(bytes) !== SOURCE_SHA256) {
    throw Error('Recovered referral source SHA-256 does not match the reviewed baseline');
  }
  let source = bytes.toString('utf8');
  source = replaceOnce(source, 'export function referralToken(request){', helpers + 'export function referralToken(request){');
  const start = source.indexOf('export function createAffiliatePublicReferralHandler(');
  const end = source.indexOf('/** Same actual HHL handler:');
  if (start < 0 || end <= start) throw Error('Recovered referral handler boundaries unavailable');
  let handler = source.slice(start, end);
  handler = replaceOnce(handler, ' return async request=>{try{',
    ' return async request=>{\n  const reply=(value,status=200,extra={})=>publicReferralNavigation(request)&&status>=400?referralUnavailablePage(status):response(value,status,extra);\n  try{');
  handler = replaceOnce(handler,
    "   const code=url.pathname.slice(3),keys=[...url.searchParams.keys()],destination=url.searchParams.get('to')||'website';",
    "   const code=url.pathname.slice(3),destination=url.searchParams.get('to')||'website';");
  handler = replaceOnce(handler,
    "keys.some(k=>k!=='to')||keys.length>1",
    '!referralQueryAllowed(url)');
  handler = handler.replaceAll('return response(', 'return reply(');
  source = source.slice(0, start) + handler + source.slice(end);
  return Buffer.from(source, 'utf8');
}

function rejectSymlinkAncestors(target) {
  let cursor = path.resolve(target);
  while (true) {
    if (fs.existsSync(cursor) && fs.lstatSync(cursor).isSymbolicLink()) throw Error('Symlink path is not accepted');
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }
}

function prepare({ sourceRoot, outputRoot }) {
  if (!sourceRoot || !outputRoot) throw Error('Both sourceRoot and outputRoot are required');
  const input = path.resolve(sourceRoot, SOURCE_PATH);
  const destination = path.resolve(outputRoot);
  rejectSymlinkAncestors(input);
  rejectSymlinkAncestors(destination);
  if (fs.existsSync(destination)) throw Error('Output directory must not exist; preserve prior evidence');
  if (!fs.statSync(input).isFile()) throw Error('Recovered referral source is not a regular file');
  const original = fs.readFileSync(input);
  const patched = patchSource(original);
  const result = {
    schema_version: 1,
    source_path: SOURCE_PATH,
    source_sha256: SOURCE_SHA256,
    patched_sha256: sha256(patched),
    patched_size_bytes: patched.length,
    files_in_overlay: [SOURCE_PATH],
    production_deployment_performed: false,
  };
  const output = path.join(destination, SOURCE_PATH);
  fs.mkdirSync(path.dirname(output), { recursive: true, mode: 0o700 });
  fs.writeFileSync(output, patched, { flag: 'wx', mode: 0o600 });
  if (sha256(fs.readFileSync(output)) !== result.patched_sha256) throw Error('Written referral overlay hash mismatch');
  fs.writeFileSync(path.join(destination, 'referral-repair-manifest.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  return result;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length !== 4 || args[0] !== '--source-root' || args[2] !== '--output-root') {
    console.error('Usage: node scripts/patch-recovered-referral.cjs --source-root <verified-release-source> --output-root <new-overlay-directory>');
    process.exitCode = 1;
  } else {
    try { console.log(JSON.stringify(prepare({ sourceRoot: args[1], outputRoot: args[3] }), null, 2)); }
    catch (error) { console.error(error.message); process.exitCode = 1; }
  }
}

module.exports = { SOURCE_PATH, SOURCE_SHA256, sha256, patchSource, prepare };
