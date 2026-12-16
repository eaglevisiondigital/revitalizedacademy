BEGIN;

-- The attempt exists before token generation. No email, token, URL, raw error
-- or provider payload goes into this journal. A NULL actor means self-service.
CREATE TABLE private.member_recovery_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  contact_id uuid,
  actor_id uuid,
  outcome text NOT NULL CHECK (outcome IN (
    'pending','accepted','invalid','limited','no_match','ineligible','identity',
    'lookup_failed','token_failed','send_failed'
  )),
  requests bigint NOT NULL DEFAULT 1 CHECK (requests > 0)
);
ALTER TABLE private.member_recovery_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.member_recovery_attempts FROM PUBLIC, anon, authenticated, service_role;
CREATE INDEX member_recovery_by_contact ON private.member_recovery_attempts (contact_id, requested_at DESC);
CREATE INDEX member_recovery_by_time ON private.member_recovery_attempts (requested_at);
-- Untrusted requests rejected before lookup share one counter per reason per minute.
CREATE UNIQUE INDEX member_recovery_rejections ON private.member_recovery_attempts (requested_at, outcome)
  WHERE actor_id IS NULL AND outcome IN ('invalid','limited');

CREATE FUNCTION private.member_recovery_allowed(p_actor_id uuid, p_contact_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT p_contact_id IS NOT NULL
    AND EXISTS (SELECT FROM public.staff_access WHERE user_id = p_actor_id
      AND status = 'active' AND onboarding_status IN ('complete','waived'))
    AND private.staff_action_allowed(p_actor_id, 'crm.manage', p_contact_id)
$$;

-- client_access has one row per contact and a unique user_id.
CREATE FUNCTION private.recovery_member_id(p_contact_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT user_id FROM public.client_access
  WHERE contact_id = p_contact_id
    AND status IN ('ready','invited','onboarding','active','payment_suspended')
$$;
REVOKE ALL ON FUNCTION private.member_recovery_allowed(uuid,uuid), private.recovery_member_id(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.begin_member_recovery(p_email text, p_contact_id uuid, p_actor_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  email_key text := lower(trim(p_email));
  target uuid := p_contact_id;
  matches uuid[];
  member uuid;
  attempt uuid;
  result text;
BEGIN
  -- The Edge Function verifies the actor with Auth. Never accept an alternate
  -- destination, a partially specified staff request or a client-supplied user id.
  IF p_contact_id IS NOT NULL OR p_actor_id IS NOT NULL THEN
    IF p_email IS NOT NULL OR private.member_recovery_allowed(p_actor_id, p_contact_id) IS NOT TRUE THEN
      RETURN NULL;
    END IF;
    SELECT lower(trim(email)) INTO email_key FROM public.contacts WHERE id = target;
    IF NOT FOUND THEN RETURN NULL; END IF;
  END IF;

  IF email_key IS NULL OR length(email_key) > 254 OR email_key !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' THEN
    result := 'invalid';
  ELSIF NOT private.reserve_production_member_recovery(email_key) THEN
    result := 'limited';
  ELSE
    -- A service lookup must agree with the selected contact. Never link,
    -- confirm or activate any identity here. Auth eligibility is checked again
    -- in the Edge Function before and after generating the recovery credential.
    SELECT ARRAY(SELECT id FROM public.contacts WHERE lower(trim(email)) = email_key LIMIT 2) INTO matches;
    IF cardinality(matches) = 0 THEN
      result := 'no_match';
    ELSIF cardinality(matches) > 1 OR (target IS NOT NULL AND matches[1] <> target) THEN
      result := 'identity';
    ELSE
      target := matches[1];
      member := private.recovery_member_id(target);
      IF member IS NULL THEN
        result := 'ineligible';
      ELSIF NOT EXISTS (SELECT FROM auth.users WHERE id = member AND lower(trim(email)) = email_key)
         OR EXISTS (SELECT FROM auth.users WHERE id <> member AND lower(trim(email)) = email_key)
         OR EXISTS (SELECT FROM public.profiles
                    WHERE (contact_id = target AND user_id <> member)
                       OR (user_id = member AND contact_id <> target)) THEN
        result := 'identity';
      ELSE
        result := 'pending';
      END IF;
    END IF;
  END IF;

  IF p_actor_id IS NULL AND result IN ('invalid','limited') THEN
    INSERT INTO private.member_recovery_attempts AS a (requested_at, outcome)
      VALUES (date_trunc('minute', statement_timestamp()), result)
      ON CONFLICT (requested_at, outcome) WHERE actor_id IS NULL AND outcome IN ('invalid','limited')
      DO UPDATE SET requests = a.requests + 1;
  ELSE
    INSERT INTO private.member_recovery_attempts (contact_id, actor_id, outcome)
      VALUES (target, p_actor_id, result) RETURNING id INTO attempt;
  END IF;

  IF result = 'pending' THEN
    RETURN jsonb_build_object('outcome', result, 'attempt_id', attempt, 'email', email_key, 'member_id', member);
  END IF;
  RETURN jsonb_build_object('outcome', result);
END $$;

CREATE FUNCTION private.finish_member_recovery(p_attempt_id uuid, p_outcome text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE private.member_recovery_attempts SET outcome = p_outcome
    WHERE id = p_attempt_id AND outcome = 'pending'
      AND p_outcome IN ('accepted','identity','lookup_failed','token_failed','send_failed');
  RETURN FOUND;
END $$;

-- These read-only projections derive their actor from the JWT. No direct
-- access to the journal or to another staff member's actions is required.
CREATE FUNCTION private.member_recovery_status(p_contact_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'can_send', private.recovery_member_id(c.id) IS NOT NULL,
    'outcome', CASE WHEN a.outcome = 'pending' AND a.requested_at < statement_timestamp() - interval '2 minutes'
                    THEN 'unavailable' ELSE a.outcome END,
    'requested_at', a.requested_at)
  FROM public.contacts c
  LEFT JOIN LATERAL (
    SELECT requested_at, outcome FROM private.member_recovery_attempts
    WHERE contact_id = c.id ORDER BY requested_at DESC LIMIT 1
  ) a ON true
  WHERE c.id = p_contact_id AND private.member_recovery_allowed(auth.uid(), c.id)
$$;

CREATE FUNCTION private.member_recovery_summary()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'failures', coalesce(sum(requests), 0),
    'unmatched', coalesce(sum(requests) FILTER (WHERE outcome = 'no_match'), 0))
  FROM private.member_recovery_attempts
  WHERE requested_at >= statement_timestamp() - interval '24 hours'
    AND outcome <> 'accepted'
    AND (outcome <> 'pending' OR requested_at < statement_timestamp() - interval '2 minutes')
  HAVING EXISTS (SELECT FROM public.staff_access WHERE user_id = auth.uid()
    AND status = 'active' AND role IN ('owner','admin') AND onboarding_status IN ('complete','waived'))
    AND private.staff_has_permission(auth.uid(), 'crm.manage')
$$;

CREATE FUNCTION public.begin_member_recovery(p_email text, p_contact_id uuid, p_actor_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.begin_member_recovery(p_email, p_contact_id, p_actor_id)
$$;
CREATE FUNCTION public.finish_member_recovery(p_attempt_id uuid, p_outcome text)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.finish_member_recovery(p_attempt_id, p_outcome)
$$;
CREATE FUNCTION public.member_recovery_status(p_contact_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.member_recovery_status(p_contact_id)
$$;
CREATE FUNCTION public.member_recovery_summary()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.member_recovery_summary()
$$;

REVOKE ALL ON FUNCTION
  private.begin_member_recovery(text,uuid,uuid), public.begin_member_recovery(text,uuid,uuid),
  private.finish_member_recovery(uuid,text), public.finish_member_recovery(uuid,text),
  private.member_recovery_status(uuid), public.member_recovery_status(uuid),
  private.member_recovery_summary(), public.member_recovery_summary()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION
  private.begin_member_recovery(text,uuid,uuid), public.begin_member_recovery(text,uuid,uuid),
  private.finish_member_recovery(uuid,text), public.finish_member_recovery(uuid,text)
  TO service_role;
GRANT EXECUTE ON FUNCTION
  private.member_recovery_status(uuid), public.member_recovery_status(uuid),
  private.member_recovery_summary(), public.member_recovery_summary()
  TO authenticated;
COMMIT;
