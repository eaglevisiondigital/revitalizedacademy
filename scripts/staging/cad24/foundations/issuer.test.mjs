import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {randomUUID} from 'node:crypto';
import {stamp,css} from './functions/_private/generated.mjs';
import {route} from './functions/_private/issuer.mjs';
import {sample,applicant} from './sample.mjs';
import {assess} from './product.mjs';

const site={id:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'};
const deploy={id:stamp.deploy,context:'deploy-preview',published:false};
const origin='https://'+stamp.deploy+'--revitalizedacademy.netlify.app';
const start=origin+'/foundations-test/';
const req=(url,cookie,body,from=origin)=>new Request(url,{headers:{origin:from,cookie:cookie||'',
  'content-type':'application/x-www-form-urlencoded'},method:body?'POST':'GET',body});
const apply=n=>new URLSearchParams({...applicant,plan:String(n)}).toString();
function store(){
  const entries=new Map();
  const load=async k=>structuredClone(entries.get(k)??null);
  const create=async (k,r)=>{
    if(entries.has(k))return {modified:false};
    entries.set(k,structuredClone(r));
    return {modified:true};
  };
  return {entries,load,create};
}
const db=store();
const invoke=(r,ctx,now=Date.now(),io=db)=>{
  const checkout=r.url.includes('/checkout/');
  const handle=route(stamp,css,checkout?'checkout':'enroll',()=>checkout?{load:io.load}:io);
  return handle(r,ctx,now);
};
const run=(r,ctx)=>invoke(r,ctx);
const open=async()=>{
  const response=await run(req(start+'start'),{site,deploy});
  assert.equal(response.status,200);
  const cookie=response.headers.get('set-cookie');
  assert.match(cookie,/Secure; HttpOnly; SameSite=Strict/);
  return cookie.split(';')[0];
};
const request=async(url,cookie,body)=>run(req(url,cookie,body),{site,deploy});
for(const [i,amount] of [99,267,474,828].entries()){
 const plan=apply(i+1);
 test('Automatic checkout, reload and held review CAD '+amount,async()=>{
  const cookie=await open();
  const a=await request(start+'enroll',cookie,plan);
  assert.equal(a.status,303);
  const url=a.headers.get('location');
  assert.ok(url.startsWith(start+'checkout/'));
  assert.equal((await request(start+'enroll',cookie,plan)).headers.get('location'),url);
  for(let n=0;n<2;n++){
    const b=await request(url,cookie);
    assert.equal(b.status,200);
    const html=await b.text();
    assert.ok(html.includes('id="total">CA$'+amount+'.00</strong>'));
    assert.doesNotMatch(html,/ checked|<script|<iframe|type="text"/);
    assert.equal(b.headers.get('x-rva-hold'),'payment_enabled=false; canadian_currency_verified=false; enrollmentHeld=true');
  }
  const c=await request(url+'/review',cookie,'payment=yes&recurring=yes');
  assert.equal(c.status,200);
  assert.match(await c.text(),/No money moved/);
 });
 test('Require matching example and both choices CAD '+amount,async()=>{
  const c=await open(),url=(await request(start+'enroll',c,plan)).headers.get('location');
  for(const other of [undefined,await open()])assert.equal((await request(url,other)).status,422);
  for(const input of ['payment=yes','recurring=yes','payment=yes&recurring=no','payment=yes&recurring=yes&amount=0'])
   assert.equal((await request(url+'/review',c,input)).status,422);
  assert.equal((await invoke(req(url,c),{site,deploy},Date.now()+7200001)).status,422);
 });
}
test('No alternate site, alias outside 471, published or mismatched deployment',async()=>{
 for(const patch of [{published:true},{context:'production'},{context:'branch-deploy'},{id:'other'}])
  assert.equal((await run(req(start),{site,deploy:{...deploy,...patch}})).status,404);
 assert.equal((await run(req(start),{site:{id:'elsewhere'},deploy})).status,404);
 assert.equal((await run(req(start.replace(origin,'https://example.invalid')),{site,deploy})).status,404);
 assert.equal((await run(req(start.replace(origin,'https://deploy-preview-471--revitalizedacademy.netlify.app')),{site,deploy})).status,200);
});
test('No arbitrary form, price, or coaching enrollment',async()=>{
 const c=await open();
 for(const body of ['plan=0','plan=5','plan=1&plan=2','plan=coaching','plan=1&amount=99','plan=1&payer=example'])
  assert.equal((await request(start+'enroll',c,body)).status,422);
 assert.equal((await run(req(start+'enroll',c,apply(1),'https://example.invalid'),{site,deploy})).status,422);
});
for(const [group,k,v] of [['terms','signed',false],['terms','satisfied',false],['payer','verified',false],
 ['payer','claimed',false],['enrollment','eligible',false],['enrollment','historyComplete',false],
 ['hold','payment_enabled',true],['hold','canadian_currency_verified',true],['hold','enrollmentHeld',false]]){
 test('Hold when '+group+'.'+k+' changes',()=>{
  const r=structuredClone(sample(1,100,randomUUID()));r.enrollment.eligible=true;
  assert.ok(assess(r,110));r[group][k]=v;assert.equal(assess(r,110),null);
 });
}
test('The explicit preview start and both directory spellings reach the same form',async()=>{
 for(const url of [start+'start',start,start.slice(0,-1)]){
   const page=await request(url);
   assert.equal(page.status,200);
   assert.match(await page.text(),/action="\/foundations-test\/enroll"/);
 }
 assert.equal((await request(start+'extra',await open())).status,404);
});

const exercise=async(n=1)=>{
 const io=store(),cookie=await open(),now=Date.now();
 const post=()=>invoke(req(start+'enroll',cookie,apply(n)),{site,deploy},now,io);
 const response=await post(),url=response.headers.get('location');
 assert.equal(response.status,303);
 const [[key,record]]=io.entries;
 const get=(reader=io,body)=>invoke(req(url+(body?'/review':''),cookie,body),{site,deploy},now,reader);
 return {io,post,get,record,key,url,response,cookie,now};
};
for(const n of [1,2,3,4]){
 test('Saved answers, new reader, retry and independent session '+n,async()=>{
   const {io,post,get,record,key,url,response,cookie}=await exercise(n);
   assert.equal(response.headers.get('x-rva-storage'),'created');
   assert.equal(Object.keys(record.answers).length,13);
   assert.deepEqual(record.answers,{...applicant,holistic_billing_tier:record.enrollment.plan.tier});
   assert.equal(Object.hasOwn(record.enrollment,'eligible'),false);
   assert.equal(record.state,'submitted-on-hold');
   assert.ok(!JSON.stringify(record).includes(cookie.split('=')[1].split('.')[1]));
   const copy=store();copy.entries.set(key,JSON.parse(JSON.stringify(record)));
   const id=record.enrollment.id;
   for(const r of [await get(copy),await get(copy,'payment=yes&recurring=yes')]){
     assert.equal(r.status,200);
     assert.equal(r.headers.get('x-rva-enrollment'),id);
     assert.equal(r.headers.get('x-rva-revision'),response.headers.get('x-rva-revision'));
     assert.ok((await r.text()).includes(id));
   }
   const again=await post();assert.equal(again.headers.get('x-rva-storage'),'reused');
   assert.equal(again.headers.get('location'),url);
   assert.equal(io.entries.size,1);
   const other=await exercise(n);
   assert.notEqual(other.record.enrollment.id,id);
   assert.equal((await get(other.io)).status,422);
 });
 test('No record or interrupted creation cannot open a checkout '+n,async()=>{
   const {get,cookie}=await exercise(n);
   assert.equal((await get(store())).status,422);
   assert.equal((await get(store(),'payment=yes&recurring=yes')).status,422);
   const unavailable=async()=>{throw Error('offline');};
   assert.equal((await get({load:unavailable})).status,503);
   for(const create of [unavailable,async()=>({modified:true}),async()=>({modified:false}),async()=>null]){
     const r=await invoke(req(start+'enroll',cookie,apply(n)),{site,deploy},Date.now(),{create,load:async()=>null});
     assert.equal(r.status,503);
     assert.equal(r.headers.get('location'),null);
   }
 });
 test('Concurrent submits yield one saved application '+n,async()=>{
   const io=store(),cookie=await open(),responses=await Promise.all(Array.from({length:5},()=>
     invoke(req(start+'enroll',cookie,apply(n)),{site,deploy},Date.now(),io)));
   assert.equal(io.entries.size,1);
   assert.ok(responses.every(r=>r.status===303));
   assert.equal(responses.filter(r=>r.headers.get('x-rva-storage')==='created').length,1);
   assert.equal(new Set(responses.map(r=>r.headers.get('location'))).size,1);
 });
}
for(const key of [...Object.keys(applicant),'holistic_billing_tier']){
 test('Reject changed saved answer '+key,async()=>{
   const {record,get}=await exercise();
   record.answers[key]='different';
   assert.equal((await get()).status,422);
 });
}
for(const [field,value] of [['state','activated'],['deploy','other'],['binding','other'],['commit','other'],
  ['submittedAt',0],['enrollment.plan.first',0],['enrollment.eligible',true],['terms.signed',false],
  ['terms.enrollment','elsewhere'],['payer.verified',false],['enrollment.complete',false],['hold.payment_enabled',true],
  ['hold.canadian_currency_verified',true],['hold.enrollmentHeld',false],['enrollment.historyComplete',false]]){
 test('Hold on changed enrollment '+field,async()=>{
   const {record,get}=await exercise();
   const parts=field.split('.'),last=parts.pop();
   parts.reduce((r,k)=>r[k],record)[last]=value;
   assert.equal((await get()).status,422);
   assert.equal((await get(undefined,'payment=yes&recurring=yes')).status,422);
 });
}
test('No writes for altered, omitted, repeated, extra or coaching answers',async()=>{
 const io=store(),cookie=await open();
 for(const invalid of [apply(1).replace('Sample','Other'),apply(1).replace('Holistic','Coaching'),apply(1)+'&plan=3',
   apply(1).replace('age=35&',''),apply(1)+'&amount=123',apply(1).replace('plan=1','plan=7')]){
   assert.equal((await invoke(req(start+'enroll',cookie,invalid),{site,deploy},Date.now(),io)).status,422);
 }
 assert.equal(io.entries.size,0);
});
test('Wrong function or production context cannot access the deployment store',async()=>{
 let calls=0;
 const checkout=route(stamp,css,'checkout',()=>{calls++});
 const register=route(stamp,css,'enroll',()=>{calls++});
 const {cookie,url}=await exercise();
 assert.equal((await checkout(req(start+'enroll',cookie,apply(1)),{site,deploy})).status,404);
 assert.equal((await register(req(url,cookie),{site,deploy})).status,404);
 assert.equal((await checkout(req(url,cookie),{site,deploy:{...deploy,published:true}})).status,404);
 assert.equal((await register(req(start+'enroll',cookie,apply(1)),{site,deploy:{...deploy,context:'production'}})).status,404);
 assert.equal(calls,0);
});
test('The link remains bound to the original submission even after record replacement',async()=>{
 const {record,get}=await exercise();
 const id=randomUUID(),other=sample(1,record.opened,id);
 Object.assign(record,other);
 assert.equal((await get()).status,422);
});
