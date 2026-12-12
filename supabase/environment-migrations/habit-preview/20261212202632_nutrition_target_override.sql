-- Requires the nutrition engine, target/trend RPCs and staff_access.is_coach.
-- Keep this grant local to client nutrient targets. A global plan.override grant
-- would also enable unrelated methodology, journey and health metric changes.
begin;

create function private.can_override_client_nutrition(p_contact_id uuid)
returns boolean
language sql stable security invoker set search_path = ''
as $$
  select private.active_staff_session() and exists (
    select 1
    from public.staff_access s
    where s.user_id = (select auth.uid())
      and s.status = 'active'
      and s.onboarding_status in ('complete','waived')
      and private.staff_can_access_contact(s.user_id, p_contact_id)
      and (
        -- Preserve the existing scoped write-only grant. It never grants read access.
        private.staff_has_permission(s.user_id, 'plan.override')
        or (
          -- The new role-based path also requires private health access. An
          -- explicit user-level denial continues to override role defaults.
          (s.role in ('owner','coach') or s.is_coach)
          and private.staff_has_permission(s.user_id, 'health.private.view')
          and not exists (
            select 1 from public.staff_permission_overrides o
            where o.user_id = s.user_id and o.permission_key = 'plan.override' and not o.allowed
          )
        )
      )
  );
$$;
revoke all on function private.can_override_client_nutrition(uuid) from public, anon, authenticated, service_role;

-- Compute the capability once per authorized snapshot. Keep the existing array
-- contract and the environment's own effective target ranking and defaults.
create function private.read_client_nutrition_targets(p_contact_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_can_override boolean;
begin
  if not private.active_staff_session()
     or not private.staff_has_permission(auth.uid(), 'health.private.view')
     or not private.staff_can_access_contact(auth.uid(), p_contact_id) then
    raise exception 'Not authorized to view client nutrition targets' using errcode = '42501';
  end if;

  v_can_override := private.can_override_client_nutrition(p_contact_id);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'nutrient_key', t.nutrient_key, 'name', t.name, 'unit', t.unit, 'category', t.category,
      'default_visible', t.default_visible, 'minimum', t.minimum_value, 'target', t.target_value,
      'maximum', t.maximum_value, 'source', t.source, 'can_override', v_can_override
    ) order by t.default_visible desc, t.name)
    from private.effective_nutrient_targets_for_contact(p_contact_id) t
  ), '[]'::jsonb);
end;
$$;

create function private.write_client_nutrient_target(
  p_contact_id uuid, p_nutrient_key text, p_minimum numeric, p_target numeric, p_maximum numeric, p_clear boolean
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_nutrient_id uuid;
  v_id uuid;
begin
  if not private.can_override_client_nutrition(p_contact_id) then
    raise exception 'Not authorized to modify client nutrition targets' using errcode = '42501';
  end if;

  select id into v_nutrient_id from public.nutrition_nutrient_catalog
  where nutrient_key = p_nutrient_key and (active or p_clear);

  if p_clear then
    update public.client_nutrient_targets set active = false, updated_at = now()
    where contact_id = p_contact_id and nutrient_id = v_nutrient_id and source = 'coach' and active
    returning id into v_id;
    return v_id;
  end if;

  if v_nutrient_id is null then raise exception 'Unknown nutrient'; end if;
  if p_minimum < 0 then raise exception 'Minimum cannot be negative'; end if;
  if p_target < 0 then raise exception 'Target cannot be negative'; end if;
  if p_maximum < 0 then raise exception 'Maximum cannot be negative'; end if;
  if 'NaN'::numeric in (p_minimum,p_target,p_maximum) or 'Infinity'::numeric in (p_minimum,p_target,p_maximum) then
    raise exception 'Nutrient targets must be finite';
  end if;

  insert into public.client_nutrient_targets (
    contact_id, nutrient_id, minimum_value, target_value, maximum_value, source, active, created_by
  ) values (
    p_contact_id, v_nutrient_id, p_minimum, p_target, p_maximum, 'coach', true, auth.uid()
  )
  on conflict (contact_id, nutrient_id, source) do update set
    minimum_value = excluded.minimum_value,
    target_value = excluded.target_value,
    maximum_value = excluded.maximum_value,
    active = true,
    updated_at = now()
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.admin_get_client_nutrition_targets(p_contact_id uuid)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.read_client_nutrition_targets(p_contact_id); $$;

create or replace function public.admin_set_client_nutrient_target(
  p_contact_id uuid, p_nutrient_key text, p_minimum numeric default null,
  p_target numeric default null, p_maximum numeric default null
)
returns uuid language sql security invoker set search_path = ''
as $$
  select private.write_client_nutrient_target(p_contact_id, p_nutrient_key, p_minimum, p_target, p_maximum, false);
$$;

create or replace function public.admin_clear_client_nutrient_target(p_contact_id uuid, p_nutrient_key text)
returns boolean language sql security invoker set search_path = ''
as $$
  select private.write_client_nutrient_target(p_contact_id, p_nutrient_key, null, null, null, true) is not null;
$$;

revoke all on function private.read_client_nutrition_targets(uuid),
  private.write_client_nutrient_target(uuid,text,numeric,numeric,numeric,boolean),
  public.admin_get_client_nutrition_targets(uuid),
  public.admin_set_client_nutrient_target(uuid,text,numeric,numeric,numeric),
  public.admin_clear_client_nutrient_target(uuid,text)
from public, anon, authenticated, service_role;

grant execute on function private.read_client_nutrition_targets(uuid),
  private.write_client_nutrient_target(uuid,text,numeric,numeric,numeric,boolean),
  public.admin_get_client_nutrition_targets(uuid),
  public.admin_set_client_nutrient_target(uuid,text,numeric,numeric,numeric),
  public.admin_clear_client_nutrient_target(uuid,text)
to authenticated;

commit;
