'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {db,first,scenario,intensive,coaching,offers,seed,asUser,fixture,action,access,sign}=require('./enrollment-scenarios.cjs');

test('Coaching keeps one authoritative collection path after adjustments and replays earlier receipts safely',()=>scenario(async()=>{
  await seed(offers.at(-1),'US','USD');
  const f=await fixture(coaching,'US',false);
  const receipt=nonce=>asUser(f.staff_id,'SELECT public.record_external_enrollment_receipt($1,$2,10000,$3)',
    [f.contact_id,f.activation_id,nonce]);
  const nonce=randomUUID();
  await receipt(nonce);
  const over=await action(f,'receipt',{method:'square',provider:'Square',reference:randomUUID(),
    amount_cents:110000,currency:'USD',fx_rate:1,collected_on:await first('SELECT (current_date-1)::text')});
  assert.equal(over.balance_cents,0);
  await access(f,true);
  const replay=await receipt(nonce);
  assert.equal(replay.payment_summary.balance_cents,0);
  await db.query('SAVEPOINT stale_form');
  await assert.rejects(receipt(randomUUID()),{code:'40001'});
  await db.query('ROLLBACK TO stale_form');
  assert.equal(await first('SELECT count(*)::int FROM private.external_enrollment_receipts WHERE activation_id=$1',[f.activation_id]),1);
}));
