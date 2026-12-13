'use strict';
// One-shot test on a fresh, disposable loopback clone after seed.sql and
// catalog.sql, before the migration. This test commits in the clone.
// node tests/supersession/concurrency.cjs rva_ss_concurrency_<unique_suffix>
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { Client } = require('pg');

const database = process.argv[2];
assert.ok(process.argv.length === 3 && /^rva_ss_concurrency_[a-z0-9_]{1,40}$/.test(database),
  'Specify a fresh rva_ss_concurrency_<suffix> clone');
const options = { database, host: '127.0.0.1', port: 55439, user: 'postgres', ssl: false,
  connectionTimeoutMillis: 5000, statement_timeout: 15000, options: '-c timezone=UTC' };
const subject = '4e8a3160-413d-40cf-a999-000000000001';
const member = '4e8a3160-413d-40cf-a999-000000000002';
const migration = readFileSync(resolve(__dirname,
  '../../supabase/migrations/20261213220820_signed_enrollment_supersession.sql'), 'utf8');
const one = async (db, sql, params) => {
  const result = await db.query(sql, params);
  assert.equal(result.rowCount, 1);
  return result.rows[0];
};
const originals = async db => (await db.query(`
  SELECT g.id, g.contact_id, g.activation_id, g.xmin, g.ctid, s.xmin AS sx, s.ctid AS sc,
    sha256(convert_to((to_jsonb(g)-'supersedes_agreement_id')::text,'UTF8')) AS original,
    sha256(convert_to(to_jsonb(s)::text,'UTF8')) AS acceptance
  FROM public.client_agreements g JOIN public.agreement_acceptances s ON s.client_agreement_id=g.id
  WHERE g.status='signed' AND g.signed_at IS NOT NULL AND s.accepted_terms
    AND g.rendered_content_text LIKE 'SYNTHETIC TEST ONLY.%'
    AND to_jsonb(g)->>'supersedes_agreement_id' IS NULL ORDER BY g.contact_id`)).rows;
const delivery = db => one(db, `SELECT
  (SELECT count(*)::int FROM public.notification_delivery_jobs) AS messages,
  (SELECT count(*)::int FROM public.push_delivery_jobs) AS push`);

async function run(first, second) {
  for (const db of [first, second]) {
    await db.connect();
    const { safe } = await one(db, `SELECT current_database()=$1 AND inet_server_port()=55439
      AND inet_server_addr()='127.0.0.1'::inet AND inet_client_addr()='127.0.0.1'::inet
      AND current_setting('session_replication_role')='origin'
      AND to_regclass('private.enrollment_supersessions') IS NULL
      AND NOT EXISTS (SELECT FROM auth.users WHERE email IS NULL OR email NOT LIKE '%@example.invalid')
      AND NOT EXISTS (SELECT FROM public.contacts WHERE email IS NULL OR email NOT LIKE '%@example.invalid')
      AND NOT EXISTS (SELECT FROM public.payment_merchant_routes WHERE payment_enabled)
      AND NOT EXISTS (SELECT FROM private.payment_requests)
      AND NOT EXISTS (SELECT FROM public.payment_records)
      AND NOT EXISTS (SELECT FROM private.external_enrollment_deposits)
      AND NOT EXISTS (SELECT FROM public.member_devices)
      AND (SELECT count(*) FROM public.agreement_acceptances)=2 AS safe`, [database]);
    assert.equal(safe, true, 'Requires an unused synthetic #333 fixture with payment processing disabled');
  }
  const before = await originals(first);
  assert.deepEqual(before.map(row => row.contact_id), [subject, '4e8a3160-413d-40cf-a999-000000000004']);
  const { owner } = await one(first, "SELECT id AS owner FROM auth.users WHERE email='test-owner@example.invalid'");
  await one(first, 'SELECT 1 FROM public.client_access WHERE contact_id=$1 AND user_id=$2', [subject, member]);
  await first.query('BEGIN');
  await first.query(migration);
  await one(first, `UPDATE public.notification_preferences SET
    email_program_updates=DEFAULT, email_billing_alerts=DEFAULT, push_program_updates=DEFAULT,
    push_billing_alerts=DEFAULT, sms_program_updates=true, sms_billing_alerts=true
    WHERE user_id=$1 RETURNING user_id`, [member]);
  await first.query("UPDATE public.contacts SET phone='+12025550125' WHERE id=$1", [subject]);
  await first.query(`INSERT INTO public.contact_sms_preferences(contact_id,status,opt_in_at,opt_in_source)
    VALUES($1,'opted_in',now(),'local test')`, [subject]);
  await first.query(`INSERT INTO public.member_devices(user_id,contact_id,device_key,platform,push_token)
    VALUES($1,$2,'correction-local-test','web','synthetic-local-token')`, [member, subject]);
  await first.query('COMMIT');
  assert.deepEqual(await originals(first), before);
  const baseline = await delivery(first);
  const { count } = await one(first, 'SELECT count(*)::int FROM public.member_notifications WHERE user_id=$1', [member]);

  async function staff(db) {
    await db.query('BEGIN');
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role','authenticated',true)", [owner]);
    await db.query('SET LOCAL ROLE authenticated');
  }
  const inputs = [subject, before[0].activation_id, 'catalog:total-wellness-6:one_time', 300000,
    'monthly', 5, 'Replace signed program with reviewed installment schedule'];
  const args = '$1,$2,$3,$4,$5,$6,current_date+20,$7';
  await staff(first);
  const { review } = await one(first, `SELECT public.preview_signed_enrollment_supersession(${args})->>'review_hash' AS review`, inputs);
  await first.query('COMMIT');
  assert.match(review, /^[a-f0-9]{64}$/);

  // Hold the first submission open until PostgreSQL confirms the second is
  // actually waiting on it. A sequential replay does not prove serialization.
  await Promise.all([staff(first), staff(second)]);
  const save = db => one(db, `SELECT public.supersede_signed_enrollment(${args},$8) AS result`, [...inputs, review]);
  const { result } = await save(first);
  const contender = save(second).then(() => null, error => error);
  let waiting = false;
  for (let i = 0; !waiting && i < 100; i++) {
    ({ waiting } = await one(first, 'SELECT pg_backend_pid()=ANY(pg_blocking_pids($1)) AS waiting', [second.processID]));
    if (!waiting) await delay(20);
  }
  assert.ok(waiting, 'Second submission did not wait for the first transaction');
  await first.query('COMMIT');
  const rejection = await contender;
  assert.equal(rejection?.code, '22023');
  assert.match(rejection.message, /Reopen the current signed enrollment/);
  await second.query('ROLLBACK');

  assert.deepEqual(await originals(second), before);
  assert.deepEqual(await delivery(second), baseline, 'Unexpected outbound jobs during correction');
  const post = await one(second, `SELECT
    (SELECT count(*)::int FROM private.enrollment_supersessions) AS corrections,
    (SELECT count(*)::int FROM public.client_agreements WHERE supersedes_agreement_id IS NOT NULL) AS successors,
    (SELECT count(*)::int FROM public.journey_enrollment_activations WHERE contact_id=$1) AS activations,
    (SELECT count(*)::int FROM private.external_enrollment_deposits) AS deposits,
    (SELECT count(*)::int FROM private.external_enrollment_receipts) AS receipts,
    (SELECT count(*)::int FROM public.payment_records) AS charges,
    (SELECT count(*)::int FROM private.payment_requests) AS requests,
    (SELECT count(*)::int FROM public.member_notifications WHERE user_id=$2) AS inbox`, [subject, member]);
  assert.deepEqual(post, { corrections: 1, successors: 1, activations: 2, deposits: 1,
    receipts: 0, charges: 0, requests: 0, inbox: count + 2 });
  await one(second, `SELECT 1 FROM private.enrollment_supersessions s
    JOIN public.client_agreements g ON g.id=s.agreement_id AND g.supersedes_agreement_id=s.original_agreement_id
    JOIN private.external_enrollment_deposits d ON d.activation_id=s.activation_id AND d.contact_id=s.contact_id
    WHERE s.review_hash=$1 AND s.original_agreement_id=$2 AND s.agreement_id=$3 AND s.activation_id=$4
      AND g.activation_id=s.activation_id AND g.status='sent' AND g.sent_at IS NULL
      AND d.total_cents=900000 AND d.currency='CAD' AND private.external_enrollment_paid(d)=300000`,
    [review, before[0].id, result.agreement_id, result.activation_id]);

  // Positive control: ordinary delivery on the same account still works.
  await second.query('BEGIN');
  for (const [type, source] of [['billing_onboarding_required', 'client_access'], ['agreement_sent', 'agreement']]) {
    const { id } = await one(second, `INSERT INTO public.member_notifications(user_id,contact_id,notification_type,title,body,source_type)
      VALUES($1,$2,$3,'Control','Local test',$4) RETURNING id`, [member, subject, type, source]);
    const { channels } = await one(second, `SELECT array_agg(channel ORDER BY channel) AS channels FROM (
        SELECT channel FROM public.notification_delivery_jobs WHERE notification_id=$1 AND status='queued'
        UNION ALL SELECT 'push' FROM public.push_delivery_jobs WHERE notification_id=$1 AND status='queued'
      ) jobs`, [id]);
    assert.deepEqual(channels, ['email', 'push', 'sms']);
  }
  await second.query('ROLLBACK');
  assert.deepEqual(await delivery(second), baseline);
  console.log('PASS two staff sessions contended, one correction, one CAD 3000 deposit, one successor, two originals and signatures unchanged, no outbound jobs, ordinary delivery preserved');
}

const clients = [new Client(options), new Client(options)];
run(...clients).catch(error => { console.error(error); process.exitCode = 1; })
  .finally(() => Promise.all(clients.map(db => db.end())));
