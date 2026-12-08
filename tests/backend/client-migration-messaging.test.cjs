const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') || process.env.PGHOST !== '127.0.0.1') {
  throw new Error('Run npm run test:backend with a disposable loopback database');
}

const db = new Client();
const query = (sql, params = []) => db.query(sql, params);

async function scalar(sql, params) {
  return Object.values((await query(sql, params)).rows[0])[0];
}

async function act(uid, sql, params = [], role = 'authenticated') {
  await query('SAVEPOINT messaging_actor');
  try {
    await query(`SET LOCAL ROLE ${role}`);
    await query("SELECT set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', $2, true)", [uid || '', role]);
    const result = await query(sql, params);
    await query('RESET ROLE');
    await query("SELECT set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claim.role', '', true)");
    await query('RELEASE SAVEPOINT messaging_actor');
    return result;
  } catch (error) {
    await query('ROLLBACK TO SAVEPOINT messaging_actor');
    await query('RELEASE SAVEPOINT messaging_actor');
    throw error;
  }
}

async function createUser(label) {
  const uid = randomUUID();
  await query('INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1, $2, now())', [uid, `${label}-${uid}@example.invalid`]);
  return uid;
}

async function createClient(coach, label) {
  const uid = await createUser(label);
  const contact = await scalar('SELECT contact_id FROM public.profiles WHERE user_id = $1', [uid]);
  const membership = await scalar(`
    INSERT INTO public.client_memberships (primary_contact_id, program_code, status, assigned_coach_id)
    VALUES ($1, 'holistic-foundations', 'active', $2) RETURNING id`, [contact, coach]);
  await query("INSERT INTO public.contact_tags (contact_id, tag) VALUES ($1, 'client')", [contact]);
  await query(`INSERT INTO public.client_access (contact_id, membership_id, user_id, status)
    VALUES ($1, $2, $3, 'active') ON CONFLICT (contact_id) DO UPDATE
    SET membership_id = excluded.membership_id, user_id = excluded.user_id, status = 'active', needs_onboarding_claim = false`,
  [contact, membership, uid]);
  const conversation = await scalar("SELECT id FROM public.member_conversations WHERE contact_id = $1 AND conversation_type = 'coach_client'", [contact]);
  return { uid, contact, membership, conversation };
}

async function getMessages(uid, cursor = [null, null]) {
  const result = await act(uid, 'SELECT public.get_my_client_migration_messages($1, $2) AS thread', cursor);
  return result.rows[0].thread;
}

async function sendMessage(uid, id, body) {
  const result = await act(uid, 'SELECT public.send_my_client_migration_message($1, $2) AS id', [id, body]);
  return result.rows[0].id;
}

before(() => db.connect());
after(() => db.end());

test('tagged clients send into their own Coach Inbox with deterministic retries and private history', async () => {
  await query('BEGIN');
  try {
    const coach = await createUser('coach');
    const otherCoach = await createUser('other-coach');
    await query("INSERT INTO public.staff_access (user_id, role, contact_scope) VALUES ($1, 'coach', 'assigned'), ($2, 'coach', 'assigned')", [coach, otherCoach]);
    await query(`INSERT INTO public.staff_permission_catalog (permission_key, label, category)
      VALUES ('messaging.manage', 'Messages', 'Coaching'), ('crm.view', 'People', 'CRM') ON CONFLICT DO NOTHING`);
    await query(`INSERT INTO public.staff_permission_overrides (user_id, permission_key, allowed, updated_by)
      VALUES ($1, 'messaging.manage', true, $1), ($1, 'crm.view', true, $1)`, [otherCoach]);
    const member = await createClient(coach, 'migration-client');
    const other = await createClient(otherCoach, 'other-client');

    assert.deepEqual(await getMessages(member.uid), { conversation_available: true, messages: [], has_older: false });
    const sent = randomUUID();
    assert.equal(await sendMessage(member.uid, sent, '  Private check-in  '), sent);
    assert.equal(await sendMessage(member.uid, sent, 'Private check-in'), sent);
    await assert.rejects(sendMessage(member.uid, sent, 'Different text'), { code: '23505' });
    await assert.rejects(sendMessage(other.uid, sent, 'Private check-in'), { code: '23505' });
    await assert.rejects(sendMessage(member.uid, randomUUID(), '\n\t '), { code: '22023' });
    await assert.rejects(sendMessage(member.uid, randomUUID(), 'a'.repeat(8001)), { code: '22023' });
    assert.equal(await scalar('SELECT count(*)::int FROM public.member_messages WHERE id = $1', [sent]), 1);
    assert.deepEqual((await getMessages(other.uid)).messages, []);
    assert.equal((await act(other.uid, 'SELECT body FROM public.member_messages WHERE id = $1', [sent])).rowCount, 0);

    const inbox = await act(coach, 'SELECT last_message_preview FROM public.admin_staff_inbox WHERE conversation_id = $1', [member.conversation]);
    assert.deepEqual(inbox.rows, [{ last_message_preview: 'Private check-in' }]);
    assert.equal((await act(otherCoach, 'SELECT body FROM public.member_messages WHERE id = $1', [sent])).rowCount, 0);
    await assert.rejects(act(otherCoach, `INSERT INTO public.member_messages (conversation_id, sender_user_id, body)
      VALUES ($1, $2, 'Unassigned staff reply')`, [member.conversation, otherCoach]), { code: '42501' });

    const reply = await act(coach, `INSERT INTO public.member_messages (conversation_id, sender_user_id, body, created_at)
      VALUES ($1, $2, 'Care team reply', now() + interval '1 second') RETURNING id`, [member.conversation, coach]);
    assert.ok(reply.rows[0].id);
    const thread = await getMessages(member.uid);
    assert.deepEqual(thread.messages.map(({ body, is_mine }) => ({ body, is_mine })), [
      { body: 'Private check-in', is_mine: true },
      { body: 'Care team reply', is_mine: false },
    ]);
    assert.ok(await scalar('SELECT last_read_at FROM public.member_conversation_participants WHERE conversation_id = $1 AND user_id = $2', [member.conversation, member.uid]));
    assert.equal((await act(coach, `UPDATE public.member_conversation_participants SET last_read_at = now()
      WHERE conversation_id = $1 AND user_id = $2 RETURNING id`, [member.conversation, coach])).rowCount, 1);

    await assert.rejects(act(member.uid, 'UPDATE public.member_conversation_participants SET conversation_id = $1 WHERE user_id = $2', [other.conversation, member.uid]), { code: '42501' });
    await assert.rejects(act(otherCoach, `INSERT INTO public.member_conversation_participants (conversation_id, user_id, participant_type)
      VALUES ($1, $2, 'coach')`, [member.conversation, otherCoach]), { code: '42501' });
    await assert.rejects(act(member.uid, 'UPDATE public.member_messages SET conversation_id = $1 WHERE id = $2', [other.conversation, sent]), { code: '42501' });

    await query(`INSERT INTO public.member_messages (conversation_id, sender_user_id, body, created_at)
      SELECT $1, $2, 'Earlier: ' || item, now() - interval '1 minute' * item
      FROM generate_series(1, 52) item`, [member.conversation, coach]);
    const latest = await getMessages(member.uid);
    assert.equal(latest.has_older, true);
    assert.equal(latest.messages.length, 50);
    const first = latest.messages[0];
    const older = await getMessages(member.uid, [first.created_at, first.id]);
    assert.deepEqual(older.messages.map(row => row.body), ['Earlier: 52', 'Earlier: 51', 'Earlier: 50', 'Earlier: 49']);
    assert.equal(older.has_older, false);

    await query('UPDATE public.client_memberships SET assigned_coach_id = NULL WHERE id = $1', [member.membership]);
    assert.deepEqual(await getMessages(member.uid), { conversation_available: false, messages: [], has_older: false });
    await assert.rejects(sendMessage(member.uid, randomUUID(), 'Unassigned'), { code: '42501' });

    await query("DELETE FROM public.contact_tags WHERE contact_id = $1 AND tag = 'client'", [member.contact]);
    await assert.rejects(getMessages(member.uid), { code: '42501' });
    await query("UPDATE public.client_access SET status = 'inactive' WHERE contact_id = $1", [other.contact]);
    await assert.rejects(sendMessage(other.uid, randomUUID(), 'Inactive'), { code: '42501' });
    await assert.rejects(act(null, 'SELECT public.get_my_client_migration_messages()', [], 'anon'), { code: '42501' });
  } finally {
    await query('ROLLBACK');
  }
});
