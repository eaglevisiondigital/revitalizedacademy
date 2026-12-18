'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {mkdtempSync, rmSync, symlinkSync, writeFileSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {resolve, join} = require('node:path');
const {spawnSync} = require('node:child_process');
const {summary, verifyUpload, verifyRecoveredBytes, inspectExport} =
  require('../scripts/backend/v4-kb-receipts.cjs');
const {inventory} = require('../scripts/backend/v4-source-inventory.cjs');
const sha = data => createHash('sha256').update(data).digest('hex');
const fail = /V4_KB_RECEIPT_MISMATCH/;

function example() {
  const date = '2026-01-01T00:00:00Z';
  const bytes = Buffer.from('synthetic content');
  const record = {n: 1, id: 23, version: 5, type: 'Upload', folder: 9, created: date,
    updated: date, basis: 'text-truncated', filename: 'fixture.txt', byte_size: bytes.length, sha256: sha(bytes)};
  const refFor = row => inventory({records: [row], baseline: {record: 1, reported: date}, comments: []},
    []).knowledge[0].ref;
  const ref = refFor({...record, sha256: null});
  const byteRef = refFor({...record, basis: 'upload-bytes'});
  const metadataRef = sha(JSON.stringify([ref, record.id, record.filename, bytes.length]));
  return {record, bytes, pin: {ref, metadataRef, byteRef: null}, byteRef};
}

test('the supplemental pins cover all original gaps in order and disclose only commitments', () => {
  const {knowledge} = require('../config/roadmap-v4-inventory.json');
  const pins = require('../config/roadmap-v4-kb-receipts.json');
  assert.deepEqual(pins.map(p => p.ref), knowledge.filter(r => r.basis === 'metadata').map(r => r.ref));
  assert.equal(new Set(pins.map(p => p.ref)).size, 37);
  assert.deepEqual(summary(), {records: 167, recovered: 1, remaining: 36, contentHashes: 131});
  for (const p of pins) {
    assert.deepEqual(Object.keys(p), ['ref', 'metadataRef', 'byteRef']);
    assert.match(p.metadataRef, /^[a-f0-9]{64}$/);
  }
});

test('synthetic upload yields the same commitment as the original inventory algorithm', () => {
  const {record, bytes, pin, byteRef} = example();
  const receipt = verifyUpload(record, pin, () => bytes);
  assert.deepEqual(receipt, {ref: pin.ref, byteRef});
  assert.deepEqual(verifyUpload(record, {...pin, byteRef}, () => bytes), receipt);
  assert.throws(() => verifyUpload(record, {...pin, byteRef: sha('different')}, () => bytes), fail);
  assert.throws(() => verifyRecoveredBytes([{record, bytes}]), fail);
});

test('wrong version, rewritten byte length, wrong identity or absent digest fail before file I/O', () => {
  const {record, pin} = example();
  for (const edit of [{id: 24}, {folder: 10}, {type: 'Document'}, {version: 6}, {version: '5'},
    {created: '2026-01-02'}, {updated: null}, {basis: 'no-binary'}, {filename: 'duplicate.txt'},
    {byte_size: record.byte_size - 1}, {byte_size: -1}, {sha256: null}, {sha256: '0123'}]) {
    assert.throws(() => verifyUpload({...record, ...edit}, pin, () => assert.fail('opened file')), fail);
  }
});

test('reject truncated, extended, same-size altered and non-binary input', () => {
  const {record, pin, bytes} = example();
  for (const invalid of [bytes.subarray(1), Buffer.concat([bytes, bytes]), Buffer.alloc(bytes.length),
    bytes.toString(), null]) assert.throws(() => verifyUpload(record, pin, () => invalid), fail);
  for (const invalid of [[], null, new Array(1), [{}], [{}, {}]]) {
    assert.throws(() => verifyRecoveredBytes(invalid), fail);
  }
});

test('offline CLI rejects malformed manifests, links and unpinned rows without leaking private data', t => {
  const dir = mkdtempSync(join(tmpdir(), 'kb-intake-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const file = join(dir, 'manifest.json');
  const {record} = example();
  for (const data of ['{', '[]', '{}', '[null]', 'x'.repeat(65537), JSON.stringify([record]),
    JSON.stringify([{...record, n: '../outside'}]), JSON.stringify([record, record])]) {
    writeFileSync(file, data);
    assert.throws(() => inspectExport(dir), fail);
  }
  const cli = resolve(__dirname, '../scripts/backend/v4-kb-receipts.cjs');
  const result = spawnSync(process.execPath, [cli, dir], {encoding: 'utf8'});
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, 'V4 KB receipt verification failed.\n');
  rmSync(file);
  symlinkSync('outside', file);
  assert.throws(() => inspectExport(dir), fail);
  assert.throws(() => inspectExport('.'), fail);
  assert.throws(() => inspectExport(resolve(__dirname)), fail);
});

test('calibration binds all byte receipts, original feedback and workshop comments', async () => {
  const {completeInventoryDigest} = require('../scripts/backend/v4-calibration-evidence.cjs');
  const {record,bytes,pin,byteRef} = example();
  const date = record.created;
  const full = {...record,id:24,basis:'upload-bytes'};
  const kb = {records:[full,record],baseline:{record:17,reported:date},
    comments:[{id:2,upload:23,created:date,htmlSha256:sha(bytes)}]};
  const feedback = [{id:3,at:date,kind:'Document',creator:'Justyn Oliver',content:'Synthetic'}];
  const index = inventory({...kb,records:[{...record,sha256:null},full]},feedback);
  const input = {kb,feedback,readUpload:(id,version) => {
    assert.equal(id,record.id);
    assert.equal(version,record.version);
    return bytes;
  }};
  const digest = await completeInventoryDigest(input,index,[pin]);
  assert.equal(digest, sha(JSON.stringify([[byteRef,index.knowledge[1].ref],index.comments,[index.founder[0].ref]])));
  for (const change of [
    {kb:{...kb,comments:[]}}, {kb:{...kb,records:[full]}}, {feedback:[]},
    {feedback:[{...feedback[0],content:'Changed'}]}, {readUpload:() => Buffer.alloc(bytes.length)}
  ]) await assert.rejects(completeInventoryDigest({...input,...change},index,[pin]));
});
