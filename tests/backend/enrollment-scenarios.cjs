'use strict';
// Use the same loopback, real-RPC fixtures as the signed Intensive checks.
// The restored schema has no published contracts or current public catalog.
// Supply synthetic offers, actors and template wording only in this rollback.
const {before,after}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {randomUUID}=require('node:crypto');
const {Client}=require('pg');
if(!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE||'')||
    process.env.PGDATABASE!==process.env.RVA_TEST_DATABASE||process.env.PGHOST!=='127.0.0.1')
  throw Error('Disposable loopback test database required');
const db=new Client();
before(()=>db.connect());
after(()=>db.end());
const first=async(sql,params=[])=>Object.values((await db.query(sql,params)).rows[0])[0];
async function scenario(run) {
  await db.query('BEGIN');
  try {
    assert.equal(await first('SELECT current_database()'),process.env.RVA_TEST_DATABASE);
    assert.equal(await first('SELECT provider_mode FROM private.payment_configuration WHERE singleton'),'sandbox');
    await db.query(readFileSync('tests/backend/intensive-provision.sql','utf8'));
    for (const name of ['fixtures','finance']) await db.query(readFileSync('supabase/tests/intensive/'+name+'.sql','utf8'));
    await db.query("INSERT INTO public.staff_role_permissions(role,permission_key,allowed) VALUES('owner','membership.access_override',true) ON CONFLICT DO NOTHING");
    await run();
    await db.query('SET CONSTRAINTS ALL IMMEDIATE');
  } catch (error) {
    if (error.where) error.message+='\n'+error.where;
    throw error;
  } finally {await db.query('ROLLBACK');}
}
const intensive='total_wellness_12_annual',coaching='catalog:test-coaching:one_time';
const offers=[
  [intensive,12,1000000,3000000],
  ['holistic_foundations_monthly_99',1,9900,29700],
  ['holistic_foundations_3_month',3,26700,26700],
  ['holistic_foundations_6_month',6,47400,47400],
  ['holistic_foundations_annual',12,82800,82800],
  [coaching,0,40000,120000], // Synthetic schedule only, no quoted coaching price in the commission.
];
async function seed([code,months,due,total],country,currency) {
  if(code===intensive)return;
  const program=code===coaching?'test-coaching':'holistic-foundations';
  if(code===coaching){
    await db.query(`INSERT INTO public.program_catalog(program_code,name,program_type,active,pricing)
       VALUES('test-coaching','TEST Regular coaching','coaching',true,jsonb_build_object('one_time_cents',120000,'currency',$1::text))`,[currency]);
  }else{
    await db.query(`INSERT INTO public.program_product_plans(plan_code,program_code,display_name,billing_cadence,
      minimum_commitment_months,minimum_contract_amount_cents,post_commitment_behavior,active)
      VALUES($1,'holistic-foundations','TEST Foundations','monthly',$2,$3,'continues_month_to_month',true)
      ON CONFLICT(plan_code) DO UPDATE SET minimum_commitment_months=excluded.minimum_commitment_months,
        minimum_contract_amount_cents=excluded.minimum_contract_amount_cents`,[code,Math.max(months,3),total]);
    await db.query(`INSERT INTO public.program_plan_prices(plan_code,market_code,country_code,currency,
      amount_cents,merchant_route,checkout_state,metadata)
      SELECT $1,market_code,country_code,currency,$2,route_key,'sandbox_ready',jsonb_build_object('nmi_billing_interval_months',$3::int)
        FROM public.payment_merchant_routes WHERE market_code=$4
      ON CONFLICT(plan_code,market_code,currency) DO UPDATE SET amount_cents=excluded.amount_cents,
        checkout_state=excluded.checkout_state,metadata=excluded.metadata`,[code,due,months,country]);
  }
  const fields=months>1?['client_name','billing_interval_months']:['client_name'];
  await db.query(`WITH t AS (
    INSERT INTO public.agreement_templates(agreement_key,name,version,content_text,content_hash,status,
       audience,document_type,merge_schema)
    VALUES(gen_random_uuid()::text,'TEST agreement','TEST',$1,'computed by trigger',
      'published','client','client_contract',$2::jsonb) RETURNING id)
    INSERT INTO public.program_agreement_requirements(program_code,agreement_template_id,required,active,
      billing_choice,currency,plan_code) SELECT $3,id,true,true,$4,$5,$6 FROM t`,
    ['TEST {{client_name}} '+(code===coaching?'{{appendix_a_plan_structure}}':currency+' '+due/100),
      {required:fields,optional:code===coaching?['appendix_a_plan_structure']:[]},
      program,code===coaching?'one_time':'monthly',currency,code===coaching?null:code]);
}
async function asUser(user,sql,params) {
  await db.query('SELECT pg_temp.as_test_user($1,(SELECT email FROM auth.users WHERE id=$1))',[user]);
  await db.query('SET LOCAL ROLE authenticated');
  const value=await first(sql,params);
  await db.query('RESET ROLE');
  await db.query('SELECT pg_temp.as_test_user(NULL,NULL)');
  return value;
}
const fixture=(code,country,unsigned)=>first('SELECT pg_temp.signed_enrollment($1,$2,false,$3)',[code,country,unsigned]);
async function action(f,action,payload,nonce=randomUUID()){
  const result=await asUser(f.staff_id,'SELECT public.record_enrollment_finance_action($1,$2,$3,$4,$5,$6)',
    [f.contact_id,f.activation_id,action,'TEST '+action,payload,nonce]);
  return result.enrollments.find(row=>row.activation_id===f.activation_id);
}
async function access(f,expected) {
  await db.query('SELECT pg_temp.finance_access($1,$2)',[f,expected]);
  const app=await asUser(f.member_id,'SELECT (SELECT to_jsonb(m) FROM public.my_app_access m)');
  if(!expected){assert.equal(app,null);return;}
  assert.ok(app);
  assert.equal(app.nutrition_enabled,true,app.program_code+' missing nutrition');
  assert.equal(app.fitness_enabled,true,app.program_code+' missing workouts');
  assert.equal(app.biometrics_enabled,true,app.program_code+' missing biometrics');
  assert.ok(app.entitlement_count>=6);
}
async function sign(f) {
  const hash=await first('SELECT rendered_content_hash FROM public.client_agreements WHERE id=$1',[f.agreement_id]);
  const accepted=await asUser(f.member_id,`SELECT public.sign_client_agreement_atomic($1,
    '[{"signer_role":"primary_client","signer_name":"TEST Member"}]'::jsonb,$2)`,[f.agreement_id,hash]);
  assert.ok(accepted);
  return accepted;
}

module.exports={db,first,scenario,intensive,coaching,offers,seed,asUser,fixture,action,access,sign};
