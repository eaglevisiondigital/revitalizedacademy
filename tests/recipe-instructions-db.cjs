'use strict';
// Run with @electric-sql/pglite@0.6.3 on NODE_PATH, as for member-profile-score-db.cjs.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');

test('Cronometer recovery respects source identity, subsequent edits and publication status', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create schema private;
    create role anon;
    create role authenticated;
    create role service_role;
    create table public.recipes (
      id uuid primary key default gen_random_uuid(), title text, instructions text,
      nutrition_calculation_meta jsonb, nutrition jsonb, status text, updated_at timestamptz
    );
  `);
  const id = '27272727-0000-4111-8111-555555555555';
  const directions = '1. Mix.\n2. Serve.';
  const samples = [
    ['recover', null, directions, [{ recipe_id: id }], 'published', directions],
    ['empty list', '  ', directions, [], 'published', directions],
    ['edited', 'Use new method.', directions, [], 'published', 'Use new method.'],
    ['draft', null, directions, [], 'draft', null],
    ['archived', null, directions, [], 'archived', null],
    ['crossed', null, directions, [{ recipe_id: id }], 'published', null],
    ['amount', null, 'Amount: Serving — 125g\n', [], 'published', null],
    ['blank', null, '\t\n', [], 'published', null],
    ['invalid text', null, { value: directions }, [], 'published', null],
    ['invalid list', null, directions, {}, 'published', null],
    ['no method', null, null, [], 'published', null]
  ];
  for (const [title, current, instructions, ingredients, status] of samples) {
    const meta = { cronometer_import: { source_id: '1234', previous_record: { instructions, ingredients } } };
    await db.query(`
      insert into public.recipes(id,title,instructions,nutrition_calculation_meta,nutrition,status)
      values(coalesce($1::uuid,gen_random_uuid()),$2,$3,$4,'{"energy_kcal":15}',$5)
    `, [title === 'recover' ? id : null, title, current, JSON.stringify(meta), status]);
  }
  await db.exec(readFileSync('supabase/migrations/20261214201137_preserve_recipe_instructions.sql', 'utf8'));
  const rows = (await db.query('select * from public.recipes')).rows;
  assert.equal(rows.length, samples.length);
  for (const [title, , original, , status, expected] of samples) {
    const row = rows.find(r => r.title === title);
    assert.equal(row.instructions, expected, title);
    assert.equal(row.status, status);
    assert.deepEqual(row.nutrition, { energy_kcal: 15 });
    assert.deepEqual(row.nutrition_calculation_meta.cronometer_import.previous_record.instructions, original);
  }

  const edit = async assignments => (await db.query(
    "update public.recipes set " + assignments + " where title='recover' returning instructions"
  )).rows[0].instructions;
  assert.equal(await edit('nutrition_calculation_meta=nutrition_calculation_meta, instructions=null'),
    directions, 'Replaying an import cannot wipe the restored method');
  assert.equal(await edit(`nutrition_calculation_meta='{"cronometer_import":{"source_id":"1234"}}',
    instructions=null`), directions);
  assert.equal(await edit(`nutrition_calculation_meta='{"cronometer_import":{"source_id":"5678"}}',
    instructions='Saute.'`), 'Saute.');
  assert.equal(await edit('instructions=null'), null, 'An intentional editorial removal stays removed');
  assert.equal(await edit('nutrition_calculation_meta=nutrition_calculation_meta'), null);
});
