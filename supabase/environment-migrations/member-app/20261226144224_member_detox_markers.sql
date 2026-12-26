-- Run after bowel_logging on the member-app track. Only the existing bowel
-- record is visible to an assigned coach. The new details are member-only.
BEGIN;

CREATE TABLE private.detox_bowel_details (
  bowel_id uuid PRIMARY KEY REFERENCES public.bowel_entries(id) ON DELETE CASCADE,
  duration smallint NOT NULL CHECK (duration BETWEEN 1 AND 3),
  ease smallint NOT NULL CHECK (ease BETWEEN 1 AND 5)
);
CREATE TABLE private.urination_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  log_date date NOT NULL,
  log_time time NOT NULL,
  color smallint NOT NULL CHECK (color BETWEEN 1 AND 5),
  ease smallint NOT NULL CHECK (ease BETWEEN 1 AND 4),
  note text CHECK (length(note) <= 1000)
);
CREATE INDEX urination_member_day ON private.urination_entries(created_by, contact_id, log_date, log_time);
CREATE INDEX urination_subject ON private.urination_entries(contact_id);
CREATE TABLE private.detox_checkins (
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  log_date date NOT NULL,
  answers jsonb NOT NULL,
  PRIMARY KEY (contact_id, created_by, log_date)
);
CREATE INDEX detox_checkins_author ON private.detox_checkins(created_by);
ALTER TABLE private.detox_bowel_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.urination_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.detox_checkins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.detox_bowel_details, private.urination_entries, private.detox_checkins
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.save_my_detox_marker(
  p_date date, p_time time, p_kind text, p_ease integer, p_color integer,
  p_bristol_type integer, p_duration integer, p_note text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  subject uuid := (SELECT contact_id FROM private.bowel_member());
  saved uuid;
BEGIN
  IF subject IS NULL THEN RAISE insufficient_privilege; END IF;
  IF p_date IS NULL OR p_date NOT BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'
     OR p_time IS NULL OR p_time >= TIME '24:00' OR p_ease IS NULL OR length(p_note)>1000
  THEN RAISE invalid_parameter_value; END IF;

  IF p_kind = 'bowel' AND p_color IS NULL AND p_bristol_type BETWEEN 1 AND 7
     AND p_duration BETWEEN 1 AND 3 AND p_ease BETWEEN 1 AND 5 THEN
    saved := private.save_my_bowel_entry(NULL,p_date,p_time,p_bristol_type,p_note);
    INSERT INTO private.detox_bowel_details VALUES (saved,p_duration,p_ease);
  ELSIF p_kind = 'urine' AND p_bristol_type IS NULL AND p_duration IS NULL
     AND p_color BETWEEN 1 AND 5 AND p_ease BETWEEN 1 AND 4 THEN
    INSERT INTO private.urination_entries(contact_id,created_by,log_date,log_time,color,ease,note)
      VALUES (subject, auth.uid(), p_date, p_time, p_color, p_ease, nullif(btrim(p_note),''))
      RETURNING id INTO saved;
  ELSE
    RAISE invalid_parameter_value;
  END IF;
  RETURN saved;
END;
$$;

CREATE FUNCTION private.delete_my_urination(p_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE subject uuid := (SELECT contact_id FROM private.bowel_member());
BEGIN
  IF subject IS NULL THEN RAISE insufficient_privilege; END IF;
  DELETE FROM private.urination_entries
    WHERE id=p_id AND contact_id=subject AND created_by=auth.uid();
  RETURN FOUND;
END;
$$;

-- Keep the seven questionnaire responses, never an externally supplied score.
-- Each value is the ordered A/B/C choices for that pathway. Exactly one
-- reproductive question set is applicable. A day can be revised in place.
CREATE FUNCTION private.save_my_detox_checkin(p_date date, p_answers jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE subject uuid := (SELECT contact_id FROM private.bowel_member());
BEGIN
  IF subject IS NULL THEN RAISE insufficient_privilege; END IF;
  IF p_date IS NULL OR p_date NOT BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'
    OR jsonb_typeof(p_answers) IS DISTINCT FROM 'object' OR octet_length(p_answers::text)>512
  THEN RAISE invalid_parameter_value; END IF;
  IF NOT (p_answers ?& ARRAY['colon','kidneys','liver','lymph','brain','lungs'])
     OR (p_answers ? 'women') = (p_answers ? 'men')
     OR p_answers - ARRAY['colon','kidneys','liver','lymph','brain','women','men','lungs'] <> '{}'
     OR EXISTS (
       SELECT FROM jsonb_each_text(p_answers) a
       WHERE value IS NULL OR value !~ '^[ABC]+$' OR length(value) <> CASE
         WHEN key='colon' THEN 8 WHEN key='kidneys' THEN 6
         WHEN key IN ('liver','lymph','brain') THEN 7 ELSE 4 END
     )
  THEN RAISE invalid_parameter_value; END IF;
  INSERT INTO private.detox_checkins(contact_id,created_by,log_date,answers)
    VALUES (subject,auth.uid(),p_date,p_answers)
    ON CONFLICT (contact_id,created_by,log_date) DO UPDATE SET answers=excluded.answers;
  RETURN true;
END;
$$;

CREATE FUNCTION private.get_my_detox_markers(p_date date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  subject uuid := (SELECT contact_id FROM private.bowel_member());
  actor uuid := auth.uid();
BEGIN
  IF subject IS NULL THEN RAISE insufficient_privilege; END IF;
  IF p_date IS NULL OR p_date NOT BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'
  THEN RAISE invalid_parameter_value; END IF;
  -- Preserve original local wall-clock dates. Never fetch historical free text
  -- just to total counts for the graph. Includes the previous year for comparison.
  RETURN (
    WITH counts AS (
      SELECT log_date, count(*) AS bowel, 0 AS urine FROM public.bowel_entries
       WHERE contact_id=subject AND created_by=actor
         AND log_date BETWEEN date_trunc('year',p_date::timestamp)::date - interval '1 year' AND p_date
       GROUP BY log_date
      UNION ALL
      SELECT log_date, 0, count(*) FROM private.urination_entries
       WHERE contact_id=subject AND created_by=actor
         AND log_date BETWEEN date_trunc('year',p_date::timestamp)::date - interval '1 year' AND p_date
       GROUP BY log_date
    ), days AS (
      SELECT log_date, sum(bowel) AS bowel, sum(urine) AS urine FROM counts GROUP BY log_date
    ), entries AS (
      SELECT b.id, 'bowel' AS kind, b.log_time, b.bristol_type, d.duration, d.ease, NULL::smallint AS color, b.note
        FROM public.bowel_entries b LEFT JOIN private.detox_bowel_details d ON b.id=d.bowel_id
       WHERE b.contact_id=subject AND b.created_by=actor AND b.log_date=p_date
      UNION ALL
      SELECT id, 'urine', log_time, NULL, NULL, ease, color, note FROM private.urination_entries
       WHERE contact_id=subject AND created_by=actor AND log_date=p_date
    )
    SELECT jsonb_build_object(
      'date',p_date,
      'items',coalesce((SELECT jsonb_agg(e ORDER BY e.log_time DESC,e.id) FROM entries e),'[]'),
      'counts',coalesce((SELECT jsonb_agg(d ORDER BY d.log_date) FROM days d),'[]'),
      'checkin',(SELECT jsonb_build_object('date',log_date,'answers',answers)
        FROM private.detox_checkins WHERE contact_id=subject AND created_by=actor AND log_date<=p_date
        ORDER BY log_date DESC LIMIT 1)
    )
  );
END;
$$;

CREATE FUNCTION public.save_my_detox_marker(
  p_date date, p_time time, p_kind text, p_ease integer, p_color integer DEFAULT NULL,
  p_bristol_type integer DEFAULT NULL, p_duration integer DEFAULT NULL, p_note text DEFAULT NULL
) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.save_my_detox_marker(p_date,p_time,p_kind,p_ease,p_color,p_bristol_type,p_duration,p_note)
$$;
CREATE FUNCTION public.delete_my_urination(p_id uuid)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.delete_my_urination(p_id)
$$;
CREATE FUNCTION public.save_my_detox_checkin(p_date date,p_answers jsonb)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.save_my_detox_checkin(p_date,p_answers)
$$;
CREATE FUNCTION public.get_my_detox_markers(p_date date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.get_my_detox_markers(p_date)
$$;

REVOKE ALL ON FUNCTION private.get_my_detox_markers(date),public.get_my_detox_markers(date),
  private.save_my_detox_marker(date,time,text,integer,integer,integer,integer,text),
  public.save_my_detox_marker(date,time,text,integer,integer,integer,integer,text),
  private.save_my_detox_checkin(date,jsonb), public.save_my_detox_checkin(date,jsonb),
  private.delete_my_urination(uuid), public.delete_my_urination(uuid)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.get_my_detox_markers(date),public.get_my_detox_markers(date),
  private.save_my_detox_marker(date,time,text,integer,integer,integer,integer,text),
  public.save_my_detox_marker(date,time,text,integer,integer,integer,integer,text),
  private.save_my_detox_checkin(date,jsonb), public.save_my_detox_checkin(date,jsonb),
  private.delete_my_urination(uuid), public.delete_my_urination(uuid)
TO authenticated;
COMMIT;
