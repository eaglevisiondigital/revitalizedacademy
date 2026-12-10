const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') || process.env.PGHOST !== '127.0.0.1') {
  throw new Error('Use a disposable loopback database restored from the RVA schema and migrations');
}

test('engagement uses eligible self activity and attaches private evidence to existing score snapshots', async t => {
  const db = new Client();
  await db.connect();
  await db.query('BEGIN');
  t.after(async () => {
    await db.query('ROLLBACK');
    await db.end();
  });

  async function scalar(sql, params = []) {
    return Object.values((await db.query(sql, params)).rows[0])[0];
  }

  async function actor(uid, sql, params = [], role = 'authenticated') {
    await db.query('SAVEPOINT lifestyle_actor');
    try {
      await db.query(`SET LOCAL ROLE ${role}`);
      await db.query("SELECT set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', $2, true)", [uid || '', role]);
      return await scalar(sql, params);
    } finally {
      await db.query('ROLLBACK TO SAVEPOINT lifestyle_actor');
      await db.query('RELEASE SAVEPOINT lifestyle_actor');
    }
  }

  async function writeAs(uid, sql, params = []) {
    await db.query('SET LOCAL ROLE authenticated');
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true)", [uid]);
    const value = await scalar(sql, params);
    await db.query('RESET ROLE');
    await db.query("SELECT set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claim.role', '', true)");
    return value;
  }

  async function createUser(label) {
    const uid = randomUUID();
    await db.query('INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1, $2, now())', [uid, `${label}-${uid}@example.invalid`]);
    return uid;
  }

  const coach = await createUser('wave2-coach');
  await db.query("INSERT INTO public.staff_access (user_id, role, contact_scope) VALUES ($1, 'coach', 'assigned')", [coach]);
  await db.query("UPDATE public.staff_access SET onboarding_status = 'complete' WHERE user_id = $1", [coach]);
  await db.query(`INSERT INTO public.program_catalog (program_code, name, program_type)
    VALUES ('wave2-lifestyle-fixture', 'Synthetic lifestyle program', 'membership')`);
  await db.query(`INSERT INTO public.journey_definitions (journey_key, name, audience)
    VALUES ('wave2-lifestyle-fixture', 'Synthetic lifestyle journey', 'client')`);
  // Only this rolled-back fixture bypasses payment for the synthetic program.
  await db.query(`CREATE OR REPLACE FUNCTION private.enrollment_payment_satisfied(a public.journey_enrollment_activations)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
    AS $$ SELECT a.program_code = 'wave2-lifestyle-fixture' $$`);

  async function createMember(label) {
    const uid = await createUser(label);
    const contact = await scalar('SELECT contact_id FROM public.profiles WHERE user_id = $1', [uid]);
    const journey = await scalar(`INSERT INTO public.contact_journeys(contact_id, journey_key)
      VALUES ($1, 'wave2-lifestyle-fixture') RETURNING id`, [contact]);
    const activation = await scalar(`INSERT INTO public.journey_enrollment_activations
      (contact_id, journey_id, program_code, program_name, amount_cents, agreement_status)
      VALUES ($1, $2, 'wave2-lifestyle-fixture', 'Synthetic lifestyle program', 100, 'waived') RETURNING id`, [contact, journey]);
    await db.query('UPDATE public.client_access SET user_id = $1, needs_onboarding_claim = false WHERE contact_id = $2', [uid, contact]);
    await db.query('SELECT private.refresh_client_lifecycle($1)', [activation]);
    const membership = await scalar('UPDATE public.client_memberships SET assigned_coach_id = $1 WHERE activation_id = $2 RETURNING id', [coach, activation]);
    await db.query("INSERT INTO public.contact_tags (contact_id, tag) VALUES ($1, 'client')", [contact]);
    const conversation = await scalar("SELECT id FROM public.member_conversations WHERE contact_id = $1 AND conversation_type = 'coach_client'", [contact]);
    return { uid, contact, membership, conversation };
  }

  const member = await createMember('wave2-client-a');
  const other = await createMember('wave2-client-b');
  await db.query(`INSERT INTO public.member_messages (conversation_id, sender_user_id, sender_contact_id, body, created_at) VALUES
    ($1, $2, $3, 'Synthetic question', now() - interval '30 minutes'),
    ($1, $2, $3, 'Synthetic follow-up', now() - interval '20 minutes'),
    ($1, $4, null, 'Synthetic reply', now() - interval '5 minutes'),
    ($1, $4, null, 'Synthetic second reply', now() - interval '4 minutes')`,
  [member.conversation, member.uid, member.contact, coach]);

  const c2Present = await scalar("SELECT to_regprocedure('private.rva_community_can_read_thread(uuid)') is not null");
  if (c2Present) {
    await db.query(`INSERT INTO public.rva_community_terms_acceptances (user_id, version)
      VALUES ($1, '2026-11-30'), ($2, '2026-11-30')`, [member.uid, other.uid]);
    await db.query(`INSERT INTO public.rva_community_peer_preferences (user_id, enabled) VALUES ($1, true), ($2, true)`,
      [member.uid, other.uid]);
    const peer = await scalar("INSERT INTO public.rva_community_conversations (kind, title) VALUES ('peer', 'Synthetic peer') RETURNING id");
    await db.query(`INSERT INTO public.rva_community_direct_pairs (conversation_id, kind, user_low, user_high)
      VALUES ($1, 'peer', least($2::uuid, $3::uuid), greatest($2::uuid, $3::uuid))`, [peer, member.uid, other.uid]);
    await db.query(`INSERT INTO public.rva_community_participants (conversation_id, user_id) VALUES ($1, $2), ($1, $3)`,
      [peer, member.uid, other.uid]);
    const discussion = await scalar("INSERT INTO public.rva_community_conversations (kind, title) VALUES ('discussion', 'Synthetic group') RETURNING id");
    const group = await scalar('INSERT INTO public.rva_community_groups (conversation_id) VALUES ($1) RETURNING id', [discussion]);
    await db.query("INSERT INTO public.rva_community_group_memberships (group_id, user_id, status) VALUES ($1, $2, 'active')", [group, member.uid]);
    const post = await scalar(`INSERT INTO public.rva_community_messages (conversation_id, sender_id, body, request_id, created_at)
      VALUES ($1, $2, 'Synthetic opening post', gen_random_uuid(), now() - interval '4 minutes') RETURNING id`, [discussion, member.uid]);
    await db.query(`INSERT INTO public.rva_community_messages (conversation_id, sender_id, body, request_id, created_at, parent_id, hidden_at) VALUES
      ($1, $2, 'Synthetic peer hello', gen_random_uuid(), now() - interval '3 minutes', null, null),
      ($1, $3, 'Synthetic peer reply', gen_random_uuid(), now() - interval '2 minutes', null, null),
      ($4, $2, 'Synthetic group reply', gen_random_uuid(), now() - interval '1 minute', $5, null),
      ($4, $2, 'Hidden group entry', gen_random_uuid(), now() - interval '1 minute', null, now())`,
    [peer, member.uid, other.uid, discussion, post]);
  }

  const get = 'SELECT public.get_my_wave2_lifestyle()';
  const save = "SELECT public.save_my_wave2_class_attendance($1, (now() at time zone 'UTC')::date)";
  const id = await writeAs(member.uid, save, ['  Strength  Class  ']);
  assert.equal(await writeAs(member.uid, save, ['strength class']), id);
  const logged = await writeAs(member.uid, get);
  assert.equal(logged.inputs.classes_attended, 1);
  assert.equal(logged.inputs.coach_reply_minutes, 15);
  assert.equal(logged.inputs.coach_replies, 1);
  assert.equal(logged.inputs.community_posts, c2Present ? 1 : null);
  assert.equal(logged.inputs.community_replies, c2Present ? 1 : null);
  assert.equal(logged.inputs.peer_connections, c2Present ? 1 : null);
  assert.deepEqual(logged.attendance, [{ id, class_name: 'Strength Class', attended_on: logged.inputs.through, source: 'self_reported' }]);
  assert.deepEqual((await actor(other.uid, get)).attendance, []);
  assert.equal((await actor(other.uid, get)).inputs.coach_reply_minutes, null);
  await writeAs(other.uid, 'SELECT public.remove_my_wave2_class_attendance($1)', [id]);
  assert.equal((await actor(member.uid, get)).attendance.length, 1);

  const snap = await scalar(`INSERT INTO public.wellness_score_snapshots (contact_id, membership_id, score, methodology_version)
    VALUES ($1, $2, 76, 'synthetic') RETURNING id`, [member.contact, member.membership]);
  assert.deepEqual(await scalar('SELECT inputs FROM private.wave2_lifestyle_score_snapshot_inputs WHERE score_snapshot_id = $1', [snap]), logged.inputs);
  assert.equal(await actor(member.uid, 'SELECT score FROM public.my_latest_wellness_scores'), '76.00');
  await assert.rejects(actor(other.uid, 'SELECT inputs FROM private.wave2_lifestyle_score_snapshot_inputs'), { code: '42501' });
  await assert.rejects(actor(member.uid, save, ['   ']), { code: '22023' });
  await assert.rejects(actor(member.uid, "SELECT public.save_my_wave2_class_attendance('Class', 'infinity')"), { code: '22023' });
  await assert.rejects(actor(null, get, [], 'anon'), { code: '42501' });

  if (c2Present) {
    await db.query('INSERT INTO public.rva_community_blocks (blocker_id, blocked_id) VALUES ($1, $2)', [other.uid, member.uid]);
    assert.equal((await actor(member.uid, get)).inputs.peer_connections, 0);
  }
  await writeAs(member.uid, 'SELECT public.remove_my_wave2_class_attendance($1)', [id]);
  assert.deepEqual((await actor(member.uid, get)).attendance, []);
  assert.equal((await scalar('SELECT inputs FROM private.wave2_lifestyle_score_snapshot_inputs WHERE score_snapshot_id = $1', [snap])).classes_attended, 1);
  await db.query("UPDATE public.client_access SET status = 'inactive' WHERE contact_id = $1", [member.contact]);
  await assert.rejects(actor(member.uid, get), { code: '42501' });
});
