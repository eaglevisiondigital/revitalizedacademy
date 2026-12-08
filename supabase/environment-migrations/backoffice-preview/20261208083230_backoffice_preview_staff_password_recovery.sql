BEGIN;

CREATE FUNCTION public.backoffice_staff_recovery_eligible(p_email text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE recipient text := lower(trim(p_email)); candidates uuid[];
BEGIN
  IF recipient IS NULL OR length(recipient)>254 OR recipient !~ '^[^[:space:]@*]+@[^[:space:]@*]+\.[^[:space:]@*]+$'
    OR NOT EXISTS (SELECT 1 FROM private.payment_configuration WHERE singleton AND enabled AND provider_mode='sandbox')
  THEN RETURN NULL; END IF;

  IF NOT private.reserve_production_member_recovery('staff:'||encode(extensions.digest(recipient,'sha256'),'hex'))
  THEN RETURN NULL; END IF;

  SELECT ARRAY(
    SELECT u.id FROM auth.users u
    JOIN public.staff_access s ON s.user_id=u.id
    WHERE lower(u.email)=recipient AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
      AND (u.banned_until IS NULL OR u.banned_until<=now())
      AND s.role IN ('owner','admin') AND s.status='active'
    LIMIT 2
  ) INTO candidates;
  RETURN CASE WHEN cardinality(candidates)=1 THEN candidates[1] ELSE NULL END;
END;
$$;

REVOKE ALL ON FUNCTION public.backoffice_staff_recovery_eligible(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.backoffice_staff_recovery_eligible(text) TO service_role;

COMMIT;
