-- Apply only to a reconciled HHL environment, after the guest, privacy and delivery migrations.
BEGIN;

CREATE TABLE private.hhl_speakers (
  session_id uuid PRIMARY KEY REFERENCES private.hhl_sessions(id) ON DELETE CASCADE,
  guest_name text CHECK (length(guest_name) <= 100 AND guest_name !~ '[[:cntrl:]]'),
  guest_topic text CHECK (length(guest_topic) <= 300 AND guest_topic !~ '[[:cntrl:]]')
);
CREATE TABLE private.hhl_email_checkins (
  registration_id uuid REFERENCES private.hhl_registrations(id) ON DELETE CASCADE,
  starts_at timestamptz NOT NULL,
  checked_in_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (registration_id, starts_at)
);
CREATE TABLE private.hhl_mail_signer (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  secret bytea NOT NULL DEFAULT extensions.gen_random_bytes(32)
);
INSERT INTO private.hhl_mail_signer DEFAULT VALUES;
CREATE TABLE private.hhl_group_classes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 120 AND title !~ '[[:cntrl:]]'),
  description text CHECK (length(description) <= 300 AND description !~ '[[:cntrl:]]'),
  eastern_start timestamp NOT NULL CHECK (isfinite(eastern_start)),
  minutes integer NOT NULL CHECK (minutes BETWEEN 5 AND 480),
  repeat text NOT NULL CHECK (repeat IN ('once','weekly')),
  until_date date CHECK (until_date >= eastern_start::date AND repeat='weekly'),
  status text NOT NULL CHECK (status IN ('draft','published','cancelled')),
  revision integer NOT NULL DEFAULT 1,
  changed_by uuid NOT NULL REFERENCES auth.users(id),
  changed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.hhl_group_classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.hhl_speakers ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.hhl_email_checkins ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.hhl_mail_signer ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.hhl_group_classes, private.hhl_speakers, private.hhl_email_checkins,
  private.hhl_mail_signer FROM PUBLIC, anon, authenticated, service_role;

-- Each delivered job has a unique bearer link. Never put a guest identity or Zoom URL in the link.
-- Retries use the same token, preserving the delivery worker's idempotency contract.
CREATE FUNCTION private.hhl_email_token(p_job_id uuid)
RETURNS text LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path='' AS $$
  SELECT p_job_id::text || '.' || encode(extensions.hmac(uuid_send(p_job_id),secret,'sha256'),'hex')
  FROM private.hhl_mail_signer
$$;
REVOKE ALL ON FUNCTION private.hhl_email_token(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.hhl_email_invitation(p_job_id uuid, p_lease uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT jsonb_build_object('token', private.hhl_email_token(j.id),
    'guest_name', sp.guest_name, 'guest_topic', sp.guest_topic)
  FROM private.hhl_jobs j JOIN private.hhl_deliverable_registrations r ON r.id=j.registration_id
  JOIN private.hhl_sessions s ON s.id=r.session_id
  LEFT JOIN private.hhl_speakers sp ON sp.session_id=s.id
  WHERE j.id=p_job_id AND j.state='leased' AND j.lease=p_lease AND j.leased_at>now()-interval '3 minutes'
    AND j.kind IN ('confirmation','reminder','update') AND r.state='confirmed'
    AND j.revision=s.revision AND s.status='published'
$$;

CREATE FUNCTION public.hhl_email_join(p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_job uuid; v_registration uuid; v_start timestamptz; v_url text;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}\.[a-f0-9]{64}$' THEN RETURN NULL; END IF;
  v_job := split_part(p_token,'.',1)::uuid;
  IF sha256(convert_to(p_token,'UTF8')) IS DISTINCT FROM sha256(convert_to(private.hhl_email_token(v_job),'UTF8')) THEN
    RETURN NULL;
  END IF;
  PERFORM pg_advisory_xact_lock_shared(hashtextextended('hhl-privacy',0));
  SELECT r.id, s.starts_at,
    CASE WHEN s.join_mode='manual' THEN s.manual_join_url ELSE r.zoom_join_url END
  INTO v_registration, v_start, v_url
  FROM private.hhl_jobs j JOIN private.hhl_live_registrations r ON r.id=j.registration_id
  JOIN private.hhl_sessions s ON s.id=r.session_id
  WHERE j.id=v_job AND j.kind IN ('confirmation','reminder','update') AND j.state='done'
    AND j.revision=s.revision AND r.state='confirmed' AND NOT r.privacy_hold
    AND r.contact_id IS NOT NULL AND s.status='published' AND s.expired_at IS NULL
    AND now()>=s.starts_at-interval '30 minutes' AND now()<s.starts_at+interval '30 minutes';
  IF v_url IS NULL THEN RETURN NULL; END IF;
  -- A click is a proxy. Keep it separate so a real join, reviewed no-show or manual correction wins.
  INSERT INTO private.hhl_email_checkins(registration_id,starts_at)
    VALUES (v_registration,v_start) ON CONFLICT DO NOTHING;
  RETURN jsonb_build_object('join_url',v_url);
END $$;

CREATE FUNCTION public.hhl_public_sessions()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
  result := public.hhl_service_command('sessions','{}'::jsonb);
  RETURN result || jsonb_build_object('sessions',coalesce((
    SELECT jsonb_agg(item || jsonb_build_object('guest_name',sp.guest_name,'guest_topic',sp.guest_topic) ORDER BY ordinal)
    FROM jsonb_array_elements(result->'sessions') WITH ORDINALITY AS rows(item,ordinal)
    LEFT JOIN private.hhl_speakers sp ON sp.session_id=(item->>'id')::uuid
  ), '[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.hhl_email_invitation(uuid,uuid), public.hhl_email_join(text),
  public.hhl_public_sessions() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hhl_email_invitation(uuid,uuid), public.hhl_email_join(text),
  public.hhl_public_sessions() TO service_role;

CREATE VIEW private.hhl_scoped_attendance AS
  SELECT r.id, r.session_id, r.contact_id, r.registered_at, r.state,
    r.attended_at AS verified_at,
    CASE WHEN r.attended_at IS NULL AND r.attendance_status<>'no_show'
       AND r.state='confirmed' AND s.status='published' THEN e.checked_in_at END AS email_at
  FROM private.hhl_live_registrations r
  JOIN private.hhl_sessions s ON s.id=r.session_id
  LEFT JOIN private.hhl_email_checkins e ON e.registration_id=r.id AND e.starts_at=s.starts_at
  WHERE r.contact_id IS NOT NULL AND private.hhl_staff_allowed(false,r.contact_id);
REVOKE ALL ON private.hhl_scoped_attendance FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.hhl_event_operations(p_action text, p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  can_manage boolean := private.hhl_staff_allowed(true);
  output jsonb := '{}'::jsonb;
  v_session uuid := nullif(p_data->>'session_id','')::uuid;
  v_offset integer := coalesce((p_data->>'offset')::integer,0);
  v_search text := left(lower(trim(p_data->>'query')),160);
  v_id uuid;
  v_start timestamp;
  v_instant timestamptz;
  v_until date;
  v_rows jsonb;
BEGIN
  IF private.hhl_staff_allowed(false) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  IF p_action IN ('session-save','class-save') THEN
    IF can_manage IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
    IF p_action='session-save' THEN
      -- Existing revision, audit, delivery and management checks remain atomic with speaker changes.
      output := public.hhl_staff_command(p_action,p_data-'guest_name'-'guest_topic');
      IF p_data ? 'guest_name' OR p_data ? 'guest_topic' THEN
        INSERT INTO private.hhl_speakers(session_id,guest_name,guest_topic)
        VALUES ((output->>'session_id')::uuid,nullif(trim(p_data->>'guest_name'),''),nullif(trim(p_data->>'guest_topic'),''))
        ON CONFLICT (session_id) DO UPDATE SET guest_name=excluded.guest_name, guest_topic=excluded.guest_topic;
      END IF;
      RETURN output;
    END IF;
    v_id := nullif(p_data->>'id','')::uuid;
    v_start := (p_data->>'eastern_start')::timestamp;
    v_instant := v_start AT TIME ZONE 'America/New_York';
    IF (v_instant AT TIME ZONE 'America/New_York') IS DISTINCT FROM v_start OR
       ((v_instant-interval '1 hour') AT TIME ZONE 'America/New_York')=v_start THEN
      RAISE EXCEPTION 'ambiguous_or_missing_time' USING errcode='22023';
    END IF;
    v_until := nullif(p_data->>'until_date','')::date;
    IF v_id IS NULL THEN
      INSERT INTO private.hhl_group_classes(title,description,eastern_start,minutes,repeat,until_date,status,changed_by)
      VALUES (trim(p_data->>'title'),trim(p_data->>'description'),v_start,(p_data->>'minutes')::integer,
        p_data->>'repeat',v_until,p_data->>'status',auth.uid()) RETURNING id INTO v_id;
    ELSE
      UPDATE private.hhl_group_classes SET title=trim(p_data->>'title'), description=trim(p_data->>'description'),
        eastern_start=v_start, minutes=(p_data->>'minutes')::integer, repeat=p_data->>'repeat',
        until_date=v_until, status=p_data->>'status', changed_by=auth.uid(), changed_at=now(), revision=revision+1
        WHERE id=v_id AND revision=(p_data->>'revision')::integer;
      IF NOT FOUND THEN RAISE EXCEPTION 'class_revision_conflict' USING errcode='40001'; END IF;
    END IF;
    RETURN jsonb_build_object('saved',true,'id',v_id);
  END IF;

  PERFORM pg_advisory_xact_lock_shared(hashtextextended('hhl-privacy',0));
  IF p_action='history' THEN
    output := public.hhl_staff_command('history',p_data);
    SELECT coalesce(jsonb_agg(item || jsonb_build_object('guest_name',sp.guest_name,'guest_topic',sp.guest_topic)
      || CASE WHEN a.email_at IS NOT NULL THEN jsonb_build_object(
          'attendance_method','email_link','attendance_status','email_checkin','attended_at',a.email_at,
          'can_review_no_show',item->'can_review_no_show','review_status',item->>'attendance_status') ELSE '{}'::jsonb END ORDER BY ordinal),'[]')
    INTO v_rows FROM jsonb_array_elements(output) WITH ORDINALITY AS items(item,ordinal)
    JOIN private.hhl_scoped_attendance a ON a.id=(item->>'registration_id')::uuid
    LEFT JOIN private.hhl_speakers sp ON sp.session_id=a.session_id;
    RETURN v_rows;
  ELSIF p_action='registrants' THEN
    output := public.hhl_staff_registrants(p_data);
    SELECT output || jsonb_build_object('next_session', (output->'next_session') ||
      jsonb_build_object('guest_name',guest_name,'guest_topic',guest_topic)) INTO v_rows
    FROM private.hhl_speakers WHERE session_id=(output#>>'{next_session,id}')::uuid;
    RETURN coalesce(v_rows,output);
  ELSIF p_action='overview' THEN
    output := public.hhl_staff_command('overview',jsonb_build_object('query',v_search));
    SELECT coalesce(jsonb_agg(item || jsonb_build_object('guest_name',sp.guest_name,'guest_topic',sp.guest_topic,
      'registered',counts.reg,'attended',counts.att) ORDER BY ordinal),'[]')
    INTO v_rows FROM jsonb_array_elements(output->'sessions') WITH ORDINALITY AS items(item,ordinal)
    LEFT JOIN private.hhl_speakers sp ON sp.session_id=(item->>'id')::uuid
    CROSS JOIN LATERAL (SELECT count(*) AS reg, count(coalesce(a.verified_at,a.email_at)) AS att
      FROM private.hhl_scoped_attendance a WHERE a.session_id=(item->>'id')::uuid) counts;
    output := output || jsonb_build_object('sessions',v_rows,'classes', CASE WHEN can_manage THEN
      (SELECT coalesce(jsonb_agg((to_jsonb(c)-'changed_by'-'changed_at'-'eastern_start') ||
        jsonb_build_object('starts_at',c.eastern_start AT TIME ZONE 'America/New_York') ORDER BY c.eastern_start),'[]')
       FROM private.hhl_group_classes c) ELSE '[]'::jsonb END);
  ELSIF p_action IS DISTINCT FROM 'guests' THEN
    RAISE EXCEPTION 'unsupported_event_action' USING errcode='22023';
  END IF;

  WITH guests AS (
    SELECT a.contact_id, count(*) AS registered, count(coalesce(a.verified_at,a.email_at)) AS attended,
      count(a.email_at) AS link_checkins, max(a.registered_at) AS latest,
      CASE WHEN v_session IS NOT NULL THEN max(a.state) END AS registration_status
    FROM private.hhl_scoped_attendance a JOIN public.contacts c ON c.id=a.contact_id
    WHERE (v_session IS NULL OR a.session_id=v_session)
      AND (nullif(v_search,'') IS NULL OR strpos(lower(concat_ws(' ',c.first_name,c.last_name,c.email)),v_search)>0 OR c.id::text=v_search)
    GROUP BY a.contact_id ORDER BY latest DESC, a.contact_id LIMIT 101 OFFSET v_offset
  ), page AS (SELECT * FROM guests ORDER BY latest DESC,contact_id LIMIT 100)
  SELECT jsonb_build_object('can_manage',can_manage,'has_more',(SELECT count(*)>100 FROM guests),
    'people',coalesce(jsonb_agg((to_jsonb(g)-'latest') || jsonb_build_object(
      'name',concat_ws(' ',c.first_name,c.last_name),'email',c.email,'relationship_stage',c.lifecycle_stage,
      'active_client',EXISTS(SELECT 1 FROM public.client_access ca WHERE ca.contact_id=c.id AND ca.status='active'),
      'can_progress',can_manage AND c.lifecycle_stage IN ('registered_guest','engaged_guest'))
      ORDER BY g.latest DESC,c.id),'[]'))
  INTO v_rows FROM page g JOIN public.contacts c ON c.id=g.contact_id;
  RETURN output || v_rows;
END $$;

CREATE FUNCTION public.hhl_event_operations(p_action text, p_data jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT private.hhl_event_operations(p_action,p_data)
$$;

CREATE FUNCTION private.my_member_events()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; local_today date := (now() AT TIME ZONE 'America/New_York')::date;
BEGIN
  IF private.full_member_access() IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  -- Expand by Eastern calendar dates. Weekly wall time stays fixed across DST transitions.
  WITH events AS (
    SELECT s.id,'health_hope' AS kind,'Health & Hope Live' AS title,s.public_note AS description,
      sp.guest_name,sp.guest_topic,s.starts_at,30 AS minutes,false AS weekly
    FROM private.hhl_sessions s LEFT JOIN private.hhl_speakers sp ON sp.session_id=s.id
    WHERE s.status='published' AND s.expired_at IS NULL
    UNION ALL
    SELECT c.id,'class',c.title,c.description,NULL,NULL,
      (day_at::date+c.eastern_start::time) AT TIME ZONE 'America/New_York',c.minutes,c.repeat='weekly'
    FROM private.hhl_group_classes c
    CROSS JOIN generate_series(local_today::timestamp - interval '1 day',local_today::timestamp+interval '56 days',interval '1 day') day_at
    WHERE c.status='published' AND day_at::date >= c.eastern_start::date
      AND (day_at::date=c.eastern_start::date OR (c.repeat='weekly' AND (day_at::date-c.eastern_start::date)%7=0))
      AND (c.until_date IS NULL OR day_at::date<=c.until_date)
  )
  SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.starts_at,e.id),'[]') INTO result FROM events e
    WHERE e.starts_at+make_interval(mins=>e.minutes)>now() AND e.starts_at<now()+interval '56 days';
  RETURN result;
END $$;
CREATE FUNCTION public.my_member_events()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT private.my_member_events() $$;
REVOKE ALL ON FUNCTION private.my_member_events(),public.my_member_events(),private.hhl_event_operations(text,jsonb),
  public.hhl_event_operations(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.my_member_events(),public.my_member_events(),private.hhl_event_operations(text,jsonb),
  public.hhl_event_operations(text,jsonb) TO authenticated;
COMMIT;
