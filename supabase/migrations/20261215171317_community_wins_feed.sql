begin;

-- Existing wins stay in their original space. A testimonial is an explicit
-- choice at composition time. Neither kind changes the audience of a post.
alter table public.community_posts drop constraint community_posts_post_type_check;
alter table public.community_posts add constraint community_posts_post_type_check
  check (post_type in ('discussion','announcement','encouragement','win','testimonial','challenge_update','resource_share'));

-- Filter before the original 100-row cap, so a busy feed can't bury all the
-- results. Both views run with caller RLS. my_community_spaces requires a
-- current active or muted membership and an active space.
create or replace view public.my_community_feed with (security_invoker=true) as
select p.id as post_id, p.space_id, s.name as space_name, s.space_type, p.post_type, p.title, p.body,
       p.pinned, p.created_at, p.author_user_id,
       coalesce(sa.display_name,c.first_name,'ReVitalized Member') as author_name,
       (select count(*) from public.community_comments cc where cc.post_id=p.id and cc.status='published') as comment_count,
       (select count(*) from public.community_reactions cr where cr.post_id=p.id) as reaction_count
from public.community_posts p join public.my_community_spaces s on s.space_id=p.space_id
left join public.staff_access sa on sa.user_id=p.author_user_id
left join public.contacts c on c.id=p.author_contact_id
where p.status='published' and p.post_type not in ('win','testimonial')
order by p.pinned desc,p.created_at desc,p.id desc limit 100;

create view public.my_community_wins with (security_invoker=true) as
select p.id as post_id, p.space_id, s.name as space_name, s.space_type, p.post_type, p.title, p.body,
       p.pinned, p.created_at, p.author_user_id,
       coalesce(sa.display_name,c.first_name,'ReVitalized Member') as author_name,
       (select count(*) from public.community_comments cc where cc.post_id=p.id and cc.status='published') as comment_count,
       (select count(*) from public.community_reactions cr where cr.post_id=p.id) as reaction_count
from public.community_posts p join public.my_community_spaces s on s.space_id=p.space_id
left join public.staff_access sa on sa.user_id=p.author_user_id
left join public.contacts c on c.id=p.author_contact_id
where p.status='published' and p.post_type in ('win','testimonial')
order by p.pinned desc,p.created_at desc,p.id desc;
revoke all on public.my_community_wins from public,anon,authenticated,service_role;
grant select on public.my_community_wins to authenticated;

-- The legacy self-update policy must not let a member change audiences,
-- promote themselves, rejoin a removed space or undo a mute.
create function private.guard_community_membership() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if current_user = 'authenticated' and
     (private.active_staff_session() and private.staff_has_permission(auth.uid(),'community.manage')) is not true and
     ((old.space_id,old.user_id,old.contact_id,old.membership_role)
        is distinct from (new.space_id,new.user_id,new.contact_id,new.membership_role)
      or (old.status is distinct from new.status and new.status <> 'left')) then
    raise insufficient_privilege;
  end if;
  return new;
end $$;
revoke all on function private.guard_community_membership() from public,anon,authenticated,service_role;
create trigger guard_community_membership before update on public.community_memberships
for each row execute function private.guard_community_membership();

-- Limit the existing staff override to active community managers for wins.
-- The paid lifecycle policy continues to apply independently.
create policy community_results_read on public.community_posts as restrictive for select to authenticated
using (post_type not in ('win','testimonial') or
  ((select private.active_staff_session()) and (select private.staff_has_permission(auth.uid(),'community.manage'))) or
  (status='published' and exists(select from public.my_community_spaces s where s.space_id=community_posts.space_id)));

-- Validate the exact destination, even if another group allows posting.
create policy community_results_insert on public.community_posts as restrictive for insert to authenticated
with check (post_type not in ('win','testimonial') or (
  author_user_id=(select auth.uid()) and not pinned and status='published' and
  (author_contact_id is null or exists(select from public.client_access ca
    where ca.user_id=(select auth.uid()) and ca.contact_id=community_posts.author_contact_id
      and ca.status='active' and not ca.needs_onboarding_claim)) and
  exists(select from public.my_community_spaces s where s.space_id=community_posts.space_id
    and s.space_type<>'challenge' and s.membership_status='active'
    and (s.posting_mode in ('members','staff_and_members') or s.membership_role in ('moderator','owner')))
));

-- No author, space or type switching. The only direct update used by the
-- results panel is a manager's pin change. Hide/restore records a reason below.
create function private.guard_community_result() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if current_user='authenticated' and
     ((private.active_staff_session() and private.staff_has_permission(auth.uid(),'community.manage')) is not true
      or to_jsonb(old) - 'pinned' - 'updated_at' is distinct from to_jsonb(new) - 'pinned' - 'updated_at')
  then raise insufficient_privilege; end if;
  return new;
end $$;
revoke all on function private.guard_community_result() from public,anon,authenticated,service_role;
create trigger guard_community_result before update on public.community_posts for each row
when (old.post_type in ('win','testimonial') or new.post_type in ('win','testimonial'))
execute function private.guard_community_result();

-- The historical moderation RPC cannot insert its audit row under browser
-- RLS. Keep that table private and delegate only these two manager actions.
create function private.moderate_community_win(p_post_id uuid,p_action text,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  destination uuid;
begin
  if private.active_staff_session() is not true or private.staff_has_permission(actor,'community.manage') is not true
    or not exists(select from public.staff_access where user_id=actor and role in ('owner','admin','coach'))
  then raise insufficient_privilege; end if;
  if p_action is null or p_action not in ('hide_post','restore_post')
    or nullif(trim(p_reason),'') is null or length(p_reason)>2000 then raise invalid_parameter_value; end if;
  update public.community_posts
    set status=case when p_action='hide_post' then 'hidden' else 'published' end,updated_at=clock_timestamp()
    where id=p_post_id and post_type in ('win','testimonial')
      and status=case when p_action='hide_post' then 'published' else 'hidden' end
    returning space_id into destination;
  if not found then raise insufficient_privilege; end if;
  insert into public.community_moderation_events(space_id,post_id,action,reason,actor_user_id)
    values(destination,p_post_id,p_action,trim(p_reason),actor);
end $$;
create function public.moderate_community_win(p_post_id uuid,p_action text,p_reason text)
returns void language sql security invoker set search_path='' as $$
  select private.moderate_community_win(p_post_id,p_action,p_reason);
$$;
revoke all on function private.moderate_community_win(uuid,text,text),public.moderate_community_win(uuid,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.moderate_community_win(uuid,text,text),public.moderate_community_win(uuid,text,text)
  to authenticated;
notify pgrst,'reload schema';
commit;
