'use strict';
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { Client } = require('pg');

const id = (kind, n = 1) => `${kind}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const at = (db, timestamp) => db.query("SELECT set_config('rva.test_time', $1, false)", [timestamp]);
async function login(db, n = 1) {
  await db.query('RESET ROLE');
  await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [n ? id(1, n) : '']);
  await db.query(n ? 'SET ROLE authenticated' : 'SET ROLE anon');
}

async function withFixture(run, beforeMigration) {
  const name = 'rva_rollover_' + randomUUID().replaceAll('-', '');
  const local = { host: '127.0.0.1', port: Number(process.env.RVA_TEST_PGPORT || 55439), user: 'postgres' };
  const admin = new Client({ ...local, database: 'postgres' });
  const db = new Client({ ...local, database: name });
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE ${name}`);
    try {
      await db.connect();
      await db.query("SET TIME ZONE 'UTC'");
      await db.query(readFileSync(join(__dirname, 'fixtures/member-daily-rollover.sql'), 'utf8'));
      if (beforeMigration) await beforeMigration(db);
      await db.query('RESET ROLE');
      await db.query(readFileSync(join(__dirname,
        '../supabase/environment-migrations/member-app/20261212235114_member_daily_rollover.sql'), 'utf8'));
      // The installed function always reads the server clock. Only this disposable database can fast-forward.
      await db.query(`CREATE OR REPLACE FUNCTION private.member_day_now() RETURNS timestamptz
        LANGUAGE sql STABLE SET search_path='' AS $$ SELECT current_setting('rva.test_time')::timestamptz $$`);
      await at(db, '2026-12-11T18:00:00Z');
      return await run(db);
    } finally {
      await db.end();
      await admin.query(`DROP DATABASE ${name}`);
    }
  } finally { await admin.end(); }
}
module.exports = { withFixture, login, at, id };

if (require.main === module) {
  const result = async (db, expression, args = []) =>
    (await db.query({ text: 'SELECT ' + expression, values: args, rowMode: 'array' })).rows[0][0];
  const visit = (db, zone = 'America/Chicago') => result(db, 'record_my_member_day($1)::text', [zone]);
  const home = (db, day) => result(db, 'get_my_client_dashboard($1)', [day]);
  const mission = db => result(db, 'get_my_health_mission()');
  const habit = snapshot => snapshot.milestones[0].habits[0];
  const save = (db, day, done = true, n = 1) =>
    result(db, 'set_my_health_mission_habit_for_day($1,$2,$3)', [id(6, n), done, day]);
  const denied = { code: '42501' }, invalid = { code: '22023' };

  test('reproduce the UTC evening bug against the installed functions, then replay both local dates', async () => {
    let utcDay;
    await withFixture(async db => {
      await login(db);
      // At 8 PM Chicago the old server was already on the next calendar day.
      await at(db, utcDay + 'T02:00:00Z');
      const yesterday = await visit(db);
      const evening = await mission(db);
      assert.equal(evening.current_day, 1);
      assert.equal(habit(evening).done_today, true);
      assert.equal((await home(db, yesterday)).streak, 1);
      await at(db, utcDay + 'T15:00:00Z');
      await visit(db);
      const morning = await mission(db);
      assert.equal(morning.current_day, 2);
      assert.equal(habit(morning).done_today, false);
      assert.equal(habit(morning).completed_days, 1);
      assert.equal((await home(db, utcDay)).streak, 2);
    }, async db => {
      utcDay = await result(db, 'current_date::text');
      await db.query('UPDATE private.health_missions SET starts_on = current_date - 1');
      await db.query('UPDATE public.client_habits SET starts_on = current_date - 1');
      await db.query(`INSERT INTO private.health_mission_checkins(habit_id,member_user_id,checkin_date,completed,updated_at)
        VALUES ($1,$2,current_date,true,current_date + time '02:00')`, [id(6), id(1)]);
      await login(db);
      const original = await mission(db);
      assert.equal(original.current_day, 2);
      assert.equal(habit(original).done_today, true);
      assert.equal((await home(db, utcDay)).streak, 0);
    });
  });

  test('one visit per local day across UTC midnight, missed day breaks the run', () => withFixture(async db => {
    await login(db);
    await at(db, '2026-12-09T23:00:00Z');
    assert.equal(await visit(db), '2026-12-09');
    await at(db, '2026-12-10T05:59:59Z');
    assert.equal(await visit(db), '2026-12-09');
    assert.equal((await home(db, '2026-12-09')).streak, 1);
    await at(db, '2026-12-10T06:00:00Z');
    assert.equal(await visit(db), '2026-12-10');
    assert.equal((await home(db, '2026-12-10')).streak, 2);
    await at(db, '2026-12-12T06:00:00Z');
    assert.equal((await home(db, '2026-12-11')).streak, 0);
    await visit(db);
    assert.equal((await home(db, '2026-12-12')).streak, 1);
    await db.query('RESET ROLE');
    assert.equal(await result(db, 'count(*)::int FROM private.member_usage_days'), 3);
  }));

  test('travel updates the active zone without moving a legacy check-in or crediting an extra day', () =>
    withFixture(async db => {
      await login(db);
      await at(db, '2026-12-11T15:00:00Z');
      await visit(db);
      await at(db, '2026-12-11T21:00:00Z');
      await visit(db, 'America/Denver');
      await at(db, '2026-12-12T06:30:00Z');
      assert.equal((await mission(db)).today, '2026-12-11');
      assert.equal(habit(await mission(db)).done_today, true);
      await db.query('RESET ROLE');
      assert.equal(await result(db, 'count(*)::int FROM private.member_usage_days'), 1);
    }, db => db.query(`INSERT INTO private.health_mission_checkins(habit_id,member_user_id,checkin_date,completed,updated_at)
      VALUES ($1,$2,'2026-12-11',true,'2026-12-11 06:30Z')`, [id(6), id(1)])));

  test('a 23-hour local day still advances the mission and streak exactly once', () => withFixture(async db => {
    await db.query("UPDATE private.health_missions SET starts_on='2026-03-08'");
    await login(db);
    await at(db, '2026-03-08T06:00:00Z');
    assert.equal(await visit(db), '2026-03-08');
    assert.equal((await mission(db)).current_day, 1);
    await at(db, '2026-03-09T05:00:00Z');
    assert.equal(await visit(db), '2026-03-09');
    assert.equal((await mission(db)).current_day, 2);
    assert.equal((await home(db, '2026-03-09')).streak, 2);
  }));

  test('mission and regular checklists roll over without clearing history or accepting a stale click', () =>
    withFixture(async db => {
      await login(db);
      await at(db, '2026-12-12T05:59:59Z');
      const yesterday = await visit(db);
      const checked = await save(db, yesterday);
      assert.equal(checked.current_day, 1);
      assert.equal(habit(checked).done_today, true);
      const args = [randomUUID(), id(7), yesterday];
      const sync = () => result(db, 'sync_my_habit_checkin($1,$2,$3,1)', args);
      assert.deepEqual(await sync(), await sync());
      assert.equal((await home(db, yesterday)).habits[0].completed, true);

      await at(db, '2026-12-12T06:00:00Z');
      await assert.rejects(save(db, yesterday), invalid);
      const today = await mission(db);
      assert.equal(today.today, '2026-12-12');
      assert.equal(today.current_day, 2);
      assert.equal(habit(today).done_today, false);
      assert.equal(habit(today).completed_days, 1);
      assert.equal((await home(db, today.today)).habits[0].completed, false);
      assert.equal((await home(db, yesterday)).habits[0].completed, true);
      assert.equal((await home(db, today.today)).streak, 0);
      await save(db, today.today);
      assert.equal((await home(db, today.today)).streak, 2);
      await at(db, '2026-12-13T06:00:00Z');
      assert.equal((await mission(db)).current_day, 3);
      await db.query('RESET ROLE');
      assert.deepEqual((await db.query(`SELECT checkin_date::text, completed FROM private.health_mission_checkins
        ORDER BY checkin_date`)).rows, [
        { checkin_date: yesterday, completed: true }, { checkin_date: today.today, completed: true },
      ]);
    }));

  test('legacy UTC evening check-in occupies the same key but cannot overwrite or pre-check the next day', () =>
    withFixture(async db => {
      await login(db);
      await at(db, '2026-12-12T17:00:00Z');
      await visit(db);
      const day = '2026-12-12';
      assert.equal((await home(db, day)).streak, 2);
      const before = habit(await mission(db));
      assert.equal(before.done_today, false);
      assert.equal(before.completed_days, 1);
      assert.equal(habit(await save(db, day)).completed_days, 2);
      assert.equal(habit(await save(db, day, false)).completed_days, 1);
      await db.query('RESET ROLE');
      assert.equal(await result(db, `count(*)::int FROM private.health_mission_checkins
        WHERE NOT local_calendar AND completed AND checkin_date='2026-12-12' AND updated_at='2026-12-12 02:00Z'`), 1);
    }, async db => {
      await db.query(`INSERT INTO private.health_mission_checkins(habit_id,member_user_id,checkin_date,completed,updated_at)
        VALUES ($1,$2,'2026-12-12',true,'2026-12-12 02:00Z')`, [id(6), id(1)]);
      await login(db);
      assert.equal((await home(db, '2026-12-12')).streak, 0);
    }));

  test('backfill uses distinct self-attributed activity dates and retains the 30+ display limit', () =>
    withFixture(async db => {
      const keys = [id(2), id(1)];
      await db.query(`INSERT INTO public.nutrition_logs(contact_id,created_by,created_at)
        VALUES ($1,$2,'2026-12-10 18:00Z'),($1,$2,'2026-12-10 19:00Z')`, keys);
      await db.query(`INSERT INTO public.progress_entries(contact_id,created_by,created_at)
        VALUES ($1,$2,'2026-12-11 17:00Z'),($1,$3,'2026-12-09 16:00Z')`, [...keys, id(1,3)]);
      await db.query(`INSERT INTO public.habit_checkins(contact_id,created_by,habit_id,checkin_date,value)
        VALUES ($1,$2,$3,'2026-12-12',0.5)`, [...keys, id(7)]);
      await login(db);
      const dashboard = await home(db, '2026-12-12');
      assert.equal(dashboard.streak, 3);
      assert.equal(dashboard.habits[0].completed, false);
      await db.query('RESET ROLE');
      await db.query(`INSERT INTO public.member_app_sessions
        SELECT $1,$2,'2026-12-09 12:00Z'::timestamptz - n * interval '1 day' FROM generate_series(0,40) n`, keys);
      await login(db);
      assert.equal((await home(db, '2026-12-12')).streak, 30);
    }));

  test('mission phases, milestone boundaries, legacy write compatibility and scoped coach read', () =>
    withFixture(async db => {
      await login(db);
      await at(db, '2026-12-11T05:59:59Z');
      await visit(db);
      assert.equal((await mission(db)).state, 'upcoming');
      await assert.rejects(save(db, '2026-12-10'), invalid);
      await login(db, 3);
      const payload = (await result(db, 'get_client_health_mission($1)', [id(2)])).milestones
        .map(({ day, target, habits }) => ({ day, target, habits: habits.map(h => h.title) }));
      const move = day => result(db, 'set_client_health_mission($1,$2,$3)', [id(2), day, JSON.stringify(payload)]);
      assert.equal((await move('2026-12-12')).starts_on, '2026-12-12');
      await move('2026-12-11');
      await at(db, '2026-12-11T06:00:00Z');
      await assert.rejects(move('2026-12-12'), invalid);
      await login(db);
      await visit(db);
      const legacy = await result(db, 'set_my_health_mission_habit($1,true)', [id(6)]);
      assert.equal(habit(legacy).done_today, true);
      await login(db, 3);
      const coach = await result(db, "get_coach_client_dashboard($1,'2026-12-11')", [id(2)]);
      assert.equal(coach.health_mission.current_day, 1);
      assert.equal(coach.streak, 2);
      assert.equal((await result(db, 'get_client_health_mission($1)', [id(2)])).can_edit_start, false);
      await assert.rejects(result(db, 'get_coach_client_dashboard($1)', [id(2,2)]), denied);
      await login(db);
      await at(db, '2026-12-21T05:59:59Z');
      assert.equal((await mission(db)).current_day, 10);
      await at(db, '2026-12-21T06:00:00Z');
      await assert.rejects(save(db, '2026-12-21'), invalid);
      assert.equal((await save(db, '2026-12-21', true, 5)).milestones[1].status, 'active');
      await at(db, '2027-01-20T05:59:59Z');
      assert.equal((await mission(db)).state, 'active');
      await at(db, '2027-01-20T06:00:00Z');
      assert.equal((await mission(db)).state, 'ended');
      assert.equal((await mission(db)).current_day, 40);
      await assert.rejects(save(db, '2027-01-20', true, 16), invalid);
    }));

  test('access stays scoped and invalid time zones do not create visits', () => withFixture(async db => {
    await login(db);
    await assert.rejects(visit(db, 'No/Such_Zone'), invalid);
    await assert.rejects(visit(db, null), invalid);
    await assert.rejects(db.query('SELECT * FROM private.member_usage_days'), denied);
    await assert.rejects(db.query('SELECT * FROM private.health_mission_checkins'), denied);
    await login(db, 2);
    assert.equal(await mission(db), null);
    assert.deepEqual((await home(db, '2026-12-11')).habits, []);
    await assert.rejects(result(db, "private.member_usage_streak($1,'2026-12-11')", [id(2)]), denied);
    await assert.rejects(save(db, '2026-12-11'), denied);
    for (const actor of [3,4,0]) {
      await login(db, actor);
      await assert.rejects(visit(db), denied);
      await assert.rejects(save(db, '2026-12-11'), denied);
    }
    await db.query('RESET ROLE');
    assert.equal(await result(db, 'count(*)::int FROM private.member_usage_days'), 0);
  }));
}
