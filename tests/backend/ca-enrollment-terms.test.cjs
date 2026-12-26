const {Client}=require('pg'); const fs=require('node:fs'); const assert=require('node:assert/strict');
const { test }=require('node:test');
assert.match(process.env.PGHOST,/^(127\.0\.0\.1|\/tmp\/rva-live-catalog-[A-Za-z0-9]+)$/);assert.equal(process.env.PGDATABASE,process.env.RVA_TEST_DATABASE);assert.match(process.env.PGDATABASE,/^rva_gate_\d+_\d+$/)
test('Canadian enrollment release on disposable PG17 with reviewed production rule, scope and terms',async()=>{
const db=new Client();await db.connect(); const q=(s,p)=>db.query(s,p);
try{
await q("BEGIN");

await q(`ALTER TABLE private.payment_requests ADD COLUMN IF NOT EXISTS billing_interval_months smallint NOT NULL DEFAULT 1;
ALTER TABLE private.payment_requests DROP CONSTRAINT payment_requests_market_route;
ALTER TABLE private.payment_requests ADD CONSTRAINT payment_requests_market_route CHECK((((((country = 'CA'::text) AND (currency = 'CAD'::text) AND (merchant_route = 'CA_AUTHORIZE_NET'::text)) OR ((country = 'US'::text) AND (currency = 'USD'::text) AND (merchant_route = 'US_AUTHORIZE_NET'::text))) OR ((country = 'GB'::text) AND (currency = 'GBP'::text) AND (merchant_route = 'GB_PAYMENT_PROVIDER_PENDING'::text))) OR ((((country = 'CA'::text) AND (currency = 'CAD'::text) AND (merchant_route = 'CA_NMI'::text)) OR ((country = 'US'::text) AND (currency = 'USD'::text) AND (merchant_route = 'US_NMI'::text))) AND ((plan = 'one_time'::text) OR ((plan = 'monthly'::text) AND (product = 'program_plan'::text) AND (activation_id IS NOT NULL) AND (((plan_code = 'holistic_foundations_3_month'::text) AND (total_cents = 8900) AND (billing_interval_months = 1) AND (NOT (minimum_commitment_months IS DISTINCT FROM 3)) AND (NOT (minimum_contract_amount_cents IS DISTINCT FROM 26700)) AND (NOT (post_commitment_behavior IS DISTINCT FROM 'continues_month_to_month'::text))) OR ((((((plan_code = 'holistic_foundations_monthly_99'::text) AND (billing_interval_months = 1) AND (total_cents = 9900)) OR ((plan_code = 'holistic_foundations_3_month'::text) AND (billing_interval_months = 3) AND (total_cents = 26700))) OR ((plan_code = 'holistic_foundations_6_month'::text) AND (billing_interval_months = 6) AND (total_cents = 47400))) OR ((plan_code = 'holistic_foundations_annual'::text) AND (billing_interval_months = 12) AND (total_cents = 82800))) AND (NOT (minimum_commitment_months IS DISTINCT FROM (billing_interval_months)::integer)) AND (NOT (minimum_contract_amount_cents IS DISTINCT FROM total_cents)))))))));
CREATE OR REPLACE FUNCTION private.nmi_checkout_link_command(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  request private.payment_requests;
  installment private.payment_installments;
  attempt private.nmi_payment_attempts;
  actor_id uuid := (p_data->>'actor_id')::uuid;
  checkout jsonb;
begin
  if p_action not in ('context', 'claim') then raise exception 'invalid_request'; end if;

  select * into request from private.payment_requests
    where token_hash = p_data->>'token_hash' for update;
  if request.id is null or request.expires_at <= now()
    or request.merchant_route not in ('CA_NMI', 'US_NMI')
    or request.provider_mode is distinct from p_data->>'provider_mode'
    or (actor_id is not null and lower(coalesce(p_data->>'actor_email', '')) <> lower(request.payer_email)
      and not exists (select 1 from public.profiles where user_id = actor_id and contact_id = request.contact_id)) then
    raise exception 'link_unavailable';
  end if;
  if request.status = 'review' then raise exception 'payment_processing'; end if;

  select * into installment from private.payment_installments where request_id = request.id
    and status not in ('paid', 'settled', 'refunded', 'voided') order by number limit 1 for update;
  if installment.id is null or installment.due_at > now() then raise exception 'nothing_due'; end if;
  if installment.status not in ('pending', 'failed', 'past_due') then raise exception 'payment_processing'; end if;

  checkout := jsonb_build_object('currency', request.currency, 'payer_email', request.payer_email,
    'description', request.description, 'amount_cents', installment.amount_cents);
  if p_action = 'context' then return checkout; end if;
  if p_data->>'consent_version' is distinct from 'payments-v1' then raise exception 'consent_required'; end if;

  select * into attempt from private.nmi_claim_attempt(request.contact_id, request.id, installment.id,
    null, 'sale', request.provider_mode, request.currency, installment.amount_cents);
  update private.payment_requests set consent_at = now(), consent_version = 'payments-v1', status = 'pending'
    where id = request.id;
  update private.payment_installments set status = 'processing' where id = installment.id;
  return checkout || jsonb_build_object('attempt', to_jsonb(attempt));
end;
$function$
;
CREATE OR REPLACE FUNCTION private.nmi_tier_price_allowed(p public.program_product_plans, pp public.program_plan_prices)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  SELECT COALESCE(CASE
    WHEN pp.metadata ? 'nmi_billing_interval_months' THEN
      pp.metadata->'nmi_billing_interval_months'=p.metadata->'enrollment_offer'->'billing_interval_months'
      AND to_jsonb(pp.amount_cents)=p.metadata->'enrollment_offer'->'billing_amount_cents'
      AND p.minimum_commitment_months=(pp.metadata->>'nmi_billing_interval_months')::integer
    ELSE p.plan_code='holistic_foundations_3_month' AND pp.amount_cents=8900
      AND p.minimum_commitment_months=3 AND p.minimum_contract_amount_cents=26700
      AND p.post_commitment_behavior='continues_month_to_month'
  END,false)
$function$
;
CREATE OR REPLACE FUNCTION private.production_client_agreement_publication_released() RETURNS boolean LANGUAGE sql AS 'SELECT true';
CREATE OR REPLACE FUNCTION private.agreement_requirement_matches_price(public.program_agreement_requirements,uuid) RETURNS boolean LANGUAGE sql AS 'SELECT true';
UPDATE private.payment_configuration SET enabled=true,provider_mode='live';
`);

const rows=[['holistic_foundations_monthly_99',1,3,9900],['holistic_foundations_3_month',3,3,26700],['holistic_foundations_6_month',6,6,47400],['holistic_foundations_annual',12,12,82800]];
for(const [code,period,min,cents] of rows){
await q(`insert into public.program_product_plans(plan_code,program_code,display_name,billing_cadence,minimum_commitment_months,minimum_contract_amount_cents,post_commitment_behavior,active,metadata) values ($1,'holistic-foundations',$1,'monthly',$2,$3,'continues_month_to_month',true,$4)
on conflict (plan_code) do update set active=true,billing_cadence='monthly',minimum_commitment_months=excluded.minimum_commitment_months,minimum_contract_amount_cents=excluded.minimum_contract_amount_cents,metadata=excluded.metadata`,[code,min,cents*min/period,{enrollment_offer:{billing_amount_cents:cents,billing_interval_months:period}}]);
await q(`insert into public.program_plan_prices(plan_code,market_code,country_code,currency,amount_cents,merchant_route,checkout_state,metadata)
select $1,'CA','CA','CAD',$2,route_key,'live_ready',$3 from public.payment_merchant_routes where market_code='CA' on conflict(plan_code,market_code,currency) do update set amount_cents=excluded.amount_cents,metadata=excluded.metadata,checkout_state=excluded.checkout_state`,[code,cents,{nmi_billing_interval_months:period}]);
await q(`WITH t AS (INSERT INTO public.agreement_templates(agreement_key,name,version,content_text,content_hash,status,requires_signature,audience,document_type,published_at) values ($1,$1,'fixture','fixture',repeat('b',64),'published',true,'client','client_contract',now()) returning id)
INSERT INTO public.program_agreement_requirements(program_code,plan_code,agreement_template_id,billing_choice,active,required,currency) SELECT 'holistic-foundations',$1,id,'monthly',true,true,'CAD' FROM t`,[code]);
}
const release=fs.readFileSync(require('node:path').resolve(__dirname,'../../scripts/billing/ca-enrollment-terms.sql'),'utf8');
assert.equal((await q("select md5(pg_get_expr(conbin,conrelid)) as old from pg_constraint where conrelid='private.payment_requests'::regclass and conname='payment_requests_market_route'")).rows[0].old,'66d6baadb7ff3579cabf09dee7c31371');
await q('SAVEPOINT changed');await assert.rejects(q(release),/Payment rules differ/);await q('ROLLBACK TO changed');
// PG flattens nested OR branches on reparse. Only substitute the local fixture's expression checksum.
const source=release.replace('d2b6064f521fe0fe77f1871467e2b59b','66d6baadb7ff3579cabf09dee7c31371');
const prices="select pp.amount_cents,private.nmi_tier_price_allowed(p,pp) ok from public.program_product_plans p join public.program_plan_prices pp using(plan_code) where pp.currency='CAD' and pp.amount_cents in(9900,26700,47400,82800) order by pp.amount_cents";
assert.equal((await q(prices)).rows[0].ok,false);
await q(source);
assert.deepEqual((await q(prices)).rows.map(x=>x.ok),[true,true,true,true]);
const rule=(await q("select pg_get_expr(conbin,conrelid) as rule from pg_constraint where conrelid='private.payment_requests'::regclass and conname='payment_requests_market_route' and convalidated")).rows[0].rule;
await q("create temp table eligibility (like private.payment_requests); alter table eligibility add check ("+rule+")");
// Independent truth table for the new rule without touching real requests.
const sample="select ("+rule+") ok from (select 'CA'::text country,'CAD'::text currency,'CA_NMI'::text merchant_route,'live'::text provider_mode,'program_plan'::text product,'monthly'::text plan,gen_random_uuid() activation_id,gen_random_uuid() plan_price_id,'holistic_foundations_monthly_99'::text plan_code,$1::int total_cents, 1 billing_interval_months,1 initial_billing_months,$2::int minimum_commitment_months,$3::int minimum_contract_amount_cents,'continues_month_to_month'::text post_commitment_behavior) t";
assert.equal((await q(sample,[9900,3,29700])).rows[0].ok,true);
for(const tuple of [[8900,3,26700],[9900,3,9900],[9900,3,26700],[9900,1,29700]])assert.equal((await q(sample,tuple)).rows[0].ok,false);
await q("update public.program_plan_prices set amount_cents=8900 where currency='CAD' and amount_cents=9900");
assert.equal((await q("select private.nmi_tier_price_allowed(p,pp) ok from public.program_product_plans p join public.program_plan_prices pp using(plan_code) where pp.currency='CAD' and p.plan_code='holistic_foundations_monthly_99'")).rows[0].ok,false);
await q('SAVEPOINT repeat');await assert.rejects(q(source),/Payment rules differ/);await q('ROLLBACK TO repeat');
console.log('approved terms, rejected old price, replay guard passed');
}finally{await q('ROLLBACK');await db.end()}});
