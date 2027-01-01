'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {db,first,scenario,intensive,coaching,offers,seed,asUser,fixture,action,access,sign}=require('./enrollment-scenarios.cjs');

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
