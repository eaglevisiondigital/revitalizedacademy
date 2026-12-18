'use strict';

// Replay the December 18 inventory without committing names, links or bodies.
// This historical audit confers no permission to score or publish a case.
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {createHash} = require('node:crypto');
const {join} = require('node:path');
const {knowledge} = require('../config/roadmap-v4-inventory.json');
const pins = require('../config/roadmap-v4-kb-receipts.json');
const {summary, verifyUpload} = require('../scripts/backend/v4-kb-receipts.cjs');
const {learningRecord} = require('../scripts/backend/v4-learning-record.cjs');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const bind = value => sha(JSON.stringify(value));
const pinFor = row => pins.find(p => p.ref === row.ref);

test('the public ledger accounts for every source and every unresolved retrieval', () => {
  const report = readFileSync(join(__dirname, '../docs/operations/v4-source-status-20261218.md'), 'utf8');
  const rows = report.split('\n').filter(line => /^\| \d+ \|/.test(line));
  assert.equal(rows.length, knowledge.length);
  assert.equal(new Set(knowledge.map(item => item.ref.slice(0,16))).size, knowledge.length);
  let exact = 0;
  for (const [i, item] of knowledge.entries()) {
    const n = i + 1;
    const pending = item.basis === 'metadata' && pinFor(item).byteRef === null;
    const reason = !pending ? (item.basis === 'html-utf8' ? 'Original UTF-8 HTML' : 'Original upload bytes')
      : [54,166].includes(n) ? 'Basecamp closed the PDF transfer before returning any file.'
      : n === 59 ? 'The PDF exceeded the Basecamp connector’s 10 MB download limit.'
      : 'Basecamp cut the response at 100,000 characters.';
    const cells = [String(n), item.ref.slice(0,16), pending ? 'excluded' : 'exact', reason];
    assert.equal(rows[i], '| ' + cells.join(' | ') + ' |');
    if (!pending) exact++;
  }
  assert.equal(exact, summary().contentHashes);
  assert.equal(knowledge.length - exact, 36);
});

// The private crosswalk is ordered by recording ID. A truncated response
// cannot stand in for a missing upload, even if its metadata still matches.
function replay(records, readBody) {
  const check = ok => { if (!ok) throw Error('V4_KB_RECHECK_MISMATCH'); };
  check(Array.isArray(records) && records.length === knowledge.length);
  const hashes = [];
  for (const [i, row] of records.entries()) {
    const {n, id, type, folder, version, created, updated, basis, sha256, filename, byte_size} = row;
    const source = knowledge[i], pin = pinFor(source);
    check(n === i + 1 && (!i || records[i-1].id < id));
    const original = [id, folder, type, version, created, updated, basis, pin ? null : sha256];
    check(bind(original) === source.ref);
    if (pin) {
      check(bind([pin.ref, id, filename, byte_size]) === pin.metadataRef);
      if (pin.byteRef === null) {
        check(sha256 === null);
        continue;
      }
    }
    const bytes = readBody(n);
    check(Buffer.isBuffer(bytes) && bytes.length === byte_size && sha(bytes) === sha256);
    if (pin) verifyUpload(row, pin, () => bytes);
    hashes.push(sha256);
  }
  const expected = learningRecord().knowledge;
  check(hashes.length === expected.verified && new Set(hashes).size === expected.distinctHashes);
  check(bind(hashes.sort()) === expected.contentDigest);
  return hashes.length;
}

const directory = process.env.RVA_V4_KB_RECHECK;
if (directory) test('private replay matches all 167 source tuples, 131 bodies and 125 distinct digests', () => {
  const records = JSON.parse(readFileSync(join(directory, 'audit.json')));
  const read = n => readFileSync(join(directory, n + '.raw'));
  assert.equal(replay(records, read), 131);
  const changed = (n, fields) => records.with(n - 1, {...records[n - 1], ...fields});
  for (const bad of [records.slice(1), [...records,records[0]], changed(9, {sha256: sha('excerpt')}),
    changed(54, {version: 1}), changed(166, {filename: 'duplicate.pdf'}), changed(1, {folder: 1})]) {
    assert.throws(() => replay(bad, read), /V4_KB_RECHECK_MISMATCH/);
  }
  assert.throws(() => replay(records, n => n === 1 ? read(n).subarray(1) : read(n)), /V4_KB_RECHECK_MISMATCH/);
});
