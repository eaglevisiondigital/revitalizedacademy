-- Run only on the disposable C-2 platform fixture and both preview migrations.
\set ON_ERROR_STOP on
begin;

create temporary table safety_checks (name text primary key);
grant insert, select on safety_checks to anon, authenticated;

create function pg_temp.check_safety(name text, passed boolean) returns void language plpgsql as $$
begin
  if passed is not true then raise exception 'Failed safety assertion: %', name; end if;
  insert into safety_checks values (name);
  raise notice 'PASS C-5: %', name;
end;
$$;

create function pg_temp.safety_denies(name text, statement text, expected text) returns void language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    if sqlstate <> expected then raise; end if;
    perform pg_temp.check_safety(name, true);
    return;
  end;
  raise exception 'Expected safety denial: %', name;
end;
$$;

insert into auth.users values ('00000000-0000-0000-0000-000000000008');
insert into public.staff_access (user_id, role, display_name)
values ('00000000-0000-0000-0000-000000000008', 'admin', 'Test Moderator');
insert into private.test_staff_permissions values ('00000000-0000-0000-0000-000000000008', 'messaging.manage');

set local role anon;
select pg_temp.safety_denies('Anonymous callers cannot read terms', 'select * from public.community_get_terms()', '42501');
reset role;

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select pg_temp.check_safety('Current terms contain a zero-tolerance policy before acceptance',
  (select body like '%zero tolerance%' and not accepted from public.community_get_terms()));
select pg_temp.safety_denies('Stale terms cannot be accepted',
  $$select public.community_accept_terms('retired-version')$$, '22023');
select public.community_accept_terms('2026-11-30');
select public.community_accept_terms('2026-11-30');
select pg_temp.check_safety('Terms acceptance is versioned and idempotent',
  (select count(*) = 1 from public.rva_community_terms_acceptances where version = '2026-11-30'));

select public.community_create_group('Discussion fixture', 'discussion', array[
  '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000004'
]::uuid[]) as discussion_id \gset
select id as discussion_group from public.community_list_groups() where conversation_id = :'discussion_id' \gset
select public.community_create_group('Chat fixture', 'group_chat', array[
  '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000004'
]::uuid[]) as chat_id \gset
select id as chat_group from public.community_list_groups() where conversation_id = :'chat_id' \gset
select pg_temp.safety_denies('Filter rejects normalized objectionable content before posting',
  format('select public.community_send(%L, %L, gen_random_uuid())', :'discussion_id', 'ＳＥＮＤ me, NUDES!'), 'P0001');
select pg_temp.safety_denies('Filter covers group-chat sends',
  format('select public.community_send(%L, %L, gen_random_uuid())', :'chat_id', 'I will hurt you'), 'P0001');
select pg_temp.check_safety('Rejected content is absent',
  not exists (select 1 from public.community_list_discussion(:'discussion_id'))
  and not exists (select 1 from public.community_list_messages(:'chat_id')));
select public.community_send(:'discussion_id', 'Welcome to the discussion.', gen_random_uuid()) as post_id \gset
select public.community_send(:'chat_id', 'Welcome to the chat.', gen_random_uuid()) as chat_message \gset
select public.community_open_care('00000000-0000-0000-0000-000000000004') as care_id \gset
select public.community_send(:'care_id', 'A care-team message for the fixture.', gen_random_uuid()) as care_message \gset

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000004';
select pg_temp.check_safety('Another member does not inherit terms acceptance',
  (select not accepted from public.community_get_terms()));
select pg_temp.safety_denies('Pending invitation grants no discussion history',
  format('select * from public.community_list_discussion(%L)', :'discussion_id'), '42501');
select pg_temp.safety_denies('Care sends require the member’s terms acceptance',
  format('select public.community_send(%L, %L, gen_random_uuid())', :'care_id', 'Reply before acceptance'), 'P0001');
select pg_temp.safety_denies('Group invitation acceptance requires current terms',
  format('select public.community_update_group_membership(%L, %L)', :'discussion_group', 'accept'), 'P0001');
select public.community_accept_terms('2026-11-30');
select public.community_update_group_membership(:'discussion_group', 'accept');
select public.community_update_group_membership(:'chat_group', 'accept');
select pg_temp.check_safety('Joining exposes top-level group posts',
  (select id = :'post_id' from public.community_list_discussion(:'discussion_id')));
select public.community_send(:'discussion_id', 'Thank you for the welcome.', gen_random_uuid(), :'post_id') as reply_id \gset
select public.community_send(:'chat_id', 'Hello from a client.', gen_random_uuid()) as chat_reply \gset
select pg_temp.check_safety('Discussion replies are scoped to a readable parent',
  (select id = :'reply_id' from public.community_list_discussion(:'discussion_id', :'post_id')));
select pg_temp.check_safety('Top-level paging excludes replies',
  (select count(*) = 1 from public.community_list_discussion(:'discussion_id')));
select pg_temp.safety_denies('Chat cannot accept discussion replies',
  format('select public.community_send(%L, %L, gen_random_uuid(), %L)', :'chat_id', 'Wrong thread', :'post_id'), '42501');
select pg_temp.safety_denies('Filtered text cannot enter a reply',
  format('select public.community_send(%L, %L, gen_random_uuid(), %L)', :'discussion_id', 'Send me nudes', :'post_id'), 'P0001');
select pg_temp.check_safety('Group chat exchanges are readable to accepted members',
  (select count(*) = 2 from public.community_list_messages(:'chat_id')));
select public.community_report_content('post', :'post_id', 'Post report fixture.') as post_report \gset
select public.community_report_content('message', :'care_message', 'Care report fixture.') as care_report \gset
select pg_temp.check_safety('A repeat report is idempotent',
  public.community_report_content('message', :'care_message', 'Repeat fixture.') = :'care_report');
select pg_temp.safety_denies('Post cannot be misfiled as a message',
  format('select public.community_report_content(%L, %L, %L)', 'message', :'post_id', 'Wrong type'), '42501');
select pg_temp.safety_denies('Client cannot read the moderation queue',
  $$select * from public.community_list_moderation('open')$$, '42501');
select pg_temp.safety_denies('Client cannot change the phrase filter',
  $$select public.community_set_filter_phrase('unauthorized change', true)$$, '42501');

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000005';
select public.community_accept_terms('2026-11-30');
select pg_temp.safety_denies('An unrelated client cannot list discussion posts',
  format('select * from public.community_list_discussion(%L)', :'discussion_id'), '42501');
select pg_temp.safety_denies('An unrelated client cannot report an unseen post by UUID',
  format('select public.community_report_content(%L, %L, %L)', 'post', :'post_id', 'Unseen post'), '42501');
select pg_temp.safety_denies('An unrelated client cannot block an unseen participant by UUID',
  $$select public.community_block_user('00000000-0000-0000-0000-000000000001')$$, '42501');

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
select public.community_accept_terms('2026-11-30');
select public.community_update_group_membership(:'discussion_group', 'accept');
select public.community_update_group_membership(:'chat_group', 'accept');
select pg_temp.safety_denies('Coach cannot work queue despite messaging access',
  format('select public.community_review_report(%L, %L, %L)', :'post_report', 'hide', 'Unauthorized'), '42501');

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000008';
select public.community_set_filter_phrase('Moderation, Test! Phrase', true);
select pg_temp.check_safety('Moderator can add a normalized phrase rule',
  exists (select 1 from public.community_list_filter_phrases() where phrase = 'moderation test phrase'));
select pg_temp.check_safety('Moderator sees reported message and post in one queue',
  (select count(*) = 2 and count(distinct content_type) = 2 from public.community_list_moderation('open')));
select pg_temp.safety_denies('Moderation privilege grants no unreported care-thread browsing',
  format('select * from public.community_list_messages(%L)', :'care_id'), '42501');
select public.community_review_report(:'post_report', 'hide', 'Hide for review.');
select public.community_review_report(:'care_report', 'dismiss', 'No removal required.');
select pg_temp.check_safety('Hide and dismiss close both queue items',
  not exists (select 1 from public.community_list_moderation('open'))
  and (select count(*) = 2 from public.community_list_moderation('resolved')));

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000004';
select pg_temp.check_safety('Moderator hide suppresses the reported post for members',
  not exists (select 1 from public.community_list_discussion(:'discussion_id')));
select pg_temp.safety_denies('A hidden parent no longer reveals replies',
  format('select * from public.community_list_discussion(%L, %L)', :'discussion_id', :'post_id'), '42501');
select pg_temp.check_safety('Dismiss leaves the care message visible to participants',
  (select id = :'care_message' from public.community_list_messages(:'care_id')));

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000008';
select public.community_review_report(:'post_report', 'restore', 'Restore after review.');
select pg_temp.check_safety('Restoration is recorded with its review note',
  (select status = 'restored' and review_note = 'Restore after review.' and not content_hidden
    from public.community_list_moderation('resolved') where id = :'post_report'));

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000004';
select pg_temp.safety_denies('Updated phrase rule is enforced against later submissions',
  format('select public.community_send(%L, %L, gen_random_uuid())', :'chat_id', 'Moderation test phrase'), 'P0001');
select pg_temp.check_safety('Restored content returns to the group',
  (select id = :'post_id' from public.community_list_discussion(:'discussion_id')));
select public.community_block_user('00000000-0000-0000-0000-000000000001');
select pg_temp.check_safety('The blocker has an independent unblock list',
  (select user_id = '00000000-0000-0000-0000-000000000001' from public.community_list_blocks()));
select pg_temp.safety_denies('Blocking removes direct history in the blocker direction',
  format('select * from public.community_list_messages(%L)', :'care_id'), '42501');
select pg_temp.check_safety('Blocked author is suppressed in discussions and chat',
  not exists (select 1 from public.community_list_discussion(:'discussion_id'))
  and (select id = :'chat_reply' from public.community_list_messages(:'chat_id')));

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select public.community_unblock_user('00000000-0000-0000-0000-000000000004');
select pg_temp.safety_denies('The blocked party cannot undo the block or send directly',
  format('select public.community_send(%L, %L, gen_random_uuid())', :'care_id', 'Direct after block'), '42501');
select pg_temp.check_safety('Shared chat suppresses the blocker for the blocked member',
  (select id = :'chat_message' from public.community_list_messages(:'chat_id')));

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
select pg_temp.check_safety('Block leaves both authors visible to an unrelated group member',
  (select count(*) = 2 from public.community_list_messages(:'chat_id')));

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000004';
select public.community_unblock_user('00000000-0000-0000-0000-000000000001');
select pg_temp.check_safety('Unblock restores the permitted thread',
  (select id = :'care_message' from public.community_list_messages(:'care_id'))
  and not exists (select 1 from public.community_list_blocks()));

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000008';
select public.community_set_filter_phrase('moderation test phrase', false);
select pg_temp.check_safety('Moderator can retire a filter rule',
  not exists (select 1 from public.community_list_filter_phrases() where phrase = 'moderation test phrase'));

reset role;
select pg_temp.check_safety('All moderation actions are retained as separate audit rows',
  (select count(*) = 3 and count(distinct action) = 3 and count(distinct actor_id) = 1
    from private.rva_community_moderation_decisions));
select count(*) as c5_safety_assertions_passed from safety_checks;
rollback;
