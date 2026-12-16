'use strict';

const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {test} = require('node:test');
const {Client} = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGHOST !== '127.0.0.1' || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE) {
  throw Error('Isolated local database required');
}

test('only manual references are readable, with both financial permission and journey contact scope', async t => {
  const db = new Client();
  await db.connect();
  t.after(async () => {
    try { await db.query('rollback'); } finally { await db.end(); }
  });
  const query = (sql, args) => db.query(sql, args);
  const scalar = async (sql, args) => Object.values((await query(sql, args)).rows[0])[0];
  const actor = async (user, sql, args, role = 'authenticated') => {
    await query('savepoint actor');
    try {
      await query('set local role ' + role);
      await query("select set_config('request.jwt.claim.sub',$1,true)", [user || '']);
      return await scalar(sql, args);
    } finally {
      await query('rollback to savepoint actor');
      await query('release savepoint actor');
    }
  };
  const owner = randomUUID();
  const coach = randomUUID();
  await query('begin');
  await query("insert into auth.users(id,email) values ($1,'owner@example.invalid'),($2,'coach@example.invalid')",
    [owner, coach]);
  await query(`insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope)
    values ($1,'owner','active','complete','all'),($2,'coach','active','complete','assigned')`, [owner, coach]);
  await query("update public.staff_access set onboarding_status='complete' where user_id in ($1,$2)", [owner, coach]);
  for (const permission of ['finance.view','finance.manage','crm.view']) {
    await query(`insert into public.staff_permission_catalog(permission_key,label,category)
      values ($1,$1,'Finance') on conflict do nothing`, [permission]);
    await query(`insert into public.staff_role_permission_defaults(role,permission_key,allowed)
      values ('owner',$1,true), ('coach',$1,true) on conflict(role,permission_key) do update set allowed=true`, [permission]);
  }
  const contact = await scalar(`insert into public.contacts(first_name,email,country,state)
    values ('Synthetic','receipts@example.invalid','CA','ON') returning id`);
  await query(`insert into public.journey_definitions(journey_key,name,audience)
    values ('direct_membership','Test membership','client') on conflict do nothing`);
  await query(`insert into public.journey_step_definitions(journey_key,step_key,step_order,name,step_type,required)
    values ('direct_membership','application_capture',1,'Contact','form',true),
      ('direct_membership','payment_agreement',2,'Agreement','form',true) on conflict do nothing`);
  await query("select set_config('request.jwt.claim.sub',$1,true)", [owner]);
  await query("select public.save_production_client_plan_intent($1,'holistic_foundations_3_month')", [contact]);
  const journey = await scalar(`update public.journey_enrollment_activations set payment_reference='private-activation'
    where contact_id=$1 returning journey_id`, [contact]);

  // Historical fixture only. Reinstate the posting hold before checking any grants.
  await query('alter table public.payment_records disable trigger a_production_payment_record_hold');
  const manualId = randomUUID();
  await query(`insert into public.payment_records
    (id,contact_id,journey_id,payment_method,recorded_by,reference_number,provider_transaction_id)
    values ($1,$2,$3,'cash',$4,'manual-confirmation',null),
      (gen_random_uuid(),$2,$3,'integrated_processor',$4,'private-reference',null),
      (gen_random_uuid(),$2,$3,'external_card',$4,'private-card-reference','private-transaction')`,
  [manualId, contact, journey, owner]);
  await query('alter table public.payment_records enable trigger a_production_payment_record_hold');

  const references = 'select public.staff_manual_receipt_references($1)';
  const summary = 'select public.staff_enrollment_billing_summary($1)';
  const permitted = {[manualId]: 'manual-confirmation'};
  assert.deepEqual(await actor(owner, references, [journey]), permitted);
  assert.deepEqual(await actor(owner, references, [randomUUID()]), {});
  assert.deepEqual(await actor(coach, references, [journey]), {});
  assert.equal(await actor(coach, summary, [journey]), null);
  await query('update public.contacts set assigned_to=$1 where id=$2', [coach, contact]);
  assert.deepEqual(await actor(coach, references, [journey]), permitted);
  const result = await actor(coach, summary, [journey]);
  assert.ok(Object.hasOwn(result, 'payment_url'));
  assert.equal(Object.hasOwn(result, 'payment_reference'), false);
  assert.doesNotMatch(JSON.stringify(result), /private-/);
  assert.equal(await actor(owner, 'select count(id)::int from public.payment_records where journey_id=$1', [journey]), 3);
  await assert.rejects(actor(owner, 'select reference_number from public.payment_records'), {code: '42501'});
  await assert.rejects(actor(owner, 'select payment_reference from public.journey_enrollment_activations'), {code: '42501'});
  await assert.rejects(actor(null, references, [journey], 'anon'), {code: '42501'});
  await query(`insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by)
    values ($1,'finance.manage',false,$2)`, [coach, owner]);
  assert.deepEqual(await actor(coach, references, [journey]), {});
  assert.equal(await actor(coach, summary, [journey]), null);
  assert.equal(await scalar("select count(*)::int from public.payment_records where reference_number like 'private-%'"), 2);
});
