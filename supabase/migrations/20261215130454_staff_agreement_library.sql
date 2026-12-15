-- No approval, publication, template, mapping, backfill or signature at install.
BEGIN;

-- Older portal builds wrote template and mapping tables directly. Preserve
-- their existing legal hold errors first (triggers run in name order). Block
-- stale browser writes even when an old finance RLS policy would permit one.
-- Invoker semantics distinguish browser DML from checked definer RPCs.
CREATE FUNCTION private.guard_agreement_library_write()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
  IF current_user IN ('anon','authenticated') THEN
    IF TG_TABLE_NAME='program_agreement_requirements' THEN
      RAISE EXCEPTION 'Use the plan-specific attachment workflow in Billing & Agreements.' USING ERRCODE='42501';
    ELSIF (TG_OP<>'INSERT' AND OLD.audience='client' AND OLD.document_type='client_contract')
       OR (TG_OP<>'DELETE' AND NEW.audience='client' AND NEW.document_type='client_contract') THEN
      RAISE EXCEPTION 'Use the versioned agreement library.' USING ERRCODE='42501';
    END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.guard_agreement_library_write() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER require_agreement_library_write BEFORE INSERT OR UPDATE OR DELETE ON public.agreement_templates
  FOR EACH ROW EXECUTE FUNCTION private.guard_agreement_library_write();
CREATE TRIGGER require_agreement_library_write BEFORE INSERT OR UPDATE OR DELETE ON public.program_agreement_requirements
  FOR EACH ROW EXECUTE FUNCTION private.guard_agreement_library_write();

CREATE FUNCTION private.require_agreement_manager()
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE actor text;
BEGIN
  SELECT role INTO actor FROM public.staff_access
  WHERE user_id=auth.uid() AND role IN ('owner','admin') AND status='active'
    AND onboarding_status='complete';
  IF actor IS NULL OR private.staff_has_permission(auth.uid(),'finance.manage') IS NOT TRUE
    OR private.staff_has_permission(auth.uid(),'finance.view') IS NOT TRUE THEN
    RAISE EXCEPTION 'Active Owner or Administrator with finance permissions required.' USING ERRCODE='42501';
  END IF;
  RETURN actor;
END $$;
REVOKE ALL ON FUNCTION private.require_agreement_manager() FROM PUBLIC,anon,authenticated,service_role;

-- Insert-only authoring. A source may have signed copies. Neither it nor
-- the copies are changed. Never copy company signature or publishing fields.
CREATE FUNCTION private.staff_draft_agreement(p_source uuid,p_expected_hash text,p_key text,
  p_version text,p_name text,p_description text,p_content text,p_kind text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  actor text:=private.require_agreement_manager();
  prev public.agreement_templates;
  draft public.agreement_templates;
  fields jsonb:='{}';
BEGIN
  IF p_kind IS NULL OR p_kind NOT IN ('client_contract','general')
     OR coalesce(length(btrim(p_key)),0) NOT BETWEEN 1 AND 160
     OR coalesce(length(btrim(p_version)),0) NOT BETWEEN 1 AND 40
     OR coalesce(length(btrim(p_name)),0) NOT BETWEEN 1 AND 240
     OR length(p_description)>2000 OR coalesce(p_content,'')!~'[^[:space:]]'
     OR btrim(p_key)='revitalized-academy-complimentary-client-contract' THEN
    RAISE EXCEPTION 'Check agreement type, key, version, name and text.' USING ERRCODE='22023';
  END IF;
  IF p_source IS NOT NULL THEN
    SELECT * INTO prev FROM public.agreement_templates WHERE id=p_source AND audience='client'
      AND status IN ('published','draft') AND agreement_key=btrim(p_key)
      AND document_type=p_kind AND content_hash=p_expected_hash FOR SHARE;
    IF NOT FOUND OR prev.version=btrim(p_version) THEN
      RAISE EXCEPTION 'Reload the agreement and choose a new version.' USING ERRCODE='40001';
    END IF;
  ELSIF EXISTS (SELECT FROM public.agreement_templates WHERE agreement_key=btrim(p_key)) THEN
    RAISE EXCEPTION 'Use Edit as new version on the existing agreement.' USING ERRCODE='22023';
  END IF;
  IF p_kind='client_contract' THEN
    fields:=coalesce(prev.merge_schema,
      '{"required":["client_name","program_name","appendix_a_plan_structure"],"optional":[]}'::jsonb);
  END IF;
  INSERT INTO public.agreement_templates(agreement_key,name,version,description,content_text,
    content_hash,status,requires_signature,created_by,audience,document_type,merge_schema)
  VALUES (btrim(p_key),btrim(p_name),btrim(p_version),nullif(btrim(p_description),''),p_content,
    'pending','draft',true,auth.uid(),'client',p_kind,fields) RETURNING * INTO draft;
  INSERT INTO public.manual_override_audit(entity_type,entity_id,action,permission_key,actor_user_id,
    actor_role,previous_value,new_value,reason)
  VALUES ('agreement_templates',draft.id,'agreement_drafted','finance.manage',auth.uid(),actor,
    jsonb_build_object('source_id',prev.id,'version',prev.version),
    jsonb_build_object('version',draft.version,'content_hash',draft.content_hash),'Saved a new client agreement version');
  RETURN draft.id;
END $$;

-- Match the enrollment picker. Catalog rates are assignment choices with a
-- NULL product FK. Unpriced, ambiguous and currency-less offers are excluded.
-- The historic backfill trigger can match siblings by cadence and currency.
-- Do not retrofit any active or pending membership through an editor.
CREATE FUNCTION private.agreement_choices(t public.agreement_templates)
RETURNS TABLE(key text,label text,program text,product text,choice text,currency_code text,
  previous uuid,replaces text,blocker text)
LANGUAGE sql STABLE SET search_path='' AS $$
  WITH products AS (
    SELECT c.program_code,c.name,p.plan_code,p.display_name,
      CASE WHEN p.billing_cadence='annual' THEN 'one_time' ELSE p.billing_cadence END AS cadence,
      x.currency,concat_ws('/',x.id,x.updated_at,p.updated_at,c.updated_at) AS stamp
    FROM public.program_catalog c JOIN public.program_product_plans p USING(program_code)
      JOIN public.program_plan_prices x USING(plan_code)
    WHERE c.active AND p.active AND x.active
      AND coalesce(x.metadata->>'nmi_billing_interval_months','1')='1'
      AND p.effective_from<=now() AND x.effective_from<=now()
      AND (p.effective_until IS NULL OR p.effective_until>now())
      AND (x.effective_until IS NULL OR x.effective_until>now())
  ), choices AS (
    SELECT * FROM products
    UNION ALL
    SELECT c.program_code,c.name,NULL,initcap(replace(v.cadence,'_',' ')),v.cadence,
      c.pricing->>'currency',concat_ws('/',c.program_code,v.cadence,c.updated_at)
    FROM public.program_catalog c CROSS JOIN (VALUES('one_time'),('weekly'),('monthly')) v(cadence)
    WHERE c.active AND c.program_code<>'holistic-foundations' AND c.pricing->>'currency' IN ('CAD','USD','GBP')
      AND jsonb_typeof(c.pricing->(v.cadence||'_cents'))='number'
      AND NOT EXISTS (SELECT FROM public.program_product_plans p WHERE p.program_code=c.program_code AND p.active)
  )
  SELECT md5(c.stamp||'/'||c.cadence||'/'||c.currency),concat_ws(' · ',c.name,c.display_name,c.currency),c.program_code,c.plan_code,
    c.cadence,c.currency,m.id,m.title,
    CASE
    WHEN NOT private.production_client_agreement_publication_released() THEN 'Publication is on hold pending legal approval.'
    WHEN EXISTS (SELECT FROM public.program_agreement_requirements r WHERE r.agreement_template_id=t.id)
      THEN 'This version already has a requirement. Create a new version for a different plan.'
    WHEN m.matches>1 OR m.ambiguous THEN 'Multiple or special terms apply. A separate release review is required.'
    WHEN EXISTS (SELECT FROM public.journey_enrollment_activations a WHERE a.program_code=c.program_code
          AND a.currency=c.currency AND a.billing_choice=c.cadence AND a.plan_code IS NOT DISTINCT FROM c.plan_code)
      OR EXISTS (SELECT FROM public.client_memberships cm JOIN public.journey_enrollment_activations a ON a.id=cm.activation_id
          WHERE cm.program_code=c.program_code AND cm.status IN ('active','pending')
            AND a.currency=c.currency AND a.billing_choice=c.cadence)
      THEN 'Existing enrollments could be affected. Use a separate release review to preserve their terms.'
    END
  FROM choices c LEFT JOIN LATERAL (
    SELECT r.id,old.name||' v'||old.version AS title,count(*) OVER () AS matches,
      old.agreement_key<>t.agreement_key OR old.audience<>'client' OR old.document_type<>'client_contract'
        OR r.plan_code IS DISTINCT FROM c.plan_code OR r.currency IS NULL OR r.billing_choice IS NULL
        OR to_jsonb(r)->>'billing_interval_months' IS NOT NULL AS ambiguous
    FROM public.program_agreement_requirements r JOIN public.agreement_templates old ON old.id=r.agreement_template_id
    WHERE r.program_code=c.program_code AND r.active AND r.required
      AND (r.plan_code IS NULL OR r.plan_code=c.plan_code)
      AND (r.currency IS NULL OR r.currency=c.currency)
      AND (r.billing_choice IS NULL OR r.billing_choice=c.cadence) LIMIT 1
  ) m ON true ORDER BY c.name,c.display_name,c.currency
$$;
REVOKE ALL ON FUNCTION private.agreement_choices(public.agreement_templates) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.staff_agreement_plans(p_template_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE t public.agreement_templates;
BEGIN
  PERFORM private.require_agreement_manager();
  SELECT * INTO t FROM public.agreement_templates WHERE id=p_template_id
    AND audience='client' AND document_type='client_contract' AND status IN ('draft','published')
    AND agreement_key<>'revitalized-academy-complimentary-client-contract';
  IF NOT FOUND THEN RAISE EXCEPTION 'Choose an enrollment agreement.' USING ERRCODE='22023'; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('key',a.key,'label',a.label,
      'previous',a.previous,'replaces',a.replaces,'blocker',a.blocker))
    FROM private.agreement_choices(t) a),'[]'::jsonb);
END $$;

CREATE FUNCTION private.staff_attach_agreement(p_template_id uuid,p_expected_hash text,
  p_plan_key text,p_previous uuid,p_expected_status text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  actor text:=private.require_agreement_manager();
  t public.agreement_templates;
  target record;
  requirement uuid;
BEGIN
  SELECT * INTO t FROM public.agreement_templates WHERE id=p_template_id AND content_hash=p_expected_hash
    AND audience='client' AND document_type='client_contract' AND requires_signature
    AND status IN ('draft','published') AND status=p_expected_status
    AND agreement_key<>'revitalized-academy-complimentary-client-contract' FOR UPDATE;
  IF NOT FOUND OR t.content_hash<>encode(extensions.digest(convert_to(t.content_text,'UTF8'),'sha256'),'hex') THEN
    RAISE EXCEPTION 'Agreement changed. Reload the library.' USING ERRCODE='40001';
  END IF;
  IF NOT private.production_client_agreement_publication_released() THEN
    RAISE EXCEPTION 'Publication is on hold pending legal approval.' USING ERRCODE='42501';
  END IF;
  -- Only fields provided by the existing assignment UI. A schedule-only
  -- placeholder is insufficient on plans without external payment terms.
  IF strpos(t.content_text,'{{client_name}}')=0 OR strpos(t.content_text,'{{program_name}}')=0
    OR strpos(t.content_text,'{{appendix_a_plan_structure}}')=0
    OR regexp_replace(t.content_text,
      '[{][{](client_name|program_name|appendix_a_plan_structure|effective_date|term_duration|secondary_client_name|secondary_client_clause|special_conditions|company_approver_name|company_approval_date|monthly_fee|good_faith_deposit|adjusted_monthly_payment)[}][}]','','g')~'[{][{]|[}][}]'
    OR EXISTS (SELECT FROM jsonb_array_elements_text(t.merge_schema->'required') f(field)
      WHERE strpos(t.content_text,'{{'||f.field||'}}')=0) THEN
    RAISE EXCEPTION 'Check required client, program and plan appendix fields and remove unsupported placeholders.' USING ERRCODE='22023';
  END IF;

  -- Serialize the catalog edit with enrollment selection and requirement
  -- changes. Re-read the exact terms and prior mapping under the lock.
  PERFORM 1 FROM public.program_catalog p JOIN private.agreement_choices(t) a ON a.program=p.program_code
    WHERE a.key=p_plan_key FOR UPDATE OF p;
  LOCK TABLE public.program_agreement_requirements IN SHARE ROW EXCLUSIVE MODE NOWAIT;
  SELECT * INTO target FROM private.agreement_choices(t) a WHERE a.key=p_plan_key;
  IF NOT FOUND OR p_previous IS DISTINCT FROM target.previous THEN
    RAISE EXCEPTION 'Plan or requirement changed. Reload the library.' USING ERRCODE='40001';
  END IF;
  IF target.blocker IS NOT NULL THEN RAISE EXCEPTION '%',target.blocker USING ERRCODE='22023'; END IF;
  IF t.status='draft' THEN
    UPDATE public.agreement_templates SET status='published',published_by=auth.uid(),
      published_at=now(),updated_at=now() WHERE id=t.id;
  END IF;
  IF p_previous IS NOT NULL THEN
    UPDATE public.program_agreement_requirements SET active=false WHERE id=p_previous;
  END IF;
  INSERT INTO public.program_agreement_requirements(program_code,plan_code,billing_choice,currency,
    agreement_template_id,required,active)
  VALUES(target.program,target.product,target.choice,target.currency_code,t.id,true,true)
  RETURNING id INTO requirement;
  IF EXISTS (SELECT FROM public.client_agreements WHERE agreement_template_id=t.id) THEN
    RAISE EXCEPTION 'Attachment would affect existing agreements. Use a separate release review.' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.manual_override_audit(entity_type,entity_id,action,permission_key,actor_user_id,
    actor_role,previous_value,new_value,reason)
  VALUES ('program_agreement_requirements',requirement,'agreement_attached','finance.manage',auth.uid(),actor,
    jsonb_build_object('requirement_id',p_previous),
    jsonb_build_object('template_id',t.id,'version',t.version,'content_hash',t.content_hash,
      'program',target.program,'plan',target.product,'billing_choice',target.choice,'currency',target.currency_code),
    'Approved agreement version attached to plan');
  RETURN requirement;
END $$;

CREATE FUNCTION public.staff_draft_agreement(p_source uuid,p_expected_hash text,p_key text,
  p_version text,p_name text,p_description text,p_content text,p_kind text)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT private.staff_draft_agreement(p_source,p_expected_hash,p_key,p_version,p_name,p_description,p_content,p_kind)
$$;
CREATE FUNCTION public.staff_agreement_plans(p_template_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT private.staff_agreement_plans(p_template_id)
$$;
CREATE FUNCTION public.staff_attach_agreement(p_template_id uuid,p_expected_hash text,
  p_plan_key text,p_previous uuid,p_expected_status text)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT private.staff_attach_agreement(p_template_id,p_expected_hash,p_plan_key,p_previous,p_expected_status)
$$;
REVOKE ALL ON FUNCTION private.staff_draft_agreement(uuid,text,text,text,text,text,text,text),
  public.staff_draft_agreement(uuid,text,text,text,text,text,text,text),
  private.staff_agreement_plans(uuid),public.staff_agreement_plans(uuid),
  private.staff_attach_agreement(uuid,text,text,uuid,text),public.staff_attach_agreement(uuid,text,text,uuid,text)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.staff_draft_agreement(uuid,text,text,text,text,text,text,text),
  public.staff_draft_agreement(uuid,text,text,text,text,text,text,text),
  private.staff_agreement_plans(uuid),public.staff_agreement_plans(uuid),
  private.staff_attach_agreement(uuid,text,text,uuid,text),public.staff_attach_agreement(uuid,text,text,uuid,text)
  TO authenticated;

COMMIT;
