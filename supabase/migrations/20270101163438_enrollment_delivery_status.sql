-- Suppress obsolete, unclaimed access emails before either delivery path can
-- select them. Do not rewrite member history, invitations or accepted mail.
BEGIN;

CREATE FUNCTION private.refresh_access_mail() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  same_member boolean := NEW.user_id IS NOT DISTINCT FROM OLD.user_id
    AND NEW.membership_id IS NOT DISTINCT FROM OLD.membership_id;
BEGIN
  -- A new billing notice is created on each transition. A welcome is unique
  -- per member and membership, so retain it while access is interrupted.
  -- Both dispatchers require scheduled_for <= now().
  UPDATE public.notification_delivery_jobs d
  SET status=CASE WHEN same_member AND n.notification_type='account_active' THEN 'queued' ELSE 'cancelled' END,
      scheduled_for=CASE WHEN same_member AND n.notification_type='account_active'
        THEN 'infinity'::timestamptz ELSE d.scheduled_for END,
      block_reason=CASE WHEN same_member AND n.notification_type='account_active'
        THEN 'awaiting_active_membership' ELSE 'access_state_changed' END,
      updated_at=now()
  FROM public.member_notifications n
  WHERE n.id=d.notification_id AND n.user_id=OLD.user_id AND n.contact_id=OLD.contact_id
    AND d.user_id=n.user_id AND d.contact_id=n.contact_id AND d.channel='email'
    AND d.client_agreement_id IS NULL AND d.signer_invitation_id IS NULL
    AND d.status='queued' AND d.attempt_count=0 AND d.provider_message_id IS NULL AND d.sent_at IS NULL
    AND ((n.source_type='membership' AND n.source_id=OLD.membership_id AND n.notification_type='account_active'
            AND (NOT same_member OR NEW.status<>'active'))
      OR (n.source_type='client_access' AND n.notification_type IN (
            'billing_onboarding_required','billing_access_restored','billing_access_suspended')
          AND (NEW.user_id IS DISTINCT FROM OLD.user_id OR n.notification_type IS DISTINCT FROM
            CASE NEW.status WHEN 'onboarding' THEN 'billing_onboarding_required'
              WHEN 'active' THEN 'billing_access_restored'
              WHEN 'payment_suspended' THEN 'billing_access_suspended' END)));

  IF NEW.status='active' AND same_member THEN
    -- Keep the original address and creation date. Respect quiet hours,
    -- current opt-out, verified identity and the dispatcher's cutover.
    UPDATE public.notification_delivery_jobs d
    SET scheduled_for=private.notification_scheduled_for(NEW.user_id),
        block_reason=NULL,updated_at=now()
    FROM public.member_notifications n
      JOIN auth.users u ON u.id=n.user_id AND u.email_confirmed_at IS NOT NULL
      JOIN public.notification_preferences p ON p.user_id=n.user_id AND p.email_program_updates
    WHERE n.id=d.notification_id AND n.user_id=NEW.user_id AND n.contact_id=NEW.contact_id
      AND n.source_type='membership' AND n.source_id=NEW.membership_id AND n.notification_type='account_active'
      AND d.user_id=n.user_id AND d.contact_id=n.contact_id AND d.channel='email'
      AND lower(trim(u.email))=lower(trim(d.recipient))
      AND d.client_agreement_id IS NULL AND d.signer_invitation_id IS NULL
      AND d.status='queued' AND d.attempt_count=0 AND d.provider_message_id IS NULL AND d.sent_at IS NULL
      AND d.block_reason='awaiting_active_membership' AND d.scheduled_for='infinity'::timestamptz;
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION private.refresh_access_mail() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER refresh_access_mail
AFTER UPDATE OF status,user_id,membership_id ON public.client_access
FOR EACH ROW WHEN ((OLD.status,OLD.user_id,OLD.membership_id) IS DISTINCT FROM
                   (NEW.status,NEW.user_id,NEW.membership_id))
EXECUTE FUNCTION private.refresh_access_mail();

COMMIT;
