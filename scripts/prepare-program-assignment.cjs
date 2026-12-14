#!/usr/bin/env node
'use strict';

// Overlay for locked deployment 6b1caeb7dbc033ccddb7f46e. Never publish this
// directory alone. Retain the complete serving manifest, functions and routing.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { Script } = require('node:vm');
const { applyEnrollmentEdits, ENROLLMENT_EDITS } = require('./prepare-office-static.cjs');
const { applyPackageMemberEdits } = require('./program-member-edits.cjs');

const root = path.resolve(__dirname, '..');
const sha = data => createHash('sha256').update(data).digest('hex');
const inputs = {
  'portal/portal.js': '6bd48ac805fcb198052ad5897231244b44c2a4b23df703caafa2243764981d54',
  'portal/portal-people-directory.js': '69021d81538209a57286af3598fa341a8ea5d600a41bb146476b7fc0e2bcf158',
  'portal/portal-programs.js': '218adcd8d1514b3542b7775ff592fdfc9b920ff6a19efa0da6dd633424acf94e',
  'portal/portal-client-foundation.js': '04d97b4567ae0c08513f7e0571cec42f4ec39216a3174b24f8ba5067361ac0cd',
  'portal/portal-journey.js': 'ea0e5c7a74292621517a14003567ae691bf7dc3cd4acb9b14483dc9a13cadff6',
  'portal/portal-client-lifecycle.js': 'e1cf2effb559ca0d58f99e1be84f76ee1cdb78270bc3350466249b8ff559719f',
  'portal/index.html': '21abd25abeebb2968a221efc943e31f4c24c4e77a278f34a585046cc1433855a',
  'member/onboarding/onboarding.js': 'ac85bb0e84b50a5c042833bc7a6d84578e7b7f218c0aab79dce956e1241ce30a',
  'member/index.html': 'ac32b30c2ace56b10ebd4d13bb62321c5aab9ba0a5f9d1d308b4315a173689e7',
  'member/onboarding/index.html': 'ac32b30c2ace56b10ebd4d13bb62321c5aab9ba0a5f9d1d308b4315a173689e7',
  'enroll.html': '1d9a4f8c65c9a0f4ca6f7b1653338046777ab39501be66960b7d6936cb1b0a0f',
  'plans.html': '570c48bc1ed1e1ee59886b24192481fa1c465950183b515c594a819e413852bd',
};

function read(base, name) {
  const file = path.join(base, name);
  if (fs.realpathSync(file) !== file || !fs.lstatSync(file).isFile()) throw Error('Unsafe source: ' + name);
  return fs.readFileSync(file, 'utf8');
}

function one(text, pattern) {
  const matches = text.match(pattern);
  if (matches?.length !== 1) throw Error('Expected one marker: ' + pattern);
  return matches[0];
}

function version(html, src, script) {
  const refs = html.match(/src="[^"]+\.js\?v=[^"]+"/g)?.filter(ref => ref.startsWith('src="' + src + '?v='));
  if (refs?.length !== 1) throw Error('Expected one script reference: ' + src);
  return html.replace(refs[0], 'src="' + src + '?v=' + sha(script).slice(0, 16) + '"');
}

function addPublicScripts(name, html) {
  const source = read(root, name);
  const runtime = one(source, /^[ \t]*<script src="\/runtime-config\.js"><\/script>\n[ \t]*<script src="\/js\/environment\.js"><\/script>$/gm);
  const packages = one(source, /^[ \t]*<script [^>]*src="js\/program-package\.js\?v=[^"]+"[^>]*><\/script>$/gm);
  const charset = one(html, /<meta charset="utf-8">/g);
  const after = one(html, name === 'enroll.html'
    ? /<script src="js\/enrollment88-family\.js\?v=[^"]+" defer><\/script>/g
    : /<script defer src="js\/vitality-report-preview\.js\?v=[^"]+"><\/script>/g);
  return html.replace(charset, charset + '\n' + runtime).replace(after, after + '\n' + packages);
}

function prepare(source, output) {
  const addition = 'js/program-package.js';
  if (fs.existsSync(output) || output === source || output.startsWith(source + path.sep) ||
      fs.realpathSync(path.dirname(output)) !== path.dirname(output)) {
    throw Error('Choose a new overlay directory outside the locked source');
  }
  if (fs.existsSync(path.join(source, addition))) throw Error('New asset already exists: ' + addition);
  const locked = {};
  for (const [name, hash] of Object.entries(inputs)) {
    locked[name] = read(source, name);
    if (sha(locked[name]) !== hash) throw Error('Review changed locked asset: ' + name);
  }

  const overlay = new Map();
  const page = 'portal/index.html';
  const section = /<section id="client-lifecycle-section"[\s\S]*?<\/section>(?=\s*<section id="payment-requests-section")/g;
  let portal = locked[page].replace(one(locked[page], section), () => one(read(root, page), section));
  for (const name of [...ENROLLMENT_EDITS.keys(), 'portal/portal-journey.js', 'portal/portal-client-lifecycle.js']) {
    const script = ENROLLMENT_EDITS.has(name) ? applyEnrollmentEdits(locked[name], name) : read(root, name);
    overlay.set(name, script);
    portal = version(portal, path.basename(name), script);
  }
  overlay.set(page, portal);

  const member = 'member/onboarding/onboarding.js';
  const onboarding = applyPackageMemberEdits(locked[member]);
  overlay.set(member, onboarding);
  for (const name of ['member/index.html', 'member/onboarding/index.html']) {
    overlay.set(name, version(locked[name], '/' + member, onboarding));
  }
  for (const name of ['enroll.html', 'plans.html']) overlay.set(name, addPublicScripts(name, locked[name]));
  overlay.set(addition, read(root, addition));

  // Validate the entire patch before creating any output.
  for (const name of Object.keys(inputs)) {
    if (!overlay.has(name) || sha(overlay.get(name)) === inputs[name]) throw Error('Missing change: ' + name);
  }
  if (overlay.size !== Object.keys(inputs).length + 1) throw Error('Unexpected overlay paths');
  for (const [name, data] of overlay) {
    if (name.endsWith('.js')) new Script(data.toString(), { filename: name });
  }
  fs.mkdirSync(output);
  for (const [name, data] of overlay) {
    const target = path.join(output, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data, { flag: 'wx' });
    if (sha(fs.readFileSync(target)) !== sha(data)) throw Error('Write verification failed: ' + name);
    console.log(sha(data), name);
  }
}

if (process.argv.length !== 4) throw Error('Usage: node scripts/prepare-program-assignment.cjs LOCKED_STATIC_ROOT NEW_OVERLAY_DIR');
prepare(path.resolve(process.argv[2]), path.resolve(process.argv[3]));
