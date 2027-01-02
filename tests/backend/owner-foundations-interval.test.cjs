// Exercise the real owner reader and assignment on a catalog that includes
// interval-specific requirements. The historical restore lacks this column.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {Client}=require('pg');

test('Owner Foundations agreement selection and assignment',async t=>{
  assert.equal(process.env.PGHOST,'127.0.0.1');
  assert.equal(process.env.PGDATABASE,process.env.RVA_TEST_DATABASE);
  assert.match(process.env.PGDATABASE,/^rva_gate_\d+_\d+$/);
  const db=new Client();
  await db.connect();
  const q=(sql,args)=>db.query(sql,args);
  const value=async(sql,args)=>Object.values((await q(sql,args)).rows[0])[0];
  async function actor(uid,sql,args){
    await q('SAVEPOINT actor');
    try {
      await q('SET LOCAL ROLE authenticated');
      await q("SELECT set_config('request.jwt.claim.sub',$1,true)",[uid]);
      const result=await value(sql,args);
      await q('RESET ROLE');
      await q('RELEASE SAVEPOINT actor');
      return result;
    } catch(e){
      await q('ROLLBACK TO SAVEPOINT actor');
      await q('RELEASE SAVEPOINT actor');
      throw e;
    }
  }
  const owner=randomUUID();
  try {
    await q('BEGIN');
    await q(`
      ALTER TABLE public.program_agreement_requirements ADD COLUMN IF NOT EXISTS billing_interval_months smallint;
      INSERT INTO public.journey_definitions(journey_key,name,audience) VALUES('direct_membership','Local membership','client');
      INSERT INTO public.journey_step_definitions(journey_key,step_key,step_order,name,step_type,required) VALUES
        ('direct_membership','application_capture',1,'Contact','form',true),
        ('direct_membership','payment_agreement',2,'Agreement','form',true);
      INSERT INTO public.staff_permission_catalog(permission_key,label,category)
        VALUES('finance.manage','Finance','Finance'),('finance.view','Finance','Finance'),('crm.view','CRM','CRM')
        ON CONFLICT DO NOTHING;
      INSERT INTO public.staff_role_permission_defaults(role,permission_key,allowed)
        VALUES('owner','finance.manage',true),('owner','finance.view',true),('owner','crm.view',true)
        ON CONFLICT DO NOTHING;
      UPDATE public.app_runtime_config SET config_value='{"status":"released"}' WHERE config_key='production_client_agreement_publication';
      UPDATE private.payment_configuration SET enabled=true,provider_mode='sandbox',canadian_currency_verified=true;
    `);
    await q('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,$2,now())',[owner,owner+'@example.invalid']);
    await q("INSERT INTO public.staff_access(user_id,display_name,role) VALUES($1,'Local owner','owner')",[owner]);
    await q("UPDATE public.staff_access SET onboarding_status='complete' WHERE user_id=$1",[owner]);
    const plans=[['monthly_99',9900,1],['3_month',26700,3],['6_month',47400,6],['annual',82800,12]];
    for (const [suffix,cents,months] of plans) {
      const code='holistic_foundations_'+suffix;
      const minimum=Math.max(3,months);
      await q(`INSERT INTO public.program_product_plans(plan_code,program_code,display_name,billing_cadence,
         minimum_commitment_months,minimum_contract_amount_cents,post_commitment_behavior,active,metadata)
         VALUES ($1,'holistic-foundations',$1,'monthly',$2,$3,'continues_month_to_month',true,$4)
         ON CONFLICT(plan_code) DO UPDATE SET metadata=excluded.metadata,active=true,
           minimum_commitment_months=excluded.minimum_commitment_months,
           minimum_contract_amount_cents=excluded.minimum_contract_amount_cents`,
         [code,minimum,cents*minimum/months,{enrollment_offer:{billing_amount_cents:cents,billing_interval_months:months}}]);
      const contracts={};
      for (const currency of ['CAD','USD']) {
        await q(`INSERT INTO public.program_plan_prices(plan_code,market_code,country_code,currency,amount_cents,merchant_route,checkout_state,metadata)
          SELECT $1,market_code,country_code,currency,$2,route_key,'sandbox_ready',$3 FROM public.payment_merchant_routes WHERE currency=$4
          ON CONFLICT(plan_code,market_code,currency) DO UPDATE SET amount_cents=excluded.amount_cents,
            metadata=excluded.metadata,checkout_state=excluded.checkout_state`,
          [code,cents,{nmi_billing_interval_months:months},currency]);
        contracts[currency]=await value(`INSERT INTO public.agreement_templates(agreement_key,name,version,content_text,
          content_hash,status,audience,document_type,merge_schema,published_by,published_at)
          VALUES($1,'Local terms','TEST','TEST {{client_name}} every {{billing_interval_months}} month(s).',
            'computed','published','client','client_contract','{"required":["client_name","billing_interval_months"]}',$2,now())
          RETURNING id`,[randomUUID(),owner]);
        await q(`INSERT INTO public.program_agreement_requirements(program_code,agreement_template_id,required,active,
          billing_choice,currency,plan_code,billing_interval_months)
          VALUES ('holistic-foundations',$1,true,true,'monthly',$2,$3,$4)`,[contracts[currency],currency,code,months]);
      }
      for (const currency of ['CAD','USD']) await t.test(currency+' '+suffix,async()=>{
        await q('SAVEPOINT scenario');
        try {
          const member=randomUUID(), id=contracts[currency], ca=currency==='CAD';
          await q('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,$2,now())',[member,member+'@example.invalid']);
          const contact=await value('SELECT contact_id FROM public.profiles WHERE user_id=$1',[member]);
          await q("UPDATE public.contacts SET country=$2,state=$3,first_name='TEST',last_name='Adult' WHERE id=$1",
            [contact,ca?'CA':'US',ca?'ON':'NY']);
          const save=()=>actor(owner,'SELECT public.save_production_client_plan_intent($1,$2)',[contact,code]);
          const state=await save();
          assert.equal(state.agreement_mapping_ready,true);
          assert.deepEqual(state.agreement_template_ids,[id]);
          assert.equal((await save()).activation_id,state.activation_id);
          const resolve=(prior={},patch={})=>value(`SELECT private.enrollment_template_ids(
              jsonb_populate_record(a,$2::jsonb),$3::jsonb)
            FROM public.journey_enrollment_activations a WHERE a.id=$1`,
            [state.activation_id,patch,{agreement_mapping_ready:true,...prior}]);
          assert.deepEqual(await resolve({offer_billing_interval_months:months,billing_interval_months:months}),[id]);
          for(const conflict of [{offer_billing_interval_months:2},{billing_interval_months:2},{agreement_mapping_ready:false}])
            assert.deepEqual(await resolve(conflict),[]);
          for(const conflict of [{market_code:ca?'US':'CA'},{amount_cents:8900},{metadata:{}},
            {metadata:{enrollment_plan:{billing_interval_months:'invalid'}}}])
            assert.deepEqual(await resolve({},conflict),[]);
          await q('SAVEPOINT legacy');
          await q('UPDATE public.program_agreement_requirements SET billing_interval_months=NULL WHERE agreement_template_id=$1',[id]);
          assert.deepEqual(await resolve(),[id]);
          await q('ROLLBACK TO SAVEPOINT legacy');
          const assign=(uid,template)=>actor(uid,'SELECT public.assign_enrollment_agreement($1,$2,$3,false)',
            [contact,template,{client_name:'TEST Adult',billing_interval_months:months}]);
          await assert.rejects(assign(member,id),{code:'42501'});
          await assert.rejects(assign(owner,contracts[ca?'USD':'CAD']),/mapping required/i);
          await q('SAVEPOINT held');
          await q("UPDATE public.app_runtime_config SET config_value='{}' WHERE config_key='production_client_agreement_publication'");
          assert.deepEqual(await resolve(),[]);
          await assert.rejects(assign(owner,id),/publication is held/i);
          await q('ROLLBACK TO SAVEPOINT held');
          const agreement=await assign(owner,id);
          const view=await actor(member,'SELECT public.my_onboarding_context()');
          assert.equal(view.agreements.length,1);
          assert.equal(view.full_access,false);
          assert.ok(await actor(member,'SELECT public.sign_client_agreement_atomic($1,$2,$3)',
            [agreement,JSON.stringify([{signer_role:'primary_client',signer_name:'TEST Adult'}]),view.agreements[0].content_hash]));
          assert.equal(await actor(member,'SELECT public.member_paid_access_allowed()'),false);
        } finally {await q('ROLLBACK TO SAVEPOINT scenario');}
      });
    }
  } finally {await q('ROLLBACK');await db.end();}
});
