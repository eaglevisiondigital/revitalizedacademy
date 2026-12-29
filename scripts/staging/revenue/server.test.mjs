import test from 'node:test';
import assert from 'node:assert/strict';
import {hash,randomBytes} from 'node:crypto';
import {handle,present} from './server.mjs';
import oracle from './oracle.cjs';
const origin='https://deploy-preview-912--revitalizedacademy.netlify.app';
const base='https://nqijwrtgnivvkocwqkmh.supabase.co';
const ctx={site:{id:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'},deploy:{id:'1'.repeat(24),context:'deploy-preview',published:false}};
const email='case@revenue-test.invalid',password=randomBytes(32).toString('hex');
const identity={deploy:ctx.deploy.id,review:'912',until:Date.now()+60000,users:[{email,digest:hash('sha256',password),subject:'test'}]};
const env={get:k=>({RVA_BILLING_PREVIEW_SUPABASE_URL:base,RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY:'test-only'})[k]};
const day={period:'day',date:'2026-12-26'};
const token='b'.repeat(64);
function send(op,body={},auth='',options={}){
  const host=options.host||origin;
  const req=new Request(host+'/api/revenue/'+op,{method:'POST',headers:{Origin:options.origin||host,'Content-Type':'application/json',
    ...(auth?{Authorization:'Bearer '+auth}:{})},body:JSON.stringify(body)});
  return handle(req,options.ctx||ctx,options.env||env,options.identity||identity,options.io||(()=>{throw Error('Offline');}));
}
test('private TEST scope, no alternate preview, site, publication, origin or session',async()=>{
  let calls=0;
  for(const [extra,status] of [
    [{host:origin.replace('912','350')},404],[{origin:'https://other.invalid'},403],
    [{ctx:{...ctx,deploy:{...ctx.deploy,published:true}}},404],
    [{ctx:{...ctx,deploy:{...ctx.deploy,context:'production'}}},404],
    [{ctx:{...ctx,site:{id:'x'}}},404],[{env:{get:()=>''}},503],
    [{identity:{...identity,deploy:'2'.repeat(24)}},404],[{identity:{...identity,until:0}},401]
  ])assert.equal((await send('login',{email,password},'',{...extra,io:()=>{calls++;}})).status,status);
  assert.equal(calls,0);
  assert.equal((await send('report',day)).status,401);
  assert.equal((await send('login',{email,password:token})).status,401);
  assert.equal((await send('login',{email,password,role:'owner'})).status,401);
  for(const x of [{...day,subject:'a'},{...day,contacts:[1]},{...day,period:'year'},{...day,date:'2026-02-29'}])
    assert.equal((await send('report',x,token)).status,400);
});
test('opaque scoped session, no disclosure and prior authorization checked at each request',async()=>{
  const requests=[];
  const io=async (url,params)=>{
    assert.equal(url,base+'/rest/v1/rpc/rva_revenue26');
    assert.equal(params.redirect,'error');
    const q=JSON.parse(params.body);requests.push(q);
    return Response.json(q.p_op==='report'?oracle('staff',q.p_period):{ok:true});
  };
  const first=await send('login',{email,password},'',{io});
  const {token:session}=await first.json();
  assert.match(session,/^[a-f0-9]{64}$/);
  assert.equal(requests[0].p_subject,'test');
  assert.equal(requests[0].p_digest,hash('sha256',session));
  const report=await send('report',day,session,{io});
  assert.match(report.headers.get('cache-control'),/no-store/);
  assert.deepEqual(await report.json(),oracle('staff','day'));
  assert.equal((await send('logout',{},session,{io})).status,200);
  assert.equal(requests.length,3);
  assert.equal(requests[1].p_subject,undefined);
  for(const s of [session,email,password])assert(!JSON.stringify(requests).includes(s));
  assert.equal((await send('report',day,session,{io:async()=>Response.json(null)})).status,403);
});
test('fail closed on unexpected text, totals, scope, dates and transport errors',async()=>{
  const ref=oracle('founder','day');
  for(const p of ['day','week','month'])for(const a of ['staff','founder'])
    assert.deepEqual(present(oracle(a,p),p,day.date),oracle(a,p));
  for(const patch of [{extra:'secret'},{plans:[]},{gross_cents:'123'},{net_cents:0},{start:'2026-01-01'},
    {audience:'staff'},{signups:-1},{currency:'USD'},{plans:ref.plans.map(p=>({...p,detail:'secret'}))}]){
    const r=await send('report',day,token,{io:async()=>Response.json({...ref,...patch})});
    assert.equal(r.status,503);assert.deepEqual(await r.json(),{});
  }
  const r=await send('report',day,token,{io:async()=>{throw Error('secret');}});
  assert.deepEqual(await r.json(),{});
});
