#!/usr/bin/env node
'use strict';
// Overlay only. Apply to the complete #327 static snapshot, never publish this
// directory on its own. Reject new shell, legal or billing changes for review.
const fs = require('node:fs');
const path = require('node:path');
const { Script } = require('node:vm');
const { createHash } = require('node:crypto');
const { applyMemberAgreementEdits } = require('./enrollment-member-edits.cjs');
const root = path.resolve(__dirname, '..');
const sha = data => createHash('sha256').update(data).digest('hex');
const inputs = {
  "enroll.html": "2ba5d058dddfa7b69492c10a69599ac5c05839abbbe5ddbc7367c197a9189964",
  "js/enrollment88-family.js": "2c6f02b793c4ab10ed67f3bb568dee397faad1db7e5dbd466d1d5a537c3fedb1",
  "member/index.html": "e42af4d0729941a670f9ac032b9e82114620138840e5d67a8ae6e793e1c8067d",
  "member/onboarding/index.html": "e42af4d0729941a670f9ac032b9e82114620138840e5d67a8ae6e793e1c8067d",
  "member/onboarding/onboarding.js": "ce89829ac14e8c5d7ea09a22e922c7e106bb5a8010454cd7c1a2ed4bfcd9cef0",
  "plans.html": "54e1993eee2f0cea3a77352369c5fca40e3d7dfa1216eed4cbfa993f43c14a6c",
  "portal/index.html": "e1286e735ddbd6f10929b0107d1d48f541611c4fdba69f6a3727fe59fe336bdc",
  "portal/portal-action-center.js": "743981b4e6cd88109a012a7073773eed7c3435bc88a101395473c020a31fcebe",
  "portal/portal-agreements.js": "3b03f2dec398d767f092baee3fa1c5dc997b85c15496a340891e45b58382011f",
  "portal/portal-client-lifecycle.js": "5631c240741a8d3396b1d25ad0217b3e2ad677e4dc277df666d85c326252c631",
  "portal/portal.js": "33ea20f290af84c7fdf7515a7a920207c5641b40703379f0bbee56e5c9788fe1",
  "portal/portal-people-directory.js": "de250b5bb679f10609dd710ed63feab10e334533c2de9a14ef972a57ed6870a3",
  "portal/portal-programs.js": "372e733f96ae9a03aeaba4a6692d10121c27bab72eacc2c58fbe2d6a757b7ce5"
};

function read(dir, name) {
  const file = path.join(dir, name);
  if (fs.realpathSync(file) !== file || !fs.statSync(file).isFile()) throw Error('Unsafe input ' + name);
  return fs.readFileSync(file, 'utf8');
}
function replace(text, match, replacement) {
  const parts = text.split(match);
  if (parts.length !== 2) throw Error('Expected exactly one ' + match.slice(0, 70));
  return parts.join(replacement);
}
function section(text, start, end) {
  const i = text.indexOf(start), j = text.indexOf(end, i + start.length);
  if (i < 0 || i !== text.lastIndexOf(start) || j <= i) throw Error('Check section ' + start);
  return text.slice(i, j);
}
function splice(text, source, start, end) {
  return replace(text, section(text, start, end), section(source, start, end));
}
function version(page, src, data) {
  const ref = 'src="' + src + '?v=';
  const old = section(page, ref, '"');
  return replace(page, old, ref + sha(data).slice(0, 16));
}
function programNames(text) {
  return text.replaceAll('6-Month Intensive', '6-Month Wellness Intensive')
    .replaceAll('12-Month Intensive', '12-Month Total Wellness Intensive');
}
function actionCenterEdits(text, source) {
  // Retire the legacy activation editor without replacing the deployed
  // permissions, journey handling, report review or appointment workflow.
  for (const [start, end] of [
    ['  let report = null;', '  function setStatus('],
    ['  function appointmentTypeForStep()', '  function safeReportFilename('],
    ['    if (["payment_agreement","backend_activation"]', '    renderReportOperational();'],
    ['    setOperationalStatus("appointment-status-message", "Appointment saved."', '  function renderOpenActions()'],
    ['    const [stepResult,', '    if (loadError || !stepResult.data)'],
    ['  el("appointment-save").addEventListener(', '  document.addEventListener("keydown"'],
  ]) text = splice(text, source, start, end);
  return replace(text, '    programTag = programTagResult.data?.tag || "";\n', '').replaceAll('    programTag = "";\n', '');
}
function agreementEdits(text, source) {
  // Preserve the installed billing cadence and waiver dialog.
  text = splice(text, source, '  let prefillEpoch=', '  let assignmentBusy=');
  text = splice(text, source, '  async function prefillClientContract()', '    const templateId=');
  text = replace(text, '    const intent=enrollment.data;\n    if(intent?.enrollment_created){\n      subscriptionsCurrencyCache=intent.currency;\n      el("contract-program-name").value=intent.program_name;\n',
    section(source, '    const intent=enrollment.data;', '      if(intent.billing_choice==="monthly")'));
  text = replace(text, '      const payment=intent.external_payment;',
    '      agreementBillingInterval=intent.offer_billing_interval_months??null;\n      const payment=intent.external_payment;');
  text = replace(text, '  function closeClientModal(){', '  function closeClientModal(){\n    preparedTemplate=null;');
  text = splice(text, source, '  async function loadClientAgreements(', '  function renderClientAgreements(');
  text = replace(text, 'const mapped=programRequirements.filter(', 'const mapped=enrollment.data?.agreement_template_ids??programRequirements.filter(');
  text = replace(text, '    ).map(r=>r.agreement_template_id);\n',
    section(source, '    ).map(r=>r.agreement_template_id);', '    const available='));
  text = splice(text, source, '    if(enrollment.error){portal.showStatus(el("client-agreements-status")', '  async function assignAgreement(');
  return replace(text, section(text, '  async function assignAgreement(', '  function waiveAgreement('),
    section(source, '  async function assignAgreement(', '  async function waiveAgreement('));
}

function prepare(dir, output) {
  if (fs.existsSync(output) || output.startsWith(dir + path.sep) ||
      fs.realpathSync(path.dirname(output)) !== path.dirname(output)) throw Error('Choose a new, separate overlay directory');
  const files = {};
  for (const [name, hash] of Object.entries(inputs)) {
    files[name] = read(dir, name);
    if (sha(files[name]) !== hash) throw Error('Review changed release input ' + name);
  }
  const page = 'portal/index.html', lifecycle = 'portal/portal-client-lifecycle.js';
  const agreements = 'portal/portal-agreements.js', programs = 'portal/portal-programs.js';
  const actions = 'portal/portal-action-center.js', member = 'member/onboarding/onboarding.js';
  const picker = 'js/enrollment88-family.js';
  files[programs] = splice(files[programs], read(root, programs), '  const price=(row)=>', '  async function load()');
  files[actions] = actionCenterEdits(files[actions], read(root, actions));
  files[agreements] = agreementEdits(files[agreements], read(root, agreements));
  files[lifecycle] = read(root, lifecycle);
  // Keep the deployed shell and directory, including their session and export checks.
  const core = 'portal/portal.js', directory = 'portal/portal-people-directory.js';
  const shell = read(root, core);
  for (const anchor of ['makeJourneyCard("Enrollment",', 'detail: { contactId, contact, enrollmentStatus:', 'enrollment.append(makeBadge(']) {
    files[core] = splice(files[core], shell, anchor, '\n');
  }
  files[directory] = splice(files[directory], read(root, directory), 'enroll.textContent=', '\n');
  files[page] = splice(files[page], read(root, page), '<select id="people-enrollment-filter"', '</select>');
  files[page] = splice(files[page], read(root, page), '<section id="client-lifecycle-section"', '<section id="payment-requests-section"');
  files[page] = splice(files[page], read(root, page), '<input id="client-agreement-send-now"', '            </div>');
  for (const name of [page, picker, 'enroll.html', 'plans.html']) files[name] = programNames(files[name]);
  for (const name of [programs, agreements, lifecycle, actions, core, directory]) files[page] = version(files[page], path.basename(name), files[name]);
  files['enroll.html'] = version(files['enroll.html'], picker, files[picker]);
  files[member] = applyMemberAgreementEdits(files[member]);
  for (const name of ['member/index.html', 'member/onboarding/index.html']) {
    files[name] = version(files[name], '/' + member, files[member]);
  }
  for (const [name, data] of Object.entries(files)) {
    if (name.endsWith('.js')) new Script(data, {filename:name});
    if (sha(data) === inputs[name]) throw Error('Missing edit ' + name);
  }
  fs.mkdirSync(output);
  for (const [name, data] of Object.entries(files)) {
    const file = path.join(output, name);
    fs.mkdirSync(path.dirname(file), {recursive:true});
    fs.writeFileSync(file, data, {flag:'wx'});
    if (sha(read(output, name)) !== sha(data)) throw Error('Write failed ' + name);
    console.log(sha(data), name);
  }
}
if (process.argv.length !== 4) throw Error('Usage: node scripts/prepare-enrollment-corrections.cjs LOCKED_STATIC_ROOT NEW_OVERLAY_DIR');
prepare(path.resolve(process.argv[2]), path.resolve(process.argv[3]));
