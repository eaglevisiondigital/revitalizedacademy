'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {db,first,scenario,intensive,coaching,offers,seed,asUser,fixture,action,access,sign}=require('./enrollment-scenarios.cjs');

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
