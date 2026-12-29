// Existing #460 data must survive applying the compatibility migration on a #459/#460 clone.
// No TEST or real credentials are accepted.
'use strict';
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const repo = join(__dirname, '../../..');
const { Client } = require('pg');
const { PGHOST, PGDATABASE, PGPORT, RVA_TEST_DATABASE } = process.env;
if (
  PGHOST !== '127.0.0.1' ||
  PGPORT !== (process.env.RVA_TEST_PGPORT || '55439') ||
  !/^rva_gate_467_[0-9]+$/.test(PGDATABASE) ||
  PGDATABASE !== RVA_TEST_DATABASE
)
  throw Error('Disposable loopback DB required');
const sql = readFileSync(
  join(repo, 'supabase/environment-migrations/rva-test/20261229133157_test_calendar_changes_compat.sql'),
  'utf8',
);
assert(!/^(begin|commit|rollback);/im.test(sql), 'Expected a migration without its own transaction');
const db = new Client();
async function snapshot() {
  return (
    await db.query(`select
  (select jsonb_agg(to_jsonb(d) order by item_id) from private.calendar_details d) details,
  (select jsonb_agg(to_jsonb(j) order by id) from public.notification_delivery_jobs j) jobs,
  (select jsonb_agg(to_jsonb(n) order by id) from public.member_notifications n) notices,
  (select jsonb_agg(to_jsonb(t) order by id) from public.follow_up_tasks t) tasks,
  (select jsonb_agg(to_jsonb(e) order by id) from public.coaching_entitlement_usage e) credits,
  (select jsonb_agg(to_jsonb(a)-'location'-'request_id'-'requested_start' order by item_id) from public.admin_team_calendar a) calendar`)
  ).rows[0];
}
(async () => {
  await db.connect();
  try {
    for (const file of ['team-calendar-fixture.sql', 'calendar-changes-fixture.sql'])
      await db.query(readFileSync(join(repo, 'tests/backend', file), 'utf8'));
    await db.query(
      "set local role authenticated;set local request.jwt.claim.sub='68141214-0000-4000-8000-000000000001'; set local request.jwt.claim.role='authenticated'",
    );
    for (const [kind, start] of [
      ['consultation', '2035-03-12T14:00Z'],
      ['coaching_session', '2035-03-16T14:00Z'],
    ]) {
      await db.query(
        `select public.schedule_calendar_appointment('68141214-0000-4000-8000-000000000002',$1::timestamptz,$1::timestamptz+interval '45 min','UTC',$2,'Zoom / video','https://zoom.us/j/00000000467',
    (select contact_id from client_access where user_id='68141214-0000-4000-8000-000000000003'),null,null,null,'copy-467@example.invalid','weekly',3,null)`,
        [start, kind],
      );
    }
    await db.query('reset role');
    const before = await snapshot();
    assert.equal(before.calendar.length, 6);
    assert.equal(before.tasks.length, 3);
    assert.equal(before.credits.length, 3);
    assert(before.jobs.some((j) => j.appointment_copy_of));
    await db.query(sql);
    assert.deepEqual(await snapshot(), before);
    console.log(
      'PASS preexisting data unchanged across migration:',
      Object.fromEntries(Object.entries(before).map(([k, v]) => [k, v.length])),
    );
    console.log('SHA256', createHash('sha256').update(sql).digest('hex'));
  } finally {
    await db.query('rollback');
    await db.end();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
