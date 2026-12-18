-- Plan and whole-program defaults are explicit. A previous individual assignment
-- carries no evidence of plan intent, so this migration never infers defaults.
BEGIN;
CREATE TABLE private.plan_habit_defaults (
  scope text NOT NULL CHECK (scope IN ('plan','program')),
  target text NOT NULL,
  standard_habit_id uuid NOT NULL REFERENCES public.standard_habits(id),
  assigned_by uuid NOT NULL REFERENCES auth.users(id),
  assigned_at timestamptz NOT NULL DEFAULT now(),
  plan_code text GENERATED ALWAYS AS (CASE WHEN scope='plan' THEN target END) STORED
    REFERENCES public.program_product_plans(plan_code),
  program_code text GENERATED ALWAYS AS (CASE WHEN scope='program' THEN target END) STORED
    REFERENCES public.program_catalog(program_code),
  PRIMARY KEY (scope,target,standard_habit_id)
);
CREATE INDEX plan_habit_standard ON private.plan_habit_defaults(standard_habit_id);
CREATE INDEX plan_habit_author ON private.plan_habit_defaults(assigned_by);
CREATE INDEX plan_habit_product ON private.plan_habit_defaults(plan_code);
CREATE INDEX plan_habit_program ON private.plan_habit_defaults(program_code);
ALTER TABLE private.plan_habit_defaults ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.plan_habit_defaults FROM PUBLIC,anon,authenticated,service_role;

-- A scoped coach may still assign to their verified roster. Future assignments
-- across an entire plan require authority over all contacts, including new ones.
CREATE FUNCTION private.can_manage_plan_habits()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT private.can_author_durable_content()
    AND private.staff_has_permission(auth.uid(),'crm.view')
    AND private.staff_has_permission(auth.uid(),'coaching.manage')
    AND private.staff_has_permission(auth.uid(),'coaching.view')
    AND EXISTS (SELECT FROM public.staff_access s WHERE s.user_id=auth.uid()
      AND s.status='active' AND s.role IN ('owner','admin') AND s.contact_scope='all')
$$;

CREATE FUNCTION private.habit_plan_matrix()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  WITH choices(scope,code,name) AS (
    SELECT 'plan',p.plan_code,p.display_name FROM public.program_product_plans p WHERE p.active
    UNION ALL
    SELECT 'program',c.program_code,c.name FROM public.program_catalog c WHERE c.active
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'scope',c.scope,'code',c.code,'name',c.name,
    'habit_ids',ARRAY(SELECT d.standard_habit_id FROM private.plan_habit_defaults d
      WHERE d.scope=c.scope AND d.target=c.code ORDER BY d.standard_habit_id)
  ) ORDER BY c.scope,lower(c.name),c.code),'[]'::jsonb)
  FROM choices c WHERE (SELECT private.can_manage_plan_habits()) IS TRUE
$$;

-- Called only by the two trigger paths and the checked manager write. Use
-- shared locks on join and exclusive locks on save so a concurrent join can't
-- miss both the new default and the sweep of the existing roster.
CREATE FUNCTION private.sync_plan_habits(p_scope text,p_target text,p_membership uuid,p_contact uuid)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE changed integer;
BEGIN
  IF p_target IS NULL THEN RETURN 0; END IF;
  INSERT INTO public.client_habits AS existing
    (contact_id,membership_id,standard_habit_id,title,frequency,target_per_period,unit,created_by,starts_on,metadata)
  SELECT a.contact_id,m.id,h.id,h.title,h.frequency,h.target_per_period,h.unit,d.assigned_by,
    coalesce((statement_timestamp() AT TIME ZONE zone.name)::date,current_date),
    jsonb_build_object('assignment_source','coach','instructions',h.instructions,
      'default_scope',d.scope,'default_target',d.target)
  FROM private.plan_habit_defaults d
  JOIN public.standard_habits h ON h.id=d.standard_habit_id
  JOIN public.client_memberships m ON m.status='active'
    AND (CASE d.scope WHEN 'plan' THEN m.plan_code ELSE m.program_code END)=d.target
  JOIN public.client_access a ON a.membership_id=m.id AND a.status='active'
  LEFT JOIN public.notification_preferences prefs ON prefs.user_id=a.user_id
  LEFT JOIN pg_catalog.pg_timezone_names zone ON zone.name=prefs.time_zone
  WHERE d.scope=p_scope AND d.target=p_target
    AND (p_membership IS NULL OR m.id=p_membership) AND (p_contact IS NULL OR a.contact_id=p_contact)
    AND NOT EXISTS (SELECT FROM public.client_habits prior WHERE prior.contact_id=a.contact_id
      AND prior.standard_habit_id=h.id AND (prior.status='paused' OR
        (prior.status IN ('completed','cancelled') AND prior.membership_id=m.id)))
  ORDER BY a.contact_id,h.id
  ON CONFLICT (contact_id,standard_habit_id) WHERE standard_habit_id IS NOT NULL AND status='active'
  -- The existing unique key is per contact. Carry a live, customized assignment
  -- across membership replacement without changing its id, settings or history.
  DO UPDATE SET membership_id=excluded.membership_id,updated_at=clock_timestamp()
    WHERE p_membership IS NOT NULL AND existing.membership_id IS NOT NULL AND existing.membership_id<>excluded.membership_id;
  GET DIAGNOSTICS changed=ROW_COUNT;
  RETURN changed;
END $$;

CREATE FUNCTION private.load_member_plan_habits()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  membership public.client_memberships%ROWTYPE;
  previous public.client_memberships%ROWTYPE;
  person uuid;
BEGIN
  IF NEW.status<>'active' THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME='client_access' THEN
    person:=NEW.contact_id;
    SELECT * INTO membership FROM public.client_memberships WHERE id=NEW.membership_id FOR SHARE;
    IF NOT FOUND OR membership.status<>'active' THEN RETURN NEW; END IF;
  ELSE
    membership:=NEW;
  END IF;
  -- Take all relevant scope locks before touching any habit row, including
  -- the old scopes when a member moves while a manager is saving a column.
  IF TG_OP='UPDATE' THEN
    IF TG_TABLE_NAME='client_access' THEN
      SELECT * INTO previous FROM public.client_memberships WHERE id=OLD.membership_id;
    ELSE
      previous:=OLD;
    END IF;
  END IF;
  PERFORM pg_advisory_xact_lock_shared(hashtextextended(key,0)) FROM (
    SELECT DISTINCT key FROM unnest(ARRAY['habit:program:'||membership.program_code,
      'habit:plan:'||membership.plan_code,'habit:program:'||previous.program_code,
      'habit:plan:'||previous.plan_code]) key WHERE key IS NOT NULL ORDER BY key
  ) locks;
  PERFORM private.sync_plan_habits('program',membership.program_code,membership.id,person);
  PERFORM private.sync_plan_habits('plan',membership.plan_code,membership.id,person);
  RETURN NEW;
END $$;

CREATE TRIGGER load_habits_on_access AFTER INSERT OR UPDATE OF membership_id,contact_id,user_id,status,needs_onboarding_claim
  ON public.client_access FOR EACH ROW EXECUTE FUNCTION private.load_member_plan_habits();
CREATE TRIGGER load_habits_on_plan AFTER INSERT OR UPDATE OF program_code,plan_code,status
  ON public.client_memberships FOR EACH ROW EXECUTE FUNCTION private.load_member_plan_habits();

-- Matrix replaces only the reviewed column. Multi-select is additive and
-- validates the current recipients before saving any default or assignment.
CREATE FUNCTION private.write_habit_plan(p_scope text,p_target text,p_expected uuid[],p_habit_ids uuid[],p_add boolean)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE before_ids uuid[];
BEGIN
  IF private.can_manage_plan_habits() IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  IF p_expected IS NULL OR p_habit_ids IS NULL OR p_target IS NULL OR
     (CASE p_scope
       WHEN 'plan' THEN EXISTS (SELECT FROM public.program_product_plans WHERE plan_code=p_target AND active)
       WHEN 'program' THEN EXISTS (SELECT FROM public.program_catalog WHERE program_code=p_target AND active)
       ELSE false END) IS NOT TRUE THEN
    RAISE EXCEPTION 'Choose an active plan or program.' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('habit:'||p_scope||':'||p_target,0));
  IF cardinality(p_habit_ids)<>(SELECT count(*) FROM public.standard_habits WHERE id=ANY(p_habit_ids)) THEN
    RAISE EXCEPTION 'Review the selected habits again.' USING ERRCODE='22023';
  END IF;
  IF p_add THEN
    before_ids:=ARRAY(SELECT a.contact_id FROM public.client_access a
      JOIN public.client_memberships m ON m.id=a.membership_id AND m.status='active'
      WHERE a.status='active' AND (CASE p_scope WHEN 'plan' THEN m.plan_code ELSE m.program_code END)=p_target
      ORDER BY a.contact_id);
  ELSE
    before_ids:=ARRAY(SELECT d.standard_habit_id FROM private.plan_habit_defaults d
      WHERE d.scope=p_scope AND d.target=p_target ORDER BY d.standard_habit_id);
  END IF;
  IF before_ids IS DISTINCT FROM ARRAY(SELECT id FROM unnest(p_expected) id ORDER BY id) THEN
    RAISE EXCEPTION 'The selection changed. Reopen and review before saving.' USING ERRCODE='40001';
  END IF;
  IF NOT p_add THEN
    DELETE FROM private.plan_habit_defaults WHERE scope=p_scope AND target=p_target
      AND NOT (standard_habit_id=ANY(p_habit_ids));
  END IF;
  INSERT INTO private.plan_habit_defaults(scope,target,standard_habit_id,assigned_by)
    SELECT p_scope,p_target,id,auth.uid() FROM unnest(p_habit_ids) id
    ON CONFLICT DO NOTHING;
  RETURN private.sync_plan_habits(p_scope,p_target,NULL,NULL);
END $$;

CREATE FUNCTION private.assign_habit_templates(p_template_ids uuid[],p_scope text,p_target text,p_expected uuid[],p_defaults boolean)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE template uuid; total integer:=0;
BEGIN
  IF private.can_author_durable_content() IS NOT TRUE OR
    private.staff_has_permission(auth.uid(),'coaching.manage') IS NOT TRUE OR
    private.staff_has_permission(auth.uid(),'coaching.view') IS NOT TRUE OR
    private.staff_has_permission(auth.uid(),'crm.view') IS NOT TRUE THEN
    RAISE insufficient_privilege;
  END IF;
  IF p_defaults IS NULL OR coalesce(cardinality(p_template_ids),0)=0 OR
    cardinality(p_template_ids)<>(SELECT count(*) FROM public.standard_habits WHERE id=ANY(p_template_ids)) THEN
    RAISE EXCEPTION 'Choose one or more available habits.' USING ERRCODE='22023';
  END IF;
  IF p_defaults THEN
    RETURN private.write_habit_plan(p_scope,p_target,p_expected,p_template_ids,true);
  END IF;
  -- Reuse the existing contact, phase and exact roster checks. A failed
  -- selection aborts the whole transaction, including earlier insertions.
  FOR template IN SELECT id FROM unnest(p_template_ids) id ORDER BY id LOOP
    total:=total+private.assign_habit_template(template,p_scope,p_target,p_expected);
  END LOOP;
  RETURN total;
END $$;

CREATE FUNCTION private.save_habit_plan(p_scope text,p_target text,p_expected uuid[],p_habit_ids uuid[])
RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
  SELECT private.write_habit_plan(p_scope,p_target,p_expected,p_habit_ids,false)
$$;

CREATE FUNCTION public.habit_plan_matrix()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT private.habit_plan_matrix()
$$;
CREATE FUNCTION public.assign_habit_templates(p_template_ids uuid[],p_scope text,p_target text,p_expected uuid[],p_defaults boolean)
RETURNS integer LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT private.assign_habit_templates(p_template_ids,p_scope,p_target,p_expected,p_defaults)
$$;
CREATE FUNCTION public.save_habit_plan(p_scope text,p_target text,p_expected uuid[],p_habit_ids uuid[])
RETURNS integer LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT private.save_habit_plan(p_scope,p_target,p_expected,p_habit_ids)
$$;

REVOKE ALL ON FUNCTION private.can_manage_plan_habits(),
  private.sync_plan_habits(text,text,uuid,uuid),private.load_member_plan_habits(),
  private.write_habit_plan(text,text,uuid[],uuid[],boolean),
  private.habit_plan_matrix(),public.habit_plan_matrix(),
  private.assign_habit_templates(uuid[],text,text,uuid[],boolean),public.assign_habit_templates(uuid[],text,text,uuid[],boolean),
  private.save_habit_plan(text,text,uuid[],uuid[]),public.save_habit_plan(text,text,uuid[],uuid[])
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.habit_plan_matrix(),public.habit_plan_matrix(),
  private.assign_habit_templates(uuid[],text,text,uuid[],boolean),public.assign_habit_templates(uuid[],text,text,uuid[],boolean),
  private.save_habit_plan(text,text,uuid[],uuid[]),public.save_habit_plan(text,text,uuid[],uuid[])
  TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
