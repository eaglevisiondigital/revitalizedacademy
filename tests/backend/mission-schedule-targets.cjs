'use strict';

// In-memory PostgreSQL only, using @electric-sql/pglite@0.6.3 in a scratch directory.
// NODE_PATH=<scratch>/node_modules node --test tests/backend/mission-schedule-targets.cjs
const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { PGlite } = require('@electric-sql/pglite');

const db = new PGlite();
const file = name => readFileSync(resolve(__dirname, name), 'utf8');
const migration = file('../../supabase/environment-migrations/member-app/20261230090009_health_mission_schedule_targets.sql');
const coach = randomUUID(), other = randomUUID(), viewer = randomUUID(), limited = randomUUID();
const member = randomUUID(), contact = randomUUID(), membership = randomUUID(), activation = randomUUID();
const days = [10, 20, 30, 40];
const plan = () => days.map(day => ({
  day, target: 'Target for Day ' + day, habits: ['Walk outside', 'Stretch', 'Read', 'Drink water'],
}));
const plus = (date, days) => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
const rows = async (sql, args = []) => (await db.query(sql, args)).rows;
let today;

before(async () => {
  await db.exec(file('platform.sql'));
  await db.exec(`set time zone 'UTC';
    create schema private;
    create table public.client_access(user_id uuid, membership_id uuid, contact_id uuid, status text,
      needs_onboarding_claim boolean default false);`);
  await db.exec(file('../fixtures/member-days.sql'));
  await db.exec(file('../fixtures/mission-schedule-targets.sql'));
  await db.exec(migration);
  // Also exercise the already-versioned upgrade path. The PostgreSQL
  // regression covers the release that has no edit log or revision field.
  await db.exec(file('../../supabase/environment-migrations/member-app/20270102031009_ongoing_health_mission_edits.sql'));
  today = (await rows('select current_date::text as today'))[0].today;
  await db.query("insert into public.journey_enrollment_activations values($1,'active',true)", [activation]);
  await db.query("insert into public.client_memberships values($1,$2,'active')", [membership, activation]);
  await db.query("insert into public.client_access values($1,$2,$3,'active',false)", [member, membership, contact]);
  for (const user of [coach, other, viewer, limited]) {
    await db.query("insert into public.staff_access values($1,'coach','active',$2,$3)",
      [user, user !== viewer, user !== limited]);
    if (user !== other) await db.query("insert into public.client_coach_assignments values($1,$2,$3,'active',null)",
      [user, contact, membership]);
  }
});
beforeEach(() => db.exec(`truncate private.health_missions, private.health_mission_milestones,
  private.health_mission_habits, private.health_mission_checkins, private.health_mission_edits;`));
after(() => db.close());

// Run the installed private functions under the database role used by the RPCs.
async function as(actor, sql, args) {
  await db.exec(actor ? 'set role authenticated' : 'set role anon');
  try {
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [actor || '']);
    return (await rows(sql, args))[0]?.result;
  } finally {
    await db.exec('reset role');
  }
}
const staffRead = (actor = coach) => as(actor, 'select private.get_client_health_mission($1) result', [contact]);
const memberRead = () => as(member, 'select private.get_my_health_mission() result');
const save = (date, milestones, actor = coach) => as(actor,
  'select private.set_client_health_mission($1,$2,$3) result', [contact, date, JSON.stringify(milestones)]);
const payload = state => state.milestones.map(row => ({
  day: row.day, target: row.target, revision: state.revision, habits: row.habits.map(h => h.title),
  focus_areas: row.focus_areas, recommendations: row.recommendations,
}));
const edits = () => rows('select mission_id, end_day, changed_by, previous_content from private.health_mission_edits order by id');
const checkins = () => rows('select to_jsonb(c) as item from private.health_mission_checkins c order by habit_id, checkin_date, local_calendar');

async function active() {
  const created = await save(plus(today, -11), plan());
  // Elapsed Day 10, current Day 20 with an existing completion, two future
  // stages. Preserve both physical records for a corrected local check-in.
  await db.query(`update private.health_mission_milestones set focus_areas='Focus '||end_day,
    recommendations='Advice '||end_day where mission_id=$1`, [created.id]);
  await db.query("update private.health_missions set last_checkin_zone='UTC' where id=$1", [created.id]);
  await db.query(`insert into private.health_mission_checkins
    (habit_id, checkin_date, completed, member_user_id, local_calendar)
    values ($1,current_date-6,true,$3,true), ($2,current_date,false,$3,false), ($2,current_date,true,$3,true)`,
    [created.milestones[0].habits[0].id, created.milestones[1].habits[0].id, member]);
  return staffRead();
}

test('date-only save then four targets change the same mission and member view with exact audit entries', async () => {
  const initial = await active();
  const expected = await memberRead();
  const progress = await checkins();
  assert.equal(initial.current_day, 12);
  assert.equal(initial.can_edit_start, true);
  assert.deepEqual(initial.milestones.map(row => row.can_edit_target), [true, true, true, true]);
  assert.deepEqual(initial.milestones.map(row => row.can_edit), [false, false, true, true]);
  assert.equal(expected.milestones[0].habits[0].completed_days, 1);
  assert.equal(expected.milestones[1].habits[0].done_today, true);
  const date = plus(initial.starts_on, 1);
  const dated = await save(date, payload(initial));
  assert.notEqual(dated.revision, initial.revision);
  assert.deepEqual(dated, { ...initial, starts_on: date, ends_on: plus(date, 39), current_day: 11, revision: dated.revision });
  Object.assign(expected, { starts_on: date, ends_on: plus(date, 39), current_day: 11 });
  assert.deepEqual(await memberRead(), expected);
  const audit = [{ mission_id: initial.id, end_day: 20, changed_by: coach, previous_content: { starts_on: initial.starts_on } }];
  assert.deepEqual(await edits(), audit);
  const next = payload(dated);
  for (const [index, { day, target, habits, focus_areas, recommendations }] of next.entries()) {
    audit.push({ mission_id: initial.id, end_day: day, changed_by: coach,
      previous_content: { target, habits, focus_areas, recommendations } });
    next[index].target = 'Goal for Day ' + day + '.\nWalk after lunch.';
    expected.milestones[index].target = next[index].target;
  }
  const saved = await save(date, next);
  assert.notEqual(saved.revision, dated.revision);
  assert.deepEqual(await staffRead(), saved);
  assert.deepEqual(await memberRead(), expected);
  assert.deepEqual(await edits(), audit);
  assert.deepEqual(await checkins(), progress);
});

for (const [index, day] of days.entries()) {
  test('Day ' + day + ' target can be corrected independently', async () => {
    const before = await active();
    const expected = await memberRead();
    const change = payload(before);
    change[index].target = expected.milestones[index].target = 'One new target';
    const saved = await save(before.starts_on, change);
    assert.notEqual(saved.revision, before.revision);
    assert.deepEqual(await memberRead(), expected);
    assert.deepEqual((await edits()).map(entry => entry.end_day), [day]);
  });
}

test('stale, missing or inconsistent revisions cannot overwrite a saved date or any target', async () => {
  const initial = await active();
  const saved = await save(plus(today, -12), payload(initial));
  const audit = await edits();
  const stale = payload(initial);
  await assert.rejects(save(initial.starts_on, stale), { code: 'PT409' });
  stale[0].target = 'Old draft';
  await assert.rejects(save(saved.starts_on, stale), { code: 'PT409' });
  const mixed = payload(saved);
  mixed[0].target = 'New draft';
  mixed[3].revision = initial.revision;
  await assert.rejects(save(saved.starts_on, mixed), { code: 'PT409' });
  delete mixed[3].revision;
  await assert.rejects(save(plus(today, -13), mixed), { code: 'PT409' });
  await assert.rejects(save(saved.starts_on, plan()), { code: 'PT409' });
  assert.deepEqual(await staffRead(), saved);
  assert.deepEqual(await edits(), audit);
});

test('invalid final milestone or locked past fields roll back the date, earlier targets and audit together', async () => {
  const initial = await active();
  const progress = await checkins();
  for (const mutate of [
    rows => { rows[3].target = 'x'.repeat(2001); },
    rows => { rows[3].target = '   '; },
    rows => { rows[3].habits[3] = ' READ '; },
    rows => { rows[0].habits[0] = 'Replace a completed habit'; },
    rows => { rows[0].focus_areas = 'Change past focus'; },
    rows => { rows[0].recommendations = 'Change past advice'; },
  ]) {
    const change = payload(initial);
    change[0].target = 'This would be valid alone';
    mutate(change);
    // A proposed start date in Day 10 cannot grant access to an elapsed stage.
    await assert.rejects(save(plus(today, -4), change), { code: '22023' });
    assert.deepEqual(await staffRead(), initial);
    assert.deepEqual(await edits(), []);
    assert.deepEqual(await checkins(), progress);
  }
});

test('member, anonymous, unassigned and read-only users cannot edit even with the coach revision', async () => {
  const initial = await active();
  for (const read of [await memberRead(), await staffRead(viewer)]) {
    assert.equal(read.can_manage, false);
    assert.equal(read.can_edit_start, false);
    assert.equal(read.revision, null);
    assert.ok(read.milestones.every(row => !row.can_edit_target && !row.can_revise && !row.can_edit));
  }
  for (const actor of [member, null, other, viewer]) {
    const change = payload(initial);
    await assert.rejects(save(plus(today, -12), change, actor), { code: '42501' });
    change.forEach(row => { row.target = 'Unauthorized'; });
    await assert.rejects(save(initial.starts_on, change, actor), { code: '42501' });
  }
  await assert.rejects(staffRead(other), { code: '42501' });
  await assert.rejects(staffRead(member), { code: '42501' });
  await assert.rejects(as(member, 'update private.health_missions set starts_on=current_date'), { code: '42501' });
  await assert.rejects(as(member, "update private.health_mission_milestones set target='Other'"), { code: '42501' });
  await assert.rejects(as(member, 'select private.health_mission_snapshot($1,$2,true,true)', [contact,membership]), { code: '42501' });
  assert.deepEqual(await staffRead(), initial);
  assert.deepEqual(await edits(), []);
});

test('a manager without private access cannot change the date or any active mission target', async () => {
  const initial = await active();
  const restricted = await staffRead(limited);
  assert.equal(restricted.can_manage, true);
  assert.equal(restricted.can_view_completion, false);
  assert.equal(restricted.can_edit_start, false);
  assert.ok(restricted.milestones.every(row => !row.can_edit_target));
  await assert.rejects(save(plus(today, -12), payload(restricted), limited), { code: '42501' });
  for (const index of days.keys()) {
    const change = payload(restricted);
    change[index].target = 'Restricted';
    await assert.rejects(save(initial.starts_on, change, limited), { code: '42501' });
  }
  assert.deepEqual(await staffRead(), initial);
  assert.deepEqual(await edits(), []);
});

test('current habit and coaching notes remain editable with their check-in history', async () => {
  const initial = await active();
  const progress = await checkins();
  const expected = await memberRead();
  const change = payload(initial);
  assert.deepEqual(initial.milestones.map(row => row.can_revise), [false, true, true, true]);
  change[2].focus_areas = expected.milestones[2].focus_areas = 'Prepare for the next stage';
  change[1].habits[0] = expected.milestones[1].habits[0].title = 'Walk after breakfast';
  change[1].focus_areas = expected.milestones[1].focus_areas = 'Build a morning routine';
  change[1].recommendations = expected.milestones[1].recommendations = 'Start with ten minutes';
  await save(initial.starts_on, change);
  assert.deepEqual(await memberRead(), expected);
  assert.deepEqual(await checkins(), progress);
});

test('upcoming missions keep their original unversioned editor and ended missions stay locked', async () => {
  const future = await save(plus(today, 4), plan());
  assert.equal(future.state, 'upcoming');
  assert.equal(future.can_edit_start, true);
  const revised = plan();
  revised[0].target = 'New goal';
  revised[0].habits[0] = 'Read outside';
  const updated = await save(plus(today, 2), revised);
  assert.equal(updated.id, future.id);
  assert.equal(updated.starts_on, plus(today, 2));
  assert.equal(updated.milestones[0].target, revised[0].target);
  assert.equal(updated.milestones[0].habits[0].title, revised[0].habits[0]);
  const active = await save(plus(today, -39), revised);
  assert.equal(active.current_day, 40);
  assert.ok(active.can_edit_start && active.milestones.every(row => row.can_edit_target));
  const ended = await save(plus(today, -40), payload(active));
  assert.equal(ended.state, 'ended');
  assert.equal(ended.can_edit_start, false);
  assert.ok(ended.milestones.every(row => !row.can_edit && !row.can_edit_target && !row.can_revise));
  const audit = await edits();
  assert.equal(audit.at(-1).end_day, 40);
  await assert.rejects(save(today, payload(ended)), { code: '22023' });
  const change = payload(ended);
  change[3].target = 'Too late';
  await assert.rejects(save(ended.starts_on, change), { code: '22023' });
  assert.deepEqual(await staffRead(), ended);
  assert.deepEqual(await edits(), audit);
});

test('a combined save crosses stages, retaining credits and auditing the original stage', async () => {
  const initial = await active();
  const progress = await checkins();
  const targets = payload(initial);
  targets.forEach(row => { row.target = 'New goal for Day ' + row.day; });
  const shifted = await save(today, targets);
  assert.equal(shifted.id, initial.id);
  assert.equal(shifted.current_day, 1);
  assert.equal(shifted.milestones[0].status, 'active');
  assert.equal(shifted.milestones[1].status, 'upcoming');
  assert.equal(shifted.milestones[1].can_edit, false);
  assert.equal(shifted.milestones[1].can_revise, false);
  assert.deepEqual(shifted.milestones.map(row => row.habits), initial.milestones.map(row => row.habits));
  assert.deepEqual((await edits()).map(entry => entry.end_day), [20, 10, 20, 30, 40]);
  const locked = payload(shifted);
  locked[1].habits[0] = 'Change a checked-in future habit';
  await assert.rejects(save(today, locked), { code: '22023' });
  const upcoming = await save(plus(today, 1), payload(shifted));
  assert.equal(upcoming.state, 'upcoming');
  assert.equal(upcoming.can_edit_start, false);
  await assert.rejects(save(today, payload(shifted)), { code: 'PT409' });
  assert.deepEqual(await staffRead(), upcoming);
  assert.deepEqual(await checkins(), progress);
});

test('migration refuses to overwrite a different function revision', async () => {
  try {
    await assert.rejects(db.exec(migration), /Reconcile the active Health Mission functions/);
  } finally {
    await db.exec('rollback');
  }
});
