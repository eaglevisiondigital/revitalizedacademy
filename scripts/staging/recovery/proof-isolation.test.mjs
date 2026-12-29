import '../managed-setup/offline.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {hash, randomBytes, randomUUID} from 'node:crypto';
import {base, site, operations} from './authority.mjs';
import {offlineReader} from './check/offline-policy.mjs';
import {alias} from './mail.mjs';
import {reviewHandler} from './server.mjs';

const normal=Object.freeze({head:'a'.repeat(40),deploy:'b'.repeat(24)});
const build=Object.freeze({...normal,proofRun:randomUUID()});
const context={site:{id:site},deploy:{id:build.deploy,context:'deploy-preview',published:false}};
const operator=randomBytes(32).toString('hex');
const digest=hash('sha256',operator);
const settings=Object.freeze({
  RVA_RECOVERY456_DISPOSABLE_RUN:build.proofRun, RVA_RECOVERY456_PROOF_DIGEST:digest,
  RVA_RECOVERY456_STOP:'false', RVA_RECOVERY456_POLICY_READER:offlineReader,
  RVA_BILLING_PREVIEW_SUPABASE_URL:base, RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY:'offline-anon',
  RVA_PAYMENT_GATEWAY:'nmi', RVA_PAYMENTS_MODE:'sandbox', RVA_PAYMENTS_ENABLED:'true',
  RVA_PAYMENTS_PREVIEW_ORIGINS:alias,
});

// Check all tripwires outside the handler. A caught transport exception or an
// attempted lookup of service, payment or mail settings must fail these cases.
async function local({stamp=build,ctx=context,values={},op='proof',url=alias+'/api/recovery/'+op,
  method='POST',body='{}',headers={},auth='Bearer '+operator}={}) {
  const reads=[],effects=[];
  const config={...settings,...values};
  const env={get(k){reads.push(k);return config[k];}};
  const trip=name=>()=>{effects.push(name);throw Error('Unexpected offline operation');};
  const handler=reviewHandler({build:stamp,transport:trip('transport'),providerFactory:trip('provider')});
  const request=new Request(url,{method,headers:{
    'content-type':'application/json',...(auth&&{authorization:auth}),...headers,
  },body:method==='GET'?undefined:body});
  const response=await handler(request,ctx,env);
  assert.deepEqual(effects,[],op);
  assert.deepEqual(reads.filter(k=>!Object.hasOwn(settings,k)),[],op);
  assert.match(response.headers.get('cache-control'),/no-store/);
  const result=await response.json();
  if(op==='ready' && response.ok) return assert.deepEqual(result,{ready:true});
  assert.ok(response.status>=400,op);
  assert.equal(typeof result.code,'string');
  const serialized=JSON.stringify(result);
  for(const pin of [operator,digest,offlineReader]) assert.ok(!serialized.includes(pin));
}

test('proof ordinary stamps and mismatched disposable runs cannot opt in at runtime',async()=>{
  await local({stamp:normal});
  for(const id of ['6b3109c2b5f99f7342634087','6b312f28a4105f674435abd3','6b31437af0ac577e72b4f60c','6b31568fe07c6a56efb02878','6b315ec0501ce6c2482a774b','6b316854f3d2796f4f1f31f3'])
    await local({stamp:{...build,deploy:id},ctx:{...context,deploy:{...context.deploy,id}}});
  await local({stamp:null});
  await local({stamp:{...build,proofRun:randomUUID()}});
  for(const proofRun of [null,'','other','00000000-0000-0000-0000-000000000000'])
    await local({stamp:{...build,proofRun},values:{RVA_RECOVERY456_DISPOSABLE_RUN:proofRun}});
  for(const run of [undefined,'',randomUUID()]) await local({values:{RVA_RECOVERY456_DISPOSABLE_RUN:run}});
});

test('proof requires the exact unpublished #456 alias, site, context and stamped build',async()=>{
  for(const deploy of [{id:'c'.repeat(24)},{published:true},{context:'production'},{context:'branch-deploy'}])
    await local({ctx:{...context,deploy:{...context.deploy,...deploy}}});
  await local({ctx:{...context,site:{id:randomUUID()}}});
  await local({stamp:{...build,head:'a'.repeat(39)}});
  for(const host of [alias.replace('456','457'),alias.replace('456','350'),
    'https://'+normal.deploy+'--revitalizedacademy.netlify.app','https://elsewhere.invalid'])
    await local({url:host+'/api/recovery/proof'});
});

test('proof requires an independently pinned operator before the first authority read',async()=>{
  for(const auth of [null,'Bearer offline.member.session','Bearer '+randomBytes(32).toString('hex'),
    'Bearer '+operator.slice(1),'Bearer '+operator+'0','Basic '+operator,'Bearer  '+operator])
    await local({auth});
  for(const pin of [undefined,'','bad',hash('sha256','synthetic-other')])
    await local({values:{RVA_RECOVERY456_PROOF_DIGEST:pin}});
});

test('proof rejects browser context, method changes and client-supplied scope or actions locally',async()=>{
  for(const headers of [{origin:alias},{origin:'null'},{cookie:'synthetic=1'},{'content-type':'text/plain'}])
    await local({headers});
  for(const method of ['GET','PUT','DELETE']) await local({method});
  await local({url:alias+'/api/recovery/proof?op=status'});
  for(const body of ['[]','null','{','{"op":"identity"}','{"allow":{"proof":true}}',
    '{"revision":1}','{"stop":true}','{"actor":null}','{"deploy":"other"}'])
    await local({body});
});

test('proof fails locally without the isolated reader, trusted sandbox or open local stop',async()=>{
  for(const [name,value] of [
    ['RVA_RECOVERY456_STOP',undefined],['RVA_RECOVERY456_STOP','true'],
    ['RVA_RECOVERY456_POLICY_READER',undefined],['RVA_RECOVERY456_POLICY_READER','malformed'],
    ['RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY',offlineReader],['RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY',undefined],
    ['RVA_BILLING_PREVIEW_SUPABASE_URL','https://wrong.invalid'],['RVA_PAYMENTS_MODE','live'],
    ['RVA_PAYMENTS_ENABLED','false'],['RVA_PAYMENT_GATEWAY','other'],['RVA_PAYMENTS_PREVIEW_ORIGINS',''],
  ]) await local({values:{[name]:value}});
});

test('proof disposable stamps cannot reach billing, identity, member access, worker or delivery operations',async()=>{
  for(const op of operations) {
    if(op==='proof') continue;
    const machine=['identity','deliver','webhook','tick'].includes(op);
    const auth=['identity','deliver'].includes(op)?'Bearer '+operator:
      machine||op==='login'?null:'Bearer offline.member.session';
    await local({op,headers:machine?{}:{origin:alias},auth});
  }
});

test('proof readiness provides at most liveness and cannot serve as proof',async()=>{
  await local({op:'ready',headers:{origin:alias},auth:null});
  await local({op:'ready',headers:{origin:alias},auth:null,values:{RVA_RECOVERY456_POLICY_READER:undefined}});
});

test('proof zero build identifiers are refused before a reader or provider call',async()=>{
  const id='0'.repeat(24);
  await local({stamp:{...build,head:'0'.repeat(40)}});
  await local({stamp:{...build,deploy:id},ctx:{...context,deploy:{...context.deploy,id}}});
});

for(const [condition,input] of [
  ['a byte order mark',{body:'\ufeff{}'}],
  ['a short declared length',{headers:{'content-length':'1'}}],
  ['a long declared length',{headers:{'content-length':'3'}}],
  ['a noncanonical declared length',{headers:{'content-length':'2e0'}}],
  ['conflicting transfer framing',{headers:{'content-length':'2','transfer-encoding':'chunked'}}],
  ['a partial body',{headers:{'content-range':'bytes 0-1/4'}}],
  ['an unsupported content coding',{headers:{'content-encoding':'gzip'}}],
  ['a fragment',{url:alias+'/api/recovery/proof#status'}],
  ['an empty query',{url:alias+'/api/recovery/proof?'}],
]){
  test('proof malformed request with '+condition+' never reaches the reader',async()=>{
    await local(input);
  });
}

test('proof the accepted ordinary preview denies even with a matching context and exercise',async()=>{
  const id='6b319740d8de4a1e26d4bb0f';
  await local({stamp:{...build,deploy:id},ctx:{...context,deploy:{...context.deploy,id}}});
});

test('proof a disposable stamp with an additional or inherited identity denies locally',async()=>{
  await local({stamp:{...build,review:457}});
  await local({stamp:Object.assign(Object.create(normal),{proofRun:build.proofRun})});
});

test('proof ordinary d84fb54 never reaches a reader',async()=>{
  const id='6b31a13b4dac0443f0d2913b';
  await local({stamp:{...build,deploy:id},ctx:{...context,deploy:{...context.deploy,id}}});
});

for(const [name,value] of [
  ['range','bytes=0-1'],['if-range','"prior"'],['if-none-match','*'],['if-match','"old"'],
  ['if-modified-since','Mon, 01 Jan 2001 00:00:00 GMT'],['if-unmodified-since','invalid'],
  ['trailer','Content-Length'],['x-http-method-override','GET'],['x-method-override','PATCH'],
  ['content-type','application/json;\u00a0charset=utf-8'],
]){
  test('proof a parameter-free request rejects ambiguous '+name+' before transport',async()=>{
    await local({headers:{[name]:value}});
  });
}
