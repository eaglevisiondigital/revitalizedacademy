import test from 'node:test';
import assert from 'node:assert/strict';
import {actor,catalog,requirements,registry,terms,resolveCase,options,schedule,sha} from './staff-catalog.mjs';
import {staffRoute,namespace} from './staff-route.mjs';
import {randomUUID} from 'node:crypto';
const seed={review:'471',deploy:'3'.repeat(24),commit:'4'.repeat(40)};
const site={id:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'};
const deploy={id:seed.deploy,context:'deploy-preview',published:false};
const ctx={site,deploy},origin='https://'+seed.deploy+'--revitalizedacademy.netlify.app';
const start=1798761600000;
function sandbox(){
  const data=new Map(),op=randomUUID();
  const open=()=>({
    create:async(k,v)=>{if(data.has(k))return {modified:false};data.set(k,structuredClone(v));return {modified:true};},
    load:async k=>structuredClone(data.get(k))
  });
  const args=[seed,'',sha([namespace,seed.deploy,seed.commit,op]),open];
  const write=staffRoute(...args),read=staffRoute(...args,true);
  const run=async(path,cookie,form,patch={},context=ctx,now=start)=>{
    const headers={...(cookie?{cookie}:{}),...(form?{origin,'content-type':'application/x-www-form-urlencoded'}:{}),...patch};
    const req=new Request(origin+path,{method:form?'POST':'GET',headers,body:form?new URLSearchParams(form).toString():undefined});
    return (path.includes('/records/')?read:write)(req,context,now);
  };
  const login=async()=>{
    const r=await run('/staff-payments-test/start',null,null,{'x-rva-test-operator':op});
    assert.equal(r.status,200);
    return r.headers.get('set-cookie').split(';')[0];
  };
  const choose=async(cookie,key,mode,option,context=ctx)=>{
    const r=await run('/staff-payments-test/review',cookie,{key,mode,...(option?{option}:{})},{},context);
    assert.equal(r.status,200);
    const html=await r.text();
    assert.doesNotMatch(html,/<script|<iframe|https?:/i);
    return Object.fromEntries([...html.split('</form>')[0].matchAll(/<input type="hidden" name="([a-z]+)" value="([^"]*)">/g)].map(m=>[m[1],m[2]]));
  };
  return {run,login,choose,data};
}
const create='/staff-payments-test/create',entry='/staff-payments-test/start';
test('exact inventory with distinct market agreements and no fallback',()=>{
  assert.equal(new Set(catalog.map(r=>r.key)).size,20);
  assert.equal(new Set(catalog.map(r=>r.program)).size,5);
  assert.equal(new Set(requirements.map(r=>r.id)).size,20);
  assert.equal(catalog.filter(p=>p.legacy).length,4);
});
for(const p of catalog){
 test(p.key+' requires unique active exact-currency client terms',()=>{
  for(const patch of [{currency:null},{currency:'GBP'},{program:'other'},{id:'other'},{interval:52},
    {required:false},{published:false},{active:false},{type:'waiver'},{audience:'staff'}]){
   const s=structuredClone(registry);
   Object.assign(s.requirements.find(r=>r.id==='sample-agreement-'+p.key+'-v1'),patch);
   assert.throws(()=>resolveCase(p.key,s));
  }
  const s=structuredClone(registry),a=resolveCase(p.key,s).a;
  s.requirements.push({...a,currency:null,id:'overlap'});
  assert.throws(()=>resolveCase(p.key,s));
  for(const patch of [{verified:false},{signed:false},{agreement:'wrong'},{quote:'stale'},{currency:'GBP'},{total:1},
    {waived:true},{external:true},{suspended:true},{eligible:false},{satisfied:true},{currentContract:false}]){
    const s=structuredClone(registry);Object.assign(s.enrollments.find(e=>e.offer===p.key),patch);
    assert.throws(()=>resolveCase(p.key,s));
  }
 });
 for(const mode of ['once','plan'])for(const option of options(p,mode)){
  test([p.key,mode,option.id,'saves once and reloads independently'].join(' '),async()=>{
   const {run,login,choose,data}=sandbox(),cookie=await login();
   const form=await choose(cookie,p.key,mode,option.id);
   const results=await Promise.all([run(create,cookie,form),run(create,cookie,form)]);
   assert.deepEqual(results.map(r=>r.headers.get('x-rva-storage')).sort(),['created','reused']);
   const r=results[0];assert.equal(r.status,303);
   const path=new URL(r.headers.get('location')).pathname;
   assert.equal(data.size,2);
   for(let n=0;n<2;n++){
    const reload=await run(path,cookie);
    assert.equal(reload.status,200);
    assert.equal(reload.headers.get('x-rva-revision'),r.headers.get('x-rva-revision'));
   }
   const saved=[...data.values()].find(v=>v.terms);
   const t=saved.terms;
   assert.equal(t.mode,mode);assert.equal(t.currency,p.currency);
   assert.equal(t.installments.length,option.n);
   assert.equal(t.installments.reduce((sum,row)=>sum+row.cents,0),p.total);
   assert.ok(t.installments.every(x=>x.cents>=1));
   assert.equal(t.hold.enrollmentHeld,true);
   for(const flag of ['payment_enabled','canadian_currency_verified','collectionEnabled','ledgerWrites','charged','providerConnected','mailSent','accessGranted','renewalEnabled','autoDebit'])assert.equal(t.hold[flag],false);
   assert.equal((await run(path,await login())).status,404);
   assert.equal((await run(create,cookie,await choose(cookie,p.key,mode==='once'?'plan':'once'))).status,409);
   saved.terms.total+=1;
   assert.equal((await run(path,cookie)).status,404);
  });
 }
}
test('one full contracted minimum is distinct from prepaid',()=>{
 assert.deepEqual(catalog.filter(p=>p.key.startsWith('01-')).map(p=>[p.unit,p.total]),[[9900,29700],[9900,29700]]);
 assert.deepEqual(catalog.filter(p=>p.key.startsWith('02-')).map(p=>p.total),[26700,26700]);
});
test('anchored month ends and remainder cents',()=>{
 assert.deepEqual(schedule(1000,3,'monthly','2028-01-31').map(p=>[p.date,p.cents]),
   [['2028-01-31',334],['2028-02-29',333],['2028-03-31',333]]);
 assert.deepEqual(schedule(13,2,'weekly','2027-01-31').map(p=>p.date),['2027-01-31','2027-02-07']);
 for(const x of [[0,2],[-1,2],[2,3],[350,0],[350,1],[300,1.1],[9000,521],[1.1,2]])assert.throws(()=>schedule(...x,'monthly','2027-02-01'));
 assert.throws(()=>schedule(100,2,'monthly','2027-02-29'));
});
test('scoped staff only, never an arbitrary actor',async()=>{
 for(const a of [undefined,{...actor,active:false},{...actor,id:'other'},{...actor,testOnly:false},{...actor,permissions:[]},{...actor,role:'coach'}])
   assert.throws(()=>terms(a,'01-CAD','once','full'));
 const {run,login,data,choose}=sandbox();
 assert.equal((await run(entry)).status,403);
 assert.equal((await run(entry,null,null,{'x-rva-test-operator':randomUUID()})).status,403);
 assert.equal(data.size,0);
 const c=await login(),form=await choose(c,'01-CAD','plan');
 for(const patch of [{amount:1},{currency:'USD'},{key:'01-USD'},{mode:'once'},{option:'split'},{role:'owner'},{ticket:'changed'}])
   assert.equal((await run(create,c,{...form,...patch})).status,422);
 assert.equal((await run(create,c,form,{origin:'https://example.invalid'})).status,403);
 assert.equal((await run(create,c,form,{},ctx,start+1800000)).status,403);
 assert.equal((await run(create,c+'; '+c,form)).status,403);
 const a=[...data.values()][0];a.actor.permissions=[];
 assert.equal((await run(create,c,form)).status,403);
 assert.equal(data.size,1);
});
test('hold outside exact unpublished deploy',async()=>{
 const {run,data}=sandbox();
 for(const patch of [{published:true},{context:'production'},{id:'wrong'}]){
   assert.equal((await run(entry,null,null,{}, {site,deploy:{...deploy,...patch}})).status,404);
 }
 assert.equal((await run(entry,null,null,{}, {site:{id:'other'},deploy})).status,404);
 assert.equal(data.size,0);
});

for(const entryRole of ['owner','admin']){
 test('interactive TEST '+entryRole+' requires current visitor and independent assignment on every operation',async()=>{
   const {data,run,choose}=sandbox();
   const user={id:'sample-staff-A',expiresAt:new Date(start+600000)};
   const verified={...ctx,user},byId=id=>sha([namespace,seed.deploy,seed.commit,['staff',id]]);
   const operator=byId(user.id);
   const staff={operator,deploy:seed.deploy,commit:seed.commit,preview:'471',expires:start+600000,
     staff:{...actor,role:entryRole}};
   const visit=(cookie,context=verified)=>run(entry,cookie,null,{},context);
   assert.equal((await visit()).status,403);
   const key='staff-roster/'+operator;
   data.set(key,{...staff,staff:{...staff.staff,role:'coach'}});
   assert.equal((await visit()).status,403);
   data.set(key,staff);
   const enter=async()=>{
    const r=await visit();assert.equal(r.status,200);
    return r.headers.get('set-cookie').split(';')[0];
   };
   const c=await enter();
   assert.equal((await visit(c,ctx)).status,403);
   assert.equal((await visit(c,{...ctx,user:{...user,id:'sample-staff-B'}})).status,403);
   assert.equal((await visit(c,{...ctx,user:{...user,expiresAt:new Date(start)}})).status,403);
   const body=await choose(c,'10-USD','plan','standard',verified);
   data.delete(key);
   assert.equal((await run(create,c,body,{},verified)).status,403);
   data.set(key,staff);
   const saved=await run(create,c,body,{},verified);
   assert.equal(saved.status,303);
   const path=new URL(saved.headers.get('location')).pathname;
   const fresh=await enter();
   assert.equal((await run(path,fresh,null,{},verified)).headers.get('x-rva-record'),saved.headers.get('x-rva-record'));
   const again=await choose(fresh,'10-USD','plan','standard',verified);
   const duplicate=await run(create,fresh,again,{},verified);
   assert.equal(duplicate.headers.get('x-rva-storage'),'reused');
   assert.equal(duplicate.headers.get('x-rva-record'),saved.headers.get('x-rva-record'));
   data.delete(key);
   assert.equal((await run(path,c,null,{},verified)).status,403);
 });
}
