BEGIN;

-- Bring the isolated diary contract forward onto the current catalog schema.
-- No nutrition catalog rows, plans or recipes are seeded or altered.
CREATE TABLE public.nutrition_diary_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  membership_id uuid REFERENCES public.client_memberships(id) ON DELETE SET NULL,
  log_date date NOT NULL DEFAULT current_date,
  meal_slot text,
  food_id uuid REFERENCES public.food_catalog(id) ON DELETE SET NULL,
  recipe_id uuid REFERENCES public.recipes(id) ON DELETE SET NULL,
  custom_label text,
  quantity numeric NOT NULL DEFAULT 1 CHECK (quantity > 0),
  serving_quantity numeric,
  serving_unit text,
  nutrient_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  source text NOT NULL DEFAULT 'member'
    CHECK (source IN ('member', 'coach', 'barcode', 'photo', 'voice', 'import', 'system')),
  note text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (food_id IS NOT NULL OR recipe_id IS NOT NULL OR custom_label IS NOT NULL)
);

CREATE INDEX nutrition_diary_items_contact_date_idx
  ON public.nutrition_diary_items(contact_id, log_date);

CREATE TABLE public.client_nutrient_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  nutrient_id uuid NOT NULL REFERENCES public.nutrition_nutrient_catalog(id) ON DELETE CASCADE,
  minimum_value numeric,
  target_value numeric,
  maximum_value numeric,
  source text NOT NULL DEFAULT 'coach' CHECK (source IN ('program', 'coach', 'member', 'system')),
  active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (contact_id, nutrient_id, source)
);

CREATE TABLE public.nutrition_methodology_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  methodology_id uuid NOT NULL REFERENCES public.nutrition_methodologies(id) ON DELETE CASCADE,
  nutrient_id uuid NOT NULL REFERENCES public.nutrition_nutrient_catalog(id) ON DELETE CASCADE,
  minimum_value numeric CHECK (minimum_value >= 0),
  target_value numeric CHECK (target_value >= 0),
  maximum_value numeric CHECK (maximum_value >= 0),
  active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (methodology_id, nutrient_id)
);

ALTER TABLE public.nutrition_diary_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_nutrient_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nutrition_methodology_targets ENABLE ROW LEVEL SECURITY;

-- Reads and writes go through the contact-checked functions below.
REVOKE ALL ON TABLE public.nutrition_diary_items, public.client_nutrient_targets,
  public.nutrition_methodology_targets FROM PUBLIC, anon, authenticated;

create or replace function private.nutrition_totals_for_day(p_contact_id uuid,p_date date)
returns jsonb
language sql
stable
security definer
set search_path=''
as $$
  with numeric_values as (
    select e.key,(e.value #>> '{}')::numeric as amount
    from public.nutrition_diary_items d
    cross join lateral jsonb_each(case when jsonb_typeof(d.nutrient_snapshot)='object' then d.nutrient_snapshot else '{}'::jsonb end) e
    where d.contact_id=p_contact_id
      and d.log_date=p_date
      and jsonb_typeof(e.value)='number'
  ), summed as (
    select key,sum(amount) amount
    from numeric_values
    group by key
  )
  select coalesce(jsonb_object_agg(key,to_jsonb(amount)),'{}'::jsonb)
  from summed
$$;

revoke all on function private.nutrition_totals_for_day(uuid,date) from public,anon,authenticated;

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
  ranked as (
    select x.*,row_number() over(partition by nutrient_id order by priority,updated_at desc) rn
    from (
      select * from client_targets
      union all
      select * from program_targets
    ) x
  )
  select c.nutrient_key,c.name,c.unit,c.category,c.default_visible,
         r.minimum_value,r.target_value,r.maximum_value,r.source
  from public.nutrition_nutrient_catalog c
  left join ranked r on r.nutrient_id=c.id and r.rn=1
  where c.active=true
  order by c.default_visible desc,c.sort_order,c.name
$$;

revoke all on function private.effective_nutrient_targets_for_contact(uuid) from public,anon,authenticated;

create function private.client_nutrition_sources()
returns jsonb
language sql
stable
security invoker
set search_path=''
as $$
  select jsonb_build_object(
    'foods',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',f.id,'name',f.name,'brand',f.brand,'category',f.category,
        'serving_size',f.serving_size,'serving_unit',f.serving_unit,
        'grams_per_serving',f.grams_per_serving
      ) order by f.name, f.id)
      from public.food_catalog f
      join public.nutrition_methodologies m on m.id=f.methodology_id
      where f.active=true and m.status='published'
    ),'[]'::jsonb),
    'recipes',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',r.id,'title',r.title
      ) order by r.title, r.id)
      from public.recipes r
      join public.nutrition_methodologies m on m.id=r.methodology_id
      where r.status='published' and m.status='published'
    ),'[]'::jsonb)
  );
$$;

revoke all on function private.client_nutrition_sources() from public,anon,authenticated;

CREATE FUNCTION private.client_nutrition_targets(p_contact_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'nutrient_key', target.nutrient_key,
    'name', target.name,
    'unit', target.unit,
    'category', target.category,
    'default_visible', target.default_visible,
    'minimum', target.minimum_value,
    'target', target.target_value,
    'maximum', target.maximum_value,
    'source', target.source
  ) ORDER BY target.default_visible DESC, target.name), '[]'::jsonb)
  FROM private.effective_nutrient_targets_for_contact(p_contact_id) AS target;
$$;

CREATE FUNCTION private.client_nutrition_day(p_contact_id uuid, p_log_date date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'date', p_log_date,
    'totals', private.nutrition_totals_for_day(p_contact_id, p_log_date),
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', item.id,
        'meal_slot', item.meal_slot,
        'label', coalesce(item.custom_label, food.name, recipe.title, 'Nutrition item'),
        'brand', food.brand,
        'quantity', item.quantity,
        'serving_quantity', item.serving_quantity,
        'serving_unit', item.serving_unit,
        'nutrients', item.nutrient_snapshot,
        'source', item.source,
        'note', item.note,
        'can_remove', item.source = 'member' AND item.created_by = (SELECT auth.uid())
      ) ORDER BY item.created_at, item.id)
      FROM public.nutrition_diary_items AS item
      LEFT JOIN public.food_catalog AS food ON food.id = item.food_id
      LEFT JOIN public.recipes AS recipe ON recipe.id = item.recipe_id
      WHERE item.contact_id = p_contact_id AND item.log_date = p_log_date
    ), '[]'::jsonb)
  );
$$;

CREATE FUNCTION private.client_nutrition_trends(p_contact_id uuid, p_end_date date, p_days integer)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'date', logged.date,
    'totals', private.nutrition_totals_for_day(p_contact_id, logged.date)
  ) ORDER BY logged.date), '[]'::jsonb)
  FROM (
    SELECT DISTINCT item.log_date AS date
    FROM public.nutrition_diary_items AS item
    WHERE item.contact_id = p_contact_id
      AND item.log_date BETWEEN p_end_date - (p_days - 1) AND p_end_date
  ) AS logged;
$$;

CREATE FUNCTION private.client_nutrition_membership()
RETURNS public.client_access LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  access public.client_access%ROWTYPE;
BEGIN
  SELECT ca.* INTO access
  FROM public.client_access AS ca
  WHERE ca.user_id = (SELECT auth.uid());

  IF access.contact_id IS NULL OR private.client_migration_access(access.contact_id) IS NOT TRUE THEN
    RAISE EXCEPTION 'Client nutrition access required' USING ERRCODE = '42501';
  END IF;
  RETURN access;
END;
$$;

REVOKE ALL ON FUNCTION private.client_nutrition_targets(uuid), private.client_nutrition_day(uuid, date),
  private.client_nutrition_trends(uuid, date, integer), private.client_nutrition_membership()
  FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.get_my_client_nutrition(p_log_date date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  access public.client_access := private.client_nutrition_membership();
  plan jsonb;
BEGIN
  IF p_log_date IS NULL OR NOT isfinite(p_log_date) THEN
    RAISE EXCEPTION 'Diary date required' USING ERRCODE = '22023';
  END IF;

  SELECT jsonb_build_object(
    'title', assigned.title,
    'notes', assigned.notes,
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'title', coalesce(item.custom_title, recipe.title),
        'meal_slot', item.meal_slot,
        'notes', item.notes
      ) ORDER BY item.sort_order, item.id)
      FROM public.client_meal_plan_items AS item
      LEFT JOIN public.recipes AS recipe ON recipe.id = item.recipe_id AND recipe.status = 'published'
      WHERE item.meal_plan_id = assigned.id
        AND item.contact_id = access.contact_id
        AND item.scheduled_date = p_log_date
    ), '[]'::jsonb)
  ) INTO plan
  FROM public.client_meal_plans AS assigned
  WHERE assigned.contact_id = access.contact_id
    AND assigned.status = 'active'
  ORDER BY assigned.starts_on DESC, assigned.created_at DESC, assigned.id
  LIMIT 1;

  RETURN jsonb_build_object(
    'day', private.client_nutrition_day(access.contact_id, p_log_date)
      || jsonb_build_object('targets', private.client_nutrition_targets(access.contact_id)),
    'sources', private.client_nutrition_sources(),
    'trends', private.client_nutrition_trends(access.contact_id, p_log_date, 7),
    'plan', plan
  );
END;
$$;

CREATE FUNCTION public.log_my_client_nutrition_item(
  p_log_date date,
  p_meal_slot text,
  p_source_type text,
  p_source_id uuid,
  p_quantity numeric,
  p_note text DEFAULT NULL
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  access public.client_access := private.client_nutrition_membership();
  label text;
  snapshot jsonb;
  scaled jsonb;
  food_id uuid;
  recipe_id uuid;
  serving_quantity numeric;
  serving_unit text;
  item_id uuid;
BEGIN
  IF p_log_date IS NULL OR NOT isfinite(p_log_date)
    OR p_meal_slot IS NULL OR p_meal_slot NOT IN ('breakfast', 'lunch', 'dinner', 'snack', 'supplement', 'water', 'other')
    OR p_quantity IS NULL OR p_quantity <= 0 OR p_quantity::text IN ('NaN', 'Infinity', '-Infinity')
    OR length(p_note) > 240 THEN
    RAISE EXCEPTION 'Invalid diary entry' USING ERRCODE = '22023';
  END IF;

  IF p_source_type = 'food' THEN
    SELECT food.id, food.name, food.nutrition,
      coalesce(food.serving_size, 1), coalesce(food.serving_unit, 'serving')
    INTO food_id, label, snapshot, serving_quantity, serving_unit
    FROM public.food_catalog AS food
    JOIN public.nutrition_methodologies AS methodology ON methodology.id = food.methodology_id
    WHERE food.id = p_source_id AND food.active AND methodology.status = 'published';
  ELSIF p_source_type = 'recipe' THEN
    SELECT recipe.id, recipe.title, recipe.nutrition, 1, 'serving'
    INTO recipe_id, label, snapshot, serving_quantity, serving_unit
    FROM public.recipes AS recipe
    JOIN public.nutrition_methodologies AS methodology ON methodology.id = recipe.methodology_id
    WHERE recipe.id = p_source_id AND recipe.status = 'published' AND methodology.status = 'published';
  END IF;

  IF label IS NULL THEN
    RAISE EXCEPTION 'Nutrition source is unavailable' USING ERRCODE = '22023';
  END IF;

  SELECT coalesce(jsonb_object_agg(nutrient.key, round((nutrient.value #>> '{}')::numeric * p_quantity, 6)), '{}')
  INTO scaled
  FROM jsonb_each(CASE WHEN jsonb_typeof(snapshot) = 'object' THEN snapshot ELSE '{}'::jsonb END) AS nutrient
  WHERE jsonb_typeof(nutrient.value) = 'number';

  INSERT INTO public.nutrition_diary_items (
    contact_id, membership_id, log_date, meal_slot, food_id, recipe_id, custom_label,
    quantity, serving_quantity, serving_unit, nutrient_snapshot, source, note, created_by
  ) VALUES (
    access.contact_id, access.membership_id, p_log_date, p_meal_slot, food_id, recipe_id, label,
    p_quantity, serving_quantity, serving_unit, scaled, 'member', nullif(btrim(p_note), ''), (SELECT auth.uid())
  ) RETURNING id INTO item_id;

  RETURN item_id;
END;
$$;

CREATE FUNCTION public.delete_my_client_nutrition_item(p_item_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  access public.client_access := private.client_nutrition_membership();
BEGIN
  DELETE FROM public.nutrition_diary_items
  WHERE id = p_item_id
    AND contact_id = access.contact_id
    AND source = 'member'
    AND created_by = (SELECT auth.uid());

  RETURN FOUND;
END;
$$;

CREATE FUNCTION public.admin_get_client_nutrition_day(p_contact_id uuid, p_log_date date DEFAULT current_date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.active_staff_session()
    OR NOT private.staff_has_permission((SELECT auth.uid()), 'health.private.view')
    OR NOT private.staff_can_access_contact((SELECT auth.uid()), p_contact_id) THEN
    RAISE EXCEPTION 'Not authorized to view client nutrition' USING ERRCODE = '42501';
  END IF;

  RETURN private.client_nutrition_day(p_contact_id, coalesce(p_log_date, current_date));
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_client_nutrition(date), public.log_my_client_nutrition_item(date, text, text, uuid, numeric, text),
  public.delete_my_client_nutrition_item(uuid), public.admin_get_client_nutrition_day(uuid, date)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_client_nutrition(date), public.log_my_client_nutrition_item(date, text, text, uuid, numeric, text),
  public.delete_my_client_nutrition_item(uuid), public.admin_get_client_nutrition_day(uuid, date)
  TO authenticated;

create or replace function public.admin_get_client_nutrition_targets(p_contact_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
begin
  if not private.active_staff_session() or not private.staff_has_permission((select auth.uid()),'health.private.view')
     or not private.staff_can_access_contact((select auth.uid()),p_contact_id) then
    raise exception 'Not authorized to view client nutrition targets';
  end if;

  return private.client_nutrition_targets(p_contact_id);
end;
$$;

revoke all on function public.admin_get_client_nutrition_targets(uuid) from public,anon,authenticated;
grant execute on function public.admin_get_client_nutrition_targets(uuid) to authenticated;

create or replace function public.admin_set_client_nutrient_target(
  p_contact_id uuid,
  p_nutrient_key text,
  p_minimum numeric default null,
  p_target numeric default null,
  p_maximum numeric default null
)
returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
  v_nutrient_id uuid;
  v_id uuid;
begin
  if not private.active_staff_session() or not private.staff_has_permission((select auth.uid()),'plan.override')
     or not private.staff_can_access_contact((select auth.uid()),p_contact_id) then
    raise exception 'Not authorized to modify client nutrition targets';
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

revoke all on function public.admin_set_client_nutrient_target(uuid,text,numeric,numeric,numeric) from public,anon,authenticated;
grant execute on function public.admin_set_client_nutrient_target(uuid,text,numeric,numeric,numeric) to authenticated;

create or replace function public.admin_clear_client_nutrient_target(
  p_contact_id uuid,
  p_nutrient_key text
)
returns boolean
language plpgsql
security definer
set search_path=''
as $$
declare
  v_nutrient_id uuid;
begin
  if not private.active_staff_session() or not private.staff_has_permission((select auth.uid()),'plan.override')
     or not private.staff_can_access_contact((select auth.uid()),p_contact_id) then
    raise exception 'Not authorized to modify client nutrition targets';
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

revoke all on function public.admin_clear_client_nutrient_target(uuid,text) from public,anon,authenticated;
grant execute on function public.admin_clear_client_nutrient_target(uuid,text) to authenticated;

create or replace function public.admin_get_client_nutrition_trends(
  p_contact_id uuid,
  p_days integer default 30,
  p_end_date date default current_date
)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_days integer:=greatest(1,least(coalesce(p_days,30),90));
  v_end date:=coalesce(p_end_date,current_date);
begin
  if not private.active_staff_session() or not private.staff_has_permission((select auth.uid()),'health.private.view')
     or not private.staff_can_access_contact((select auth.uid()),p_contact_id) then
    raise exception 'Not authorized to view client nutrition trends';
  end if;

  return jsonb_build_object(
    'days',v_days,
    'end_date',v_end,
    'logged_days',(
      select count(distinct log_date)
      from public.nutrition_diary_items
      where contact_id=p_contact_id
        and log_date between v_end-(v_days-1) and v_end
    ),
    'series',private.client_nutrition_trends(p_contact_id, v_end, v_days),
    'averages',coalesce((
      with day_totals as (
        select d.log_date,private.nutrition_totals_for_day(p_contact_id,d.log_date) totals
        from (
          select distinct log_date
          from public.nutrition_diary_items
          where contact_id=p_contact_id
            and log_date between v_end-(v_days-1) and v_end
        ) d
      ),
      values as (
        select e.key,(e.value #>> '{}')::numeric amount
        from day_totals dt
        cross join lateral jsonb_each(dt.totals) e
        where jsonb_typeof(e.value)='number'
      ),
      averaged as (
        select key,avg(amount) amount
        from values
        group by key
      )
      select jsonb_object_agg(key,to_jsonb(amount))
      from averaged
    ),'{}'::jsonb)
  );
end;
$$;

revoke all on function public.admin_get_client_nutrition_trends(uuid,integer,date) from public,anon,authenticated;
grant execute on function public.admin_get_client_nutrition_trends(uuid,integer,date) to authenticated;
COMMIT;
