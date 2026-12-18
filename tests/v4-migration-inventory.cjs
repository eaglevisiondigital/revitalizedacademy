'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {snapshot,mediaIndex,verifySnapshot,verifyMigration} = require('../scripts/backend/v4-migration-inventory.cjs');

test('migration accounting separates Drive objects, content, imports and lesson pointers', async () => {
  const {approved,media,imports} = snapshot();
  assert.equal(approved,false);
  assert.deepEqual([media.files,media.distinct,media.bytes],[240,198,85632120112]);
  assert.equal(imports.records,imports.mightyPosts+imports.pdfLinks.length);
  assert.equal(imports.lessons,imports.lessonsWithHTML+imports.descriptionOnly+imports.mediaOnly);
  assert.equal(imports.mediaOnly,imports.duplicateMedia+imports.uniqueMediaOnly);
  assert.throws(() => verifySnapshot({videos:[]}),/V4_MIGRATION_INCOMPLETE/);
  await assert.rejects(verifyMigration({migrationInventoryComplete:true}),/V4_MIGRATION_INCOMPLETE/);
});

test('same bytes keep independent identities, inconsistent sizes and duplicate IDs fail', () => {
  const video = {id:'one',title:'Title',folder:'Course',modified_time:'2026-12-09',size:'1',sha:'a'.repeat(64)};
  const other = {...video,id:'two'};
  const index = mediaIndex([video,other]);
  assert.equal(index.files,2);
  assert.equal(index.distinct,1);
  assert.deepEqual(index,mediaIndex([other,video]));
  for (const bad of [video,{...other,size:'2'},{...other,sha:null},{...other,title:''}]) {
    assert.throws(() => mediaIndex([video,bad]), /V4_MIGRATION_INCOMPLETE/);
  }
});

const root = process.env.RVA_V4_KB_RECHECK;
const history = process.env.RVA_V4_EXTENDED_PRIVATE;
if (root && history) test('private replay binds 240 identities, 34 exact extracts, 129 lessons and 45 catalog entries',async () => {
  const dir = join(root,'test');
  const videos = JSON.parse(readFileSync(join(history,'videos.json')));
  const [sources,lessons,catalog] = JSON.parse(readFileSync(join(dir,'refs.json'))).map(refs => refs.map(ref => ({ref})));
  for(const [i,source] of sources.entries()) {
    source.bytes = readFileSync(join(dir,'K'+String(i+1).padStart(3,'0')+'.raw'));
  }
  const migration = {videos,sources,lessons,catalog};
  assert.equal(verifySnapshot(migration).size,34);
  for(const change of [{sources:sources.slice(1)},{videos:videos.slice(1)},{catalog:catalog.toReversed()},
      {lessons:lessons.slice(1)}, {sources:sources.with(0,{...sources[0],bytes:sources[0].bytes.subarray(1)})}]) {
    assert.throws(() => verifySnapshot({...migration,...change}),/V4_MIGRATION_INCOMPLETE/);
  }
  let reads = 0;
  migration.readVideo = async function* () { reads++; yield Buffer.from('truncated'); };
  await assert.rejects(verifyMigration({migration,entries:[]}),/V4_MIGRATION_INCOMPLETE/);
  assert.equal(reads,0);
  await assert.rejects(verifyMigration({migration,entries:sources}),/V4_MIGRATION_INCOMPLETE/);
  assert.equal(reads,1);
});
