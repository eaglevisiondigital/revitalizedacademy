BEGIN;

-- The isolated intake records a preference. Staff still confirm and save enrollment terms.
CREATE FUNCTION public.start_catalog_enrollment(p_payload jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  answers jsonb := p_payload->'answers';
  selected_plan text := answers->>'selected_plan_code';
  selected_currency text := answers->>'selected_plan_currency';
  applicant_email text := lower(trim(p_payload->>'email'));
  offer_title text;
  v_contact_id uuid;
  v_workflow_id uuid;
  v_journey_id uuid;
  source_name constant text := 'website_enrollment';
BEGIN
  IF applicant_email IS NULL OR length(applicant_email)>254
     OR applicant_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     OR p_payload->'contact_consent' IS DISTINCT FROM 'true'::jsonb
     OR jsonb_typeof(answers) IS DISTINCT FROM 'object'
     OR selected_plan IS NULL OR selected_currency IS NULL THEN
    RAISE EXCEPTION 'invalid_enrollment_intent' USING ERRCODE='22023';
  END IF;

  SELECT plan.display_name INTO offer_title
  FROM private.selfserve_plan_offers offer
  JOIN public.program_plan_prices price ON price.id=offer.price_id
  JOIN public.program_product_plans plan ON plan.plan_code=price.plan_code
  WHERE plan.plan_code=selected_plan AND price.currency=selected_currency
    AND offer.active AND plan.active AND price.active
    AND plan.effective_from<=now() AND (plan.effective_until IS NULL OR plan.effective_until>now())
    AND price.effective_from<=now() AND (price.effective_until IS NULL OR price.effective_until>now())
  FOR SHARE OF offer,price;
  IF NOT FOUND THEN RAISE EXCEPTION 'catalog_plan_unavailable' USING ERRCODE='22023'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(applicant_email,0));
  SELECT c.id INTO v_contact_id FROM public.contacts c
  WHERE lower(c.email)=applicant_email AND c.record_kind='crm'
  ORDER BY c.created_at,c.id LIMIT 1;
  IF v_contact_id IS NULL THEN
    INSERT INTO public.contacts (email,first_name,last_name,phone,lifecycle_stage,first_source,last_source)
    VALUES (applicant_email,nullif(left(trim(p_payload->>'first_name'),120),''),
      nullif(left(trim(p_payload->>'last_name'),120),''),nullif(left(trim(p_payload->>'phone'),50),''),
      'applicant',source_name,source_name)
    RETURNING id INTO v_contact_id;
  END IF;

  SELECT workflow.id INTO v_workflow_id FROM public.workflow_records workflow
  WHERE workflow.contact_id=v_contact_id
    AND workflow.workflow_type='enrollment' AND workflow.status<>'abandoned'
  ORDER BY workflow.created_at DESC,workflow.id DESC LIMIT 1 FOR UPDATE;
  IF v_workflow_id IS NULL THEN
    INSERT INTO public.workflow_records (contact_id,workflow_type,status,current_step,completion_percent,started_at)
    VALUES (v_contact_id,'enrollment','in_progress','lead_capture',20,now())
    RETURNING id INTO v_workflow_id;
  ELSE
    UPDATE public.workflow_records SET last_activity_at=now(),updated_at=now() WHERE id=v_workflow_id;
  END IF;

  answers := answers || jsonb_build_object('program_interest',offer_title);
  INSERT INTO public.workflow_answers (workflow_id,question_key,answer,source,confirmed_at)
  SELECT v_workflow_id,answer.key,to_jsonb(left(answer.value#>>'{}',2500)),'website_step1',now()
  FROM jsonb_each(answers) answer
  WHERE answer.key IN ('enrollment_for','completed_by_name','age','sex','referral_source',
    'biggest_goals','program_interest','start_timeline','selected_plan_code','selected_plan_currency')
    AND jsonb_typeof(answer.value)='string'
  ON CONFLICT (workflow_id,question_key) DO UPDATE
  SET answer=excluded.answer,source=excluded.source,confirmed_at=excluded.confirmed_at,updated_at=now();

  SELECT journey.id INTO v_journey_id
  FROM public.contact_journeys journey WHERE journey.contact_id=v_contact_id
    AND journey.status IN ('active','paused','nurture')
  ORDER BY journey.created_at DESC,journey.id DESC LIMIT 1;
  IF v_journey_id IS NULL THEN
    v_journey_id := public.ensure_contact_journey(v_contact_id,'direct_membership',jsonb_build_object('source',source_name));
  END IF;
  INSERT INTO public.journey_events (contact_id,journey_id,event_type,source,metadata,dedupe_key)
  VALUES (v_contact_id,v_journey_id,'enrollment_started',source_name,
    jsonb_build_object('program_interest',offer_title,'contact_consent',true,'selected_plan_code',selected_plan,
      'selected_plan_currency',selected_currency),
    'catalog_enrollment_started:' || v_workflow_id || ':' || selected_plan || ':' || selected_currency)
  ON CONFLICT (dedupe_key) DO NOTHING;
END;
$$;

CREATE FUNCTION private.production_client_catalog_preference(p_contact_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
  PERFORM private.require_production_enrollment_owner(p_contact_id);
  SELECT jsonb_object_agg(answer.question_key,answer.answer) INTO result
  FROM public.workflow_answers answer
  WHERE answer.workflow_id=(SELECT workflow.id FROM public.workflow_records workflow
    WHERE workflow.contact_id=p_contact_id AND workflow.workflow_type='enrollment' AND workflow.status<>'abandoned'
    ORDER BY workflow.created_at DESC,workflow.id DESC LIMIT 1)
    AND answer.question_key IN ('selected_plan_code','selected_plan_currency');
  RETURN result;
END;
$$;

CREATE FUNCTION public.production_client_catalog_preference(p_contact_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT private.production_client_catalog_preference(p_contact_id);
$$;

REVOKE ALL ON FUNCTION public.start_catalog_enrollment(jsonb),
  private.production_client_catalog_preference(uuid),public.production_client_catalog_preference(uuid)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.start_catalog_enrollment(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION private.production_client_catalog_preference(uuid),
  public.production_client_catalog_preference(uuid) TO authenticated;

COMMIT;
