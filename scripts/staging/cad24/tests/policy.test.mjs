import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkContext,missingEvidence,exampleIntent,items,target} from '../policy.mjs';
import {createExample,checkNotice,voidExample} from '../preview/invoice.mjs';
import {catalog} from '../preview/terms.mjs';
const args=['a'.repeat(40),'b'.repeat(24),'deploy-preview','999','codex/rva-cad24-1373228-preview-20261229','ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'];
const ctx=checkContext(args);
for(let i=0;i<6;i++)test('wrong context field '+i+' fails',()=>assert.throws(()=>checkContext(args.with(i,'production'))));
const now=100000;
const status={kind:'status',merchant:'1373228',testEnabled:true,at:now,binding:ctx.deploy};
const input={status,profile:{...status,kind:'profile',processor:'elavonemv',instance:'8520429',currency:'CAD',active:true},
  route:{project:'nqijwrtgnivvkocwqkmh',ledger:'sandbox',name:'CA_NMI',paymentEnabled:true,cadVerified:true,currency:'CAD'},
  identity:{...ctx,merchant:'1373228',dedicated:true,fieldsVerified:true,webhookVerified:true}};
test('consistent fixture can pass comparison but cannot authorize a transaction',()=>{
  assert.deepEqual(missingEvidence(input,ctx,now),[]);
  assert.ok(missingEvidence(undefined,ctx,now).length>0);
  assert.equal(exampleIntent('R17'),null);
});
for(const [k,obj] of Object.entries(input))for(const key of Object.keys(obj)){
  test(k+' requires '+key,()=>{
    for(const v of [undefined,null,false,'other',0]){
      const alternate=structuredClone(input);
      alternate[k][key]=v;
      assert.ok(missingEvidence(alternate,ctx,now).length);
    }
  });
}
for(const kind of ['status','profile'])test(kind+' must be fresh and cannot be future dated',()=>{
  for(const at of [now+1,now-30001])assert.ok(missingEvidence({...input,[kind]:{...input[kind],at}},ctx,now).length);
});
test('isolated CAD disabled always blocks despite positive gateway reports',()=>{
  const route={...input.route,cadVerified:false,paymentEnabled:false};
  assert.deepEqual(missingEvidence({...input,route},ctx,now),['isolated CAD route']);
});
test('exact scope only',()=>{
  const all=['H','R'].flatMap(k=>Array.from({length:k==='H'?11:30},(_,i)=>k+(i+1)));
  const out='H3 H5 H7 H10 R2 R11 R14 R15 R17 R18 R19 R20 R21 R24 R25 R26 R30'.split(' ');
  assert.deepEqual(items,all.filter(id=>!out.includes(id)));
  for(const id of out)assert.equal(exampleIntent(id),null);
});
for(const plan of catalog)test(plan.id+' fixed TEST intent and original cadence',()=>{
  const intent=exampleIntent(plan.id);
  assert.ok(Object.isFrozen(intent));assert.equal(intent.merchant,'1373228');
  assert.equal(intent.ledger,'sandbox');assert.equal(intent.test_mode,'enabled');
  assert.equal(intent.currency,'CAD');assert.equal(intent.processor,'elavonemv');assert.equal(intent.instance,'8520429');
  assert.equal(intent.firstCents,plan.cents);assert.equal(intent.months,plan.months);
});
for(const p of catalog)test('H4 '+p.id+' only current prices can issue one sample draft',()=>{
  const session=createExample(p.id);
  if(p.legacy)return assert.equal(session,null);
  const i=session.issue();assert.equal(i.cents,p.cents);assert.equal(i.balance,p.cents);
  assert.equal(session.issue(),null);
  const event={order:'example-1',transaction:'sample-sale',cents:i.cents,currency:'CAD',test:true,verified:true,action:'sale'};
  assert.equal(checkNotice(i,event).balance,0);
  for(const k of Object.keys(event))assert.equal(checkNotice(i,{...event,[k]:null}),null);
  assert.equal(checkNotice({...i,balance:0},event),null);
});
test('H8 only distinct unsettled TEST fixture, full void and zero net',()=>{
  const sale={id:'example-void-only',test:true,cents:300,currency:'CAD',protected:false,state:'unsettled'};
  assert.equal(exampleIntent('H8').firstCents,300);
  const result=voidExample(sale);assert.equal(result.net,0);assert.equal(result.reversal,-300);
  for(const k of Object.keys(sale))assert.equal(voidExample({...sale,[k]:null}),null);
  for(const change of [{protected:true},{state:'settled'},{test:false},{cents:9900}])assert.equal(voidExample({...sale,...change}),null);
  assert.equal(voidExample(result),null);
});
