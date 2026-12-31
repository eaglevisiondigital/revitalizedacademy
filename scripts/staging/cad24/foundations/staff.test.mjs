import test from 'node:test';
import assert from 'node:assert/strict';
import {financeAuth,publicSetting} from './staff-auth.mjs';
import {finance,actor,catalog,requirements,registry,terms,resolveCase,options,schedule,sha} from './staff-catalog.mjs';
import {staffRoute,namespace} from './staff-route.mjs';
import {randomUUID} from 'node:crypto';
const seed={review:'471',deploy:'3'.repeat(24),commit:'4'.repeat(40)};
const site={id:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'};
const deploy={id:seed.deploy,context:'deploy-preview',published:false};
const ctx={site,deploy},origin='https://'+seed.deploy+'--revitalizedacademy.netlify.app';
const start=1798761600000;
function sandbox(auth){
  const data=new Map(),op=randomUUID();
  const open=()=>({
    create:async(k,v)=>{if(data.has(k))return {modified:false};data.set(k,structuredClone(v));return {modified:true};},
    load:async k=>structuredClone(data.get(k))
  });
  const args=[seed,'',sha([namespace,seed.deploy,seed.commit,op]),open];
  const write=staffRoute(...args,false,auth),read=staffRoute(...args,true,auth);
  const run=async(path,cookie,form,patch={},context=ctx,now=start,originOverride=origin)=>{
    const headers={...(cookie?{cookie}:{}),...(form?{origin:originOverride,'content-type':'application/x-www-form-urlencoded'}:{}),...patch};
    const req=new Request(originOverride+path,{method:form?'POST':'GET',headers,body:form?new URLSearchParams(form).toString():undefined});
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
  return {run,login,choose,data,op};
}
const create='/staff-payments-test/create',entry='/staff-payments-test/start';
test('exact inventory with distinct market agreements and no fallback',()=>{
  assert.equal(new Set(catalog.map(r=>r.key)).size,20);
  assert.equal(new Set(catalog.map(r=>r.program)).size,5);
  assert.equal(new Set(requirements.map(r=>r.id)).size,20);
  assert.equal(catalog.filter(p=>p.legacy).length,4);
  assert.equal(registry.enrollments.length,40);
  assert.equal(new Set(registry.enrollments.map(e=>e.id)).size,40);
  assert.equal(new Set(registry.enrollments.map(e=>e.payer)).size,40);
});
for(const p of catalog){
 test(p.key+' requires unique active exact-currency client terms',()=>{
  for(const patch of [{currency:null},{currency:'GBP'},{program:'other'},{id:'other'},{interval:52},
    {required:false},{published:false},{active:false},{type:'waiver'},{audience:'staff'}]){
   const s=structuredClone(registry);
   Object.assign(s.requirements.find(r=>r.id==='sample-agreement-'+p.key+'-v1'),patch);
   for(const mode of ['once','plan'])assert.throws(()=>resolveCase(p.key,s,mode));
  }
  const s=structuredClone(registry),a=resolveCase(p.key,s).a;
  s.requirements.push({...a,currency:null,id:'overlap'});
  assert.equal(resolveCase(p.key).e.mode,'once');
  assert.throws(()=>resolveCase(p.key,registry,'unknown'));
  for(const mode of ['once','plan']){
   assert.throws(()=>resolveCase(p.key,s,mode));
   const {e}=resolveCase(p.key,registry,mode);
   const alternate=resolveCase(p.key,registry,mode==='once'?'plan':'once').e;
   assert.equal(e.id,'sample-enrollment-'+p.key+'-'+mode);
   assert.notEqual(e.id,alternate.id);
   assert.equal(e.agreement,a.id);
   for(const patch of [{verified:false},{signed:false},{agreement:'wrong'},{quote:'stale'},{currency:'GBP'},{total:1},
     {waived:true},{external:true},{suspended:true},{eligible:false},{satisfied:true},{currentContract:false},
     {mode:alternate.mode},{id:alternate.id},{payer:alternate.payer}]){
     const altered=structuredClone(registry);
     Object.assign(altered.enrollments.find(row=>row.id===e.id),patch);
     assert.throws(()=>resolveCase(p.key,altered,mode));
   }
   const duplicate=structuredClone(registry);
   duplicate.enrollments.push({...e});
   assert.throws(()=>resolveCase(p.key,duplicate,mode));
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
   const alternate=mode==='once'?'plan':'once';
   const otherForm=await choose(cookie,p.key,alternate);
   const other=await run(create,cookie,otherForm);
   assert.equal(other.status,303);
   assert.equal(other.headers.get('x-rva-storage'),'created');
   assert.notEqual(other.headers.get('location'),r.headers.get('location'));
   const records=[...data.values()].filter(v=>v.terms);
   assert.equal(records.length,2);
   const second=records.find(v=>v.terms.mode===alternate);
   assert.notEqual(second.id,saved.id);
   assert.notEqual(second.terms.enrollment,t.enrollment);
   for(const {terms:row} of records){
    const {e,a}=resolveCase(p.key,registry,row.mode);
    assert.ok(row.enrollment.startsWith(e.id+'-'));
    assert.equal(row.enrollmentRevision,sha(e));
    assert.equal(row.agreement,a.id);
   }
   const again=await run(create,cookie,otherForm);
   assert.equal(again.headers.get('x-rva-storage'),'reused');
   assert.equal(again.headers.get('location'),other.headers.get('location'));
   const plan=records.find(v=>v.terms.mode==='plan').terms;
   for(const q of options(p,'plan').filter(q=>q.id!==plan.option)){
    const conflicting=await choose(cookie,p.key,'plan',q.id);
    assert.equal((await run(create,cookie,conflicting)).status,409);
   }
   assert.equal([...data.values()].filter(v=>v.terms).length,2);
   assert.equal((await run(path,cookie)).status,200);
   assert.equal((await run(new URL(other.headers.get('location')).pathname,cookie)).status,200);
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

const root='/staff-payments-test/',signIn=root+'sign-in';
async function synthetic(alias){
 const auth={ready:()=>true,login:async()=> 'unit-visitor',verify:async v=>v==='unit-visitor'};
 const {run,op,data}=sandbox(auth,alias);
 const attested={'x-rva-test-operator':op};
 const seedResult=await run(root+'roster',null,{},attested);
 assert.equal(seedResult.status,201);
 const row=await seedResult.json();
 assert.deepEqual(row.staff,finance);
 const path=root+'roster-proof/'+row.expires+'/'+sha(row);
 assert.equal((await run(path,null,null,attested)).status,204);
 assert.equal((await run(path)).status,403);
 const login=async()=>{
   const r=await run(signIn,null,{synthetic:'unit'}, {},ctx,start,alias);
   assert.equal(r.status,303);
   return r.headers.getSetCookie().map(k=>k.split(';')[0]).join('; ');
 };
 const visit=(p,c,f)=>run(p,c,f,{},ctx,start,alias);
 async function review(c,fields){
   const r=await visit(root+'review',c,fields);
   assert.equal(r.status,200);
   const body=await r.text();
   return Object.fromEntries([...body.split('</form>')[0].matchAll(/<input type="hidden" name="([a-zA-Z]+)" value="([^"]*)">/g)].map(m=>[m[1],m[2]]));
 }
 return {run,visit,auth,login,review,data,row,key:'staff-roster/'+row.operator,attested};
}
test('the fixed TEST roster cannot be supplied by a visitor, moved or upgraded',async()=>{
 const {data,run,op}=sandbox();
 for(const [values,headers] of [[{},{}],[{}, {'x-rva-test-operator':randomUUID()}],[{role:'owner'},{'x-rva-test-operator':op}]]){
   assert.ok([403,422].includes((await run(root+'roster',null,values,headers)).status));
 }
 assert.equal(data.size,0);
 assert.equal((await run(signIn)).status,503);
 assert.equal((await run(signIn,null,{})).status,403);
 for(const role of ['admin','owner','coach'])assert.throws(()=>terms({...finance,role},'01-CAD','once','full'));
 const s=await synthetic();
 for(const patch of [{expires:start},{commit:'0'.repeat(40)},{preview:'456'},{staff:actor},
   {staff:{...finance,role:'admin'}},{staff:{...finance,permissions:['finance.view']}},{staff:{...finance,id:'other'}}]){
   s.data.set(s.key,{...s.row,...patch});
   assert.equal((await s.run(signIn,null,{})).status,403);
 }
});
for(const address of [origin,'https://deploy-preview-471--revitalizedacademy.netlify.app']){
 test('visitor rechecked for each operation on '+address,async()=>{
  const {visit,run,auth,login,review,data,key,row}=await synthetic(address);
  const c=await login();
  assert.equal((await visit(entry,c)).status,200);
  assert.equal((await visit(entry,c.split(';')[0])).status,403);
  assert.equal((await visit(root+'review',c,{mode:'once',key:'01-CAD'})).status,422);
  if(address!==origin)assert.equal((await run(entry,c)).status,403);
  const fields={key:'02-USD',mode:'plan',state:'pending',reason:'Pending membership'};
  const form=await review(c,fields);
  auth.verify=async()=>false;
  assert.equal((await visit(create,c,form)).status,403);
  auth.verify=async()=>true;
  data.delete(key);
  assert.equal((await visit(create,c,form)).status,403);
  data.set(key,row);
  const saved=await visit(create,c,form);
  assert.equal(saved.status,303);
  const path=new URL(saved.headers.get('location')).pathname;
  const fresh=await login(),reload=await visit(path,fresh);
  assert.equal(reload.headers.get('x-rva-record'),saved.headers.get('x-rva-record'));
  const duplicate=await visit(create,fresh,await review(fresh,fields));
  assert.equal(duplicate.headers.get('x-rva-storage'),'reused');
  data.delete(key);
  assert.equal((await visit(path,c)).status,403);
 });
}
for(const state of ['signed','pending','unsigned','catalog-only']){
 test('finance held requests, balance, reason and audit for '+state,async()=>{
  const {visit,login,review,data}=await synthetic();
  const c=await login();
  for(const p of catalog)for(const mode of ['once','plan']){
    const fields={key:p.key,mode,state,reason:'Review draft'};
    const q=await review(c,fields);
    assert.equal((await visit(create,c,{...q,reason:'changed'})).status,422);
    const created=await visit(create,c,q);
    assert.equal(created.status,303);
    const path=new URL(created.headers.get('location')).pathname;
    const first=await visit(path,c),again=await visit(path,c);
    assert.equal(first.status,200);
    assert.equal(first.headers.get('x-rva-record'),created.headers.get('x-rva-record'));
    assert.equal(await first.text(),await again.text());
  }
  const entries=[...data.values()].filter(r=>r.audit);
  assert.equal(entries.length,40);
  assert.equal(new Set(entries.map(r=>r.terms.enrollment)).size,40);
  for(const r of entries){
    assert.equal(r.terms.state,state);
    assert.equal(r.audit.who,finance.id);
    assert.equal(r.audit.when,start);
    assert.equal(r.audit.reason,'Review draft');
    assert.equal(r.terms.hold.collectionEnabled,false);
    assert.equal(r.terms.hold.enrollmentHeld,true);
  }
 });
}
test('external credits can precede and follow a request, duplicate and concurrent excess blocked',async()=>{
 const {visit,login,review,data}=await synthetic();
 const c=await login();
 const common={key:'01-CAD',state:'signed',reason:'TEST external match'};
 const fields={...common,mode:'credit',provider:'terminal',reference:'TEST-A',date:'2026-12-30',amount:'160',currency:'CAD',appliesTo:'once'};
 const forms=await Promise.all(['TEST-A','TEST-B'].map(reference=>review(c,{...fields,reference})));
 const saved=await Promise.all(forms.map(form=>visit(create,c,form)));
 assert.deepEqual(saved.map(r=>r.status).sort(),[303,409]);
 const selected=forms[saved.findIndex(r=>r.status===303)];
 assert.equal((await visit(create,c,selected)).headers.get('x-rva-storage'),'reused');
 const req=await visit(create,c,await review(c,{...common,mode:'once'}));
 for(const provider of ['Square','cash','check']){
  const r=await visit(create,c,await review(c,{...fields,reference:'TEST-'+provider,amount:'1.25',provider}));
  assert.equal(r.status,303);
 }
 const reload=await visit(new URL(req.headers.get('location')).pathname,c);
 const body=(await reload.text()).replace(/\s/g,'');
 assert(body.includes('CAD163.75')&&body.includes('CAD133.25'));
 const records=[...data.values()].filter(v=>v.audit);
 assert.equal(records.length,5);
 records[0].audit.reason='wrong reason';
 assert.equal((await visit(new URL(req.headers.get('location')).pathname,c)).status,503);
});
test('visitor validation requires confirmed TEST subject and both live permissions',async()=>{
 const email='synthetic@example.invalid';
 const person={id:finance.id,role:'authenticated',email,email_confirmed_at:'2026-12-30T00:00:00Z',is_anonymous:false};
 const staff={user_id:finance.id,status:'active',role:'financial',contact_scope:'none',onboarding_status:'complete'};
 for(const denial of ['none','wrong subject','unconfirmed','inactive','finance.view','finance.manage']){
  const auth=financeAuth(()=> 'sb_publishable_unit',async(url,opts)=>{
    const u=new URL(url);
    assert.equal(u.hostname,finance.project+'.supabase.co');
    assert.equal(opts.redirect,'error');
    if(u.pathname==='/auth/v1/user')return Response.json({...person,id:denial==='wrong subject'?'other':finance.id,
      email_confirmed_at:denial==='unconfirmed'?null:person.email_confirmed_at});
    if(u.pathname==='/rest/v1/staff_access')return Response.json([{...staff,status:denial==='inactive'?'inactive':'active'}]);
    assert.equal(u.pathname,'/rest/v1/rpc/staff_action_allowed');
    return Response.json(JSON.parse(opts.body).p_permission_key!==denial);
  });
  assert.equal(await auth.verify('offline-fixture'),denial==='none');
 }
});

test('TEST sign-in availability requires both a current roster and public configuration',async()=>{
 for(const value of ['',null,undefined,'other'])assert.equal(publicSetting(value),null);
 const {run,op}=sandbox(financeAuth(()=> 'sb_publishable_unit'));
 assert.equal((await run(signIn)).status,503);
 assert.equal((await run(root+'roster',null,{}, {'x-rva-test-operator':op})).status,201);
 const r=await run(signIn);
 assert.equal(r.status,200);
 const html=await r.text();
 assert(html.includes('action="/staff-payments-test/sign-in"'));
 assert(!html.includes('sb_publishable_'));
 assert.equal((await run(signIn,null,{email:'not-TEST',password:'offline'})).status,403);
});
