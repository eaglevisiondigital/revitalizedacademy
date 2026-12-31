'use strict';
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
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
async function install(file) {
  const sql=readFileSync(resolve(__dirname,'../../scripts/billing',file),'utf8');
  const body=sql.match(/^(?:--[^\n]*\n)*BEGIN;([\s\S]+)COMMIT;\s*$/);
  assert.ok(body,'expected a single candidate transaction');
  await q(body[1]);
}
before(async () => {
  await db.connect();
  await q('begin');
  // Only the minimal disposable Auth fixture lacks these managed columns.
  await q('alter table auth.users add column if not exists deleted_at timestamptz, add column if not exists is_anonymous boolean default false');
  await install('gift-live.sql');
});
after(async()=>{await q('rollback');await db.end();});
beforeEach(()=>q('savepoint one_case'));
afterEach(()=>q('set constraints all immediate; rollback to one_case; release one_case'));
test('private only, all eight functions and four tables closed to client and service roles', async () => {
  for (const role of ['anon','authenticated','service_role']) {
    assert.equal(await value("select count(*)::int from pg_proc where pronamespace='private'::regnamespace and proname like 'gift_live_%' and not prosecdef and not has_function_privilege($1,oid,'execute')",[role]), 8);
    assert.equal(await value("select count(*)::int from pg_class where relnamespace='private'::regnamespace and relkind='r' and relname like 'gift_live_%' and relrowsecurity and not has_table_privilege($1,oid,'select,insert,update,delete')",[role]), 4);
  }
  assert.equal(await value('select private.gift_live_ready()'),false);
});

// No HTTP or gateway client. These rows exercise the same ledger projection
// triggers as an approved payment command, only in the disposable database.
const login = user => q("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role','authenticated',true)",[user]);
const email='member@example.invalid';
const digest='a'.repeat(64);
const post=(g, version=0, attempt=g.attempt, event='funded') =>
  q('select private.gift_live_post($1,$2,$3,$4)',[g.order,version,attempt,event]);
const freeze=(g,version=1,kind='refund') => q('select private.gift_live_freeze($1,$2,$3)',[g.order,version,kind]);
const claim=(g,version,kind) => value('select private.gift_live_claim_notice($1,$2,$3)',[g.order,version,kind]);
const ack=key => value('select private.gift_live_accepted($1)',[key]);
const reserve=(g,due,cents,version=1,consent=true,hash=digest) =>
  value('select private.gift_live_reserve($1,$2,$3,$4,$5,$6)',[g.order,version,hash,due.request,cents,consent]);
const finish=(g,allocation,version=2) => q('select private.gift_live_finish($1,$2,$3)',[g.order,version,allocation]);
const balance=g => value('select balance_cents from private.gift_live_orders where id=$1',[g.order]);
async function request(g,cents,gift=false) {
  const request=randomUUID(), installment=randomUUID();
  await q(`insert into private.payment_requests(id,contact_id,token_hash,nonce,product,description,payer_name,
    payer_email,country,currency,merchant_route,provider_mode,plan,total_cents,internal_reference,expires_at)
    values($1,$2,encode(extensions.gen_random_bytes(32),'hex'),$3,'custom','Local only','Member',$4,
    'CA','CAD','CA_NMI','live','one_time',$5,$6,now()+interval '1 hour')`,
    [request,g.contact,gift ? g.order : randomUUID(),email,cents,gift ? 'gift-'+g.order : null]);
  await q(`insert into private.payment_installments(id,request_id,number,amount_cents,due_at)
    values($1,$2,1,$3,now())`,[installment,request,cents]);
  if (!gift) await q(`insert into private.payment_invoices(contact_id,created_by,nonce,description,total_cents,country,currency,payment_request_id,sent_at)
    values($1,$2,gen_random_uuid(),'Local only',$3,'CA','CAD',$4,now())`,[g.contact,g.staff,cents,request]);
  return {request,installment,cents};
}
async function payment(g,due,reference,tx,operation='sale',amount=due.cents) {
  return value(`insert into private.nmi_payment_attempts(reference,contact_id,payment_request_id,installment_id,purpose,
      provider_mode,currency,amount_cents,original_attempt_id,status,provider_transaction_id,occurred_at,created_at)
    values($1,$2,$3,$4,$5,'live','CAD',$6,$7,'succeeded',$8,clock_timestamp(),clock_timestamp()) returning id`,
    [reference,g.contact,due.request,due.installment,operation,amount,operation==='sale' ? null : g.attempt,tx]);
}
async function inbox(attempt,event,reference,amount,operation='sale') {
  await q(`insert into private.nmi_webhook_inbox(provider_mode,event_id,operation,outcome,provider_transaction_id,
      reference,amount_cents,currency,attempt_id)
    select 'live',$1,purpose,$2,provider_transaction_id,$3,$4,'CAD',id from private.nmi_payment_attempts where id=$5`,
    [event,{sale:'paid',refund:'refunded',void:'voided'}[operation],reference,amount,attempt]);
}
async function setup(funded=true) {
  const g={order:randomUUID(),staff:randomUUID(),user:randomUUID()};
  g.reference='gift-'+g.order;
  await q("update private.payment_configuration set enabled=true,provider_mode='live',canadian_currency_verified=true");
  await q(`update public.app_runtime_config set active=true,config_value='{"origin":"https://revitalizedacademy.com"}'
    where config_key='client_onboarding'`);
  await q("insert into auth.users(id,email,email_confirmed_at) values($1,$2,now()),($3,'staff@example.invalid',now())",[g.user,email,g.staff]);
  g.contact=await value('select contact_id from public.profiles where user_id=$1',[g.user]);
  await q("insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope) values($1,'owner','active','complete','all')",[g.staff]);
  await q("update public.staff_access set onboarding_status='complete' where user_id=$1",[g.staff]);
  for (const permission of ['finance.manage','crm.view']) {
    await q("insert into public.staff_permission_catalog(permission_key,label,category) values($1,$1,'Finance') on conflict do nothing",[permission]);
    await q("insert into public.staff_role_permission_defaults(role,permission_key,allowed) values('owner',$1,true) on conflict(role,permission_key) do update set allowed=true",[permission]);
  }
  await q("insert into public.client_access(user_id,contact_id,status,activated_at,needs_onboarding_claim) values($1,$2,'active',now(),false)",[g.user,g.contact]);
  await login(g.user);
  g.due=await request(g,1001,true);
  g.attempt=await payment(g,g.due,g.reference,'400');
  await q(`insert into private.gift_live_orders(id,funding_attempt,amount_cents,currency,provider_mode,
    purchaser_email,recipient_email,consent_at,code_hash,code_last4)
    values($1,$2,$3,'CAD','live',$4,'recipient@example.invalid',now(),$5,'ABCD')`,
    [g.order,g.attempt,g.due.cents,email,digest]);
  if (funded) {
    await inbox(g.attempt,'funded',g.reference,g.due.cents);
    await post(g);
  }
  return g;
}
test('only a matching persisted live payment and event may issue once', async () => {
  const g=await setup(false);
  await refused(()=>post(g),/gift_event_mismatch/);
  await inbox(g.attempt,'wrong',g.reference,1000);
  await refused(()=>post(g,0,g.attempt,'wrong'),/gift_event_mismatch/);
  await inbox(g.attempt,'funded',g.reference,1001);
  await post(g);
  await refused(()=>post(g),/no rows/);
  assert.equal(await balance(g),1001);
  assert.equal(await value('select count(*)::int from private.gift_live_entries'),1);
  assert.equal(await value('select count(*)::int from private.gift_live_notices'),2);
});
test('member, code, independent consent, current quote and live CAD configuration are all required', async () => {
  const g=await setup();
  const due=await request(g,310);
  await refused(()=>reserve(g,due,310,1,false),/gift_unavailable/);
  await refused(()=>reserve(g,due,310,1,true,'b'.repeat(64)),/no rows/);
  await refused(()=>reserve(g,due,309),/gift_quote_unavailable/);
  await login(g.staff);
  await refused(()=>reserve(g,due,310),/gift_member_unavailable/);
  await login(g.user);
  await q('update auth.users set is_anonymous=true where id=$1',[g.user]);
  await refused(()=>reserve(g,due,310),/gift_member_unavailable/);
  await q('update auth.users set is_anonymous=false,email_confirmed_at=null where id=$1',[g.user]);
  await refused(()=>reserve(g,due,310),/gift_member_unavailable/);
  await q('update auth.users set email_confirmed_at=now() where id=$1',[g.user]);
  await q("update private.payment_configuration set provider_mode='sandbox'");
  await refused(()=>reserve(g,due,310),/gift_unavailable/);
  await q("update private.payment_configuration set provider_mode='live'");
  await q("update private.payment_requests set expires_at=now()-interval '1 minute' where id=$1",[due.request]);
  await refused(()=>reserve(g,due,310),/no rows/);
  assert.equal(await balance(g),1001);
  assert.equal(await value('select count(*)::int from private.gift_live_allocations'),0);
});
async function paidProjection(due) {
  // Stands in for the missing authoritative gift payment projection.
  await q("update private.payment_installments set status='paid',paid_at=clock_timestamp() where id=$1",[due.installment]);
  await q("update private.payment_requests set status='paid' where id=$1",[due.request]);
}
test('two exact debits exhaust 1001 cents once. Active reservations block reversals and competing spends', async () => {
  const g=await setup();
  const first=await request(g,1000), last=await request(g,1);
  const held=await reserve(g,first,1000);
  await refused(()=>finish(g,held),/no rows/);
  await refused(()=>reserve(g,last,1,2),/unique constraint/);
  await login(g.staff);
  await refused(()=>freeze(g,2),/gift_reversal_unavailable/);
  await login(g.user);
  await paidProjection(first);
  await finish(g,held);
  assert.equal(await balance(g),1);
  await refused(()=>finish(g,held,3),/no rows/);
  await login(g.staff);
  await refused(()=>freeze(g,3),/no rows/);
  await login(g.user);
  const second=await reserve(g,last,1,3);
  await paidProjection(last);
  await finish(g,second,4);
  assert.equal(await balance(g),0);
  await refused(()=>claim(g,5,'recipient'),/gift_delivery_unavailable/);
  assert.equal(await value('select sum(signed_cents)::int from private.gift_live_entries'),0);
});
test('split holds all credit until a unique, matching signed remainder is present', async () => {
  const g=await setup();
  const due=await request(g,1002);
  const held=await reserve(g,due,1001);
  const reference='gift-balance-'+held;
  const attempt=await payment(g,due,reference,'405','sale',1);
  await refused(()=>finish(g,held),/gift_remainder_unverified/);
  await inbox(attempt,'wrong',reference,2);
  await refused(()=>finish(g,held),/gift_remainder_unverified/);
  assert.equal(await balance(g),1001);
  await inbox(attempt,'exact',reference,1);
  await finish(g,held);
  assert.equal(await balance(g),0);
  assert.equal(await value("select remainder_cents from private.gift_live_allocations where state='redeemed'"),1);
});
test('an ambiguous delivery holds its claim, prevents resend and blocks a reversal', async () => {
  const g=await setup();
  const key=await claim(g,1,'recipient');
  assert.equal(key,'rva-gift-'+g.order+'-recipient');
  await refused(()=>claim(g,2,'recipient'),/no rows/);
  await login(g.staff);
  await refused(()=>freeze(g,2),/gift_reversal_unavailable/);
  assert.equal(await ack(key),true);
  assert.equal(await ack(key),false);
  await freeze(g,2);
  await refused(()=>claim(g,3,'buyer'),/no rows/);
});
for (const kind of ['refund','void']) {
  test(kind+' freezes first, requires matching original and event, queues once', async () => {
    const g=await setup();
    await refused(()=>freeze(g,1,kind),/gift_reversal_unavailable/);
    await login(g.staff);
    await freeze(g,1,kind);
    const attempt=await payment(g,g.due,'reversal-'+g.order,'401',kind);
    await refused(()=>post(g,2,attempt,'reversed'),/gift_event_mismatch/);
    await inbox(attempt,'reversed',g.reference,1001,kind);
    await post(g,2,attempt,'reversed');
    await refused(()=>post(g,3,attempt,'reversed'),/no rows/);
    assert.equal(await balance(g),0);
    assert.equal(await value('select sum(signed_cents)::int from private.gift_live_entries'),0);
    assert.equal(await value('select sum(signed_amount_cents)::int from private.nmi_payment_ledger'),0);
    assert.equal(await claim(g,3,kind),'rva-gift-'+g.order+'-'+kind);
    await refused(()=>claim(g,4,kind),/no rows/);
    await refused(()=>claim(g,4,'recipient'),/no rows/);
  });
}
