import {decisionURL,offlineReader,reply} from './check/offline-policy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {hash,randomUUID} from 'node:crypto';
import {reviewHandler} from './server.mjs';
import {alias,letter,sendApproved} from './mail.mjs';

const context={site:{id:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'},deploy:{context:'deploy-preview',published:false,id:'a'.repeat(24)}};
const build={head:'b'.repeat(40),deploy:context.deploy.id};
const base='https://nqijwrtgnivvkocwqkmh.supabase.co';
const inbox='test@example.invalid';
const actor=randomUUID(),invoice=randomUUID(),prior=randomUUID(),id=randomUUID();
const now=new Date(Date.now()-4000).toISOString();
const status={role:'member',state:'grace',paid_access:true,amount_cents:9900,currency:'CAD',invoice_id:invoice,
  due_at:now,prior_decline:prior,history:[],notices:[],can_retry:true,can_recover:true,can_resend:true,
  card:{version:2,last4:'1111',expiry:'2030-03',vault_id:'SECRET'},leak:'SECRET'};
const claim={id,invoice_id:invoice,kind:'recover',expires_at:new Date(Date.now()+60000).toISOString(),
  vault_id:'SECRET',initial_transaction:'567',version:2,merchant:'1376550',processor:'ccprocessora',
  currency:'CAD',amount_cents:9900,prior_decline:prior,due_at:now};
const payment={invoice_id:invoice,prior_decline:prior,confirm:true};
const account='member-0123456789abcdef@recovery456.invalid';
function policySettings(email){
  const api='synthetic-api',signer='synthetic-signing';
  const expires_at=new Date(Date.now()+60000).toISOString();
  const permissions=['login','status','paid','fields','replace','retry','resend','recover','tick',
    'sale','validate','test_mode_status','profile','transaction','day3','webhook'];
  return {
    RVA_RECOVERY456_TEST_API_KEY:api,RVA_RECOVERY456_TEST_WEBHOOK_SIGNING_KEY:signer,
    RVA_RECOVERY456_STOP:'false',RVA_RECOVERY456_POLICY_READER:offlineReader,decision:{
      ...build,exercise_id:randomUUID(),starts_at:now,expires_at,actors:[{id:actor,email}],
      api_digest:hash('sha256',api),signing_digest:hash('sha256',signer),attested:true,
      allow:Object.fromEntries(permissions.map(key=>[key,expires_at]))
    }
  };
}
function app(overrides={}){
  const calls=[],sales=[],mail=[];
  const email=overrides.rpc?.status?.role==='staff'?account.replace('member-','financial-'):account;
  let gatewayCalls=0;
  const env={...policySettings(email),RVA_PAYMENTS_PREVIEW_ORIGINS:alias,RVA_PAYMENTS_MODE:'sandbox',RVA_PAYMENT_GATEWAY:'nmi',RVA_PAYMENTS_ENABLED:'true',
    RVA_BILLING_PREVIEW_SUPABASE_URL:base,RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY:'public-test',RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY:'server-test',
    RVA_BILLING_PREVIEW_RESEND_FROM:inbox,RVA_BILLING_PREVIEW_RECIPIENTS:inbox,RVA_BILLING_PREVIEW_RESEND_API_KEY:'fake',...overrides.env};
  const transport=async(url,options)=>{
    if(url===decisionURL)return reply(options,env.decision);
    const body=options.body&&JSON.parse(options.body);
    if(url==='https://api.resend.com/emails'){mail.push(body);return Response.json({id:randomUUID()});}
    if(!url.startsWith(base+'/')) throw Error('no network');
    if(url.endsWith('/auth/v1/user'))return Response.json({id:actor,email,is_anonymous:false,email_confirmed_at:now,...overrides.user});
    if(url.includes('/auth/v1/token'))return Response.json({access_token:'a.b.c',refresh_token:'SECRET'});
    assert.equal(url,base+'/rest/v1/rpc/rva_recovery456');
    assert.equal(body.p_scope.deploy,build.deploy);
    assert.equal(body.p_scope.head,build.head);
    if(body.p_action==='tick')return Response.json(overrides.tick===true);
    if(body.p_action==='login_check')return Response.json(body.p_actor===actor);
    calls.push(body);
    const out={status,paid:{paid_access:false},fields:true,replace_claim:claim,replace_finish:{ok:true},
      claim,finish:{ok:true},resend:{ok:true},due:{...payment,slot:3},...overrides.rpc};
    return Response.json(out[body.p_action]);
  };
  const providerFactory=()=>{gatewayCalls++;return {
    cardForm:async()=>({gateway:'nmi',mode:'sandbox',tokenizationKey:'public-fixture'}),
    validate:async()=>({status:'validated',vaultId:'SECRET',initialTransactionId:'345',expiryYear:2032,expiryMonth:2,last4:'4242',
      linked:true,queryVerified:true,brand:'Visa'}),
    renew:async input=>{sales.push(input);return overrides.result||{status:'paid',transactionId:'12345',linked:true,queryVerified:true};}
  };};
  const handler=reviewHandler({transport,providerFactory,build});
  async function post(op,body={},ctx=context,extra={}){
    const response=await handler(new Request(alias+'/api/recovery/'+op,{method:'POST',body:JSON.stringify(body),
      headers:{'content-type':'application/json',...(op==='tick'?{}:{origin:alias}),
        ...(['tick','login'].includes(op)?{}:{authorization:'Bearer a.b.c'}),...extra}}),ctx,{get:k=>env[k]});
    const text=await response.text();
    assert.doesNotMatch(text,/SECRET|server-test|refresh_token|vault_id|initial_transaction/);
    return {status:response.status,data:JSON.parse(text)};
  }
  return {post,calls,sales,mail,gatewayCalls:()=>gatewayCalls};
}
test('unpublished project, exact origin, synthetic authenticated identity and staff restrictions',async()=>{
  const a=app();
  assert.equal((await a.post('status',{}, {...context,deploy:{...context.deploy,published:true}})).status,404);
  assert.equal((await a.post('status',{},context,{origin:'https://elsewhere.invalid'})).status,403);
  assert.equal((await a.post('fields',{},context,{authorization:''})).status,401);
  assert.equal((await a.post('login',{email:inbox,password:'no-login'})).status,403);
  assert.equal((await app({user:{is_anonymous:true}}).post('fields')).status,403);
  assert.equal((await app({user:{email:inbox}}).post('fields')).status,403);
  assert.equal((await a.post('retry',payment)).status,403);
  assert.equal((await app({rpc:{status:{...status,role:'staff'}}}).post('fields')).status,403);
  assert.equal((await a.post('paid')).status,403);
  assert.equal(a.gatewayCalls(),0);
});
test('sign-in and mask-only summary; no browser-supplied actor or amount',async()=>{
  const a=app();
  assert.deepEqual((await a.post('login',{email:account,password:'fixture-password-only'})).data,{token:'a.b.c'});
  assert.equal((await a.post('status')).data.card.version,2);
  assert.equal((await a.post('recover',{...payment,actor})).status,400);
  assert.equal((await a.post('recover',{...payment,amount_cents:1})).status,400);
  assert.equal((await a.post('recover',{...payment,prior_decline:randomUUID()})).status,409);
  assert.equal(a.sales.length,0);
});
test('another preview or a live mode never inherits TEST authorization',async()=>{
  for(const env of [{RVA_PAYMENTS_PREVIEW_ORIGINS:'https://deploy-preview-350--revitalizedacademy.netlify.app'},
    {RVA_PAYMENTS_MODE:'live'},{RVA_BILLING_PREVIEW_SUPABASE_URL:'https://elsewhere.invalid'}]){
    const a=app({env});assert.equal((await a.post('fields')).status,503);assert.equal(a.gatewayCalls(),0);
  }
});
test('card swap records only a confirmed validation, without collecting',async()=>{
  const a=app();
  const data={version:2,consent:true,token:'temporary_fixture_only'};
  assert.equal((await a.post('replace',{...data,consent:false})).status,400);
  assert.equal((await a.post('replace',data)).status,200);
  assert.equal(a.calls.at(-1).p_data.expiry,'2032-02');
  assert.equal(a.calls.at(-1).p_data.status,'success');
  assert.ok(!JSON.stringify(a.calls).includes(data.token));
  assert.equal(a.sales.length,0);
});
test('member, assigned staff and a one-time clock use identical current mandate and invoice checks',async()=>{
  for(const [op,kind] of [['recover','recover'],['retry','manual'],['tick','auto']]){
    const a=app({tick:true,rpc:{status:{...status,role:op==='retry'?'staff':'member'},claim:{...claim,kind}}});
    const body=op==='tick'?{token:'a'.repeat(64)}:payment;
    assert.equal((await a.post(op,body)).status,200);
    assert.deepEqual(a.sales,[{reference:id,amountCents:9900,vaultId:'SECRET',initialTransactionId:'567'}]);
    assert.equal(a.calls.find(x=>x.p_action==='finish').p_data.query_verified,true);
    assert.equal(a.mail.length,0);
    assert.ok(!a.calls.some(x=>x.p_action.startsWith('mail_')));
  }
  const a=app();assert.equal((await a.post('tick',{token:'a'.repeat(64)})).status,403);assert.equal(a.calls.length,0);
});
test('stale claim, changed prior decline, merchant drift and unknown block collection or replay',async()=>{
  for(const drift of [{prior_decline:randomUUID()},{invoice_id:randomUUID()},{amount_cents:100},{merchant:'other'},{expires_at:now}]){
    const a=app({rpc:{claim:{...claim,...drift}}});
    assert.equal((await a.post('recover',payment)).status,409);
    assert.equal(a.sales.length,0);
  }
  const a=app({result:{status:'unknown'}});
  assert.equal((await a.post('recover',payment)).status,409);
  assert.equal(a.calls.at(-1).p_data.status,'unknown');
  assert.equal(a.sales.length,1);
});
test('staff resend is separate from collection and declines never post as paid',async()=>{
  const a=app({rpc:{status:{...status,role:'staff'}}});
  assert.equal((await a.post('resend',{prior_decline:prior})).status,200);
  assert.equal(a.sales.length,0);
  assert.equal(a.mail.length,0);
  assert.ok(!a.calls.some(x=>x.p_action.startsWith('mail_')));
  const b=app({result:{status:'soft',code:'nmi_202',transactionId:'12346',linked:true,queryVerified:true}});
  assert.equal((await b.post('recover',payment)).status,200);
  assert.deepEqual(b.calls.find(x=>x.p_action==='finish').p_data,{id,status:'declined',category:'soft',code:'202',
    transaction_id:'12346',linked:true,query_verified:true,amount_cents:9900,currency:'CAD'});
  assert.equal(b.mail.length,0);
  assert.ok(!b.calls.some(x=>x.p_action.startsWith('mail_')));
});
test('all notices are branded TEST, fixed same-site sign-in, distinct expiry and receipt, unapproved delivery denied before claiming',async()=>{
  for(const kind of ['failure','past_due','success','expiry','resend']){
    const m=letter({id,kind,recipient:'test_inbox',due_at:now,amount_cents:9900,card:{expiry:'2030-01'}});
    assert.match(m.subject,/TEST .*ReVitalized Academy/);
    if(kind!=='success')assert.deepEqual([...m.html.matchAll(/href="([^"]+)"/g)].map(x=>x[1]),[alias+'/member/billing/']);
    else assert.match(m.html,/renewal receipt/i);
  }
  let calls=0;
  await assert.rejects(sendApproved(async()=>{calls++;},{get:()=>inbox},async()=>{calls++;}));
  assert.equal(calls,0);
});
test('immutable deploy allows only anonymous readiness and denials',async()=>{
  const handler=reviewHandler({build,transport:async()=>{throw Error('no network');}});
  const origin='https://'+context.deploy.id+'--revitalizedacademy.netlify.app';
  const env={RVA_BILLING_PREVIEW_SUPABASE_URL:base,RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY:'fake',
    RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY:'server',RVA_PAYMENTS_PREVIEW_ORIGINS:alias,
    RVA_PAYMENTS_MODE:'sandbox',RVA_PAYMENT_GATEWAY:'nmi',RVA_PAYMENTS_ENABLED:'true'};
  for(const [op,expected,token] of [['ready',200],['status',401],['fields',401],['retry',401],['login',404],['fields',404,true],['tick',404]]){
    const r=await handler(new Request(origin+'/api/recovery/'+op,{method:'POST',headers:{origin,'Content-Type':'application/json',
      ...(token?{Authorization:'Bearer a.b.c'}:{})},body:'{}'}),context,{get:k=>env[k]});
    assert.equal(r.status,expected);
  }
});
test('readiness distinguishes an unapproved review from a missing service without any IO',async()=>{
  for (const [env,status,code] of [
    [{RVA_PAYMENTS_PREVIEW_ORIGINS:'https://deploy-preview-350--revitalizedacademy.netlify.app'},403,'review_origin_unapproved'],
    [{RVA_PAYMENTS_MODE:'live'},503,'sandbox_unavailable'],
    [{RVA_BILLING_PREVIEW_SUPABASE_URL:''},503,'test_database_unavailable']
  ]){
    const a=app({env});
    assert.deepEqual(await a.post('ready'),{status,data:{code}});
    assert.equal(a.gatewayCalls(),0);
    assert.equal(a.calls.length+a.sales.length+a.mail.length,0);
  }
});
test('the subscriber resource requires a current entitlement even after a positive summary',async()=>{
  for (const [role,paid_access,ok] of [['member',true,true],['member',false,false],['staff',true,false]]){
    const a=app({rpc:{status:{...status,role,paid_access:true},paid:{paid_access}}});
    const r=await a.post('paid');
    assert.equal(r.status,ok?200:403);
    assert.equal(JSON.stringify(r.data).includes('Weekly reflection'),ok);
    assert.equal(a.gatewayCalls(),0);
  }
});
test('immutable preflight needs a current build challenge, never a session or alias',async()=>{
  const {isBuildCheck}=await import('./check/scope.mjs');
  const {randomBytes}=await import('node:crypto');
  const body={challenge:randomBytes(32).toString('hex')},now=Date.now(),deploy=context.deploy.id;
  const proof={deploy,until:now+60000,digest:hash('sha256',body.challenge)};
  assert.equal(isBuildCheck(body,deploy,now,proof),true);
  for(const args of [[body,deploy,proof.until,proof],[body,'other',now,proof],
    [{...body,role:'staff'},deploy,now,proof],[{challenge:'0'.repeat(64)},deploy,now,proof]]){
    assert.equal(isBuildCheck(...args),false);
  }
  const a=app();
  for(const op of ['payment-check','delivery-check']){
    assert.equal((await a.post(op,body)).status,404);
    const origin='https://'+deploy+'--revitalizedacademy.netlify.app';
    const r=await reviewHandler({build})(new Request(origin+'/api/recovery/'+op,{method:'POST',
      headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body)}),context,
      {get:k=>k==='RVA_BILLING_PREVIEW_SUPABASE_URL'?base:assert.fail('premature setting read')});
    assert.equal(r.status,404);
  }
  assert.equal(a.calls.length+a.gatewayCalls()+a.mail.length,0);
});
test('the authorized #456 alias uses its own processor, independent of other reviews',async()=>{
  const observed=[],actions=[];
  const settings={
    ...policySettings(account),
    RVA_BILLING_PREVIEW_SUPABASE_URL:base,RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY:'anon',
    RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY:'server',RVA_PAYMENTS_PREVIEW_ORIGINS:alias,
    RVA_PAYMENT_GATEWAY:'nmi',RVA_PAYMENTS_MODE:'sandbox',RVA_PAYMENTS_ENABLED:'true'
  };
  const handler=reviewHandler({
    build,
    transport:async (url,options)=>{
      if(url===decisionURL)return reply(options,settings.decision);
      if(url===base+'/auth/v1/user')return Response.json({id:actor,email:account,email_confirmed_at:now,is_anonymous:false});
      assert.equal(url,base+'/rest/v1/rpc/rva_recovery456');
      const {p_action}=JSON.parse(options.body);
      actions.push(p_action);
      if(p_action==='fields')return Response.json(true);
      assert.equal(p_action,'status');
      return Response.json(status);
    },
    providerFactory:scope=>({cardForm:async()=>{
      observed.push([scope.get('CONTEXT'),scope.get('RVA_RECOVERY456_CAD_SELECTOR')]);
      return {fixture:true};
    }})
  });
  async function request(origin,body={},ctx=context){
    return handler(new Request(origin+'/api/recovery/fields',{method:'POST',body:JSON.stringify(body),
      headers:{'content-type':'application/json',origin,authorization:'Bearer a.b.c'}}),ctx,{get:name=>{
        assert.doesNotMatch(name,/RVA_NMI_SANDBOX_CAD_PROCESSOR_ID|RVA_BILLING_NMI_SANDBOX_API_KEY|RVA_RECOVERY456_CAD_SELECTOR/);
        return settings[name];
      }});
  }
  assert.equal((await request(alias)).status,200);
  assert.equal((await request(alias,{processor:'other'})).status,400);
  for(const number of ['350','457'])assert.equal((await request(alias.replace('456',number))).status,404);
  assert.equal((await request(alias,{}, {...context,deploy:{...context.deploy,published:true}})).status,404);
  assert.deepEqual(observed,[['deploy-preview','ccprocessora']]);
  assert.deepEqual(actions,['status','fields','status']);
});
