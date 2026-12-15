'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
const {Client} = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE || process.env.PGHOST !== '127.0.0.1') {
  throw new Error('Disposable loopback database required');
}

test('restored HHL and Roadmap functions retain their original access boundaries', async () => {
  const db = new Client();
  await db.connect();
  try {
    for (const [signature, definer, authenticated] of [
      ['public.hhl_staff_registrants(jsonb)', false, true],
      ['private.hhl_staff_registrants(jsonb)', true, true],
      ['private.client_roadmap_issued_results(uuid,uuid,uuid)', false, false],
      ['private.freeze_released_vitality_roadmap_version()', false, false],
    ]) {
      const {rows} = await db.query(`
        select prosecdef as definer, proconfig as settings,
               has_function_privilege('anon', oid, 'EXECUTE') as anon,
               has_function_privilege('authenticated', oid, 'EXECUTE') as authenticated,
               has_function_privilege('service_role', oid, 'EXECUTE') as service
        from pg_proc where oid = to_regprocedure($1)
      `, [signature]);
      assert.deepEqual(rows, [{
        definer, settings: ['search_path=""'], anon: false, authenticated, service: false,
      }], signature);
    }
    const {rows} = await db.query(`
      select relrowsecurity as rls,
        exists(select from pg_roles where rolname in ('anon','authenticated','service_role')
          and has_table_privilege(rolname, v.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        ) as direct_access
      from pg_class v where v.oid = 'private.vitality_roadmap_versions'::regclass
    `);
    assert.deepEqual(rows, [{rls: true, direct_access: false}]);
  } finally {
    await db.end();
  }
});
