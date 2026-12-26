import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {managedCadApp} from '../netlify/functions/_shared/managed-cad.mjs';

const origin='https://revitalizedacademy.com';
const project='https://voalfpxiyznnqfcqcymd.supabase.co';
const account={id:randomUUID(),email:'staff@example.invalid',email_confirmed_at:'2026-01-01',is_anonymous:false};
const assignment={membership_id:randomUUID(),agreement_id:randomUUID()};
const schedule_id=randomUUID();
const plans=[['monthly_99',9900,1],['3_month',26700,3],['6_month',47400,6],['annual',82800,12]];
function fixture([name,amount_cents,months]=plans[0],options={}){
  const bindings={
    CONTEXT:'production', SITE_ID:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
    RVA_PAYMENT_GATEWAY:'nmi', RVA_PAYMENTS_MODE:'live', RVA_PAYMENTS_ENABLED:'true',
    RVA_PAYMENTS_ORIGIN:origin, RVA_PAYMENTS_SUPABASE_URL:project,
    RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY:'local-fixture', RVA_PAYMENTS_SUPABASE_ANON_KEY:'local-fixture',
    RVA_MANAGED_SETUP_ENABLED:'true', ...options.bindings,
  };
  const requests=[],commands=[],providerReads=[];
  const app=managedCadApp({get:key=>{
    if(key.startsWith('RVA_NMI_'))providerReads.push(key);
    return bindings[key];
  }}, async(url,opts)=>{
    requests.push(url);
    if(url===project+'/auth/v1/user')return Response.json({...account,...options.user});
    assert.equal(url,project+'/rest/v1/rpc/managed_cad_command');
    const command=JSON.parse(opts.body);
    commands.push(command);
    if(options.denied)return Response.json({message:'verified_sign_in_required'},{status:403});
    return Response.json({schedule_id,plan_code:'holistic_foundations_'+name,amount_cents,months,
      currency:'CAD',cycle:1,state:'pending',can_start:true,projected_renewal:'2027-01-22',
      vault_id:'private-fixture',card:{mode:'live'},...options.record});
  });
  const call=(action,body)=>app.handle(new Request(origin+'/api/payments/managed/'+action,{
    method:'POST',headers:{origin,Authorization:'Bearer synthetic'},body:JSON.stringify(body)}));
  return {call,commands,requests,providerReads,app};
}

for(const plan of plans)test('setup saves and reads an exact pending CAD schedule '+plan[1],async()=>{
  const f=fixture(plan);
  for(const [action,input] of [['assign',assignment],['summary',{schedule_id}]]){
    const response=await f.call(action,input);
    assert.equal(response.status,200);
    assert.deepEqual(await response.json(),{schedule_id,plan_code:'holistic_foundations_'+plan[0],
      amount_cents:plan[1],months:plan[2],currency:'CAD',cycle:1,state:'pending',can_start:false,projected_renewal:null});
    assert.deepEqual(f.commands.at(-1),{p_action:action,p_data:{...input,actor_id:account.id,actor_email:account.email}});
  }
  assert.deepEqual(f.providerReads,[]);
  assert.equal(f.requests.length,4);
});

test('without a setup release, an unrelated site or inactive runtime makes no requests',async()=>{
  for(const bindings of [{RVA_MANAGED_SETUP_ENABLED:undefined},{RVA_MANAGED_SETUP_ENABLED:'1'},
    {RVA_PAYMENTS_ENABLED:'false'},{RVA_PAYMENTS_MODE:'sandbox'},{SITE_ID:'other'},{CONTEXT:'test'},
    {RVA_PAYMENT_GATEWAY:'other'},{RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY:''}]){
    const f=fixture(plans[0],{bindings});
    assert.equal((await f.call('assign',assignment)).status,503);
    assert.deepEqual(f.requests,[]);
  }
});
test('setup blocks start, resume, retry and collection before any provider read, even with renewals enabled',async()=>{
  for(const switches of [{},{RVA_MANAGED_RENEWALS_ENABLED:'true',
    RVA_MANAGED_RENEWAL_SCHEDULE_ENABLED:'true',RVA_MANAGED_RETRY_ENABLED:'true'}]){
    const f=fixture(plans[0],{bindings:{RVA_MANAGED_COLLECTION_ENABLED:'true',...switches}});
    for(const action of ['start','resume','retry','due'])assert.equal((await f.call(action,{schedule_id})).status,503);
    assert.deepEqual(await f.app.worker(),{processed:0});
    assert.deepEqual(f.requests,[]);
    assert.deepEqual(f.providerReads,[]);
  }
});
test('verified identity and scoped permission are required and no browser can supply a price or payer',async()=>{
  for(const user of [{email_confirmed_at:null},{is_anonymous:true}]){
    const f=fixture(plans[0],{user});
    assert.equal((await f.call('assign',assignment)).status,403);
    assert.deepEqual(f.commands,[]);
  }
  const f=fixture(plans[0],{denied:true});
  assert.equal((await f.call('assign',assignment)).status,403);
  for(const bad of [{amount_cents:8900},{months:1},{plan_code:'other'},{actor_id:randomUUID()},{consent:true}]){
    assert.equal((await f.call('assign',{...assignment,...bad})).status,400);
  }
  assert.equal(f.commands.length,1);
});
test('server rejects an inconsistent amount, cadence or currency',async()=>{
  for(const record of [{amount_cents:8900},{months:3},{currency:'USD'}]){
    const f=fixture(plans[0],{record});
    assert.equal((await f.call('summary',{schedule_id})).status,409);
  }
});
