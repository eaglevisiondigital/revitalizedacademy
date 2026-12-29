begin;

-- Supply the existing member/profile-photo/profile-photo.js contract where
-- absent. Fail on a conflicting bucket or API rather than replacing it.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('member-profile-photos','member-profile-photos',false,2097152,array['image/jpeg']);

create table private.member_profile_photos (
  user_id uuid primary key references auth.users(id) on delete cascade,
  object_path text not null unique check (
    split_part(object_path,'/',1)=user_id::text
    and object_path ~ '^[0-9a-f-]{36}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$'
  )
);
alter table private.member_profile_photos enable row level security;
revoke all on private.member_profile_photos from public,anon,authenticated,service_role;
grant select on private.member_profile_photos to authenticated;

-- The current photo can be read by its owner or a paid reader of a
-- published comment in a shared active group. A roster alone is insufficient.
create policy member_comment_photo_viewer on private.member_profile_photos
for select to authenticated using (
  (select private.full_member_access()) and (
    user_id=(select auth.uid()) or exists (
      -- The name projection also checks the author's current access and
      -- membership. Never disclose a portrait behind a withheld byline.
      select from public.my_community_comments cc
      where cc.author_user_id=member_profile_photos.user_id and cc.author_name is not null
    )
  )
);

create policy member_profile_upload on storage.objects for insert to authenticated
with check (bucket_id='member-profile-photos' and (select private.full_member_access())
  and owner_id=(select auth.uid())::text
  and split_part(name,'/',1)=(select auth.uid())::text
  and name ~ '^[0-9a-f-]{36}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$');

create policy member_profile_download on storage.objects for select to authenticated
using (bucket_id='member-profile-photos' and exists (
  select from private.member_profile_photos photo
  where photo.object_path=objects.name and photo.user_id::text=objects.owner_id
));

-- Only authenticated uploads owned by the caller can become their profile.
-- A replacement unlinks the previous object from all new signing requests.
create function private.set_my_member_profile_photo(p_object_path text)
returns text language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid();
begin
  if actor is null or private.full_member_access() is not true or
    not exists (select from storage.objects o where o.bucket_id='member-profile-photos'
      and o.owner_id=actor::text and o.name=p_object_path and split_part(o.name,'/',1)=actor::text)
  then raise insufficient_privilege; end if;
  insert into private.member_profile_photos(user_id,object_path) values(actor,p_object_path)
  on conflict(user_id) do update set object_path=excluded.object_path;
  return p_object_path;
end $$;

create function public.set_my_member_profile_photo(p_object_path text)
returns text language sql security invoker set search_path='' as $$
  select private.set_my_member_profile_photo(p_object_path)
$$;
create function public.get_my_member_profile_photo()
returns text language sql stable security invoker set search_path='' as $$
  select object_path from private.member_profile_photos where user_id=(select auth.uid())
$$;
create function public.get_visible_member_profile_photos(p_user_ids uuid[])
returns table(user_id uuid,object_path text)
language sql stable security invoker set search_path='' as $$
  select photo.user_id,photo.object_path from private.member_profile_photos photo
  where cardinality(p_user_ids) between 1 and 30 and photo.user_id=any(p_user_ids)
$$;
revoke all on function private.set_my_member_profile_photo(text), public.set_my_member_profile_photo(text),
  public.get_my_member_profile_photo(),public.get_visible_member_profile_photos(uuid[])
  from public,anon,authenticated,service_role;
grant execute on function private.set_my_member_profile_photo(text), public.set_my_member_profile_photo(text),
  public.get_my_member_profile_photo(),public.get_visible_member_profile_photos(uuid[]) to authenticated;
notify pgrst,'reload schema';
commit;
