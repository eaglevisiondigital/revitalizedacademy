'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {createHash} = require('node:crypto');
const {extendedEvidence,verifyExtendedEvidence,verifyExtendedReceipts} =
  require('../scripts/backend/v4-extended-evidence.cjs');
const sha = value => createHash('sha256').update(value).digest('hex');

test('full-year scope is dated, immutable and distinct from KB and review completion', () => {
  const evidence = extendedEvidence();
  assert.equal(evidence.complete,false);
  assert.deepEqual([evidence.from,evidence.through],['2025-12-18','2026-12-18']);
  assert.equal(evidence.v3.savedRevisions,null);
  assert.equal(evidence.migration.verifiedLessonMap,0);
  assert.deepEqual([evidence.founder.records,evidence.founder.text],[776,408]);
  assert.equal(evidence.founder.priorRechecked,require('../config/roadmap-v4-inventory.json').founder.length);
  assert.throws(() => { evidence.precedence[0].after = 'unapproved'; }, TypeError);
  assert.throws(() => evidence.directions.reviews.pop(), TypeError);
});

test('each documented conflict names both source commitments and keeps the later direction', () => {
  const {directions,precedence} = extendedEvidence();
  const register = require('../config/roadmap-v4-inventory.json').founder;
  assert.equal(new Set(precedence.map(row => row.id)).size,14);
  for (const {before,after} of precedence) {
    assert.match(before,/^[0-9a-f]{64}$/);
    assert.match(after,/^[0-9a-f]{64}$/);
    assert.notEqual(before,after);
  }
  const overview = precedence.find(row => row.id === 'overview');
  assert.equal(overview.before,register[24].ref);
  assert.equal(overview.after,register[29].ref);
  assert.deepEqual(directions.priorities,[3,4]);
  assert.deepEqual(directions.strengths,[1,2]);
  assert.deepEqual(directions.reviews,['Milestone','Milestone','Milestone','end goal']);
  assert.equal(directions.privatePlan,true);
});

test('an incomplete register or self-asserted coverage cannot authorize a private run', () => {
  const lock = {approved:true,extendedDigest:extendedEvidence().digest};
  const entry = {kind:'original',ref:sha('fixture'),bytes:Buffer.from('private payload')};
  const claim = {from:'2025-12-18',through:'2026-12-18',complete:true,fullFounderHistory:true,
    migrationInventoryComplete:true,allCorrectionsCovered:true,entries:[entry],resolutions:[]};
  for (const input of [null,extendedEvidence(),claim,{...claim,entries:[entry,entry]},
    {...claim,entries:new Array(748)},{...claim,resolutions:[{row:'H001',status:'excluded',evidenceRef:entry.ref}]}]) {
    assert.throws(() => verifyExtendedEvidence(lock,input), {message:'V4_EXTENDED_EVIDENCE_UNAVAILABLE'});
  }
  assert.throws(() => verifyExtendedReceipts([],[]), /V4_EXTENDED_EVIDENCE_UNAVAILABLE/);
});

// Recheck exact source tuples against an offline private intake, if present.
// The receipt check can pass while the live archive remains incomplete.
if (process.env.RVA_V4_EXTENDED_PRIVATE) test('private receipt replay, direct text rehash and mutation checks', () => {
  const load = file => JSON.parse(readFileSync(join(process.env.RVA_V4_EXTENDED_PRIVATE,file)));
  const exact = load('exact.json'), gaps = load('gaps.json');
  assert.deepEqual(verifyExtendedReceipts(exact,gaps),{exact:748,gaps:178});
  assert.throws(() => verifyExtendedReceipts([...exact].reverse(),gaps));
  assert.throws(() => verifyExtendedReceipts(exact,gaps.slice(1)));
  const direct = load('allfeedback.json');
  const byRef = new Map(exact.map(row => [row.ref,row]));
  assert.equal(direct.length,408);
  for (const {id,at,creator,kind,content} of direct) {
    const ref = sha(JSON.stringify([id,at,kind,creator,sha(content)]));
    assert.ok(byRef.get(ref)?.sha === sha(content));
  }
  assert.ok(require('../config/roadmap-v4-inventory.json').founder.every(row => byRef.has(row.ref)));
  assert.ok(extendedEvidence().precedence.every(row => byRef.has(row.before) && byRef.has(row.after)));
  const initial = load('drive.json');
  const files = initial.filter(row => row.mime_type !==
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  const migration = exact.filter(row => row.kind === 'drive');
  assert.equal(files.length,5);
  assert.equal(migration.length,files.length);
  for (const [i,file] of files.entries()) {
    const raw = readFileSync(join(process.env.RVA_V4_EXTENDED_PRIVATE,'mn' + i + '.raw'));
    assert.ok(raw.length === Number(file.size) && raw.length === migration[i].bytes &&
      sha(raw) === file.sha256_checksum && sha(raw) === migration[i].sha);
  }
  assert.equal(new Set(migration.map(row => row.sha)).size,4);

  // Drive search omitted videos. Keep the dated six-file commitment and
  // compare the full paginated inventory without equating IDs with bodies.
  const folders = new Map(load('folders.json').map(folder => [folder.id,folder.title]));
  const listing = load('drive-all.json');
  const byId = new Map(listing.map(file => [file.id,file]));
  assert.equal(folders.size,12);
  assert.equal(listing.length,246);
  assert.equal(byId.size,listing.length);
  const video = listing.filter(file => file.mime_type === 'video/mp4');
  assert.equal(video.length,240);
  assert.equal(new Set(video.map(file => file.folder)).size,9);
  for (const file of initial) {
    const listed = byId.get(file.id);
    assert.ok(listed && listed.folder === folders.get(file.parent_ids[0]) &&
      ['title','mime_type','modified_time','size','url'].every(key => file[key] === listed[key]));
  }
});
