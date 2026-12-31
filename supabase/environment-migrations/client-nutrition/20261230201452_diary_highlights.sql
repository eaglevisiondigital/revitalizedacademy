-- Track 3 diary and care-team access helpers must already be installed.
-- The ordering is independent of numeric targets. No food or goal is changed.
begin;
create table private.diary_highlights (
  contact_id uuid primary key references public.contacts(id) on delete cascade,
  nutrient_keys text[] not null check (cardinality(nutrient_keys) > 0),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table private.diary_highlights enable row level security;
revoke all on private.diary_highlights from public, anon, authenticated, service_role;

create function private.diary_highlight_keys(p_contact_id uuid)
returns text[] language sql stable security invoker set search_path = '' as $$
  select array(
    select k.name
    from private.diary_highlights h
      cross join lateral unnest(h.nutrient_keys) with ordinality k(name,position)
      join public.nutrition_nutrient_catalog n on n.nutrient_key = k.name and n.active
    where h.contact_id = p_contact_id
    order by k.position
  )
$$;

create function private.require_diary_coach(p_contact_id uuid, p_edit boolean)
returns void language plpgsql stable security invoker set search_path = '' as $$
begin
  if (auth.uid() is not null
      and private.active_staff_session()
      and private.staff_has_permission(auth.uid(), 'health.private.view')
      and private.staff_has_permission(auth.uid(), 'coaching.view')
      and (p_edit is false or private.staff_has_permission(auth.uid(), 'plan.override')
        or private.staff_has_permission(auth.uid(), 'health.progress.manage'))
      and private.staff_can_access_contact(auth.uid(), p_contact_id)
      and exists (
        select 1 from public.client_coach_assignments a
        where a.contact_id = p_contact_id and a.coach_user_id = auth.uid()
          and a.status = 'active' and (a.ended_at is null or a.ended_at > now())
      )
      and private.client_surface_staff_access(p_contact_id)
      and private.coaching_member_entitled(p_contact_id)) is not true then
    raise exception 'Coach access required' using errcode = '42501';
  end if;
end $$;

create function public.get_my_diary_highlights()
returns text[] language plpgsql stable security definer set search_path = '' as $$
declare
  access public.client_access := private.client_nutrition_membership();
begin
  if auth.uid() is null or access.contact_id is null or access.user_id is distinct from auth.uid() then
    raise exception 'Active diary access required' using errcode = '42501';
  end if;
  return private.diary_highlight_keys(access.contact_id);
end $$;

create function public.coach_get_diary_highlights(p_contact_id uuid)
returns text[] language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_diary_coach(p_contact_id, false);
  return private.diary_highlight_keys(p_contact_id);
end $$;

create function public.coach_set_diary_highlights(p_contact_id uuid, p_nutrient_keys text[])
returns text[] language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_diary_coach(p_contact_id, true);
  -- Every key must occur exactly once and resolve to an active nutrient.
  if p_nutrient_keys is null or array_ndims(p_nutrient_keys) > 1 or
      cardinality(p_nutrient_keys) <> (
        select count(distinct n.nutrient_key)
        from public.nutrition_nutrient_catalog n
        where n.active and n.nutrient_key = any(p_nutrient_keys)
      ) then
    raise exception 'Choose each active nutrient once' using errcode = '22023';
  end if;
  if cardinality(p_nutrient_keys) = 0 then
    delete from private.diary_highlights where contact_id = p_contact_id;
  else
    insert into private.diary_highlights(contact_id,nutrient_keys,updated_by)
      values(p_contact_id,p_nutrient_keys,auth.uid())
    on conflict (contact_id) do update set nutrient_keys=excluded.nutrient_keys,
      updated_by=excluded.updated_by,updated_at=now();
  end if;
  return private.diary_highlight_keys(p_contact_id);
end $$;

revoke all on function private.diary_highlight_keys(uuid), private.require_diary_coach(uuid,boolean),
  public.get_my_diary_highlights(), public.coach_get_diary_highlights(uuid),
  public.coach_set_diary_highlights(uuid,text[]) from public, anon, authenticated, service_role;
grant execute on function public.get_my_diary_highlights(), public.coach_get_diary_highlights(uuid),
  public.coach_set_diary_highlights(uuid,text[]) to authenticated;
notify pgrst, 'reload schema';
commit;
