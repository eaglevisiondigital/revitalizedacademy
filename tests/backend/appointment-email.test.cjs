'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Client } = require('pg');

if (process.env.PGHOST !== '127.0.0.1' || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE ||
  !/^rva_gate_\d+_\d+$/.test(process.env.PGDATABASE)) throw Error('Disposable database required');

const primary = 'calendar-3@example.invalid';
const second = 'partner@example.invalid';
const owner = '68141214-0000-4000-8000-000000000001';
const member = '68141214-0000-4000-8000-000000000003';

async function fixture(t) {
  const db = new Client();
  await db.connect();
  t.after(async () => { await db.query('rollback'); await db.end(); });
  await db.query(readFileSync(join(__dirname, 'team-calendar-fixture.sql'), 'utf8'));
  // The membership fixture itself queues enrollment notices. Mark only that initial batch complete.
  await db.query("update public.notification_delivery_jobs set status='sent' where user_id=$1", [member]);
  await db.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role','authenticated',true)", [owner]);
  async function schedule(type, email, hours = 24) {
    const result = await db.query(`select public.schedule_calendar_appointment(
      auth.uid(), now() + $1 * interval '1 hour', now() + $1 * interval '1 hour' + interval '30 min',
      'UTC',$2,'Phone',null,current_setting('calendar.member_id')::uuid,null,null,null,$3) id`, [hours,type,email]);
    return result.rows[0].id;
  }
  async function pending() {
    const result = await db.query(`select id,appointment_copy_of,subject,body,recipient,scheduled_for
      from public.notification_delivery_jobs where channel='email' and status='queued' and user_id=$1
      order by appointment_copy_of nulls first`, [member]);
    return result.rows;
  }
  return { db, schedule, pending };
}

function checkPair(rows, recipient) {
  assert.equal(rows.length, 2);
  const [job, copy] = rows;
  assert.equal(job.recipient, primary);
  assert.equal(copy.recipient, recipient);
  assert.equal(copy.appointment_copy_of, job.id);
  assert.notEqual(copy.id, job.id);
  assert.equal(copy.subject, job.subject);
  assert.equal(copy.body, job.body);
  assert.deepEqual(copy.scheduled_for, job.scheduled_for);
}

test('only the intended confirmation and reminders are copied, with separate delivery identities', async t => {
  const { db, schedule, pending } = await fixture(t);
  const id = await schedule('consultation', second);
  checkPair(await pending(), second);
  await db.query('select private.queue_upcoming_appointment_reminders()');
  await db.query('select private.queue_upcoming_appointment_reminders()');
  const rows = await pending();
  assert.equal(rows.length, 4);
  checkPair(rows.filter(r => /reminder/i.test(r.subject)), second);
  await db.query(`insert into public.member_notifications(user_id,contact_id,notification_type,title,body,source_type,source_id)
    values ($1,current_setting('calendar.member_id')::uuid,'program_update','Private','Private','appointment',$2)`, [member,id]);
  assert.ok(!(await pending()).some(j => j.recipient === second && j.body === 'Private'));
  await db.query('set local role authenticated');
  assert.equal((await db.query('select id from public.notification_delivery_jobs where appointment_copy_of is not null')).rowCount, 0);
});

test('moving one occurrence cancels stale copies and queues only the new time, then cancellation stops both', async t => {
  const { db, schedule, pending } = await fixture(t);
  const id = await schedule('application_interview', second);
  const original = await pending();
  const next = 'corrected@example.invalid';
  await db.query(`select public.reschedule_calendar_item('journey_appointment',$1,now()+interval '48 hours',
    now()+interval '49 hours','UTC',now()+interval '24 hours',$2)`, [id,next]);
  const moved = await pending();
  checkPair(moved, next);
  assert.notEqual(original[0].body, moved[0].body);
  await db.query("update public.journey_appointments set status='cancelled' where id=$1", [id]);
  assert.equal((await pending()).length, 0);
});

test('coaching reminders honor the saved partner and member email preference', async t => {
  const { db, schedule, pending } = await fixture(t);
  await schedule('coaching_session', second, 2);
  await db.query('select private.queue_upcoming_appointment_reminders()');
  checkPair(await pending(), second);
  await db.query('update public.notification_preferences set email_coaching_reminders=false where user_id=$1', [member]);
  await schedule('consultation', second);
  await db.query('select private.queue_upcoming_appointment_reminders()');
  assert.equal((await pending()).length, 2);
});

test('optional partner, duplicate Auth address and new leads do not cause additional mail', async t => {
  const { db, schedule, pending } = await fixture(t);
  await schedule('consultation', null);
  await db.query("update public.contacts set email='other@example.invalid' where id=current_setting('calendar.member_id')::uuid");
  await schedule('consultation', primary.toUpperCase(), 48);
  assert.deepEqual((await pending()).map(j => j.recipient), [primary,primary]);
  await db.query(`select public.schedule_calendar_appointment(auth.uid(),now()+interval '3 days',now()+interval '3 days 1 hour',
    'UTC','consultation','Phone',null,null,'Sample','Lead','lead@example.invalid',$1)`, [second]);
  assert.equal((await db.query('select id from public.notification_delivery_jobs where recipient=$1', [second])).rowCount, 0);
});

test('adding, correcting and clearing a pending recipient never replays a sent job', async t => {
  const { db, schedule, pending } = await fixture(t);
  const id = await schedule('consultation', null);
  const change = address => db.query(`select public.reschedule_calendar_item('journey_appointment',$1,now()+interval '24 hours',
    now()+interval '24 hours 30 minutes','UTC',now()+interval '24 hours',$2)`, [id,address]);
  await change(second);
  checkPair(await pending(), second);
  await change(null);
  assert.deepEqual((await pending()).map(j => j.recipient),[primary]);
  await change('new@example.invalid');
  checkPair(await pending(), 'new@example.invalid');
  await db.query("update public.notification_delivery_jobs set status='sent',attempt_count=1 where status='queued'");
  await change(second);
  assert.equal((await pending()).length,0);
});
