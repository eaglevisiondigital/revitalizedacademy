-- Forward only, after hhl_class_groups. Never store internal meetings in
-- group classes: historical member readers also query that table directly.
BEGIN;
CREATE TABLE private.hhl_team_meetings (
  LIKE private.hhl_group_classes INCLUDING DEFAULTS INCLUDING CONSTRAINTS,
  PRIMARY KEY (id),
  FOREIGN KEY (changed_by) REFERENCES auth.users(id),
  audience text NOT NULL CHECK (audience IN ('staff','advocates','team')),
  CHECK (group_id IS NULL AND class_type_id IS NULL)
);
ALTER TABLE private.hhl_team_meetings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.hhl_team_meetings FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.hhl_team_schedule(p_action text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  actor uuid := auth.uid();
  target uuid;
  anchor timestamp;
  instant timestamptz;
  days smallint[] := '{}';
  local_today date := (now() AT TIME ZONE 'America/New_York')::date;
  staff boolean;
  advocate boolean;
  result jsonb;
BEGIN
  IF actor IS NULL THEN RAISE insufficient_privilege; END IF;
  IF p_action IN ('list','join') THEN
    staff := private.active_staff_session() IS TRUE AND EXISTS (
      SELECT 1 FROM public.staff_access WHERE user_id=actor AND role IN ('owner','admin','coach','support')
    );
    advocate := private.affiliate_referral_authority(actor) IS TRUE;
    IF NOT (staff OR advocate) THEN RAISE insufficient_privilege; END IF;
    WITH meetings AS (
      SELECT m.id,m.title,m.description,m.minutes,m.zoom_url IS NOT NULL AS has_zoom,
        t.local_time AT TIME ZONE 'America/New_York' AS starts_at
      FROM private.hhl_team_meetings m
      CROSS JOIN generate_series(-1,56) AS dates(n)
      CROSS JOIN LATERAL (SELECT (local_today+n)+m.eastern_start::time AS local_time) t
      WHERE m.status='published'
        AND (m.audience='team' OR (staff AND m.audience='staff') OR (advocate AND m.audience='advocates'))
        AND private.hhl_occurs(m.eastern_start::date,m.repeat,m.weekdays,local_today+n)
        AND (m.until_date IS NULL OR local_today+n<=m.until_date)
        AND (t.local_time AT TIME ZONE 'America/New_York' AT TIME ZONE 'America/New_York')=t.local_time
    )
    SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY m.starts_at,m.id),'[]') INTO result FROM meetings m
    WHERE m.starts_at+make_interval(mins=>m.minutes)>now() AND m.starts_at<now()+interval '56 days';
    IF p_action='list' THEN RETURN result; END IF;
    SELECT to_jsonb(m.zoom_url) INTO result FROM private.hhl_team_meetings m
    WHERE m.id=(p_data->>'id')::uuid AND EXISTS (
      SELECT 1 FROM jsonb_array_elements(result) e WHERE (e->>'id')::uuid=m.id
        AND (e->>'starts_at')::timestamptz=(p_data->>'starts_at')::timestamptz
    );
    RETURN result;
  END IF;
  IF private.hhl_staff_allowed(true) IS NOT TRUE OR private.hhl_staff_allowed(false) IS NOT TRUE THEN
    RAISE insufficient_privilege;
  END IF;
  IF p_action='manage' THEN
    RETURN (SELECT coalesce(jsonb_agg((to_jsonb(m)-'changed_at'-'changed_by'-'eastern_start') ||
      jsonb_build_object('starts_at',m.eastern_start AT TIME ZONE 'America/New_York')
      ORDER BY m.eastern_start),'[]') FROM private.hhl_team_meetings m);
  END IF;
  IF p_action IS DISTINCT FROM 'save' THEN RAISE invalid_parameter_value; END IF;
  target := nullif(p_data->>'id','')::uuid;
  anchor := (p_data->>'eastern_start')::timestamp;
  instant := anchor AT TIME ZONE 'America/New_York';
  IF (instant AT TIME ZONE 'America/New_York') IS DISTINCT FROM anchor OR
    ((instant-interval '1 hour') AT TIME ZONE 'America/New_York')=anchor THEN
    RAISE invalid_parameter_value;
  END IF;
  IF p_data->>'repeat'='custom' THEN
    days := ARRAY(SELECT DISTINCT d::smallint FROM jsonb_array_elements_text(p_data->'weekdays') d ORDER BY 1);
  END IF;
  IF target IS NULL THEN
    INSERT INTO private.hhl_team_meetings(title,description,eastern_start,minutes,repeat,until_date,
      status,changed_by,weekdays,zoom_url,audience)
    VALUES(trim(p_data->>'title'),trim(p_data->>'description'),anchor,(p_data->>'minutes')::integer,
      p_data->>'repeat',nullif(p_data->>'until_date','')::date,p_data->>'status',actor,days,
      nullif(trim(p_data->>'zoom_url'),''),p_data->>'audience') RETURNING id INTO target;
  ELSE
    UPDATE private.hhl_team_meetings SET title=trim(p_data->>'title'),description=trim(p_data->>'description'),
      eastern_start=anchor,minutes=(p_data->>'minutes')::integer,repeat=p_data->>'repeat',
      until_date=nullif(p_data->>'until_date','')::date,status=p_data->>'status',weekdays=days,
      zoom_url=nullif(trim(p_data->>'zoom_url'),''),audience=p_data->>'audience',
      changed_by=actor,changed_at=now(),revision=revision+1
    WHERE id=target AND revision=(p_data->>'revision')::integer;
    IF NOT FOUND THEN RAISE serialization_failure; END IF;
  END IF;
  RETURN jsonb_build_object('id',target,'saved',true);
END $$;

CREATE FUNCTION public.hhl_team_schedule(p_action text,p_data jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT private.hhl_team_schedule(p_action,p_data)
$$;
REVOKE ALL ON FUNCTION private.hhl_team_schedule(text,jsonb),public.hhl_team_schedule(text,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.hhl_team_schedule(text,jsonb),public.hhl_team_schedule(text,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
