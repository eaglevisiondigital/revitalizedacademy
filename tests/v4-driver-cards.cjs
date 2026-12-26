'use strict';

// Pipe the generator's fictional six-field document into node tests/v4-driver-cards.cjs.
// Exercise the pinned Founder queue with read-only local responses. No session or network.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { JSDOM } = require('jsdom');
const { compose } = require('../scripts/founder-queue.cjs');

const read = file => readFileSync(join(__dirname, '..', file), 'utf8');
const viewer = 'portal/v3-founder-review/saved-case.js';
const tick = () => new Promise(resolve => setImmediate(resolve));
const snapshot = 'Source answers | Whole Person snapshot';
const related = 'Related answers used in this review';
const devices = 'Which device habits commonly apply? · Use screens in bed • Sleep beside my phone';
const text = node => node.textContent;

async function open(w, document, calls) {
  const script = compose(read('scripts/staging/founder-queue/founder.source'), {preview:true});
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.AbortController = AbortController;
  w.AbortSignal = AbortSignal;
  w.RVA_ENV = {environment:'local', projectRef:'ferlxtisjxdvkjkgkqiy', allowedOrigins:[w.location.origin]};
  for (const name of ['vitality-roadmap-view','v3-numeric-review']) {
    w.eval(read('portal/v3-founder-review/' + name + '.js'));
  }
  const row = {report_id:'fictional', label:'Fictional V4', allow_drafts:true,
    canonical_binding:{backend_family:'saved-v4', base_document_hash:'fixture'}};
  const draft = {...row, document, title:row.label, document_hash:'fixture', member_release:'held',
    version:1, review_revision:1, expires_at:new Date(Date.now()+60000).toISOString(),
    seat:'Test founder 1', proof:true, approvals:[], history:[]};
  const replies = {authorize:{authorized:true}, list:[row], read:draft};
  let active = 0;
  w.RA_PORTAL = {
    currentStaffRole:()=>'owner', captureStaffSession:()=>({userId:'test'}), hasPermission:()=>true,
    createAuthenticatedTaskGuard:()=>({current:i=>active===i, begin:()=>++active, cancel:()=>++active}),
    authClient:{rpc(name, args) {
      calls.push(args.p_action);
      assert.equal(name, 'roadmap_saved_case');
      assert(Object.hasOwn(replies, args.p_action));
      return {abortSignal:async()=>({data:replies[args.p_action]})};
    }}
  };
  w.eval(script);
  await tick();
  const launch = w.document.querySelector('[data-roadmap-founder]');
  assert.equal(launch.hidden, false);
  launch.click();
  await tick();
  w.document.querySelector('[data-founder-queue] button').click();
  await tick();
}

function verify(doc, document) {
  const overview = doc.querySelector('[data-v4-panel="overview"]');
  const drivers = doc.querySelector('[data-v4-panel="drivers"]');
  const groups = [...overview.querySelectorAll('[data-v4-evidence]')];
  const targets = [...overview.querySelectorAll('button[data-v4-score]')];
  assert.equal(groups.length, 12);
  assert.equal(targets.length, 12);
  assert.equal(drivers.querySelectorAll('[data-v4-driver]').length, 12);
  assert.equal(doc.querySelectorAll('[data-v4-day]').length, 40);
  const lines = [...overview.children].map(text);
  const start = lines.indexOf(snapshot);
  assert(start >= 0 && start < lines.findIndex(line => line.startsWith('Source answers · ')));
  assert.equal(lines.filter(line => line.startsWith('Source answers | ')).length, 1);
  assert(lines[start+1].startsWith('Primary goals · '));
  assert(lines[start+2].startsWith('90-day goal in your words · '));

  const [whole, ...sourceGroups] = document.body.split('\n\nSource answers | ').slice(1);
  assert.equal(sourceGroups.length, 12);
  const submittedSnapshot = whole.split('\n').slice(1);
  assert.deepEqual(lines.slice(start+1, start+1+submittedSnapshot.length), submittedSnapshot);
  const expected = new Map(sourceGroups.map(group => {
    const [label, ...rows] = group.split('\n');
    return [label, rows];
  }));
  const counts = {};
  const deviceCards = [];
  for (const target of targets) {
    const key = target.dataset.v4Score;
    target.click();
    const card = drivers.querySelector('[data-v4-driver="' + key + '"]');
    const label = text(card.querySelector('summary span'));
    assert(!Object.hasOwn(counts, label));
    assert.equal(drivers.hidden, false);
    assert.equal(card.open, true);
    assert.equal(text(card.querySelector('[data-v4-driver-score]')), String(document.scores[label]));
    const headings = [...card.querySelectorAll('h4')];
    assert.deepEqual(headings.slice(-2).map(text), ['How we review', 'Your answers']);
    assert.equal(headings.filter(h => text(h) === 'Your answers').length, 1);
    const answerHeading = headings.at(-1);
    const notice = answerHeading.nextElementSibling;
    assert(text(notice).startsWith('Founder review only'), label + ' staff notice missing');
    const disclosure = card.querySelector('[data-v4-answers]');
    assert.equal(disclosure.open,false);
    assert.equal(disclosure.dataset.v4Answers,key);
    assert.equal(disclosure.querySelector('summary').textContent,'Source answers');
    disclosure.querySelector('summary').click();
    assert.equal(disclosure.open,true);
    const answers = [...disclosure.querySelectorAll('h4:last-of-type ~ p')].slice(1);
    assert(answers.length > 0 && answers.every(p => !p.hidden && !p.children.length), label);
    const inline = answers.map(text);
    assert.deepEqual(inline, expected.get(label));
    const boundary = inline.indexOf(related);
    const primary = boundary < 0 ? inline : inline.slice(0, boundary);
    const fields = inline.filter(line => line !== related);
    assert(primary.length && fields.every(line => /^.+ · .+$/.test(line)), label + ' answer format');
    counts[label] = fields.length;
    if (primary.includes(devices)) deviceCards.push(label);

    disclosure.querySelector('summary').click();
    assert.equal(disclosure.open,false);
    card.querySelector('button').click();
    const evidence = overview.querySelector('[data-v4-evidence="' + key + '"]');
    assert.equal(overview.hidden, false);
    assert.equal(evidence.open, true);
    assert.equal(text(evidence.querySelector('summary')), 'Source answers · ' + label);
    const copy = [...evidence.querySelectorAll('p')].map(text);
    assert(copy.length === inline.length && copy.every((line,i) => line === inline[i]),
      label + ' answers differ between the card and Overview');
    evidence.querySelector('button').click();
    assert.equal(doc.activeElement, card.querySelector('summary'));
    doc.querySelector('[data-v4-tab="overview"]').click();
  }
  assert.deepEqual(deviceCards, ['Electrobiology Regulation']);
  return {cards:targets.length, overview_groups:groups.length, inline_matches:Object.keys(counts).length,
    whole_person_first:true, snapshot_fields:submittedSnapshot.length, device_habits:true, answer_counts:counts};
}

async function run() {
  const document = JSON.parse(readFileSync(0, 'utf8'));
  assert.deepEqual(Object.keys(document).sort(), ['body','plan','q123','q92','scores','stage']);
  const {window:w} = new JSDOM('<section id="vitality-assessments-panel"></section>',
    {runScripts:'outside-only', url:'http://localhost:4455/'});
  const calls = [];
  try {
    await open(w, document, calls);
    const result = verify(w.document, document);
    assert.deepEqual(calls, ['authorize','list','read']);
    console.log(JSON.stringify({...result, calls,
      viewer_sha256:createHash('sha256').update(read(viewer)).digest('hex')}));
  } finally {
    w.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
