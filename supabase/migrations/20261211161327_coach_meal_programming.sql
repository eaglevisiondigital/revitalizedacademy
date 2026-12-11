-- Nutrition and explicitly scoped coach tools share the same client entitlement.
-- Callers must separately bind the contact to the member or authorize the coach.
create function private.coaching_member_entitled(p_contact_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.client_access ca
    join public.client_memberships m on m.id = ca.membership_id
      and m.primary_contact_id = ca.contact_id and m.status = 'active'
    left join public.journey_enrollment_activations a on a.id = m.activation_id and a.contact_id = ca.contact_id
    where ca.contact_id = p_contact_id and ca.user_id is not null and ca.status = 'active' and not ca.needs_onboarding_claim
      and case when m.activation_id is not null then a.access_status = 'active' and private.enrollment_gates_complete(a)
        else exists(select from public.contact_tags t where t.contact_id = ca.contact_id and t.tag = 'client') end
  );
$$;
revoke all on function private.coaching_member_entitled(uuid) from public, anon, authenticated;

create function public.get_my_client_nutrition_contact()
returns uuid language sql stable security definer set search_path = '' as $$
  select ca.contact_id from public.client_access ca
  where ca.user_id = (select auth.uid()) and private.coaching_member_entitled(ca.contact_id);
$$;
revoke all on function public.get_my_client_nutrition_contact() from public, anon;
grant execute on function public.get_my_client_nutrition_contact() to authenticated;

create or replace function private.client_nutrition_membership()
returns public.client_access language plpgsql stable set search_path = '' as $$
declare
  access public.client_access%rowtype;
begin
  select ca.* into access from public.client_access ca
  where ca.contact_id = public.get_my_client_nutrition_contact() and ca.user_id = (select auth.uid());
  if access.contact_id is null then
    raise exception 'Client nutrition access required' using errcode = '42501';
  end if;
  return access;
end;
$$;

create function private.client_meal_plan_day(p_contact_id uuid, p_log_date date)
returns jsonb language sql stable set search_path = '' as $$
  SELECT jsonb_build_object(
    'title', assigned.title,
    'notes', assigned.notes,
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'title', coalesce(item.custom_title, recipe.title),
        'meal_slot', item.meal_slot,
        'notes', item.notes,
        'recipe', CASE WHEN methodology.id IS NOT NULL THEN jsonb_build_object(
          'image_url', recipe.image_url,
          'image_alt', recipe.image_alt,
          'nutrition', (
            SELECT coalesce(jsonb_object_agg(nutrient.key, nutrient.value), '{}'::jsonb)
            FROM jsonb_each(CASE WHEN jsonb_typeof(recipe.nutrition) = 'object' THEN recipe.nutrition ELSE '{}'::jsonb END) AS nutrient
            WHERE nutrient.key IN ('energy_kcal', 'protein_g', 'carbohydrate_g', 'fat_g', 'fiber_g', 'water_g')
              AND jsonb_typeof(nutrient.value) = 'number'
          )
        ) END
      ) ORDER BY item.sort_order, item.id)
      FROM public.client_meal_plan_items AS item
      LEFT JOIN public.recipes AS recipe ON recipe.id = item.recipe_id AND recipe.status = 'published'
      LEFT JOIN public.nutrition_methodologies AS methodology
        ON methodology.id = recipe.methodology_id AND methodology.status = 'published'
      WHERE item.meal_plan_id = assigned.id
        AND item.contact_id = p_contact_id
        AND item.scheduled_date = p_log_date
    ), '[]'::jsonb)
  )
  FROM public.client_meal_plans AS assigned
  WHERE assigned.contact_id = p_contact_id
    AND assigned.status = 'active'
  ORDER BY assigned.starts_on DESC, assigned.created_at DESC, assigned.id
  LIMIT 1;
$$;
revoke all on function private.client_meal_plan_day(uuid,date) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_my_client_nutrition(p_log_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  access public.client_access := private.client_nutrition_membership();
  plan jsonb;
BEGIN
  IF p_log_date IS NULL OR NOT isfinite(p_log_date) THEN
    RAISE EXCEPTION 'Diary date required' USING ERRCODE = '22023';
  END IF;

  plan := private.client_meal_plan_day(access.contact_id, p_log_date);

  RETURN jsonb_build_object(
    'day', private.client_nutrition_day(access.contact_id, p_log_date)
      || jsonb_build_object('targets', private.client_nutrition_targets(access.contact_id)),
    'sources', private.client_nutrition_sources(),
    'trends', private.client_nutrition_trends(access.contact_id, p_log_date, 7),
    'plan', plan
  );
END;
$function$;


create function public.coach_get_client_meals(p_contact_id uuid, p_day date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  diary jsonb;
begin
  if p_day is null or not isfinite(p_day) then
    raise exception 'A valid day is required' using errcode = '22023';
  end if;
  -- Apply the care-team and minor-consent boundary used by the client dashboard.
  if private.client_surface_staff_access(p_contact_id) is not true then
    raise exception 'Client nutrition is outside your care team' using errcode = '42501';
  end if;
  diary := private.client_nutrition_day(p_contact_id, p_day);
  return jsonb_build_object(
    'day', diary,
    'plan', private.client_meal_plan_day(p_contact_id, p_day),
    'can_program', private.staff_has_permission(auth.uid(), 'coaching.manage')
      and private.coaching_member_entitled(p_contact_id)
  );
end;
$$;
revoke all on function public.coach_get_client_meals(uuid,date) from public, anon;
grant execute on function public.coach_get_client_meals(uuid,date) to authenticated;

create function public.coach_add_client_meal(
  p_contact_id uuid, p_day date, p_slot text, p_name text, p_recipe_id uuid, p_notes text, p_request_id uuid
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  membership_id uuid;
  plan_id uuid;
  meal_name text := nullif(btrim(p_name), '');
  meal_notes text := nullif(btrim(p_notes), '');
  existing public.client_meal_plan_items%rowtype;
begin
  if (private.client_surface_staff_access(p_contact_id)
    and private.staff_has_permission(auth.uid(), 'coaching.manage')) is not true then
    raise exception 'Coaching access required' using errcode = '42501';
  end if;
  select ca.membership_id into membership_id from public.client_access ca
  where ca.contact_id = p_contact_id and private.coaching_member_entitled(ca.contact_id)
  for update of ca;
  if membership_id is null then
    raise exception 'Active client membership required' using errcode = '42501';
  end if;
  if p_request_id is null or p_day is null or not isfinite(p_day)
    or p_slot is null or p_slot not in ('breakfast','lunch','dinner','snack','other')
    or (meal_name is null and p_recipe_id is null)
    or length(meal_name) > 160 or length(meal_notes) > 2000 then
    raise exception 'Invalid meal details' using errcode = '22023';
  end if;
  select i.* into existing from public.client_meal_plan_items i where i.id = p_request_id;
  if found then
    if existing.contact_id = p_contact_id and existing.scheduled_date = p_day
      and existing.meal_slot = p_slot and existing.recipe_id is not distinct from p_recipe_id
      and existing.custom_title is not distinct from meal_name and existing.notes is not distinct from meal_notes then
      return existing.id;
    end if;
    raise exception 'The request cannot be reused' using errcode = '22023';
  end if;
  if p_recipe_id is not null and not exists (
    select from public.recipes r join public.nutrition_methodologies n on n.id=r.methodology_id
    where r.id=p_recipe_id and r.status='published' and n.status='published'
  ) then
    raise exception 'Choose a published recipe' using errcode = '22023';
  end if;

  select p.id into plan_id from public.client_meal_plans p
  where p.contact_id=p_contact_id and p.status='active'
  order by p.starts_on desc, p.created_at desc, p.id limit 1 for update;
  if plan_id is null then
    insert into public.client_meal_plans(contact_id,membership_id,assigned_by,title,starts_on,status)
    values(p_contact_id,membership_id,auth.uid(),'Coaching meal plan',p_day,'active')
    returning id into plan_id;
  else
    update public.client_meal_plans p set starts_on=least(p.starts_on,p_day),
      ends_on=case when p.ends_on is not null then greatest(p.ends_on,p_day) end, updated_at=now()
      where p.id=plan_id;
  end if;
  insert into public.client_meal_plan_items(id,meal_plan_id,contact_id,scheduled_date,meal_slot,recipe_id,custom_title,notes)
  values(p_request_id,plan_id,p_contact_id,p_day,p_slot,p_recipe_id,meal_name,meal_notes);
  insert into public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata)
  values(p_contact_id,'meal_plan_assigned','Meal added to client plan',auth.uid(),
    jsonb_build_object('meal_plan_id',plan_id,'meal_item_id',p_request_id,'scheduled_date',p_day));
  return p_request_id;
end;
$$;
revoke all on function public.coach_add_client_meal(uuid,date,text,text,uuid,text,uuid) from public, anon;
grant execute on function public.coach_add_client_meal(uuid,date,text,text,uuid,text,uuid) to authenticated;
