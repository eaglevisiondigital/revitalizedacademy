const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');
const metadata = require('../../supabase/baselines/2026-09-26/metadata.json');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '')) throw Error('Disposable database required');
if (!['127.0.0.1', 'localhost', '/private/tmp', '/tmp'].includes(process.env.PGHOST)) throw Error('Loopback host required');

test('production holds member check-ins while scoped staff can assign and review habits', async () => {
  const db = new Client();
  await db.connect();
  await db.query('BEGIN');
  try {
    for (const permission of metadata.permission_catalog) {
      const keys = Object.keys(permission);
      await db.query('INSERT INTO public.staff_permission_catalog(' + keys.join(',') + ') VALUES(' +
        keys.map((_, index) => '$' + (index + 1)).join(',') + ') ON CONFLICT DO NOTHING', Object.values(permission));
    }
    for (const entry of metadata.permission_defaults) {
      await db.query('INSERT INTO public.staff_role_permission_defaults(role,permission_key,allowed) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
        [entry.role, entry.permission_key, entry.allowed]);
    }
    await db.query("INSERT INTO public.achievement_catalog(achievement_key,title,description) VALUES('first_checkin','First check-in','Synthetic existing achievement fixture') ON CONFLICT DO NOTHING");

    const [owner, coach, member] = [randomUUID(), randomUUID(), randomUUID()];
    for (const user of [owner, coach, member]) {
      await db.query('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,$2,now())', [user, user + '@example.invalid']);
    }
    const { rows: [profile] } = await db.query('SELECT contact_id FROM public.profiles WHERE user_id=$1', [member]);
    const contact = profile.contact_id;
    await db.query("INSERT INTO public.client_access(contact_id,user_id,status,needs_onboarding_claim) VALUES($1,$2,'onboarding',false)", [contact, member]);
    await db.query("INSERT INTO public.staff_access(user_id,role,contact_scope) VALUES($1,'owner','all'),($2,'coach','assigned')", [owner, coach]);
    await db.query("UPDATE public.staff_access SET onboarding_status='complete' WHERE user_id=$1", [coach]);
    await db.query('INSERT INTO public.client_coach_assignments(contact_id,coach_user_id,assigned_by) VALUES($1,$2,$3)', [contact, coach, owner]);

    async function asUser(user, sql, params) {
      await db.query('SAVEPOINT habit_actor');
      try {
        await db.query('SET LOCAL ROLE authenticated');
        await db.query("SELECT set_config('request.jwt.claim.sub',$1,true)", [user]);
        const result = await db.query(sql, params);
        await db.query('RESET ROLE');
        await db.query("SELECT set_config('request.jwt.claim.sub','',true)");
        await db.query('RELEASE SAVEPOINT habit_actor');
        return result;
      } catch (error) {
        await db.query('ROLLBACK TO SAVEPOINT habit_actor');
        await db.query('RELEASE SAVEPOINT habit_actor');
        throw error;
      }
    }

    const assign = "INSERT INTO public.client_habits(contact_id,title,created_by) VALUES($1,'Walk after lunch',$2) RETURNING id";
    const { rows: [habit] } = await asUser(coach, assign, [contact, coach]);
    await db.query('INSERT INTO public.habit_checkins(habit_id,contact_id,value,note,created_by) VALUES($1,$2,2,$3,$4)',
      [habit.id, contact, 'Private historical check-in note', member]);

    const read = 'SELECT to_jsonb(checkin) AS record FROM public.read_coaching_habit_checkins($1) AS checkin';
    const { rows: [checkin] } = await asUser(coach, read, [contact]);
    assert.deepEqual(Object.keys(checkin.record).sort(), ['checkin_date', 'habit_id', 'value']);
    assert.equal(checkin.record.habit_id, habit.id);
    assert.equal(checkin.record.value, 2);

    assert.deepEqual((await asUser(member, 'SELECT public.member_paid_access_allowed() AS allowed')).rows, [{ allowed: false }]);
    assert.equal((await asUser(member, 'SELECT id FROM public.client_habits WHERE id=$1', [habit.id])).rowCount, 0);
    await assert.rejects(asUser(member, 'SELECT public.check_in_my_habit($1)', [habit.id]), /habit is not available|row.level security/i);

    await db.query("UPDATE public.client_coach_assignments SET status='inactive',ended_at=now() WHERE coach_user_id=$1 AND contact_id=$2", [coach, contact]);
    await assert.rejects(asUser(coach, read, [contact]), /outside the current staff scope/i);
  } finally {
    await db.query('ROLLBACK');
    await db.end();
  }
});
