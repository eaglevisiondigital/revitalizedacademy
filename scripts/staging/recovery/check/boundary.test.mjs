import test from 'node:test';
import assert from 'node:assert/strict';
import {hash,randomBytes} from 'node:crypto';
import {exercise} from './hosted.mjs';
import {alias} from '../mail.mjs';
const id='a'.repeat(24), origin='https://'+id+'--revitalizedacademy.netlify.app';
const ctx={site:{id:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'},deploy:{id,context:'deploy-preview',published:false}};
const challenge=randomBytes(32).toString('hex');
const spec={deploy:id,member:hash('sha256',challenge),until:Date.now()+300000};
function req(op='login',host=origin,ticket=challenge) {
  return new Request(host+'/api/recovery/exercise-'+op,{method:'POST',body:'{}',headers:{
    Origin:host,'content-type':'application/json','x-review-challenge':ticket}});
}
test('fixture requests are denied outside the exact immutable private review before any database or configuration read',async()=>{
  let reads=0;
  const fail=()=>{reads++;throw Error('unexpected read');};
  const e={get:fail};
  for(const [request,context,s,code] of [
    [req(),ctx,null,404],
    [req(),ctx,{...spec,until:Date.now()-1},404],
    [req(),ctx,{...spec,deploy:'b'.repeat(24)},404],
    [req(),{...ctx,deploy:{...ctx.deploy,published:true}},spec,404],
    [req(),{...ctx,deploy:{...ctx.deploy,context:'production'}},spec,404],
    [req('login',alias),ctx,spec,404],
    [req('login',origin,''),ctx,spec,403],
    [req('status'),ctx,spec,403],
    [req('tick'),ctx,spec,404],
    [req('claim'),ctx,spec,404],
    [req('mail'),ctx,spec,404]
  ]){
    const response=await exercise({spec:s,requestDB:fail})(request,context,e);
    assert.equal(response.status,code);
    assert.deepEqual(await response.json(),{});
  }
  assert.equal(reads,0);
});
test('binding failure prevents fixture identity creation',async()=>{
  const values={RVA_BILLING_PREVIEW_SUPABASE_URL:'https://nqijwrtgnivvkocwqkmh.supabase.co',
    RVA_PAYMENTS_PREVIEW_ORIGINS:alias,RVA_PAYMENTS_MODE:'sandbox',RVA_PAYMENTS_ENABLED:'true',RVA_PAYMENT_GATEWAY:'nmi'};
  let asked=false,selected;
  const response=await exercise({spec,ready:e=>{selected=e.get('RVA_RECOVERY456_CAD_SELECTOR');return 412;},
    requestDB:()=>{asked=true;}})(req(),ctx,{get:k=>values[k]});
  assert.equal(response.status,503);assert.equal(selected,'ccprocessora');assert(!asked);
});
