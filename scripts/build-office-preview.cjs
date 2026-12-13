#!/usr/bin/env node
'use strict';

// A bounded preview of the shared Portal and Office. A verified locked source
// supports release comparisons. Repository source is an explicit preview option.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');

const REPO = path.resolve(__dirname, '..');
const MANIFEST = path.join(REPO, 'config/locked-deploy-6b08f18e7db6bef5873e5d1e.json');
const PREVIEW_SUPABASE_URL = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const HHL_STAFF_PREVIEW_ORIGIN = 'https://deploy-preview-275--revitalizedacademy.netlify.app';
const PRODUCTION_URL = 'https://voalfpxiyznnqfcqcymd.supabase.co';
const PRODUCTION_KEY = 'sb_publishable_09WCwErmz_KpKsI7AtlHyg_SQtHWmZd';
const PRODUCTION_ORIGINS = ['https://revitalizedacademy.com', 'https://www.revitalizedacademy.com', 'https://revitalizedacademy.netlify.app'];
const SDK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.min.js';
const WORKSPACE_FIXTURE = 'workspace-preview-fixture.js';
const HEALTH_HOPE_PAGE = 'portal/health-hope-live.html';
const SHARED_SHELL_CSS = 'portal/affiliate-office/shell.css';
const OFFICE_STYLE = 'portal/affiliate-office/office.css';
const OFFICE_FILES = [
  'model.mjs', 'icons.mjs', 'live-operations.mjs', 'live-office.mjs',
  'pages.mjs', 'office.css', 'app.mjs', 'connected.mjs',
  'affiliate-api-transport.mjs', 'operations-adapter.mjs', 'hhl-adapter.mjs', 'backend-contracts.mjs',
].map(name => 'portal/affiliate-office/' + name);
const SCRIPTS = [
  'runtime-config.js', 'js/environment.js', 'portal/portal-mfa.js', 'portal/portal.js',
  'portal/portal-permissions.js', 'portal/portal-staff-access.js', 'portal/portal-staff-onboarding.js', 'portal/portal-account.js',
  'portal/portal-shell.js', 'portal/portal-dashboard-switcher.js', 'portal/health-hope-live.js',
];
const STYLES = [
  'portal/portal.css', 'portal/portal-staff-access.css', 'portal/portal-agreements.css',
  'portal/portal-staff-onboarding.css', 'portal/portal-shell.css', 'portal/portal-polish.css', 'portal/portal-dashboard-switcher.css',
  'portal/health-hope-live.css', 'css/health-hope-live.css', SHARED_SHELL_CSS,
];
const CONTACT_ASSIGNMENT_SCRIPTS = ['portal/portal-people.js', 'portal/portal-people-directory.js', 'portal/portal-coaching.js'];
const CONTACT_ASSIGNMENT_STYLES = ['portal/portal-people.css', 'portal/portal-coaching.css'];
const CONTACT_ASSIGNMENT_ALIAS = /^rva-contact-assignment(?:-[a-z0-9]+)*--revitalizedacademy\.netlify\.app$/;
const CONTACT_ASSIGNMENT_EXCLUDED_REFS = new Set(['voalfpxiyznnqfcqcymd', 'ferlxtisjxdvkjkgkqiy', 'bvooallokgfktssadsrv']);
const IMAGES = [
  'revitalized-logo-dark-approved-v69.png', 'justyn-elle-professional-approved-102.png',
  'revitalized-shield-approved-v69.png', 'revitalized-icon-approved.png',
].map(name => 'assets/images/' + name);
const OVERLAYS = new Set([
  ...OFFICE_FILES, 'portal/index.html', 'portal/portal.js', 'portal/portal-permissions.js',
  'portal/portal-staff-access.js', 'portal/portal-staff-onboarding.js', 'portal/portal-account.js', 'portal/portal-shell.js',
  'portal/portal-shell.css', 'portal/portal-polish.css', HEALTH_HOPE_PAGE, 'portal/health-hope-live.js', 'portal/health-hope-live.css',
]);
const ADDITIONS = new Set(['portal/portal-dashboard-switcher.js', 'portal/portal-dashboard-switcher.css', SHARED_SHELL_CSS]);
const ROUTES = [
  '/api/affiliate-office/session', '/api/affiliate-office/contacts',
  '/api/affiliate-office/contacts/:contactId', '/api/affiliate-office/contacts/:contactId/notes',
  '/api/affiliate-office/tasks', '/api/affiliate-office/tasks/:taskId',
  '/api/affiliate-office/referral-profile', '/api/affiliate-office/links',
];
const HHL_STAFF_ROUTE = '/api/health-hope-live/staff';
const HHL_STAFF_HANDLER = 'hhl-round-b-preview-handler.mjs';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const fail = message => { throw new Error(message); };

function validateConfig(input = {}) {
  const repositorySource = input.repositorySource === true;
  const contactAssignments = input.contactAssignments === true;
  if (repositorySource && input.lockedStaticDir !== undefined) fail('Choose one preview source');
  const fields = ['outputDir', 'previewOrigin', 'previewSupabaseUrl', 'previewPublicKey'];
  if (!repositorySource) fields.push('lockedStaticDir');
  for (const field of fields) {
    if (typeof input[field] !== 'string' || !input[field] || input[field].trim() !== input[field]) fail('Missing or invalid ' + field);
  }
  let origin;
  try { origin = new URL(input.previewOrigin); } catch { fail('Invalid previewOrigin'); }
  const fixture = input.allowFixtureOrigin === true && /^[a-z0-9-]+\.example\.invalid$/.test(origin.hostname);
  const hosted = /^(?:[a-z0-9][a-z0-9-]*--revitalizedacademy|revitalizedacademy-office-preview(?:-[a-z0-9-]+)?)\.netlify\.app$/.test(origin.hostname);
  if (origin.origin !== input.previewOrigin || origin.protocol !== 'https:' || origin.username || origin.password || origin.port || (!fixture && !hosted) || PRODUCTION_ORIGINS.includes(input.previewOrigin)) fail('An explicit isolated RVA preview origin is required');
  if (input.hhlStaffPreview && (!repositorySource || input.workspaceFixture || origin.origin !== HHL_STAFF_PREVIEW_ORIGIN)) fail('Health & Hope Live staff preview requires repository source and its approved preview origin');
  let projectRef = new URL(PREVIEW_SUPABASE_URL).hostname.split('.')[0];
  if (contactAssignments) {
    const pullRequest = input.previewPullRequestNumber;
    const pullRequestHost = Number.isSafeInteger(pullRequest) && pullRequest > 277 &&
      origin.hostname === `deploy-preview-${pullRequest}--revitalizedacademy.netlify.app`;
    if (!repositorySource || input.workspaceFixture || input.hhlStaffPreview || fixture ||
        (!CONTACT_ASSIGNMENT_ALIAS.test(origin.hostname) && !pullRequestHost)) {
      fail('Contact assignments require repository source and a dedicated Netlify preview origin');
    }
    const project = /^https:\/\/([a-z]{20})\.supabase\.co$/.exec(input.previewSupabaseUrl);
    if (!project || CONTACT_ASSIGNMENT_EXCLUDED_REFS.has(project[1])) fail('Contact assignments require a dedicated Supabase preview project');
    projectRef = project[1];
  } else if (input.previewSupabaseUrl !== PREVIEW_SUPABASE_URL) {
    fail('Only the approved preview Supabase project is allowed');
  }
  const key = input.previewPublicKey;
  if (key === PRODUCTION_KEY) fail('Production public key is forbidden');
  if (!/^sb_publishable_[A-Za-z0-9_-]{16,160}$/.test(key)) {
    let claims;
    try {
      if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(key)) throw Error();
      claims = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8'));
    } catch { fail('Only a public publishable key or preview-project anon key is allowed'); }
    if (claims.role !== 'anon' || claims.ref !== projectRef) fail('Only a preview-project anon key is allowed');
  }
  return { ...input, repositorySource, contactAssignments, fixtureOnly: fixture,
    lockedStaticDir: repositorySource ? null : path.resolve(input.lockedStaticDir), outputDir: path.resolve(input.outputDir) };
}

function noSymlinkAncestors(name) {
  for (let current = name; ; current = path.dirname(current)) {
    if (fs.existsSync(current) && fs.lstatSync(current).isSymbolicLink()) fail('Symlink paths are not accepted');
    if (path.dirname(current) === current) break;
  }
}

function rebind(text, c) {
  return text.replaceAll(PRODUCTION_URL, c.previewSupabaseUrl)
    .replaceAll(PRODUCTION_KEY, c.previewPublicKey)
    .replaceAll(PRODUCTION_ORIGINS[1], c.previewOrigin)
    .replaceAll(PRODUCTION_ORIGINS[2], c.previewOrigin)
    .replaceAll(PRODUCTION_ORIGINS[0], c.previewOrigin);
}

function runtimeConfig(c) {
  const config = {
    environment: 'staging', supabaseUrl: c.previewSupabaseUrl, supabaseKey: c.previewPublicKey,
    appOrigin: c.previewOrigin, paymentMode: 'synthetic', affiliateOfficeEnabled: !c.hhlStaffPreview, affiliateReferralsEnabled: false,
  };
  for (const name of ['publicSiteOrigin', 'onboardingOrigin', 'authOrigin', 'recoveryOrigin', 'signupOrigin', 'signerOrigin', 'notificationOrigin']) config[name] = c.previewOrigin;
  // Keep the requested workspace, Auth callback query and hash intact.
  return '(function(){if(window.location.origin!==' + JSON.stringify(c.previewOrigin) + ')throw Error("Preview origin mismatch");' +
    'window.RVA_PUBLIC_CONFIG = ' + JSON.stringify(config) + ';})();\n';
}

function wrapper(c) {
  return `// Preview-only binding fence. The imported candidate is copied byte-for-byte.
import { createAffiliateOfficeHandler } from '../lib/affiliate-office-core.mjs';
import { createPreviewOffice } from '../lib/office-preview-handler.mjs';
const bindings = {
  origin: ${JSON.stringify(c.previewOrigin)},
  project: ${JSON.stringify(c.previewSupabaseUrl)},
  publicKey: ${JSON.stringify(c.previewPublicKey)},
  useBuildBindings: ${c.useBuildBindings === true},
};
export const config = {
  path: [
    "/api/affiliate-office/session",
    "/api/affiliate-office/contacts",
    "/api/affiliate-office/contacts/:contactId",
    "/api/affiliate-office/contacts/:contactId/notes",
    "/api/affiliate-office/tasks",
    "/api/affiliate-office/tasks/:taskId",
    "/api/affiliate-office/referral-profile",
    "/api/affiliate-office/links",
  ],
};
export default createPreviewOffice(bindings, createAffiliateOfficeHandler({
  supabaseUrl: bindings.project, supabaseKey: bindings.publicKey,
}));
`;
}

function hhlStaffWrapper(c) {
  return `import { createHhlStaffPreview } from '../lib/${HHL_STAFF_HANDLER}';
export const config = { path: '${HHL_STAFF_ROUTE}' };
export default createHhlStaffPreview({
  origin: ${JSON.stringify(c.previewOrigin)},
  project: ${JSON.stringify(c.previewSupabaseUrl)},
  publicKey: ${JSON.stringify(c.previewPublicKey)},
});
`;
}

function buildPreview(input) {
  const c = validateConfig(input);
  noSymlinkAncestors(c.outputDir);
  if (fs.existsSync(c.outputDir)) fail('outputDir must be fresh');
  if (!fs.statSync(path.dirname(c.outputDir)).isDirectory()) fail('outputDir parent must exist');
  let receipt = null, manifest = null, manifestSha256 = null;
  const baseline = new Map();
  if (!c.repositorySource) {
    const relative = path.relative(c.lockedStaticDir, c.outputDir);
    if (!relative || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative))) fail('Output cannot be inside the locked source');
    try {
      receipt = JSON.parse(execFileSync('python3', [path.join(REPO, 'scripts/recover-locked-deploy.py'), '--verify-dir', c.lockedStaticDir], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
    } catch { fail('Locked static source verification failed; no preview was written'); }
    const manifestBytes = fs.readFileSync(MANIFEST);
    manifestSha256 = hash(manifestBytes);
    if (manifestSha256 !== receipt.manifest_sha256) fail('Manifest changed during locked source verification');
    manifest = JSON.parse(manifestBytes);
    if (manifest.file_count !== receipt.file_count) fail('Verified locked file count mismatch');
    for (const entry of manifest.files) baseline.set(entry.path, entry);
  }
  const files = [], pending = [], excludedScripts = [], excludedStyles = [];
  function add(outputPath, bytes, sourcePath = null, sourceKind = 'generated', sourceBytes = null, transformations = []) {
    bytes = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
    const prior = sourcePath ? baseline.get(sourcePath) : null;
    files.push({ path: outputPath, source_path: sourcePath, source_kind: sourceKind, baseline_sha256: prior?.sha256 || null,
      source_sha256: sourceBytes ? hash(sourceBytes) : null, output_sha256: hash(bytes), bytes: bytes.length,
      changed_from_baseline: prior ? prior.sha256 !== hash(bytes) : null, transformations });
    pending.push([outputPath, bytes]);
  }
  const scripts = [...SCRIPTS];
  const styles = [...STYLES];
  if (c.hhlStaffPreview) {
    scripts.push('portal/portal-messaging.js');
    styles.push('portal/portal-messaging.css');
  }
  if (c.contactAssignments) {
    scripts.push(...CONTACT_ASSIGNMENT_SCRIPTS);
    styles.push(...CONTACT_ASSIGNMENT_STYLES);
  }
  const selected = ['portal/index.html', HEALTH_HOPE_PAGE, ...scripts, ...styles, ...OFFICE_FILES, ...IMAGES];
  const scriptSource = c.workspaceFixture ? "'self'" : "'self' " + SDK;
  const connectSource = c.workspaceFixture ? "'none'" : "'self' " + c.previewSupabaseUrl;
  const csp = `default-src 'none'; script-src ${scriptSource}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src ${connectSource}; base-uri 'self'; form-action 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'`;
  for (const name of selected) {
    let bytes;
    let sourceKind = 'repository';
    if (!c.repositorySource && ADDITIONS.has(name)) {
      sourceKind = 'repo_addition';
    } else if (!c.repositorySource) {
      const entry = baseline.get(name);
      if (!entry) fail('Selected source is absent from the locked manifest: ' + name);
      const lockedBytes = fs.readFileSync(path.join(c.lockedStaticDir, name));
      if (hash(lockedBytes) !== entry.sha256) fail('Locked source changed after verification');
      sourceKind = OVERLAYS.has(name) ? 'repo_overlay' : 'locked_static';
      if (sourceKind === 'locked_static') bytes = lockedBytes;
    }
    if (c.repositorySource && name === 'runtime-config.js') {
      sourceKind = 'generated';
      bytes = Buffer.alloc(0);
    } else if (!bytes) {
      const sourceFile = path.join(REPO, name);
      noSymlinkAncestors(sourceFile);
      bytes = fs.readFileSync(sourceFile);
    }
    const transformations = [];
    let output = bytes;
    if (/\.(?:html|js|mjs|css)$/.test(name)) {
      let text = bytes.toString('utf8');
      if (name === 'runtime-config.js') {
        text = runtimeConfig(c); transformations.push('explicit preview public configuration');
      } else if (name !== 'js/environment.js') {
        // environment.js intentionally retains its production DENY mapping.
        const rebound = rebind(text, c);
        if (rebound !== text) transformations.push('known production URL/public key/origin rebound to exact preview');
        text = rebound;
      }
      if (name === HEALTH_HOPE_PAGE) {
        text = text.replace(SDK.replace('supabase.min.js', 'supabase.js'), SDK);
        transformations.push('same pinned Supabase SDK in minified preview form');
      }
      if (name === 'portal/index.html' || name === HEALTH_HOPE_PAGE) {
        text = text.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, tag => {
          const src = tag.match(/\bsrc=["']([^"']+)["']/i)?.[1];
          const target = src && new URL(src, c.previewOrigin + '/portal/');
          if (src === SDK && c.workspaceFixture) return `<script src="/${WORKSPACE_FIXTURE}" defer></script>`;
          if (src === SDK || target && target.origin === c.previewOrigin && scripts.includes(target.pathname.slice(1))) return tag;
          excludedScripts.push(src || '[inline script]'); return '';
        }).replace(/<link\b[^>]*>/gi, tag => {
          const rel = tag.match(/\brel=["']([^"']+)["']/i)?.[1];
          const href = tag.match(/\bhref=["']([^"']+)["']/i)?.[1];
          const target = href && new URL(href, c.previewOrigin + '/portal/');
          const asset = target?.pathname.slice(1);
          if (target?.origin === c.previewOrigin && (rel === 'stylesheet' ? styles.includes(asset) || asset === OFFICE_STYLE : IMAGES.includes(asset))) return tag;
          excludedStyles.push(href || '[unresolved link]'); return '';
        });
        // Static Netlify headers remain authoritative; this also fences local
        // HTML review. frame-ancestors is supported only in the HTTP header.
        text = text.replace(/<head>/i, '<head>\n<meta http-equiv="Content-Security-Policy" content="' + csp.replace("; frame-ancestors 'none'", '') + '">');
        if (!/<meta\s+name="robots"[^>]+noindex/i.test(text)) text = text.replace(/<head>/i, '<head>\n<meta name="robots" content="noindex,nofollow,noarchive">');
        text = text.replace('Live ReVitalized Academy 1.0 Data', 'Isolated preview data');
        transformations.push('Office script/style allowlist; CSP; noindex; preview data label');
      }
      output = Buffer.from(text);
    }
    const sourcePath = sourceKind === 'generated' ? null : name;
    add('public/' + name, output, sourcePath, sourceKind, sourcePath && bytes, transformations);
  }
  const corePath = c.hhlStaffPreview ? 'scripts/' + HHL_STAFF_HANDLER : 'netlify/functions/affiliate-friday-office.mjs';
  const core = fs.readFileSync(path.join(REPO, corePath));
  if (c.workspaceFixture) {
    const fixturePath = 'scripts/' + WORKSPACE_FIXTURE;
    const fixture = fs.readFileSync(path.join(REPO, fixturePath));
    add('public/' + WORKSPACE_FIXTURE, fixture, fixturePath, 'preview_only', fixture);
  } else if (c.hhlStaffPreview) {
    add('netlify/lib/' + HHL_STAFF_HANDLER, core, corePath, 'preview_only', core);
    add('netlify/functions/hhl-staff-preview.mjs', hhlStaffWrapper(c));
  } else {
    add('netlify/lib/affiliate-office-core.mjs', core, null, 'unchanged_candidate_function', core);
    const previewHandlerPath = 'scripts/office-preview-handler.mjs';
    const previewHandler = fs.readFileSync(path.join(REPO, previewHandlerPath));
    add('netlify/lib/office-preview-handler.mjs', previewHandler, previewHandlerPath, 'preview_only', previewHandler);
    add('netlify/functions/affiliate-friday-office.mjs', wrapper(c));
  }
  add('public/_headers', '/*\n  Content-Security-Policy: ' + csp + '\n  X-Robots-Tag: noindex, nofollow, noarchive\n  Cache-Control: no-store\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n');
  const entry = c.workspaceFixture ? '/portal/?shell-preview=1' : '/portal/';
  add('public/_redirects', `/ ${entry} 302\n/portal/health-hope-live /portal/health-hope-live.html 200\n`);
  add('public/robots.txt', 'User-agent: *\nDisallow: /\n');
  add('netlify.toml', '"$schema" = "https://open-api.netlify.com/netlify.schema.json"\n[build]\n  publish = "public"\n[functions]\n  directory = "netlify/functions"\n  node_bundler = "esbuild"\n');
  const scope = c.contactAssignments ? 'isolated contact assignment preview' : c.hhlStaffPreview
    ? 'isolated Health & Hope Live staff preview' : c.workspaceFixture ? 'synthetic workspace review' : 'isolated Office preview only';
  const evidence = {
    schema_version: 1, scope, fixture_only: c.fixtureOnly || c.workspaceFixture === true,
    source: c.repositorySource ? 'repository' : 'verified_locked_static_with_overlays',
    ...(c.sourceCommit ? { source_commit: c.sourceCommit } : {}),
    locked_deploy_id: manifest?.deploy_id ?? null, locked_archive_sha256: manifest?.archive_sha256 ?? null,
    locked_manifest_sha256: manifestSha256, source_verification: receipt,
    preview_origin: c.previewOrigin, preview_supabase_url: c.previewSupabaseUrl,
    public_key_sha256: hash(c.previewPublicKey), public_key_validation: 'Public format only; publishable-key project ownership must be verified at source.',
    candidate_function_source: c.workspaceFixture ? null : corePath, candidate_function_sha256: c.workspaceFixture ? null : hash(core),
    routes: c.hhlStaffPreview ? [HHL_STAFF_ROUTE] : c.workspaceFixture ? [] : ROUTES,
    excluded_scripts: excludedScripts, excluded_styles_and_manifest: excludedStyles,
    hosted_acceptance: false,
    limitations: c.hhlStaffPreview
      ? ['Health & Hope Live staff reads use the preview database. Public registration, delivery and the Advocate Office API are outside this build.']
      : c.workspaceFixture
        ? ['Browser-only synthetic session and read-only fixture responses. No credentials, APIs, database, or external service is connected.']
        : ['No production release or deployment.', 'No authenticated identity, grant, RPC contract, NDA signing or hosted browser acceptance is established by this build.', 'The Health & Hope Live API, public destinations, and password-reset page are not packaged. Referral link issuance is held.'],
    files,
  };
  // Everything is validated/read before creating this new output tree.
  fs.mkdirSync(c.outputDir);
  try {
    if (c.workspaceFixture) fs.mkdirSync(path.join(c.outputDir, 'netlify/functions'), { recursive: true });
    for (const [name, bytes] of pending) {
      const dest = path.join(c.outputDir, name);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, bytes, { flag: 'wx' });
    }
    fs.writeFileSync(path.join(c.outputDir, 'office-preview-manifest.json'), JSON.stringify(evidence, null, 2) + '\n', { flag: 'wx' });
  } catch (error) { fs.rmSync(c.outputDir, { recursive: true, force: true }); throw error; }
  return evidence;
}

module.exports = { buildPreview, validateConfig, PREVIEW_SUPABASE_URL, HHL_STAFF_PREVIEW_ORIGIN, OFFICE_FILES, ROUTES };
if (require.main === module) {
  try {
    const evidence = buildPreview({
      lockedStaticDir: process.env.RVA_LOCKED_STATIC_DIR,
      repositorySource: process.env.RVA_OFFICE_PREVIEW_REPOSITORY_SOURCE === 'true',
      outputDir: process.env.RVA_OFFICE_PREVIEW_OUTPUT_DIR,
      previewOrigin: process.env.RVA_OFFICE_PREVIEW_ORIGIN,
      previewSupabaseUrl: process.env.RVA_OFFICE_PREVIEW_SUPABASE_URL,
      previewPublicKey: process.env.RVA_OFFICE_PREVIEW_PUBLIC_KEY,
    });
    console.log(JSON.stringify({ status: 'built', scope: evidence.scope, file_count: evidence.files.length, hosted_acceptance: false }));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
