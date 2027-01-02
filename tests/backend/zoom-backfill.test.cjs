'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Client } = require('pg');
const { dryRun, proof } = require('../../scripts/appointments/zoom-backfill.cjs');
const { PGHOST, PGPORT, PGDATABASE, RVA_TEST_DATABASE } = process.env;
if (PGHOST !== '127.0.0.1' || PGPORT !== (process.env.RVA_TEST_PGPORT || '55439') ||
    PGDATABASE !== RVA_TEST_DATABASE || !/^rva_gate_\d+_\d+$/.test(PGDATABASE)) {
  throw Error('Disposable loopback database required');
}

test('Zoom backfill SQL requires a prior plan and has no commit mode', () => {
  assert.doesNotMatch(dryRun(), /\b(insert|delete|update|alter|create|commit)\b/i);
  for (const invalid of ['', 'all', '0'.repeat(63), '0'.repeat(64) + "'; commit;"]) {
    assert.throws(() => proof(invalid), /dry run/);
  }
  assert.doesNotMatch(proof('a'.repeat(64)), /\b(commit;|disable trigger|session_replication_role)\b/i);
});

test('hosted rehearsal checks replacement TEST restore, Zoom migration and live triggers', () => {
  const sql = proof('a'.repeat(64));
  for (const batch of [dryRun(), sql]) {
    assert.match(batch, /^-- .*RVA TEST bbpcaewczdovasqofhpo\b/);
    assert.doesNotMatch(batch, /@[A-Z_]+@/);
  }
  assert.match(sql, /20270102005026.*rva_test_main_33f9112_restore_03/);
  assert.match(sql, /20261228185445_calendar_changes\.sql/);
  assert.match(sql, /20270102073603.*coach_zoom_booking_defaults/);
  assert.match(sql, /5c859b641ae5c2abd8b2c9d179782796183b1db8d131073c4b97c854b6628d62/);
  assert.match(sql, /queue_notification_delivery_trigger/);
  assert.match(sql, /t\.tgenabled in \('O','A'\)/);
});

test('rollback restores blank links, versions, confirmations, delivery jobs, tasks and credits', async t => {
  const db = new Client();
  await db.connect();
  const query = (sql, params) => db.query(sql, params);
  const row = async (...args) => (await query(...args)).rows[0];
  const preview = async () => (await row(dryRun())).jsonb_build_object;
  const rehearse = async plan => (await query(proof(plan))).at(-1).rows[0].result;
  const [owner, coach] = [1, 2].map(i => '68141214-0000-4000-8000-00000000000' + i);
  const room = 'https://zoom.us/j/00000000000';
  const custom = 'https://us02web.zoom.us/j/00000000000';
  const tables = ['journey_appointments','coaching_sessions','member_notifications',
    'notification_delivery_jobs','push_delivery_jobs','follow_up_tasks','coaching_entitlement_usage',
    'staff_zoom_links','calendar_reschedule_requests'];
  async function snapshot() {
    const result = {};
    for (const table of tables) {
      result[table] = (await row(`select encode(sha256(convert_to(
        coalesce(jsonb_agg(to_jsonb(t) order by t.id)::text,''),'UTF8')),'hex') as fingerprint
        from public.${table} t`)).fingerprint;
    }
    return result;
  }
  let day=1, number=0;
  async function add({ parent=null, isSession=false, url=null, format='Zoom / video',
                       staff=coach, status='scheduled', past=false, other=false }={}) {
    const start = (past?'2020':'2035')+'-04-'+String(day++).padStart(2,'0')+'T14:00:00Z';
    const subject = other ? '68141214-0000-4000-8000-000000000004':'68141214-0000-4000-8000-000000000003';
    const args = [staff,start,status,format,url,owner,subject];
    const cols = `contact_id,$1,$2::timestamptz,$2::timestamptz + interval '45 minutes',$3,$4,$5,$6`;
    if (isSession || parent) {
      return (await row(`insert into public.coaching_sessions(contact_id,coach_user_id,scheduled_start,
        scheduled_end,status,format,location_url,created_by,membership_id,appointment_id,session_number)
        select ${cols},membership_id,$8,$9 from public.client_access where user_id=$7 returning id`,
      [...args,parent,++number])).id;
    }
    return (await row(`insert into public.journey_appointments(contact_id, assigned_to,scheduled_start,
      scheduled_end,status,format,location_url,created_by,appointment_type,provider)
      select ${cols},'consultation','team_calendar' from public.client_access where user_id=$7 returning id`,args)).id;
  }
  try {
    assert.equal(db.connection.stream.remoteAddress, '127.0.0.1');
    for (const file of ['team-calendar-fixture.sql','calendar-changes-fixture.sql']) {
      await query(readFileSync(join(__dirname,file),'utf8'));
    }
    const empty=await preview();
    assert.equal(empty.eligible,0);
    // A missing ledger alone must never authorize a rehearsal. Bind the
    // exception to this database and the fixture's rollback-only transaction.
    await query('savepoint unmarked');
    await assert.rejects(rehearse(empty.plan), /Expected RVA TEST migration ledger/);
    await query('rollback to unmarked');
    await query('release unmarked');
    await query("select set_config('rva.zoom_fixture_database', $1, true)", [PGDATABASE]);
    assert.equal((await rehearse(empty.plan)).matched_saved_room,0);
    await query(`insert into public.staff_zoom_links(user_id,scope,label,location_url)
      values ($1,'coach','Synthetic coach',$2),($3,'group','Synthetic group',$4)`,[coach,room,owner,custom]);
    await add({staff:owner}); // A group link alone is not a personal room.
    await add({format:'Phone'});
    await add({format:'In person'});
    await add({format:'Video'});
    for (const status of ['requested','cancelled','completed','no_show']) await add({status});
    await add({url:custom});
    await add({url:room});
    const conflict=await add({url:custom});
    await add({parent:conflict});
    const wrongContact=await add();
    await add({parent:wrongContact,other:true});
    const wrongCoach=await add();
    await add({parent:wrongCoach,staff:owner});
    const multiple=await add();
    await add({parent:multiple});
    await add({parent:multiple});
    const mixed=await add();
    await add({parent:mixed,format:'Phone'});
    const blocked=await preview();
    assert.deepEqual([blocked.eligible,blocked.review,blocked.no_room],[0,8,2]);

    const parent=await add({format:' Zoom/video ',url:'   '});
    await add({parent,format:null});
    await add({isSession:true});
    await add({parent:await add({url:room})});
    await add({past:true});
    const dry=await preview();
    assert.deepEqual([dry.eligible,dry.appointments,dry.linked_sessions,dry.standalone_sessions,dry.past_scheduled],
      [5,2,2,1,1]);
    const before=await snapshot();
    await query('savepoint stale');
    await query("update public.staff_zoom_links set location_url=$1 where user_id=$2 and scope='coach'",[custom,coach]);
    await assert.rejects(rehearse(dry.plan),/Plan changed/);
    await query('rollback to stale');
    assert.deepEqual(await snapshot(),before);

    const outcome=await rehearse(dry.plan);
    assert.equal(outcome.rolled_back,true);
    assert.equal(outcome.booking_and_queue_state_restored,true);
    assert.equal(outcome.matched_saved_room,5);
    assert.equal(outcome.repeat_candidates,0);
    assert(outcome.notice_delta>0);
    assert.deepEqual(await snapshot(),before);
    assert.deepEqual(await preview(),dry);
    assert.equal((await row("select to_regclass('pg_temp.zoom_rehearsal_plan') is null as clean")).clean,true);
    t.diagnostic(JSON.stringify(outcome));
  } finally {
    await query('rollback');
    await db.end();
  }
});
