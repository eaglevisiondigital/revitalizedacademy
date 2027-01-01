'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {randomUUID}=require('node:crypto');
const {db,first,scenario,intensive,coaching,offers,seed,asUser,fixture,action,access,sign}=require('./enrollment-scenarios.cjs');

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
for(const [country,currency] of [['US','USD'],['CA','CAD']]){
  test('Account reads the '+currency+' signing approval before the simulated refund and clears it afterward',()=>scenario(async()=>{
    await db.query(readFileSync('supabase/tests/intensive/signing.sql','utf8'));
    // Extend only the temporary test assertion. The original assertions and
    // product functions run unchanged, including duplicate outcome checks.
    await db.query(`ALTER FUNCTION pg_temp.assert_signing_access(jsonb,boolean) RENAME TO assert_access_before_billing;
      CREATE FUNCTION pg_temp.assert_signing_access(f jsonb,expected boolean)
      RETURNS void LANGUAGE plpgsql AS $$
      DECLARE current_balance jsonb; currency_code text;
      BEGIN
        PERFORM pg_temp.assert_access_before_billing(f,expected);
        SELECT currency INTO STRICT currency_code FROM public.journey_enrollment_activations
          WHERE id=(f->>'activation_id')::uuid;
        PERFORM pg_temp.as_test_user((f->>'member_id')::uuid,f->>'email');
        SET LOCAL ROLE authenticated;
        SELECT public.my_enrollment_balance() INTO current_balance;
        RESET ROLE;
        PERFORM pg_temp.as_test_user(NULL,NULL);
        IF (expected AND (current_balance->>'currency' IS DISTINCT FROM currency_code
             OR current_balance->>'credited_cents' IS DISTINCT FROM '1000000'
             OR current_balance->>'balance_cents' IS DISTINCT FROM '2000000'))
           OR (NOT expected AND coalesce((current_balance->>'credited_cents')::bigint,0)<>0)
          THEN RAISE EXCEPTION 'Member billing and signing ledger disagree'; END IF;
      END $$;`);
    const f=await fixture(intensive,country,false);
    const result=await first('SELECT pg_temp.prove_signing($1)',[f]);
    assert.equal(result.full_access_after,true);
    assert.equal(result.refund_gated,true);
  }));
  for(const offer of offers)test(offer[0]+' '+currency+' account and onboarding balances agree after an external payment and reversal',()=>scenario(async()=>{
    await seed(offer,country,currency);
    const [plan,,due,total]=offer;
    const f=await fixture(plan,country,false);
    await action(f,'receipt',{method:'square',provider:'Square',reference:randomUUID(),
      amount_cents:due,currency,fx_rate:1,collected_on:await first('SELECT (current_date-1)::text')});
    const verify=async expected=>{
      const context=await asUser(f.member_id,'SELECT public.my_onboarding_context()');
      const billing=await asUser(f.member_id,'SELECT public.my_enrollment_balance()');
      assert.deepEqual(billing,context.enrollments[0].payment_summary);
      assert.equal(billing.square_cents,expected);
      assert.equal(billing.balance_cents,total-expected);
    };
    await verify(due);
    await action(f,'credit',{amount_cents:-due});
    await verify(0);
  }));
}
