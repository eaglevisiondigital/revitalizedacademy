BEGIN;

-- The enrollment invitation is controlled by the explicit email choice and
-- has its own protected queue. A second, generic "agreement_sent" email would
-- bypass that choice or duplicate the invitation without a signing link.
-- Keep the member's in-app notification and all other delivery events.
CREATE FUNCTION private.skip_duplicate_enrollment_email()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
  IF EXISTS (
    SELECT FROM public.member_notifications n
    JOIN public.client_agreements g ON g.id=n.source_id AND g.contact_id=n.contact_id
    JOIN public.agreement_templates t ON t.id=g.agreement_template_id
    WHERE n.id=NEW.notification_id AND n.user_id=NEW.user_id AND n.contact_id=NEW.contact_id
      AND n.notification_type='agreement_sent' AND n.source_type='agreement'
      AND g.activation_id IS NOT NULL AND t.document_type='client_contract'
  ) THEN RETURN NULL; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.skip_duplicate_enrollment_email() FROM PUBLIC,anon,authenticated,service_role;

CREATE TRIGGER skip_duplicate_enrollment_email
  BEFORE INSERT ON public.notification_delivery_jobs FOR EACH ROW
  WHEN (NEW.channel='email' AND NEW.notification_id IS NOT NULL
    AND NEW.client_agreement_id IS NULL AND NEW.signer_invitation_id IS NULL)
  EXECUTE FUNCTION private.skip_duplicate_enrollment_email();

COMMIT;
