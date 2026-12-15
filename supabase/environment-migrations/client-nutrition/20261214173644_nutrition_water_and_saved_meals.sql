-- Requires the deployed client nutrition diary and its own membership gate.
-- A saved meal is a suggestion only. Diary entries are written on explicit selection.
BEGIN;

CREATE TABLE private.member_saved_meals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  meal_slot text NOT NULL CHECK (meal_slot IN ('breakfast','lunch','dinner','snack','supplement','water','other')),
  quantity numeric NOT NULL CHECK (quantity BETWEEN 0.01 AND 100),
  note text CHECK (length(note) <= 240),
  -- Empty = available every day. Otherwise Sunday 0 through Saturday 6.
  weekdays integer[] NOT NULL CHECK (weekdays <@ ARRAY[0,1,2,3,4,5,6]),
  label text NOT NULL,
  food_id uuid REFERENCES public.food_catalog(id) ON DELETE CASCADE,
  recipe_id uuid REFERENCES public.recipes(id) ON DELETE CASCADE,
  nutrients jsonb,
  basis text CHECK (basis IN ('100g','serving')),
  CHECK (num_nonnulls(food_id,recipe_id,nutrients) = 1 AND (nutrients IS NULL) = (basis IS NULL))
);
CREATE INDEX member_saved_meals_owner ON private.member_saved_meals(contact_id,created_by,created_at);
ALTER TABLE private.member_saved_meals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.member_saved_meals FROM PUBLIC, anon, authenticated;

-- Values are self-reported diary data, never written into the shared food catalog.
-- Accept measured zero. Missing values stay missing. Keep the manual form's bounds.
CREATE FUNCTION private.validate_meal_nutrients(p_nutrients jsonb)
RETURNS void LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF jsonb_typeof(p_nutrients) IS DISTINCT FROM 'object'
     OR p_nutrients = '{}'::jsonb OR pg_column_size(p_nutrients) > 32768 THEN
    RAISE EXCEPTION 'Invalid nutrition profile' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_each(p_nutrients) n
    LEFT JOIN public.nutrition_nutrient_catalog c ON c.nutrient_key = n.key AND c.active
    WHERE c.id IS NULL OR CASE WHEN jsonb_typeof(n.value) <> 'number' THEN true
      ELSE (n.value #>> '{}')::numeric NOT BETWEEN 0 AND CASE n.key
        WHEN 'energy_kcal' THEN 10000 WHEN 'protein_g' THEN 1000
        WHEN 'carbohydrate_g' THEN 1500 WHEN 'fat_g' THEN 1000 WHEN 'fiber_g' THEN 500
        WHEN 'water_g' THEN 10000 ELSE 1000000000 END END
  ) THEN RAISE EXCEPTION 'Invalid nutrient or amount' USING ERRCODE = '22023'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.validate_meal_nutrients(jsonb) FROM PUBLIC, anon, authenticated;

-- Plain water records one measured volume. Search results retain all tracked
-- nutrients per 100 g. The existing daily, trend and coach reads share this snapshot.
CREATE FUNCTION public.log_my_client_nutrition_snapshot(
  p_request_id uuid, p_log_date date, p_meal_slot text, p_label text,
  p_quantity numeric, p_nutrients jsonb, p_basis text, p_note text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  access public.client_access := private.client_nutrition_membership();
  actor uuid := auth.uid();
  snapshot jsonb;
  portion numeric := 1;
  unit text := 'serving';
  item_id uuid;
BEGIN
  IF actor IS NULL OR p_request_id IS NULL OR p_log_date IS NULL OR NOT isfinite(p_log_date)
    OR p_meal_slot IS NULL OR p_meal_slot NOT IN ('breakfast','lunch','dinner','snack','supplement','water','other')
    OR nullif(btrim(p_label),'') IS NULL OR length(p_label)>120 OR length(p_note)>240
    OR p_basis IS NULL OR p_basis NOT IN ('water','100g','serving')
    OR p_quantity IS NULL OR p_quantity NOT BETWEEN 0.01 AND 100 THEN
    RAISE EXCEPTION 'Invalid diary entry' USING ERRCODE = '22023';
  END IF;
  PERFORM private.validate_meal_nutrients(p_nutrients);
  IF p_basis='water' THEN
    portion := (p_nutrients->>'water_g')::numeric;
    IF p_meal_slot <> 'water' OR p_quantity <> 1 OR portion IS NULL OR portion < 0.01
       OR p_nutrients - 'water_g' <> '{}'::jsonb THEN
      RAISE EXCEPTION 'Invalid water amount' USING ERRCODE = '22023';
    END IF;
    unit := 'mL';
  ELSIF p_basis='100g' THEN
    portion := 100;
    unit := 'g';
  END IF;
  SELECT jsonb_object_agg(n.key,round((n.value #>> '{}')::numeric*p_quantity,6))
  INTO snapshot FROM jsonb_each(p_nutrients) n;

  INSERT INTO public.nutrition_diary_items(
    id,contact_id,membership_id,log_date,meal_slot,custom_label,quantity,
    serving_quantity,serving_unit,nutrient_snapshot,source,note,created_by
  ) VALUES (
    p_request_id,access.contact_id,access.membership_id,p_log_date,p_meal_slot,btrim(p_label),p_quantity,
    portion,unit,snapshot,'member',nullif(btrim(p_note),''),actor
  ) ON CONFLICT (id) DO NOTHING RETURNING id INTO item_id;
  IF item_id IS NULL THEN
    SELECT d.id INTO item_id FROM public.nutrition_diary_items d
    WHERE d.id=p_request_id AND d.contact_id=access.contact_id AND d.created_by=actor
      AND d.source='member' AND d.food_id IS NULL AND d.recipe_id IS NULL
      AND d.log_date=p_log_date AND d.meal_slot=p_meal_slot AND d.custom_label=btrim(p_label)
      AND d.quantity=p_quantity AND d.serving_quantity=portion AND d.serving_unit=unit
      AND d.nutrient_snapshot=snapshot AND d.note IS NOT DISTINCT FROM nullif(btrim(p_note),'');
    IF item_id IS NULL THEN RAISE EXCEPTION 'Invalid request' USING ERRCODE = '22023'; END IF;
  END IF;
  RETURN item_id;
END;
$$;

CREATE FUNCTION public.save_my_meal_template(
  p_meal_slot text, p_source_type text, p_source_id uuid, p_quantity numeric, p_note text,
  p_weekdays integer[], p_label text, p_nutrients jsonb
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  access public.client_access := private.client_nutrition_membership();
  label text;
  basis text;
  saved_id uuid;
BEGIN
  IF auth.uid() IS NULL OR p_weekdays IS NULL OR cardinality(p_weekdays)>7
     OR cardinality(p_weekdays)<>(SELECT count(DISTINCT d) FROM unnest(p_weekdays) d)
     OR NOT (p_weekdays <@ ARRAY[0,1,2,3,4,5,6]) THEN
    RAISE EXCEPTION 'Invalid repeat days' USING ERRCODE = '22023';
  END IF;
  IF p_source_type='food' THEN
    SELECT f.name INTO label FROM public.food_catalog f
    JOIN public.nutrition_methodologies m ON m.id=f.methodology_id
    WHERE f.id=p_source_id AND f.active AND m.status='published';
  ELSIF p_source_type='recipe' THEN
    SELECT r.title INTO label FROM public.recipes r
    JOIN public.nutrition_methodologies m ON m.id=r.methodology_id
    WHERE r.id=p_source_id AND r.status='published' AND m.status='published';
  ELSIF p_source_type IN ('manual','lookup') AND p_source_id IS NULL AND length(p_label)<=120 THEN
    label := nullif(btrim(p_label),'');
    basis := CASE WHEN p_source_type='lookup' THEN '100g' ELSE 'serving' END;
    PERFORM private.validate_meal_nutrients(p_nutrients);
  END IF;
  IF label IS NULL OR (basis IS NULL AND p_nutrients IS NOT NULL) THEN
    RAISE EXCEPTION 'Meal unavailable' USING ERRCODE = '22023';
  END IF;
  INSERT INTO private.member_saved_meals(
    contact_id,created_by,meal_slot,quantity,note,weekdays,label,food_id,recipe_id,nutrients,basis
  ) VALUES (
    access.contact_id,auth.uid(),p_meal_slot,p_quantity,nullif(btrim(p_note),''),p_weekdays,label,
    CASE WHEN p_source_type='food' THEN p_source_id END,
    CASE WHEN p_source_type='recipe' THEN p_source_id END,p_nutrients,basis
  ) RETURNING id INTO saved_id;
  RETURN saved_id;
END;
$$;

CREATE FUNCTION public.get_my_meal_templates()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  access public.client_access := private.client_nutrition_membership();
BEGIN
  RETURN (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id',s.id,'meal_slot',s.meal_slot,'label',CASE WHEN m.status='published' THEN coalesce(r.title,f.name) ELSE s.label END,
      'quantity',s.quantity,'weekdays',s.weekdays,'note',s.note,
      'available',s.nutrients IS NOT NULL OR m.status IS NOT DISTINCT FROM 'published'
    ) ORDER BY s.created_at DESC,s.id),'[]'::jsonb)
    FROM private.member_saved_meals s
    LEFT JOIN public.recipes r ON r.id=s.recipe_id AND r.status='published'
    LEFT JOIN public.food_catalog f ON f.id=s.food_id AND f.active
    LEFT JOIN public.nutrition_methodologies m ON m.id=coalesce(r.methodology_id,f.methodology_id)
    WHERE s.contact_id=access.contact_id AND s.created_by=auth.uid()
  );
END;
$$;

CREATE FUNCTION public.log_my_meal_template(p_template_id uuid,p_log_date date,p_request_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  access public.client_access := private.client_nutrition_membership();
  meal private.member_saved_meals;
BEGIN
  SELECT s.* INTO meal FROM private.member_saved_meals s
  WHERE s.id=p_template_id AND s.contact_id=access.contact_id AND s.created_by=auth.uid()
    AND (cardinality(s.weekdays)=0 OR extract(dow FROM p_log_date)::integer=ANY(s.weekdays));
  IF NOT FOUND THEN RAISE EXCEPTION 'Meal unavailable on this day' USING ERRCODE = '22023'; END IF;
  IF meal.nutrients IS NOT NULL THEN
    RETURN public.log_my_client_nutrition_snapshot(p_request_id,p_log_date,meal.meal_slot,
      meal.label,meal.quantity,meal.nutrients,meal.basis,meal.note);
  END IF;
  -- Recheck publication and consume the current serving profile at log time.
  RETURN public.log_my_client_nutrition_item(p_log_date,meal.meal_slot,
    CASE WHEN meal.food_id IS NULL THEN 'recipe' ELSE 'food' END,
    coalesce(meal.food_id,meal.recipe_id),meal.quantity,meal.note);
END;
$$;

CREATE FUNCTION public.delete_my_meal_template(p_template_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  access public.client_access := private.client_nutrition_membership();
BEGIN
  DELETE FROM private.member_saved_meals
  WHERE id=p_template_id AND contact_id=access.contact_id AND created_by=auth.uid();
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION
  public.log_my_client_nutrition_snapshot(uuid,date,text,text,numeric,jsonb,text,text),
  public.save_my_meal_template(text,text,uuid,numeric,text,integer[],text,jsonb),
  public.get_my_meal_templates(), public.log_my_meal_template(uuid,date,uuid),
  public.delete_my_meal_template(uuid)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.log_my_client_nutrition_snapshot(uuid,date,text,text,numeric,jsonb,text,text),
  public.save_my_meal_template(text,text,uuid,numeric,text,integer[],text,jsonb),
  public.get_my_meal_templates(), public.log_my_meal_template(uuid,date,uuid),
  public.delete_my_meal_template(uuid)
TO authenticated;

COMMIT;
