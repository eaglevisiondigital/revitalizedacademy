// Requires the #480 finance journal and the audited early-access extension.
const {Client}=require('pg');
const {test}=require('node:test');
const {randomUUID}=require('node:crypto');
const assert=require('node:assert/strict');
const {plans,setup,hash}=require('./foundations-fixture.cjs');
const {approvedSignup}=require('./foundations-approval-fixture.cjs');
const {browser}=require('./foundations-browser.cjs');

test('Foundations checkout after an explicit early-access grant',async t=>{
  const db=new Client();
  await db.connect();
  try{
    const {q,value,actor,service,issuer}=await setup(db);
    await approvedSignup(q,issuer);
    await q(`INSERT INTO public.staff_role_permissions(role,permission_key,allowed)
      VALUES('owner','membership.access_override',true) ON CONFLICT DO NOTHING`);
    for(const currency of ['CAD','USD'])for(const [suffix,cents,months] of plans)
      await t.test(currency+' '+suffix+' access → sign → pay → normal access',async()=>{
        await q('SAVEPOINT early');
        try{
          const country=currency==='CAD'?'CA':'US',code='holistic_foundations_'+suffix;
          const {payer,id,sign,pay,close}=await browser({q,actor,service,code,country,currency,cents,months});
          t.after(close);
          const contact=await value('SELECT contact_id FROM public.journey_enrollment_activations WHERE id=$1',[id]);
          const action=(kind,payload)=>actor(issuer,'SELECT public.record_enrollment_finance_action($1,$2,$3,$4,$5,$6)',
            [contact,id,kind,'Local verification',payload,randomUUID()]);
          const issue=()=>service("SELECT public.foundations_checkout($1,$2,$3,'sandbox',$4)",[payer,id,hash(),[currency]]);
          const status=()=>actor(payer,'SELECT public.my_onboarding_context()');
          await action('access',{grant:true,expected_revision:0});
          const granted=await status();
          assert.equal(granted.full_access,true);
          assert.equal(granted.enrollments[0].early_access,true);
          assert.equal(granted.enrollments[0].requirements_complete,false);
          assert.equal(granted.enrollments[0].payment_satisfied,false);
          await assert.rejects(issue(),/plan_not_available/);
          await sign();
          assert.equal((await status()).enrollments[0].payment_satisfied,false);
          await q('SAVEPOINT credit');
          await action('credit',{amount_cents:1,expected_revision:1});
          await assert.rejects(issue(),/plan_not_available/);
          await q('ROLLBACK TO SAVEPOINT credit');
          await pay();
          const after=await status();
          assert.equal(after.full_access,true);
          assert.equal(after.enrollments[0].requirements_complete,true);
          assert.equal(after.enrollments[0].net_paid_cents,cents);
          assert.equal(await value('SELECT count(*)::int FROM private.nmi_payment_ledger'),1);
          assert.equal(await value('SELECT count(*)::int FROM private.enrollment_early_access WHERE ended_at IS NOT NULL'),1);
          await assert.rejects(issue(),/plan_not_available/);
          await q('SET CONSTRAINTS ALL IMMEDIATE');
        }finally{await q('ROLLBACK TO SAVEPOINT early');}
      });
  }finally{await db.query('ROLLBACK');await db.end();}
});
