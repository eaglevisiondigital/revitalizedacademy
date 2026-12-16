-- Track 3 diary, scoped habits, client workouts and coach overrides are required.
-- Refuse to replace a different version of a member reader or permission helper.
BEGIN;
DO $guard$
BEGIN
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'public.get_my_client_workouts(date)'::regprocedure)
       IS DISTINCT FROM 'd8f1c697811a453b0b08b1da2e234588'
     OR (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'public.get_my_client_nutrition(date)'::regprocedure)
       IS DISTINCT FROM 'b090016a25d44021003c32c6f559d4e3'
     OR (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'private.can_override_client_nutrition(uuid)'::regprocedure)
       IS DISTINCT FROM '14314c8544dd2115d231c3cd2b8f6479' THEN
    RAISE EXCEPTION 'Reconcile the installed workout, diary and target contracts before release';
  END IF;
END
$guard$;

ALTER TABLE public.client_workout_assignments ADD COLUMN sort_order integer;
CREATE UNIQUE INDEX one_personalized_workout_plan ON public.client_fitness_plans(contact_id)
  WHERE status = 'active' AND metadata->>'source' = 'personalized';
CREATE UNIQUE INDEX one_personalized_meal_plan ON public.client_meal_plans(contact_id)
  WHERE status = 'active' AND metadata->>'source' = 'personalized';

-- A receipt may never update an assignment on a different contact through
-- sync_workout_completion. Enforce the same owner on each parent/child pair.
CREATE UNIQUE INDEX fitness_owner_pair ON public.client_fitness_plans(id,contact_id);
CREATE UNIQUE INDEX meal_owner_pair ON public.client_meal_plans(id,contact_id);
CREATE UNIQUE INDEX workout_owner_pair ON public.client_workout_assignments(id,contact_id);
ALTER TABLE public.client_workout_assignments ADD CONSTRAINT workout_plan_owner
  FOREIGN KEY (fitness_plan_id,contact_id) REFERENCES public.client_fitness_plans(id,contact_id) ON DELETE CASCADE;
ALTER TABLE public.client_meal_plan_items ADD CONSTRAINT meal_plan_owner
  FOREIGN KEY (meal_plan_id,contact_id) REFERENCES public.client_meal_plans(id,contact_id) ON DELETE CASCADE;
ALTER TABLE public.workout_completions ADD CONSTRAINT completion_owner
  FOREIGN KEY (assignment_id,contact_id) REFERENCES public.client_workout_assignments(id,contact_id) ON DELETE CASCADE;

-- Existing helper checks active staff, private health, CRM and coaching scope,
-- the client's active coach assignment (or owner/admin) and protected minors.
CREATE FUNCTION private.plan_manager(p_contact_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.client_surface_staff_access(p_contact_id)
    AND private.staff_has_permission(auth.uid(), 'coaching.manage');
$$;
REVOKE ALL ON FUNCTION private.plan_manager(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.plan_manager(uuid) TO authenticated;

-- Intersect legacy staff/member RLS with the same contact checks. Keep the
-- restrictive lifecycle gates and existing status-update RPCs in force.
DO $policies$
DECLARE
  rel text;
  own text;
  write_rule text;
BEGIN
  FOREACH rel IN ARRAY ARRAY['client_fitness_plans','client_meal_plans',
    'client_meal_plan_items','client_workout_assignments','workout_completions']
  LOOP
    own := CASE WHEN rel IN ('client_meal_plans','client_meal_plan_items')
      THEN 'contact_id IN (SELECT ca.contact_id FROM public.client_access ca
              WHERE ca.user_id = (SELECT auth.uid()) AND ca.status = ''active'' AND NOT ca.needs_onboarding_claim)'
      ELSE 'contact_id = (SELECT private.client_workout_contact())' END;
    EXECUTE format('CREATE POLICY scoped_plan_read ON public.%I AS RESTRICTIVE FOR SELECT TO authenticated
      USING (private.client_surface_staff_access(contact_id) OR %s)', rel, own);
    write_rule := 'private.plan_manager(contact_id)';
    IF rel = 'workout_completions' THEN
      write_rule := write_rule || ' OR (' || own || ' AND created_by = auth.uid() AND source = ''member''
        AND EXISTS (SELECT 1 FROM public.client_workout_assignments a
          JOIN public.client_fitness_plans f ON f.id = a.fitness_plan_id AND f.contact_id = a.contact_id
          WHERE a.id = workout_completions.assignment_id AND a.contact_id = workout_completions.contact_id
            AND f.status = ''active'' AND a.status IN (''assigned'', ''completed'')))';
    END IF;
    EXECUTE format('CREATE POLICY scoped_plan_create ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated
      WITH CHECK (%s)', rel, write_rule);
    write_rule := 'private.plan_manager(contact_id)';
    IF rel IN ('client_meal_plan_items','client_workout_assignments') THEN
      write_rule := write_rule || ' OR ' || own;
    END IF;
    EXECUTE format('CREATE POLICY scoped_plan_change ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated
      USING (%s) WITH CHECK (%s)', rel, write_rule, write_rule);
    EXECUTE format('CREATE POLICY scoped_plan_remove ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated
      USING (private.plan_manager(contact_id))', rel);
  END LOOP;
END
$policies$;

-- A household sync subscription is not permission to see another member's schedule.
CREATE POLICY scoped_plan_events ON public.member_sync_events AS RESTRICTIVE FOR SELECT TO authenticated
  USING (entity_type NOT IN ('workout_assignment','meal_item')
    OR contact_id IN (SELECT ca.contact_id FROM public.client_access ca
      WHERE ca.user_id = (SELECT auth.uid()) AND ca.status = 'active' AND NOT ca.needs_onboarding_claim));

CREATE FUNCTION private.protect_plan_item()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  allowed text[] := CASE WHEN TG_TABLE_NAME = 'client_meal_plan_items'
    THEN ARRAY['status','adherence_percent','completed_at'] ELSE ARRAY['status','updated_at'] END;
BEGIN
  IF NEW.contact_id IS DISTINCT FROM OLD.contact_id OR NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE insufficient_privilege;
  END IF;
  IF current_user = 'authenticated' AND private.plan_manager(OLD.contact_id) IS NOT TRUE
     AND (to_jsonb(NEW) - allowed) IS DISTINCT FROM (to_jsonb(OLD) - allowed) THEN
    RAISE insufficient_privilege;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.protect_plan_item() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER protect_workout_item BEFORE UPDATE ON public.client_workout_assignments
  FOR EACH ROW EXECUTE FUNCTION private.protect_plan_item();
CREATE TRIGGER protect_meal_item BEFORE UPDATE ON public.client_meal_plan_items
  FOR EACH ROW EXECUTE FUNCTION private.protect_plan_item();

-- Personalized goals require actual plan management and respect individual
-- denials. Other nutrition targets retain the installed override contract.
CREATE OR REPLACE FUNCTION private.can_override_client_nutrition(p_contact_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select case when exists (
    select 1 from public.client_meal_plans p where p.contact_id = p_contact_id
      and p.status = 'active' and p.metadata->>'source' = 'personalized'
  ) then private.plan_manager(p_contact_id) and not exists (
    select 1 from public.staff_permission_overrides o where o.user_id = auth.uid()
      and o.permission_key = 'plan.override' and not o.allowed
  ) else private.active_staff_session() and exists (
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
  ) end;
$function$;

CREATE FUNCTION private.plan_client(p_contact_id uuid)
RETURNS TABLE (membership_id uuid, can_workout boolean, can_nutrition boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF private.plan_manager(p_contact_id) IS NOT TRUE THEN
    RAISE insufficient_privilege;
  END IF;
  RETURN QUERY
    SELECT ca.membership_id,
      EXISTS (SELECT 1 FROM public.membership_entitlements e
        WHERE e.membership_id = ca.membership_id AND e.status = 'active'
          AND e.entitlement_key IN ('fitness_plans','tracking')),
      cm.primary_contact_id = ca.contact_id AND NOT EXISTS (
        SELECT 1 FROM public.staff_permission_overrides o WHERE o.user_id = auth.uid()
          AND o.permission_key = 'plan.override' AND NOT o.allowed)
    FROM public.client_access ca
    JOIN public.client_memberships cm ON cm.id = ca.membership_id AND cm.status = 'active'
    WHERE ca.contact_id = p_contact_id AND ca.status = 'active' AND NOT ca.needs_onboarding_claim
    ORDER BY ca.activated_at DESC NULLS LAST, ca.updated_at DESC, ca.membership_id LIMIT 1;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.plan_client(uuid) FROM PUBLIC, anon, authenticated;

-- Only the client-facing list of published workouts and recipes is selectable.
-- The private routines are reached through narrowly granted invoker RPCs.
CREATE FUNCTION private.coach_get_personalized_plans(p_contact_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  client record;
BEGIN
  SELECT * INTO STRICT client FROM private.plan_client(p_contact_id);
  RETURN jsonb_build_object(
    'client_name', (SELECT concat_ws(' ',c.first_name,c.last_name) FROM public.contacts c WHERE c.id=p_contact_id),
    'can_workout', client.can_workout, 'can_nutrition', client.can_nutrition,
    'workouts', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id',w.id,'title',w.title,'duration_minutes',w.duration_minutes) ORDER BY w.title,w.id)
      FROM public.workout_templates w WHERE w.status='published' AND client.can_workout), '[]'),
    'recipes', coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.id,'title',r.title) ORDER BY r.title,r.id)
      FROM public.recipes r JOIN public.nutrition_methodologies m ON m.id = r.methodology_id
      WHERE client.can_nutrition AND r.status='published' AND m.status='published'), '[]'),
    'targets', coalesce((SELECT jsonb_object_agg(n.nutrient_key,t.target_value)
      FROM public.client_nutrient_targets t JOIN public.nutrition_nutrient_catalog n ON n.id=t.nutrient_id
      WHERE client.can_nutrition AND t.contact_id=p_contact_id AND t.active AND t.source='coach'
        AND n.nutrient_key IN ('energy_kcal','protein_g','carbohydrate_g','fat_g') AND n.active), '{}'),
    'workout_plan', (SELECT jsonb_build_object(
        'id',p.id,'title',p.title,'starts_on',p.starts_on,'notes',p.notes,
        'items',coalesce((SELECT jsonb_agg(jsonb_build_object(
          'workout_id',a.workout_id,'day_number',a.scheduled_date-p.starts_on+1,
          'notes',a.notes,'status',a.status) ORDER BY a.scheduled_date,a.sort_order,a.id)
          FROM public.client_workout_assignments a WHERE a.fitness_plan_id=p.id
            AND a.contact_id=p_contact_id AND a.status<>'cancelled'), '[]'))
      FROM public.client_fitness_plans p WHERE client.can_workout AND p.contact_id=p_contact_id
        AND p.status='active' AND p.metadata->>'source'='personalized'),
    'nutrition_plan', (SELECT jsonb_build_object(
        'id',p.id,'title',p.title,'starts_on',p.starts_on,'notes',p.notes,
        'items',coalesce((SELECT jsonb_agg(jsonb_build_object(
          'recipe_id',a.recipe_id,'custom_title',a.custom_title,'meal_slot',a.meal_slot,
          'day_number',a.scheduled_date-p.starts_on+1,'notes',a.notes,'status',a.status)
          ORDER BY a.scheduled_date,a.sort_order,a.id)
          FROM public.client_meal_plan_items a WHERE a.meal_plan_id=p.id AND a.contact_id=p_contact_id), '[]'))
      FROM public.client_meal_plans p WHERE client.can_nutrition AND p.contact_id=p_contact_id
        AND p.status='active' ORDER BY p.starts_on DESC,p.created_at DESC,p.id LIMIT 1)
  );
END;
$$;

CREATE FUNCTION private.coach_save_personalized_plan(
  p_contact_id uuid, p_kind text, p_title text, p_starts_on date,
  p_notes text, p_items jsonb, p_targets jsonb, p_previous_id uuid
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  client record;
  previous uuid;
  plan_id uuid;
  item jsonb;
  pos integer := 0;
  day_no integer;
  library_id uuid;
  meal_name text;
  nutrient text;
  goals CONSTANT text[] := ARRAY['energy_kcal','protein_g','carbohydrate_g','fat_g'];
BEGIN
  SELECT * INTO STRICT client FROM private.plan_client(p_contact_id);
  IF (CASE p_kind WHEN 'workout' THEN client.can_workout
                  WHEN 'nutrition' THEN client.can_nutrition END) IS NOT TRUE THEN
    RAISE insufficient_privilege;
  END IF;
  IF nullif(btrim(p_title),'') IS NULL OR length(p_title)>160 OR length(p_notes)>2000
     OR p_starts_on IS NULL OR NOT isfinite(p_starts_on)
     OR jsonb_typeof(p_items) IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_targets) IS DISTINCT FROM 'object' THEN
    RAISE invalid_parameter_value;
  END IF;
  IF jsonb_array_length(p_items) NOT BETWEEN 1 AND 180 THEN RAISE invalid_parameter_value; END IF;

  -- Serialize saves for one person and reject stale editors. Never delete a
  -- previous plan, a session receipt, a diary item or an unrelated program.
  PERFORM pg_advisory_xact_lock(hashtextextended('client-plans:'||p_contact_id::text,0));
  IF p_kind='workout' THEN
    SELECT id INTO previous FROM public.client_fitness_plans
    WHERE contact_id=p_contact_id AND status='active' AND metadata->>'source'='personalized' FOR UPDATE;
    IF previous IS DISTINCT FROM p_previous_id THEN RAISE serialization_failure; END IF;
    UPDATE public.client_fitness_plans SET status='completed',updated_at=now() WHERE id=previous;
    INSERT INTO public.client_fitness_plans(contact_id,membership_id,assigned_by,title,starts_on,notes,metadata)
    VALUES (p_contact_id,client.membership_id,auth.uid(),btrim(p_title),p_starts_on,nullif(btrim(p_notes),''),
            '{"source":"personalized"}') RETURNING id INTO plan_id;
  ELSE
    IF nullif(btrim(p_notes),'') IS NULL OR (p_targets-goals)<>'{}'::jsonb OR NOT p_targets ?& goals THEN
      RAISE invalid_parameter_value;
    END IF;
    SELECT id INTO previous FROM public.client_meal_plans WHERE contact_id=p_contact_id AND status='active'
      ORDER BY starts_on DESC,created_at DESC,id LIMIT 1 FOR UPDATE;
    IF previous IS DISTINCT FROM p_previous_id THEN RAISE serialization_failure; END IF;
    IF EXISTS (SELECT FROM public.client_meal_plans WHERE contact_id=p_contact_id
               AND status='active' AND id IS DISTINCT FROM previous) THEN
      RAISE EXCEPTION 'Review multiple active meal plans before replacement' USING ERRCODE='40001';
    END IF;
    UPDATE public.client_meal_plans SET status='completed',updated_at=now() WHERE id=previous;
    INSERT INTO public.client_meal_plans(contact_id,membership_id,assigned_by,title,starts_on,notes,metadata)
    VALUES (p_contact_id,client.membership_id,auth.uid(),btrim(p_title),p_starts_on,btrim(p_notes),
            '{"source":"personalized"}') RETURNING id INTO plan_id;
    FOREACH nutrient IN ARRAY goals LOOP
      IF jsonb_typeof(p_targets->nutrient) IS DISTINCT FROM 'number'
        OR (p_targets->>nutrient)::numeric < 0
        OR (nutrient='energy_kcal' AND (p_targets->>nutrient)::numeric = 0) THEN
        RAISE invalid_parameter_value;
      END IF;
      PERFORM public.admin_set_client_nutrient_target(p_contact_id,nutrient,NULL,(p_targets->>nutrient)::numeric,NULL);
    END LOOP;
  END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    pos := pos+1;
    IF jsonb_typeof(item->'day_number') IS DISTINCT FROM 'number'
       OR item->>'day_number' !~ '^[1-9][0-9]{0,2}$' OR length(item->>'notes')>2000
       OR coalesce(jsonb_typeof(item->'notes'),'null') NOT IN ('string','null') THEN
      RAISE invalid_parameter_value;
    END IF;
    day_no := (item->>'day_number')::integer;
    IF day_no > 364 THEN RAISE invalid_parameter_value; END IF;
    IF p_kind='workout' THEN
      library_id := (item->>'workout_id')::uuid;
      PERFORM 1 FROM public.workout_templates WHERE id=library_id AND status='published' FOR SHARE;
      IF NOT FOUND THEN RAISE invalid_parameter_value; END IF;
      INSERT INTO public.client_workout_assignments(fitness_plan_id,contact_id,workout_id,
        scheduled_date,assigned_by,notes,sort_order)
      VALUES(plan_id,p_contact_id,library_id,p_starts_on+(day_no-1),auth.uid(),nullif(btrim(item->>'notes'),''),pos);
    ELSE
      library_id := (item->>'recipe_id')::uuid;
      meal_name := nullif(btrim(item->>'custom_title'),'');
      IF (library_id IS NULL) = (meal_name IS NULL) OR length(meal_name)>160
         OR coalesce(jsonb_typeof(item->'custom_title'),'null') NOT IN ('string','null')
         OR coalesce(item->>'meal_slot','') NOT IN ('breakfast','lunch','dinner','snack','other') THEN
        RAISE invalid_parameter_value;
      END IF;
      IF library_id IS NOT NULL THEN
        PERFORM 1 FROM public.recipes r JOIN public.nutrition_methodologies m ON m.id=r.methodology_id
          WHERE r.id=library_id AND r.status='published' AND m.status='published' FOR SHARE;
        IF NOT FOUND THEN RAISE invalid_parameter_value; END IF;
      END IF;
      INSERT INTO public.client_meal_plan_items(meal_plan_id,contact_id,scheduled_date,meal_slot,
        recipe_id,custom_title,notes,sort_order)
      VALUES(plan_id,p_contact_id,p_starts_on+(day_no-1),item->>'meal_slot',
        library_id,meal_name,nullif(btrim(item->>'notes'),''),pos);
    END IF;
  END LOOP;
  RETURN plan_id;
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range OR datetime_field_overflow THEN
  RAISE invalid_parameter_value;
END;
$$;

CREATE FUNCTION public.coach_get_personalized_plans(p_contact_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.coach_get_personalized_plans(p_contact_id);
$$;

CREATE FUNCTION public.coach_save_personalized_plan(
  p_contact_id uuid, p_kind text, p_title text, p_starts_on date,
  p_notes text, p_items jsonb, p_targets jsonb, p_previous_id uuid
) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.coach_save_personalized_plan(p_contact_id,p_kind,p_title,p_starts_on,p_notes,p_items,p_targets,p_previous_id);
$$;
REVOKE ALL ON FUNCTION public.coach_get_personalized_plans(uuid), private.coach_get_personalized_plans(uuid),
  public.coach_save_personalized_plan(uuid,text,text,date,text,jsonb,jsonb,uuid),
  private.coach_save_personalized_plan(uuid,text,text,date,text,jsonb,jsonb,uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.coach_get_personalized_plans(uuid), private.coach_get_personalized_plans(uuid),
  public.coach_save_personalized_plan(uuid,text,text,date,text,jsonb,jsonb,uuid),
  private.coach_save_personalized_plan(uuid,text,text,date,text,jsonb,jsonb,uuid)
  TO authenticated;

-- Extend the existing member contracts in place. The caller never supplies a client ID.
CREATE OR REPLACE FUNCTION public.get_my_client_workouts(p_date date DEFAULT CURRENT_DATE)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
  member_contact uuid := private.client_workout_contact();
  week_start date;
  result jsonb;
BEGIN
  IF p_date IS NULL OR NOT isfinite(p_date) OR p_date < current_date - 1 OR p_date > current_date + 1 THEN
    RAISE EXCEPTION 'A current workout date is required' USING ERRCODE = '22023';
  END IF;
  week_start := p_date - (extract(isodow FROM p_date)::integer - 1);

  WITH plans AS MATERIALIZED (
    SELECT plan.id, plan.title, plan.starts_on, plan.notes,
      coalesce(plan.metadata->>'source'='personalized',false) AS personalized, program.description, program.weeks, program.difficulty,
      to_jsonb(program) ->> 'image_url' AS image_url
    FROM public.client_fitness_plans AS plan
    LEFT JOIN public.fitness_programs AS program ON program.id = plan.program_id AND program.status = 'published'
    WHERE plan.contact_id = member_contact AND plan.status = 'active'
  ), workouts AS MATERIALIZED (
    SELECT assignment.id, assignment.fitness_plan_id AS plan_id, assignment.scheduled_date, assignment.status,
      assignment.notes, assignment.sort_order AS position,
      assignment.scheduled_date - plans.starts_on + 1 AS day_number,
      template.title, template.duration_minutes, template.difficulty,
      coalesce(nullif(to_jsonb(template) ->> 'workout_type', ''), template.category) AS category,
      to_jsonb(template) -> 'muscle_groups' AS muscle_groups,
      template.joints_used,
      to_jsonb(template) ->> 'image_url' AS image_url
    FROM public.client_workout_assignments AS assignment
    JOIN plans ON plans.id = assignment.fitness_plan_id
    JOIN public.workout_templates AS template ON template.id = assignment.workout_id AND template.status = 'published'
    WHERE assignment.contact_id = member_contact AND assignment.status <> 'cancelled'
  )
  SELECT jsonb_build_object(
    'available', member_contact IS NOT NULL,
    'today', p_date,
    'week_start', week_start,
    'week_end', week_start + 6,
    'plans', coalesce((SELECT jsonb_agg(to_jsonb(plans) ORDER BY starts_on DESC, title, id) FROM plans), '[]'::jsonb),
    'workouts', coalesce((SELECT jsonb_agg(to_jsonb(workouts) ORDER BY scheduled_date, position, title, id) FROM workouts), '[]'::jsonb)
  ) INTO result;
  RETURN result;
END;
$function$;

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

  SELECT jsonb_build_object(
    'title', assigned.title, 'starts_on', assigned.starts_on,
    'personalized', coalesce(assigned.metadata->>'source'='personalized',false),
    'notes', assigned.notes,
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'title', coalesce(item.custom_title, CASE WHEN methodology.id IS NOT NULL THEN recipe.title END),
        'meal_slot', item.meal_slot,
        'notes', item.notes,
        'recipe', CASE WHEN methodology.id IS NOT NULL THEN jsonb_build_object(
          'id', recipe.id, 'title', recipe.title, 'image_url', recipe.image_url,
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
$function$;

COMMIT;
