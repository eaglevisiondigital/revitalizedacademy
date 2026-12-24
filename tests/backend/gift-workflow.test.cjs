'use strict';
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const {candidate} = require('../../scripts/billing/gift-release.cjs');
const { Client } = require('pg');
if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE ||
    !/^(127\.0\.0\.1|\/tmp\/rva-live-catalog-[A-Za-z0-9]+)$/.test(process.env.PGHOST || '')) {
  throw new Error('Disposable local database required');
}
const db = new Client();
const q = (sql, args) => db.query(sql, args);
const value = async (sql, args) => Object.values((await q(sql,args)).rows[0])[0];
async function refused(run, message) {
  await q('savepoint reject');
  await assert.rejects(run, message);
  await q('rollback to reject');
  await q('release reject');
}
// Keep each candidate entirely inside a disposable suite transaction. Tests
// may run in any order against the same restored database without installing twice.
before(async () => {
  await db.connect();
  await q('begin');
  // Only the minimal disposable Auth fixture lacks these managed columns.
  await q('alter table auth.users add column if not exists deleted_at timestamptz, add column if not exists is_anonymous boolean default false');
  const sql = candidate();
  assert.ok(sql.startsWith('BEGIN;') && sql.endsWith('COMMIT;\n'));
  const body=sql.slice(6,-8);
  await q("update private.payment_configuration set provider_mode='sandbox'");
  await refused(()=>q(body),/gift_target_not_verified/);
  await q("update private.payment_configuration set provider_mode='live',canadian_currency_verified=true");
  await q(`update public.app_runtime_config set active=true,config_value='{"origin":"https://revitalizedacademy.com"}'
    where config_key='client_onboarding'`);
  await q(body);
  await refused(()=>q(body),/gift_existing_installation/);
});
after(async()=>{await q('rollback');await db.end();});
beforeEach(()=>q('savepoint one_case'));
afterEach(()=>q('set constraints all immediate; rollback to one_case; release one_case'));
const {createHash,createHmac}=require('node:crypto');
const {giftWorkflow}=require('../../netlify/functions/_shared/gift-workflow.mjs');
const {nmiWebhook}=require('../../netlify/functions/_shared/nmi-webhook.mjs');
const context={site:{id:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'},deploy:{context:'production',published:true,id:'a'.repeat(24)}};
const origin='https://revitalizedacademy.com';
const project='https://voalfpxiyznnqfcqcymd.supabase.co';
const fixture={
  CONTEXT:'production',SITE_ID:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',RVA_PAYMENTS_ORIGIN:origin,
  RVA_PAYMENTS_SUPABASE_URL:project,RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY:'offline-service',
  RVA_PAYMENTS_SUPABASE_ANON_KEY:'offline-public',RVA_PAYMENT_GATEWAY:'nmi',
  RVA_PAYMENTS_MODE:'live',RVA_PAYMENTS_ENABLED:'true',RVA_NMI_LIVE_MERCHANT_ID:'1373228',
  RVA_NMI_LIVE_CAD_PROCESSOR_ID:'8520429',RVA_NMI_LIVE_WEBHOOK_SIGNING_KEY:'offline-signing',
  RVA_NMI_LIVE_API_KEY:'offline-key',RVA_NMI_LIVE_TOKENIZATION_KEY:'offline-tokenization',
  RESEND_API_KEY:'offline-mail',REVITALIZED_EMAIL_FROM:'billing@example.invalid',
  RVA_GIFT_RELEASE:'gift-cad-v1',RVA_GIFT_REVERSALS:'original-full-v1',RVA_GIFT_CODE_KEY:'c'.repeat(64),
};
const env={get:name=>fixture[name]};
async function member(email) {
  const id=randomUUID();
  await q('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,email]);
  const contact=await value('select contact_id from public.profiles where user_id=$1',[id]);
  await q("update public.contacts set email=$2,country='CA',state='ON' where id=$1",[contact,email]);
  await q("insert into public.client_access(user_id,contact_id,status,activated_at,needs_onboarding_claim) values($1,$2,'active',now(),false)",[id,contact]);
  return {id,contact,email,email_confirmed_at:new Date().toISOString(),is_anonymous:false};
}
async function setup() {
  await q("update private.payment_configuration set enabled=true,provider_mode='live',canadian_currency_verified=true");
  await q(`update public.app_runtime_config set active=true,config_value='{"origin":"https://revitalizedacademy.com"}'
    where config_key='client_onboarding'`);
  await q('update private.gift_release set enabled=true,reversal_ready=true,deploy_id=$2,code_key_stamp=$1',[createHash('sha256').update(fixture.RVA_GIFT_CODE_KEY).digest('hex'),context.deploy.id]);
  const buyer=await member('buyer@example.invalid');
  const recipient=await member('recipient@example.invalid');
  const state={buyer,recipient,mails:[],charges:[],errors:[],actor:buyer};
  const fetcher=async (url,options)=>{
    if (url===project+'/auth/v1/user') return Response.json(state.actor);
    if (url===project+'/rest/v1/rpc/rva_gift_service') {
      const {p_action,p_data}=JSON.parse(options.body);
      await q('savepoint callback');
      try {
        await q('set local role service_role');
        const result=await value('select public.rva_gift_service($1,$2)',[p_action,p_data]);
        await q('reset role');
        await q('release callback');
        return Response.json(result);
      } catch (e) {
        state.errors.push(p_action+': '+e.message);
        await q('rollback to callback'); await q('release callback');
        return Response.json({message:'unavailable'},{status:409});
      }
    }
    if (url==='https://api.resend.com/emails') {
      state.mails.push(JSON.parse(options.body));
      if (state.ambiguous) throw new Error('offline timeout');
      return Response.json({id:randomUUID()});
    }
    if (url==='https://secure.nmi.com/api/query.php') {
      const type=options.body.get('report_type');
      let xml=type==='test_mode_status'?'<test_mode_enabled>0</test_mode_enabled>' :
        type==='profile'?'<account_details><test_mode_enabled>false</test_mode_enabled><account_status>Active</account_status><merchant_id>1373228</merchant_id></account_details><processors><processor id="8520429" alias="elavonemv"><status>Active</status><currencies>CAD</currencies></processor></processors>' :
        '<transaction><condition>pendingsettlement</condition><transaction_id>4501</transaction_id><order_id>'+state.ref+'</order_id><processor_id>8520429</processor_id><currency>CAD</currency><action><action_type>sale</action_type><amount>10.01</amount><success>1</success></action></transaction>';
      if (!type && state.settled) xml=xml.replace('pendingsettlement','complete').replace('</transaction>',
        '<action><action_type>settle</action_type><amount>10.01</amount><success>1</success></action></transaction>');
      if (!type && state.reversed==='void') xml=xml.replace('pendingsettlement','canceled').replace('</transaction>',
        '<action><action_type>void</action_type><amount>10.01</amount><success>1</success></action></transaction>');
      if (!type && state.reversed==='refund') xml='<transaction><condition>pendingsettlement</condition><transaction_id>4502</transaction_id><original_transaction_id>4501</original_transaction_id><order_id>'+state.ref+'</order_id><processor_id>8520429</processor_id><currency>CAD</currency><action><action_type>refund</action_type><amount>-10.01</amount><success>1</success></action></transaction>';
      return new Response('<nm_response>'+(state.malform?.(xml) ?? xml)+'</nm_response>');
    }
    if (url==='https://secure.nmi.com/api/transact.php') {
      if (options.body.get('type')!=='sale') {
        state.reversed=options.body.get('type');
        state.outbound=(state.outbound||[]).concat(Object.fromEntries(options.body));
        if (state.timeout) throw Error('offline timeout');
        return new Response('response=1&response_code=100&transactionid='+(state.reversed==='refund'?'4502':'4501')+'&type='+state.reversed+'&currency=CAD&amount=10.01');
      }
      state.charges.push(Object.fromEntries(options.body));
      state.ref=options.body.get('orderid');
      if (state.timeout) throw Error('offline timeout');
      return new Response('response=1&response_code=100&transactionid=4501&type=sale&currency=CAD&amount=10.01');
    }
    throw Error('unexpected mock route');
  };
  state.post=(name,data)=>giftWorkflow(env,{fetcher,context})(new Request(origin+'/api/gifts/'+name,{method:'POST',
    headers:{Origin:origin,'Content-Type':'application/json',Authorization:'Bearer offline-member-auth'},body:JSON.stringify(data)}));
  state.buy={nonce:randomUUID(),recipient:recipient.email,consent:true,cents:1001,token:'offline-payment-token'};
  state.event=(bad=false,suffix='')=>{
    const operation=state.reversed||'sale';
    const raw=JSON.stringify({event_type:'transaction.'+operation+'.success',event_id:'event-'+operation+suffix,event_body:{
      transaction_type:'cc',transaction_id:operation==='refund'?'4502':'4501',currency:'CAD',order_id:state.ref,features:{is_test_mode:false},
      action:{amount:operation==='refund'?'-10.01':'10.01',action_type:operation,response_code:'100'}}});
    const sig=createHmac('sha256',fixture.RVA_NMI_LIVE_WEBHOOK_SIGNING_KEY).update('n.'+raw).digest('hex');
    return nmiWebhook(env,{fetcher,context})(new Request(origin+'/api/payments/nmi-webhook',{method:'POST',
      headers:{'webhook-signature':bad?'bad':'t=n,s='+sig},body:raw}));
  };
  return state;
}
test('only signed, Query-matched funds issue the card and branded emails once',async()=>{
  const s=await setup();
  assert.equal((await s.post('buy',s.buy)).status,202,s.errors.join());
  assert.equal(s.charges.length,1);
  assert.equal(s.charges[0].customer_vault,undefined);
  assert.equal(s.charges[0].amount,'10.01');
  assert.equal((await s.post('buy',s.buy)).status,409);
  assert.equal(s.charges.length,1);
  assert.equal((await s.event(true)).status,401);
  assert.equal(s.mails.length,0);
  assert.equal((await s.event()).status,200,s.errors.join());
  assert.equal((await s.event()).status,200,s.errors.join());
  assert.equal(s.mails.length,2);
  assert.equal(s.mails[0].to[0],s.buyer.email);
  assert.equal(s.mails[1].to[0],s.recipient.email);
  assert.match(s.mails[1].html,/RVA-\w{4}-/);
  assert.doesNotMatch(s.mails[0].html,/RVA-\w{4}-/);
  for (const m of s.mails) assert.match(m.html,/revitalized-logo-dark/);
  assert.equal(await value('select count(*)::int from private.gift_live_notices where provider_ack is not null'),2);
  assert.equal(await value('select count(*)::int from private.nmi_payment_ledger'),1);
});
async function invoice(person,cents) {
  const id=randomUUID(), req=randomUUID();
  await q(`insert into private.payment_requests(id,contact_id,token_hash,nonce,product,description,payer_name,
      payer_email,country,currency,merchant_route,provider_mode,plan,total_cents)
      values($1,$2,encode(extensions.gen_random_bytes(32),'hex'),gen_random_uuid(),'custom','Invoice','Member',
      $3,'CA','CAD','CA_NMI','live','one_time',$4)`,[req,person.contact,person.email,cents]);
  await q('insert into private.payment_installments(request_id,number,amount_cents,due_at) values($1,1,$2,now())',[req,cents]);
  await q(`insert into private.payment_invoices(id,contact_id,created_by,nonce,description,total_cents,country,currency,payment_request_id,sent_at)
    values($1,$2,$3,gen_random_uuid(),'Local invoice',$4,'CA','CAD',$5,now())`,[id,person.contact,person.id,cents,req]);
  return id;
}
test('verified recipient pays two invoices exactly once. No extra cash sale, no negative balances',async()=>{
  const s=await setup();
  assert.equal((await s.post('buy',s.buy)).status,202);
  assert.equal((await s.event()).status,200,s.errors.join());
  const code=s.mails[1].html.match(/RVA-(?:\w{4}-){3}\w{4}/)[0];
  const invoice1=await invoice(s.recipient,1000),invoice2=await invoice(s.recipient,1);
  const data={invoice:invoice1,code,cents:1000,consent:true};
  assert.equal((await s.post('redeem',data)).status,409);
  s.actor=s.recipient;
  const list=await (await s.post('invoices',{})).json();
  assert.equal(list.invoices.length,2);
  assert.equal((await s.post('redeem',{...data,cents:999})).status,409);
  assert.equal((await s.post('redeem',{...data,consent:false})).status,400);
  const first=await s.post('redeem',data);
  assert.equal(first.status,200,s.errors.join());
  assert.deepEqual(await first.json(),{applied_cents:1000,balance_cents:1});
  assert.equal((await s.post('redeem',data)).status,409);
  const result=await (await s.post('redeem',{...data,cents:1,invoice:invoice2})).json();
  assert.deepEqual(result,{applied_cents:1,balance_cents:0});
  assert.equal(await value("select count(*)::int from private.payment_invoices i where private.payment_invoice_snapshot(i)->>'status'='paid'"),2);
  assert.equal(await value('select sum(signed_cents)::integer from private.gift_live_entries'),0);
  assert.equal(await value('select sum(signed_amount_cents)::integer from private.nmi_payment_ledger'),1001);
  assert.equal(s.charges.length,1);
  await refused(()=>q(`insert into private.nmi_payment_attempts(contact_id,payment_request_id,installment_id,purpose,
      provider_mode,currency,amount_cents,original_attempt_id)
    select contact_id,payment_request_id,installment_id,'refund','live','CAD',1001,id from private.nmi_payment_attempts`),/gift_locked/);
});
test('client roles cannot invoke the service, mismatched environment or release denies purchases',async()=>{
  for (const role of ['anon','authenticated']) {
    assert.equal(await value("select has_function_privilege($1,'public.rva_gift_service(text,jsonb)','EXECUTE')",[role]),false);
  }
  const s=await setup();
  await q('update private.gift_release set enabled=false');
  assert.equal((await s.post('buy',s.buy)).status,409);
  await q('update private.gift_release set enabled=true,code_key_stamp=repeat(\'d\',64)');
  assert.equal((await s.post('buy',s.buy)).status,409);
  assert.equal(s.charges.length,0);
});
test('payment transport ambiguity stays locked even under a fresh browser nonce',async()=>{
  const s=await setup();
  s.timeout=true;
  assert.deepEqual(await (await s.post('buy',s.buy)).json(),{status:'review_required'});
  assert.equal((await s.post('buy',{...s.buy,nonce:randomUUID()})).status,409);
  assert.equal(s.charges.length,1);
  assert.equal(await value('select count(*)::int from private.gift_live_entries'),0);
  assert.equal(s.mails.length,0);
});
test('receipt timeout retains the delivery claim across duplicate webhooks',async()=>{
  const s=await setup();
  s.ambiguous=true;
  await s.post('buy',s.buy);
  assert.equal((await s.event()).status,503);
  s.ambiguous=false;
  assert.equal((await s.event()).status,200);
  assert.equal(s.mails.filter(m=>m.to[0]===s.buyer.email).length,1);
  assert.equal(await value("select count(*)::int from private.gift_live_notices where kind='buyer' and claimed_at is not null and accepted_at is null"),1);
});
test('a signed event with the wrong Query amount cannot issue credit or send a receipt',async()=>{
  const s=await setup();
  await s.post('buy',s.buy);
  s.malform=xml=>xml.replace('10.01','10.02');
  assert.equal((await s.event()).status,503);
  assert.equal(await value('select count(*)::int from private.gift_live_entries'),0);
  assert.equal(s.mails.length,0);
});
test('before submission reject recipient substitution, unverified sessions, raw data and bad merchant evidence',async()=>{
  const s=await setup();
  for (const payload of [{consent:false},{token:'4111111111111111'},{cents:1},{recipient:s.buyer.email},
      {recipient:'nobody@example.invalid'},{actor:s.recipient.id},{amount_cents:500}]) {
    assert.ok((await s.post('buy',{...s.buy,...payload})).status>=400);
  }
  s.actor={...s.buyer,is_anonymous:true};
  assert.equal((await s.post('buy',s.buy)).status,403);
  s.actor=s.buyer;
  for (const change of [
    xml=>xml.replace('1373228','1111112'),xml=>xml.replace('8520429','8520428'),
    xml=>xml.replace('false','true'),xml=>xml.replace('CAD','USD'),
    xml=>xml.replace('</account_details>','<merchant_id>1373228</merchant_id></account_details>'),
  ]) {
    s.malform=change;
    assert.equal((await s.post('buy',s.buy)).status,503);
  }
  assert.equal(s.charges.length,0);
  assert.equal(s.mails.length,0);
});
test('replayed approvals with a new nonce and a switched recipient both remain blocked',async()=>{
  const s=await setup();
  assert.equal((await s.post('buy',s.buy)).status,202);
  await q('update auth.users set email=$1 where id=$2',['changed@example.invalid',s.recipient.id]);
  assert.equal((await s.event()).status,503);
  assert.equal(s.mails.length,1);
  assert.equal(s.mails[0].to[0],s.buyer.email);
  await q('update auth.users set email=$1 where id=$2',[s.recipient.email,s.recipient.id]);
  assert.equal((await s.event()).status,200);
  assert.equal(s.mails.length,2);
  assert.equal((await s.post('buy',{...s.buy,nonce:randomUUID()})).status,409);
  assert.equal(s.charges.length,1);
});
test('only the pinned deployment can use the code key, repeated incorrect redemptions are limited',async()=>{
  const s=await setup();
  await q("update private.gift_release set deploy_id=repeat('f',24)");
  assert.equal((await s.post('buy',s.buy)).status,409);
  assert.equal(s.charges.length,0);
  await q('update private.gift_release set deploy_id=$1',[context.deploy.id]);
  const data={code:'RVA-ABCD-EFGH-JKLM-NPQR',consent:true,invoice:randomUUID(),cents:100};
  for (let n=0;n<12;n++) assert.equal((await s.post('redeem',data)).status,409);
  assert.equal((await s.post('redeem',data)).status,429);
});

async function staffFixture(s) {
  const id=randomUUID();
  const email='finance@example.invalid';
  await q("insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",[id,email]);
  await q("insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope) values($1,'owner','active','complete','all')",[id]);
  await q("update public.staff_access set onboarding_status='complete' where user_id=$1",[id]);
  for (const permission of ['finance.manage','crm.view']) {
    await q("insert into public.staff_permission_catalog(permission_key,label,category) values($1,$1,'Finance') on conflict do nothing",[permission]);
    await q("insert into public.staff_role_permission_defaults(role,permission_key,allowed) values('owner',$1,true) on conflict(role,permission_key) do update set allowed=true",[permission]);
  }
  s.actor={id,email,email_confirmed_at:new Date().toISOString(),is_anonymous:false};
}
for (const kind of ['void','refund']) {
  test('staff '+kind+' uses the unspent original, signed confirmation and one branded notice',async()=>{
    const s=await setup();
    await s.post('buy',s.buy);
    await s.event();
    const data={id:s.ref.slice(5),kind,cents:1001,approved:true};
    const send=change=>s.post('staff-reverse',{...data,...change});
    assert.equal((await send()).status,409);
    const attempt=await value('select funding_attempt from private.gift_live_orders');
    assert.equal((await s.post('staff-order',{attempt})).status,409);
    await staffFixture(s);
    const summary=await (await s.post('staff-order',{attempt})).json();
    assert.deepEqual(summary,{id:data.id,cents:data.cents,currency:'CAD',status:'issued'});
    assert.equal((await send({cents:1000})).status,409);
    assert.equal((await send({approved:false})).status,400);
    s.settled=kind==='void';
    assert.equal((await send()).status,409);
    assert.equal(s.outbound,undefined);
    s.settled=kind==='refund';
    assert.equal((await send()).status,202,s.errors.join());
    assert.equal((await send()).status,409);
    assert.equal(s.outbound.length,1);
    assert.equal(s.outbound[0].transactionid,'4501');
    assert.equal(s.outbound[0].amount,kind==='void'?undefined:'10.01');
    assert.equal(await value('select status from private.gift_live_orders'),'reversing');
    assert.equal(s.mails.length,2);
    assert.equal((await s.event(true)).status,401);
    assert.equal((await s.event()).status,200,s.errors.join());
    assert.equal((await s.event()).status,200,s.errors.join());
    assert.equal(await value('select sum(signed_amount_cents)::integer from private.nmi_payment_ledger'),0);
    assert.equal(await value('select sum(signed_cents)::integer from private.gift_live_entries'),0);
    assert.equal(await value('select balance_cents from private.gift_live_orders'),0);
    assert.equal(s.mails.length,3);
    assert.deepEqual(s.mails[2].to,[s.buyer.email]);
    assert.match(s.mails[2].html,/revitalized-logo-dark/);
    assert.match(s.mails[2].html,kind==='void'?/Void confirmation/:/Refund receipt/);
    assert.doesNotMatch(s.mails[2].html,/RVA-\w{4}-/);
  });
}
test('gift funding is unavailable before reversal readiness and no generic reversal can claim an unspent gift',async()=>{
  const s=await setup();
  await q('update private.gift_release set reversal_ready=false');
  assert.equal((await s.post('buy',s.buy)).status,409);
  assert.equal(s.charges.length,0);
  await q('update private.gift_release set reversal_ready=true');
  await s.post('buy',s.buy);
  await s.event();
  await staffFixture(s);
  const attempt=await value('select funding_attempt from private.gift_live_orders');
  await refused(()=>q("select public.nmi_payment_command('reversal_claim',$1)",[{
    actor_id:s.actor.id,attempt_id:attempt,purpose:'void',provider_mode:'live',
  }]),/gift_locked/);
  assert.equal(await value('select count(*)::int from private.nmi_payment_attempts'),1);
  await q("update public.staff_access set status='suspended' where user_id=$1",[s.actor.id]);
  assert.equal((await s.post('staff-reverse',{id:s.ref.slice(5),kind:'void',cents:1001,approved:true})).status,409);
  assert.equal(s.outbound,undefined);
});
test('an ambiguous refund freezes the original and requires the exact linked Query before one negative posting',async()=>{
  const s=await setup();
  await s.post('buy',s.buy);
  await s.event();
  await staffFixture(s);
  s.settled=true;
  s.timeout=true;
  const data={id:s.ref.slice(5),kind:'refund',cents:1001,approved:true};
  assert.deepEqual(await (await s.post('staff-reverse',data)).json(),{status:'review_required'});
  assert.equal((await s.post('staff-reverse',data)).status,409);
  assert.equal(s.outbound.length,1);
  s.malform=xml=>xml.replace('>4501<','>4901<');
  assert.equal((await s.event()).status,503);
  assert.equal(await value('select status from private.gift_live_orders'),'reversing');
  assert.equal(await value('select sum(signed_amount_cents)::int from private.nmi_payment_ledger'),1001);
  assert.equal(s.mails.length,2);
  s.malform=null;
  assert.equal((await s.event()).status,200);
  assert.equal(await value('select sum(signed_amount_cents)::int from private.nmi_payment_ledger'),0);
  assert.equal(s.outbound.length,1);
  assert.equal(s.mails.length,3);
});

test('atomic gift package installs held, refuses reinstallation and issues no balances',async()=>{
  assert.equal(await value('select not enabled and not reversal_ready and deploy_id is null and code_key_stamp is null from private.gift_release'),true);
  assert.equal(await value('select count(*)::int from private.gift_live_orders'),0);
  await refused(()=>q("select public.rva_gift_service('ready','{}')"),/gift_disabled/);
});

test('a contact change holds delivery and redemption until the rightful member receives the code',async()=>{
  const s=await setup();
  assert.equal((await s.post('buy',s.buy)).status,202);
  await q("update public.contacts set email='other@example.invalid' where id=$1",[s.recipient.contact]);
  assert.equal((await s.event()).status,503);
  assert.equal(s.mails.length,1);
  assert.equal(s.mails[0].to[0],s.buyer.email);
  await q('update public.contacts set email=$1 where id=$2',[s.recipient.email,s.recipient.contact]);
  assert.equal((await s.event(false,'-different')).status,503);
  assert.equal(s.mails.length,1);
  await q('savepoint unclaimed');
  await q('update public.client_access set needs_onboarding_claim=true where user_id=$1',[s.recipient.id]);
  assert.equal((await s.event()).status,503);
  assert.equal(s.mails.length,1);
  await q('rollback to unclaimed');
  assert.equal((await s.event()).status,200);
  assert.equal(s.mails.length,2);
  assert.equal(s.mails[1].to[0],s.recipient.email);
  const code=s.mails[1].html.match(/RVA-(?:\w{4}-){3}\w{4}/)[0];
  s.actor=s.recipient;
  const data={invoice:await invoice(s.recipient,1001),code,cents:1001,consent:true};
  await q('savepoint uncertain');
  await q("update private.gift_live_notices set provider_ack=null where kind='recipient'");
  assert.equal((await s.post('redeem',data)).status,409);
  assert.equal(await value('select balance_cents from private.gift_live_orders'),1001);
  await q('rollback to uncertain');
  assert.equal((await s.post('redeem',data)).status,200);
  assert.equal((await s.post('redeem',data)).status,409);
  assert.equal(s.charges.length,1);
  assert.equal(s.mails.length,2);
});

test('missing numeric account or instance never creates an order or reaches the payment transport',async()=>{
  const s=await setup();
  for(const change of [xml=>xml.replace(/<merchant_id>\d+<\/merchant_id>/,''),
    xml=>xml.replace('id="8520429" ',''),xml=>xml.replace('elavonemv','another'),
    xml=>xml.replace('<status>Active</status>','')]) {
    s.malform=change;
    assert.equal((await s.post('buy',s.buy)).status,503);
  }
  assert.equal(await value('select count(*)::int from private.gift_live_orders'),0);
  assert.equal(s.charges.length,0);
  assert.equal(s.mails.length,0);
});
