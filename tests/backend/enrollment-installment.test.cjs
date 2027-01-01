'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {db,first,scenario,intensive,coaching,offers,seed,asUser,fixture,action,access,sign}=require('./enrollment-scenarios.cjs');

test('A staff access grant does not reprice the monthly installment as the whole minimum',()=>scenario(async()=>{
  const offer=offers[1];
  await seed(offer,'CA','CAD');
  const f=await fixture(offer[0],'CA',true);
  await action(f,'access',{grant:true,expected_revision:0});
  const state=await asUser(f.staff_id,'SELECT public.production_client_enrollment_state($1)',[f.contact_id]);
  assert.equal(state.amount_cents,9900);
  assert.equal(state.total_cents,29700);
  assert.equal(state.initial_due_cents,9900);
  await sign(f);
  await action(f,'credit',{amount_cents:9900});
  const paid=await asUser(f.staff_id,'SELECT public.production_client_enrollment_state($1)',[f.contact_id]);
  assert.equal(paid.amount_cents,9900);
  assert.equal(paid.payment_summary.balance_cents,19800);
  await action(f,'terms',{program_code:'holistic-foundations',total_cents:9900,schedule:[]});
  const modified=await asUser(f.staff_id,'SELECT public.production_client_enrollment_state($1)',[f.contact_id]);
  assert.equal(modified.total_cents,9900);
  assert.equal(modified.payment_summary.balance_cents,0);
}));
