-- Draft forward change. No route, switch, agreement or enrollment data changes.
-- The reviewed definition is in scripts/staging/invoice-db/routines.sql.
-- Modify only its version predicate. Refuse any drift rather than replacing
-- unrelated guards or applying an outdated copy of a security-definer routine.
DO $correction$
DECLARE
  issuer regprocedure := 'private.insert_payment_request_for_gateway(uuid,jsonb,text,uuid,uuid,text,text)'::regprocedure;
  original text := pg_get_functiondef(issuer);
  old_predicate constant text := $old$      and (v_price.metadata->>'nmi_billing_interval_months'='1' and template.version='MK7-MONTHLY-99'
        or (template.merge_schema->'required') ? 'billing_interval_months')$old$;
  new_predicate constant text := $new$      and case
        -- The CAD template encodes the term in its version, without a
        -- billing_interval_months merge field. It is never a wildcard.
        when template.version='MK7-MONTHLY-99-CAD' then
          v_market='CA' and v_price.market_code='CA' and v_price.country_code='CA'
          and v_price.currency='CAD' and req.currency='CAD'
          and v_plan.program_code='holistic-foundations'
          and v_plan.plan_code='holistic_foundations_monthly_99'
          and v_plan.billing_cadence='monthly' and v_price.amount_cents=9900
          and v_price.metadata->'nmi_billing_interval_months'='1'::jsonb
          and req.billing_interval_months=1 and template.requires_signature
          and private.nmi_tier_price_allowed(v_plan,v_price)
        when v_price.currency='CAD' and v_plan.plan_code='holistic_foundations_monthly_99' then
          template.version='MK7-MONTHLY-99' and v_price.metadata->>'nmi_billing_interval_months'='1'
        else
          (v_price.metadata->>'nmi_billing_interval_months'='1' and template.version='MK7-MONTHLY-99')
          or (template.merge_schema->'required') ? 'billing_interval_months'
      end
    group by req.plan_code
    having count(*)=1 or v_price.currency<>'CAD' or v_plan.plan_code<>'holistic_foundations_monthly_99'$new$;
BEGIN
  IF encode(sha256(convert_to(original,'UTF8')),'hex') IS DISTINCT FROM
    '89ef3ec503535845d65fb21de87c76add948d4cca7cd99a8c4c0bb088e5aad23'
    OR cardinality(string_to_array(original, old_predicate)) <> 2
  THEN RAISE EXCEPTION 'Unexpected enrollment issuer definition'; END IF;
  PERFORM 1 FROM public.program_agreement_requirements req
    JOIN public.agreement_templates t ON t.id=req.agreement_template_id
    WHERE req.billing_interval_months=1 AND t.requires_signature LIMIT 0;
  EXECUTE replace(original,old_predicate,new_predicate);
  IF pg_get_functiondef(issuer) IS DISTINCT FROM replace(original,old_predicate,new_predicate)
    THEN RAISE EXCEPTION 'Enrollment issuer verification failed'; END IF;
END
$correction$;
