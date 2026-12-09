'use strict';

const { after, afterEach, before, beforeEach, test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE || process.env.PGHOST !== '127.0.0.1') {
  throw new Error('Disposable local database required');
}

const db = new Client();
const query = (sql, params = []) => db.query(sql, params);
const program = 'local-coach-messaging';
let coach, clientA, clientB;

async function asRole(role, userId, sql, params = []) {
  await query('SAVEPOINT messaging_actor');
  try {
    await query(role === 'service_role' ? 'SET LOCAL ROLE service_role' : 'SET LOCAL ROLE authenticated');
    await query(
      "SELECT set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', $2, true)",
      [userId, role]
    );
    return await query(sql, params);
  } catch (error) {
    await query('ROLLBACK TO SAVEPOINT messaging_actor');
    throw error;
  } finally {
    await query('RESET ROLE');
    await query("SELECT set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claim.role', '', true)");
    await query('RELEASE SAVEPOINT messaging_actor');
  }
}
const asUser = (userId, sql, params) => asRole('authenticated', userId, sql, params);

async function createUser() {
  const id = randomUUID();
  await query('INSERT INTO auth.users(id, email, email_confirmed_at) VALUES ($1, $2, now())', [
    id, `round5-${id}@example.invalid`
  ]);
  return id;
}

async function createCoach(userId) {
  const id = userId || await createUser();
  await query(
    `INSERT INTO public.staff_access(user_id, role, status, onboarding_status, contact_scope)
     VALUES ($1, 'coach', 'active', 'complete', 'assigned')`,
    [id]
  );
  await query("UPDATE public.staff_access SET onboarding_status = 'complete' WHERE user_id = $1", [id]);
  return id;
}

async function completeSyntheticPayment(activation) {
  const { rows: [payment] } = await query(`
    INSERT INTO private.payment_requests(
      activation_id, contact_id, token_hash, nonce, product, plan_code, plan_price_id,
      market_code, description, payer_name, payer_email, country, currency, merchant_route,
      provider_mode, plan, total_cents
    )
    SELECT a.id, a.contact_id, encode(extensions.gen_random_bytes(32), 'hex'), gen_random_uuid(),
      'program_plan', a.plan_code, a.plan_price_id, a.market_code, 'Local messaging fixture',
      'Local Member', c.email, 'CA', a.currency, 'CA_NMI', 'sandbox', 'one_time', a.amount_cents
    FROM public.journey_enrollment_activations a
    JOIN public.contacts c ON c.id = a.contact_id
    WHERE a.id = $1
    RETURNING id, contact_id, total_cents AS amount_cents, currency
  `, [activation.id]);
  const { rows: [installment] } = await query(`
    INSERT INTO private.payment_installments(request_id, number, amount_cents, due_at)
    VALUES ($1, 1, $2, now()) RETURNING id
  `, [payment.id, payment.amount_cents]);
  const { rows: [attempt] } = await query(`
    SELECT (private.nmi_claim_attempt($1, $2, $3, null, 'sale', 'sandbox', $4, $5)).reference
  `, [payment.contact_id, payment.id, installment.id, payment.currency, payment.amount_cents]);
  const transactionId = BigInt(`0x${randomUUID().replaceAll('-', '')}`).toString();
  await asRole('service_role', '', "SELECT public.nmi_payment_command('outcome', $1)", [{
    reference: attempt.reference,
    status: 'paid',
    provider_mode: 'sandbox',
    currency: payment.currency,
    amount_cents: payment.amount_cents,
    provider_transaction_id: transactionId,
  }]);
}

async function createMember(assignedCoach) {
  const id = await createUser();
  const { rows: [profile] } = await query('SELECT contact_id FROM public.profiles WHERE user_id = $1', [id]);
  const contact = profile.contact_id;
  const { rows: [journey] } = await query(
    'INSERT INTO public.contact_journeys(contact_id, journey_key, assigned_to) VALUES ($1, $2, $3) RETURNING id',
    [contact, program, assignedCoach]
  );
  const { rows: [activation] } = await query(
    `INSERT INTO public.journey_enrollment_activations(
       contact_id, journey_id, program_code, program_name, amount_cents, created_by,
       plan_code, plan_price_id, market_code, currency
     )
     SELECT $1, $2, $3, 'Local coaching fixture', price.amount_cents, $4,
       price.plan_code, price.id, price.market_code, price.currency
     FROM public.program_plan_prices price
     WHERE price.plan_code = 'holistic_foundations_annual_established' AND price.market_code = 'CA' AND price.active
     RETURNING id`,
    [contact, journey.id, program, assignedCoach]
  );
  await query('UPDATE public.client_access SET user_id = $1, needs_onboarding_claim = false WHERE contact_id = $2', [id, contact]);
  await query("UPDATE public.journey_enrollment_activations SET agreement_status = 'waived' WHERE id = $1", [activation.id]);
  await completeSyntheticPayment(activation);

  const { rows: [access] } = await asUser(id, 'SELECT public.member_paid_access_allowed() AS allowed');
  assert.equal(access.allowed, true);
  const { rows: [conversation] } = await query(
    "SELECT id, membership_id FROM public.member_conversations WHERE contact_id = $1 AND conversation_type = 'coach_client'",
    [contact]
  );
  assert.ok(conversation, 'the existing assignment must provision the conversation');
  return { id, contact, conversation: conversation.id, membership: conversation.membership_id };
}

function inbox(userId) {
  return asUser(
    userId,
    `SELECT conversation_id, unread_count::int, last_read_at
     FROM public.my_client_coach_conversations WHERE conversation_type = 'coach_client' AND status = 'active'`
  );
}

function thread(userId, conversationId) {
  return asUser(
    userId,
    `SELECT id, sender_user_id, body FROM public.member_messages
     WHERE conversation_id = $1 AND deleted_at IS NULL ORDER BY created_at`,
    [conversationId]
  );
}

function send(userId, conversationId, contactId, body, messageId = randomUUID()) {
  return asUser(
    userId,
    `INSERT INTO public.member_messages(id, conversation_id, sender_user_id, sender_contact_id, body, message_type)
     VALUES ($1, $2, $3, $4, $5, 'text') RETURNING id`,
    [messageId, conversationId, userId, contactId, body]
  );
}

async function markRead(userId, conversationId) {
  const { rows: [result] } = await asUser(userId, 'SELECT public.mark_my_conversation_read($1) AS read', [conversationId]);
  return result.read;
}

async function markReadThrough(userId, conversationId, messageId) {
  const { rows: [result] } = await asUser(
    userId, 'SELECT public.mark_my_conversation_read($1, $2) AS read', [conversationId, messageId]
  );
  return result.read;
}

before(() => db.connect());
after(() => db.end());

beforeEach(async () => {
  await query('BEGIN');
  await query("UPDATE private.payment_configuration SET provider_mode = 'sandbox'");
  await query("INSERT INTO public.program_catalog(program_code, name, program_type) VALUES ($1, 'Local messaging', 'membership')", [program]);
  await query("INSERT INTO public.journey_definitions(journey_key, name, audience) VALUES ($1, 'Local messaging', 'client')", [program]);

  coach = await createCoach();
  clientA = await createMember(coach);
  clientB = await createMember(coach);
});

afterEach(() => query('ROLLBACK'));

test('a member lists and reads only their own coach thread, even when another member shares their coach', async () => {
  await send(coach, clientA.conversation, null, 'For Client A');
  await send(coach, clientB.conversation, null, 'For Client B');

  assert.deepEqual((await inbox(clientA.id)).rows.map(row => row.conversation_id), [clientA.conversation]);
  assert.deepEqual((await thread(clientA.id, clientA.conversation)).rows.map(row => row.body), ['For Client A']);
  assert.equal((await thread(clientA.id, clientB.conversation)).rowCount, 0);
  assert.equal((await thread(clientB.id, clientA.conversation)).rowCount, 0);

  await query(
    "INSERT INTO public.staff_access(user_id, role, status, contact_scope) VALUES ($1, 'support', 'active', 'assigned')",
    [clientA.id]
  );
  assert.deepEqual((await inbox(clientA.id)).rows.map(row => row.conversation_id), [clientA.conversation]);
  assert.equal((await thread(clientA.id, clientB.conversation)).rowCount, 0);
});

test('the client inbox and author contact stay member-scoped for an account that also coaches another member', async () => {
  await createCoach(clientA.id);
  await query('UPDATE public.client_memberships SET assigned_coach_id = $2 WHERE id = $1', [clientB.membership, clientA.id]);

  const staffScope = await asUser(clientA.id, "SELECT conversation_id FROM public.my_conversations WHERE conversation_type = 'coach_client'");
  assert.deepEqual(new Set(staffScope.rows.map(row => row.conversation_id)), new Set([clientA.conversation, clientB.conversation]));
  assert.deepEqual((await inbox(clientA.id)).rows.map(row => row.conversation_id), [clientA.conversation]);

  await assert.rejects(send(clientA.id, clientB.conversation, clientA.contact, 'Invalid member-side recipient'), { code: '42501' });
  assert.equal((await send(clientA.id, clientA.conversation, clientA.contact, 'Member-side reply')).rowCount, 1);
  assert.equal((await send(clientA.id, clientB.conversation, null, 'Staff-side reply')).rowCount, 1);
  assert.deepEqual((await thread(clientB.id, clientB.conversation)).rows.map(row => row.body), ['Staff-side reply']);
});

test('member text insert succeeds in their own thread and is denied in another member’s thread', async () => {
  const id = randomUUID();
  assert.deepEqual((await send(clientA.id, clientA.conversation, clientA.contact, 'Member reply', id)).rows, [{ id }]);
  assert.deepEqual((await thread(coach, clientA.conversation)).rows, [{ id, sender_user_id: clientA.id, body: 'Member reply' }]);

  await assert.rejects(send(clientA.id, clientB.conversation, clientA.contact, 'Invalid recipient'), { code: '42501' });
  assert.equal((await thread(clientB.id, clientB.conversation)).rowCount, 0);
});

test('the existing sender and contact attribution must both match the member account', async () => {
  await assert.rejects(send(clientA.id, clientA.conversation, clientB.contact, 'Wrong contact'), { code: '42501' });
  await assert.rejects(
    asUser(clientA.id,
      'INSERT INTO public.member_messages(conversation_id, sender_user_id, sender_contact_id, body) VALUES ($1, $2, $3, $4)',
      [clientA.conversation, clientB.id, clientB.contact, 'Wrong account']
    ),
    { code: '42501' }
  );
  assert.equal((await thread(clientA.id, clientA.conversation)).rowCount, 0);
});

test('the existing read RPC clears only the caller’s unread count and ignores their own messages', async () => {
  await send(coach, clientA.conversation, null, 'Unread for A');
  await send(clientA.id, clientA.conversation, clientA.contact, 'Own message');
  await send(coach, clientB.conversation, null, 'Unread for B');

  assert.equal((await inbox(clientA.id)).rows[0].unread_count, 1);
  assert.equal((await inbox(clientB.id)).rows[0].unread_count, 1);
  assert.equal(await markRead(clientA.id, clientB.conversation), false);
  assert.equal((await inbox(clientB.id)).rows[0].unread_count, 1);
  assert.equal(await markRead(clientA.id, clientA.conversation), true);
  assert.equal((await inbox(clientA.id)).rows[0].unread_count, 0);
  assert.ok((await inbox(clientA.id)).rows[0].last_read_at);
});

test('read-through keeps a later reply unread and cannot advance another member’s timestamp', async () => {
  const { rows: [{ id: displayed }] } = await send(coach, clientA.conversation, null, 'Displayed reply');
  await query("UPDATE public.member_messages SET created_at = now() - interval '1 minute' WHERE id = $1", [displayed]);
  const { rows: [{ id: later }] } = await send(coach, clientA.conversation, null, 'Arrived after the transcript loaded');
  const { rows: [{ id: other }] } = await send(coach, clientB.conversation, null, 'For Client B');

  assert.equal(await markReadThrough(clientA.id, clientA.conversation, null), true);
  assert.equal((await inbox(clientA.id)).rows[0].unread_count, 2);
  assert.equal(await markReadThrough(clientA.id, clientA.conversation, displayed), true);
  assert.equal((await inbox(clientA.id)).rows[0].unread_count, 1);
  assert.equal(await markReadThrough(clientA.id, clientA.conversation, other), false);
  assert.equal(await markReadThrough(clientA.id, clientB.conversation, other), false);
  assert.equal(await markReadThrough(clientA.id, clientB.conversation, null), false);
  assert.equal((await inbox(clientB.id)).rows[0].unread_count, 1);
  assert.equal(await markReadThrough(clientA.id, clientA.conversation, later), true);
  assert.equal(await markReadThrough(clientA.id, clientA.conversation, displayed), true);
  assert.equal((await inbox(clientA.id)).rows[0].unread_count, 0);
});

test('removing the assignment closes member access and assigning a coach again restores the existing thread', async () => {
  await send(coach, clientA.conversation, null, 'Existing coaching reply');
  await query('UPDATE public.client_memberships SET assigned_coach_id = NULL WHERE id = $1', [clientA.membership]);

  assert.equal((await inbox(clientA.id)).rowCount, 0);
  assert.equal((await thread(clientA.id, clientA.conversation)).rowCount, 0);
  assert.equal(await markRead(clientA.id, clientA.conversation), false);
  await assert.rejects(send(clientA.id, clientA.conversation, clientA.contact, 'Assignment missing'), { code: '42501' });
  assert.equal((await inbox(clientB.id)).rowCount, 1);
  const { rows: [removed] } = await query(
    'SELECT left_at FROM public.member_conversation_participants WHERE conversation_id = $1 AND user_id = $2',
    [clientA.conversation, coach]
  );
  assert.ok(removed.left_at, 'unassignment ends the previous coach’s participant access');

  const replacement = await createCoach();
  await query('UPDATE public.client_memberships SET assigned_coach_id = $2 WHERE id = $1', [clientA.membership, replacement]);
  assert.deepEqual((await inbox(clientA.id)).rows.map(row => row.conversation_id), [clientA.conversation]);
  assert.equal((await thread(replacement, clientA.conversation)).rowCount, 1);
});

test('historic stale coaching participants receive no new member notice and need existing scoped staff permission to read', async () => {
  const replacement = await createCoach();
  await query('UPDATE public.client_memberships SET assigned_coach_id = $2 WHERE id = $1', [clientA.membership, replacement]);
  // Model an already-stale participant row from before explicit unassignment was fixed.
  await query(
    'UPDATE public.member_conversation_participants SET left_at = NULL WHERE conversation_id = $1 AND user_id = $2',
    [clientA.conversation, coach]
  );

  const { rows: [{ id }] } = await send(clientA.id, clientA.conversation, clientA.contact, 'For my assigned coach');
  assert.equal((await thread(replacement, clientA.conversation)).rows[0].body, 'For my assigned coach');
  assert.equal((await thread(coach, clientA.conversation)).rowCount, 0);
  const { rows: notifications } = await query(
    "SELECT user_id FROM public.member_notifications WHERE notification_type = 'new_message' AND source_id = $1",
    [id]
  );
  assert.deepEqual(notifications, [{ user_id: replacement }]);

  await query(
    `INSERT INTO public.staff_permission_catalog(permission_key, label, category)
     VALUES ('messaging.manage', 'Messaging', 'fixture'), ('crm.view', 'CRM', 'fixture') ON CONFLICT DO NOTHING`
  );
  await query(
    `INSERT INTO public.staff_permission_overrides(user_id, permission_key, allowed, updated_by)
     VALUES ($1, 'messaging.manage', true, $1), ($1, 'crm.view', true, $1)`,
    [coach]
  );
  await query("UPDATE public.staff_access SET contact_scope = 'all' WHERE user_id = $1", [coach]);
  assert.equal((await thread(coach, clientA.conversation)).rows[0].id, id);
});

test('the existing paid-access gate still blocks a member whose access was suspended', async () => {
  await send(coach, clientA.conversation, null, 'Coaching reply');
  await query("UPDATE public.client_access SET status = 'payment_suspended' WHERE contact_id = $1", [clientA.contact]);

  assert.equal((await asUser(clientA.id, 'SELECT public.member_paid_access_allowed() AS allowed')).rows[0].allowed, false);
  assert.equal((await inbox(clientA.id)).rowCount, 0);
  assert.equal((await thread(clientA.id, clientA.conversation)).rowCount, 0);
  assert.equal(await markRead(clientA.id, clientA.conversation), false);
  await assert.rejects(send(clientA.id, clientA.conversation, clientA.contact, 'Access suspended'), { code: '42501' });
});

test('authenticated roles can change their read state but cannot change conversation linkage or truncate messaging data', async () => {
  const { rows: [access] } = await query(`
    SELECT
      has_column_privilege('authenticated', 'public.member_conversation_participants', 'last_read_at', 'UPDATE') AS can_read,
      has_column_privilege('authenticated', 'public.member_conversation_participants', 'conversation_id', 'UPDATE') AS can_move_participant,
      has_column_privilege('authenticated', 'public.member_conversation_participants', 'left_at', 'UPDATE') AS can_rejoin,
      has_column_privilege('authenticated', 'public.member_messages', 'conversation_id', 'UPDATE') AS can_move_message,
      has_column_privilege('authenticated', 'public.member_messages', 'sender_contact_id', 'UPDATE') AS can_reattribute,
      (SELECT bool_or(has_table_privilege('authenticated', 'public.' || table_name, 'TRUNCATE'))
        FROM unnest(ARRAY['member_conversations','member_conversation_participants','member_messages','member_message_attachments']) n(table_name)
      ) AS can_truncate
  `);
  assert.deepEqual(access, {
    can_read: true, can_move_participant: false, can_rejoin: false, can_move_message: false,
    can_reattribute: false, can_truncate: false
  });
});

test('existing member attachment visibility and service writes respect the coach assignment', async () => {
  const { rows: [{ id: messageId }] } = await send(clientA.id, clientA.conversation, clientA.contact, 'Shared with my coach');
  const path = filename => `${clientA.conversation}/${messageId}/${filename}`;
  const addAttachment = filename => asRole('service_role', '',
    'INSERT INTO public.member_message_attachments(message_id, storage_path, original_filename) VALUES ($1, $2, $3)',
    [messageId, path(filename), filename]
  );
  await addAttachment('fixture.pdf');
  await query("INSERT INTO storage.objects(id, bucket_id, name) VALUES ($1, 'member-message-attachments', $2)", [
    randomUUID(), path('fixture.pdf')
  ]);
  const readAttachment = userId => asUser(userId, 'SELECT original_filename FROM public.my_message_attachments WHERE message_id = $1', [messageId]);
  const readFile = userId => asUser(userId, "SELECT name FROM storage.objects WHERE bucket_id = 'member-message-attachments' AND name = $1", [path('fixture.pdf')]);

  assert.deepEqual((await readAttachment(clientA.id)).rows, [{ original_filename: 'fixture.pdf' }]);
  assert.equal((await readFile(clientA.id)).rowCount, 1);
  assert.equal((await readAttachment(clientB.id)).rowCount, 0);
  assert.equal((await readFile(clientB.id)).rowCount, 0);
  await query('UPDATE public.client_memberships SET assigned_coach_id = NULL WHERE id = $1', [clientA.membership]);
  assert.equal((await readAttachment(clientA.id)).rowCount, 0);
  assert.equal((await readFile(clientA.id)).rowCount, 0);
  await assert.rejects(addAttachment('later.pdf'), { code: '42501' });
});

test('an existing support conversation retains its participant-scoped messaging behavior', async () => {
  const { rows: [{ id }] } = await query(
    "INSERT INTO public.member_conversations(conversation_type, contact_id, title) VALUES ('support', $1, 'Existing support thread') RETURNING id",
    [clientA.contact]
  );
  await query(
    "INSERT INTO public.member_conversation_participants(conversation_id, user_id, participant_type, contact_id) VALUES ($1, $2, 'member', $3)",
    [id, clientA.id, clientA.contact]
  );

  assert.equal((await send(clientA.id, id, clientA.contact, 'Support message')).rowCount, 1);
  assert.equal((await thread(clientA.id, id)).rowCount, 1);
  assert.equal((await thread(clientB.id, id)).rowCount, 0);
  assert.equal((await inbox(clientA.id)).rowCount, 1);
});
