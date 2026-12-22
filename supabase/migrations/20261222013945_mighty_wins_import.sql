begin;

-- Only a captured Win can have no login. Native posts still require their
-- existing Auth FK and cannot supply a display name, date label or position.
alter table public.community_posts
  alter column author_user_id drop not null,
  add column imported_author text,
  add column imported_date_label text,
  add column imported_position integer,
  add constraint community_posts_attribution check (
    (author_user_id is not null and imported_author is null
      and imported_date_label is null and imported_position is null)
    or (post_type = 'win' and author_user_id is null and author_contact_id is null
      and imported_author is not null and length(btrim(imported_author)) between 1 and 200
      and imported_date_label is not null and imported_date_label <> ''
      and imported_position is not null and imported_position between 1 and 129)
  );

-- Exclude native posts. The same author can post more than once on one day.
create unique index community_posts_mighty_win_key on public.community_posts
  (imported_author, imported_date_label, extensions.digest(body, 'sha256'))
  where imported_author is not null;

create or replace view public.my_community_wins with (security_invoker=true) as
select p.id as post_id, p.space_id, s.name as space_name, s.space_type, p.post_type, p.title, p.body,
       p.pinned, p.created_at, p.author_user_id,
       coalesce(p.imported_author,sa.display_name,c.first_name,'ReVitalized Member') as author_name,
       (select count(*) from public.community_comments cc where cc.post_id=p.id and cc.status='published') as comment_count,
       (select count(*) from public.community_reactions cr where cr.post_id=p.id) as reaction_count,
       p.imported_date_label, p.imported_position
from public.community_posts p join public.my_community_spaces s on s.space_id=p.space_id
left join public.staff_access sa on sa.user_id=p.author_user_id
left join public.contacts c on c.id=p.author_contact_id
where p.status='published' and p.post_type in ('win','testimonial')
order by p.created_at desc, p.imported_position asc nulls last, p.id desc;

create or replace view public.admin_community_feed with (security_invoker=true) as
select p.id as post_id, p.space_id, s.name as space_name, s.space_type, p.author_user_id, p.author_contact_id,
       coalesce(p.imported_author,sa.display_name,c.first_name,'ReVitalized Member') as author_name,
       p.post_type, p.title, p.body, p.status, p.pinned, p.created_at, p.updated_at,
       (select count(*) from public.community_comments cc where cc.post_id=p.id and cc.status='published') as comment_count,
       (select count(*) from public.community_reactions cr where cr.post_id=p.id) as reaction_count
from public.community_posts p join public.community_spaces s on s.id=p.space_id
left join public.staff_access sa on sa.user_id=p.author_user_id
left join public.contacts c on c.id=p.author_contact_id
order by p.pinned desc, p.created_at desc;

-- Internal, ungranted parser. The service entry point below checks the entire
-- file before this runs. No input can select a space, identity or post type.
create function private.insert_mighty_wins(p_capture text) returns integer
language plpgsql security invoker set search_path='' as $$
declare
  destination uuid;
  entry text;
  fields text[];
  ordinal integer := 0;
  inserted integer := 0;
begin
  select id into strict destination from public.community_spaces
    where space_key='program:holistic-foundations' and space_type='program'
      and program_code='holistic-foundations' and status='active' for share;

  for entry in
    select part from string_to_table(p_capture, E'\nAUTHOR: ') with ordinality as sections(part, n)
    where n > 1 order by n
  loop
    ordinal := ordinal + 1;
    -- Restore the newline consumed by the next AUTHOR marker before
    -- matching a complete separator line. Post 120 ends at the batch heading.
    entry := split_part(split_part(entry || E'\n', E'\n---\n', 1), E'\n## Batch 7 (', 1);
    fields := regexp_match(entry, '^([^\n]+)\nDATE: ((?:Updated )?[A-Z][a-z]{2} [0-9]{1,2}, [0-9]{4})\nBODY:\n(.+)$');
    if fields is null then raise invalid_parameter_value; end if;

    insert into public.community_posts
      (space_id,post_type,body,imported_author,imported_date_label,imported_position,created_at)
    values (destination,'win',fields[3],fields[1],fields[2],ordinal,
      replace(fields[2],'Updated ','')::date::timestamp at time zone 'UTC')
    on conflict (imported_author, imported_date_label, extensions.digest(body,'sha256'))
      where imported_author is not null do nothing;
    if found then inserted := inserted + 1; end if;
  end loop;
  if ordinal <> 129 then raise invalid_parameter_value; end if;
  return inserted;
end $$;
revoke all on function private.insert_mighty_wins(text) from public,anon,authenticated,service_role;

-- The preview service has no direct access to the community tables. Delegate
-- only this exact file, with no member identity and no data returned.
create function private.import_mighty_wins(p_capture text) returns integer
language plpgsql security definer set search_path='' as $$
declare
  inserted integer;
  actual text;
begin
  if auth.uid() is not null then raise insufficient_privilege; end if;
  if encode(sha256(convert_to(p_capture,'UTF8')),'hex') is distinct from
    '968fd2d255a327004f862a1d9cdd4cfe3f8364b5d61b6b6ff6ab86938abe5c1c'
  then raise invalid_parameter_value; end if;
  inserted := private.insert_mighty_wins(p_capture);

  -- Independently derived from the source. Roll back on any difference,
  -- including a missing row, changed date, extra separator or lost whitespace.
  select encode(sha256(convert_to(string_agg(
    imported_position::text || chr(31) || imported_author || chr(31) || imported_date_label ||
    chr(31) || to_char(created_at at time zone 'UTC','YYYY-MM-DD') || chr(31) || body,
    chr(30) order by imported_position), 'UTF8')), 'hex')
  into actual from public.community_posts
  where imported_position is not null and space_id = (
    select id from public.community_spaces where space_key='program:holistic-foundations'
  );
  if actual is distinct from '74695e14d3490c20e13292ed2e1d67f30b2ed3b91943fab1616b4e4e4c08be33'
  then raise exception 'Imported Wins differ from the capture'; end if;
  return inserted;
end $$;

create function public.import_mighty_wins(p_capture text) returns integer
language sql security invoker set search_path='' as $$
  select private.import_mighty_wins(p_capture);
$$;
revoke all on function private.import_mighty_wins(text),public.import_mighty_wins(text)
  from public,anon,authenticated,service_role;
grant execute on function private.import_mighty_wins(text),public.import_mighty_wins(text) to service_role;
notify pgrst,'reload schema';
commit;
