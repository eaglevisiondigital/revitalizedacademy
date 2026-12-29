-- Catalog definitions for the isolated invoice preview only. No application data.
-- Load only into a new PostgreSQL cluster in the offline proof process.
-- Sections are delimited so the harness can compare exact pg_get_functiondef hashes.
-- private.normalized_contact_market SHA256 e3aec05d23da54a8fd6e930281c21317bdcfd47c281bcd9e76914164fed2a259
CREATE OR REPLACE FUNCTION private.normalized_contact_market(p_country text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 SELECT CASE regexp_replace(upper(trim(coalesce(p_country,''))),'[^A-Z]','','g')
  WHEN 'CA' THEN 'CA' WHEN 'CANADA' THEN 'CA'
  WHEN 'US' THEN 'US' WHEN 'USA' THEN 'US' WHEN 'UNITEDSTATES' THEN 'US' WHEN 'UNITEDSTATESOFAMERICA' THEN 'US'
  WHEN 'GB' THEN 'GB' WHEN 'UK' THEN 'GB' WHEN 'UNITEDKINGDOM' THEN 'GB' WHEN 'GREATBRITAIN' THEN 'GB'
 END
$function$
;

-- private.coaching_province SHA256 f12504f8ecd523ba1890dc6a183bd34948248938fe9c4a7a38432b2126c84a5c
CREATE OR REPLACE FUNCTION private.coaching_province(p_region text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case regexp_replace(
    translate(upper(trim(coalesce(p_region,''))), 'éèêëÉÈÊËîÎôÔ', 'EEEEEEEEIIOO'),
    '[^A-Z]','','g')
    when 'AB' then 'AB' when 'ALBERTA' then 'AB'
    when 'BC' then 'BC' when 'BRITISHCOLUMBIA' then 'BC' when 'COLOMBIEBRITANNIQUE' then 'BC'
    when 'MB' then 'MB' when 'MANITOBA' then 'MB'
    when 'NB' then 'NB' when 'NEWBRUNSWICK' then 'NB' when 'NOUVEAUBRUNSWICK' then 'NB'
    when 'NL' then 'NL' when 'NEWFOUNDLANDANDLABRADOR' then 'NL' when 'TERRENEUVEETLABRADOR' then 'NL'
    when 'NS' then 'NS' when 'NOVASCOTIA' then 'NS' when 'NOUVELLEECOSSE' then 'NS'
    when 'NT' then 'NT' when 'NWT' then 'NT' when 'NORTHWESTTERRITORIES' then 'NT'
      when 'TERRITOIRESDUNORDOUEST' then 'NT'
    when 'NU' then 'NU' when 'NUNAVUT' then 'NU'
    when 'ON' then 'ON' when 'ONTARIO' then 'ON'
    when 'PE' then 'PE' when 'PEI' then 'PE' when 'PRINCEEDWARDISLAND' then 'PE'
      when 'ILEDUPRINCEEDOUARD' then 'PE'
    when 'QC' then 'QC' when 'CAQC' then 'QC' when 'PQ' then 'QC' when 'QUEBEC' then 'QC'
    when 'SK' then 'SK' when 'SASKATCHEWAN' then 'SK'
    when 'YT' then 'YT' when 'YUKON' then 'YT' when 'YUKONTERRITORY' then 'YT'
  end;
$function$
;

-- private.holistic_foundations_qualifying_months SHA256 6f4b654016b7a87a48ce91981181f934a4400940268006172ded863899906da4
CREATE OR REPLACE FUNCTION private.holistic_foundations_qualifying_months(p_contact_id uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT coalesce(max(greatest(0,
   extract(year from age(least(coalesce(m.commitment_ends_at,now()),now()),m.starts_at))::integer*12 +
   extract(month from age(least(coalesce(m.commitment_ends_at,now()),now()),m.starts_at))::integer
 )),0)
 FROM public.client_memberships m
 WHERE m.primary_contact_id=p_contact_id AND m.program_code='holistic-foundations'
   AND m.status IN ('active','completed') AND m.starts_at IS NOT NULL
   AND coalesce(m.metadata->>'environment','') NOT IN ('beta','staging','test','synthetic')
   AND lower(coalesce(m.metadata->>'synthetic','false'))<>'true'
$function$
;

-- private.plan_eligibility SHA256 e01f7cf774e573370fa6a36149922259100e0c91fca45d97f6db6466f5179d23
CREATE OR REPLACE FUNCTION private.plan_eligibility(p_contact_id uuid, p_plan_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE p public.program_product_plans%rowtype; months integer; overridden boolean;
BEGIN
 SELECT * INTO p FROM public.program_product_plans WHERE plan_code=p_plan_code AND active AND effective_from<=now() AND (effective_until IS NULL OR effective_until>now());
 IF p.plan_code IS NULL THEN RAISE EXCEPTION 'Active product plan not found' USING ERRCODE='22023'; END IF;
 months:=private.holistic_foundations_qualifying_months(p_contact_id);
 overridden:=EXISTS(SELECT 1 FROM public.program_plan_eligibility_overrides o WHERE o.contact_id=p_contact_id AND o.plan_code=p_plan_code AND o.revoked_at IS NULL AND (o.expires_at IS NULL OR o.expires_at>now()));
 RETURN jsonb_build_object('eligible',p.eligibility_months=0 OR months>=p.eligibility_months OR overridden,
   'qualifying_months',months,'required_months',p.eligibility_months,'override_active',overridden,
   'reason',CASE WHEN p.eligibility_months=0 OR months>=p.eligibility_months THEN 'eligible'
                 WHEN overridden THEN 'owner_admin_override'
                 ELSE format('%s more qualifying month(s) required',p.eligibility_months-months) END);
END $function$
;

-- private.staff_has_permission SHA256 d107b8e704a622f395cfab988f7ef7519cb420b9c86ed935aeee5e56406cd30f
CREATE OR REPLACE FUNCTION private.staff_has_permission(p_user_id uuid, p_permission_key text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
  select case
    when exists(
      select 1
      from public.staff_access sa
      where sa.user_id=p_user_id
        and sa.status='active'
        and sa.role='coach'
        and sa.onboarding_status='pending'
    ) then false
    else coalesce(
      (
        select spo.allowed
        from public.staff_permission_overrides spo
        where spo.user_id=p_user_id
          and spo.permission_key=p_permission_key
      ),
      (
        select srpd.allowed
        from public.staff_access sa
        join public.staff_role_permission_defaults srpd
          on srpd.role=sa.role
         and srpd.permission_key=p_permission_key
        where sa.user_id=p_user_id
          and sa.status='active'
      ),
      false
    )
  end;
$function$
;

-- private.staff_can_access_contact SHA256 fa491b97552a28a38fed400528a7c702cd330859d3c2ddb0b76e6f357f9020bb
CREATE OR REPLACE FUNCTION private.staff_can_access_contact(p_user_id uuid, p_contact_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
  select exists(
    select 1
    from public.staff_access sa
    where sa.user_id=p_user_id
      and sa.status='active'
      and private.staff_has_permission(p_user_id,'crm.view')
      and (
        sa.contact_scope='all'
        or (
          sa.contact_scope='assigned'
          and (
            exists(
              select 1 from public.contacts c
              where c.id=p_contact_id and c.assigned_to=p_user_id
            )
            or exists(
              select 1 from public.client_coach_assignments cca
              where cca.contact_id=p_contact_id
                and cca.coach_user_id=p_user_id
                and cca.status='active'
            )
            or exists(
              select 1 from public.follow_up_tasks t
              where t.contact_id=p_contact_id
                and t.assigned_to=p_user_id
                and t.status='open'
            )
          )
        )
      )
  );
$function$
;

-- private.staff_action_allowed SHA256 821e25bc0938a7344ee9e95c800377f2540c84917cdda2dee8507f4ee383b528
CREATE OR REPLACE FUNCTION private.staff_action_allowed(p_user_id uuid, p_permission_key text, p_contact_id uuid DEFAULT NULL::uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
 SELECT p_user_id IS NOT NULL AND
 CASE WHEN p_permission_key IN ('journey.step.status','journey.step.complete_assisted','journey.step.waive','plan.override','finance.record_payment','finance.reverse_payment','agreement.override','membership.access_override')
 THEN private.staff_has_permission(p_user_id,CASE WHEN p_permission_key LIKE 'journey.%' THEN 'crm.manage' ELSE 'finance.manage' END)
 AND EXISTS(SELECT 1 FROM public.staff_access s JOIN public.staff_role_permissions r ON r.role=s.role WHERE s.user_id=p_user_id AND s.status='active' AND r.permission_key=p_permission_key AND r.allowed)
 ELSE private.staff_has_permission(p_user_id,p_permission_key) END
 AND (p_contact_id IS NULL OR private.staff_can_access_contact(p_user_id,p_contact_id));
$function$
;

-- private.nmi_tier_price_allowed SHA256 36a4ab28d325d5011d20c2b63a3f3afd61ea4b9efea0a109834ecaa8874c2f93
CREATE OR REPLACE FUNCTION private.nmi_tier_price_allowed(p program_product_plans, pp program_plan_prices)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
    SELECT coalesce(
      CASE WHEN pp.currency='CAD' THEN
        p.program_code='holistic-foundations' AND pp.market_code='CA' AND pp.country_code='CA'
        AND pp.plan_code=p.plan_code AND p.billing_cadence='monthly'
        AND pp.metadata->'nmi_billing_interval_months'=p.metadata->'enrollment_offer'->'billing_interval_months'
        AND to_jsonb(pp.amount_cents)=p.metadata->'enrollment_offer'->'billing_amount_cents'
        AND (p.plan_code,pp.amount_cents,pp.metadata->'nmi_billing_interval_months',
             p.minimum_commitment_months,p.minimum_contract_amount_cents) IN (
          ('holistic_foundations_monthly_99',9900,'1'::jsonb,3,29700),
          ('holistic_foundations_3_month',26700,'3'::jsonb,3,26700),
          ('holistic_foundations_6_month',47400,'6'::jsonb,6,47400),
          ('holistic_foundations_annual',82800,'12'::jsonb,12,82800))
      WHEN pp.metadata ? 'nmi_billing_interval_months' THEN
        pp.metadata->'nmi_billing_interval_months'=p.metadata->'enrollment_offer'->'billing_interval_months'
        AND to_jsonb(pp.amount_cents)=p.metadata->'enrollment_offer'->'billing_amount_cents'
        AND p.minimum_commitment_months=(pp.metadata->>'nmi_billing_interval_months')::integer
      ELSE false END,false)
  $function$
;

-- private.payment_invoice_ledger SHA256 636814207f3522f36cf6ed4692c8312dbbb8244431e93ae29904da48e99c10ce
CREATE OR REPLACE FUNCTION private.payment_invoice_ledger(r private.payment_requests)
 RETURNS TABLE(net_cents bigint, entry_id uuid, attempt_id uuid)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with entries as (
    select l.attempt_id as id, l.attempt_id, l.signed_amount_cents as amount_cents
    from private.nmi_payment_ledger l
    where r.merchant_route in ('CA_NMI', 'US_NMI')
      and l.payment_request_id = r.id and l.contact_id = r.contact_id
      and l.currency = r.currency and l.provider_mode = r.provider_mode
      and exists (
        select 1 from private.payment_installments i
        where i.id = l.installment_id and i.request_id = r.id and i.number = 1
      )
    union all
    select p.id, null::uuid,
      case when p.transaction_type = 'payment' then p.amount_cents else -p.amount_cents end
    from public.payment_records p
    where r.merchant_route = 'CA_AUTHORIZE_NET'
      and p.status = 'recorded' and p.transaction_type in ('payment', 'refund', 'reversal')
      and p.payment_request_id = r.id and p.contact_id = r.contact_id
      and p.currency = r.currency and p.provider_mode = r.provider_mode
      and p.merchant_route = r.merchant_route
      and exists (
        select 1 from private.payment_installments i
        where i.id = p.installment_id and i.request_id = r.id and i.number = 1
      )
  )
  select coalesce(sum(amount_cents), 0),
    case when count(*) filter (where amount_cents > 0) = 1
      then (array_agg(id) filter (where amount_cents = r.total_cents))[1] end,
    case when count(*) filter (where amount_cents > 0) = 1
      then (array_agg(attempt_id) filter (where amount_cents = r.total_cents))[1] end
  from entries;
$function$
;

-- private.payment_invoice_snapshot SHA256 ce38fb19202e8e78c63eed16eb9e2e2ba37631ad6c460505d13c4121aaa381ec
CREATE OR REPLACE FUNCTION private.payment_invoice_snapshot(v private.payment_invoices)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'id', v.id, 'description', v.description, 'created_at', v.created_at,
    'currency', v.currency, 'total_cents', v.total_cents, 'provider_mode', r.provider_mode,
    'merchant_route', r.merchant_route, 'activation_id', r.activation_id, 'sent_at', v.sent_at,
    'reconciled_at', v.reconciled_at, 'paid_at', v.paid_at, 'ledger_paid_cents', l.net_cents,
    'provider_status', r.status, 'reversal_status', reversal.status,
    'attempt_id', case when l.net_cents = v.total_cents and r.status in ('paid', 'settled')
      and (reversal.status is null or reversal.status = 'failed') then l.attempt_id end,
    'status', case
      when v.payment_request_id is null or (r.activation_id is not null and v.send_started_at is null) then 'draft'
      when r.status in ('refunded', 'voided') and l.net_cents = 0 then r.status
      when l.net_cents = v.total_cents and l.entry_id is not null and r.status in ('paid', 'settled') then
        case
          when v.reconciled_entry_id is distinct from l.entry_id then 'payment_received'
          when v.paid_at is not null then 'paid'
          else 'reconciled'
        end
      when l.net_cents <> 0 or r.status = 'review' then 'payment_review'
      when r.status = 'failed' then 'payment_failed'
      when v.sent_at is not null then 'sent'
      else 'sending'
    end
  )
  from (select 1) s
  left join private.payment_requests r on r.id = v.payment_request_id
  cross join lateral private.payment_invoice_ledger(r) l
  left join lateral (
    select a.status from private.nmi_payment_attempts a
    where a.original_attempt_id = l.attempt_id
    order by a.created_at desc, a.id desc limit 1
  ) reversal on true;
$function$
;

-- private.insert_payment_request_for_gateway SHA256 89ef3ec503535845d65fb21de87c76add948d4cca7cd99a8c4c0bb088e5aad23
CREATE OR REPLACE FUNCTION private.insert_payment_request_for_gateway(p_contact uuid, p_data jsonb, p_token_hash text, p_nonce uuid, p_actor uuid, p_gateway text, p_mode text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r uuid; x jsonb; n int:=0; total bigint:=0; expected int; approved_description text; last_due timestamptz; due timestamptz;
 c public.contacts; cfg private.payment_configuration; product text:=p_data->>'product'; plan text:=p_data->>'plan';
 v_market text; v_plan public.program_product_plans%rowtype; v_price public.program_plan_prices%rowtype;
 v_route public.payment_merchant_routes%rowtype; v_eligibility jsonb; v_activation public.journey_enrollment_activations%rowtype;
 v_requested_activation uuid; v_payment_route text;
 v_nmi boolean:=p_gateway='nmi';
begin
 select * into cfg from private.payment_configuration;
 select * into strict c from public.contacts where id=p_contact;
 if product='program_plan' then
  v_market:=private.normalized_contact_market(c.country);
  if v_market is null then raise exception 'country_route_unavailable'; end if;
  select * into v_plan from public.program_product_plans where plan_code=p_data->>'plan_code' and active;
  v_requested_activation:=(p_data->>'activation_id')::uuid;
  select * into v_activation from public.journey_enrollment_activations
   where contact_id=p_contact and (v_requested_activation is null or id=v_requested_activation)
   order by created_at desc,id desc limit 1 for update;
  -- Resolve issued enrollments against their original price snapshot.
  select * into v_price from public.program_plan_prices
   where id=v_activation.plan_price_id and plan_code=v_plan.plan_code and market_code=v_market and active;
  select * into v_route from public.payment_merchant_routes where route_key=v_price.merchant_route;
  if not exists(select 1 from public.client_memberships m join public.client_access a on a.membership_id=m.id
    where m.activation_id=v_activation.id and m.primary_contact_id=p_contact and a.contact_id=p_contact
      and m.status not in ('cancelled','completed') and a.status not in ('inactive','suspended'))
   then raise exception 'plan_not_available'; end if;
  v_eligibility:=private.plan_eligibility(p_contact,v_plan.plan_code);
  if v_plan.plan_code is null or v_price.id is null or v_route.route_key is null or v_activation.plan_code is distinct from v_plan.plan_code
   or v_activation.plan_price_id is distinct from v_price.id
   or v_activation.amount_cents is distinct from v_price.amount_cents
   or v_activation.currency is distinct from v_price.currency
   or v_activation.market_code is distinct from v_market
   or not (v_eligibility->>'eligible')::boolean then raise exception 'plan_not_available'; end if;
  if cfg.enabled is distinct from true then raise exception 'payments_unavailable'; end if;
  if v_nmi then
   -- New price snapshots must have an approved agreement for their billing period.
   -- Existing legacy prices keep their current agreement and checkout path.
   if v_price.metadata ? 'nmi_billing_interval_months' and not exists (
    select 1 from public.program_agreement_requirements req
    join public.agreement_templates template on template.id=req.agreement_template_id
    where req.program_code=v_plan.program_code and req.plan_code=v_plan.plan_code
      and (req.currency is null or req.currency=v_price.currency)
      and req.active and req.required and req.billing_choice='monthly'
      and template.status='published' and template.audience='client'
      and template.document_type='client_contract'
      and nullif(template.version,'') is not null
      and (v_price.metadata->>'nmi_billing_interval_months'='1' and template.version='MK7-MONTHLY-99'
        or (template.merge_schema->'required') ? 'billing_interval_months')
   ) then raise exception 'plan_not_available'; end if;
   if p_mode is distinct from cfg.provider_mode
    or v_price.checkout_state is distinct from (case when p_mode='sandbox' then 'sandbox_ready' else 'live_ready' end)
    or (v_plan.billing_cadence='monthly' AND NOT private.nmi_tier_price_allowed(v_plan,v_price))
   then raise exception 'payments_unavailable'; end if;
   if p_data->>'currency' is distinct from v_price.currency then raise exception 'country_route_unavailable'; end if;
   if v_market='CA' and coalesce(private.coaching_province(c.state),'QC')='QC'
   then raise exception 'enrollment_region_unavailable'; end if;
   v_payment_route:=case v_market when 'CA' then 'CA_NMI' when 'US' then 'US_NMI' end;
   if v_payment_route is null then raise exception 'country_route_unavailable'; end if;
  else
   if not v_route.payment_enabled or v_route.configuration_state<>'live_ready' or v_price.checkout_state<>'live_ready'
   then raise exception 'payments_unavailable'; end if;
   v_payment_route:=v_route.route_key;
  end if;
  if exists (
   select 1 from private.payment_requests prior
   where prior.contact_id=p_contact and prior.product='program_plan' and prior.provider_mode=cfg.provider_mode
     and (prior.activation_id=v_activation.id or (prior.activation_id is null and prior.plan_price_id=v_price.id))
     and prior.status not in ('refunded','voided')
     and (prior.expires_at is null or prior.expires_at>now()
       or prior.status in ('authorized','paid','settled','review')
       or exists(select 1 from private.payment_installments i where i.request_id=prior.id and i.status='processing'))
  ) then raise exception 'enrollment_payment_request_exists'; end if;
  expected:=v_price.amount_cents; approved_description:=v_plan.display_name;
  plan:=case when v_plan.billing_cadence='monthly' then 'monthly' else 'one_time' end;
 elsif product='webinar' then
  if (p_data->>'country') is distinct from 'CA' or (p_data->>'currency') is distinct from 'CAD' or (p_data->>'merchant_route') is distinct from 'CA_AUTHORIZE_NET' then raise exception 'country_route_unavailable'; end if;
  expected:=5000; approved_description:='ReVitalized Roadmap to a Healthy You — October 17, 2026';
 elsif product in ('coaching','custom') and (p_data->>'total_cents') ~ '^[1-9][0-9]{0,9}$' then expected:=(p_data->>'total_cents')::int; approved_description:=trim(p_data->>'description');
 else raise exception 'invalid_product_or_amount'; end if;
 if (product='webinar' and plan<>'one_time') or plan not in ('one_time','monthly','installments')
 or (product='program_plan' and plan is distinct from (case when v_plan.billing_cadence='monthly' then 'monthly' else 'one_time' end))
 or (plan='monthly' and product<>'program_plan') then raise exception 'invalid_plan'; end if;
 if product='webinar' and not exists(select 1 from public.webinar_events e where e.id=cfg.webinar_event_id
 and e.registration_open and e.starts_at>now() and e.reservation_amount_cents=5000) then raise exception 'webinar_unconfigured'; end if;
 if jsonb_typeof(p_data->'schedule')<>'array' then raise exception 'invalid_schedule'; end if;
 for x in select value from jsonb_array_elements(p_data->'schedule') loop
  n:=n+1; if not ((x->>'amount_cents') ~ '^[1-9][0-9]{0,9}$') then raise exception 'invalid_amount'; end if;
  total:=total+(x->>'amount_cents')::int; due:=(x->>'due_at')::timestamptz;
  if due is null or due<now()-interval '5 minutes' or due<last_due then raise exception 'invalid_due_date'; end if;
  last_due:=due;
 end loop;
 if (plan='installments' and n not between 2 and 4) or (plan<>'installments' and n<>1) or total<>expected then raise exception 'unbalanced_plan'; end if;
 if length(approved_description) not between 1 and 500 then raise exception 'invalid_description'; end if;
 if p_data->>'expires_at' is not null and (p_data->>'expires_at')::timestamptz<=now() then raise exception 'invalid_expiration'; end if;
 insert into private.payment_requests(contact_id,activation_id,token_hash,nonce,product,plan_code,plan_price_id,market_code,minimum_commitment_months,coverage_months,minimum_contract_amount_cents,post_commitment_behavior,description,payer_name,payer_email,
 country,currency,merchant_route,provider_mode,plan,total_cents,webinar_event_id,created_by,expires_at,sales_rep,referral_source,campaign_source,internal_reference,billing_interval_months)
 values(p_contact,v_activation.id,p_token_hash,p_nonce,product,
 case when product='program_plan' then v_plan.plan_code end,case when product='program_plan' then v_price.id end,case when product='program_plan' then v_market end,
 case when product='program_plan' then v_plan.minimum_commitment_months end,case when product='program_plan' then v_plan.coverage_months end,
 case when product='program_plan' then v_plan.minimum_contract_amount_cents end,case when product='program_plan' then v_plan.post_commitment_behavior end,
 approved_description,coalesce(p_data->>'payer_name',concat_ws(' ',c.first_name,c.last_name)),
 lower(case when v_nmi then c.email else coalesce(p_data->>'payer_email',c.email) end),
 coalesce(v_market,'CA'),coalesce(v_price.currency,'CAD'),coalesce(v_payment_route,'CA_AUTHORIZE_NET'),cfg.provider_mode,plan,expected,
 case when product='webinar' then cfg.webinar_event_id end,p_actor,(p_data->>'expires_at')::timestamptz,
 left(coalesce(nullif(trim(p_data->>'sales_rep'),''),c.sales_rep_name),120),
 left(coalesce(nullif(trim(p_data->>'referral_source'),''),c.referral_source),160),
 left(coalesce(nullif(trim(p_data->>'campaign_source'),''),c.first_source),160),
 left(p_data->>'internal_reference',1000),
 case when v_nmi and product='program_plan' then coalesce((v_price.metadata->>'nmi_billing_interval_months')::smallint,1) else 1 end) returning id into r;
 n:=0; for x in select value from jsonb_array_elements(p_data->'schedule') loop
  n:=n+1; insert into private.payment_installments(request_id,number,amount_cents,due_at) values(r,n,(x->>'amount_cents')::int,(x->>'due_at')::timestamptz);
 end loop;
 return r;
end; $function$
;

-- public.staff_create_enrollment_payment_request SHA256 1531688e5c2448bdc0c7697eaec6c9938ed5dacac38cd46c476b13098c0a3203
CREATE OR REPLACE FUNCTION public.staff_create_enrollment_payment_request(p_contact uuid, p_data jsonb, p_token_hash text, p_nonce uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  actor uuid:=(p_data->>'actor_id')::uuid;
BEGIN
  IF p_data->>'product' IS DISTINCT FROM 'program_plan'
    OR p_data->>'gateway' IS DISTINCT FROM 'nmi'
    OR NOT EXISTS (
      SELECT 1 FROM public.staff_access s WHERE s.user_id=actor AND s.status='active'
        AND (s.role<>'coach' OR s.onboarding_status='complete')
        AND private.staff_action_allowed(actor,'finance.manage',p_contact)
    )
  THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
  RETURN private.insert_payment_request_for_gateway(p_contact,p_data,p_token_hash,p_nonce,actor,'nmi',p_data->>'provider_mode');
END;
$function$
;

-- public.staff_create_cad_enrollment_invoice SHA256 f66dcc46c251e0d976ae7e4763faf537f2bd9878520197a4549ec636fa652c61
CREATE OR REPLACE FUNCTION public.staff_create_cad_enrollment_invoice(p_contact uuid, p_activation uuid, p_actor uuid, p_nonce uuid, p_token_hash text, p_mode text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  enrollment public.journey_enrollment_activations;
  invoice private.payment_invoices;
  request private.payment_requests;
  request_id uuid;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.staff_access s WHERE s.user_id = p_actor AND s.status = 'active'
      AND (s.role <> 'coach' OR s.onboarding_status = 'complete')
      AND private.staff_action_allowed(p_actor, 'finance.manage', p_contact)
  ) THEN
    RAISE EXCEPTION 'invoice_not_available' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO enrollment FROM public.journey_enrollment_activations
  WHERE id = p_activation AND contact_id = p_contact FOR UPDATE;
  IF NOT FOUND OR enrollment.billing_cadence IS DISTINCT FROM 'monthly'
    OR enrollment.currency IS DISTINCT FROM 'CAD'
    OR enrollment.agreement_status IS NULL OR enrollment.agreement_status NOT IN ('signed', 'waived')
  THEN RAISE EXCEPTION 'plan_not_available'; END IF;

  SELECT * INTO invoice FROM private.payment_invoices WHERE created_by = p_actor AND nonce = p_nonce;
  IF FOUND THEN
    IF invoice.contact_id IS DISTINCT FROM p_contact OR NOT EXISTS (
      SELECT 1 FROM private.payment_requests r WHERE r.id = invoice.payment_request_id
      AND r.activation_id = p_activation AND r.token_hash = p_token_hash AND r.provider_mode = p_mode
    ) THEN RAISE EXCEPTION 'invalid_invoice'; END IF;
    RETURN private.payment_invoice_snapshot(invoice);
  END IF;

  request_id := public.staff_create_enrollment_payment_request(p_contact, jsonb_build_object(
    'actor_id', p_actor, 'gateway', 'nmi', 'provider_mode', p_mode,
    'product', 'program_plan', 'activation_id', p_activation, 'plan_code', enrollment.plan_code,
    'currency', enrollment.currency, 'plan', enrollment.billing_cadence,
    'schedule', jsonb_build_array(jsonb_build_object('amount_cents', enrollment.amount_cents, 'due_at', now()))
  ), p_token_hash, p_nonce);
  SELECT * INTO STRICT request FROM private.payment_requests WHERE id = request_id;
  INSERT INTO private.payment_invoices(id, contact_id, created_by, nonce, description,
    total_cents, country, currency, payment_request_id)
  VALUES(p_nonce, p_contact, p_actor, p_nonce, request.description,
    request.total_cents, request.country, request.currency, request.id)
  RETURNING * INTO invoice;

  RETURN private.payment_invoice_snapshot(invoice);
END;
$function$
;
