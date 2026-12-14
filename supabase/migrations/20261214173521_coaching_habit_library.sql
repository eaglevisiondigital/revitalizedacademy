BEGIN;

-- Reuse the installed standard_habits contract (20261210184636). The
-- recovered baseline predates it, so provision the same empty structure and
-- actor checks only when missing. Existing standards are never changed.
DO $standard$
BEGIN
  IF to_regclass('public.standard_habits') IS NULL THEN
    CREATE TABLE public.standard_habits (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 220),
      frequency text NOT NULL CHECK (frequency IN ('daily','weekly')),
      target_per_period numeric NOT NULL CHECK (target_per_period BETWEEN 0.1 AND 100000),
      unit text CHECK (char_length(unit)<=60),
      instructions text NOT NULL CHECK (char_length(btrim(instructions)) BETWEEN 1 AND 3000),
      created_by uuid NOT NULL REFERENCES auth.users(id),
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX standard_habits_title_key ON public.standard_habits(lower(btrim(title)));
    ALTER TABLE public.standard_habits ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.standard_habits FROM PUBLIC,anon,authenticated;
    GRANT SELECT, INSERT ON public.standard_habits TO authenticated;
    CREATE POLICY standard_habits_staff_read ON public.standard_habits FOR SELECT TO authenticated
      USING ((SELECT private.active_staff_session()) AND (SELECT private.staff_has_permission(auth.uid(),'coaching.view')));
    CREATE POLICY standard_habits_staff_create ON public.standard_habits FOR INSERT TO authenticated
      WITH CHECK (created_by=(SELECT auth.uid()) AND (SELECT private.can_author_durable_content())
        AND (SELECT private.staff_has_permission(auth.uid(),'coaching.manage')));
    ALTER TABLE public.client_habits ADD COLUMN standard_habit_id uuid REFERENCES public.standard_habits(id);
    CREATE UNIQUE INDEX client_habits_active_standard_key ON public.client_habits(contact_id,standard_habit_id)
      WHERE status='active' AND standard_habit_id IS NOT NULL;
    CREATE POLICY client_habits_coach_assignment_provenance ON public.client_habits AS RESTRICTIVE
      FOR INSERT TO authenticated WITH CHECK (
        (standard_habit_id IS NULL AND metadata->>'assignment_source' IS DISTINCT FROM 'coach')
        OR (created_by=(SELECT auth.uid()) AND private.habit_staff_access(contact_id,true,false)));
  END IF;
END;
$standard$;

-- Preserve the target in force on logged days when a coach changes an assignment.
-- No rewrites of member check-ins or notes. Day-of edits apply to today's target.
CREATE TABLE private.habit_previous_targets (
  checkin_id uuid PRIMARY KEY REFERENCES public.habit_checkins(id) ON DELETE CASCADE,
  target numeric NOT NULL
);
ALTER TABLE private.habit_previous_targets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.habit_previous_targets FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.edit_coaching_habit(
  p_contact_id uuid, p_habit_id uuid, p_updated_at timestamptz, p_title text,
  p_category text, p_frequency text, p_target numeric, p_unit text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  previous public.client_habits%ROWTYPE;
BEGIN
  IF private.habit_staff_access(p_contact_id,true,false) IS NOT TRUE THEN
    RAISE EXCEPTION 'No coaching access to this habit' USING ERRCODE='42501';
  END IF;
  IF coalesce(char_length(btrim(p_title)),0) NOT BETWEEN 1 AND 220
     OR char_length(p_category)>120 OR char_length(p_unit)>60
     OR p_frequency IS NULL OR p_frequency NOT IN ('daily','weekly','custom')
     OR p_target IS NULL OR p_target NOT BETWEEN 0.1 AND 100000 THEN
    RAISE EXCEPTION 'Enter a name, valid frequency and positive target' USING ERRCODE='22023';
  END IF;
  SELECT h.* INTO previous FROM public.client_habits h
    WHERE h.id=p_habit_id AND h.contact_id=p_contact_id AND h.status='active'
      AND private.habit_membership_matches(p_contact_id,h.membership_id)
      AND h.updated_at=p_updated_at FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The assignment changed or is unavailable. Reopen the client record.' USING ERRCODE='40001';
  END IF;
  IF previous.target_per_period <> p_target THEN
    INSERT INTO private.habit_previous_targets(checkin_id,target)
      SELECT c.id,previous.target_per_period FROM public.habit_checkins c
      WHERE c.habit_id=p_habit_id AND c.contact_id=p_contact_id AND c.checkin_date<current_date
      ON CONFLICT DO NOTHING;
  END IF;
  UPDATE public.client_habits SET title=btrim(p_title),category=nullif(btrim(p_category),''),
    frequency=p_frequency,target_per_period=p_target,unit=nullif(btrim(p_unit),''),updated_at=clock_timestamp()
    WHERE id=previous.id;
  RETURN previous.id;
END;
$$;

-- A phase is the phase of the member's currently assigned meal plan. Phase
-- membership is private. A management grant alone cannot reveal it.
CREATE FUNCTION private.habit_assignment_targets()
RETURNS TABLE(contact_id uuid, member_name text, program_code text, program_name text, plan_code text, plan_name text, phase_id uuid, phase_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT DISTINCT c.id,coalesce(nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),''),'Member'),
    m.program_code,coalesce(program.name,m.program_code),m.plan_code,product.display_name,phase.id,phase.name
  FROM public.client_access a
  JOIN public.client_memberships m ON m.id=a.membership_id AND m.status='active'
  JOIN public.contacts c ON c.id=a.contact_id
  LEFT JOIN public.program_catalog program ON program.program_code=m.program_code
  LEFT JOIN public.program_product_plans product ON product.plan_code=m.plan_code
  LEFT JOIN LATERAL (
    SELECT p.id,p.name FROM public.client_meal_plans plan
    JOIN public.meal_plan_templates t ON t.id=plan.template_id
    JOIN public.nutrition_phases p ON p.id=t.phase_id AND p.active
    WHERE plan.contact_id=c.id AND (plan.membership_id IS NULL OR plan.membership_id=m.id)
      AND plan.status='active' AND plan.starts_on<=current_date AND (plan.ends_on IS NULL OR plan.ends_on>=current_date)
      AND private.habit_staff_access(c.id,false,true)
  ) AS phase ON true
  WHERE a.status='active'
    AND private.can_author_durable_content()
    AND private.staff_has_permission(auth.uid(),'crm.view')
    AND private.habit_staff_access(c.id,true,false)
  ORDER BY 2,1;
$$;

-- The previewed roster must still be the exact in-scope roster on submission.
-- An overlapping plan/phase or a double submit cannot duplicate an assignment.
CREATE FUNCTION private.assign_habit_template(
  p_template_id uuid, p_scope text, p_target text, p_expected uuid[]
) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  template public.standard_habits%ROWTYPE;
  recipients uuid[];
  created integer;
BEGIN
  IF private.can_author_durable_content() IS NOT TRUE THEN
    RAISE EXCEPTION 'Habit content permission required' USING ERRCODE='42501';
  END IF;
  SELECT * INTO template FROM public.standard_habits WHERE id=p_template_id FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This habit changed or is unavailable. Reopen the library.' USING ERRCODE='40001';
  END IF;
  SELECT array_agg(DISTINCT target.contact_id ORDER BY target.contact_id) INTO recipients
    FROM private.habit_assignment_targets() target
    WHERE CASE p_scope WHEN 'member' THEN target.contact_id::text
                       WHEN 'program' THEN target.program_code
                       WHEN 'plan' THEN target.plan_code
                       WHEN 'phase' THEN target.phase_id::text END = p_target;
  IF recipients IS NULL OR recipients IS DISTINCT FROM (SELECT array_agg(id ORDER BY id) FROM unnest(p_expected) id) THEN
    RAISE EXCEPTION 'Member selection changed or is unavailable. Review your selection again.' USING ERRCODE='42501';
  END IF;
  INSERT INTO public.client_habits (
    contact_id,membership_id,standard_habit_id,title,frequency,target_per_period,unit,created_by,metadata
  ) SELECT a.contact_id,a.membership_id,template.id,template.title,template.frequency,
      template.target_per_period,template.unit,auth.uid(),jsonb_build_object(
        'assignment_source','coach','instructions',template.instructions)
    FROM public.client_access a
    WHERE a.contact_id=ANY(recipients) AND a.status='active' AND private.habit_staff_access(a.contact_id,true,false)
      AND NOT EXISTS (SELECT FROM public.client_habits h WHERE h.contact_id=a.contact_id
        AND h.standard_habit_id=template.id AND h.status='paused')
    ORDER BY a.contact_id
    ON CONFLICT (contact_id,standard_habit_id) WHERE standard_habit_id IS NOT NULL AND status='active'
      DO NOTHING;
  GET DIAGNOSTICS created=ROW_COUNT;
  RETURN created;
END;
$$;

-- Read actual completions across the regular and 40-day Mission checklists.
-- Mission tables belong to the separately installed Home schema. Keep regular
-- check-ins available in environments without that optional module.
CREATE FUNCTION private.get_my_habit_progress(p_date date,p_time_zone text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE
  actor uuid := auth.uid();
  member_id uuid;
  membership uuid;
  mission_days date[] := '{}';
  result jsonb;
BEGIN
  SELECT a.contact_id,a.membership_id INTO member_id,membership FROM public.client_access a
    WHERE a.user_id=actor AND a.status='active' AND private.habit_member_access(a.contact_id)
    ORDER BY a.activated_at DESC NULLS LAST,a.contact_id LIMIT 1;
  IF member_id IS NULL THEN
    RAISE EXCEPTION 'Active membership required' USING ERRCODE='42501';
  END IF;
  IF p_date IS NULL OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name=p_time_zone)
     OR p_date IS DISTINCT FROM (statement_timestamp() AT TIME ZONE p_time_zone)::date THEN
    RAISE EXCEPTION 'Refresh to load the current day' USING ERRCODE='22023';
  END IF;
  IF to_regclass('private.health_mission_checkins') IS NOT NULL THEN
    -- A local undo takes precedence over a legacy UTC check-in on the same day.
    SELECT array_agg(DISTINCT day) INTO mission_days FROM (
      SELECT DISTINCT ON (ch.habit_id,day) ch.habit_id,
        CASE WHEN coalesce((to_jsonb(ch)->>'local_calendar')::boolean,false)
          THEN ch.checkin_date ELSE (ch.updated_at AT TIME ZONE p_time_zone)::date END AS day,
        ch.completed
      FROM private.health_mission_checkins ch
      JOIN private.health_mission_habits h ON h.id=ch.habit_id
      JOIN private.health_missions m ON m.id=h.mission_id
      WHERE m.contact_id=member_id AND m.membership_id=membership AND ch.member_user_id=actor
      ORDER BY ch.habit_id,day,coalesce((to_jsonb(ch)->>'local_calendar')::boolean,false) DESC,ch.updated_at DESC
    ) actual WHERE completed AND day<=p_date;
  END IF;
  WITH completions AS (
    SELECT c.checkin_date AS day
    FROM public.habit_checkins c JOIN public.client_habits h ON h.id=c.habit_id AND h.contact_id=c.contact_id
    LEFT JOIN private.habit_previous_targets old ON old.checkin_id=c.id
    WHERE c.contact_id=member_id AND c.created_by=actor AND c.source='member'
      AND c.checkin_date BETWEEN h.starts_on AND least(h.ends_on,p_date)
      AND c.value>=coalesce(old.target,h.target_per_period) AND c.value<'Infinity'::numeric
    UNION SELECT unnest(mission_days)
  ), numbered AS (
    SELECT day, row_number() OVER (ORDER BY day DESC)::int AS day_number,
           max(day) OVER () AS last_day FROM completions
  ), due AS (
    SELECT h.id,h.title AS name,h.target_per_period AS target,h.unit,h.frequency,
      h.metadata->>'instructions' AS description,coalesce(c.value,0) AS value,
      coalesce(c.value>=h.target_per_period,false) AS completed
    FROM public.client_habits h LEFT JOIN public.habit_checkins c
      ON c.contact_id=h.contact_id AND c.habit_id=h.id AND c.checkin_date=p_date
    WHERE h.contact_id=member_id AND h.status='active' AND h.starts_on<=p_date
      AND (h.membership_id IS NULL OR h.membership_id=membership)
      AND (h.ends_on IS NULL OR h.ends_on>=p_date)
      AND (h.frequency<>'weekly' OR (p_date-h.starts_on)%7=0)
  )
  SELECT jsonb_build_object(
    'date',p_date,
    'streak', count(*) FILTER (WHERE last_day>=p_date-1 AND last_day-day=day_number-1),
    'dashboard_level',count(*)::text,
    'habits',coalesce((SELECT jsonb_agg(to_jsonb(d) ORDER BY d.name,d.id) FROM due d),'[]'::jsonb)
  ) INTO result FROM numbered;
  RETURN result;
END;
$$;


-- Keep privileged functions in the unexposed schema. Public entry points
-- preserve the authenticated actor, with no dynamic SQL or caller-supplied user.
CREATE FUNCTION public.get_my_habit_progress(p_date date,p_time_zone text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT private.get_my_habit_progress(p_date,p_time_zone);
$$;
CREATE FUNCTION public.habit_assignment_targets()
RETURNS TABLE(contact_id uuid, member_name text, program_code text, program_name text,
  plan_code text, plan_name text, phase_id uuid, phase_name text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT * FROM private.habit_assignment_targets();
$$;
CREATE FUNCTION public.assign_habit_template(
  p_template_id uuid, p_scope text, p_target text, p_expected uuid[]
) RETURNS integer LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT private.assign_habit_template(p_template_id,p_scope,p_target,p_expected);
$$;
CREATE FUNCTION public.edit_coaching_habit(
  p_contact_id uuid, p_habit_id uuid, p_updated_at timestamptz, p_title text,
  p_category text, p_frequency text, p_target numeric, p_unit text
) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT private.edit_coaching_habit(p_contact_id,p_habit_id,p_updated_at,p_title,p_category,p_frequency,p_target,p_unit);
$$;

REVOKE ALL ON FUNCTION
  public.get_my_habit_progress(date,text),
  public.habit_assignment_targets(),
  public.assign_habit_template(uuid,text,text,uuid[]),
  public.edit_coaching_habit(uuid,uuid,timestamptz,text,text,text,numeric,text),
  private.get_my_habit_progress(date,text),
  private.habit_assignment_targets(),
  private.assign_habit_template(uuid,text,text,uuid[]),
  private.edit_coaching_habit(uuid,uuid,timestamptz,text,text,text,numeric,text)
  FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION
  public.get_my_habit_progress(date,text),
  public.habit_assignment_targets(),
  public.assign_habit_template(uuid,text,text,uuid[]),
  public.edit_coaching_habit(uuid,uuid,timestamptz,text,text,text,numeric,text),
  private.get_my_habit_progress(date,text),
  private.habit_assignment_targets(),
  private.assign_habit_template(uuid,text,text,uuid[]),
  private.edit_coaching_habit(uuid,uuid,timestamptz,text,text,text,numeric,text)
  TO authenticated;

COMMIT;
