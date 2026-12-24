'use strict';
// Run with node scripts/test-payment-database.cjs tests/backend/nmi-receipt-outbox.test.cjs
const assert = require('node:assert/strict');
const {randomUUID, createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {test, before, after, beforeEach, afterEach} = require('node:test');
const {Client} = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE ||
    !/^(127\.0\.0\.1|\/tmp\/rva-live-catalog-[A-Za-z0-9]+)$/.test(process.env.PGHOST || '')) {
  throw new Error('Disposable local database required');
}

const db = new Client();
const q = (text, values) => db.query(text, values);
const first = async (text, values) => (await q(text, values)).rows[0];
const sql = readFileSync(resolve(__dirname, '../../scripts/billing/nmi-receipt-outbox.sql'), 'utf8');
const hash = value => createHash('sha256').update(value).digest('hex');
const jobs = async () => (await q('select * from private.payment_receipt_outbox')).rows;
const command = async (action, data = {}) =>
  (await first('select public.nmi_payment_command($1,$2) result', [action, data])).result;
const service = async (action, data = {}) =>
  (await first('select public.payment_service_command($1,$2) result', [action, data])).result;
const install = () => q(sql);
const email = 'recipient@example.invalid';

before(() => db.connect());
after(() => db.end());
beforeEach(async () => {
  await q('begin');
  await q("update private.payment_configuration set enabled=true, provider_mode='live',canadian_currency_verified=true");
});
afterEach(() => q('rollback'));

async function sale(mode='live', address=email) {
  const token_hash=hash(randomUUID());
  const {id}=await first("insert into public.contacts(first_name,last_name,email,country,state) values('Local','Receipt',$1,'CA','ON') returning id",[address]);
  const request=await first(`insert into private.payment_requests
    (contact_id,token_hash,nonce,product,description,payer_name,payer_email,country,currency,merchant_route,
     provider_mode,plan,total_cents,expires_at)
    values ($1,$2,gen_random_uuid(),'coaching','Request','Example',$3,'CA','CAD','CA_NMI',$4,'one_time',9900,now()+interval '1 day')
    returning id`,[id,token_hash,address,mode]);
  await q("insert into private.payment_installments(request_id,number,amount_cents,due_at) values ($1,1,9900,now())",[request.id]);
  return (await first("select public.nmi_checkout_command('claim',$1) result",
    [{token_hash,provider_mode:mode,consent_version:'payments-v1'}])).result.attempt;
}
function event(a, operation='sale', transaction='1234') {
  return {event_id:randomUUID(),reference:a.reference,amount_cents:a.amount_cents,currency:a.currency,
    provider_mode:a.provider_mode,provider_transaction_id:transaction,operation,
    status:{sale:'paid',refund:'refunded',void:'voided'}[operation]};
}
async function reverse(a, purpose) {
  return first(`select * from private.nmi_claim_attempt($1,$2,$3,null,$4,$5,$6,$7,$8)`,
    [a.contact_id,a.payment_request_id,a.installment_id,purpose,a.provider_mode,a.currency,a.amount_cents,a.id]);
}

test('reject nonproduction origin before any change', async () => {
  await q("update public.app_runtime_config set active=false where config_key='client_onboarding'");
  await assert.rejects(install(), /Verify the project owner/);
});
test('private registry starts empty and has no exposed commands or table access', async () => {
  await install();
  for (const role of ['anon','authenticated','service_role']) {
    const row=await first(`select has_function_privilege($1,'private.register_nmi_receipt_claim()','execute') register,
      has_function_privilege($1,'private.enqueue_nmi_receipt()','execute') enqueue,
      has_table_privilege($1,'private.nmi_receipt_claims','select,insert,update,delete') direct`,[role]);
    assert.deepEqual(row, {register:false,enqueue:false,direct:false});
  }
  assert.equal((await jobs()).length,0);
});
test('no historical claims, including delayed sync, newly matched events and later reversals', async () => {
  const oldAttempt=await sale();
  await install();
  assert.equal((await command('webhook',event(oldAttempt))).matched,true);
  const reversal=await reverse(oldAttempt,'void');
  await command('webhook',event(reversal,'void'));
  assert.equal((await jobs()).length,0);
});
test('synchronous success alone never queues a receipt, linked webhook queues exactly once on replay', async () => {
  await install();
  const a=await sale(), e=event(a);
  await command('outcome',e);
  assert.equal((await jobs()).length,0);
  assert.equal((await command('webhook',e)).matched,true);
  await command('webhook',e);
  await command('webhook',event(a));
  const rows=await jobs();
  assert.equal(rows.length,1);
  assert.equal(rows[0].kind,'receipt');
  assert.equal(rows[0].nmi_attempt_id,a.id);
  assert.equal(rows[0].amount_cents,9900);
  const [job]=await service('receipts_claim');
  assert.equal(job.id,rows[0].id);
  assert.equal(job.request.payer_email,email);
  assert.equal(job.nmi_binding_sha256,hash([a.id,a.payment_request_id,a.contact_id,email,'CAD',9900,'receipt'].join('\n')));
  assert.deepEqual(await service('receipts_claim'),[]);
  await service('receipt_done',{id:job.id});
  await command('webhook',event(a));
  assert.deepEqual(await service('receipts_claim'),[]);
});
for (const operation of ['refund','void']) {
  test('webhook-first sale plus matching '+operation+' issue separate notices once',async () => {
    await install();
    const a=await sale();
    await command('webhook',event(a));
    await command('outcome',event(a));
    const reversal=await reverse(a,operation);
    const e={...event(reversal,operation,operation==='void'?'1234':'5678'),reference:a.reference};
    assert.equal((await command('webhook',e)).matched,true);
    await command('webhook',{...e,event_id:randomUUID()});
    assert.deepEqual((await jobs()).map(j=>j.kind).sort(),['receipt',operation]);
    assert.equal((await first('select sum(signed_amount_cents)::int total from private.nmi_payment_ledger')).total,0);
  });
}
test('no consent, changed recipient, unmatched reference and missing configuration fail closed', async () => {
  await install();
  const a=await sale();
  await q('update private.payment_requests set consent_at=null where id=$1',[a.payment_request_id]);
  await command('webhook',event(a));
  const b=await sale('live','second@example.invalid');
  await q("update private.payment_requests set payer_email='changed@example.invalid' where id=$1",[b.payment_request_id]);
  await command('webhook',event(b,'sale','2234'));
  const c=await sale('live','third@example.invalid');
  await command('outcome',event(c,'sale','3234'));
  await command('webhook',{...event(c,'sale','3234'),reference:randomUUID()});
  await q('update private.payment_configuration set enabled=false');
  await command('webhook',event(c,'sale','3234'));
  assert.deepEqual(await jobs(),[]);
});
test('no sandbox, failure, review or gift dispatch through the live worker', async () => {
  await install();
  for (const [index,status] of ['failed','review'].entries()) {
    const a=await sale('live',status+'@example.invalid');
    await command('webhook',{...event(a,'sale','923'+index),status});
  }
  const gift=await sale('live','gift@example.invalid');
  gift.reference='gift-'+randomUUID();
  await q('update private.nmi_payment_attempts set reference=$1 where id=$2',[gift.reference,gift.id]);
  await command('webhook',event(gift));
  await command('webhook',event(await reverse(gift,'void'),'void'));
  await q("update private.payment_configuration set provider_mode='sandbox'");
  const sandbox=await sale('sandbox');
  await command('webhook',event(sandbox));
  assert.deepEqual(await jobs(),[]);
});

test('local signed event through deployed receiver code, PG ledger, branded worker and duplicate suppression',async () => {
  // Only this local disposable PostgreSQL connection and a fake HTTP transport.
  const {nmiWebhook}=require('../../netlify/functions/_shared/nmi-webhook.mjs');
  const {paymentApp}=require('../../netlify/functions/_shared/payments.mjs');
  const {createHmac}=require('node:crypto');
  const origin='https://revitalizedacademy.com', url='https://voalfpxiyznnqfcqcymd.supabase.co';
  const fixture={RVA_PAYMENTS_ORIGIN:origin,RVA_PAYMENTS_SUPABASE_URL:url,
    RVA_PAYMENTS_MODE:'live',RVA_PAYMENTS_ENABLED:'true',RVA_PAYMENT_GATEWAY:'nmi',
    RVA_NMI_LIVE_WEBHOOK_SIGNING_KEY:randomUUID(),RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY:randomUUID(),
    RESEND_API_KEY:'fixture',REVITALIZED_EMAIL_FROM:'billing@example.invalid'};
  const env={get:k=>fixture[k]}, letters=[];
  async function fetcher(path,init) {
    const body=JSON.parse(init.body);
    if (path==='https://api.resend.com/emails') {
      letters.push({body,key:init.headers['Idempotency-Key']});
      return Response.json({id:'fixture'});
    }
    const handler=path===url+'/rest/v1/rpc/nmi_payment_command'?command:
      path===url+'/rest/v1/rpc/payment_service_command'?service:null;
    assert(handler,'No remote calls allowed');
    await q('set local role service_role');
    try { return Response.json(await handler(body.p_action,body.p_data)); }
    finally { await q('reset role'); }
  }
  await install();
  const a=await sale();
  const webhook=nmiWebhook(env,{fetcher});
  const worker=paymentApp(env,{fetcher}).worker;
  const body=JSON.stringify({event_type:'transaction.sale.success',event_id:randomUUID(),
    event_body:{transaction_id:'1234',order_id:a.reference,transaction_type:'cc',currency:'CAD',
      features:{is_test_mode:false},action:{amount:'99.00',action_type:'sale',response_code:'100'}}});
  const signature=createHmac('sha256',fixture.RVA_NMI_LIVE_WEBHOOK_SIGNING_KEY).update('nonce.'+body).digest('hex');
  const notify=s=>webhook(new Request(origin+'/api/payments/nmi-webhook',{method:'POST',body,
    headers:{'webhook-signature':'t=nonce,s='+s}}));
  assert.equal((await notify('0'.repeat(64))).status,401);
  assert.equal((await jobs()).length,0);
  assert.equal((await notify(signature)).status,200);
  const [job]=await jobs();
  assert.equal((await worker()).processed,1);
  assert.equal((await notify(signature)).status,200);
  assert.equal((await worker()).processed,0);
  assert.equal(letters.length,1);
  assert.equal(letters[0].key,'rva-payment-receipt-'+job.id);
  assert.deepEqual(letters[0].body.to,[email]);
  assert.match(letters[0].body.html,/ReVitalized Academy/);
  assert(letters[0].body.html.includes('CA$99.00'));
  assert((await jobs())[0].sent_at);
});
