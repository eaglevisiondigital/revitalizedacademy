-- Requires community_wins_feed and the assigned-client permission check in
-- bowel_logging, also used by the coach fitness journal. No copied posts.
begin;

-- A coach may not be a member of the client's groups. Give the assigned
-- coach a narrow read of this client's own posts, never group feed access.
-- Resolve the member from auth.uid() when there is no staff subject.
create function private.personal_win_history(
  p_contact_id uuid, p_before_at timestamptz, p_before_id uuid, p_limit integer
) returns table (
  post_id uuid, post_type text, title text, body text, created_at timestamptz,
  space_name text, imported_date_label text
) language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  member_id uuid;
  subject uuid;
begin
  if actor is null then raise insufficient_privilege; end if;
  if p_contact_id is null then
    if public.member_paid_access_allowed() is not true then raise insufficient_privilege; end if;
  elsif private.bowel_coach(p_contact_id) is not true then
    raise insufficient_privilege;
  end if;

  select ca.user_id, ca.contact_id into member_id, subject
  from public.client_access ca
  join public.client_memberships m on m.id = ca.membership_id and m.primary_contact_id = ca.contact_id
  where ca.status = 'active' and not ca.needs_onboarding_claim and m.status = 'active'
    and case when p_contact_id is null then ca.user_id = actor else ca.contact_id = p_contact_id end;
  if member_id is null or subject is null then raise insufficient_privilege; end if;

  if (p_before_at is null) <> (p_before_id is null) or p_limit is null or p_limit not between 1 and 50 then
    raise invalid_parameter_value;
  end if;

  -- Match the member's Wins feed audience and moderation state on every
  -- page. Only the post author counts, never a household, name or comment.
  -- The original schema predates the optional import date field.
  return query
    select p.id, p.post_type, p.title, p.body, p.created_at, s.name,
      to_jsonb(p)->>'imported_date_label'
    from public.community_posts p
    join public.community_spaces s on s.id = p.space_id and s.status = 'active'
    join public.community_memberships cm on cm.space_id = s.id and cm.user_id = member_id
      and cm.status in ('active','muted') and (cm.contact_id is null or cm.contact_id = subject)
    where p.author_user_id = member_id and p.status = 'published' and p.post_type in ('win','testimonial')
      and (
        p.author_contact_id = subject
        or (p.author_contact_id is null
          -- Legacy posts can lack a contact. A staff import or attributed
          -- repost without one must never become the importer's own win.
          and not exists (select from public.staff_access staff where staff.user_id = member_id)
          and nullif(to_jsonb(p)->>'imported_date_label','') is null
          and not starts_with(p.body, 'Shared from Mighty Networks with the author’s permission.'))
      )
      and (p_before_at is null or (p.created_at, p.id) < (p_before_at, p_before_id))
    order by p.created_at desc, p.id desc
    limit p_limit;
end $$;

create function public.get_my_win_history(
  p_before_at timestamptz default null, p_before_id uuid default null, p_limit integer default 6
) returns table (
  post_id uuid, post_type text, title text, body text, created_at timestamptz,
  space_name text, imported_date_label text
) language sql stable security invoker set search_path = '' as $$
  select * from private.personal_win_history(null, p_before_at, p_before_id, p_limit);
$$;

create function public.get_client_win_history(
  p_contact_id uuid, p_before_at timestamptz default null, p_before_id uuid default null, p_limit integer default 6
) returns table (
  post_id uuid, post_type text, title text, body text, created_at timestamptz,
  space_name text, imported_date_label text
) language plpgsql stable security invoker set search_path = '' as $$
begin
  if p_contact_id is null then raise insufficient_privilege; end if;
  return query select * from private.personal_win_history(p_contact_id, p_before_at, p_before_id, p_limit);
end $$;

revoke all on function private.personal_win_history(uuid,timestamptz,uuid,integer),
  public.get_my_win_history(timestamptz,uuid,integer),
  public.get_client_win_history(uuid,timestamptz,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function private.personal_win_history(uuid,timestamptz,uuid,integer),
  public.get_my_win_history(timestamptz,uuid,integer),
  public.get_client_win_history(uuid,timestamptz,uuid,integer) to authenticated;
notify pgrst,'reload schema';
commit;
