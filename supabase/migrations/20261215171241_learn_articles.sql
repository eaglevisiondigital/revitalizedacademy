begin;

-- Learn is independent of course enrollment, lesson progress and Community.
create table public.learning_articles (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) <= 180 and title ~ '[^[:space:]]'),
  description text check (char_length(description) <= 1800),
  body text not null check (char_length(body) <= 50000 and body ~ '[^[:space:]]'),
  status text not null default 'draft' check (status in ('draft','published','archived')),
  created_by uuid not null default auth.uid(),
  updated_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  check (status <> 'published' or published_at is not null)
);
create index learning_articles_feed on public.learning_articles(published_at desc, id desc)
  where status = 'published';

create function private.stamp_learning_article() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_by := auth.uid();
  new.updated_at := clock_timestamp();
  if new.status = 'published' and old.status <> 'published' then
    new.published_at := new.updated_at;
  end if;
  return new;
end $$;
revoke all on function private.stamp_learning_article() from public, anon, authenticated, service_role;
create trigger stamp_learning_article before update on public.learning_articles
  for each row execute function private.stamp_learning_article();

alter table public.learning_articles enable row level security;
revoke all on public.learning_articles from public, anon, authenticated, service_role;
-- Actor IDs and server timestamps cannot be set through the browser.
grant select (id,title,description,body,status,published_at,updated_at),
      insert (title,description,body,status), update (title,description,body,status)
  on public.learning_articles to authenticated;
create policy article_access on public.learning_articles as restrictive for select to authenticated
  using ((select private.can_author_durable_content())
    or (status = 'published' and (select public.member_paid_access_allowed())));
create policy article_read on public.learning_articles for select to authenticated
  using (status = 'published' or (select private.can_author_durable_content()));
create policy article_drafts on public.learning_articles for insert to authenticated
  with check (status = 'draft' and (select private.can_author_durable_content()));
create policy article_edits on public.learning_articles for update to authenticated
  using ((select private.can_author_durable_content()))
  with check ((select private.can_author_durable_content()));
commit;
