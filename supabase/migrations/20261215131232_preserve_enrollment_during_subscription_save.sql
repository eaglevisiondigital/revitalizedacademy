-- Manage Billing records an internal subscription. Enrollment terms remain exclusively
-- owned by Start Enrollment / Choose Program, including for an existing signed contract.
-- Keep the signature and existing EXECUTE grants. The caller remains subject to RLS.
CREATE OR REPLACE FUNCTION public.create_membership_subscription(
  p_membership_id uuid, p_billing_plan_id uuid,
  p_provider text DEFAULT NULL, p_provider_customer_id text DEFAULT NULL,
  p_provider_subscription_id text DEFAULT NULL, p_status text DEFAULT 'pending',
  p_started_at timestamptz DEFAULT NULL, p_next_charge_at timestamptz DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET timezone='UTC'
AS $$
DECLARE
  actor uuid := auth.uid();
  m public.client_memberships;
  p public.billing_plans;
  prior public.membership_subscriptions;
  start_time timestamptz;
  end_time timestamptz;
  saved uuid;
BEGIN
  IF actor IS NULL OR private.staff_has_permission(actor,'finance.manage') IS NOT TRUE
     OR private.staff_has_permission(actor,'finance.view') IS NOT TRUE THEN
    RAISE EXCEPTION 'Financial management permission required' USING ERRCODE='42501';
  END IF;
  IF p_provider IS NOT NULL OR p_provider_customer_id IS NOT NULL OR p_provider_subscription_id IS NOT NULL THEN
    RAISE EXCEPTION 'Unsupported subscription fields' USING ERRCODE='22023';
  END IF;
  IF p_status IS NULL OR p_status NOT IN ('pending','trialing','active','past_due','paused','cancelled','completed') THEN
    RAISE EXCEPTION 'Invalid subscription status' USING ERRCODE='22023';
  END IF;

  SELECT * INTO m FROM public.client_memberships WHERE id=p_membership_id FOR UPDATE;
  IF NOT FOUND OR private.staff_can_access_contact(actor,m.primary_contact_id) IS NOT TRUE THEN
    RAISE EXCEPTION 'Membership unavailable' USING ERRCODE='42501';
  END IF;
  SELECT * INTO p FROM public.billing_plans WHERE id=p_billing_plan_id AND active FOR SHARE;
  IF NOT FOUND OR p.currency<>m.currency OR (p.program_code IS NOT NULL AND p.program_code<>m.program_code)
     OR (m.activation_id IS NOT NULL AND (
        p.amount_cents IS DISTINCT FROM m.amount_cents OR p.billing_interval IS DISTINCT FROM m.billing_choice
        OR p.commitment_months IS DISTINCT FROM m.commitment_months
        OR p.interval_count IS DISTINCT FROM coalesce((m.metadata#>>'{enrollment_plan,billing_interval_months}')::integer,1)
     )) THEN
    RAISE EXCEPTION 'Choose an active billing plan matching the saved enrollment.' USING ERRCODE='22023';
  END IF;

  SELECT * INTO prior FROM public.membership_subscriptions WHERE membership_id=m.id FOR UPDATE;
  IF FOUND AND (prior.contact_id<>m.primary_contact_id OR prior.provider IS NOT NULL
      OR prior.provider_customer_id IS NOT NULL OR prior.provider_subscription_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Managed subscription requires financial review.' USING ERRCODE='22023';
  END IF;
  start_time := coalesce(prior.started_at,p_started_at,m.starts_at,now());
  end_time := CASE WHEN m.activation_id IS NOT NULL OR p.commitment_months IS NULL
    THEN m.commitment_ends_at ELSE start_time + make_interval(months=>p.commitment_months) END;
  IF prior.id IS NULL THEN
    INSERT INTO public.membership_subscriptions(membership_id,contact_id,billing_plan_id,
      status,started_at,next_charge_at,commitment_ends_at,created_by)
    VALUES(m.id,m.primary_contact_id,p.id,p_status,start_time,p_next_charge_at,end_time,actor)
    RETURNING id INTO saved;
  ELSE
    UPDATE public.membership_subscriptions SET billing_plan_id=p.id,status=p_status,
      started_at=start_time,next_charge_at=p_next_charge_at,commitment_ends_at=end_time,updated_at=now()
    WHERE id=prior.id RETURNING id INTO STRICT saved;
  END IF;

  INSERT INTO public.billing_events(subscription_id,membership_id,contact_id,event_type,status,occurred_at,recorded_by)
  VALUES(saved,m.id,m.primary_contact_id,
    CASE WHEN prior.id IS NULL THEN 'subscription_created' ELSE 'subscription_updated' END,
    p_status,now(),actor);
  RETURN saved;
END;
$$;
