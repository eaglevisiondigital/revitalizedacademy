'use strict';
// Disposable PGlite 0.6.3 only. Both memberships and the entire intake snapshot are synthetic.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { PGlite } = require('@electric-sql/pglite');

const migration = readFileSync(join(__dirname, '..', 'supabase/environment-migrations/member-profile',
  '20270101134004_member_biometrics_vitals.sql'), 'utf8');
const id = n => '10000000-0000-4000-8000-' + String(n).padStart(12, '0');

test('Biometrics vitals use the authenticated member and current membership only', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role authenticated; create role anon; create role service_role;
    create schema auth; create schema private;
    grant usage on schema private, auth to authenticated;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('test.actor', true), '')::uuid
    $$;
    create function public.member_paid_access_allowed() returns boolean language sql stable as $$
      select current_setting('test.paid', true)::boolean
    $$;
    create table public.client_access(user_id uuid unique, contact_id uuid primary key,
      membership_id uuid, status text, needs_onboarding_claim boolean);
    create table public.client_memberships(id uuid primary key, status text);
    insert into public.client_access values
      ('${id(1)}', '${id(11)}', '${id(21)}', 'active', false),
      ('${id(2)}', '${id(12)}', '${id(22)}', 'active', false);
    insert into public.client_memberships values ('${id(21)}', 'active'), ('${id(22)}', 'active');
    create table private.synthetic_vitals(cid uuid, mid uuid, snapshot jsonb, primary key(cid, mid));
    insert into private.synthetic_vitals values
      ('${id(11)}', '${id(21)}', '{"blood_pressure":{"systolic":120,"diastolic":80,"note":"private"},
        "resting_pulse":{"value":65},"submission_id":"private"}'),
      ('${id(11)}', '${id(20)}', '{"resting_pulse":{"value":81}}'),
      ('${id(12)}', '${id(22)}', '{"blood_pressure":{"systolic":110,"diastolic":72},"resting_pulse":{"value":60}}');
    create function private.member_intake_vitals_snapshot(uuid, uuid) returns jsonb language sql stable as $$
      select snapshot from private.synthetic_vitals where cid = $1 and mid = $2
    $$;
    revoke all on function private.member_intake_vitals_snapshot(uuid, uuid) from public;
    alter default privileges grant execute on functions to anon, authenticated, service_role;
  `);
  await db.exec(migration);
  const read = async () => (await db.query('select public.get_my_biometrics_vitals() as result')).rows[0].result;
  const denied = async () => assert.rejects(read(), { code: '42501' });
  const signIn = actor => db.exec(`reset role; set role authenticated; set test.actor = '${id(actor)}';`);

  await t.test('No anonymous, service or unauthenticated access, even with permissive default grants', async () => {
    for (const role of ['anon', 'service_role']) {
      for (const schema of ['public', 'private']) {
        const { rows } = await db.query("select has_function_privilege($1, $2, 'EXECUTE') ok",
          [role, schema + '.get_my_biometrics_vitals()']);
        assert.equal(rows[0].ok, false);
      }
      await db.exec('set role ' + role);
      await denied();
      await db.exec('reset role');
    }
    await db.exec("set role authenticated; set test.paid = 'true'");
    await denied();
    await signIn(3);
    await denied();
  });

  await t.test('Two members see different readings, no older membership, identifiers or notes', async () => {
    await signIn(1);
    assert.deepEqual(await read(), { systolic: 120, diastolic: 80, resting_pulse: 65 });
    await assert.rejects(db.query('select public.get_my_biometrics_vitals($1::uuid)', [id(12)]), { code: '42883' });
    await assert.rejects(db.query('select private.member_intake_vitals_snapshot($1,$2)', [id(12), id(22)]), { code: '42501' });
    await signIn(2);
    assert.deepEqual(await read(), { systolic: 110, diastolic: 72, resting_pulse: 60 });
  });

  await t.test('Paid access, claimed account and active membership are all required', async () => {
    await signIn(1);
    await db.exec("set test.paid = 'false'");
    await denied();
    await db.exec("set test.paid = 'true'");
    for (const change of [
      "update client_access set needs_onboarding_claim = true",
      "update client_access set status = 'ready'",
      "update client_memberships set status = 'pending'",
      'update client_access set membership_id = null',
    ]) {
      await db.exec('reset role; begin; ' + change + '; set local role authenticated');
      try { await denied(); } finally { await db.exec('rollback'); }
    }
  });

  await t.test('Nonnumeric, missing and absent readings never produce invented values', async () => {
    await db.exec(`reset role; update private.synthetic_vitals set snapshot =
      '{"blood_pressure":{"systolic":"120","diastolic":false},"resting_pulse":{"value":64}}'`);
    await signIn(1);
    assert.deepEqual(await read(), { systolic: null, diastolic: null, resting_pulse: 64 });
    await db.exec('reset role; truncate private.synthetic_vitals');
    await signIn(1);
    assert.deepEqual(await read(), { systolic: null, diastolic: null, resting_pulse: null });
  });
});
