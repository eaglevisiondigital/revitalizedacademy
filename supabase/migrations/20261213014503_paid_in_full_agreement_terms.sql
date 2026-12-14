BEGIN;

-- Explicit nonzero money amounts in fixed copy or free-text conditions
-- require review. This is a conservative check, not legal interpretation.
CREATE FUNCTION private.contains_positive_charge(copy text)
RETURNS boolean LANGUAGE sql IMMUTABLE STRICT SET search_path='' AS $$
  SELECT copy ~* '([$£€]|\m(CAD|USD|GBP|EUR)\M)[[:space:]]*[0.,]*[1-9]'
      OR copy ~* '[1-9][0-9.,]*[[:space:]]*(CAD|USD|GBP|EUR|dollars?|pounds?|euros?)\M'
$$;
REVOKE ALL ON FUNCTION private.contains_positive_charge(text) FROM PUBLIC,anon,authenticated,service_role;

-- Both initial assignment and unsigned refresh use these server-derived values.
-- Keep the receipt history separate from the amounts the member still owes.
CREATE OR REPLACE FUNCTION private.enrollment_contract_values(a public.journey_enrollment_activations, fields jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE
  terms jsonb:=private.external_enrollment_terms(a);
  total integer:=private.enrollment_fixed_total(a);
  appendix text;
  payment text;
  schedule text;
  phase jsonb;
  paid_in_full boolean:=(terms->>'deposit_cents')::integer=total;
  zero_due text:=CASE WHEN a.currency='GBP' THEN '£0.00' ELSE '$0.00' END;
BEGIN
  IF total IS NULL OR (a.plan_code IS NOT NULL AND terms IS NULL) THEN RETURN fields; END IF;
  appendix:=a.program_name||' · Total '||a.currency||' '||to_char(total/100.0,'FM9999999990.00');
  fields:=fields||jsonb_build_object('program_name',a.program_name,'term_duration',
    CASE WHEN a.commitment_months IS NOT NULL THEN a.commitment_months||' months' ELSE a.program_name END);
  IF terms IS NOT NULL THEN
    appendix:=appendix||
      CASE WHEN paid_in_full THEN E'\nDeposit threshold (met): ' ELSE E'\nDeposit required to start: ' END||
      a.currency||' '||
      to_char((terms->>'threshold_cents')::numeric/100,'FM9999999990.00')||
      E'\nPaid externally at setup: '||a.currency||' '||to_char((terms->>'deposit_cents')::numeric/100,'FM9999999990.00');
    -- Compare the original receipt to the fixed package total. Later receipts
    -- change progress only and must never rewrite the agreed payment schedule.
    IF paid_in_full THEN
      IF private.contains_positive_charge(fields->>'special_conditions') THEN
        RAISE EXCEPTION 'Review the amount in Special Conditions. This agreement is paid in full.' USING ERRCODE='22023';
      END IF;
      appendix:=appendix||E'\nPaid in full externally. Balance due: '||a.currency||' '||zero_due||
        '. No platform charges or recurring billing.';
      RETURN fields||jsonb_build_object(
        'good_faith_deposit',zero_due,'monthly_fee',zero_due,
        'adjusted_monthly_payment',zero_due,'adjusted_billing_payment',zero_due,
        'billing_interval_months',coalesce(a.metadata#>'{enrollment_plan,billing_interval_months}','1'::jsonb),
        'payment_schedule',appendix,'appendix_a_plan_structure',appendix);
    END IF;
    FOREACH phase IN ARRAY ARRAY[jsonb_build_object('schedule',terms->'deposit_schedule',
      'installment_count',terms->'deposit_installment_count','frequency',terms->'deposit_frequency'),terms] LOOP
      IF jsonb_array_length(phase->'schedule')>0 THEN
        SELECT string_agg((due->>'due_date')||' · '||a.currency||' '||
          to_char((due->>'amount_cents')::numeric/100,'FM9999999990.00'), E'\n' ORDER BY pos)
          INTO schedule FROM jsonb_array_elements(phase->'schedule') WITH ORDINALITY AS x(due,pos);
        appendix:=appendix||E'\n'||CASE WHEN phase=terms THEN 'Balance' ELSE 'Deposit' END||
          ' ('||(phase->>'installment_count')||' '||(phase->>'frequency')||' installments)'||E'\n'||schedule;
      END IF;
    END LOOP;
    payment:=CASE WHEN terms->>'frequency'='monthly' THEN a.currency||' '||
      to_char((terms#>>'{schedule,0,amount_cents}')::numeric/100,'FM9999999990.00')||' (see schedule)'
      ELSE 'See payment schedule' END;
    fields:=fields||jsonb_build_object('good_faith_deposit',a.currency||' '||
      to_char((terms->>'threshold_cents')::numeric/100,'FM9999999990.00'),
      'monthly_fee',payment,'adjusted_monthly_payment',payment,'payment_schedule',appendix);
    IF coalesce((a.metadata#>>'{enrollment_plan,billing_interval_months}')::integer,1)>1 THEN
      fields:=fields||jsonb_build_object('adjusted_billing_payment','See payment schedule',
        'billing_interval_months',a.metadata#>'{enrollment_plan,billing_interval_months}');
    END IF;
  ELSE
    fields:=fields||jsonb_build_object('good_faith_deposit','See payment terms',
      'monthly_fee','Not applicable','adjusted_monthly_payment','Not applicable');
  END IF;
  RETURN fields||jsonb_build_object('appendix_a_plan_structure',appendix);
END $$;
REVOKE ALL ON FUNCTION private.enrollment_contract_values(public.journey_enrollment_activations,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;

-- A positive amount printed into a published contract cannot be zeroed
-- through merge fields. Check current mappings before accepting a full receipt,
-- then the actual template on assignment or unsigned refresh in case it changed.
-- Both writes run in the existing enrollment transaction with staff authority.
CREATE FUNCTION private.guard_paid_in_full_agreement()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE
  a public.journey_enrollment_activations;
  templates uuid[];
BEGIN
  IF TG_TABLE_NAME='external_enrollment_deposits' THEN
    SELECT * INTO STRICT a FROM public.journey_enrollment_activations WHERE id=NEW.activation_id;
    templates:=private.enrollment_template_ids(a,private.enrollment_state_before_corrections(a.contact_id));
  ELSE
    IF NOT EXISTS (SELECT FROM private.external_enrollment_deposits d
      WHERE d.activation_id=NEW.activation_id AND d.deposit_cents=d.total_cents) THEN RETURN NEW; END IF;
    templates:=ARRAY[NEW.agreement_template_id];
  END IF;

  IF EXISTS (
    SELECT FROM public.agreement_templates t WHERE t.id=ANY(templates) AND t.document_type='client_contract'
      AND private.contains_positive_charge(t.content_text)
  ) THEN
    RAISE EXCEPTION 'This contract contains a fixed charge. Use an approved agreement with adjustable terms for payment in full.' USING ERRCODE='22023';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.guard_paid_in_full_agreement() FROM PUBLIC,anon,authenticated,service_role;

-- Generated receipt totals become available after insert. A rejected insert
-- rolls back the entire operation, including any retirement of unused links.
CREATE TRIGGER check_paid_in_full_receipt AFTER INSERT ON private.external_enrollment_deposits
  FOR EACH ROW WHEN (NEW.deposit_cents=NEW.total_cents)
  EXECUTE FUNCTION private.guard_paid_in_full_agreement();
-- Preserve the existing freeze and direct-write guards before inspecting deposits.
CREATE TRIGGER guard_paid_in_full_template BEFORE INSERT OR UPDATE OF
  activation_id,agreement_template_id,rendered_content_text ON public.client_agreements
  FOR EACH ROW WHEN (NEW.activation_id IS NOT NULL AND NEW.rendered_content_text IS NOT NULL)
  EXECUTE FUNCTION private.guard_paid_in_full_agreement();

COMMIT;
