const {Client}=require('pg');
const {test}=require('node:test');
const {randomUUID}=require('node:crypto');
const assert=require('node:assert/strict');
const {existsSync}=require('node:fs');
const {resolve}=require('node:path');
const {browser}=require('./foundations-browser.cjs');

// Select the expected behavior by the release sources, never by whether
// a test helper loads. A missing or broken helper must fail a complete build.
const missing=[
  'scripts/billing/foundations-markets.sql',
  'scripts/billing/foundations-renewals.sql',
  'supabase/migrations/20270101144104_enrollment_agreement_financial_terms.sql',
].filter(file=>!existsSync(resolve(__dirname,'../..',file)));
const title=missing.length?'Verified Foundations signup stays closed without '+missing.join(', '):
  'Verified primary Foundations self-service from a new account through active access';
test(title,async t=>{
  const db=new Client();
  await db.connect();
  try{
    if(missing.length)return await require('./foundations-signup-held.cjs')(t,db,browser);
    const {plans,setup,hash}=require('./foundations-fixture.cjs');
    const {approvedSignup}=require('./foundations-approval-fixture.cjs');
    const {q,value,actor,service,issuer}=await setup(db);
    await approvedSignup(q,issuer);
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
      await isolated(currency+' '+suffix+' verified signup → agreement → signed checkout → one payment → active → one queued welcome',async()=>{
        const country=currency==='CAD'?'CA':'US';
        const code='holistic_foundations_'+suffix;
        const {payer,email,id,sign:signInPage,pay,close}=await browser({q,actor,service,code,country,currency,cents,months});
        t.after(close);
        assert.equal(await start(payer,code,country,country==='CA'?'ON':'NY'),id);
        await q('SET CONSTRAINTS ALL IMMEDIATE');
        assert.equal(await value('SELECT count(*)::int FROM public.journey_enrollment_activations'),1);
        const status=()=>actor(payer,'SELECT public.my_onboarding_context()');
        // One payer per savepoint. Keep misaddressed and duplicate welcomes in
        // the result so a bad recipient cannot hide behind a query filter.
        const welcomes=async()=> (await q(`SELECT n.id AS notice,d.id AS job,
            d.user_id=$1 AND n.user_id=$1 AND d.recipient=$2 AND EXISTS (
              SELECT FROM auth.users u WHERE u.id=$1 AND u.email=d.recipient AND u.email_confirmed_at IS NOT NULL
            ) AS verified_payer,
            n.source_type='membership' AND EXISTS (
              SELECT FROM public.client_access a JOIN public.client_memberships m ON m.id=a.membership_id
              WHERE a.user_id=$1 AND a.contact_id=n.contact_id AND d.contact_id=a.contact_id
                AND m.id=n.source_id AND m.activation_id=$3 AND a.status='active' AND m.status='active'
            ) AS active_membership,
            d.status='queued' AND d.scheduled_for<=now() AND d.block_reason IS NULL
              AND d.attempt_count=0 AND d.sent_at IS NULL AND d.provider_message_id IS NULL AS queued
          FROM public.member_notifications n LEFT JOIN public.notification_delivery_jobs d
            ON d.notification_id=n.id AND d.channel='email'
          WHERE n.notification_type='account_active'`,[payer,email,id])).rows;
        const before=await status();
        assert.equal(before.full_access,false);
        assert.deepEqual(await welcomes(),[],'no welcome before signature');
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
        assert.deepEqual(await welcomes(),[],'no welcome before payment');
        const first=await pay(welcomes);
        assert.equal(first.length,1);
        assert.equal(first[0].verified_payer,true);
        assert.equal(first[0].active_membership,true);
        assert.equal(first[0].queued,true);
        assert.deepEqual(await welcomes(),first,'payment replay retains the same welcome and email job');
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
    await isolated('a partial checkout, market, renewal or agreement deployment cannot start signup',async()=>{
      const {payer}=await user();
      // Recreate prior behavior without copying any checkout or billing implementation.
      const oldRoutine=async(signature,part,original)=>{
        const installed=await value('SELECT pg_get_functiondef(to_regprocedure($1))',[signature]);
        assert.ok(installed.includes(part),signature);
        return installed.replace(part,original);
      };
      for(const [dependency,change] of [
        ['checkout','ALTER FUNCTION public.foundations_checkout(uuid,uuid,text,text,text[]) RENAME TO unavailable_for_signup'],
        ['market',await oldRoutine('private.nmi_checkout_link_command(text,jsonb)',
          "request.currency IN ('CAD','USD')","request.currency='CAD'")],
        ['scheduler',await oldRoutine('private.nmi_enrollment_recurring_outcome()',
          '(installment.number-anchor_number)*request.billing_interval_months','installment.number-anchor_number')],
        ['renderer','ALTER FUNCTION private.enrollment_contract_values(public.journey_enrollment_activations,jsonb) RENAME TO unavailable_for_signup'],
      ]){
        await q('SAVEPOINT incomplete');
        try{
          await q(change);
          await assert.rejects(start(payer,code,'US','NY'),{
            code:'55000',message:'Foundations enrollment is not available yet.',
          },dependency);
          assert.equal(await value('SELECT count(*)::int FROM public.journey_enrollment_activations'),0);
          assert.equal(await value('SELECT count(*)::int FROM public.client_agreements'),0);
          assert.equal(await value('SELECT count(*)::int FROM private.payment_requests'),0);
        }finally{await q('ROLLBACK TO incomplete');}
      }
    });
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
