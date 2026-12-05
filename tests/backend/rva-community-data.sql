-- Run only against the disposable rva-community-platform.sql fixture.
\set QUIET 1
\o /dev/null
begin;
\set staff '00000000-0000-0000-0000-000000000001'
\set coach '00000000-0000-0000-0000-000000000002'
\set advocate '00000000-0000-0000-0000-000000000003'
\set client_a '00000000-0000-0000-0000-000000000004'
\set client_b '00000000-0000-0000-0000-000000000005'
\set family '00000000-0000-0000-0000-000000000006'
\set request_id '00000000-0000-0000-0000-000000000900'

create function pg_temp.verify(p_condition boolean, p_label text) returns void
language plpgsql as $$
begin
  if p_condition is not true then
    raise exception 'C2 assertion failed: %', p_label;
  end if;
  raise notice 'C2 PASS %', p_label;
end;
$$;

create function pg_temp.expect_error(p_query text, p_code text, p_message text, p_label text) returns void
language plpgsql as $$
begin
  begin
    execute p_query;
  exception when others then
    if sqlstate <> p_code or (p_message is not null and sqlerrm <> p_message) then
      raise exception 'C2 assertion failed: %, received % %', p_label, sqlstate, sqlerrm;
    end if;
    raise notice 'C2 PASS %', p_label;
    return;
  end;
  raise exception 'C2 assertion failed: %, query succeeded', p_label;
end;
$$;

select pg_temp.verify(
  (select count(*) = 14 and bool_and(relrowsecurity)
    from pg_class join pg_namespace n on n.oid = relnamespace
    where n.nspname = 'public' and relkind = 'r' and starts_with(relname, 'rva_community_')),
  'all 14 foundation tables enforce RLS');
select pg_temp.verify(
  (select count(*) = 20 and bool_and(not prosecdef)
    from pg_proc join pg_namespace n on n.oid = pronamespace
    where n.nspname = 'public' and starts_with(proname, 'community_')),
  'all 20 exposed foundation RPCs are security invoker');
select pg_temp.verify(not has_function_privilege(
  'authenticated', 'private.rva_community_care_role(uuid,uuid)', 'execute'),
  'authenticated role cannot probe the internal care-scope helper');
select pg_temp.verify(
  not has_column_privilege('authenticated', 'public.rva_community_messages', 'sequence', 'select')
  and not has_column_privilege('authenticated', 'public.rva_community_messages', 'request_id', 'select'),
  'raw reads do not expose internal retry IDs or cross-thread message sequence');

set local role anon;
select pg_temp.expect_error('select public.community_list_threads()', '42501', null,
  'anonymous callers cannot invoke Community RPCs');
select pg_temp.expect_error('select * from public.rva_community_messages', '42501', null,
  'anonymous callers cannot read the underlying message table');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', :'staff', true) as actor \gset
select pg_temp.verify(public.community_viewer_role() = 'staff', 'active owner resolves as staff');
select public.community_set_advocate_assignment(:'client_a', :'advocate', true);
select public.community_open_care(:'client_a') as staff_thread \gset
select pg_temp.expect_error(format('select public.community_send(%L, %L, %L)',
  :'staff_thread', 'Terms are required', :'request_id'), 'P0001', 'Accept the Community terms before posting.',
  'care message cannot bypass terms');

select set_config('request.jwt.claim.sub', :'coach', true) as actor \gset
select pg_temp.verify(public.community_viewer_role() = 'coach', 'cleared active coach resolves separately');
select public.community_open_care(:'client_a') as coach_thread \gset
select pg_temp.expect_error(format('select public.community_open_care(%L)', :'client_b'), '42501', null,
  'coach cannot open care for an unassigned client');
select pg_temp.expect_error(format('select public.community_set_advocate_assignment(%L, %L, true)',
  :'client_a', :'advocate'), '42501', null, 'coach cannot modify Health Advocate assignments');

select set_config('request.jwt.claim.sub', :'advocate', true) as actor \gset
select pg_temp.verify(public.community_viewer_role() = 'health_advocate', 'explicitly assigned active staff resolves as Health Advocate');
select public.community_open_care(:'client_a') as advocate_thread \gset
select pg_temp.expect_error(format('select public.community_open_care(%L)', :'client_b'), '42501', null,
  'Health Advocate cannot open another client without assignment or staff scope');

select set_config('request.jwt.claim.sub', :'client_a', true) as actor \gset
select pg_temp.verify(
  (select array_agg(role order by role) = array['coach', 'health_advocate', 'staff'] from public.community_care_recipients()),
  'client sees exactly their three eligible care roles');
select pg_temp.verify(public.community_open_care(:'coach') = :'coach_thread'::uuid,
  'client and coach open one idempotent two-party thread');
select pg_temp.verify(public.community_open_care(:'advocate') = :'advocate_thread'::uuid,
  'client and Health Advocate open one idempotent two-party thread');
select pg_temp.verify(public.community_open_care(:'staff') = :'staff_thread'::uuid,
  'client and staff open one idempotent two-party thread');
select pg_temp.expect_error(format(
  'insert into public.rva_community_participants(conversation_id,user_id) values(%L,%L)', :'staff_thread', :'client_b'
), '42501', null, 'participants cannot directly add another user');
select pg_temp.expect_error(format(
  'insert into public.rva_community_messages(conversation_id,sender_id,body,request_id) values(%L,%L,%L,%L)',
  :'staff_thread', :'staff', 'spoofed sender', :'request_id'
), '42501', null, 'direct writes cannot bypass the verified sender RPC');

reset role;
insert into public.rva_community_terms_acceptances(user_id, version)
values (:'staff', '2026-11-30'), (:'coach', '2026-11-30'), (:'advocate', '2026-11-30'),
       (:'client_a', '2026-11-30'), (:'family', '2026-11-30');

set local role authenticated;
select set_config('request.jwt.claim.sub', :'staff', true) as actor \gset
select pg_temp.expect_error(format('select public.community_send(%L, %L, %L)', :'staff_thread', 'Filter pending', :'request_id'),
  'P0001', 'Please revise your message to meet the Community rules.', 'foundation fails closed before the C5 filter exists');
reset role;

-- Transaction-local deterministic filter for exercising C2's send pipeline
-- independently from the C5 migration. Test teardown restores the real hook.
create or replace function private.rva_community_content_allowed(p_body text) returns boolean
language sql immutable set search_path = pg_catalog as $$
  select p_body <> 'Blocked test text';
$$;

set local role authenticated;
select set_config('request.jwt.claim.sub', :'staff', true) as actor \gset
select pg_temp.expect_error(format('select public.community_send(%L, %L, %L)', :'staff_thread', 'Blocked test text', :'request_id'),
  'P0001', 'Please revise your message to meet the Community rules.', 'send enforces the filtering hook before insert');
select public.community_send(:'staff_thread', 'Synthetic staff message', :'request_id') as m1 \gset
select pg_temp.verify(public.community_send(:'staff_thread', 'Synthetic staff message', :'request_id') = :'m1'::uuid,
  'an exact retry returns the same message');
select pg_temp.expect_error(format('select public.community_send(%L, %L, %L)', :'staff_thread', 'Changed body', :'request_id'),
  '22023', 'This request has already been used.', 'request replay cannot change the body');
select public.community_send(:'staff_thread', 'Newest staff message', gen_random_uuid()) as m2 \gset
select pg_temp.verify((select count(*) = 2 from public.rva_community_messages where conversation_id = :'staff_thread'),
  'duplicate request produced no extra message row');

select set_config('request.jwt.claim.sub', :'client_a', true) as actor \gset
select pg_temp.verify((select unread_count = 2 and last_message = 'Newest staff message'
  from public.community_list_threads() where id = :'staff_thread'), 'unread count and preview use only visible messages');
select pg_temp.verify((select id = :'m1'::uuid from public.community_list_messages(:'staff_thread', :'m2', 1)),
  'message pagination is scoped to a visible cursor');
select pg_temp.expect_error(format('select public.community_list_messages(%L,%L)', :'coach_thread', :'m2'),
  '42501', 'This message is unavailable.', 'message cursor cannot be reused across threads');
select public.community_mark_read(:'staff_thread', :'m2');
select public.community_mark_read(:'staff_thread', :'m1');
select pg_temp.verify((select unread_count = 0 from public.community_list_threads() where id = :'staff_thread'),
  'mark-read is monotonic when a stale client submits an older cursor');
select public.community_send(:'staff_thread', 'Synthetic client answer', gen_random_uuid()) as reply \gset
select public.community_send(:'coach_thread', 'Synthetic coach thread body', gen_random_uuid()) as coach_message \gset
select public.community_send(:'advocate_thread', 'Synthetic Health Advocate thread body', gen_random_uuid()) as advocate_message \gset

select public.community_open_household() as household_a \gset
select public.community_send(:'household_a', 'Synthetic household A', gen_random_uuid()) as household_message_a \gset

select set_config('request.jwt.claim.sub', :'family', true) as actor \gset
select pg_temp.verify(public.community_open_household() = :'household_a'::uuid, 'second eligible family account resolves the same household');
select pg_temp.verify((select count(*) = 1 from public.rva_community_messages where id = :'household_message_a'),
  'a current household member can read the family message row');
select pg_temp.verify((select count(*) = 0 from public.rva_community_messages where id = :'m1'),
  'family relationship alone cannot read a care thread');

select set_config('request.jwt.claim.sub', :'client_b', true) as actor \gset
select pg_temp.verify((select count(*) = 0 from public.rva_community_messages where id in (:'m1', :'coach_message', :'advocate_message')),
  'an unrelated client cannot read non-participant care messages');
select pg_temp.verify((select count(*) = 0 from public.rva_community_household_spaces where conversation_id = :'household_a')
  and (select count(*) = 0 from public.rva_community_messages where id = :'household_message_a'),
  'an unrelated client cannot read a household space or its message');
select public.community_open_household() as household_b \gset

select set_config('request.jwt.claim.sub', :'client_a', true) as actor \gset
select pg_temp.verify(:'household_a'::uuid <> :'household_b'::uuid and (select count(*) = 0
  from public.rva_community_household_spaces where conversation_id = :'household_b'),
  'opposite household isolation is also enforced');

select set_config('request.jwt.claim.sub', :'staff', true) as actor \gset
select pg_temp.verify((select count(*) = 1 from public.rva_community_messages where id = :'reply'),
  'staff receives the client reply in its own care thread');
select pg_temp.verify((select count(*) = 0 from public.rva_community_messages where id in (:'coach_message', :'advocate_message')),
  'staff owner and moderator has no automatic access to other care threads');
select pg_temp.expect_error(format('select public.community_list_messages(%L)', :'coach_thread'), '42501', null,
  'non-participant denial also applies to the message RPC');

select public.community_create_group('Fixture discussion', 'discussion', array[:'client_a'::uuid, :'client_b'::uuid, :'coach'::uuid])
  as group_thread \gset
select id as group_id from public.community_list_groups() where conversation_id = :'group_thread' \gset
select public.community_send(:'group_thread', 'Synthetic discussion root', gen_random_uuid()) as group_post \gset
select pg_temp.verify((select count(*) = 4 from public.community_list_group_members(:'group_id')),
  'group creator can manage the explicit membership roster');

select set_config('request.jwt.claim.sub', :'client_b', true) as actor \gset
select pg_temp.verify((select membership_status = 'pending' and not can_manage
  from public.community_list_groups() where id = :'group_id'),
  'pending invite exposes only invitation metadata');
select pg_temp.verify((select count(*) = 0 from public.rva_community_groups where id = :'group_id')
  and (select count(*) = 0 from public.rva_community_messages where id = :'group_post'),
  'pending account cannot read group content tables');
select pg_temp.expect_error(format('select public.community_update_group_membership(%L,%L)', :'group_id', 'accept'),
  'P0001', 'Accept the Community terms before joining.', 'accepting a group requires current terms');

select set_config('request.jwt.claim.sub', :'client_a', true) as actor \gset
select public.community_update_group_membership(:'group_id', 'accept');
select pg_temp.verify((select count(*) = 1 from public.rva_community_messages where id = :'group_post'),
  'accepted current member can read the group discussion');
select public.community_send(:'group_thread', 'Synthetic reply', gen_random_uuid(), :'group_post') as group_reply \gset
select pg_temp.verify((select parent_id = :'group_post'::uuid from public.community_list_messages(:'group_thread')
  where id = :'group_reply'), 'discussion reply stays attached to the root in the same thread');
select pg_temp.expect_error(format('select public.community_send(%L,%L,%L,%L)',
  :'group_thread', 'Third level reply', gen_random_uuid(), :'group_reply'), '42501', null,
  'replies cannot create nested or cross-thread content');
select pg_temp.expect_error(format('select public.community_invite_group_member(%L,%L)', :'group_id', :'family'),
  '42501', null, 'ordinary group member cannot extend membership');
select pg_temp.verify((select count(*) = 0 from public.community_list_group_members(:'group_id')),
  'ordinary group member cannot enumerate the manager roster');
select public.community_update_group_membership(:'group_id', 'leave');
select pg_temp.verify((select count(*) = 0 from public.rva_community_messages where id in (:'group_post', :'group_reply')),
  'leaving a group revokes access immediately');

select set_config('request.jwt.claim.sub', :'advocate', true) as actor \gset
select pg_temp.verify((select count(*) = 0 from public.rva_community_messages where id = :'group_post'),
  'Health Advocate role alone does not grant group content');
select set_config('request.jwt.claim.sub', :'staff', true) as actor \gset
select public.community_set_advocate_assignment(:'client_a', :'advocate', false);
select set_config('request.jwt.claim.sub', :'advocate', true) as actor \gset
select pg_temp.verify((select count(*) = 0 from public.rva_community_messages where id = :'advocate_message'),
  'revoking the Health Advocate assignment revokes its thread');

reset role;
update public.client_coach_assignments set status = 'inactive', ended_at = now() where coach_user_id = :'coach';
insert into public.rva_community_blocks(blocker_id, blocked_id) values (:'client_a', :'staff');
update public.household_members set status = 'inactive' where contact_id = '00000000-0000-0000-0000-000000000106';

set local role authenticated;
select set_config('request.jwt.claim.sub', :'coach', true) as actor \gset
select pg_temp.verify((select count(*) = 0 from public.rva_community_messages where id = :'coach_message'),
  'ended coach assignment revokes historical thread access');
select set_config('request.jwt.claim.sub', :'family', true) as actor \gset
select pg_temp.verify((select count(*) = 0 from public.rva_community_messages where id = :'household_message_a'),
  'inactive household membership revokes historical family access');
select set_config('request.jwt.claim.sub', :'client_a', true) as actor \gset
select pg_temp.verify((select count(*) = 0 from public.rva_community_messages where id = :'m1'),
  'blocker cannot read the prior direct exchange');
select set_config('request.jwt.claim.sub', :'staff', true) as actor \gset
select pg_temp.verify((select count(*) = 0 from public.rva_community_messages where id = :'reply'),
  'blocked staff cannot read or resume prior direct exchange');
select pg_temp.expect_error(format('select public.community_send(%L,%L,%L)', :'staff_thread',
  'Blocked retry', gen_random_uuid()), '42501', null, 'block severs message send in the other direction');

rollback;
