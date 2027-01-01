const {Client}=require('pg');
const {test}=require('node:test');
const {randomUUID}=require('node:crypto');
const assert=require('node:assert/strict');
const {plans,setup,script,hash}=require('./foundations-fixture.cjs');
const {browser}=require('./foundations-browser.cjs');

test('Verified primary Foundations self-service from a new account through active access',async t=>{
  const db=new Client();
  await db.connect();
  try{
    const {q,value,actor,service,issuer}=await setup(db);
    await q(script('signup'));
    await q(`INSERT INTO private.foundations_offer_approvals(price_id,template_id,template_version,template_hash,
        plan_code,currency,amount_cents,interval_months,minimum_cents,approved_by,authorization_reference)
      SELECT price.id,t.id,t.version,t.content_hash,price.plan_code,price.currency,price.amount_cents,
        req.billing_interval_months,plan.minimum_contract_amount_cents,$1,'Local fixture only'
      FROM public.program_plan_prices price JOIN public.program_product_plans plan ON plan.plan_code=price.plan_code
        JOIN public.program_agreement_requirements req ON private.agreement_requirement_matches_price(req,price.id)
        JOIN public.agreement_templates t ON t.id=req.agreement_template_id`,[issuer]);
    const start=(payer,code,country,region,adult=true,role='authenticated')=>actor(payer,
      'SELECT public.start_my_foundations($1,$2,$3,$4,$5)',[code,country,region,'Local Payer',adult],role);
    const isolated=async(label,run)=>t.test(label,async()=>{
      await q('SAVEPOINT signup');
      try{await run();}finally{await q('ROLLBACK TO SAVEPOINT signup');}
    });
    const user=async()=>{
      const payer=randomUUID(),email=payer+'@example.invalid';
      await q('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,$2,now())',[payer,email]);
      return {payer,email};
    };
    for(const currency of ['CAD','USD'])for(const [suffix,cents,months] of plans)
      await isolated(currency+' '+suffix+' verified signup → agreement → signed checkout → one payment → active',async()=>{
        const country=currency==='CAD'?'CA':'US';
        const code='holistic_foundations_'+suffix;
        const {payer,id,sign:signInPage,pay,close}=await browser({q,actor,service,code,country,currency,cents,months});
        t.after(close);
        assert.equal(await start(payer,code,country,country==='CA'?'ON':'NY'),id);
        await q('SET CONSTRAINTS ALL IMMEDIATE');
        assert.equal(await value('SELECT count(*)::int FROM public.journey_enrollment_activations'),1);
        const status=()=>actor(payer,'SELECT public.my_onboarding_context()');
        const before=await status();
        assert.equal(before.full_access,false);
        assert.equal(before.agreements.length,1);
        assert.equal(before.enrollments.length,1);
        const copy=before.agreements[0];
        assert.equal(copy.status,'sent');
        assert.equal(copy.signer_role,'primary_client');
        assert.ok(copy.content_text.includes('Local Payer'));
        assert.ok(copy.content_text.includes(currency+' '+(cents/100).toFixed(2)));
        assert.ok(copy.content_text.includes('Every '+months+' month'));
        assert.equal(before.enrollments[0].amount_cents,cents);
        const token=hash();
        const issue=()=>service("SELECT public.foundations_checkout($1,$2,$3,'sandbox',$4)",[payer,id,token,[currency]]);
        await assert.rejects(issue(),/plan_not_available/);
        const sign=()=>actor(payer,'SELECT public.sign_client_agreement_atomic($1,$2,$3)',[
          copy.client_agreement_id,JSON.stringify([{signer_name:'Local Payer',signer_role:copy.signer_role}]),copy.content_hash]);
        const signature=await signInPage();
        assert.equal(await sign(),signature);
        assert.equal((await status()).agreements[0].status,'signed');
        assert.equal((await status()).full_access,false);
        await pay();
        const after=await status();
        assert.equal(after.full_access,true);
        assert.equal(after.enrollments[0].requirements_complete,true);
        assert.equal(after.enrollments[0].payment_status,'paid');
        assert.equal(after.enrollments[0].net_paid_cents,cents);
        assert.equal(after.agreements[0].content_hash,copy.content_hash);
        assert.equal(await value('SELECT count(*)::int FROM private.nmi_payment_ledger'),1);
        assert.equal(await value('SELECT count(*)::int FROM public.agreement_acceptances'),1);
        assert.equal(await value("SELECT count(*)::int FROM public.client_memberships WHERE status='active'"),1);
      });
    const code='holistic_foundations_monthly_99';
    for(const [label,change] of Object.entries({
      'unverified':"UPDATE auth.users SET email_confirmed_at=NULL",
      'staff account':"INSERT INTO public.staff_access(user_id) SELECT id FROM auth.users ON CONFLICT DO NOTHING",
      'unreleased legal terms':"UPDATE public.app_runtime_config SET config_value='{}' WHERE config_key='production_client_agreement_publication'",
      'held checkout':'UPDATE private.payment_configuration SET enabled=false',
      'mismatched market':"UPDATE public.contacts SET country='US'",
      'held province':"UPDATE public.contacts SET country='CA',state='QC'",
      'no standing approval':'UPDATE private.foundations_offer_approvals SET revoked_at=now()',
      'unapproved terms':'UPDATE private.foundations_offer_approvals SET amount_cents=amount_cents+1',
      'missing contract':'UPDATE public.program_agreement_requirements SET active=false',
    }))await isolated('refuses '+label,async()=>{
      const {payer}=await user();
      await q(change);
      await assert.rejects(start(payer,code,'CA','ON'));
      assert.equal(await value('SELECT count(*)::int FROM public.journey_enrollment_activations'),0);
    });
    for(const [key,answer] of [['age',17],['enrollment_for','child'],['enrollment_for','spouse']])
      await isolated('refuses saved '+key+' '+answer,async()=>{
        const {payer}=await user();
        const workflow=await value(`INSERT INTO public.workflow_records(contact_id,workflow_type)
          SELECT contact_id,'enrollment' FROM public.profiles WHERE user_id=$1 RETURNING id`,[payer]);
        await q('INSERT INTO public.workflow_answers(workflow_id,question_key,answer) VALUES($1,$2,$3)',[workflow,key,JSON.stringify(answer)]);
        await assert.rejects(start(payer,code,'US','NY'),/Review the existing enrollment/);
      });
    await isolated('rejects anonymous, proxy, invalid, historical and out-of-market requests',async()=>{
      const {payer}=await user();
      await assert.rejects(start(null,code,'CA','ON',true,'anon'),/permission denied/);
      await assert.rejects(start(payer,code,'CA','ON',false));
      await assert.rejects(start(payer,code,'CA','QC'));
      await assert.rejects(start(payer,code,'GB','GB'));
      await assert.rejects(start(payer,'holistic_foundations_monthly_flex','US','NY'));
      assert.equal(await value('SELECT count(*)::int FROM public.journey_enrollment_activations'),0);
    });
    await isolated('does not claim a prior enrollment or change a saved enrollment',async()=>{
      const {payer}=await user();
      const id=await start(payer,code,'US','NY');
      await assert.rejects(start(payer,'holistic_foundations_annual','US','NY'));
      assert.equal(await value('SELECT plan_code FROM public.journey_enrollment_activations WHERE id=$1',[id]),code);
      const {payer:other}=await user();
      assert.equal((await actor(other,'SELECT public.my_onboarding_context()')).agreements.length,0);
      await assert.rejects(start(issuer,code,'CA','ON'));
    });
  }finally{await db.query('ROLLBACK');await db.end();}
});
