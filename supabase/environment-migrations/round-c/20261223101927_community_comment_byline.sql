begin;

-- Contact rows stay private. Match the first-name convention on Community
-- posts, resolving the author through their account, never a comment's
-- client-supplied author_contact_id.
create function private.community_comment_first_name(p_comment_id uuid)
returns text language sql stable security definer set search_path='' as $$
  select nullif(btrim(c.first_name),'')
  from public.community_comments cc
  join public.community_posts p on p.id=cc.post_id and p.status='published'
  join public.community_spaces s on s.id=p.space_id and s.status='active'
  join public.community_memberships viewer on viewer.space_id=s.id
    and viewer.user_id=auth.uid() and viewer.status in ('active','muted')
  join public.community_memberships author on author.space_id=s.id
    and author.user_id=cc.author_user_id and author.status in ('active','muted')
  join public.client_access ca on ca.user_id=cc.author_user_id
    and ca.status='active' and not ca.needs_onboarding_claim
  join public.contacts c on c.id=ca.contact_id
  where cc.id=p_comment_id and cc.status='published'
    and auth.uid() is not null and private.full_member_access()
    -- Class rosters are private. Older installations have no class groups.
    and not coalesce((to_jsonb(s)->>'is_class_group')::boolean,false)
$$;
revoke all on function private.community_comment_first_name(uuid)
  from public,anon,authenticated,service_role;
grant execute on function private.community_comment_first_name(uuid) to authenticated;

-- Keep comment, parent post, and membership RLS in force for the caller.
create view public.my_community_comments with (security_invoker=true) as
select cc.id, cc.post_id, cc.author_user_id, cc.body, cc.created_at,
       private.community_comment_first_name(cc.id) as author_name
from public.community_comments cc
join public.community_posts p on p.id=cc.post_id and p.status='published'
join public.my_community_spaces s on s.space_id=p.space_id
where cc.status='published';

revoke all on public.my_community_comments from public,anon,authenticated,service_role;
grant select on public.my_community_comments to authenticated;
notify pgrst,'reload schema';
commit;
