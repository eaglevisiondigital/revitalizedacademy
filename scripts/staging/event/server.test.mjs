import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {alias,eventHandler} from './server.mjs';
import {prices} from './gateway.mjs';

const ctx={site:{id:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'},deploy:{id:'a'.repeat(24),context:'deploy-preview',published:false}};
const immutable='https://'+ctx.deploy.id+'--revitalizedacademy.netlify.app';
const base='https://nqijwrtgnivvkocwqkmh.supabase.co';
const actor=randomUUID(), invoice_id=randomUUID(), id=randomUUID();
const login={email:'member-0123456789abcdef@recovery456.invalid',password:'synthetic-long-password'};
const auth='Bearer fake.event.session';
const pay={invoice_id,plan:'1',version:2,confirm:true};
const save={invoice_id,plan:'1',version:2,token:'fake-token-once',consent:true};
const card={version:2,last4:'1000',expiry:'2040-11'};
const summary={invoice_id,plan:'1',amount_cents:9900,currency:'CAD',agreement_ok:true,
  state:'open',can_save:true,receipt_id:null,card};
const fields={mode:'sandbox',gateway:'nmi',tokenizationKey:'synthetic-public'};
const validation={status:'validated',vaultId:'fixture-private-new',initialTransactionId:'8002',last4:'2000',expiryYear:2042,expiryMonth:9};
const expired=new Date(Date.now()-10000).toISOString();
const ahead=seconds=>new Date(Date.now()+seconds*1000).toISOString();

function fixture(options={}){
  const calls=[],rpc=[],provider=[];
  const config={RVA_BILLING_PREVIEW_SUPABASE_URL:base,RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY:'synthetic-anon',
    RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY:'fixture-private-service',RVA_PAYMENTS_MODE:'sandbox',
    RVA_PAYMENTS_PREVIEW_ORIGINS:alias,RVA_PAYMENT_GATEWAY:'nmi',RVA_PAYMENTS_ENABLED:'true',...options.env};
  const state={...summary,...options.summary};
  const transport=async(url,o)=>{
    const body=o.body&&JSON.parse(o.body);
    calls.push({url,auth:o.headers.Authorization,method:o.method,body});
    if(url===base+'/auth/v1/token?grant_type=password'){
      return Response.json({access_token:auth.slice(7),refresh_token:'fixture-private-refresh'});
    }
    if(url===base+'/auth/v1/user'){
      if(o.headers.Authorization!==auth) return new Response(null,{status:401});
      return Response.json({id:actor,email:login.email,email_confirmed_at:expired,is_anonymous:false,...options.user});
    }
    if(url===base+'/auth/v1/logout?scope=local') return new Response(null,{status:204});
    if(url!==base+'/rest/v1/rpc/rva_event26') throw Error('Unexpected destination');
    rpc.push(body);
    const action=body.p_action;
    if(action===options.deny) return Response.json({error:'fixture-private-error'},{status:400});
    if(action==='summary')return Response.json({...state,unwanted:'fixture-private-other',
      card:state.card&&{...state.card,vault_id:'fixture-private-card'}});
    if(action==='finish'){
      const result=body.p_data;
      if(result.state==='saved')Object.assign(state,{can_save:false,
        card:{version:(state.card?.version||0)+1,last4:result.last4,expiry:result.expiry}});
      else Object.assign(state,{state:result.state,can_save:false,receipt_id:result.state==='paid'?randomUUID():null});
      return Response.json({ok:true});
    }
    const updated=state.card?.last4==='2000';
    return Response.json({id:action==='save'?randomUUID():id,kind:action,invoice_id,plan:state.plan,
      version:state.card?.version??0,merchant:'1376550',processor:'ccprocessora',amount_cents:state.amount_cents,
      currency:'CAD',expires_at:ahead(80),vault_id:updated?validation.vaultId:'fixture-private-card',
      initial_transaction:updated?'8002':'8001',...options.claim});
  };
  const providerFactory=(env,send,allow)=>{
    const run=async(method,body,result)=>{
      provider.push({method,body,allowed:allow(),scope:env.get('CONTEXT')});
      if(options.timeout) throw Error('fixture-private-timeout');
      return options.reply||result;
    };
    return {cardForm:()=>run('fields',{},fields),validate:data=>run('validate',data,validation),
      pay:data=>run('pay',data,{status:'paid',transactionId:'8003'})};
  };
  const handle=eventHandler({transport,providerFactory});
  async function post(action,body={},opts={}){
    const origin=opts.origin??alias, token=opts.auth===undefined?auth:opts.auth;
    const request=new Request(origin+'/api/event/'+action,{method:opts.method||'POST',
      headers:{'Content-Type':'application/json',origin,...(token?{authorization:token}:{}),...opts.headers},
      body:opts.method==='GET'?undefined:(opts.raw??JSON.stringify(body))});
    const response=await handle(request,opts.ctx||ctx,{get:k=>config[k]});
    assert.match(response.headers.get('cache-control'),/no-store/);
    const text=await response.text();
    assert.doesNotMatch(text,/fixture-private|fake-token-once|vault_id|initial_transaction|synthetic-long-password|refresh_token|@recovery456/);
    return {status:response.status,data:JSON.parse(text)};
  }
  return {calls,provider,rpc,post,state};
}

test('only verified member sessions see the assigned masked invoice and local logout',async()=>{
  const f=fixture();
  assert.deepEqual((await f.post('login',login,{auth:null})).data,{token:auth.slice(7)});
  assert.deepEqual((await f.post('summary')).data,summary);
  assert.equal((await f.post('logout')).status,200);
  assert.equal(f.calls.at(-1).url,base+'/auth/v1/logout?scope=local');
  assert.equal(f.calls.at(-1).auth,auth);
  assert.deepEqual(f.rpc,Array(2).fill({p_action:'summary',p_actor:actor,p_data:{}}));
  assert.equal(f.provider.length,0);
});

test('a fresh method requires hosted fields, a separate storage decision and a new confirmation',async()=>{
  const f=fixture({summary:{card:null}});
  assert.equal((await f.post('pay',{...pay,version:0})).status,409);
  assert.deepEqual((await f.post('fields')).data,fields);
  assert.deepEqual((await f.post('replace',{...save,version:0})).data,{ok:true});
  assert.deepEqual(f.provider.map(p=>[p.method,p.allowed]),[['fields',false],['validate',true]]);
  const result=(await f.post('summary')).data;
  assert.deepEqual(result.card,{version:1,last4:'2000',expiry:'2042-09'});
  assert.equal(result.state,'open');
  assert.equal(result.can_save,false);
  assert.equal((await f.post('pay',{...pay,version:0})).status,409);
  assert.equal((await f.post('pay',{...pay,version:1})).status,200);
  assert.equal(f.provider.at(-1).body.vaultId,validation.vaultId);
  assert.equal(f.provider.at(-1).body.initialTransactionId,validation.initialTransactionId);
  assert.ok(!JSON.stringify(f.rpc).includes(save.token));
});

test('authorized replacement retires the previous checkout version before payment',async()=>{
  const f=fixture();
  assert.equal((await f.post('replace',save)).status,200);
  assert.equal((await f.post('pay',pay)).status,409);
  assert.equal((await f.post('pay',{...pay,version:3})).status,200);
  assert.deepEqual(f.provider.map(p=>p.method),['validate','pay']);
  assert.equal(f.provider.at(-1).body.vaultId,validation.vaultId);
});

for (const [plan,amountCents] of Object.entries(prices)){
  test('saved card fast path for CAD cents '+amountCents+' pays once without card entry',async()=>{
    const f=fixture({summary:{plan,amount_cents:amountCents}});
    assert.deepEqual(await f.post('pay',{...pay,plan}),{status:200,data:{ok:true}});
    assert.deepEqual(f.provider,[{method:'pay',allowed:true,scope:'deploy-preview',body:{
      reference:id,amountCents,plan,vaultId:'fixture-private-card',initialTransactionId:'8001'}}]);
    assert.deepEqual(f.rpc[1],{p_actor:actor,p_action:'pay',p_data:{...pay,plan}});
    assert.deepEqual(f.rpc[2],{p_actor:actor,p_action:'finish',p_data:{id,state:'paid',query_verified:true,
      transaction_id:'8003',currency:'CAD',amount_cents:amountCents}});
    const result=(await f.post('summary')).data;
    assert.equal(result.state,'paid');
    assert.ok(result.receipt_id);
    assert.equal((await f.post('pay',{...pay,plan})).status,409);
    assert.equal(f.provider.length,1);
    assert.ok(f.calls.every(c=>c.url.startsWith(base+'/')));
  });
}

test('denied deployments, foreign origins, unexpected routes and malformed inputs fail without IO',async()=>{
  const f=fixture();
  for(const [op,opts,status] of [
    ['pay',{ctx:{...ctx,deploy:{...ctx.deploy,published:true}}},404],
    ['pay',{ctx:{...ctx,deploy:{...ctx.deploy,context:'production'}}},404],
    ['pay',{ctx:{...ctx,site:{id:'wrong'}}},404],['pay',{origin:alias.replace('457','456')},404],
    ['pay',{headers:{origin:'https://another.invalid'}},403],['pay',{headers:{'Content-Type':'text/plain'}},403],
    ['pay',{method:'GET'},404],['pay?plan=1',{},404],['nested/pay',{},404],['tick',{},404],
    ['pay',{raw:'{'},400],['pay',{raw:'x'.repeat(2050)},413],
  ]) assert.equal((await f.post(op,pay,opts)).status,status);
  assert.equal(f.calls.length+f.provider.length,0);
});

test('immutable host only permits anonymous readiness and denial checks',async()=>{
  const f=fixture();
  for(const [action,token,status] of [['ready',null,200],['pay',null,401],['summary',null,401],['fields',null,401],
    ['login',null,404],['replace',null,404],['summary',auth,404],['pay',auth,404]]){
    assert.equal((await f.post(action,{}, {auth:token,origin:immutable})).status,status);
  }
  assert.equal(f.calls.length+f.provider.length,0);
});

test('wrong project, disabled sandbox or missing exact event origin never invokes a provider',async()=>{
  for(const [env,status,code] of [
    [{RVA_BILLING_PREVIEW_SUPABASE_URL:'https://elsewhere.invalid'},503,'test_database_unavailable'],
    [{RVA_PAYMENTS_PREVIEW_ORIGINS:alias.replace('457','456')},403,'review_origin_unapproved'],
    [{RVA_PAYMENTS_PREVIEW_ORIGINS:alias+'.other.invalid'},403,'review_origin_unapproved'],
    [{RVA_PAYMENTS_MODE:'live'},503,'sandbox_unavailable'],[{RVA_PAYMENT_GATEWAY:'other'},503,'sandbox_unavailable'],
    [{RVA_PAYMENTS_ENABLED:'false'},503,'sandbox_unavailable'],
  ]){
    const f=fixture({env});
    for(const [action,body] of [['ready',{}],['fields',{}],['replace',save],['pay',pay]])
      assert.deepEqual(await f.post(action,body),{status,data:{code}});
    assert.ok(f.rpc.every(r=>r.p_action==='summary'));
    assert.equal(f.provider.length,0);
  }
});

test('anonymous, unconfirmed, staff and unrelated identities cannot access an event invoice',async()=>{
  const f=fixture();
  assert.equal((await f.post('pay',pay,{auth:null})).status,401);
  assert.equal((await f.post('pay',pay,{auth:'Bearer expired.token.other'})).status,401);
  for(const email of ['member-123@example.invalid',login.email.replace('member-','financial-')]){
    assert.equal((await f.post('login',{...login,email})).status,403);
  }
  assert.equal(f.rpc.length+f.provider.length,0);
  for(const user of [{is_anonymous:true},{email_confirmed_at:null},{email:login.email.replace('member-','financial-')},{email:'user@example.invalid'}]){
    const denied=fixture({user});
    assert.equal((await denied.post('pay',pay)).status,403);
    assert.equal(denied.rpc.length+denied.provider.length,0);
  }
});

test('strict payment and storage consent, current invoice, offer and credential required before a claim',async()=>{
  const f=fixture();
  for (const [action,input] of [['pay',pay],['replace',save]]){
    for(const values of [{invoice_id:randomUUID()},{plan:'6'},{version:9},{actor},{vaultId:'other'},{amount_cents:8900},
      {currency:'USD'},{[action==='pay'?'confirm':'consent']:false},{[action==='pay'?'confirm':'consent']:'true'}])
      assert.ok([400,409].includes((await f.post(action,{...input,...values})).status));
  }
  assert.equal((await f.post('replace',{...save,token:'1234567890123456'})).status,400);
  f.state.can_save=false;
  assert.equal((await f.post('replace',save)).status,409);
  assert.equal((await f.post('fields')).status,409);
  assert.ok(f.rpc.every(r=>r.p_action==='summary'));
  assert.equal(f.provider.length,0);
});

test('invalid offer, unsigned terms, held payment or inconsistent database claim prevents submission',async()=>{
  for(const change of [{agreement_ok:false},{can_save:null},{plan:'unknown'},{plan:'3'},{amount_cents:8900},{currency:'USD'},
    {state:'declined'},{state:'processing'},{state:'review'},{state:'paid',receipt_id:randomUUID()},{receipt_id:randomUUID()},
    {card:{...card,version:0}},{card:{...card,last4:'incorrect'}}]){
    const f=fixture({summary:change});
    assert.equal((await f.post('pay',pay)).status,409);
    assert.ok(f.rpc.every(r=>r.p_action==='summary'));
    assert.equal(f.provider.length,0);
  }
  for(const claim of [{id:'bad'},{kind:'save'},{invoice_id:randomUUID()},{plan:'6'},{version:0},{merchant:'other'},
    {processor:'other'},{amount_cents:8900},{currency:'USD'},{expires_at:expired},{expires_at:ahead(180)}]){
    const f=fixture({claim});
    assert.equal((await f.post('pay',pay)).status,409);
    assert.equal(f.provider.length,0);
  }
});

test('confirmed declines block repeats, uncertainty never records a paid result, finish errors never resubmit',async()=>{
  for(const [overrides,state] of [
    [{timeout:true},'review'],[{reply:{status:'unknown'}},'review'],[{reply:{status:'paid',transactionId:'8001'}},'review'],
    [{reply:{status:'soft'}},'declined'],[{reply:{status:'hard'}},'declined'],[{reply:{status:'stop'}},'declined'],
  ]){
    const f=fixture(overrides);
    await f.post('pay',pay);
    assert.deepEqual(f.rpc.at(-1).p_data,{id,state});
    assert.equal((await f.post('pay',pay)).status,409);
    assert.equal(f.provider.length,1);
  }
  for(const [deny,n] of [['summary',0],['pay',0],['finish',1]]){
    const f=fixture({deny});
    assert.equal((await f.post('pay',pay)).status,409);
    assert.equal(f.provider.length,n);
  }
});
