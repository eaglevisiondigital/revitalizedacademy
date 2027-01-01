-- New, unverified visitors only. No joins to contacts or authenticated profiles.
-- The call supplies final answers, never a draft. The receipt is a boolean.
BEGIN;

CREATE TABLE private.guest_intake_submissions (
  submission_id uuid PRIMARY KEY,
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  full_name text NOT NULL,
  email text NOT NULL,
  mk4_edition smallint NOT NULL DEFAULT 2 CHECK (mk4_edition = 2),
  answers jsonb NOT NULL,
  consent_given boolean NOT NULL CHECK (consent_given IS TRUE)
);
ALTER TABLE private.guest_intake_submissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.guest_intake_submissions FROM PUBLIC, anon, authenticated, service_role;
CREATE INDEX guest_intake_received ON private.guest_intake_submissions(received_at);
CREATE INDEX guest_intake_email_received ON private.guest_intake_submissions(email,received_at);

CREATE FUNCTION private.submit_guest_intake(
  p_submission_id uuid, p_name text, p_email text, p_answers jsonb, p_consent boolean
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  guest_name text := btrim(p_name);
  guest_email text := lower(btrim(p_email));
  window_start timestamptz;
  same_submission boolean;
BEGIN
  IF p_submission_id IS NULL
     OR p_submission_id::text !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
     OR p_consent IS NOT TRUE OR guest_name IS NULL OR length(guest_name) NOT BETWEEN 1 AND 120
     OR guest_name !~ '[^[:space:]]' OR guest_name ~ '[[:cntrl:]]'
     OR guest_email IS NULL OR length(guest_email) > 254
     OR guest_email !~ '^[^[:space:][:cntrl:]@]+@[^[:space:][:cntrl:]@.]+([.][^[:space:][:cntrl:]@.]+)+$'
     OR jsonb_typeof(p_answers) IS DISTINCT FROM 'object'
     OR octet_length(p_answers::text) > 3000000
  THEN RAISE EXCEPTION 'Invalid guest intake' USING ERRCODE = '22023'; END IF;

  -- Exact MK4 edition 2 key set. Diagnostic question 1 holds twelve ratings.
  IF (SELECT count(*) FROM jsonb_object_keys(p_answers)) <> 213
     OR EXISTS (
       SELECT FROM (
         SELECT 'basic' || i AS k FROM generate_series(1,4) i
         UNION ALL SELECT 'height'
         UNION ALL SELECT 'weight'
         UNION ALL SELECT 'rating' || i FROM generate_series(1,12) i
         UNION ALL SELECT 'health' || i FROM generate_series(2,133) i
         UNION ALL SELECT 'discovery' || i FROM generate_series(1,63) i
       ) expected
       WHERE jsonb_typeof(p_answers->k) IS DISTINCT FROM 'string'
          OR length(p_answers->>k) > 3000 OR (p_answers->>k) !~ '[^[:space:]]'
          OR (k LIKE 'rating%' AND (p_answers->>k) !~ '^([1-9]|10)$')
     )
  THEN RAISE EXCEPTION 'Incomplete or invalid guest answers' USING ERRCODE = '22023'; END IF;

  -- Serialize only final receipts. A lost HTTP response must not create two
  -- rows or consume two slots. A different payload may never replace a row.
  PERFORM pg_advisory_xact_lock(hashtextextended('private.guest_intake_submissions',0));
  SELECT full_name = guest_name AND email = guest_email AND answers = p_answers
    INTO same_submission
    FROM private.guest_intake_submissions WHERE submission_id = p_submission_id;
  IF FOUND THEN
    IF same_submission THEN RETURN true; END IF;
    RAISE EXCEPTION 'Conflicting guest submission' USING ERRCODE = '23505';
  END IF;

  -- Inbox capacity limits. These are independent of any account or entitlement.
  window_start := clock_timestamp() - interval '1 hour';
  IF (SELECT count(*) FROM private.guest_intake_submissions WHERE received_at >= window_start) >= 100
     OR (SELECT count(*) FROM private.guest_intake_submissions
         WHERE email = guest_email AND received_at >= window_start) >= 3
  THEN RAISE EXCEPTION 'Please try again later' USING ERRCODE = 'P0001'; END IF;

  INSERT INTO private.guest_intake_submissions(submission_id,full_name,email,answers,consent_given)
    VALUES (p_submission_id,guest_name,guest_email,p_answers,p_consent);
  RETURN true;
END;
$$;

-- A parsed SQL body binds the private function at creation. No new USAGE
-- privilege on the shared private schema is needed for anonymous visitors.
CREATE FUNCTION public.submit_guest_intake(
  p_submission_id uuid, p_name text, p_email text, p_answers jsonb, p_consent boolean
) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path = ''
  RETURN private.submit_guest_intake(p_submission_id,p_name,p_email,p_answers,p_consent);
REVOKE ALL ON FUNCTION private.submit_guest_intake(uuid,text,text,jsonb,boolean),
  public.submit_guest_intake(uuid,text,text,jsonb,boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.submit_guest_intake(uuid,text,text,jsonb,boolean),
  public.submit_guest_intake(uuid,text,text,jsonb,boolean) TO anon;

COMMIT;
