-- Retain the exact issued assignment, provider receipt and live link checks.
-- A new member's profile and verified email necessarily postdate the send.
CREATE OR REPLACE FUNCTION private.delivered_enrollment_link(a public.journey_enrollment_activations)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT l.id FROM public.client_access ca
  JOIN public.profiles p ON p.contact_id=ca.contact_id AND p.user_id=ca.user_id
  JOIN auth.users u ON u.id=p.user_id
  JOIN public.client_agreements g ON g.contact_id=ca.contact_id AND g.membership_id=ca.membership_id
    AND g.activation_id=a.id AND g.status IN ('sent','viewed') AND g.rendered_content_hash IS NOT NULL
  JOIN public.notification_delivery_jobs d ON d.client_agreement_id=g.id AND d.contact_id=g.contact_id
    AND d.created_at=g.sent_at AND d.channel='email' AND d.status='sent' AND d.provider_message_id IS NOT NULL
    AND lower(trim(d.recipient))=lower(trim(u.email))
  JOIN public.journey_access_links l ON l.contact_id=ca.contact_id AND l.journey_id=a.journey_id
    AND l.created_at=g.sent_at AND l.active AND l.expires_at>now()
  WHERE ca.contact_id=a.contact_id AND ca.needs_onboarding_claim AND ca.activated_at IS NULL
    AND ca.status IN ('onboarding','invited','ready') AND a.access_status='pending'
    AND u.email_confirmed_at IS NOT NULL AND private.enrollment_identity_issue(a) IS NULL
    AND NOT EXISTS (SELECT FROM public.contact_activity x WHERE x.contact_id=ca.contact_id
      AND x.activity_type IN ('assigned_enrollment_linked','onboarding_access_claimed')
      AND x.metadata->>'activation_id'=a.id::text)
    AND g.company_approved_by IS NOT NULL AND g.company_approved_at=g.sent_at
    AND NOT EXISTS (SELECT FROM public.journey_access_links other WHERE other.contact_id=l.contact_id
      AND other.journey_id=l.journey_id AND other.created_at=l.created_at AND other.id<>l.id)
  ORDER BY g.sent_at DESC LIMIT 1
$$;

-- Add the saved billing interval to the existing authorized projection without
-- replacing environment-specific trial, waiver or supersession rules.
DO $$
DECLARE
  target regprocedure := 'private.onboarding_context_before_corrections()'::regprocedure;
  original text := pg_get_functiondef(target);
  marker text := $m$'billing_choice',a.billing_choice,$m$;
BEGIN
  IF array_length(string_to_array(original,marker),1) <> 2 OR position('billing_interval_months' in original)>0 THEN
    RAISE EXCEPTION 'Review changed enrollment projection before applying';
  END IF;
  EXECUTE replace(original,marker,marker||
    $m$'billing_interval_months',a.metadata#>'{enrollment_plan,billing_interval_months}',$m$);
END $$;

-- The member mailer is the only caller. Never persist a password, invitation
-- token or confirmation link. Bound retries across concurrent Edge workers.
CREATE TABLE private.enrollment_signup_limits (
  email_hash bytea PRIMARY KEY, last_request timestamptz NOT NULL
);
ALTER TABLE private.enrollment_signup_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.enrollment_signup_limits FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.reserve_enrollment_signup(p_email text, p_token_hash text, p_secondary boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE email_key text := lower(trim(p_email));
BEGIN
  IF email_key IS NULL OR length(email_key) NOT BETWEEN 3 AND 254 OR
     p_secondary IS NULL OR p_token_hash IS NULL OR p_token_hash !~ '^[a-f0-9]{64}$' THEN
    RETURN false;
  END IF;
  IF p_secondary THEN
    IF NOT EXISTS (SELECT FROM private.agreement_signer_invitations i
      WHERE i.token_hash=p_token_hash AND i.recipient_email=email_key AND i.redeemed_at IS NULL
        AND i.revoked_at IS NULL AND i.expires_at>now()) THEN RETURN false; END IF;
  ELSE
    IF NOT EXISTS (SELECT FROM public.contacts c
      JOIN public.client_access ca ON ca.contact_id=c.id
      JOIN public.client_memberships m ON m.id=ca.membership_id AND m.primary_contact_id=c.id
      JOIN public.journey_enrollment_activations a ON a.id=m.activation_id AND a.contact_id=c.id
      JOIN public.client_agreements g ON g.activation_id=a.id AND g.membership_id=m.id AND g.contact_id=c.id
      JOIN public.notification_delivery_jobs d ON d.client_agreement_id=g.id AND d.contact_id=c.id
        AND d.channel='email' AND d.status='sent' AND d.provider_message_id IS NOT NULL
        AND d.created_at=g.sent_at AND lower(trim(d.recipient))=email_key
      JOIN public.journey_access_links l ON l.contact_id=c.id AND l.journey_id=a.journey_id AND l.created_at=g.sent_at
      WHERE lower(trim(c.email))=email_key AND ca.status IN ('invited','onboarding','ready')
        AND m.status='pending' AND ca.needs_onboarding_claim AND a.access_status='pending'
        AND g.status IN ('sent','viewed') AND g.rendered_content_hash IS NOT NULL
        AND l.token_hash=p_token_hash AND l.active AND l.expires_at>now()) THEN RETURN false; END IF;
  END IF;
  IF EXISTS (SELECT FROM auth.users u WHERE lower(trim(u.email))=email_key AND
    (u.email_confirmed_at IS NOT NULL OR u.raw_app_meta_data->>'rva_trial_reserved'='true'
     OR u.raw_app_meta_data->>'rva_trial_confirm_before_invite'='true'
     OR u.banned_until>now() OR u.deleted_at IS NOT NULL)) THEN RETURN false; END IF;
  DELETE FROM private.enrollment_signup_limits WHERE last_request < now()-interval '1 day';
  INSERT INTO private.enrollment_signup_limits AS lim VALUES(extensions.digest(email_key,'sha256'),now())
    ON CONFLICT (email_hash) DO UPDATE SET last_request=now()
    WHERE lim.last_request < now()-interval '1 minute';
  RETURN FOUND;
END $$;
CREATE FUNCTION public.reserve_enrollment_signup(p_email text,p_token_hash text,p_secondary boolean)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT private.reserve_enrollment_signup(p_email,p_token_hash,p_secondary)
$$;
REVOKE ALL ON FUNCTION private.reserve_enrollment_signup(text,text,boolean),
  public.reserve_enrollment_signup(text,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.reserve_enrollment_signup(text,text,boolean),
  public.reserve_enrollment_signup(text,text,boolean) TO service_role;
NOTIFY pgrst, 'reload schema';
