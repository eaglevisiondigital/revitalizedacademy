'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { after, afterEach, before, beforeEach, test } = require('node:test');
const { Client } = require('pg');
const baseline = require('../../supabase/baselines/2026-09-26/metadata.json');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE ||
    !['127.0.0.1', 'localhost', '/tmp'].includes(process.env.PGHOST)) {
  throw new Error('Disposable loopback database required');
}

const db = new Client();
const q = (sql, params = []) => db.query(sql, params);
const data = async (sql, params = []) => (await q(sql, params)).rows[0].result;
let actor;
let records;

async function asUser(id, sql, params = [], role = 'authenticated') {
  await q('savepoint assignment_actor');
  try {
    await q(`set local role ${role}`);
    await q(`select set_config('request.jwt.claim.sub',$1,true),
      set_config('request.jwt.claim.role',$2,true),
      set_config('request.jwt.claims',$3,true)`,
    [id || '', role, JSON.stringify({ sub: id, role })]);
    const result = await q(sql, params);
    await q('reset role');
    await q(`select set_config('request.jwt.claim.sub','',true),
      set_config('request.jwt.claim.role','',true),
      set_config('request.jwt.claims','',true)`);
    return result.rows;
  } catch (error) {
    await q('rollback to savepoint assignment_actor');
    throw error;
  } finally {
    await q('release savepoint assignment_actor');
  }
}

async function user(label, staffRole, { scope = 'assigned', status = 'active', onboarding = 'complete' } = {}) {
  const id = randomUUID();
  const email = `${id}@example.invalid`;
  await q('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, email]);
  if (staffRole) {
    await q(`insert into public.staff_access(user_id,role,display_name,status,contact_scope)
      values($1,$2,$3,$4,$5)`, [id, staffRole, label, status, scope]);
    await q('update public.staff_access set onboarding_status=$2 where user_id=$1', [id, onboarding]);
  }
  return { id, label, email };
}

async function contact(first, last) {
  return data(`insert into public.contacts(first_name,last_name,email,phone)
    values($1,$2,$3,'+12025550194') returning id as result`, [first, last, `${randomUUID()}@example.invalid`]);
}

async function manage(who, contactId) {
  return (await asUser(who.id, 'select public.staff_contact_assignments($1) as result', [contactId]))[0].result;
}

async function assign(who, contactId, role, assignee, previous) {
  return (await asUser(who.id, 'select public.staff_set_contact_assignment($1,$2,$3,$4) as result',
    [contactId, role, assignee?.id ?? null, previous?.id ?? null]))[0].result;
}

async function read(who, role, contactId = null, cursor = null) {
  return (await asUser(who.id, 'select public.my_contact_assignments($1,$2,$3,$4) as result',
    [role, contactId, cursor?.before_at ?? null, cursor?.before_id ?? null]))[0].result;
}

const claimNotice = async (who, assignmentId, dbRole = 'service_role') =>
  (await asUser(dbRole === 'service_role' ? null : who.id, 'select public.claim_contact_assignment_notice($1,$2) as result',
    [who.id, assignmentId], dbRole))[0].result;

const finishNotice = async (job, status, providerId = null, error = null, dbRole = 'service_role') =>
  (await asUser(null, 'select public.finish_contact_assignment_notice($1,$2,$3,$4,$5) as result',
    [job.id, job.attempt_count, status, providerId, error], dbRole))[0].result;

const picked = (list, who) => list.some(value => value.assignee_id === who.id);
const ids = result => result.items.map(item => item.id);

before(async () => {
  await db.connect();
  // The recovered baseline predates Advocate Office. Stub only its role/legacy
  // contracts in this disposable database so the candidate uses its real checks.
  await q(`alter table auth.users
      add column if not exists deleted_at timestamptz,
      add column if not exists is_anonymous boolean not null default false,
      add column if not exists banned_until timestamptz;
    create table if not exists private.affiliate_memberships (
      user_id uuid primary key
    );
    create or replace function private.affiliate_current_authority(p_user_id uuid)
    returns boolean language sql stable set search_path='' as $$
      select exists (select 1 from private.affiliate_memberships where user_id=p_user_id)
    $$;
    create or replace function private.affiliate_require_subject()
    returns uuid language plpgsql stable set search_path='' as $$
    begin
      if not private.affiliate_current_authority(auth.uid()) then
        raise exception 'Health Advocate access required' using errcode='42501';
      end if;
      return auth.uid();
    end
    $$;
    create table if not exists private.affiliate_lead_owners (
      contact_id uuid primary key, affiliate_user_id uuid, source_surface text not null,
      acquired_at timestamptz not null default now(), revision integer not null default 1
    );
    create table if not exists private.affiliate_manual_assignment_history (
      contact_id uuid not null, affiliate_user_id uuid not null, assigned_by uuid not null,
      assigned_at timestamptz not null default now()
    );
    create table if not exists private.affiliate_lead_notes (
      id uuid primary key default gen_random_uuid(), contact_id uuid not null, author_user_id uuid not null,
      body text not null, created_at timestamptz not null default now()
    );
    create table if not exists private.affiliate_task_links (
      task_id uuid primary key, contact_id uuid not null, created_by uuid not null
    );`);
  for (const entry of baseline.permission_catalog) {
    await q(`insert into public.staff_permission_catalog(permission_key,label,category,description,sensitive,sort_order,active)
      values($1,$2,$3,$4,$5,$6,$7) on conflict do nothing`,
    [entry.permission_key, entry.label, entry.category, entry.description, entry.sensitive, entry.sort_order, entry.active]);
  }
  for (const entry of baseline.permission_defaults) {
    await q(`insert into public.staff_role_permission_defaults(role,permission_key,allowed)
      values($1,$2,$3) on conflict do nothing`, [entry.role, entry.permission_key, entry.allowed]);
  }
});

after(() => db.end());

beforeEach(async () => {
  await q('begin');
  actor = {
    owner: await user('Synthetic Founder', 'owner', { scope: 'all' }),
    staff: await user('Synthetic Staff', 'support', { scope: 'all' }),
    limitedStaff: await user('Synthetic Scoped Staff', 'support'),
    readOnlyStaff: await user('Synthetic Read-only Staff', 'financial', { scope: 'all' }),
    member: await user('Synthetic Member'),
    advocate: await user('Synthetic Advocate'),
    otherAdvocate: await user('Synthetic Second Advocate'),
    coach: await user('Synthetic Coach', 'coach'),
    otherCoach: await user('Synthetic Second Coach', 'coach'),
    dual: await user('Synthetic Dual-role Staff', 'coach'),
    legacyAdvocate: await user('Synthetic Advocate-only Staff Bridge', 'coach'),
    inactive: await user('Synthetic Inactive Coach', 'coach', { status: 'inactive' }),
    pending: await user('Synthetic Pending Coach', 'coach', { onboarding: 'pending' }),
  };
  for (const who of [actor.advocate, actor.otherAdvocate, actor.dual, actor.legacyAdvocate]) {
    await q('insert into private.affiliate_memberships(user_id) values($1)', [who.id]);
    await q(`insert into public.referral_profiles(contact_id,user_id,referral_code,display_name)
      select contact_id,user_id,$2,$3 from public.profiles where user_id=$1`,
    [who.id, `RVA-${who.id.slice(0, 10).replace('-', '').toUpperCase()}`, who.label]);
  }
  await q(`insert into public.staff_invitations(email,display_name,role,status,auth_user_id,invited_by,metadata)
    values($1,$2,'coach','accepted',$3,$4,'{"access_mode":"advocate"}')`,
  [actor.legacyAdvocate.email, actor.legacyAdvocate.label, actor.legacyAdvocate.id, actor.owner.id]);
  records = {
    separate: await contact('Synthetic', 'Separate Assignments'),
    both: await contact('Synthetic', 'Both Slots'),
    unrelated: await contact('Synthetic', 'Unrelated'),
  };
});

afterEach(() => q('rollback'));

test('the pickers return only active eligible accounts for their respective roles', async () => {
  const initial = await manage(actor.owner, records.separate);
  assert.equal(initial.can_manage, true);
  assert.equal(initial.advocate, null);
  assert.equal(initial.coach, null);
  assert(picked(initial.advocate_options, actor.advocate));
  assert(picked(initial.advocate_options, actor.dual));
  assert(picked(initial.advocate_options, actor.legacyAdvocate));
  assert(picked(initial.coach_options, actor.coach));
  assert(picked(initial.coach_options, actor.dual));
  assert(!picked(initial.advocate_options, actor.coach));
  assert(!picked(initial.coach_options, actor.advocate));
  assert(!picked(initial.coach_options, actor.legacyAdvocate));
  for (const who of [actor.member, actor.inactive, actor.pending]) {
    assert(!picked(initial.advocate_options, who));
    assert(!picked(initial.coach_options, who));
  }
});

test('Founder and authorized staff independently assign, read, and clear each role with actor metadata', async () => {
  await assign(actor.owner, records.separate, 'advocate', actor.advocate);
  const { notice_assignment_id: notice, ...assigned } = await assign(actor.staff, records.separate, 'coach', actor.coach);
  assert.equal(assigned.coach.notice_assignment_id, notice);
  assert.deepEqual(await manage(actor.staff, records.separate), assigned);
  assert.equal(assigned.advocate.assignee_id, actor.advocate.id);
  assert.equal(assigned.advocate.assigned_by, actor.owner.id);
  assert(Number.isFinite(Date.parse(assigned.advocate.assigned_at)));
  assert.equal(assigned.coach.assignee_id, actor.coach.id);
  assert.equal(assigned.coach.assigned_by, actor.staff.id);
  assert(Number.isFinite(Date.parse(assigned.coach.assigned_at)));

  const coachOnly = await assign(actor.owner, records.separate, 'advocate', null, actor.advocate);
  assert.equal(coachOnly.advocate, null);
  const { notice_assignment_id, ...coach } = assigned.coach;
  assert.deepEqual(coachOnly.coach, coach);
  const neither = await assign(actor.owner, records.separate, 'coach', null, actor.coach);
  assert.equal(neither.advocate, null);
  assert.equal(neither.coach, null);
});

test('an account holding both roles can occupy both slots and sees a single record in each workspace', async () => {
  await assign(actor.owner, records.both, 'advocate', actor.dual);
  await assign(actor.owner, records.both, 'coach', actor.dual);
  for (const role of ['advocate', 'coach']) {
    const result = await read(actor.dual, role);
    assert.deepEqual(ids(result), [records.both]);
    assert.equal(result.items[0].advocate.assignee_id, actor.dual.id);
    assert.equal(result.items[0].coach.assignee_id, actor.dual.id);
  }
});

test('an explicit Coach role tag qualifies an Advocate-only staff bridge for both slots', async () => {
  const who = actor.legacyAdvocate;
  const beforeTag = await manage(actor.owner, records.both);
  assert(picked(beforeTag.advocate_options, who));
  assert(!picked(beforeTag.coach_options, who));

  await q(`insert into public.contact_tags(contact_id,tag)
    select contact_id,'coach' from public.profiles where user_id=$1`, [who.id]);
  const afterTag = await manage(actor.owner, records.both);
  assert(picked(afterTag.advocate_options, who));
  assert(picked(afterTag.coach_options, who));
  await assign(actor.owner, records.both, 'advocate', who);
  await assign(actor.owner, records.both, 'coach', who);
  assert.deepEqual(ids(await read(who, 'advocate')), [records.both]);
  assert.deepEqual(ids(await read(who, 'coach')), [records.both]);
});

test('assignment list and detail are limited to the assignee and the selected role', async () => {
  await assign(actor.owner, records.separate, 'advocate', actor.advocate);
  await assign(actor.owner, records.separate, 'coach', actor.coach);
  await assign(actor.owner, records.both, 'advocate', actor.dual);

  assert.deepEqual(ids(await read(actor.advocate, 'advocate')), [records.separate]);
  assert.deepEqual(ids(await read(actor.coach, 'coach')), [records.separate]);
  assert.deepEqual(ids(await read(actor.otherAdvocate, 'advocate')), []);
  assert.deepEqual(ids(await read(actor.otherCoach, 'coach')), []);
  assert.deepEqual(ids(await read(actor.dual, 'coach')), []);

  const detail = (await read(actor.advocate, 'advocate', records.separate)).items[0];
  assert.equal(detail.first_name, 'Synthetic');
  assert.equal(detail.last_name, 'Separate Assignments');
  assert.match(detail.email, /@example\.invalid$/);
  assert.equal(detail.phone, '+12025550194');
  const advocateRecord = await manage(actor.advocate, records.separate);
  assert.equal(advocateRecord.can_manage, false);
  assert.equal('assigned_by' in advocateRecord.advocate, false);
  assert.deepEqual(advocateRecord.advocate_options, []);
  await assert.rejects(read(actor.otherAdvocate, 'advocate', records.separate), { code: '42501' });
  await assert.rejects(read(actor.otherCoach, 'coach', records.separate), { code: '42501' });
  await assert.rejects(read(actor.advocate, 'advocate', records.unrelated), { code: '42501' });
  await assert.rejects(read(actor.member, 'advocate'), { code: '42501' });

  assert.deepEqual(await asUser(actor.advocate.id, 'select id from public.contacts where id=$1', [records.separate]), []);
  assert.deepEqual(await asUser(actor.coach.id, 'select id from public.contacts where id=$1', [records.unrelated]), []);
});

test('reassignment transfers visibility while a stale writer cannot overwrite either slot', async () => {
  await assign(actor.owner, records.separate, 'advocate', actor.advocate);
  await assign(actor.owner, records.separate, 'coach', actor.coach);
  await assign(actor.staff, records.separate, 'advocate', actor.otherAdvocate, actor.advocate);
  await assign(actor.staff, records.separate, 'coach', actor.otherCoach, actor.coach);

  for (const [role, old, current] of [
    ['advocate', actor.advocate, actor.otherAdvocate],
    ['coach', actor.coach, actor.otherCoach],
  ]) {
    assert.deepEqual(ids(await read(old, role)), []);
    assert.deepEqual(ids(await read(current, role)), [records.separate]);
    await assert.rejects(read(old, role, records.separate), { code: '42501' });
    await assert.rejects(assign(actor.owner, records.separate, role, null, old), { code: '40001' });
  }
  const current = await manage(actor.owner, records.separate);
  assert.equal(current.advocate.assignee_id, actor.otherAdvocate.id);
  assert.equal(current.coach.assignee_id, actor.otherCoach.id);
});

test('out-of-scope staff, read-only staff, assignees, and anonymous callers cannot assign', async () => {
  await assign(actor.owner, records.separate, 'advocate', actor.advocate);
  for (const who of [actor.limitedStaff, actor.readOnlyStaff, actor.advocate, actor.member]) {
    await assert.rejects(assign(who, records.separate, 'coach', actor.coach), { code: '42501' });
  }
  await assert.rejects(asUser(null, 'select public.my_contact_assignments($1)', ['coach'], 'anon'), { code: '42501' });
  await assert.rejects(asUser(null, 'select public.staff_set_contact_assignment($1,$2,$3,$4)',
    [records.separate, 'coach', actor.coach.id, null], 'anon'), { code: '42501' });
  assert.equal((await manage(actor.owner, records.separate)).coach, null);
});

test('wrong-role or unavailable accounts cannot be set through direct assignment calls', async () => {
  for (const [role, who] of [
    ['advocate', actor.coach],
    ['coach', actor.advocate],
    ['coach', actor.legacyAdvocate],
    ['coach', actor.inactive],
    ['coach', actor.pending],
    ['coach', actor.member],
  ]) {
    await assert.rejects(assign(actor.owner, records.separate, role, who), { code: '22023' });
  }
  await assert.rejects(assign(actor.owner, records.separate, 'owner', actor.coach), { code: '22023' });
  const current = await manage(actor.owner, records.separate);
  assert.equal(current.advocate, null);
  assert.equal(current.coach, null);
});

test('revoked role authority removes workspace access even while an assignment is retained', async () => {
  await assign(actor.owner, records.both, 'advocate', actor.dual);
  await assign(actor.owner, records.both, 'coach', actor.dual);
  await q('delete from private.affiliate_memberships where user_id=$1', [actor.dual.id]);
  await assert.rejects(read(actor.dual, 'advocate', records.both), { code: '42501' });
  assert.deepEqual(ids(await read(actor.dual, 'coach')), [records.both]);

  await q("update public.staff_access set status='inactive' where user_id=$1", [actor.dual.id]);
  await assert.rejects(read(actor.dual, 'coach', records.both), { code: '42501' });
  assert.equal((await manage(actor.owner, records.both)).coach.assignee_id, actor.dual.id);
});

test('role transitions keep attributed history and queue one contact-named email per new assignment', async () => {
  await assign(actor.owner, records.separate, 'advocate', actor.advocate);
  await assign(actor.owner, records.separate, 'coach', actor.coach);
  await assign(actor.owner, records.separate, 'coach', actor.coach, actor.coach);

  async function deliveries() {
    return (await q(`select n.user_id,n.title,d.body,d.recipient,d.channel,d.status
      from public.member_notifications n
      join private.contact_assignment_history h on h.id=n.source_id
      join public.notification_delivery_jobs d on d.notification_id=n.id
      where n.source_type='contact_role_assignment' and n.notification_type='contact_role_assigned'
        and h.contact_id=$1`, [records.separate])).rows;
  }

  function assertQueuedNotice(rows, who, role) {
    const notice = rows.find(row => row.user_id === who.id);
    assert(notice, `Missing ${role} notice`);
    assert.equal(notice.recipient, who.email);
    assert.equal(notice.channel, 'email');
    assert.equal(notice.status, 'queued');
    assert.equal(notice.title, `New ${role} contact assignment`);
    assert.match(notice.body, /Synthetic Separate Assignments/);
  }

  const initial = await deliveries();
  assert.equal(initial.length, 2);
  assertQueuedNotice(initial, actor.advocate, 'Health Advocate');
  assertQueuedNotice(initial, actor.coach, 'Coach');

  await assign(actor.staff, records.separate, 'advocate', actor.otherAdvocate, actor.advocate);
  const reassigned = await deliveries();
  assert.equal(reassigned.length, 3);
  assertQueuedNotice(reassigned, actor.otherAdvocate, 'Health Advocate');
  const superseded = reassigned.find(row => row.user_id === actor.advocate.id);
  assert.equal(superseded.status, 'cancelled');
  assert.doesNotMatch(superseded.body, /Synthetic Separate Assignments/);

  await assign(actor.staff, records.separate, 'advocate', null, actor.otherAdvocate);
  assert.equal((await deliveries()).length, 3);

  const history = (await q(`select role,assignee_id,previous_assignee_id,assigned_by,assigned_at,ended_at
    from private.contact_assignment_history where contact_id=$1`, [records.separate])).rows;
  assert.equal(history.length, 4);
  for (const [role, id, previous, author, ended] of [
    ['advocate', actor.advocate.id, null, actor.owner.id, true],
    ['coach', actor.coach.id, null, actor.owner.id, false],
    ['advocate', actor.otherAdvocate.id, actor.advocate.id, actor.staff.id, true],
    ['advocate', null, actor.otherAdvocate.id, actor.staff.id, false],
  ]) {
    const event = history.find(row => row.role === role && row.assignee_id === id);
    assert(event, `Missing ${role} assignment history event`);
    assert.equal(event.previous_assignee_id, previous);
    assert.equal(event.assigned_by, author);
    assert(event.assigned_at instanceof Date);
    assert.equal(event.ended_at instanceof Date, ended);
  }

  await assert.rejects(asUser(actor.advocate.id, 'select * from private.contact_assignment_history'), { code: '42501' });
  await assert.rejects(asUser(actor.coach.id, 'select * from private.contact_assignment_history'), { code: '42501' });
});

test('assignment email and in-app notice rows do not expose unrelated contacts through legacy staff grants', async () => {
  await assign(actor.owner, records.separate, 'coach', actor.coach);
  await assign(actor.owner, records.both, 'coach', actor.otherCoach);
  const notices = `select user_id,body from public.member_notifications where source_type='contact_role_assignment'`;
  const jobs = `select recipient,body from public.notification_delivery_jobs where subject='New Coach contact assignment'`;

  for (const who of [actor.coach, actor.otherCoach]) {
    const visibleNotices = await asUser(who.id, notices);
    assert.deepEqual(visibleNotices.map(row => row.user_id), [who.id]);
    const visibleJobs = await asUser(who.id, jobs);
    assert(visibleJobs.every(row => row.recipient === who.email));
  }
  assert.deepEqual(await asUser(actor.legacyAdvocate.id, notices), []);
  assert.deepEqual(await asUser(actor.legacyAdvocate.id, jobs), []);
});

test('only the original authorized assigner and the delivery service can claim a notice', async () => {
  const assigned = await assign(actor.staff, records.separate, 'coach', actor.coach);
  const noticeId = assigned.notice_assignment_id;
  assert.match(noticeId, /^[a-f0-9-]{36}$/);
  assert.equal((await manage(actor.staff, records.separate)).coach.notice_assignment_id, noticeId);
  assert.equal((await manage(actor.owner, records.separate)).coach.notice_assignment_id, undefined);
  assert.equal((await manage(actor.coach, records.separate)).coach.notice_assignment_id, undefined);
  assert.equal((await assign(actor.staff, records.separate, 'coach', actor.coach)).notice_assignment_id, noticeId);
  assert.equal((await assign(actor.owner, records.separate, 'coach', actor.coach)).notice_assignment_id, null);

  await assert.rejects(claimNotice(actor.staff, noticeId, 'authenticated'), { code: '42501' });
  assert.deepEqual(await claimNotice(actor.owner, noticeId), { status: 'unavailable' });
  assert.deepEqual(await claimNotice(actor.coach, noticeId), { status: 'unavailable' });
  await q("update public.staff_access set status='inactive' where user_id=$1", [actor.staff.id]);
  assert.deepEqual(await claimNotice(actor.staff, noticeId), { status: 'unavailable' });
  await q("update public.staff_access set status='active' where user_id=$1", [actor.staff.id]);

  const claim = await claimNotice(actor.staff, noticeId);
  assert.equal(claim.status, 'send');
  assert.equal(claim.job.attempt_count, 1);
  assert.equal(claim.job.recipient, actor.coach.email);
  assert.equal(claim.job.subject, 'New Coach contact assignment');
  assert.match(claim.job.body, /Synthetic Separate Assignments/);
  assert.deepEqual(await claimNotice(actor.staff, noticeId), { status: 'processing' });
  await assert.rejects(finishNotice(claim.job, 'sent', 'forged', null, 'authenticated'), { code: '42501' });
});

test('notice retries reuse the job identity and a provider receipt is required to finish the latest attempt', async () => {
  const assigned = await assign(actor.owner, records.separate, 'advocate', actor.advocate);
  const noticeId = assigned.notice_assignment_id;
  const first = (await claimNotice(actor.owner, noticeId)).job;
  await assert.rejects(finishNotice(first, 'sent'), { code: '22023' });
  assert.deepEqual(await finishNotice(first, 'failed', null, 'Synthetic provider failure'), { status: 'failed' });
  assert.equal((await manage(actor.owner, records.separate)).advocate.notice_assignment_id, noticeId);

  const next = (await claimNotice(actor.owner, noticeId)).job;
  assert.equal(next.id, first.id);
  assert.equal(next.attempt_count, first.attempt_count + 1);
  assert.deepEqual(await finishNotice(first, 'sent', 'stale-test-receipt'), { status: 'unavailable' });
  assert.deepEqual(await claimNotice(actor.owner, noticeId), { status: 'processing' });
  assert.deepEqual(await finishNotice(next, 'sent', 'synthetic-provider-receipt'), { status: 'sent' });
  assert.deepEqual(await claimNotice(actor.owner, noticeId), { status: 'sent' });
  assert.deepEqual(await finishNotice(next, 'failed'), { status: 'unavailable' });
  assert.equal((await manage(actor.owner, records.separate)).advocate.notice_assignment_id, undefined);

  const saved = (await q(`select status,provider_message_id,sent_at,attempt_count
    from public.notification_delivery_jobs where id=$1`, [next.id])).rows[0];
  assert.equal(saved.status, 'sent');
  assert.equal(saved.provider_message_id, 'synthetic-provider-receipt');
  assert(saved.sent_at instanceof Date);
  assert.equal(saved.attempt_count, 2);
});

test('superseded and expired uncertain assignment notices cannot be claimed', async () => {
  const initial = await assign(actor.owner, records.separate, 'coach', actor.coach);
  const replacement = await assign(actor.owner, records.separate, 'coach', actor.otherCoach, actor.coach);
  assert.deepEqual(await claimNotice(actor.owner, initial.notice_assignment_id), { status: 'unavailable' });

  const job = (await claimNotice(actor.owner, replacement.notice_assignment_id)).job;
  assert.equal(job.recipient, actor.otherCoach.email);
  await q(`update public.notification_delivery_jobs set created_at=now()-interval '24 hours',
    last_attempt_at=now()-interval '10 minutes' where id=$1`, [job.id]);
  assert.deepEqual(await claimNotice(actor.owner, replacement.notice_assignment_id), { status: 'unavailable' });
  assert.equal((await manage(actor.owner, records.separate)).coach.notice_assignment_id, undefined);
});

test('existing primary Coach and Office ownership appear until an explicit change or clear', async () => {
  await q(`insert into private.affiliate_lead_owners(contact_id,affiliate_user_id,source_surface)
    values($1,$2,'manual')`, [records.separate, actor.advocate.id]);
  await q(`insert into private.affiliate_manual_assignment_history(contact_id,affiliate_user_id,assigned_by)
    values($1,$2,$3)`, [records.separate, actor.advocate.id, actor.staff.id]);
  await q(`insert into public.client_coach_assignments(contact_id,coach_user_id,assigned_by)
    values($1,$2,$3)`, [records.separate, actor.coach.id, actor.owner.id]);
  for (const [who, dueAt, status] of [
    [actor.advocate, '2026-12-08T15:00:00Z', 'open'],
    [actor.advocate, '2026-12-07T15:00:00Z', 'completed'],
    [actor.otherAdvocate, '2026-12-06T15:00:00Z', 'open'],
  ]) {
    const taskId = await data(`insert into public.follow_up_tasks(contact_id,assigned_to,created_by,title,due_at,status)
      values($1,$2,$2,'Synthetic Office follow-up',$3,$4) returning id as result`,
    [records.separate, who.id, dueAt, status]);
    await q(`insert into private.affiliate_task_links(task_id,contact_id,created_by)
      values($1,$2,$3)`, [taskId, records.separate, who.id]);
  }

  const legacy = await manage(actor.owner, records.separate);
  assert.equal(legacy.advocate.assignee_id, actor.advocate.id);
  assert.equal(legacy.advocate.assigned_by, actor.staff.id);
  assert.equal(legacy.coach.assignee_id, actor.coach.id);
  const legacyOffice = await read(actor.advocate, 'advocate', records.separate);
  assert.deepEqual(ids(legacyOffice), [records.separate]);
  assert.equal(legacyOffice.items[0].legacy_access, true);
  assert.equal(legacyOffice.items[0].source_surface, 'manual');
  assert.equal(new Date(legacyOffice.items[0].next_follow_up_at).toISOString(), '2026-12-08T15:00:00.000Z');
  assert.equal('assigned_by' in legacyOffice.items[0].advocate, false);
  assert.deepEqual(ids(await read(actor.coach, 'coach')), [records.separate]);
  const contactRows = who => asUser(who.id, 'select id from public.contacts where id=$1', [records.separate]);
  assert.deepEqual(await contactRows(actor.coach), [{ id: records.separate }]);

  await assign(actor.owner, records.separate, 'advocate', null, actor.advocate);
  const changed = await assign(actor.owner, records.separate, 'coach', actor.otherCoach, actor.coach);
  assert.equal(changed.advocate, null);
  assert.equal(changed.coach.assignee_id, actor.otherCoach.id);
  assert.deepEqual(ids(await read(actor.advocate, 'advocate')), []);
  assert.deepEqual(ids(await read(actor.coach, 'coach')), []);
  assert.deepEqual(ids(await read(actor.otherCoach, 'coach')), [records.separate]);
  assert.deepEqual(await contactRows(actor.coach), []);
  await assert.rejects(manage(actor.coach, records.separate), { code: '42501' });
  assert.deepEqual(await contactRows(actor.otherCoach), []);
  assert.equal((await manage(actor.otherCoach, records.separate)).can_manage, false);
  await q('update public.contacts set assigned_to=$2 where id=$1', [records.separate, actor.coach.id]);
  assert.deepEqual(await contactRows(actor.coach), [{ id: records.separate }]);
  const ownership = (await q('select affiliate_user_id,revision from private.affiliate_lead_owners where contact_id=$1',
    [records.separate])).rows;
  assert.deepEqual(ownership, [{ affiliate_user_id: null, revision: 2 }]);
});

test('a scoped staff member can hand off a legacy Coach slot without keeping the authority it granted', async () => {
  await q(`insert into public.client_coach_assignments(contact_id,coach_user_id,assigned_by)
    values($1,$2,$3)`, [records.separate, actor.coach.id, actor.owner.id]);
  assert.equal((await manage(actor.coach, records.separate)).can_manage, true);

  const handedOff = await assign(actor.coach, records.separate, 'coach', actor.otherCoach, actor.coach);
  assert.equal(handedOff.can_manage, false);
  assert.deepEqual(handedOff.coach_options, []);
  assert.equal(handedOff.coach.assignee_id, actor.otherCoach.id);
  assert.equal((await manage(actor.owner, records.separate)).coach.assigned_by, actor.coach.id);
  await assert.rejects(manage(actor.coach, records.separate), { code: '42501' });
  const delivery = await claimNotice(actor.coach, handedOff.notice_assignment_id);
  assert.equal(delivery.status, 'send');
  assert.equal(delivery.job.recipient, actor.otherCoach.email);
});

test('Advocate Office notes expose scoped authored follow-up history and preserve pagination', async () => {
  await assign(actor.owner, records.separate, 'advocate', actor.advocate);
  const noteBodies = ['Synthetic first follow-up', 'Synthetic second follow-up'];
  for (const body of noteBodies) {
    await q('insert into private.affiliate_lead_notes(contact_id,author_user_id,body) values($1,$2,$3)',
      [records.separate, actor.advocate.id, body]);
  }
  await q(`insert into private.affiliate_lead_notes(contact_id,author_user_id,body) values
      ($1,$3,'Synthetic private note by a different Advocate'),
      ($2,$4,'Synthetic note on another contact')`,
  [records.separate, records.unrelated, actor.otherAdvocate.id, actor.advocate.id]);

  async function notes(who, contactId, cursor = null) {
    return (await asUser(who.id, 'select public.my_contact_assignment_notes($1,$2,1) as result',
      [contactId, cursor]))[0].result;
  }

  const first = await notes(actor.advocate, records.separate);
  assert.equal(first.items.length, 1);
  assert.equal(first.next, first.items[0].id);
  const last = await notes(actor.advocate, records.separate, first.next);
  assert.equal(last.items.length, 1);
  assert.equal(last.next, null);
  assert.deepEqual([...first.items, ...last.items].map(note => note.body).sort(), noteBodies);
  await assert.rejects(notes(actor.advocate, records.unrelated), { code: '42501' });
  await assert.rejects(notes(actor.otherAdvocate, records.separate), { code: '42501' });
});
