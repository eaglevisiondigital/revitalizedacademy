begin;

-- One current message per client. Each replacement has a new ID so a stale
-- dashboard cannot dismiss a newer ping. Tags reference the original content.
create table private.coach_pings (
  contact_id uuid primary key references public.client_access(contact_id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid() unique,
  coach_id uuid not null default auth.uid(),
  coach_name text,
  message text not null check (length(message) <= 400 and message ~ '[^[:space:]]'),
  sent_at timestamptz not null default now()
);
create index coach_pings_recipient on private.coach_pings(recipient_id);

create table private.coach_content_tags (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.client_access(contact_id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  coach_id uuid not null default auth.uid(),
  tagged_at timestamptz not null default now(),
  article_id uuid references public.learning_articles(id) on delete cascade,
  post_id uuid references public.community_posts(id) on delete cascade,
  check (num_nonnulls(article_id,post_id) = 1),
  unique (contact_id,recipient_id,article_id),
  unique (contact_id,recipient_id,post_id)
);
create index coach_tags_recipient on private.coach_content_tags(recipient_id,tagged_at desc,id desc);
create index coach_tags_article on private.coach_content_tags(article_id) where article_id is not null;
create index coach_tags_post on private.coach_content_tags(post_id) where post_id is not null;

alter table private.coach_pings enable row level security;
alter table private.coach_content_tags enable row level security;
revoke all on private.coach_pings,private.coach_content_tags from public,anon,authenticated,service_role;
grant select (id,coach_name,message,sent_at), delete on private.coach_pings to authenticated;
grant select (id,article_id,post_id,tagged_at),
  insert (contact_id,recipient_id,article_id,post_id) on private.coach_content_tags to authenticated;

-- Reuse the coaching assignment, permission, onboarding and paid-client
-- predicates. Bind both the contact and the Auth user at the time of delivery.
create policy ping_paid_client on private.coach_pings as restrictive for all to authenticated
  using (recipient_id=(select auth.uid()) and (select public.member_paid_access_allowed())
    and private.habit_member_access(contact_id));
create policy ping_own on private.coach_pings for select to authenticated using (recipient_id=(select auth.uid()));
create policy ping_dismiss on private.coach_pings for delete to authenticated using (recipient_id=(select auth.uid()));
create policy tags_paid_client on private.coach_content_tags as restrictive for select to authenticated
  using ((select public.member_paid_access_allowed()) and private.habit_member_access(contact_id));
create policy tags_own on private.coach_content_tags for select to authenticated using (recipient_id=(select auth.uid()));

create function private.coach_recipient(p_contact_id uuid) returns uuid
language plpgsql stable security definer set search_path='' as $$
declare recipient uuid;
begin
  if auth.uid() is null or private.habit_staff_access(p_contact_id,true,false) is not true
    or private.staff_has_permission(auth.uid(),'coaching.view') is not true
  then raise insufficient_privilege; end if;
  select ca.user_id into recipient from public.client_access ca
    join public.client_memberships m on m.id=ca.membership_id and m.status='active'
    where ca.contact_id=p_contact_id and ca.status='active' and not ca.needs_onboarding_claim;
  if recipient is null then raise insufficient_privilege; end if;
  return recipient;
end $$;

create function private.send_coach_ping(p_contact_id uuid,p_message text) returns void
language plpgsql security definer set search_path='' as $$
declare recipient uuid := private.coach_recipient(p_contact_id);
begin
  insert into private.coach_pings(contact_id,recipient_id,coach_name,message)
    select p_contact_id,recipient,nullif(trim(display_name),''),trim(p_message)
      from public.staff_access where user_id=auth.uid()
    on conflict (contact_id) do update set recipient_id=excluded.recipient_id,
      id=excluded.id,coach_id=excluded.coach_id,coach_name=excluded.coach_name,
      message=excluded.message,sent_at=excluded.sent_at;
end $$;
create function public.send_coach_ping(p_contact_id uuid,p_message text) returns void
language sql security invoker set search_path='' as $$
  select private.send_coach_ping(p_contact_id,p_message);
$$;
create view public.my_coach_ping with (security_invoker=true) as
  select id,coach_name,message,sent_at from private.coach_pings;
create function public.dismiss_coach_ping(p_id uuid) returns void
language sql security invoker set search_path='' as $$
  delete from private.coach_pings where id=p_id;
$$;

-- A coach does not need author permissions. Expose only the title and date
-- of a published article, never draft text or an author's identity.
create function private.coach_article_titles(p_contact_id uuid)
returns table (id uuid,title text,published_at timestamptz)
language sql stable security definer set search_path='' as $$
  select a.id,a.title,a.published_at from public.learning_articles a
    where a.status='published' and (select private.coach_recipient(p_contact_id)) is not null;
$$;

-- Keep the coach's own Community RLS in force and check the client's
-- membership too. A tag cannot invite a client into another space.
create function private.coach_content_choices(p_contact_id uuid)
returns table (kind text,item_id uuid,title text,published_at timestamptz)
language sql stable security invoker set search_path='' as $$
  select 'article',a.id,a.title,a.published_at from private.coach_article_titles(p_contact_id) a
  union all
  select 'post',p.id,coalesce(nullif(trim(p.title),''),left(p.body,100)),p.created_at
    from public.community_posts p
    join public.community_spaces s on s.id=p.space_id and s.status='active'
    join public.community_memberships cm on cm.space_id=s.id and cm.status in ('active','muted')
    where p.status='published' and cm.user_id=(select private.coach_recipient(p_contact_id));
$$;
create function public.coach_core_content(p_contact_id uuid,p_search text default '')
returns table (kind text,item_id uuid,title text,published_at timestamptz)
language sql stable security invoker set search_path='' as $$
  select * from private.coach_content_choices(p_contact_id) c
    where strpos(lower(c.title),lower(trim(p_search)))>0
    order by c.published_at desc,c.item_id desc limit 100;
$$;

create policy tag_accessible_item on private.coach_content_tags for insert to authenticated
  with check (recipient_id=private.coach_recipient(contact_id)
    and exists (select from private.coach_content_choices(contact_id) c
      where (c.kind='article' and c.item_id=article_id) or (c.kind='post' and c.item_id=post_id)));
create function public.tag_core_content(p_contact_id uuid,p_kind text,p_item_id uuid) returns void
language sql security invoker set search_path='' as $$
  insert into private.coach_content_tags(contact_id,recipient_id,article_id,post_id)
    values (p_contact_id,private.coach_recipient(p_contact_id),
      case when p_kind='article' then p_item_id end,case when p_kind='post' then p_item_id end)
    on conflict do nothing;
$$;

-- Resolve the source again under the recipient's RLS. Removed posts,
-- archived articles and posts from a group the member left disappear.
create view public.my_coach_content with (security_invoker=true) as
  select t.id,t.tagged_at,a.id as article_id,a.title,a.description,null::text as post_body
    from private.coach_content_tags t
    join public.learning_articles a on a.id=t.article_id and a.status='published'
  union all
  select t.id,t.tagged_at,null::uuid,p.title,null::text,p.body
    from private.coach_content_tags t
    join public.community_posts p on p.id=t.post_id and p.status='published'
    join public.my_community_spaces s on s.space_id=p.space_id;
revoke all on public.my_coach_ping,public.my_coach_content from public,anon,authenticated,service_role;
grant select on public.my_coach_ping,public.my_coach_content to authenticated;
revoke all on function private.coach_recipient(uuid), private.send_coach_ping(uuid,text),
  public.send_coach_ping(uuid,text), public.dismiss_coach_ping(uuid), private.coach_article_titles(uuid),
  private.coach_content_choices(uuid), public.coach_core_content(uuid,text), public.tag_core_content(uuid,text,uuid)
  from public,anon,authenticated,service_role;
grant execute on function private.coach_recipient(uuid), private.send_coach_ping(uuid,text),
  public.send_coach_ping(uuid,text), public.dismiss_coach_ping(uuid), private.coach_article_titles(uuid),
  private.coach_content_choices(uuid), public.coach_core_content(uuid,text), public.tag_core_content(uuid,text,uuid)
  to authenticated;
notify pgrst,'reload schema';
commit;
