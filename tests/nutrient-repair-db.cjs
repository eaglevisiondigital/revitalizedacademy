'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {PGlite} = require('@electric-sql/pglite');
const {read, backfill} = require('../scripts/backfill-usda-test.cjs');

test('the TEST repair rejects files outside the reviewed snapshot before connecting', () => {
  assert.throws(() => read(__filename), /reviewed December 30/);
});

test('TEST repair verifies the source, honors rollback and keeps previous versions', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`create schema private;
    create table private.usda_foods (
      fdc_id integer primary key, source_version text, source_metadata jsonb,
      name text, source_data_type text, nutrition jsonb
    )`);
  const amounts = [{id:1110,unit:'IU',amount:40}];
  const meta = {provider:'usda_fdc',fdc_id:1,data_type:'Branded',basis_grams:100,
    mapping_version:2,nutrients:amounts,unmapped_nutrient_ids:[1110,1104]};
  const r = {fdc_id:1,source_version:'a'.repeat(64),additions:{vitamin_d_ug:1},amounts};
  await db.query(`insert into private.usda_foods values (1,$1,$2,'Cereal','Branded','{"protein_g":1}')`,
    [r.source_version,JSON.stringify(meta)]);
  const current = async () => (await db.query('select * from private.usda_foods')).rows[0];
  const original = await current();
  await backfill(db,[r],false);
  assert.deepEqual(await current(),original);
  await assert.rejects(backfill(db,[{...r,fdc_id:2}],true), /missing/);
  await assert.rejects(backfill(db,[{...r,amounts:[{...amounts[0],amount:80}],
    additions:{vitamin_d_ug:2}}],true));
  await assert.rejects(backfill(db,[{...r,additions:{vitamin_d_ug:2}}],true));
  assert.deepEqual(await current(),original);
  await db.exec(`update private.usda_foods set nutrition='{"vitamin_d_ug":0}'`);
  await assert.rejects(backfill(db,[r],true),/Existing value/);
  await db.exec(`update private.usda_foods set nutrition='{"protein_g":1}'`);
  await backfill(db,[r],true);
  const updated = await current();
  assert.deepEqual(updated.nutrition,{protein_g:1,vitamin_d_ug:1});
  assert.equal(updated.source_metadata.nutrient_repair.prior_version,r.source_version);
  assert.deepEqual(updated.source_metadata.unmapped_nutrient_ids,[1104]);
  assert.deepEqual(updated.source_metadata.nutrients,amounts);
  assert.match(updated.source_version,/^[0-9a-f]{64}$/);
  assert.notEqual(updated.source_version,r.source_version);
  await assert.rejects(backfill(db,[r],true),/already repaired/);
  assert.deepEqual(await current(),updated);
});
