BEGIN;

CREATE FUNCTION public.backoffice_agreement_delivery_status(p_actor uuid,p_agreement_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE contact_id uuid; delivery jsonb;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM private.payment_configuration WHERE singleton AND enabled AND provider_mode='sandbox'
  ) THEN RAISE EXCEPTION 'payments_unavailable'; END IF;

  SELECT a.contact_id INTO contact_id FROM public.client_agreements a WHERE a.id=p_agreement_id;
  IF contact_id IS NULL THEN RAISE EXCEPTION 'Agreement unavailable' USING ERRCODE='42501'; END IF;
  PERFORM private.require_production_delivery_actor(p_actor,contact_id);

  SELECT jsonb_build_object('id',d.id,'status',d.status,'provider_message_id',d.provider_message_id,'sent_at',d.sent_at)
  INTO delivery FROM public.notification_delivery_jobs d WHERE d.client_agreement_id=p_agreement_id AND d.channel='email'
  ORDER BY d.created_at DESC,d.id DESC LIMIT 1;
  RETURN delivery;
END;
$$;

REVOKE ALL ON FUNCTION public.backoffice_agreement_delivery_status(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.backoffice_agreement_delivery_status(uuid,uuid) TO service_role;

COMMIT;
