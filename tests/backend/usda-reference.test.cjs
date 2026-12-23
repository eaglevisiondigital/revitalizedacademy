'use strict';

const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');
const { normalize } = require('../../netlify/lib/fooddata.cjs');
const { foods } = require('../fixtures/usda-foods.json');

if (process.env.PGHOST !== '127.0.0.1' || !/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE) throw Error('Isolated local database required');

const db = new Client();
const query = (sql, args) => db.query(sql, args);
const member = randomUUID();
const fuji = normalize(foods[0]);
const branded = foods.find(f => f.dataType === 'Branded');
const importSql = 'select public.import_usda_foods($1::jsonb) result';
const searchSql = 'select public.search_my_usda_foods($1,$2) result';

before(() => db.connect());
after(() => db.end());
beforeEach(() => query('begin'));
afterEach(() => query('rollback'));

async function actor(role, uid, sql, args) {
  await query('savepoint actor');
  try {
    await query('set local role ' + role);
    await query("select set_config('request.jwt.claim.sub',$1,true)", [uid || '']);
    const { rows } = await query(sql, args);
    await query('reset role');
    await query('release actor');
    return rows[0]?.result;
  } catch (error) {
    await query('rollback to actor');
    await query('release actor');
    throw error;
  }
}
const ingest = batch => actor('service_role', null, importSql, [JSON.stringify(batch)]);
const search = (text, barcode = false, uid = member) => actor('authenticated', uid, searchSql, [text, barcode]);

// The recovered production schema lacks the deployed client-nutrition helper.
// Supply its contract inside this test transaction only, using a real client row.
async function enableDiary() {
  await query("insert into auth.users(id,email) values($1,'usda-member@example.invalid')", [member]);
  await query(`
    insert into public.client_memberships(primary_contact_id,program_code,status)
    select contact_id,'holistic-foundations','active' from public.profiles where user_id=$1
  `, [member]);
  await query(`
    insert into public.client_access(membership_id,contact_id,user_id,status,needs_onboarding_claim)
    select m.id,p.contact_id,p.user_id,'active',false from public.profiles p
    join public.client_memberships m on m.primary_contact_id=p.contact_id where p.user_id=$1
  `, [member]);
  await query(`
    create function private.client_nutrition_membership() returns public.client_access
    language plpgsql stable as $$
    declare access public.client_access;
    begin
      select * into access from public.client_access where user_id=auth.uid() and status='active';
      if not found then raise insufficient_privilege; end if;
      return access;
    end $$`);
}

test('only service_role can ingest, only diary members can search, no direct table reads', async () => {
  const denied = { code: '42501' };
  for (const role of ['anon', 'authenticated', 'service_role']) {
    await assert.rejects(actor(role, member, 'select * from private.usda_foods'), denied);
    if (role !== 'service_role') await assert.rejects(actor(role, member, importSql, [JSON.stringify([fuji])]), denied);
  }
  assert.equal(await ingest([fuji]), 1);
  await assert.rejects(search('fuji'), { code: '42883' }); // missing membership helper fails closed
  await enableDiary();
  for (const role of ['anon', 'service_role']) {
    await assert.rejects(actor(role, member, searchSql, ['fuji', false]), denied);
  }
  for (const uid of [null, randomUUID()]) await assert.rejects(search('fuji', false, uid), denied);
  assert.equal((await search('fuji'))[0].fdc_id, fuji.fdc_id);
  await query('delete from public.client_access where user_id=$1', [member]);
  await assert.rejects(search('fuji'), denied);
});

test('replaying an FDC ID preserves its measured composition, provenance and serving basis', async () => {
  await enableDiary();
  assert.equal(await ingest([fuji]), 1);
  assert.equal(await ingest([fuji]), 0);
  const changed = { ...fuji, nutrition: { protein_g: 99 }, source_version: 'b'.repeat(64) };
  assert.equal(await ingest([changed, normalize(foods[1])]), 1);
  const [hit] = await search('raw fuji');
  assert.equal(hit.id, 'usda:' + fuji.fdc_id);
  assert.deepEqual(hit.nutrition, fuji.nutrition);
  assert.deepEqual(hit.source_portions, fuji.source_portions);
  assert.equal(hit.source_version, fuji.source_version);
  assert.deepEqual([hit.serving_size, hit.serving_unit, hit.grams_per_serving], [100, 'g', 100]);
  assert.equal(hit.source_metadata, undefined);
  assert.equal((await query('select 1 from public.food_catalog where fdc_id=$1', [fuji.fdc_id])).rowCount, 0);
});

test('malformed, oversized and invalid nutrient batches fail atomically', async () => {
  for (const batch of [null, {}, [], Array(101).fill(fuji)]) await assert.rejects(ingest(batch), { code: '22023' });
  const gala = normalize(foods[1]);
  for (const nutrition of [{ protein_g: -1 }, { protein_g: '2' }, { protein_g: null }, { 'bad key': 1 }]) {
    await assert.rejects(ingest([fuji, { ...gala, nutrition }]), { code: '22023' });
  }
  for (const patch of [{ nutrition: {} }, { source_version: 'invalid' }, { source_metadata: fuji.source_metadata }]) {
    await assert.rejects(ingest([fuji, { ...gala, ...patch }]), { code: '23514' });
  }
  assert.equal((await query('select 1 from private.usda_foods')).rowCount, 0);
});

test('text searches rank exact names, Foundation, SR Legacy and Branded, match brands and cap results', async () => {
  await enableDiary();
  const variants = Array.from({ length: 20 }, (_, i) => normalize({
    ...branded, fdcId: 9000 + i, description: 'Apple slices ' + i, brandOwner: 'Fixture Orchard',
  }));
  await ingest([...variants, normalize({ ...foods[2], description: 'Apple pie' }), fuji, normalize(branded)]);
  const hits = await search('  ApPLe  ');
  assert.equal(hits.length, 15);
  assert.deepEqual(hits.slice(0, 4).map(hit => hit.source_data_type), ['Foundation', 'SR Legacy', 'Branded', 'Branded']);
  assert.equal(hits[2].name, branded.description);
  assert.equal((await search('treecrisp apple'))[0].fdc_id, branded.fdcId);
  assert.deepEqual(await search('treecrisp fuji'), []);
  for (const term of [null, '  a  ', 'x'.repeat(121)]) await assert.rejects(search(term), { code: '22023' });
  await assert.rejects(search('apple', null), { code: '22023' });
});

test('an inverted staple beats a full page of shorter products, including for partial words', async () => {
  await enableDiary();
  const rice = normalize({ ...foods[2], description: 'Rice, brown, long-grain, cooked' });
  const cakes = Array.from({ length: 20 }, (_, i) => normalize({
    ...foods[0], fdcId: 8000 + i, description: 'Brown rice cake ' + i,
  }));
  await ingest([...cakes, rice]);
  for (const term of ['brown rice', 'brow ric', ' RIC, brow! ']) {
    const hits = await search(term);
    assert.equal(hits.length, 15, term);
    assert.equal(hits[0].fdc_id, rice.fdc_id, term);
  }
  // Symbols cannot turn an all-words search into an OR or a wildcard.
  for (const term of ['brown | carrot', 'rice:* & !peas', ' :*&|! ', 'the and']) {
    assert.deepEqual(await search(term), [], term);
  }
});

test('generic and brand searches keep different makers but collapse repeated releases', async () => {
  await enableDiary();
  const product = (fdcId, brandOwner) => normalize({ ...branded, fdcId, brandOwner, description: 'Greek yogurt' });
  const plain = normalize({ ...foods[2], description: 'Yogurt, Greek, plain' });
  await ingest([plain, product(8100, 'Bluehill'), product(8101, 'BLUEHILL'), product(8102, 'Northmill'),
    normalize({ ...foods[0], description: 'Bluehill Greek yogurt bowl' })]);
  const hits = await search('Greek yoghurt');
  assert.equal(hits[0].fdc_id, plain.fdc_id);
  assert.deepEqual(hits.filter(hit => hit.brand).map(hit => hit.brand.toLowerCase()).sort(), ['bluehill', 'northmill']);
  for (const term of ['bluehill greek yogurt', 'yogurt bluehill']) {
    assert.equal((await search(term))[0].brand.toLowerCase(), 'bluehill', term);
  }
  assert.deepEqual(await search('northmill apple'), []);
});

test('both yogurt spellings retain the requested maker and literal label', async () => {
  await enableDiary();
  const product = (fdcId, brandOwner, description) => normalize({ ...branded, fdcId, brandOwner, description });
  await ingest([product(8111, 'Hilltop', 'Plain yoghurt'), product(8112, 'Hilltop', 'Low fat yogurt'),
    product(8113, 'Northmill', 'Yoghurt')]);
  for (const term of ['hilltop yoghurt', 'hilltop yogurt']) {
    assert.deepEqual((await search(term)).map(hit => hit.fdc_id).sort(), [8111, 8112], term);
  }
});

test('identical brand and name retain different packages and use the newest eligible revision', async () => {
  await enableDiary();
  const syrup = (fdcId, gtinUpc, publicationDate) => normalize({ ...branded, fdcId, gtinUpc, publicationDate,
    brandOwner: 'Hilltop', description: 'Lite syrup' });
  await ingest([syrup(8123, '00072940755050', '2019-04-01'), syrup(8121, '072940755050', '2020-02-27'),
    syrup(8122, '96385074', '2019-03-01')]);
  assert.deepEqual((await search('hilltop lite syrup')).map(hit => hit.fdc_id), [8121, 8122]);
});

test('unqualified searches lead with the basic food and still find a requested offcut or dish', async () => {
  await enableDiary();
  const labels = ['Turkey, whole, giblets, raw', 'Turkey, whole, meat only, raw',
    'Salisbury steak with gravy, frozen', 'Beef, tenderloin steak, raw'];
  await ingest(labels.map((description, i) => normalize({ ...foods[2], fdcId: 8130 + i, description })));
  for (const [term, first] of [['turkey', 1], ['turkey giblets', 0], ['steak', 3], ['steak gravy', 2]]) {
    assert.equal((await search(term))[0].name, labels[first], term);
  }
});

test('common names find USDA staples even when the label uses other words', async () => {
  await enableDiary();
  await ingest([
    normalize({ ...foods[0], description: 'Oatmeal cookies' }),
    normalize({ ...foods[2], description: 'Cereals, oats, cooked' }),
    normalize({ ...foods[3], description: 'Peanut butter, smooth' }),
    { ...normalize({ ...foods[0], fdcId: 8150, description: 'Peanut butter, raw' }), nutrition: { fiber_g: 2 } },
  ]);
  assert.equal((await search('oatmeal'))[0].name, 'Cereals, oats, cooked');
  assert.equal((await search('PB'))[0].name, 'Peanut butter, smooth');
  assert.deepEqual((await search('PB'))[1].nutrition, { fiber_g: 2 });
});

test('GTIN aliases select one latest branded release, validate length and checksum, and never guess', async () => {
  await enableDiary();
  await ingest([
    normalize({ ...branded, fdcId: 102, gtinUpc: '00072940755050', publicationDate: '2019-04-01' }),
    normalize({ ...branded, fdcId: 101, gtinUpc: '072940755050', publicationDate: '2020-02-27' }),
    normalize({ ...branded, fdcId: 103, gtinUpc: '96385074' }),
    normalize({ ...foods[0], gtinUpc: '072940755050', publicationDate: '2021-01-01' }),
  ]);
  for (const alias of ['072940755050', '0072940755050', '00072940755050']) {
    assert.deepEqual((await search(alias, true)).map(hit => hit.fdc_id), [101]);
  }
  assert.equal((await search('96385074', true))[0].fdc_id, 103);
  assert.deepEqual(await search('867824000001', true), []);
  for (const invalid of ['072940755051', '00000000', '72940755050', '000072940755050', '07294075505x', 'apple']) {
    await assert.rejects(search(invalid, true), { code: '22023' });
  }
});
