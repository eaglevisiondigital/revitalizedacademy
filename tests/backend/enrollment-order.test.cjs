'use strict';
// Use the same loopback, real-RPC fixtures as the signed Intensive checks.
// The restored schema has no published contracts or current public catalog.
// Supply synthetic offers, actors and template wording only in this rollback.
const {test,before,after}=require('node:test');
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

for(const [country,currency] of [['US','USD'],['CA','CAD']])for(const offer of offers){
  const [plan,,due,total]=offer;
  for(const order of ['ASP','APS','PAS','SAP','PSA','SPA']){
    // A = explicit earlier grant or the normal automatic gate if last,
    // S = authenticated atomic signature, P = recorded external receipt.
    test(plan+' '+currency+' '+order+' reconciles and reverses',()=>scenario(async()=>{
      await seed(offer,country,currency);
      const f=await fixture(plan,country,true);
      await access(f,false);
      let signed=false,paid=false,early=false;
      for(const step of order){
        if(step==='A'&&!(signed&&paid)){
          const grant=await action(f,'access',{grant:true,expected_revision:paid?1:0});
          assert.equal(grant.early_access,true);
          assert.equal(grant.credited_cents,paid?due:0);
          assert.equal(grant.agreement_status==='signed',signed);
          early=true;
          const context=await asUser(f.member_id,'SELECT public.my_onboarding_context()');
          assert.equal(context.full_access,true);
          assert.equal(context.enrollments[0].requirements_complete,false);
          assert.equal(context.enrollments[0].early_access,true);
        }
        if(step==='S'){await sign(f);signed=true;}
        if(step==='P'){
          const receipt=await action(f,'receipt',{method:'square',provider:'Square',reference:randomUUID(),
            amount_cents:due,currency,fx_rate:1,collected_on:await first('SELECT (current_date-1)::text')});
          assert.equal(receipt.credited_cents,due);
          assert.equal(receipt.balance_cents,total-due);
          paid=true;
        }
        await access(f,early||signed&&paid);
      }
      const member=await asUser(f.member_id,'SELECT public.my_onboarding_context()');
      assert.equal(member.full_access,true);
      assert.equal(member.enrollments[0].requirements_complete,true);
      assert.notEqual(member.enrollments[0].early_access,true);
      assert.equal(member.enrollments[0].payment_satisfied,true);
      assert.equal(member.enrollments[0].payment_summary.square_cents,due);
      assert.equal(member.enrollments[0].payment_summary.balance_cents,total-due);
      const net=await action(f,'credit',{amount_cents:-due});
      assert.equal(net.early_access,false);
      await access(f,false);
      await action(f,'credit',{amount_cents:due});
      await access(f,true);
      assert.equal(await first('SELECT count(*)::int FROM public.agreement_acceptances WHERE client_agreement_id=$1',[f.agreement_id]),1);
    }));
  }
}
test('Verified staff can revoke an early grant, with idempotent retries and no invented evidence',()=>scenario(async()=>{
  const f=await fixture(intensive,'US',true);
  const nonce=randomUUID(),payload={grant:true,expected_revision:0};
  await action(f,'access',payload,nonce);
  const replay=await action(f,'access',payload,nonce);
  assert.equal(replay.history.length,1);
  await access(f,true);
  const closed=await action(f,'access',{grant:false,expected_revision:1});
  assert.equal(closed.early_access,false);
  assert.equal(closed.history.length,2);
  assert.equal(closed.credited_cents,0);
  assert.notEqual(closed.agreement_status,'signed');
  await access(f,false);
}));
test('Early access requires the scoped privilege and a verified claimed adult',()=>scenario(async()=>{
  const f=await fixture(intensive,'US',true);
  const denied=async expected=>db.query(`SELECT pg_temp.finance_rejected($1,'access','Prior access',
    '{"grant":true,"expected_revision":0}',$2)`,[f,expected]);
  await db.query("UPDATE public.staff_role_permissions SET allowed=false WHERE permission_key='membership.access_override'");
  await denied('42501');
  await db.query("UPDATE public.staff_role_permissions SET allowed=true WHERE permission_key='membership.access_override'");
  await db.query('UPDATE public.client_access SET needs_onboarding_claim=true WHERE contact_id=$1',[f.contact_id]);
  await denied('22023');
  await db.query('UPDATE public.client_access SET needs_onboarding_claim=false WHERE contact_id=$1',[f.contact_id]);
  await db.query('UPDATE auth.users SET email_confirmed_at=null WHERE id=$1',[f.member_id]);
  await denied('22023');
  assert.equal(await first('SELECT count(*)::int FROM private.enrollment_early_access'),0);
}));

test('Early access does not prevent a later signed Intensive terminal receipt',()=>scenario(async()=>{
  const f=await fixture(intensive,'US',true);
  await action(f,'access',{grant:true,expected_revision:0});
  await sign(f);
  const receipt=await asUser(f.staff_id,`SELECT public.record_intensive_terminal_receipt($1,$2,'TEST','test-early',
    (clock_timestamp() at time zone 'America/Toronto')::date,1441237,1.441237)`,[f.contact_id,f.activation_id]);
  assert.equal(receipt.balance_cents,2000000);
  await access(f,true);
  assert.equal(await first('SELECT count(*)::int FROM private.enrollment_early_access WHERE ended_at IS NULL'),0);
  await action(f,'credit',{amount_cents:-1000000});
  await access(f,false);
}));

test('Access before any contract is prepared reconciles with later paper evidence and receipt',()=>scenario(async()=>{
  const f=await first("SELECT pg_temp.signed_enrollment($1,'US',false,true,true)",[intensive]);
  const grant=await action(f,'access',{grant:true,expected_revision:0});
  assert.equal(grant.early_access,true);
  await access(f,true);
  await action(f,'signature',{signer_name:'TEST member',signed_at:new Date(Date.now()-86400000).toISOString(),
    method:'Paper',reference:randomUUID()});
  const reconciled=await action(f,'receipt',{method:'cash',provider:'TEST',reference:randomUUID(),
    currency:'USD',fx_rate:1,amount_cents:1000000,collected_on:await first('SELECT (current_date-1)::text')});
  assert.equal(reconciled.early_access,false);
  assert.equal(reconciled.payment_satisfied,true);
  assert.equal(reconciled.agreement_status,'signed');
  await access(f,true);
  await action(f,'credit',{amount_cents:-1000000});
  await access(f,false);
}));

test('Coaching app defaults preserve authored limits, extra coaching benefits and explicit exclusions',()=>scenario(async()=>{
  await db.query(`UPDATE public.program_entitlement_templates SET active=false
    WHERE program_code='total-wellness-12' AND entitlement_key='habit_builder';
    UPDATE public.program_entitlement_templates SET label='TEST custom nutrition',limit_value=3
    WHERE program_code='total-wellness-12' AND entitlement_key='nutrition_plans';
    INSERT INTO public.program_entitlement_templates(program_code,entitlement_key,label)
      VALUES ('total-wellness-12','private_coaching','TEST personal coaching');
    SELECT private.seed_coaching_app_benefits('total-wellness-12');`);
  const f=await fixture(intensive,'US',false);
  await action(f,'credit',{amount_cents:1000000});
  await access(f,true);
  const benefits=await asUser(f.member_id,`SELECT jsonb_object_agg(entitlement_key,
    jsonb_build_object('label',label,'limit',limit_value))
    FROM public.membership_entitlements WHERE status='active'`);
  assert.deepEqual(benefits.nutrition_plans,{label:'TEST custom nutrition',limit:3});
  assert.equal(benefits.private_coaching.label,'TEST personal coaching');
  assert.equal(benefits.habit_builder,undefined);
  assert.equal(await first(`SELECT has_function_privilege('authenticated','private.seed_coaching_app_benefits(text)','EXECUTE')`),false);
}));

for(const [country,currency] of [['US','USD'],['CA','CAD']])for(const offer of offers){
  const [plan,,due,total]=offer;
  test(plan+' '+currency+' corrects paper evidence and financial terms while retaining the originals',()=>scenario(async()=>{
    await seed(offer,country,currency);
    const f=await fixture(plan,country,true);
    const original=await first('SELECT rendered_content_hash FROM public.client_agreements WHERE id=$1',[f.agreement_id]);
    const collected=await action(f,'receipt',{method:'square',provider:'Square',reference:randomUUID(),
      amount_cents:due,currency,fx_rate:1,collected_on:await first('SELECT (current_date-1)::text')});
    const paper={agreement_id:f.agreement_id,signer_name:'TEST member',signed_at:new Date(Date.now()-86400000).toISOString(),
      method:'Paper',reference:randomUUID()};
    const signed=await action(f,'signature',paper);
    await access(f,true);
    const evidence_id=signed.history[0].evidence_id;
    assert.ok(evidence_id);
    const nonce=randomUUID(),withdraw={expected_revision:2,evidence_id};
    const removed=await action(f,'withdraw_signature',withdraw,nonce);
    assert.notEqual(removed.agreement_status,'signed');
    assert.equal(removed.credited_cents,due);
    await access(f,false);
    const retry=await action(f,'withdraw_signature',withdraw,nonce);
    assert.equal(retry.history.length,3);
    const amended=await action(f,'signature',{...paper,reference:randomUUID()});
    assert.notEqual(amended.history[0].evidence_id,evidence_id);
    assert.equal(amended.agreement_status,'signed');
    await access(f,true);
    const terms=await action(f,'terms',{program_code:collected.program_code,total_cents:total+100,
      schedule:[{due_on:await first('SELECT (current_date+30)::text'),amount_cents:total+100-due}]});
    assert.equal(terms.total_cents,total+100);
    assert.equal(terms.balance_cents,total+100-due);
    const paid=await action(f,'credit',{amount_cents:terms.balance_cents});
    assert.deepEqual(paid.schedule,[]);
    assert.equal(paid.balance_cents,0);
    assert.equal(paid.history.length,6);
    await access(f,true);
    const context=await asUser(f.member_id,'SELECT public.my_onboarding_context()');
    assert.equal(context.enrollments[0].payment_summary.balance_cents,0);
    assert.deepEqual(await asUser(f.member_id,'SELECT public.my_enrollment_balance()'),context.enrollments[0].payment_summary);
    assert.equal(context.enrollments[0].payment_summary.square_cents,due);
    assert.equal(await first('SELECT count(*)::int FROM public.agreement_acceptances WHERE client_agreement_id=$1',[f.agreement_id]),0);
    assert.equal(await first('SELECT rendered_content_hash FROM public.client_agreements WHERE id=$1',[f.agreement_id]),original);
    assert.equal(await first('SELECT reference FROM private.staff_signature_evidence WHERE id=$1',[evidence_id]),paper.reference);
  }));
}
test('A withdrawal cannot cross enrollments, alter a portal signature or bypass the revision check',()=>scenario(async()=>{
  const one=await fixture(intensive,'US',true),two=await fixture(intensive,'US',true);
  const paper={agreement_id:one.agreement_id,signer_name:'TEST member',signed_at:new Date(Date.now()-86400000).toISOString(),
    method:'Paper',reference:randomUUID()};
  const item=await action(one,'signature',paper);
  const evidence_id=item.history[0].evidence_id;
  const denied=(f,expected_revision,code,member=false)=>db.query(`SELECT pg_temp.finance_rejected(
    $1,'withdraw_signature','TEST wrong evidence',$2,$3,gen_random_uuid(),$4)`,
    [f,{evidence_id,expected_revision},code,member]);
  await denied(two,0,'22023');
  await denied(one,0,'40001');
  await denied(one,1,'42501',true);
  await sign(one);
  await action(one,'credit',{amount_cents:1000000});
  await action(one,'withdraw_signature',{evidence_id,expected_revision:2});
  await access(one,true);
  await denied(one,3,'22023');
  assert.equal(await first('SELECT count(*)::int FROM public.agreement_acceptances WHERE client_agreement_id=$1',[one.agreement_id]),1);
}));

test('Billing shows no other enrollment, unclaimed account, unverified account or internal finance fields',()=>scenario(async()=>{
  const f=await fixture(intensive,'US',false),other=await fixture(intensive,'US',false);
  await action(f,'credit',{amount_cents:1000000});
  const balance=async user=>asUser(user,'SELECT public.my_enrollment_balance()');
  const own=await balance(f.member_id);
  assert.equal(own.credited_cents,1000000);
  assert.deepEqual(Object.keys(own).sort(),['balance_cents','credited_cents','currency','schedule','square_cents','staff_managed','total_cents']);
  assert.equal(await balance(other.member_id),null);
  assert.equal(await balance(f.staff_id),null);
  assert.equal(await first("SELECT has_function_privilege('anon','public.my_enrollment_balance()','EXECUTE')"),false);
  await db.query('UPDATE auth.users SET email_confirmed_at=null WHERE id=$1',[f.member_id]);
  assert.equal(await balance(f.member_id),null);
  await db.query('UPDATE auth.users SET email_confirmed_at=now() WHERE id=$1',[f.member_id]);
  await db.query('UPDATE public.client_access SET needs_onboarding_claim=true WHERE user_id=$1',[f.member_id]);
  assert.equal(await balance(f.member_id),null);
}));
