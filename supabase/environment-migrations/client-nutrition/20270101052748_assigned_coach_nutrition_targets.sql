-- Track 3. Resolve the portal flag and both writes with the same client scope.
-- Replacing the existing RPCs in place preserves their owners and execute grants.
begin;

create function private.can_edit_client_nutrition_targets(p_contact_id uuid)
returns boolean language sql stable security invoker set search_path = '' as $$
  select (
    auth.uid() is not null
    and p_contact_id is not null
    and private.active_staff_session()
    and private.staff_can_access_contact(auth.uid(), p_contact_id)
    and (
      -- Keep existing explicit plan administrators within their contact scope.
      (private.staff_has_permission(auth.uid(), 'plan.override')
        and exists (
          select 1 from public.staff_access s
          where s.user_id = auth.uid() and s.status = 'active' and s.role <> 'coach'
        ))
      or (
        (private.staff_has_permission(auth.uid(), 'health.progress.manage')
          or private.staff_has_permission(auth.uid(), 'plan.override'))
        and private.staff_has_permission(auth.uid(), 'health.private.view')
        and private.staff_has_permission(auth.uid(), 'coaching.view')
        and private.client_surface_staff_access(p_contact_id)
        and private.coaching_member_entitled(p_contact_id)
        -- CRM access, including an open follow-up, is not a coach assignment.
        and exists (
          select 1 from public.client_coach_assignments a
          where a.coach_user_id = auth.uid() and a.contact_id = p_contact_id
            and a.status = 'active' and a.assigned_at <= now()
            and (a.ended_at is null or a.ended_at > now())
            and (a.membership_id is null or exists (
              select 1 from public.client_memberships m
              where m.id = a.membership_id and m.primary_contact_id = p_contact_id
                and m.status = 'active'
            ))
        )
      )
    )
  ) is true
$$;

revoke all on function private.can_edit_client_nutrition_targets(uuid)
  from public, anon, authenticated, service_role;

create or replace function public.admin_get_client_nutrition_targets(p_contact_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  can_edit boolean;
begin
  if (auth.uid() is not null and p_contact_id is not null
      and private.active_staff_session()
      and private.staff_has_permission(auth.uid(), 'health.private.view')
      and private.staff_can_access_contact(auth.uid(), p_contact_id)) is not true then
    raise exception 'Not authorized to view client nutrition targets' using errcode = '42501';
  end if;

  can_edit := private.can_edit_client_nutrition_targets(p_contact_id);
  return (
    select coalesce(jsonb_agg(item || jsonb_build_object('can_override', can_edit)
                              order by ordinal), '[]'::jsonb)
    from jsonb_array_elements(private.client_nutrition_targets(p_contact_id))
      with ordinality as targets(item, ordinal)
  );
end;
$$;

create or replace function public.admin_set_client_nutrient_target(
  p_contact_id uuid, p_nutrient_key text, p_minimum numeric default null,
  p_target numeric default null, p_maximum numeric default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_nutrient_id uuid;
  v_id uuid;
begin
  if private.can_edit_client_nutrition_targets(p_contact_id) is not true then
    raise exception 'Not authorized to modify client nutrition targets' using errcode = '42501';
  end if;
  if p_minimum < 0 or p_minimum::text in ('NaN', 'Infinity') then raise exception 'Invalid minimum'; end if;
  if p_target < 0 or p_target::text in ('NaN', 'Infinity') then raise exception 'Invalid target'; end if;
  if p_maximum < 0 or p_maximum::text in ('NaN', 'Infinity') then raise exception 'Invalid maximum'; end if;

  select id into v_nutrient_id
  from public.nutrition_nutrient_catalog
  where nutrient_key=p_nutrient_key and active=true;

  if v_nutrient_id is null then raise exception 'Unknown nutrient'; end if;

  insert into public.client_nutrient_targets(
    contact_id,nutrient_id,minimum_value,target_value,maximum_value,source,active,created_by
  ) values (
    p_contact_id,v_nutrient_id,p_minimum,p_target,p_maximum,'coach',true,(select auth.uid())
  )
  on conflict (contact_id,nutrient_id,source)
  do update set
    minimum_value=excluded.minimum_value,
    target_value=excluded.target_value,
    maximum_value=excluded.maximum_value,
    active=true,
    updated_at=now()
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.admin_clear_client_nutrient_target(p_contact_id uuid, p_nutrient_key text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_nutrient_id uuid;
begin
  if private.can_edit_client_nutrition_targets(p_contact_id) is not true then
    raise exception 'Not authorized to modify client nutrition targets' using errcode = '42501';
  end if;

  select id into v_nutrient_id
  from public.nutrition_nutrient_catalog
  where nutrient_key=p_nutrient_key;

  update public.client_nutrient_targets
  set active=false,updated_at=now()
  where contact_id=p_contact_id
    and nutrient_id=v_nutrient_id
    and source='coach'
    and active=true;

  return found;
end;
$$;

notify pgrst, 'reload schema';
commit;
