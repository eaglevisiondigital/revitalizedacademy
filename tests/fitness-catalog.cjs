'use strict';

// Run with @electric-sql/pglite 0.3.14 on NODE_PATH.
const { before, beforeEach, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { PGlite } = require('@electric-sql/pglite');

const db = new PGlite();
const read = path => readFileSync(resolve(__dirname, '..', path), 'utf8');
const seed = read('supabase/environment-migrations/member-app/20261231233956_fitness_library.sql');
const rows = async sql => (await db.query(sql)).rows;

before(async () => {
  // Exercise the table definitions and checks from the historical schema
  // plus the fields used here from the later content and RepDB migrations.
  const schema = read('supabase/baselines/2026-09-26/schema.sql');
  for (const table of ['fitness_methodologies', 'exercise_catalog']) {
    const name = '"public"."' + table + '"';
    const start = schema.indexOf('CREATE TABLE ' + name + ' (');
    assert.notEqual(start, -1);
    await db.exec(schema.slice(start, schema.indexOf(');', start) + 2));
    for (const line of schema.split('\n')) {
      if (line.startsWith('ALTER TABLE ' + name + ' ADD CONSTRAINT ') && /UNIQUE|CHECK|PRIMARY KEY/.test(line)) {
        await db.exec(line);
      }
    }
  }
  await db.exec(`alter table exercise_catalog
    add foreign key (methodology_id) references fitness_methodologies(id),
    add column movement_type text,
    add column primary_muscle_group text,
    add column exercise_provider text,
    add column revitalized_approved boolean default false;`);
});
beforeEach(() => db.exec('truncate exercise_catalog, fitness_methodologies'));
after(() => db.close());

test('a shared catalog has distinct names, compatible tracking defaults, equipment and muscle groups', async () => {
  await db.exec(`insert into fitness_methodologies(methodology_key, name, status)
    values ('live', 'Training', 'published'), ('draft', 'Draft', 'draft');`);
  await db.exec(seed);
  const catalog = await rows(`select e.*, m.methodology_key from exercise_catalog e
    join fitness_methodologies m on m.id = e.methodology_id`);
  assert.equal(catalog.length, 3311);
  assert.equal(new Set(catalog.map(row => row.name.trim().toLowerCase())).size, 3311);
  const categories = {}, metrics = {};
  const byName = new Map();
  for (const row of catalog) {
    assert.equal(row.methodology_key, 'live');
    assert.equal(row.status, 'published');
    assert.equal(row.exercise_provider, null);
    assert.equal(row.revitalized_approved, false);
    assert.match(row.name, /^\S(?:.*\S)?$/);
    assert.doesNotMatch(row.name, /[|_]| {2}|\(\)/);
    assert.ok(row.primary_muscle_group && row.movement_type);
    assert.ok(Array.isArray(row.equipment));
    assert.equal(row.tags[0], 'rva:library');
    assert.match(row.tags[1], /^log:(reps|weight|duration)$/);
    if (row.tags[1] === 'log:weight') assert.ok(row.equipment.length, row.name);
    categories[row.category] = (categories[row.category] || 0) + 1;
    metrics[row.tags[1]] = (metrics[row.tags[1]] || 0) + 1;
    byName.set(row.name, row);
  }
  assert.deepEqual(categories, { strength: 3038, cardio: 147, walking: 30, mobility: 76, recovery: 20 });
  assert.deepEqual(metrics, { 'log:weight': 2040, 'log:reps': 944, 'log:duration': 327 });
  assert.equal(byName.get('Barbell Back Squat').tags[1], 'log:weight');
  assert.equal(byName.get('Push-Up').tags[1], 'log:reps');
  assert.equal(byName.get('Plank').tags[1], 'log:duration');
  assert.equal(byName.get('Brisk Walk').tags[1], 'log:duration');
  assert.equal(byName.get('Cable Seated Row (Wide Grip)').primary_muscle_group, 'back');
  assert.deepEqual(byName.get('Dumbbell Bench Press (Alternating)').equipment, ['dumbbells', 'bench']);
  assert.equal(byName.has('Barbell Bench Press (Single Arm)'), false);
});

test('an established draft can host shared exercises without changing its guidance or existing records', async () => {
  await db.exec(`insert into fitness_methodologies(methodology_key, name, status, philosophy) values
    ('working', 'Used by coaches', 'draft', 'Keep this'), ('new', 'New', 'published', null),
    ('old', 'Old', 'archived', null);
    insert into exercise_catalog(methodology_id, name, category, status, instructions)
    select id, n, 'strength', s, 'Coach notes'
      from fitness_methodologies
      cross join (values ('Custom row', 'published'), (' PLank ', 'archived'), ('push-up', 'draft')) as custom(n,s)
     where methodology_key = 'working';`);
  const local = () => rows("select * from exercise_catalog where instructions = 'Coach notes' order by id");
  const before = await local();
  await db.exec(seed);
  const loaded = () => rows(`select e.id, m.methodology_key, e.name from exercise_catalog e
    join fitness_methodologies m on m.id = e.methodology_id order by e.id`);
  const catalog = await loaded();
  assert.equal(catalog.length, 3312);
  assert.ok(catalog.every(row => row.methodology_key === 'working'));
  assert.ok(!catalog.some(row => ['Plank', 'Push-Up'].includes(row.name)));
  await db.exec(seed);
  assert.deepEqual(await loaded(), catalog);
  assert.deepEqual(await local(), before);
  assert.deepEqual(await rows("select status, philosophy from fitness_methodologies where methodology_key = 'working'"),
    [{ status: 'draft', philosophy: 'Keep this' }]);
});

test('an empty database gets one draft parent with no authored guidance', async () => {
  await db.exec(seed);
  assert.deepEqual(await rows('select name, status, philosophy, progression_guidance from fitness_methodologies'),
    [{ name: 'Exercise library', status: 'draft', philosophy: null, progression_guidance: null }]);
  assert.deepEqual(await rows('select count(*)::int as total from exercise_catalog'), [{ total: 3311 }]);
});
