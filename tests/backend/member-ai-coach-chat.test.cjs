const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { after, afterEach, before, beforeEach, test } = require('node:test');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGHOST !== '127.0.0.1') throw new Error('Disposable local database required');

const db = new Client();
const query = (sql, params = []) => db.query(sql, params);
const value = async (sql, params) => Object.values((await query(sql, params)).rows[0])[0];
const readChat = 'SELECT public.get_my_ai_coach_chat() AS chat';
const program = 'local-ai-coach-test';
let member, other;

async function actor(user, sql, role = 'authenticated') {
  await query('SAVEPOINT ai_coach_actor');
  try {
    await query(`SET LOCAL ROLE ${role}`);
    await query("SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role',$2,true)",
      [user || '', role]);
    const result = await query(sql);
    await query('RESET ROLE');
    await query("SELECT set_config('request.jwt.claim.sub','',true),set_config('request.jwt.claim.role','',true)");
    await query('RELEASE SAVEPOINT ai_coach_actor');
    return result.rows[0];
  } catch (error) {
    await query('ROLLBACK TO SAVEPOINT ai_coach_actor');
    await query('RELEASE SAVEPOINT ai_coach_actor');
    throw error;
  }
}

async function enroll() {
  const user = randomUUID();
  await query('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,$2,now())', [user, `${user}@example.invalid`]);
  const contact = await value('SELECT contact_id FROM public.profiles WHERE user_id=$1', [user]);
  const journey = await value('INSERT INTO public.contact_journeys(contact_id,journey_key) VALUES($1,$2) RETURNING id', [contact, program]);
  const activation = await value(`INSERT INTO public.journey_enrollment_activations(
    contact_id,journey_id,program_code,program_name,amount_cents) VALUES($1,$2,$3,'Local fixture',100) RETURNING id`,
  [contact, journey, program]);
  await query('UPDATE public.client_access SET user_id=$1,needs_onboarding_claim=false WHERE contact_id=$2', [user, contact]);
  await query("UPDATE public.journey_enrollment_activations SET agreement_status='waived' WHERE id=$1", [activation]);
  const membership = await value('SELECT membership_id FROM public.client_access WHERE contact_id=$1', [contact]);
  await query(`INSERT INTO public.membership_entitlements(membership_id,entitlement_key,label)
    VALUES($1,'ai_advisor','Local fixture')`, [membership]);
  assert.equal((await actor(user, 'SELECT public.member_paid_access_allowed() AS paid')).paid, true);
  return { user, contact, membership };
}

async function seedQuestion(owner, client, question, date) {
  return value(`INSERT INTO public.coach_companion_requests(
    contact_id,membership_id,requested_by_user_id,question_type,question,handling_mode,status,final_answer,answered_by_type,created_at
  ) VALUES($1,$2,$3,'local-ai-coach-test',$4,'coach_review','resolved','Synthetic human reply','coach',$5)
  RETURNING id`, [client.contact, client.membership, owner.user, question, date]);
}

const chat = async user => (await actor(user, readChat)).chat;

before(() => db.connect());
after(() => db.end());
beforeEach(async () => {
  await query('BEGIN');
  // The production fixture holds payment activation. Satisfy only its payment prerequisite
  // for this synthetic program and preserve the actual paid-access and agreement checks.
  await query(`CREATE OR REPLACE FUNCTION private.enrollment_payment_satisfied(a public.journey_enrollment_activations)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS
    $$ SELECT a.program_code='local-ai-coach-test' AND a.amount_cents=100 $$`);
  await query("INSERT INTO public.program_catalog(program_code,name,program_type) VALUES($1,'Local fixture','membership')", [program]);
  await query("INSERT INTO public.journey_definitions(journey_key,name,audience) VALUES($1,'Local fixture','client')", [program]);
  await query(`INSERT INTO public.coach_companion_question_types(question_type,label,handling_mode,allow_personal_context)
    VALUES($1,'Local fixture','coach_review',false)`, [program]);
  member = await enroll();
  other = await enroll();
});
afterEach(() => query('ROLLBACK'));

test('AI Coach history requires both the requesting identity and the current member contact', async () => {
  const own = await seedQuestion(member, member, 'Own fixture question', '2026-12-01T12:00:00Z');
  const theirs = await seedQuestion(other, other, 'Other fixture question', '2026-12-01T13:00:00Z');
  await seedQuestion(other, member, 'Other account on this contact', '2026-12-01T14:00:00Z');
  await seedQuestion(member, other, 'Own account on a different contact', '2026-12-01T15:00:00Z');

  for (const [account, id, question] of [[member, own, 'Own fixture question'], [other, theirs, 'Other fixture question']]) {
    const result = await chat(account.user);
    assert.deepEqual(result.history.map(({ created_at, ...item }) => {
      assert.ok(Number.isFinite(Date.parse(created_at)));
      return item;
    }), [{ id, question }]);
  }
});

test('AI Coach keeps the most recent twenty own questions in chronological order', async () => {
  const expected = [];
  for (let hour = 0; hour < 21; hour++) {
    const date = new Date(Date.UTC(2026, 11, 1, hour));
    const id = await seedQuestion(member, member, `Fixture question ${hour}`, date);
    expected.push(id);
  }
  assert.deepEqual((await chat(member.user)).history.map(item => item.id), expected.slice(1));
});

test('AI Coach availability rejects anonymous, unauthorized, and inactive users', async () => {
  await assert.rejects(actor(null, readChat, 'anon'), { code: '42501' });
  await assert.rejects(actor(null, readChat, 'service_role'), { code: '42501' });
  await assert.rejects(chat(null), { code: '42501' });
  await query("UPDATE public.membership_entitlements SET status='inactive' WHERE membership_id=$1 AND entitlement_key='ai_advisor'", [member.membership]);
  await assert.rejects(chat(member.user), { code: '42501' });
  await query("UPDATE public.client_access SET status='inactive' WHERE contact_id=$1", [other.contact]);
  await assert.rejects(chat(other.user), { code: '42501' });
});

test('AI Coach fails closed for empty or unusable knowledge and for unbuilt generation', async () => {
  const unavailable = { available: false, status: 'knowledge_unavailable', history: [] };
  assert.deepEqual(await chat(member.user), unavailable);
  const source = await value(`INSERT INTO public.coach_companion_knowledge_sources(source_key,title,source_type,content_text)
    VALUES('local-ai-coach-source','Synthetic source','other','Synthetic text fixture') RETURNING id`);
  await query(`INSERT INTO public.coach_companion_knowledge_chunks(source_id,chunk_index,content)
    VALUES($1,0,'Synthetic text fixture')`, [source]);
  assert.deepEqual(await chat(member.user), unavailable);

  const vector = `[${Array(384).fill(0.5).join(',')}]`;
  await query('UPDATE public.coach_companion_knowledge_chunks SET embedding=$2 WHERE source_id=$1', [source, vector]);
  assert.deepEqual(await chat(member.user), unavailable);

  await query("UPDATE public.coach_companion_knowledge_sources SET status='approved' WHERE id=$1", [source]);
  assert.deepEqual(await chat(member.user), { ...unavailable, status: 'generation_unavailable' });
  await query('UPDATE public.coach_companion_knowledge_chunks SET active=false WHERE source_id=$1', [source]);
  assert.deepEqual(await chat(member.user), unavailable);

  assert.equal(await value('SELECT count(*)::int FROM public.coach_companion_requests'), 0);
  assert.equal(await value('SELECT count(*)::int FROM public.coach_companion_reviews'), 0);
  assert.equal(await value('SELECT count(*)::int FROM public.coach_companion_usage_events'), 0);
  assert.equal(await value("SELECT used_value FROM public.membership_entitlements WHERE membership_id=$1 AND entitlement_key='ai_advisor'", [member.membership]), 0);
});
