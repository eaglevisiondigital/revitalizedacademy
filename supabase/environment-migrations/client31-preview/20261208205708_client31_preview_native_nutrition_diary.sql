-- Isolated Client 31 preview. Adds the native diary API expected by PR 286.
-- Depends on the client nutrition projections and verified nutrient helper already deployed on that preview.
begin;

create function private.native_nutrition_member()
returns public.client_access language plpgsql stable set search_path = '' as $$
declare
  access public.client_access;
begin
  select ca.* into access from public.client_access ca where ca.user_id = (select auth.uid());
  if access.contact_id is null or (select private.full_member_access()) is not true
    or not exists (
      select 1 from public.membership_entitlements e
      where e.membership_id = access.membership_id and e.status = 'active'
        and e.entitlement_key in ('nutrition_plans', 'tracking')
    )
  then
    raise exception 'Nutrition diary access required' using errcode = '42501';
  end if;
  return access;
end;
$$;

create function private.native_nutrition_sources()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.native_nutrition_member();
  return private.client_nutrition_sources();
end;
$$;

create function private.native_nutrition_day(p_log_date date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  access public.client_access := private.native_nutrition_member();
  day date := coalesce(p_log_date, current_date);
begin
  if not isfinite(day) then
    raise exception 'Diary date required' using errcode = '22023';
  end if;
  return private.client_nutrition_day(access.contact_id, day)
    || jsonb_build_object('targets', private.client_nutrition_targets(access.contact_id));
end;
$$;

create function private.native_nutrition_trends(p_days integer, p_end_date date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  access public.client_access := private.native_nutrition_member();
  end_day date := coalesce(p_end_date, current_date);
begin
  if not isfinite(end_day) then
    raise exception 'Diary date required' using errcode = '22023';
  end if;
  return private.client_nutrition_trends(access.contact_id, end_day, greatest(1, least(coalesce(p_days, 7), 90)));
end;
$$;

create function private.log_native_nutrition_item(
  p_log_date date, p_meal_slot text, p_source_type text, p_source_id uuid, p_quantity numeric, p_note text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  access public.client_access := private.native_nutrition_member();
  day date := coalesce(p_log_date, current_date);
  label text;
  snapshot jsonb;
  scaled jsonb;
  food_id uuid;
  recipe_id uuid;
  serving_quantity numeric;
  serving_unit text;
  item_id uuid;
begin
  if not isfinite(day) or p_quantity is null or p_quantity <= 0
    or p_quantity::text in ('NaN', 'Infinity', '-Infinity') or length(p_note) > 240
    or p_meal_slot is null or p_meal_slot not in ('breakfast', 'lunch', 'dinner', 'snack', 'supplement', 'water', 'other')
  then
    raise exception 'Invalid diary entry' using errcode = '22023';
  end if;

  if p_source_type = 'food' then
    select f.id, f.name, private.client_food_verified_nutrition(f.nutrition, f.source_verified),
      coalesce(f.serving_size, 1), coalesce(f.serving_unit, 'serving')
    into food_id, label, snapshot, serving_quantity, serving_unit
    from public.food_catalog f
    join public.nutrition_methodologies m on m.id = f.methodology_id
    where f.id = p_source_id and f.active and m.status = 'published';
  elsif p_source_type = 'recipe' then
    select r.id, r.title, r.nutrition, 1, 'serving'
    into recipe_id, label, snapshot, serving_quantity, serving_unit
    from public.recipes r
    join public.nutrition_methodologies m on m.id = r.methodology_id
    where r.id = p_source_id and r.status = 'published' and m.status = 'published';
  end if;

  if label is null then
    raise exception 'Nutrition source is unavailable' using errcode = '22023';
  end if;

  select coalesce(jsonb_object_agg(n.key, round((n.value #>> '{}')::numeric * p_quantity, 6)), '{}')
  into scaled
  from jsonb_each(case when jsonb_typeof(snapshot) = 'object' then snapshot else '{}'::jsonb end) n
  where jsonb_typeof(n.value) = 'number';

  insert into public.nutrition_diary_items (
    contact_id, membership_id, log_date, meal_slot, food_id, recipe_id, custom_label,
    quantity, serving_quantity, serving_unit, nutrient_snapshot, source, note, created_by
  ) values (
    access.contact_id, access.membership_id, day, p_meal_slot, food_id, recipe_id, label,
    p_quantity, serving_quantity, serving_unit, scaled, 'member', nullif(btrim(p_note), ''), (select auth.uid())
  ) returning id into item_id;
  return item_id;
end;
$$;

create function private.delete_native_nutrition_item(p_item_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  access public.client_access := private.native_nutrition_member();
begin
  delete from public.nutrition_diary_items
  where id = p_item_id and contact_id = access.contact_id
    and source in ('member', 'photo') and created_by = (select auth.uid());
  return found;
end;
$$;

create function public.get_my_nutrition_sources()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.native_nutrition_sources();
$$;
create function public.get_my_nutrition_day(p_log_date date default current_date)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.native_nutrition_day(p_log_date);
$$;
create function public.get_my_nutrition_trends(p_days integer default 7, p_end_date date default current_date)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.native_nutrition_trends(p_days, p_end_date);
$$;
create function public.log_my_nutrition_item(
  p_log_date date, p_meal_slot text, p_source_type text, p_source_id uuid, p_quantity numeric default 1, p_note text default null
)
returns uuid language sql security invoker set search_path = '' as $$
  select private.log_native_nutrition_item(p_log_date, p_meal_slot, p_source_type, p_source_id, p_quantity, p_note);
$$;
create function public.delete_my_nutrition_item(p_item_id uuid)
returns boolean language sql security invoker set search_path = '' as $$
  select private.delete_native_nutrition_item(p_item_id);
$$;

revoke all on function private.native_nutrition_member() from public, anon, authenticated, service_role;
revoke all on function
  private.native_nutrition_sources(), private.native_nutrition_day(date), private.native_nutrition_trends(integer,date),
  private.log_native_nutrition_item(date,text,text,uuid,numeric,text), private.delete_native_nutrition_item(uuid),
  public.get_my_nutrition_sources(), public.get_my_nutrition_day(date), public.get_my_nutrition_trends(integer,date),
  public.log_my_nutrition_item(date,text,text,uuid,numeric,text), public.delete_my_nutrition_item(uuid)
from public, anon, authenticated, service_role;
grant execute on function
  private.native_nutrition_sources(), private.native_nutrition_day(date), private.native_nutrition_trends(integer,date),
  private.log_native_nutrition_item(date,text,text,uuid,numeric,text), private.delete_native_nutrition_item(uuid),
  public.get_my_nutrition_sources(), public.get_my_nutrition_day(date), public.get_my_nutrition_trends(integer,date),
  public.log_my_nutrition_item(date,text,text,uuid,numeric,text), public.delete_my_nutrition_item(uuid)
to authenticated;
commit;
