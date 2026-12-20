-- A new client may verify after the agreement is issued. Keep the original
-- recipient, invitation, contact, membership and account checks. The caller
-- locks the access and link rows, and rechecks identity before signing.
DO $$
BEGIN
  IF to_regprocedure('private.claim_assigned_enrollment()') IS NULL OR
     to_regprocedure('private.delivered_enrollment_link(public.journey_enrollment_activations)') IS NULL THEN
    RAISE EXCEPTION 'The existing verified enrollment claim is required';
  END IF;
END $$;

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
    AND ((u.email_confirmed_at<=g.sent_at AND p.created_at<=g.sent_at AND ca.updated_at<=g.sent_at)
      OR (u.email_confirmed_at>g.sent_at AND u.email_confirmed_at<l.expires_at
        AND ca.created_at<=g.sent_at AND lower(trim(u.email))=(
          SELECT lower(trim(c.email)) FROM public.contacts c WHERE c.id=g.contact_id)))
    AND NOT EXISTS (SELECT FROM public.contact_activity x WHERE x.contact_id=ca.contact_id
      AND x.activity_type IN ('assigned_enrollment_linked','onboarding_access_claimed')
      AND x.metadata->>'activation_id'=a.id::text)
    AND g.company_approved_by IS NOT NULL AND g.company_approved_at=g.sent_at
    AND NOT EXISTS (SELECT FROM public.journey_access_links other WHERE other.contact_id=l.contact_id
      AND other.journey_id=l.journey_id AND other.created_at=l.created_at AND other.id<>l.id)
  ORDER BY g.sent_at DESC LIMIT 1
$$;
REVOKE ALL ON FUNCTION private.delivered_enrollment_link(public.journey_enrollment_activations)
  FROM PUBLIC,anon,authenticated,service_role;
