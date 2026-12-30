import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import run from './functions/foundations-471.mjs';
import {stamp,css} from './functions/_private/generated.mjs';
import {route} from './issuer.mjs';
import {sample} from './sample.mjs';
import {assess} from './product.mjs';

const site={id:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'};
const deploy={id:stamp.deploy,context:'deploy-preview',published:false};
const origin='https://'+stamp.deploy+'--revitalizedacademy.netlify.app';
const start=origin+'/foundations-test/';
const req=(url,cookie,body,from=origin)=>new Request(url,{headers:{origin:from,cookie:cookie||'',
  'content-type':'application/x-www-form-urlencoded'},method:body?'POST':'GET',body});
const open=async()=>{
  const response=await run(req(start+'start'),{site,deploy});
  assert.equal(response.status,200);
  const cookie=response.headers.get('set-cookie');
  assert.match(cookie,/Secure; HttpOnly; SameSite=Strict/);
  return cookie.split(';')[0];
};
const request=async(url,cookie,body)=>run(req(url,cookie,body),{site,deploy});
for(const [i,amount] of [99,267,474,828].entries()){
 const plan='plan='+(i+1);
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
  assert.equal((await route(stamp,css)(req(url,c),{site,deploy},Date.now()+7200001)).status,422);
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
 assert.equal((await run(req(start+'enroll',c,'plan=1','https://example.invalid'),{site,deploy})).status,422);
});
for(const [group,k,v] of [['terms','signed',false],['terms','satisfied',false],['payer','verified',false],
 ['payer','claimed',false],['enrollment','eligible',false],['enrollment','historyComplete',false],
 ['hold','payment_enabled',true],['hold','canadian_currency_verified',true],['hold','enrollmentHeld',false]]){
 test('Hold when '+group+'.'+k+' changes',()=>{
  const r=structuredClone(sample(1,100));r[group][k]=v;assert.equal(assess(r,110),null);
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
