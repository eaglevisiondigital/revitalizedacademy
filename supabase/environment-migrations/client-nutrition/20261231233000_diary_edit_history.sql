-- Requires the member personal foods migration. Keep historical portions and ownership.
begin;

create function public.edit_my_diary_entry(
  p_id uuid, p_date date, p_previous_quantity numeric, p_previous_slot text,
  p_previous_note text, p_quantity numeric, p_slot text, p_note text
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  access public.client_access := private.client_nutrition_membership();
  actor uuid := auth.uid();
  entry public.nutrition_diary_items;
  profile jsonb;
begin
  if actor is null or access.user_id is distinct from actor or access.contact_id is null then
    raise exception 'Diary access required' using errcode='42501';
  end if;
  select * into entry from public.nutrition_diary_items d
  where d.id=p_id and d.contact_id=access.contact_id and d.created_by=actor
    and d.source='member' and d.log_date=p_date and d.quantity=p_previous_quantity
    and d.meal_slot=p_previous_slot and coalesce(d.note,'')=coalesce(p_previous_note,'')
  for update;
  if not found then return false; end if;
  if entry.quantity<=0 or p_quantity is null or p_quantity not between 0.01 and 100
    or p_slot is null or p_slot not in ('breakfast','lunch','dinner','snack','supplement','other','water')
    or (entry.meal_slot='water')<>(p_slot='water') or length(p_note)>240 then
    raise exception 'Invalid entry' using errcode='22023';
  end if;
  profile := entry.nutrient_snapshot;
  if p_quantity<>entry.quantity then
    if entry.meal_slot='water' or jsonb_typeof(profile) is distinct from 'object'
      or exists(select 1 from jsonb_each(profile) n where jsonb_typeof(n.value)<>'number') then
      raise exception 'Cannot scale this portion' using errcode='22023';
    end if;
    select coalesce(jsonb_object_agg(n.key,round((n.value #>> '{}')::numeric*p_quantity/entry.quantity,6)), '{}'::jsonb)
      into profile from jsonb_each(entry.nutrient_snapshot) n;
  end if;
  update public.nutrition_diary_items set quantity=p_quantity,meal_slot=p_slot,
    note=nullif(btrim(p_note),''),nutrient_snapshot=profile,updated_at=now()
  where id=entry.id;
  return found;
end $$;
revoke all on function public.edit_my_diary_entry(uuid,date,numeric,text,text,numeric,text,text) from public,anon;
grant execute on function public.edit_my_diary_entry(uuid,date,numeric,text,text,numeric,text,text) to authenticated;

CREATE OR REPLACE FUNCTION public.get_my_nutrition_library()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  access public.client_access := private.client_nutrition_membership();
  actor uuid := auth.uid();
  foods jsonb;
  recent jsonb;
BEGIN
  SELECT jsonb_agg(f.food || jsonb_build_object('id',f.id) ORDER BY f.created_at DESC, f.id)
  INTO foods FROM private.member_personal_foods f
  WHERE f.contact_id=access.contact_id AND f.created_by=actor;

  -- Diary snapshots are for the whole quantity. Convert the latest occurrence
  -- of each label back to one serving before offering a repeat or a favorite.
  WITH named AS (
    SELECT d.*, coalesce(nullif(btrim(d.custom_label),''),f.name,r.title) as display_label
    FROM public.nutrition_diary_items d
    LEFT JOIN public.food_catalog f ON f.id=d.food_id
    LEFT JOIN public.recipes r ON r.id=d.recipe_id
    WHERE d.contact_id=access.contact_id AND d.created_by=actor
      AND d.source IN ('member','barcode','photo','voice')
      AND d.meal_slot<>'water' AND d.quantity > 0
      AND jsonb_typeof(d.nutrient_snapshot)='object' AND d.nutrient_snapshot <> '{}'::jsonb
  ), latest AS (
    SELECT DISTINCT ON (d.recipe_id,d.food_id,lower(d.display_label)) d.*
    FROM named d WHERE length(d.display_label) BETWEEN 1 AND 120
    ORDER BY d.recipe_id,d.food_id,lower(d.display_label), d.log_date DESC, d.created_at DESC, d.id DESC
  ), recent_items AS (
    SELECT * FROM latest ORDER BY log_date DESC, created_at DESC, id DESC LIMIT 20
  )
  SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'id',d.id, 'name',d.display_label, 'is_recipe',d.recipe_id IS NOT NULL, 'meal_slot',d.meal_slot, 'quantity',d.quantity,
    'note',left(d.note,240), 'nutrition',p.profile,
    'grams_per_serving',CASE WHEN lower(d.serving_unit) IN ('g','gram','grams') THEN d.serving_quantity END
  )) ORDER BY d.log_date DESC, d.created_at DESC, d.id DESC)
  INTO recent FROM recent_items d
  CROSS JOIN LATERAL (
    SELECT jsonb_object_agg(n.key, round((n.value #>> '{}')::numeric / d.quantity, 12)) AS profile
    FROM jsonb_each(d.nutrient_snapshot) n
    JOIN public.nutrition_nutrient_catalog c ON c.nutrient_key=n.key AND c.active
    WHERE jsonb_typeof(n.value)='number'
  ) p WHERE p.profile IS NOT NULL;
  RETURN jsonb_build_object(
    'foods', coalesce(foods,'[]'::jsonb), 'recent', coalesce(recent,'[]'::jsonb)
  );
END;
$$;
revoke all on function public.get_my_nutrition_library() from public,anon;
grant execute on function public.get_my_nutrition_library() to authenticated;
notify pgrst, 'reload schema';
commit;
