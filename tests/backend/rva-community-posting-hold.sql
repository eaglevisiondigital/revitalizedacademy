-- Run in the disposable Community database with the C-2, C-5 and posting hold migrations.
\set ON_ERROR_STOP on
begin;

create temporary table posting_hold_checks (name text primary key);
grant select, insert on posting_hold_checks to authenticated;

create function pg_temp.check_posting_hold(name text, passed boolean) returns void language plpgsql as $$
begin
  if passed is not true then raise exception 'Failed posting hold assertion: %', name; end if;
  insert into posting_hold_checks values (name);
  raise notice 'PASS CL-22 posting hold: %', name;
end;
$$;

create function pg_temp.expect_posting_hold(name text, thread_id uuid) returns void language plpgsql as $$
begin
  begin
    perform public.community_send(thread_id, 'A permitted fixture message.', gen_random_uuid());
  exception when object_not_in_prerequisite_state then
    if sqlerrm <> 'Community posting is paused.' then raise; end if;
    perform pg_temp.check_posting_hold(name, true);
    return;
  end;
  raise exception 'A new message escaped the posting hold: %', name;
end;
$$;

select pg_temp.check_posting_hold('the installed C-5 filter accepts the test message',
  private.rva_community_content_allowed('A permitted fixture message.'));

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select public.community_accept_terms('2026-11-30');
select public.community_open_care('00000000-0000-0000-0000-000000000004') as care_id \gset
select public.community_create_group('Chat fixture', 'group_chat', array['00000000-0000-0000-0000-000000000004']::uuid[]) as chat_id \gset
select public.community_create_group('Discussion fixture', 'discussion', array['00000000-0000-0000-0000-000000000004']::uuid[]) as discussion_id \gset
select id as chat_group from public.community_list_groups() where conversation_id = :'chat_id' \gset
select id as discussion_group from public.community_list_groups() where conversation_id = :'discussion_id' \gset
select pg_temp.expect_posting_hold('staff owners cannot publish discussion posts', :'discussion_id');

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000005';
select public.community_accept_terms('2026-11-30');
select public.community_set_peer_opt_in(true);

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000004';
select public.community_accept_terms('2026-11-30');
select public.community_update_group_membership(:'chat_group', 'accept');
select public.community_update_group_membership(:'discussion_group', 'accept');
select public.community_set_peer_opt_in(true);
select public.community_open_peer('00000000-0000-0000-0000-000000000005') as peer_id \gset
select public.community_open_household() as household_id \gset

select pg_temp.expect_posting_hold('members cannot send care messages after accepting current terms', :'care_id');
select pg_temp.expect_posting_hold('opted-in members cannot send peer messages', :'peer_id');
select pg_temp.expect_posting_hold('household members cannot send family messages', :'household_id');
select pg_temp.expect_posting_hold('group members cannot send group chat messages', :'chat_id');
select pg_temp.expect_posting_hold('group members cannot publish discussion posts', :'discussion_id');
select pg_temp.check_posting_hold('authorized group and discussion reads work while posting is paused',
  (select count(*) = 2 from public.community_list_groups() where membership_status = 'active')
  and not exists (select 1 from public.community_list_discussion(:'discussion_id')));

reset role;
select pg_temp.check_posting_hold('no denied content was persisted',
  not exists (select 1 from public.rva_community_messages));
select count(*) as cl22_posting_hold_assertions_passed from posting_hold_checks;
rollback;
