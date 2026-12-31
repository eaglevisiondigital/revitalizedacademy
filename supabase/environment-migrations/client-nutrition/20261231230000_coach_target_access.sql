-- Requires 20261230201452_diary_highlights.sql. No role or table grants.
begin;

create or replace function private.can_edit_nutrition_targets(p_contact_id uuid)
returns boolean language plpgsql stable security invoker set search_path = '' as $$
begin
  if (auth.uid() is not null and private.active_staff_session()
      and private.staff_can_access_contact(auth.uid(), p_contact_id)) is not true then
    return false;
  end if;
  if private.staff_has_permission(auth.uid(), 'plan.override') then
    return true;
  end if;
  -- Includes private health access, coaching, progress management,
  -- current assignment and membership checks. Deny on a scoped refusal.
  perform private.require_diary_coach(p_contact_id, true);
  return true;
exception when insufficient_privilege then
  return false;
end $$;
revoke all on function private.can_edit_nutrition_targets(uuid) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_get_client_nutrition_targets(p_contact_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  editable boolean;
begin
  if (auth.uid() is not null and private.active_staff_session() and private.staff_has_permission((select auth.uid()),'health.private.view')
     and private.staff_can_access_contact((select auth.uid()),p_contact_id)) is not true then
    raise exception 'Not authorized to view client nutrition targets';
  end if;

  editable := private.can_edit_nutrition_targets(p_contact_id);
  return (
    select coalesce(jsonb_agg(item || jsonb_build_object('can_override', editable) order by pos), '[]'::jsonb)
    from jsonb_array_elements(private.client_nutrition_targets(p_contact_id))
      with ordinality as targets(item,pos)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_set_client_nutrient_target(p_contact_id uuid, p_nutrient_key text, p_minimum numeric DEFAULT NULL::numeric, p_target numeric DEFAULT NULL::numeric, p_maximum numeric DEFAULT NULL::numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_nutrient_id uuid;
  v_id uuid;
begin
  if private.can_edit_nutrition_targets(p_contact_id) is not true then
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
$function$;

CREATE OR REPLACE FUNCTION public.admin_clear_client_nutrient_target(p_contact_id uuid, p_nutrient_key text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_nutrient_id uuid;
begin
  if private.can_edit_nutrition_targets(p_contact_id) is not true then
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
$function$;

revoke all on function public.admin_get_client_nutrition_targets(uuid),
  public.admin_set_client_nutrient_target(uuid,text,numeric,numeric,numeric),
  public.admin_clear_client_nutrient_target(uuid,text) from public, anon;
grant execute on function public.admin_get_client_nutrition_targets(uuid),
  public.admin_set_client_nutrient_target(uuid,text,numeric,numeric,numeric),
  public.admin_clear_client_nutrient_target(uuid,text) to authenticated;
notify pgrst, 'reload schema';
commit;
