#!/usr/bin/env node
'use strict';

// Overlay only. Preserve the full release, including functions, routing and the
// #332 shell. Never deploy this directory on its own or before the matching SQL.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { Script } = require('node:vm');
const root = path.resolve(__dirname, '..');
const sha = data => createHash('sha256').update(data).digest('hex');
const portal = 'portal/index.html';
const lifecycle = 'portal/portal-client-lifecycle.js';
const payments = 'portal/portal-payment-requests.js';
const member = 'member/onboarding/onboarding.js';
const entries = ['member/index.html', 'member/onboarding/index.html'];

// Exact inputs from locked deploy 6b1ef661709d1e2115b49331.
const pins = {
  [portal]: '5f03ed7b0fc83c1a3a353790ba156b67918f054e83ab10711be71ccf2b9736eb',
  [lifecycle]: 'd1af08aad36833a8942c2fa65e09367b044e4fb5f0ff8eb40db89ae5e0a21f7e',
  [payments]: '10f9497bd04e26038103251579be0ff203a2fc3cafe722fa6d62507f400b2e41',
  [member]: 'f06f8d998305b29f9d01db857141320a4a92760f96cdf03c965d63dbfcc99599',
  [entries[0]]: '34f8c442160d59e0438dc5ead3fd42e73a030b517fbef3182e11ea62989ee3b1',
  [entries[1]]: '34f8c442160d59e0438dc5ead3fd42e73a030b517fbef3182e11ea62989ee3b1',
};

function read(dir, name) {
  const file = path.join(dir, name);
  if (fs.realpathSync(file) !== file || !fs.statSync(file).isFile()) throw Error('Unsafe file ' + name);
  return fs.readFileSync(file);
}
function locate(text, marker) {
  const index = text.indexOf(marker);
  if (index < 0 || index !== text.lastIndexOf(marker)) throw Error('Expected exactly one ' + marker);
  return index;
}
function splice(text, source, start, end, from = start, to = end) {
  const a = locate(text, start), b = locate(text, end);
  const i = locate(source, from), j = locate(source, to);
  if (a >= b || i >= j) throw Error('Unexpected section order ' + start);
  return text.slice(0, a) + source.slice(i, j) + text.slice(b);
}
function version(html, src, script) {
  const marker = 'src="' + src + '?v=';
  const start = locate(html, marker) + marker.length;
  const end = html.indexOf('"', start);
  if (end <= start || !/^[a-z0-9-]+$/i.test(html.slice(start, end))) throw Error('Invalid version for ' + src);
  return html.slice(0, start) + sha(script).slice(0, 16) + html.slice(end);
}
function compose(locked) {
  const files = { ...locked };
  // The #332 lifecycle input is byte-identical to the #333 source. The other
  // two scripts contain additional deployed behavior absent in the checkout.
  files[lifecycle] = read(root, lifecycle).toString('utf8');
  // Retain deployed link recovery, contact scope and Canadian checkout checks.
  const requests = read(root, payments).toString('utf8');
  files[payments] = splice(files[payments], requests,
    ' async function product(){', '   current=selected;', ' function showExternalPaymentLink(');
  files[payments] = splice(files[payments], requests,
    " document.addEventListener('ra:lifecycle-payment-requested'", " document.addEventListener('ra:contact-opened'");
  // Keep trial and complimentary routing, signature handling and MK4 intake.
  const schedule = '  function showExternalPayment(';
  files[member] = splice(files[member], read(root, member).toString('utf8'),
    schedule, '  function trialExpiry(', schedule, '  function showProgramCopy(');
  const render = 'renderEnrollment(enrollment,context.full_access,courseTrialReady,hasActiveFullTrial,packages)';
  const loop = "for(const enrollment of enrollments)el('enrollments').append(" + render + ');';
  locate(files[member], 'function showEnrollments(');
  locate(files[member], loop);
  files[member] = files[member].replace(loop, 'showEnrollments(context,serial,enrollment=>' + render + ');');
  for (const name of [lifecycle, payments]) files[portal] = version(files[portal], path.basename(name), files[name]);
  for (const name of entries) files[name] = version(files[name], '/' + member, files[member]);
  for (const [name, data] of Object.entries(files)) {
    if (data === locked[name]) throw Error('Missing edit ' + name);
    if (name.endsWith('.js')) new Script(data, {filename: name});
  }
  return files;
}
function prepare(dir, output) {
  if (fs.existsSync(output) || output.startsWith(dir + path.sep) ||
      fs.realpathSync(path.dirname(output)) !== path.dirname(output)) throw Error('Choose a new, separate overlay directory');
  const locked = {};
  for (const [name, digest] of Object.entries(pins)) {
    const data = read(dir, name);
    if (sha(data) !== digest) throw Error('Review changed release input ' + name);
    locked[name] = data.toString('utf8');
  }
  const files = compose(locked);
  fs.mkdirSync(output);
  for (const [name, data] of Object.entries(files)) {
    const file = path.join(output, name);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, data, {flag: 'wx'});
    if (sha(read(output, name)) !== sha(data)) throw Error('Write failed ' + name);
    console.log(sha(data), name);
  }
}

if (require.main === module) {
  if (process.argv.length !== 4) throw Error('Usage: node scripts/prepare-signed-supersession.cjs LOCKED_STATIC_ROOT NEW_OVERLAY_DIR');
  prepare(path.resolve(process.argv[2]), path.resolve(process.argv[3]));
}
module.exports = { compose };
