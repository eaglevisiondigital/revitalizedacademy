// Local PostgreSQL 17 only, inside a rollback transaction. The historical
// restore predates the interval-aware catalog and managed Auth fields.
const {readFileSync}=require('node:fs');
const {randomUUID,createHash}=require('node:crypto');
const {join}=require('node:path');
const assert=require('node:assert/strict');
const read=file=>readFileSync(join(__dirname,'../..',file),'utf8');
const script=name=>read('scripts/billing/foundations-'+name+'.sql')
  .replace(/^BEGIN;\s*$/im,'').replace(/^COMMIT;\s*$/im,'');
const plans=[['monthly_99',9900,1],['3_month',26700,3],['6_month',47400,6],['annual',82800,12]];
const hash=()=>createHash('sha256').update(randomUUID()).digest('hex');

async function setup(db){
  assert.equal(process.env.PGHOST,'127.0.0.1');
  assert.equal(process.env.PGDATABASE,process.env.RVA_TEST_DATABASE);
  assert.match(process.env.PGDATABASE,/^rva_gate_\d+_\d+$/);
  const q=(s,p)=>db.query(s,p);
  const value=async(s,p)=>Object.values((await q(s,p)).rows[0])[0];
  const actor=async(uid,sql,args=[],role='authenticated')=>{
    await q('SAVEPOINT actor');
    try{
      await q('SET LOCAL ROLE '+role);
      await q("SELECT set_config('request.jwt.claim.sub',$1,true)",[uid||'']);
      const result=await value(sql,args);
      await q('RESET ROLE');
      await q('RELEASE SAVEPOINT actor');
      return result;
    }catch(e){await q('ROLLBACK TO SAVEPOINT actor');throw e;}
  };
  const service=(sql,args)=>actor(null,sql,args,'service_role');
  const issuer=randomUUID();
  await q('BEGIN');
  await q(`
    ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS is_anonymous boolean DEFAULT false,
      ADD COLUMN IF NOT EXISTS banned_until timestamptz, ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
    ALTER TABLE public.program_agreement_requirements ADD COLUMN IF NOT EXISTS billing_interval_months smallint;
    ALTER TABLE private.payment_requests ADD COLUMN IF NOT EXISTS billing_interval_months smallint NOT NULL DEFAULT 1;
    ALTER TABLE private.payment_requests DROP CONSTRAINT payment_requests_market_route;
    ALTER TABLE private.payment_requests ADD CONSTRAINT payment_requests_market_route CHECK (
      (country,currency,merchant_route) IN (('CA','CAD','CA_NMI'),('US','USD','US_NMI'))
      AND ((plan_code='holistic_foundations_monthly_99' AND billing_interval_months=1 AND minimum_commitment_months=1)
        OR (plan_code IN ('holistic_foundations_3_month','holistic_foundations_6_month','holistic_foundations_annual')
          AND billing_interval_months=minimum_commitment_months AND minimum_contract_amount_cents=total_cents)));
    -- The hosted agreement matching helper is absent from the restore.
    CREATE OR REPLACE FUNCTION private.agreement_requirement_matches_price(req public.program_agreement_requirements,price uuid)
      RETURNS boolean LANGUAGE sql AS $$ SELECT req.plan_code=plan_code AND req.currency=currency AND
      req.billing_interval_months=(metadata->>'nmi_billing_interval_months')::smallint
      FROM public.program_plan_prices WHERE id=price $$;
    INSERT INTO public.journey_definitions(journey_key,name,audience) VALUES('direct_membership','Local membership','client');
    INSERT INTO public.journey_step_definitions(journey_key,step_key,step_order,name,step_type,required) VALUES
      ('direct_membership','application_capture',1,'Contact','form',true),
      ('direct_membership','payment_agreement',2,'Agreement','form',true);
    INSERT INTO public.staff_permission_catalog(permission_key,label,category)
      VALUES('finance.manage','Finance','Finance'),('finance.view','Finance','Finance'),('crm.view','CRM','CRM') ON CONFLICT DO NOTHING;
    INSERT INTO public.staff_role_permission_defaults(role,permission_key,allowed)
      VALUES('owner','finance.manage',true),('owner','finance.view',true),('owner','crm.view',true) ON CONFLICT DO NOTHING;
    UPDATE public.app_runtime_config SET config_value='{"status":"released"}' WHERE config_key='production_client_agreement_publication';
    UPDATE private.payment_configuration SET enabled=true,provider_mode='sandbox',canadian_currency_verified=true;
  `);
  // Use the exact reviewed link, tier and issuer bodies in the isolated DB.
  const prior=read('scripts/billing/ca-enrollment-terms.sql');
  const routines=read('scripts/staging/invoice-db/routines.sql');
  await q(prior.slice(prior.indexOf('CREATE OR REPLACE FUNCTION private.nmi_checkout_link_command'),prior.indexOf('END\n$release$;')));
  for(const name of ['nmi_tier_price_allowed','insert_payment_request_for_gateway']){
    const start=routines.indexOf('CREATE OR REPLACE FUNCTION private.'+name+'(');
    await q(routines.slice(start,routines.indexOf('\n;',start)+2));
  }
  for(const name of ['cad-agreement','markets','checkout','renewals'])await q(script(name));
  await q('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,$2,now())',[issuer,issuer+'@example.invalid']);
  await q("INSERT INTO public.staff_access(user_id,display_name,role) VALUES($1,'Local Publisher','owner')",[issuer]);
  for(const [suffix,cents,months] of plans){
    const code='holistic_foundations_'+suffix;
    const minimum=Math.max(3,months);
    await q(`INSERT INTO public.program_product_plans(plan_code,program_code,display_name,billing_cadence,
       minimum_commitment_months,minimum_contract_amount_cents,post_commitment_behavior,active,metadata)
       VALUES ($1,'holistic-foundations',$1,'monthly',$2,$3,'continues_month_to_month',true,$4)
       ON CONFLICT(plan_code) DO UPDATE SET metadata=excluded.metadata,active=true`,
       [code,minimum,cents*minimum/months,{enrollment_offer:{billing_amount_cents:cents,billing_interval_months:months}}]);
    for(const currency of ['CAD','USD']){
      await q(`INSERT INTO public.program_plan_prices(plan_code,market_code,country_code,currency,amount_cents,merchant_route,checkout_state,metadata)
        SELECT $1,market_code,country_code,currency,$2,route_key,'sandbox_ready',$3 FROM public.payment_merchant_routes WHERE currency=$4
        ON CONFLICT(plan_code,market_code,currency) DO UPDATE SET amount_cents=excluded.amount_cents,metadata=excluded.metadata,checkout_state=excluded.checkout_state`,
        [code,cents,{nmi_billing_interval_months:months},currency]);
      const version=months===1?'MK7-MONTHLY-99'+(currency==='CAD'?'-CAD':''):'fixture-'+currency+'-'+months;
      const content='Synthetic contract for {{client_name}}. {{appendix_a_plan_structure}}. Every {{billing_interval_months}} month(s).';
      const id=await value(`INSERT INTO public.agreement_templates(agreement_key,name,version,content_text,content_hash,status,audience,
        document_type,merge_schema,published_by,published_at)
        VALUES($1,'Synthetic terms',$2,$3,'computed','published','client','client_contract',
        '{"required":["client_name","appendix_a_plan_structure","billing_interval_months"]}',$4,now()) RETURNING id`,
        [randomUUID(),version,content,issuer]);
      await q(`INSERT INTO public.program_agreement_requirements(program_code,agreement_template_id,required,active,billing_choice,currency,
        plan_code,billing_interval_months) VALUES ('holistic-foundations',$1,true,true,'monthly',$2,$3,$4)`,[id,currency,code,months]);
    }
  }
  return {q,value,actor,service,issuer};
}

async function approvedSignup(q,issuer){
    await q(script('signup'));
    await q(`INSERT INTO private.foundations_offer_approvals(price_id,template_id,template_version,template_hash,
        plan_code,currency,amount_cents,interval_months,minimum_cents,approved_by,authorization_reference)
      SELECT price.id,t.id,t.version,t.content_hash,price.plan_code,price.currency,price.amount_cents,
        req.billing_interval_months,plan.minimum_contract_amount_cents,$1,'Local fixture only'
      FROM public.program_plan_prices price JOIN public.program_product_plans plan ON plan.plan_code=price.plan_code
        JOIN public.program_agreement_requirements req ON private.agreement_requirement_matches_price(req,price.id)
        JOIN public.agreement_templates t ON t.id=req.agreement_template_id`,[issuer]);
}
module.exports={plans,setup,script,hash,approvedSignup};
