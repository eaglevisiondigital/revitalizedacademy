begin;

-- Extend the existing visible messages without changing their conversation scope or cursor.
create or replace function private.get_my_client_migration_messages(p_before_at timestamptz, p_before_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_conversation public.member_conversations := private.client_migration_conversation();
  v_user_id uuid := auth.uid();
  v_messages jsonb;
  v_has_older boolean;
  v_latest_at timestamptz;
begin
  if (p_before_at is null) <> (p_before_id is null) then
    raise exception 'A complete message cursor is required' using errcode = '22023';
  end if;

  with page as (
    select message.id, message.body, message.created_at, message.sender_user_id = v_user_id as is_mine,
      nullif(btrim(staff.display_name), '') as sender_display_name,
      case
        when sender.raw_app_meta_data->>'member_message_portrait' ~ '^/assets/images/([A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+[.](png|jpg|jpeg|webp)$'
        then sender.raw_app_meta_data->>'member_message_portrait'
      end as sender_portrait_url
    from public.member_messages message
    left join auth.users sender on sender.id = message.sender_user_id
    left join public.staff_access staff on staff.user_id = message.sender_user_id
    where message.conversation_id = v_conversation.id and message.deleted_at is null
      and (p_before_at is null or (message.created_at, message.id) < (p_before_at, p_before_id))
    order by message.created_at desc, message.id desc
    limit 51
  ), visible as (
    select page.* from page order by created_at desc, id desc limit 50
  )
  select coalesce(jsonb_agg(to_jsonb(visible) order by visible.created_at, visible.id), '[]'::jsonb),
    (select count(*) > 50 from page), max(visible.created_at)
  into v_messages, v_has_older, v_latest_at
  from visible;

  if p_before_at is null and v_latest_at is not null then
    update public.member_conversation_participants participant
    set last_read_at = v_latest_at
    where participant.conversation_id = v_conversation.id and participant.user_id = v_user_id
      and participant.left_at is null
      and (participant.last_read_at is null or participant.last_read_at < v_latest_at);
  end if;

  return jsonb_build_object('conversation_available', v_conversation.id is not null,
    'messages', v_messages, 'has_older', v_has_older);
end;
$$;


create function public.get_my_notification_portraits(p_ids uuid[])
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_object_agg(notice.id, sender.raw_app_meta_data->>'member_message_portrait'), '{}'::jsonb)
  from public.member_notifications notice
  join public.member_messages message on message.id = notice.source_id and message.deleted_at is null
  join public.member_conversation_participants recipient on recipient.conversation_id = message.conversation_id
    and recipient.user_id = auth.uid() and recipient.left_at is null
  join auth.users sender on sender.id = message.sender_user_id
  where notice.user_id = auth.uid()
    and notice.notification_type = 'new_message' and notice.source_type = 'member_message'
    and notice.status <> 'dismissed'
    and cardinality(p_ids) <= 21 and notice.id = any(p_ids)
    and sender.raw_app_meta_data->>'member_message_portrait' ~ '^/assets/images/([A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+[.](png|jpg|jpeg|webp)$'
$$;

create function public.get_my_family_portraits()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_object_agg(household.household_member_id, portrait.path), '{}'::jsonb)
  from public.my_household household
  cross join lateral (
    select person.raw_app_meta_data->>'member_profile_portrait' as path
    from public.profiles profile
    join auth.users person on person.id = profile.user_id
    where profile.contact_id = household.contact_id
      and person.raw_app_meta_data->>'member_profile_portrait' ~ '^/assets/images/([A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+[.](png|jpg|jpeg|webp)$'
    order by profile.user_id
    limit 1
  ) portrait
  where household.user_id = auth.uid()
    and public.member_paid_access_allowed()
    and exists (select 1 from public.my_member_entitlements entitlement
      where entitlement.entitlement_key = 'family_profiles' and entitlement.status = 'active')
$$;

revoke all on function public.get_my_notification_portraits(uuid[]), public.get_my_family_portraits() from public, anon;
grant execute on function public.get_my_notification_portraits(uuid[]), public.get_my_family_portraits() to authenticated;

commit;
