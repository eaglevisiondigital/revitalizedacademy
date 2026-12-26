'use strict';
// Local disposable PostgreSQL only. The injected transport never contacts a service.
const {test,before,after,beforeEach,afterEach}=require('node:test');
const assert=require('node:assert/strict');
const {createHash,createHmac,randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {Client}=require('pg');
const {nmiWebhook}=require('../../netlify/functions/_shared/nmi-webhook.mjs');
const {deliverCoachingReceipt}=require('../../netlify/functions/_shared/coaching-receipts.mjs');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE ||
    !/^(127\.0\.0\.1|\/tmp\/rva-live-catalog-[A-Za-z0-9]+)$/.test(process.env.PGHOST || '')) {
  throw new Error('Disposable local database required');
}

const db=new Client();
const q=(sql,values)=>db.query(sql,values);
const first=async (...args)=>(await q(...args)).rows[0];
const read=name=>readFileSync(resolve(__dirname,'../../scripts/billing/'+name+'.sql'),'utf8');
const install=()=>q(read('nmi-coaching-receipts'));
const receipt=(action='claim',data={})=>rpc('coaching_receipt_command',action,data);
const rpc=async (name,action,data)=>{
  assert(['coaching_receipt_command','coaching_membership_command','nmi_payment_command'].includes(name));
  await q('set local role service_role');
  try {return (await first('select public.'+name+'($1,$2) result',[action,data])).result;}
  finally {await q('reset role');}
};
const email='local-buyer@example.invalid';
const fixture={
  CONTEXT:'production',SITE_ID:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
  RVA_PAYMENTS_ORIGIN:'https://revitalizedacademy.com',
  RVA_PAYMENTS_SUPABASE_URL:'https://voalfpxiyznnqfcqcymd.supabase.co',
  RVA_PAYMENTS_MODE:'live',RVA_PAYMENTS_ENABLED:'true',RVA_PAYMENT_GATEWAY:'nmi',
  RVA_NMI_LIVE_CAD_PROCESSOR_ID:'8520429',RVA_NMI_LIVE_API_KEY:'mock',RVA_NMI_LIVE_TOKENIZATION_KEY:'mock',
  RVA_NMI_LIVE_WEBHOOK_SIGNING_KEY:randomUUID(),RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY:randomUUID(),
  RESEND_API_KEY:'fixture',REVITALIZED_EMAIL_FROM:'billing@example.invalid',
};
const env={get:k=>fixture[k]};
const letters=[];
let mailStatus;
async function fetcher(path,init) {
  const body=JSON.parse(init.body);
  if(path==='https://api.resend.com/emails') {
    letters.push({body,key:init.headers['Idempotency-Key']});
    return Response.json({id:'mock'},{status:mailStatus});
  }
  const routes=['coaching_receipt_command','nmi_payment_command'];
  const name=routes.find(r=>path===fixture.RVA_PAYMENTS_SUPABASE_URL+'/rest/v1/rpc/'+r);
  assert(name,'External call prohibited');
  return Response.json(await rpc(name,body.p_action,body.p_data));
}
const worker=()=>deliverCoachingReceipt(env,{fetcher});
async function start(){
  const user=randomUUID(),token_hash=createHash('sha256').update(randomUUID()).digest('hex');
  await q('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[user,email]);
  const {id}=await first("update public.contacts set first_name='Local',last_name='Payer',country='CA',state='ON' where email=$1 returning id",[email]);
  await q(`insert into private.coaching_memberships(contact_id,payer_email,token_hash,provider_mode,country,region,currency)
    values ($1,$2,$3,'live','CA','ON','CAD')`,[id,email,token_hash]);
  return (await rpc('coaching_membership_command','token_claim',{provider_mode:'live',token_hash,actor_id:user,
    actor_email:email,consent:true,saved_method_consent:true,country:'CA',region:'ON'})).attempt;
}
const tx=a=>String(1000+a.membership_cycle);
const sale=a=>rpc('nmi_payment_command','outcome',{provider_mode:'live',currency:'CAD',status:'paid',
  provider_transaction_id:tx(a),reference:a.reference,amount_cents:9900,...(a.membership_cycle===1?{vault_id:'fixture'}:{})});
async function notify(a,{valid=true,amount='99.00',order=a.reference}={}) {
  const body=JSON.stringify({event_type:'transaction.sale.success',event_id:randomUUID(),
    event_body:{transaction_id:tx(a),order_id:order,transaction_type:'cc',currency:'CAD',
      features:{is_test_mode:false},action:{amount,action_type:'sale',response_code:'100'}}});
  const sig=createHmac('sha256',fixture.RVA_NMI_LIVE_WEBHOOK_SIGNING_KEY).update('nonce.'+body).digest('hex');
  return (await nmiWebhook(env,{fetcher})(new Request(fixture.RVA_PAYMENTS_ORIGIN+'/api/payments/nmi-webhook',
    {method:'POST',body,headers:{'webhook-signature':'t=nonce,s='+(valid?sig:'0'.repeat(64))}}))).status;
}
before(()=>db.connect());
after(()=>db.end());
beforeEach(async()=>{
  letters.length=0;
  mailStatus=200;
  await q('begin');
  await q("update private.payment_configuration set enabled=true,provider_mode='live',canadian_currency_verified=false");
  await q(read('ca-monthly-coaching'));
});
afterEach(()=>q('rollback'));

test('only restricted job RPC, no direct read permission for inbox or standalone queue',async()=>{
  await install();
  for(const role of ['anon','authenticated','service_role']){
    assert.deepEqual(await first(`select has_function_privilege($1,'private.register_coaching_receipt()','execute') as register,
      has_function_privilege($1,'public.coaching_receipt_command(text,jsonb)','execute') as command,
      has_table_privilege($1,'private.coaching_receipt_jobs','select,insert,update,delete') as direct,
      has_table_privilege($1,'private.nmi_webhook_inbox','insert,update') as direct_webhook`,[role]),
      {register:false,command:role==='service_role',direct:false,direct_webhook:false});
  }
});
test('sale plus verified webhook, membership receipt, due cycle and independent renewal receipt, no duplicate',async()=>{
  await install();
  const a=await start();
  assert.equal(a.purpose,'membership_start');
  assert.equal(a.payment_request_id,null);
  await sale(a);
  assert.equal(await notify(a,{valid:false}),401);
  assert.deepEqual(await worker(),{processed:0});
  assert.equal(await notify(a),200);
  assert.deepEqual(await worker(),{processed:1});
  assert.equal(await notify(a),200);
  assert.equal(await receipt(),null);
  await q("update private.coaching_memberships set next_charge_at=now()-interval '1 minute'");
  const b=(await rpc('coaching_membership_command','due_claim',{provider_mode:'live'})).attempt;
  assert.equal(b.purpose,'membership_renewal');
  await sale(b);
  assert.equal(await receipt(),null);
  assert.equal(await notify(b),200);
  assert.deepEqual(await worker(),{processed:1});
  assert.deepEqual(await worker(),{processed:0});
  assert.equal(letters.length,2);
  assert.notEqual(letters[0].key,letters[1].key);
  assert.match(letters[0].body.subject,/Membership payment receipt/);
  assert.match(letters[1].body.subject,/Membership renewal receipt/);
  for(const {key,body} of letters){
    assert.match(key,/^rva-coaching-receipt-/);
    assert.deepEqual(body.to,[email]);
    assert.equal(body.text,'');
    assert(body.html.includes('CA$99.00'));
    assert.match(body.html,/ReVitalized Academy/);
    assert.doesNotMatch(body.html,/NMI|vault|provider|TEST|fixture|transaction_id/);
  }
  assert.equal((await first('select count(*)::int total from private.coaching_receipt_jobs where sent_at is not null')).total,2);
  assert.equal((await first('select count(*)::int total from private.payment_receipt_outbox')).total,0);
});
test('webhook before vault cannot send until membership is finalized',async()=>{
  await install();
  const a=await start();
  assert.equal(await notify(a),200);
  assert.equal(await receipt(),null);
  await sale(a);
  assert.equal((await worker()).processed,1);
});
test('no retroactive eligibility, including delayed historical webhook',async()=>{
  const a=await start();
  await install();
  await sale(a);
  assert.equal(await notify(a),200);
  assert.equal(await receipt(),null);
});
test('mismatched event reference, missing signed consent, altered email, reversed sale, and ledger drift all hold',async()=>{
  await install();
  const a=await start();
  await sale(a);
  assert.equal(await notify(a,{order:randomUUID()}),200);
  assert.equal(await receipt(),null);
  assert.equal(await notify(a),200);
  for(const sql of [
    'update private.coaching_memberships set saved_method_consent_at=null',
    'update private.coaching_memberships set consent_at=null',
    'update auth.users set email_confirmed_at=null',
    "update public.contacts set email='changed@example.invalid'",
    "update private.nmi_payment_ledger set status='review'",
    "update private.nmi_webhook_inbox set amount_cents=9800",
    `select private.nmi_claim_attempt(contact_id,null,null,membership_id,'refund',provider_mode,currency,
        amount_cents,id,membership_cycle) from private.nmi_payment_attempts where purpose='membership_start'`,
    "update private.coaching_receipt_jobs set created_at=now()-interval '23 hours'",
    'update private.coaching_receipt_jobs set tries=5',
  ]){
    await q('savepoint change');
    await q(sql);
    assert.equal(await receipt(),null,sql);
    await q('rollback to change');
  }
  assert.equal((await worker()).processed,1);
});
test('on transport failure wait for lease expiry, keep the original idempotency key',async()=>{
  await install();
  const a=await start();
  await sale(a);
  await notify(a);
  mailStatus=503;
  await assert.rejects(worker(),/Billing email unavailable/);
  assert.equal(await receipt(),null);
  await q("update private.coaching_receipt_jobs set leased_at=now()-interval '6 minutes'");
  mailStatus=200;
  assert.equal((await worker()).processed,1);
  assert.deepEqual(letters[0],letters[1]);
  assert.equal(await receipt(),null);
});
test('preview or wrong site never claims production email',async()=>{
  await install();
  const a=await start();
  await sale(a);
  await notify(a);
  for(const patch of [{CONTEXT:'deploy-preview'},{SITE_ID:'another'}]){
    assert.deepEqual(await deliverCoachingReceipt({get:k=>({...fixture,...patch})[k]},{fetcher}),{processed:0});
  }
  assert.equal(letters.length,0);
  assert.equal((await worker()).processed,1);
});

test('coaching scheduled invocation consumes one verified claim with trusted deployment metadata only',async()=>{
  const entry=require('../../netlify/functions/coaching-receipt-worker.mts');
  const live={site:{id:fixture.SITE_ID},deploy:{context:'production',published:true}};
  const request=new Request(fixture.RVA_PAYMENTS_ORIGIN,{method:'POST'});
  await install();
  const a=await start();
  await sale(a);
  await notify(a);
  const originalFetch=globalThis.fetch, originalEnv=globalThis.Netlify;
  globalThis.fetch=fetcher;
  globalThis.Netlify={env:{get:key=>['SITE_ID','CONTEXT'].includes(key)?undefined:fixture[key]}};
  try{
    assert.equal((await entry.default(request)).status,403);
    assert.equal((await entry.default(request,{...live,deploy:{context:'production',published:false}})).status,403);
    assert.equal(letters.length,0);
    assert.deepEqual(await (await entry.default(request,live)).json(),{processed:1});
    assert.deepEqual(await (await entry.default(request,live)).json(),{processed:0});
    assert.equal(letters.length,1);
  }finally{
    globalThis.fetch=originalFetch;
    if(originalEnv===undefined) delete globalThis.Netlify;
    else globalThis.Netlify=originalEnv;
  }
});
