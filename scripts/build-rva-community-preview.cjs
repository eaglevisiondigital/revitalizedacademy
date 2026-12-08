const fs = require('node:fs');
const path = require('node:path');
const { resolve } = require('../js/environment.js');
const production = require('../config/production.json');
const publicFiles = require('../config/public-files.json');

const root = path.join(__dirname, '..');
const previewRef = 'ferlxtisjxdvkjkgkqiy';
const stagingSite = '071b252e-a922-4846-a784-8dca1edad377';
const previewBranch = 'codex/rva-cl22-community-consolidation';
const commonScripts = [
  'js/rva-community-messages.js',
  'js/rva-community-safety.js',
  'js/rva-community-groups.js',
  'js/rva-community-preview-routes.js'
];
const styles = [
  'css/rva-community-messages.css',
  'css/rva-community-groups.css',
  'css/rva-community-preview.css'
];
const memberAssets = [
  'member/messages/index.html',
  'member/messages/messages.js',
  'js/rva-community-peer.js',
  'css/rva-community-peer.css'
];
const excluded = new Set(['portal/portal-member-messaging.js', 'portal/portal-member-messaging.css']);

function previewConfig(env) {
  const config = resolve({
    environment: 'staging',
    supabaseUrl: `https://${previewRef}.supabase.co`,
    supabaseKey: env.RVA_COMMUNITY_PREVIEW_PUBLISHABLE_KEY,
    appOrigin: env.RVA_COMMUNITY_PREVIEW_ORIGIN,
    paymentMode: 'synthetic'
  });
  const host = new URL(config.appOrigin).hostname;
  if (!/^(?:deploy-preview-\d+|[0-9a-f]{24})--revitalizedacademy-staging\.netlify\.app$/.test(host)) {
    throw new Error('The Community build requires a draft URL on the separate RVA staging site');
  }
  if (config.supabaseKey === production.supabaseKey) throw new Error('The Community build requires the preview public key');
  if (env.NETLIFY && (env.SITE_ID !== stagingSite || env.CONTEXT !== 'deploy-preview' || env.BRANCH !== previewBranch)) {
    throw new Error('Community builds on Netlify require the dedicated staging site and CL-22 Deploy Preview');
  }
  return config;
}

function replaceOne(source, find, value, label) {
  const matches = source.match(typeof find === 'string' ? new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g') : new RegExp(find.source, find.flags.replace('g', '') + 'g'));
  if (matches?.length !== 1) throw new Error(`Expected one preview source marker for ${label}`);
  return source.replace(find, () => value);
}

function addStyles(html, files) {
  const tags = files.map(file => `<link rel="stylesheet" href="/${file}">`);
  return replaceOne(html, '</head>', `${tags.join('\n')}\n</head>`, 'document head');
}

function addScripts(html, files) {
  const tags = files.map(file => `<script defer src="/${file}"></script>`);
  return replaceOne(html, '</body>', `${tags.join('\n')}\n</body>`, 'document scripts');
}

function portalHtml(html) {
  html = replaceOne(html, /\s*<link rel="stylesheet" href="portal-member-messaging\.css\?[^\"]+">/, '', 'legacy inbox stylesheet');
  html = replaceOne(html, /\s*<script defer src="portal-member-messaging\.js\?[^\"]+"><\/script>/, '', 'legacy inbox script');
  html = replaceOne(html, /<section class="panel staff-inbox-panel"[\s\S]*?<\/section>/, `<section class="panel staff-inbox-panel" aria-labelledby="staff-inbox-title">
          <div class="panel-heading"><h2 id="staff-inbox-title" tabindex="-1">Member Conversations</h2></div>
          <div id="rva-community-staff-messages"></div>
        </section>`, 'legacy inbox panel');
  html = replaceOne(html, /<section id="client-messaging-section"[\s\S]*?<\/section>/, `<section id="rva-community-contact-shortcut" class="contact-section" hidden>
              <button class="primary-button compact-action" type="button" data-rva-open-messages>Open Messages</button>
            </section>`, 'contact drawer messaging');
  html = replaceOne(html, /<div id="staff-message-modal"[\s\S]*?<\/section>\s*<\/div>/, '', 'legacy inbox modal');
  const community = html.match(/<section class="panel community-admin-panel"[\s\S]*?<\/section>/)?.[0];
  if (!community) throw new Error('Missing preview source marker for Community');
  html = replaceOne(html, community, `${community.replace('Announcements &amp; Moderation', 'Announcements')}
        <section class="panel" id="rva-community-staff-spaces" aria-labelledby="rva-community-staff-spaces-title" hidden>
          <div class="panel-heading"><h2 id="rva-community-staff-spaces-title">Groups and Discussions</h2></div>
          <div id="rva-community-staff-groups"></div>
        </section>
        <section class="panel" id="rva-community-staff-moderation" aria-labelledby="rva-community-staff-moderation-title" hidden>
          <div class="panel-heading"><h2 id="rva-community-staff-moderation-title">Moderation</h2></div>
          <div id="rva-community-staff-reports"></div>
        </section>`, 'Community panels');
  html = replaceOne(html, '<h2 id="work-desk-title">What Needs To Happen Next</h2>', `<h2 id="work-desk-title">What Needs To Happen Next</h2>
              <button id="rva-community-office-shortcut" class="secondary-button compact" type="button" data-rva-open-messages hidden>Open Messages</button>`, 'office shortcut');
  return addScripts(addStyles(html, styles), commonScripts);
}

function portalShell(script) {
  script = replaceOne(script, '[["Coach Inbox",".staff-inbox-panel"]]', '[["Conversations",".staff-inbox-panel"]]', 'Messages navigation');
  script = replaceOne(script, '[["Announcements",".community-admin-panel"]]', '[["Announcements",".community-admin-panel"],["Groups and Discussions","#rva-community-staff-spaces"],["Moderation","#rva-community-staff-moderation"]]', 'Community navigation');
  return replaceOne(script, 'community:[content.querySelector(".community-admin-panel")]', 'community:[content.querySelector(".community-admin-panel"),document.getElementById("rva-community-staff-spaces"),document.getElementById("rva-community-staff-moderation")]', 'Community workspace panels');
}

function portalPermissions(script) {
  // The new workspace checks the authenticated Community role and database scope.
  return replaceOne(script, /\s*\["\.staff-inbox-panel","messaging\.manage"\],/, '', 'legacy Messages permission selector');
}

function memberEntry(html) {
  html = replaceOne(html, '<h1>Enrollment &amp; Signature Center</h1>', '<h1>Enrollment &amp; Signature Center</h1><nav aria-label="Client workspace"><ul><li><a href="/member/messages/">Messages</a></li><li><a href="/member/messages/#community">Community</a></li></ul></nav>', 'client workspace routes');
  return replaceOne(html, 'href="/contact.html"', 'href="mailto:contact@revitalizedacademy.com"', 'published support link');
}

function memberWorkspace(html) {
  const readyScript = '<script defer src="/member/messages/messages.js"></script>';
  const integration = [commonScripts[2], memberAssets[2], commonScripts[3]].map(file => `<script defer src="/${file}"></script>`);
  html = replaceOne(html, readyScript, `${integration.join('\n  ')}\n  ${readyScript}`, 'client session bridge order');
  html = replaceOne(html, '<h1>Messages</h1>', '<h1>Messages and Community</h1>', 'client workspace title');
  html = replaceOne(html, '<div id="rva-community-member-care"></div>\n      <div id="rva-community-member-extras"></div>', `<nav class="rva-community-member-nav" aria-label="Client workspace">
        <a href="/member/"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 10 9-7 9 7v10H3zM9 20v-7h6v7"/></svg>Account</a>
        <a id="rva-community-messages-link" href="#messages"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v12h-8l-5 4v-4H4zM8 9h8m-8 4h5"/></svg>Messages</a>
        <a id="rva-community-discussions-link" href="#community"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="7" r="3"/><path d="M3 21v-4a6 6 0 0 1 12 0v4M16 4a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 5v2"/></svg>Community</a>
      </nav>
      <section id="rva-community-member-messages" aria-label="Messages">
        <div id="rva-community-member-care"></div>
        <div id="rva-community-member-extras"></div>
      </section>
      <section id="rva-community-member-discussions" aria-label="Community" hidden></section>`, 'member app navigation');
  return addStyles(html, [styles[2], memberAssets[3]]);
}

function isolateSource(file, source, config) {
  if (file === 'portal/portal.js') {
    source = replaceOne(source, /  const environment = window\.RVA_ENV;\n[\s\S]*?\n    } : null;/, `  const environment = window.RVA_ENV;
  const binding = environment?.environment === "staging" && environment.projectRef === "${previewRef}" &&
    environment.supabaseUrl === "https://${previewRef}.supabase.co" && environment.appOrigin === window.location.origin
    ? environment : null;`, 'staff authentication preview binding');
  }
  if (file === 'portal/portal-work-desk.js') {
    source = replaceOne(source, '    if (loading) return;\n    loading = true;', '    const session = portal.captureStaffSession();\n    if (loading || !session) return;\n    loading = true;', 'Work Desk session start');
    source = replaceOne(source, '    loading = false;\n\n    if (error) {', '    loading = false;\n    if (!portal.isStaffSessionCurrent(session) || !list.isConnected) return;\n\n    if (error) {', 'Work Desk session completion');
  }
  return source.replaceAll(production.supabaseUrl, config.supabaseUrl)
    .replaceAll(new URL(production.supabaseUrl).hostname.split('.')[0], previewRef)
    .replaceAll(production.supabaseKey, config.supabaseKey)
    .replaceAll(production.appOrigin, config.appOrigin);
}

function build(output, env = process.env) {
  const config = previewConfig(env);
  if (!output) throw new Error('Provide a new destination directory for the Community preview artifact');
  const destination = path.resolve(output);
  if (fs.existsSync(destination)) throw new Error('The preview artifact destination must not already exist');
  const selected = publicFiles.filter(file => !excluded.has(file) && (
    /^(portal\/|v\/|member\/(?:index\.html|onboarding\/))/.test(file) ||
    ['js/environment.js', 'assets/images/revitalized-icon-approved.png', 'assets/images/revitalized-logo-dark-approved-v69.png'].includes(file)
  ));
  const files = [...new Set([...selected, 'portal/manifest.webmanifest', ...commonScripts, ...styles, ...memberAssets])];
  const outputFiles = new Map();
  for (const file of files) {
    const source = path.join(root, file);
    if (file.includes('..') || path.isAbsolute(file) || !fs.lstatSync(source).isFile()) throw new Error(`Invalid preview source: ${file}`);
    let content = fs.readFileSync(source);
    if (/\.(html|m?js|webmanifest)$/.test(file) && file !== 'js/environment.js') {
      content = content.toString();
      if (file.startsWith('portal/') || file.startsWith('v/')) content = isolateSource(file, content, config);
      if (file === 'portal/index.html') content = portalHtml(content);
      if (file === 'portal/portal-shell.js') content = portalShell(content);
      if (file === 'portal/portal-permissions.js') content = portalPermissions(content);
      if (file === 'member/index.html' || file === 'member/onboarding/index.html') content = memberEntry(content);
      if (file === 'member/messages/index.html') content = memberWorkspace(content);
    }
    outputFiles.set(file, content);
  }

  outputFiles.set('runtime-config.js', `window.RVA_PUBLIC_CONFIG = ${JSON.stringify(config)};\n`);
  outputFiles.set('_headers', '/*\n  X-Robots-Tag: noindex, nofollow, noarchive\n  Cache-Control: no-store\n  Referrer-Policy: no-referrer\n  X-Frame-Options: DENY\n');
  outputFiles.set('index.html', '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ReVitalized Academy Community Preview</title><main><h1>ReVitalized Academy Community Preview</h1><ul><li><a href="/member/messages/">Client Messages and Community</a></li><li><a href="/portal/#messages">Staff, Coach and Health Advocate Messages</a></li></ul></main></html>\n');

  fs.mkdirSync(destination);
  for (const [file, content] of outputFiles) {
    const target = path.join(destination, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
  return { files: outputFiles.size, environment: config.environment, projectRef: config.projectRef, appOrigin: config.appOrigin };
}

module.exports = { build, previewConfig };
if (require.main === module) console.log(JSON.stringify(build(process.argv[2])));
