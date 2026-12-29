// Local compatibility replay only. Invoke after applying the compatibility SQL to a new clone.
// Both fixture setup and every test write roll back at the end of the run.
'use strict';
const { readFileSync } = require('node:fs');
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
const [owner, coach, member, other] = [1, 2, 3, 4].map((i) => '68141214-0000-4000-8000-00000000000' + i);
const initial = '2035-03-12T14:00:00Z',
  moved = '2035-03-13T14:00:00Z',
  accepted = '2035-03-14T18:00:00Z';
const zoom = 'https://zoom.us/j/00000000467?pwd=synthetic';
const copy = 'partner-467@example.invalid';
const db = new Client();
async function as(id, sql, params = []) {
  await db.query('savepoint actor');
  try {
    if (id) {
      await db.query('set local role authenticated');
      await db.query(
        "select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role','authenticated',true)",
        [id],
      );
    }
    return (await db.query(sql, params)).rows;
  } finally {
    await db.query('reset role').catch(() => db.query('rollback to actor'));
    await db.query('release actor');
  }
}
async function one(...args) {
  const arr = await as(...args);
  assert.equal(arr.length, 1);
  return arr[0];
}
async function rpc(id, sql, params) {
  return (await one(id, 'select public.' + sql + ' as result', params)).result;
}
async function book(kind) {
  return rpc(
    owner,
    "schedule_calendar_appointment($1,$2::timestamptz,$2::timestamptz+interval '45 min','UTC',$3,'Zoom / video',$4,(select contact_id from client_access where user_id=$5),null,null,null,$6,'weekly',3,null)",
    [coach, initial, kind, zoom, member, copy],
  );
}
const get = (id) =>
  one(coach, 'select *, updated_at::text as version from public.admin_team_calendar where item_id=$1', [id]);
const snapshot = (id) =>
  as(
    coach,
    'select item_id, secondary_email,series_id,frequency,occurrence_number,occurrence_count from public.admin_team_calendar where series_id=$1 order by occurrence_number',
    [id],
  );
const neighbors = (id) =>
  as(
    coach,
    'select * from public.admin_team_calendar where series_id=$1 and occurrence_number>1 order by occurrence_number',
    [id],
  );
async function edit(item, start, location) {
  const end = new Date(Date.parse(start) + 45 * 60000).toISOString();
  const result = await rpc(coach, 'edit_calendar_appointment($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)', [
    item.item_type,
    item.item_id,
    item.version,
    coach,
    start,
    end,
    'UTC',
    item.appointment_type,
    item.format,
    zoom,
    location,
  ]);
  assert.equal(result, item.item_id);
  const fresh = await get(result);
  assert.equal(+fresh.scheduled_start, Date.parse(start));
  assert.equal(fresh.location, location);
  return fresh;
}
async function verifyEmail(id) {
  const jobs = await as(
    null,
    `select j.id,j.recipient,j.status,c.id as copy_id,c.recipient as partner,c.status as copy_status
   from public.member_notifications n join public.notification_delivery_jobs j on n.id=j.notification_id
   left join public.notification_delivery_jobs c on c.appointment_copy_of=j.id
   where n.source_id=$1 and n.notification_type='appointment_scheduled' and j.channel='email' and j.status='queued'
   order by j.recipient`,
    [id],
  );
  assert.deepEqual(
    jobs.map((j) => j.recipient),
    ['calendar-2@example.invalid', 'calendar-3@example.invalid'],
  );
  assert.equal(jobs[0].copy_id, null, 'No second copy for staff');
  assert.equal(jobs[1].partner, copy);
  assert.equal(jobs[1].copy_status, 'queued');
  const push = await one(
    null,
    `select p.id from public.member_notifications n join public.push_delivery_jobs p on p.notification_id=n.id
  where n.source_id=$1 and n.notification_type='appointment_scheduled' and p.user_id=$2 and p.status='queued'`,
    [id, member],
  );
  return { emails: [jobs[0].id, jobs[1].id, jobs[1].copy_id], push: push.id };
}
async function cancelled({ emails: ids, push }) {
  const status = await one(null, 'select status from public.push_delivery_jobs where id=$1', [push]);
  assert.equal(status.status, 'cancelled', 'Old push jobs must retire');
  const rows = await as(
    null,
    'select status from public.notification_delivery_jobs where id=any($1::uuid[])',
    [ids],
  );
  assert.deepEqual(
    rows.map((r) => r.status),
    ['cancelled', 'cancelled', 'cancelled'],
    'Superseded staff, member and partner messages must retire',
  );
}
async function walk(kind) {
  const id = await book(kind),
    before = await get(id),
    series = await snapshot(before.series_id),
    rest = await neighbors(before.series_id);
  assert.equal(series.length, 3);
  assert.deepEqual(
    series.map((r) => r.occurrence_number),
    [1, 2, 3],
  );
  assert(
    series.every((r) => r.secondary_email === copy && r.frequency === 'weekly' && r.occurrence_count === 3),
  );
  const coaching = kind === 'coaching_session';
  const tasks = () =>
    one(
      null,
      "select t.id,t.due_at from private.calendar_details d join public.follow_up_tasks t on t.id=d.prep_task_id where d.item_type='coaching_session' and d.item_id=$1 and t.status='open'",
      [id],
    );
  const prep = coaching ? await tasks() : null;
  let mail = await verifyEmail(id);
  const changed = await edit(before, initial, 'TEST Studio');
  await cancelled(mail);
  mail = await verifyEmail(id);
  const changedTime = await edit(changed, moved, 'TEST Studio');
  await cancelled(mail);
  mail = await verifyEmail(id);
  const proposal = await rpc(member, 'request_calendar_reschedule($1,$2,$3)', [
    before.item_type,
    id,
    accepted,
  ]);
  const pending = await get(id);
  assert.equal(pending.request_id, proposal);
  assert.equal(+pending.scheduled_start, +changedTime.scheduled_start);
  assert.equal((await as(other, 'select * from my_calendar_appointments where item_id=$1', [id])).length, 0);
  assert.equal(await rpc(coach, 'accept_calendar_reschedule($1)', [proposal]), id);
  const final = await one(member, 'select * from my_calendar_appointments where item_id=$1', [id]);
  assert.equal(+final.scheduled_start, Date.parse(accepted));
  assert.equal(final.location_url, zoom);
  assert.equal(final.requested_start, null);
  assert.deepEqual(await snapshot(before.series_id), series);
  assert.deepEqual(await neighbors(before.series_id), rest);
  await cancelled(mail);
  await verifyEmail(id);
  if (!coaching) {
    const legacy = await get(id);
    assert.equal(
      await rpc(coach, 'edit_calendar_appointment($1,$2,$3,$4,$5,$6,$7,$8)', [
        before.item_type,
        id,
        legacy.version,
        legacy.scheduled_start,
        legacy.scheduled_end,
        'UTC',
        'Phone',
        null,
      ]),
      id,
    );
    assert.equal((await get(id)).format, 'Phone');
    await rpc(coach, "reschedule_calendar_item($1,$2,'2035-03-15T14:00Z','2035-03-15T14:45Z','UTC',$3,$4)", [
      before.item_type,
      id,
      accepted,
      copy,
    ]);
    assert.equal(+(await get(id)).scheduled_start, Date.parse('2035-03-15T14:00Z'));
    assert.deepEqual(await snapshot(before.series_id), series);
  } else {
    const finalTask = await tasks();
    assert.equal(prep.id, finalTask.id);
    assert.equal(+finalTask.due_at, Date.parse(accepted) - 86400000);
    const credits = await as(
      null,
      'select status from public.coaching_entitlement_usage where coaching_session_id=$1',
      [id],
    );
    assert.deepEqual(credits, [{ status: 'reserved' }]);
    const notice = await one(
      member,
      "select link_url from my_notifications where notification_type='appointment_scheduled' and link_url=$1 and body like '%Mar 14, 2035%'",
      [zoom],
    );
    assert.equal(notice.link_url, zoom);
  }
  console.log(
    'PASS',
    kind,
    coaching
      ? 'same prep task + reserved credit + member Zoom'
      : 'member, coach, secondary delivery + #459 edit + #460 reschedule',
    '| three occurrences, same ID, one proposal accepted, two untouched siblings, member/coach/partner email and push retirement',
  );
}
// #460 originally queued only the coaching reminder. #467 also sends an
// immediate booking confirmation. Count originals and copies per notice type.
async function checkReminderPreferences() {
  const schedule = () =>
    rpc(
      owner,
      `schedule_calendar_appointment(
    auth.uid(), now() + interval '2 hours', now() + interval '2 hours 30 min',
    'UTC','coaching_session','Phone',null,current_setting('calendar.member_id')::uuid,null,null,null,$1)`,
      [copy],
    );
  const queued = () =>
    as(
      null,
      `select n.notification_type, j.recipient, c.recipient partner, j.id
    from notification_delivery_jobs j
    join member_notifications n on n.id=j.notification_id
    left join notification_delivery_jobs c on c.appointment_copy_of=j.id and c.status='queued'
    where j.channel='email' and j.user_id=$1 and j.status='queued'
      and n.notification_type in ('appointment_scheduled','coaching_reminder')
    order by n.notification_type,j.id`,
      [member],
    );
  await schedule();
  await db.query('select private.queue_upcoming_appointment_reminders()');
  await db.query('select private.queue_upcoming_appointment_reminders()');
  const first = await queued();
  assert.deepEqual(
    first.map((r) => r.notification_type),
    ['appointment_scheduled', 'coaching_reminder'],
  );
  assert(first.every((row) => row.recipient === 'calendar-3@example.invalid' && row.partner === copy));
  await db.query(
    'update public.notification_preferences set email_coaching_reminders=false where user_id=$1',
    [member],
  );
  await rpc(
    owner,
    `schedule_calendar_appointment(auth.uid(),now()+interval '24 hours',
    now()+interval '24 hours 30 min','UTC','consultation','Phone',null,current_setting('calendar.member_id')::uuid,null,null,null,$1)`,
    [copy],
  );
  await db.query('select private.queue_upcoming_appointment_reminders()');
  assert.deepEqual(await queued(), first);
  console.log(
    'PASS one coaching confirmation and one reminder with distinct copies. Member email opt-out respected.',
  );
}

(async () => {
  await db.connect();
  try {
    assert.equal((await db.query('select current_database() db')).rows[0].db, PGDATABASE);
    for (const kind of ['consultation', 'coaching_session', 'preferences']) {
      try {
        for (const file of ['team-calendar-fixture.sql', 'calendar-changes-fixture.sql'])
          await db.query(readFileSync(join(repo, 'tests/backend', file), 'utf8'));
        await as(
          null,
          "insert into member_devices(user_id,device_key,platform,push_token) values($1,'calendar-467-synthetic','web','calendar-467-synthetic-never-deliver')",
          [member],
        );
        if (kind === 'preferences') await checkReminderPreferences();
        else await walk(kind);
      } catch (e) {
        console.error('FAIL', kind, e);
        process.exitCode = 1;
      } finally {
        await db.query('rollback');
      }
    }
  } finally {
    await db.end();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
