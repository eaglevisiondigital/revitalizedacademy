BEGIN;

CREATE FUNCTION public.log_my_client_manual_nutrition(
  p_request_id uuid, p_log_date date, p_meal_slot text, p_label text,
  p_quantity numeric, p_nutrients jsonb, p_note text DEFAULT NULL
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  access public.client_access := private.client_nutrition_membership();
  actor uuid := (SELECT auth.uid());
  label text := nullif(btrim(p_label), '');
  note_text text := nullif(btrim(p_note), '');
  snapshot jsonb;
  item_id uuid;
BEGIN
  IF p_request_id IS NULL OR p_log_date IS NULL OR NOT isfinite(p_log_date)
    OR p_meal_slot IS NULL OR p_meal_slot NOT IN ('breakfast','lunch','dinner','snack','supplement','water','other')
    OR label IS NULL OR length(label) > 120 OR length(note_text) > 240
    OR p_quantity IS NULL OR p_quantity < 0.01 OR p_quantity > 100
    OR jsonb_typeof(p_nutrients) IS DISTINCT FROM 'object'
    OR NOT p_nutrients ?& ARRAY['energy_kcal','protein_g','carbohydrate_g','fat_g'] THEN
    RAISE EXCEPTION 'Invalid manual nutrition entry' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT FROM jsonb_each(p_nutrients) AS n
    WHERE CASE WHEN jsonb_typeof(n.value) <> 'number' THEN true
      ELSE (n.value #>> '{}')::numeric NOT BETWEEN 0 AND CASE n.key
        WHEN 'energy_kcal' THEN 10000 WHEN 'protein_g' THEN 1000
        WHEN 'carbohydrate_g' THEN 1500 WHEN 'fat_g' THEN 1000 WHEN 'fiber_g' THEN 500
        ELSE -1 END END
  ) THEN
    RAISE EXCEPTION 'Invalid manual nutrient amount' USING ERRCODE = '22023';
  END IF;

  SELECT jsonb_object_agg(n.key, round((n.value #>> '{}')::numeric * p_quantity, 6))
  INTO snapshot FROM jsonb_each(p_nutrients) AS n;

  INSERT INTO public.nutrition_diary_items (
    id, contact_id, membership_id, log_date, meal_slot, custom_label, quantity,
    serving_quantity, serving_unit, nutrient_snapshot, source, note, created_by
  ) VALUES (
    p_request_id, access.contact_id, access.membership_id, p_log_date, p_meal_slot, label, p_quantity,
    1, 'serving', snapshot, 'member', note_text, actor
  ) ON CONFLICT (id) DO NOTHING RETURNING id INTO item_id;

  IF item_id IS NULL THEN
    SELECT item.id INTO item_id FROM public.nutrition_diary_items AS item
    WHERE item.id = p_request_id AND item.contact_id = access.contact_id AND item.created_by = actor
      AND item.source = 'member' AND item.food_id IS NULL AND item.recipe_id IS NULL
      AND item.log_date = p_log_date AND item.meal_slot = p_meal_slot AND item.custom_label = label
      AND item.quantity = p_quantity AND item.nutrient_snapshot = snapshot
      AND item.note IS NOT DISTINCT FROM note_text;
    IF item_id IS NULL THEN
      RAISE EXCEPTION 'Invalid manual nutrition entry' USING ERRCODE = '22023';
    END IF;
  END IF;
  RETURN item_id;
END;
$$;

REVOKE ALL ON FUNCTION public.log_my_client_manual_nutrition(uuid,date,text,text,numeric,jsonb,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.log_my_client_manual_nutrition(uuid,date,text,text,numeric,jsonb,text) TO authenticated;

create or replace function private.effective_nutrient_targets_for_contact(p_contact_id uuid)
returns table(
  nutrient_key text,
  name text,
  unit text,
  category text,
  default_visible boolean,
  minimum_value numeric,
  target_value numeric,
  maximum_value numeric,
  source text
)
language sql
stable
security definer
set search_path=''
as $$
  with active_methodology as (
    select t.methodology_id
    from public.client_meal_plans cmp
    join public.meal_plan_templates t on t.id=cmp.template_id
    where cmp.contact_id=p_contact_id
      and cmp.status='active'
      and cmp.starts_on<=current_date
      and (cmp.ends_on is null or cmp.ends_on>=current_date)
    order by cmp.starts_on desc,cmp.created_at desc
    limit 1
  ),
  program_targets as (
    select mt.nutrient_id,mt.minimum_value,mt.target_value,mt.maximum_value,'program'::text source,2 priority,mt.updated_at
    from public.nutrition_methodology_targets mt
    join active_methodology am on am.methodology_id=mt.methodology_id
    where mt.active=true
  ),
  client_targets as (
    select ct.nutrient_id,ct.minimum_value,ct.target_value,ct.maximum_value,ct.source,
      case ct.source when 'coach' then 1 when 'program' then 2 when 'member' then 3 else 4 end priority,
      ct.updated_at
    from public.client_nutrient_targets ct
    where ct.contact_id=p_contact_id and ct.active=true
  ),
  reference_targets(nutrient_key, target_value) as (
    -- Labeling references for a 2,000 kcal diet, plus a general water baseline.
    -- Coach and assigned-program settings take precedence.
    values ('energy_kcal', 2000::numeric), ('protein_g', 50), ('carbohydrate_g', 275),
           ('fat_g', 78), ('fiber_g', 28), ('water_g', 2000)
  ),
  ranked as (
    select x.*,row_number() over(partition by nutrient_id order by priority,updated_at desc) rn
    from (
      select * from client_targets
      union all
      select * from program_targets
    ) x
  )
  select c.nutrient_key,c.name,c.unit,c.category,c.default_visible,
         r.minimum_value,
         case when coalesce(r.target_value, r.minimum_value, r.maximum_value) is null
           then ref.target_value else r.target_value end,
         r.maximum_value,
         coalesce(r.source, case when ref.target_value is not null then 'program_reference' end)
  from public.nutrition_nutrient_catalog c
  left join ranked r on r.nutrient_id=c.id and r.rn=1
  left join reference_targets ref on ref.nutrient_key=c.nutrient_key
  where c.active=true
  order by c.default_visible desc,c.sort_order,c.name
$$;

COMMIT;
