import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {managedCadApp,managedCadEnvironment,verifyManagedQuery} from '../netlify/functions/_shared/managed-cad.mjs';
import {renewalEnabled} from '../netlify/functions/_shared/managed-renewals.mjs';

const origin='https://revitalizedacademy.com';
const bindings={
  RVA_MANAGED_RENEWALS_ENABLED:'true',RVA_MANAGED_RENEWAL_SCHEDULE_ENABLED:'true',
  RVA_NMI_LIVE_MERCHANT_ID:'1373228',
  CONTEXT:'production', SITE_ID:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
  RVA_MANAGED_COLLECTION_ENABLED:'true', RVA_PAYMENT_GATEWAY:'nmi', RVA_PAYMENTS_MODE:'live', RVA_PAYMENTS_ENABLED:'true',
  RVA_PAYMENTS_ORIGIN:origin,RVA_PAYMENTS_SUPABASE_URL:'https://voalfpxiyznnqfcqcymd.supabase.co',
  RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY:'role-fixture', RVA_PAYMENTS_SUPABASE_ANON_KEY:'public-fixture',
  RVA_NMI_LIVE_API_KEY:'api-fixture', RVA_NMI_LIVE_TOKENIZATION_KEY:'token-fixture',
  RVA_NMI_LIVE_WEBHOOK_SIGNING_KEY:'signing-fixture', RVA_NMI_LIVE_CAD_PROCESSOR_ID:'8520429',
};
const env=(options={})=>({get:k=>({RVA_MANAGED_RETRY_ENABLED:'true',...bindings,...options})[k]});
const identity={id:randomUUID(),email:'payer@example.invalid',email_confirmed_at:'2026-10-10',is_anonymous:false};
const plans=[['monthly_99',9900,1],['3_month',26700,3],['6_month',47400,6],['annual',82800,12]];
const request=(op,body)=>new Request(origin+'/api/payments/managed/'+op,{method:'POST',
  headers:{origin,Authorization:'Bearer fixture'},body:JSON.stringify(body)});
const cost=c=>(c/100).toFixed(2);
function claim([name,amount_cents,months]=plans[0],action='due'){
  return {schedule_id:randomUUID(),plan_code:'holistic_foundations_'+name,amount_cents,months,
    attempt:{id:randomUUID(),reference:randomUUID(),payment_request_id:randomUUID(),installment_id:randomUUID(),
      status:'processing',purpose:'sale',provider_mode:'live',currency:'CAD',amount_cents},
    due_at:new Date(Date.now()-60000).toISOString(),deadline:new Date(Date.now()+86400000).toISOString(),
    prior_decline:action==='retry'?randomUUID():null,approved_at:new Date(Date.now()-60000).toISOString(),
    action,region:'ON',expires_at:new Date(Date.now()+60000).toISOString(),payer_email:identity.email,
    ...(action==='start'?{cycle:1}:{cycle:2,vault_id:'fixture',initial_transaction_id:'1212'})};
}
const customer=c=>({schedule_id:c.schedule_id,plan_code:c.plan_code,amount_cents:c.amount_cents,
  months:c.months,consent:true,saved_method_consent:true,payment_token:'payment-token-fixture'});
const xml=c=>`<nm_response><transaction><transaction_id>5656</transaction_id>
  <currency>CAD</currency><processor_id>8520429</processor_id><order_id>${c.attempt.reference}</order_id>
  <condition>pendingsettlement</condition><action><action_type>sale</action_type>
  <success>1</success><amount>${cost(c.amount_cents)}</amount></action></transaction></nm_response>`;
function fixture(c,options={}){
  const sales=[],queries=[],commands=[];
  const app=managedCadApp(env(options.bindings),async(url,opts)=>{
    if(url.endsWith('/auth/v1/user'))return Response.json(options.user||identity);
    if(url.endsWith('/rpc/managed_cad_command') || url.endsWith('/rpc/managed_cad_renewal_claim')){
      const body=JSON.parse(opts.body);
      assert.equal(url.endsWith('renewal_claim'), ['due','retry'].includes(body.p_action));
      commands.push(body);
      return Response.json(body.p_action==='outcome'?{status:body.p_data.status}:c);
    }
    if(url==='https://secure.nmi.com/api/transact.php'){
      sales.push(Object.fromEntries(opts.body));
      return new Response(options.reply||'response=1&response_code=100&transactionid=5656&type=sale&customer_vault_id=fixture');
    }
    if(url==='https://secure.nmi.com/api/query.php'){
      queries.push(opts.body.get('transaction_id'));
      return new Response(options.xml||xml(c));
    }
    throw Error('unexpected request');
  });
  return {app,sales,queries,commands};
}
test('worker is inert unless configured for the designated site and permitted cycle',async()=>{
  for(const key of Object.keys(bindings).filter(k=>!k.startsWith('RVA_PAYMENTS_SUPABASE_URL') && k!=='RVA_PAYMENTS_ORIGIN')){
    const f=fixture(claim(),{bindings:{[key]:''}});
    assert.deepEqual(await f.app.worker(),{processed:0},key);
    assert.equal(f.commands.length,0);
    assert.equal(f.sales.length,0);
  }
  const f=fixture(null);
  assert.deepEqual(await f.app.worker(),{processed:0});
  assert.equal(f.sales.length,0);
});
for(const plan of plans)test('exact original and due collection '+plan[1],async()=>{
  for(const op of ['start','due','retry']){
    const c=claim(plan,op);
    const f=fixture(c);
    if(op==='due')assert.equal((await f.app.worker()).processed,1);
    else {
      const res=await f.app.handle(request(op,op==='start'?customer(c):{schedule_id:c.schedule_id,prior_decline:c.prior_decline}));
      assert.deepEqual(await res.json(),{processed:1,status:'processing'});
      assert.equal(res.status,200);
    }
    assert.equal(f.sales.length,1);
    assert.equal(f.sales[0].amount,cost(plan[1]));
    assert.equal(f.sales[0].currency,'CAD');
    assert.equal(f.sales[0].orderid,c.attempt.reference);
    assert.equal(f.sales[0].initiated_by,op==='start'?'customer':'merchant');
    assert.equal(f.sales[0].customer_vault_id,c.vault_id);
    assert.equal(f.sales[0].initial_transaction_id,c.initial_transaction_id);
    assert.deepEqual(f.queries,['5656']);
    assert.deepEqual(f.commands.map(m=>m.p_action),[op,'outcome']);
    assert.equal(JSON.stringify(f.commands).includes('payment-token-fixture'),false);
    assert.equal(f.commands[1].p_data.query_verified,true);
  }
});
test('wrong price, duration, country, mode, claim or stale permit fails before outbound',async()=>{
  const c=claim();
  for(const changed of [{months:3},{amount_cents:8900},{plan_code:'other'},{region:'QC'},{expires_at:''},
      {initial_transaction_id:null},{cycle:1},{vault_id:null},...[
      {currency:'USD'},{amount_cents:10000},{purpose:'refund'},{provider_mode:'sandbox'},{status:'failed'},
    ].map(o=>({attempt:{...c.attempt,...o}}))]){
    const f=fixture({...c,...changed});
    await assert.rejects(f.app.worker());
    assert.equal(f.sales.length,0);
  }
});
test('verified payer and two affirmative consents required',async()=>{
  const c=claim(plans[0],'start');
  for(const changed of [{consent:'true'},{saved_method_consent:false},{amount_cents:8900},{actor_id:randomUUID()}]){
    const f=fixture(c);
    assert.equal((await f.app.handle(request('start',{...customer(c),...changed}))).ok,false);
    assert.equal(f.commands.length,0);
    assert.equal(f.sales.length,0);
  }
  for(const changes of [{email_confirmed_at:null},{is_anonymous:true},{email:'other@example.invalid'}]){
    const f=fixture(c,{user:{...identity,...changes}});
    assert.equal((await f.app.handle(request('start',customer(c)))).ok,false);
    assert.equal(f.sales.length,0);
  }
});
test('uncertain outcome goes to review without a second sale or a positive query flag',async()=>{
  for(const options of [{xml:'<invalid/>'},{reply:'response=1'},{reply:'response=2&response_code=420&type=sale'}]){
    const f=fixture(claim(),options);
    await assert.rejects(f.app.worker());
    assert.equal(f.sales.length,1);
    assert.equal(f.commands.at(-1).p_data.status,'review');
    assert.equal(f.commands.at(-1).p_data.query_verified,false);
  }
});
test('strict sale reconciliation excludes ambiguous or mismatched records',()=>{
  const c=claim();
  const verify=x=>verifyManagedQuery(x,c,'5656','8520429');
  assert.equal(verify(xml(c)),true);
  for(const [a,b] of [['CAD','USD'],['8520429','other'],['99.00','98.99'],['5656','5657'],
    ['<currency>','<currency>CAD</currency><currency>'],['<transaction>','<transaction><test_mode>enabled</test_mode>'],
    ['<success>1','<success>0'],[c.attempt.reference,'other'],['sale','refund'],
    ['pendingsettlement','voided'],['</nm_response>','<transaction/></nm_response>']]){
    assert.throws(()=>verify(xml(c).replace(a,b)));
  }
});
test('runtime site and deploy supply missing build metadata, never override a mismatch',()=>{
  const trusted={site:{id:bindings.SITE_ID},deploy:{context:'production',published:true}};
  const runtime=managedCadEnvironment(env({SITE_ID:undefined,CONTEXT:undefined}),trusted);
  assert.equal(runtime.get('SITE_ID'),bindings.SITE_ID);
  assert.equal(runtime.get('CONTEXT'),'production');
  assert.throws(()=>managedCadEnvironment(env({SITE_ID:'other'}),trusted));
  assert.throws(()=>managedCadEnvironment(env({CONTEXT:'deploy-preview'}),trusted));
  assert.throws(()=>managedCadEnvironment(env(),{...trusted,deploy:{context:'production',published:false}}));
  assert.throws(()=>managedCadEnvironment(env(),undefined));
});
test('only the confirmed user discovers their schedule and receives approved display fields',async()=>{
  const record={...claim(plans[0],'start'),currency:'CAD',state:'pending',can_start:false,vault_id:'never-return'};
  for(const can_start of [false,true]){
    const f=fixture({...record,can_start});
    const result=await f.app.handle(request('summary',{}));
    assert.equal(result.status,200);
    const body=await result.json();
    assert.equal(!!body.card,can_start);
    assert.equal(body.schedule_id,record.schedule_id);
    assert.equal(body.vault_id,undefined);
    assert.equal(body.attempt,undefined);
    assert.equal(body.payer_email,undefined);
    assert.deepEqual(f.commands[0].p_data,{actor_id:identity.id,actor_email:identity.email});
    assert.equal(f.sales.length,0);
  }
  const f=fixture(record);
  assert.equal((await f.app.handle(request('summary',{schedule_id:randomUUID()}))).ok,false);
  assert.equal((await f.app.handle(request('summary',{actor_email:'test@example.invalid'}))).ok,false);
});

test('independent switches leave renewals and retries off even with originals authorized',async()=>{
  for(const action of ['due','retry']) {
    const c=claim(plans[0],action);
    const setup=env({RVA_MANAGED_SETUP_ENABLED:'true'});
    assert.equal(renewalEnabled({get:key=>{
      assert.ok(!key.startsWith('RVA_NMI_'),'setup must stop before provider configuration');
      return setup.get(key);
    }},action),false);
    for(const override of [{RVA_MANAGED_SETUP_ENABLED:'true'},
      {RVA_MANAGED_RENEWALS_ENABLED:''},{RVA_NMI_LIVE_MERCHANT_ID:'wrong'},
      {[action==='due'?'RVA_MANAGED_RENEWAL_SCHEDULE_ENABLED':'RVA_MANAGED_RETRY_ENABLED']:undefined}]) {
      const f=fixture(c,{bindings:override});
      if(action==='due') assert.deepEqual(await f.app.worker(),{processed:0});
      else assert.equal((await f.app.handle(request(action,{schedule_id:c.schedule_id,prior_decline:c.prior_decline}))).status,503);
      assert.deepEqual([f.commands.length,f.sales.length,f.queries.length],[0,0,0]);
    }
  }
});

test('stale and future cycles, expired permits and changed decline IDs stop before submission',async()=>{
  const c=claim(plans[0],'retry');
  const later=new Date(Date.now()+120000).toISOString();
  const before=new Date(Date.now()-1800000).toISOString();
  for (const override of [{due_at:later},{deadline:before},{expires_at:before},{approved_at:later},
      {approved_at:before},{prior_decline:randomUUID()},{vault_id:' '},{initial_transaction_id:'0'}]) {
    const f=fixture({...c,...override});
    const result=await f.app.handle(request('retry',{schedule_id:c.schedule_id,prior_decline:c.prior_decline}));
    assert.equal(result.status,409);
    assert.deepEqual([f.commands.length,f.sales.length,f.queries.length],[1,0,0]);
  }
});

test('retry requires an independently verified identity and an exact request',async()=>{
  const c=claim(plans[0],'retry');
  for(const user of [{...identity,is_anonymous:undefined},{...identity,deleted_at:'2026-12-01'},{...identity,email_confirmed_at:'bad'}]){
    const f=fixture(c,{user});
    const result=await f.app.handle(request('retry',{schedule_id:c.schedule_id,prior_decline:c.prior_decline}));
    assert.equal(result.status,403);
    assert.equal(f.commands.length,0);
  }
  const f=fixture(c);
  const result=await f.app.handle(request('retry',{schedule_id:c.schedule_id,prior_decline:c.prior_decline,amount_cents:1}));
  assert.equal(result.status,400);
  assert.equal(f.commands.length,0);
});

test('contradictory account, mode and settlement signals force review without replay',async()=>{
  const c=claim();
  for(const changed of [
    xml(c).replace('<transaction>','<merchant_id>1</merchant_id><transaction>'),
    xml(c).replace('<transaction>','<transaction><merchant_id>1</merchant_id>'),
    xml(c).replace('<transaction>','<test_mode_enabled>true</test_mode_enabled><transaction>'),
    xml(c).replace('<transaction>','<test_mode>0</test_mode><test_mode>0</test_mode><transaction>'),
    xml(c).replace('pendingsettlement','complete').replace('</transaction>',
      '<action><action_type>settle</action_type><success>1</success><amount>0.01</amount></action></transaction>'),
  ]){
    const f=fixture(c,{xml:changed});
    await assert.rejects(f.app.worker(),/provider_response_uncertain/);
    assert.deepEqual([f.sales.length,f.queries.length],[1,1]);
    assert.equal(f.commands.at(-1).p_data.status,'review');
    assert.equal(f.commands.at(-1).p_data.query_verified,false);
  }
});
