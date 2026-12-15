-- Apply after member class registration in the reconciled HHL environment.
BEGIN;
ALTER TABLE private.hhl_group_classes
  DROP CONSTRAINT hhl_group_classes_repeat_check,
  DROP CONSTRAINT hhl_group_classes_check,
  ADD COLUMN weekdays smallint[] NOT NULL DEFAULT '{}',
  ADD COLUMN zoom_url text,
  ADD CHECK (repeat IN ('once','weekly','monthly','monthly_weekday','custom')),
  ADD CHECK (until_date IS NULL OR (repeat <> 'once' AND isfinite(until_date) AND until_date >= eastern_start::date)),
  ADD CHECK (CASE WHEN repeat='custom' THEN
    cardinality(weekdays) BETWEEN 1 AND 7 AND weekdays <@ ARRAY[1,2,3,4,5,6,7]::smallint[]
    AND extract(isodow FROM eastern_start)::smallint=ANY(weekdays)
    ELSE cardinality(weekdays)=0 END),
  ADD CHECK (zoom_url IS NULL OR (length(zoom_url)<=2048 AND
    zoom_url ~ '^https://([a-zA-Z0-9-]+\.)*zoom\.(us|com)/(j/[0-9]{9,12}|my/[a-zA-Z0-9._-]+)(\?[^[:space:][:cntrl:]#\\]*)?$'));

-- Only the class writer changes. Keep the original staff checks, HHL session
-- handler and private overview. Retire direct calls to the old writer.
ALTER FUNCTION private.hhl_event_operations(text,jsonb) RENAME TO hhl_operations_legacy;
REVOKE ALL ON FUNCTION private.hhl_operations_legacy(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.hhl_event_operations(p_action text, p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_id uuid;
  v_start timestamp;
  v_instant timestamptz;
  v_days smallint[] := '{}';
  v_zoom text;
BEGIN
  IF p_action IS DISTINCT FROM 'class-save' THEN
    RETURN private.hhl_operations_legacy(p_action,p_data);
  END IF;
  IF private.hhl_staff_allowed(false) IS NOT TRUE OR private.hhl_staff_allowed(true) IS NOT TRUE THEN
    RAISE insufficient_privilege;
  END IF;
  v_id := nullif(p_data->>'id','')::uuid;
  v_start := (p_data->>'eastern_start')::timestamp;
  v_instant := v_start AT TIME ZONE 'America/New_York';
  IF (v_instant AT TIME ZONE 'America/New_York') IS DISTINCT FROM v_start OR
     ((v_instant-interval '1 hour') AT TIME ZONE 'America/New_York')=v_start THEN
    RAISE EXCEPTION 'ambiguous_or_missing_time' USING errcode='22023';
  END IF;
  IF p_data->>'repeat'='custom' THEN
    v_days := ARRAY(SELECT DISTINCT day::smallint FROM jsonb_array_elements_text(p_data->'weekdays') day ORDER BY 1);
  END IF;
  v_zoom := nullif(trim(p_data->>'zoom_url'),'');
  IF v_id IS NULL THEN
    INSERT INTO private.hhl_group_classes(title,description,eastern_start,minutes,repeat,until_date,status,changed_by,weekdays,zoom_url)
    VALUES (trim(p_data->>'title'),trim(p_data->>'description'),v_start,(p_data->>'minutes')::integer,
      p_data->>'repeat',nullif(p_data->>'until_date','')::date,p_data->>'status',auth.uid(),v_days,v_zoom)
    RETURNING id INTO v_id;
  ELSE
    UPDATE private.hhl_group_classes SET title=trim(p_data->>'title'), description=trim(p_data->>'description'),
      eastern_start=v_start, minutes=(p_data->>'minutes')::integer, repeat=p_data->>'repeat',
      until_date=nullif(p_data->>'until_date','')::date, status=p_data->>'status',
      weekdays=v_days, zoom_url=CASE WHEN p_data ? 'zoom_url' THEN v_zoom ELSE zoom_url END,
      changed_by=auth.uid(), changed_at=now(), revision=revision+1
      WHERE id=v_id AND revision=(p_data->>'revision')::integer;
    IF NOT FOUND THEN RAISE EXCEPTION 'class_revision_conflict' USING errcode='40001'; END IF;
  END IF;
  RETURN jsonb_build_object('saved',true,'id',v_id);
END $$;

-- The anchor determines the ordinal weekday. Absent dates (31st, fifth
-- Tuesday) skip that month. Do not slide them into a different class slot.
CREATE FUNCTION private.hhl_occurs(anchor_date date, frequency text, weekdays smallint[], on_date date)
RETURNS boolean LANGUAGE sql IMMUTABLE STRICT SET search_path='' AS $$
  SELECT on_date >= anchor_date AND CASE frequency
    WHEN 'once' THEN on_date=anchor_date
    WHEN 'weekly' THEN (on_date-anchor_date)%7=0
    WHEN 'monthly' THEN extract(day FROM on_date)=extract(day FROM anchor_date)
    WHEN 'monthly_weekday' THEN (on_date-anchor_date)%7=0
      AND (extract(day FROM on_date)::int-1)/7=(extract(day FROM anchor_date)::int-1)/7
    WHEN 'custom' THEN extract(isodow FROM on_date)::int=ANY(weekdays)
    ELSE false END
$$;

CREATE OR REPLACE FUNCTION private.my_member_events()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; local_today date := (now() AT TIME ZONE 'America/New_York')::date;
BEGIN
  IF private.full_member_access() IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  WITH events AS (
    SELECT s.id,'health_hope' AS kind,'Health & Hope Live' AS title,s.public_note AS description,
      sp.guest_name,sp.guest_topic,s.starts_at,30 AS minutes,false AS weekly,
      NULL::text AS frequency,false AS has_zoom
    FROM private.hhl_sessions s LEFT JOIN private.hhl_speakers sp ON sp.session_id=s.id
    WHERE s.status='published' AND s.expired_at IS NULL
    UNION ALL
    SELECT c.id,'class',c.title,c.description,NULL,NULL,
      t.local_time AT TIME ZONE 'America/New_York',c.minutes,c.repeat='weekly',c.repeat,c.zoom_url IS NOT NULL
    FROM private.hhl_group_classes c
    CROSS JOIN generate_series(-1,56) AS dates(n)
    CROSS JOIN LATERAL (SELECT (local_today+n)+c.eastern_start::time AS local_time) t
    WHERE c.status='published'
      AND private.hhl_occurs(c.eastern_start::date,c.repeat,c.weekdays,local_today+n)
      AND (c.until_date IS NULL OR local_today+n<=c.until_date)
      AND (t.local_time AT TIME ZONE 'America/New_York' AT TIME ZONE 'America/New_York')=t.local_time
  )
  SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.starts_at,e.id),'[]') INTO result FROM events e
    WHERE e.starts_at+make_interval(mins=>e.minutes)>now() AND e.starts_at<now()+interval '56 days';
  RETURN result;
END $$;

-- Never put a private URL in the schedule. Recheck entitlement, publication,
-- occurrence and registration when the member asks to open the meeting.
CREATE FUNCTION private.my_class_zoom(p_class_id uuid,p_starts_at timestamptz)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT c.zoom_url FROM private.hhl_group_classes c
  JOIN private.hhl_class_registrations r ON r.class_id=c.id AND r.user_id=auth.uid()
  WHERE c.id=p_class_id AND c.status='published' AND r.starts_at=p_starts_at
    AND EXISTS (SELECT FROM jsonb_array_elements(private.my_member_events()) AS events(item)
      WHERE item->>'kind'='class' AND (item->>'id')::uuid=c.id AND (item->>'starts_at')::timestamptz=p_starts_at
        AND (NOT (item ? 'can_join') OR item->'can_join'='true'::jsonb))
$$;
CREATE FUNCTION public.my_class_zoom(p_class_id uuid,p_starts_at timestamptz)
RETURNS text LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT private.my_class_zoom(p_class_id,p_starts_at)
$$;
REVOKE ALL ON FUNCTION private.hhl_occurs(date,text,smallint[],date), private.hhl_event_operations(text,jsonb),
  private.my_class_zoom(uuid,timestamptz), public.my_class_zoom(uuid,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.hhl_event_operations(text,jsonb), private.my_class_zoom(uuid,timestamptz),
  public.my_class_zoom(uuid,timestamptz) TO authenticated;
COMMIT;
