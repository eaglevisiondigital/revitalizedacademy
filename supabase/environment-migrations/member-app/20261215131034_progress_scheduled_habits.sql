-- Install only on the matching member-app schema, after the habit library.
-- Leave daily-only readers (including the old Home reader) unchanged.
BEGIN;

-- The previous target table is private. Return only the outcome of an
-- authorized check-in, never the private target or any member identifiers.
CREATE FUNCTION private.progress_previous_result(p_checkin uuid)
RETURNS boolean LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = '' AS $$
  SELECT c.value >= old.target AND c.value < 'Infinity'::numeric
  FROM public.habit_checkins c
  JOIN private.habit_previous_targets old ON old.checkin_id=c.id
  JOIN public.client_habits h ON h.id=c.habit_id AND h.contact_id=c.contact_id
  WHERE c.id=p_checkin AND (SELECT auth.uid()) IS NOT NULL AND (
    (c.contact_id = (SELECT private.client_surface_contact()) AND private.habit_member_access(c.contact_id))
    OR (private.client_surface_staff_access(c.contact_id) AND private.habit_staff_access(c.contact_id,false,true))
  )
$$;
REVOKE ALL ON FUNCTION private.progress_previous_result(uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.progress_previous_result(uuid) TO authenticated;

-- Only replace the aggregate in the invoker. Keep its contact guard, RLS,
-- time zone validation, date bounds, other metrics and grants in force.
DO $migration$
DECLARE
  definition text;
  source_hash text;
  existing constant text := $old$SELECT day, count(*) FILTER (WHERE completed) AS completed, count(*) AS total
    FROM private.client_surface_daily_habits(p_contact_id, start_date, p_end_date)
    GROUP BY day$old$;
  scheduled constant text := $new$SELECT days.day, count(*) FILTER (WHERE coalesce(
      private.progress_previous_result(c.id),
      c.value >= h.target_per_period AND c.value < 'Infinity'::numeric, false
    )) AS completed, count(*) AS total
    FROM public.client_habits h
    CROSS JOIN LATERAL (
      SELECT start_date + n AS day FROM generate_series(0, p_end_date - start_date) n
    ) days
    LEFT JOIN public.habit_checkins c
      ON c.habit_id=h.id AND c.contact_id=h.contact_id AND c.checkin_date=days.day
    WHERE h.contact_id=p_contact_id AND days.day >= h.starts_on
      AND (h.ends_on IS NULL OR days.day <= h.ends_on)
      AND (h.status='active' OR c.id IS NOT NULL)
      AND (h.frequency='daily' OR (h.frequency='weekly' AND (days.day-h.starts_on)%7=0))
    GROUP BY days.day$new$;
BEGIN
  SELECT pg_get_functiondef(oid), md5(prosrc) INTO definition, source_hash
  FROM pg_proc
  WHERE oid='private.client_surface_progress(uuid,integer,date,text,boolean)'::regprocedure
    AND NOT prosecdef AND prolang=(SELECT oid FROM pg_language WHERE lanname='plpgsql');
  IF source_hash IS DISTINCT FROM '2015e234a02c4f76a275b1f7c2a5acf7'
     OR position(existing IN definition)=0 THEN
    RAISE EXCEPTION 'Reconcile the installed Progress reader before changing habit counts';
  END IF;
  EXECUTE replace(definition, existing, scheduled);
END;
$migration$;

COMMIT;
