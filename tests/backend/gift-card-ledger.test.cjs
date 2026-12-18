'use strict';

const {before, after, test} = require('node:test');
const assert = require('node:assert/strict');
const {createHash, randomUUID} = require('node:crypto');
const {Client} = require('pg');

// The backend runner creates a separate disposable database for this file.
// Independent sessions are needed to exercise actual row locks.
if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGHOST !== '127.0.0.1' || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE) {
  throw Error('Disposable loopback database required');
}

const db = new Client();
const worker = new Client();
const api = new Client();
const clients = [db, worker, api];
const scalar = async (client, sql, values) => Object.values((await client.query(sql, values)).rows[0])[0];
const command = (action, data, client = api) => scalar(client, 'select public.gift_card_command($1,$2)', [action,data]);
const issue = (data, client = db) => scalar(client, "select private.gift_card_issue('purchase',$1)", [data]);
const balance = code_hash => command('balance', {code_hash});
const hold = (client, code, currency, amount, type, id, installment = null) =>
  scalar(client, "select private.gift_card_hold($1,$2,$3,$4,$5,'member',$6)", [code,currency,amount,type,id,installment]);
const settle = (client, type, id, paid, installment = null) =>
  scalar(client, 'select private.gift_card_settle($1,$2,$3,$4)', [type,id,paid,installment]);
const digest = () => createHash('sha256').update(randomUUID()).digest('hex');
const card = (overrides = {}) => ({
  order_id: randomUUID(), code_hash: digest(), code_last4: 'XB4N', amount_cents: 26700, currency: 'CAD',
  purchaser_name: 'Payer', purchaser_email: 'buyer@example.invalid',
  recipient_name: 'Test Recipient', recipient_email: 'recipient@example.invalid', recipient_message: 'For you',
  ...overrides,
});

async function user(role, status = 'active', scope = 'all') {
  const id = randomUUID();
  await db.query('insert into auth.users(id,email,email_confirmed_at) values ($1,$2,now())', [id,id+'@example.invalid']);
  if (role) {
    await db.query(`insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope)
      values ($1,$2,$3,'complete',$4)`, [id,role,status,scope]);
    await db.query("update public.staff_access set onboarding_status='complete' where user_id=$1", [id]);
  }
  return id;
}

before(async () => {
  await Promise.all(clients.map(c => c.connect()));
  await api.query('set role service_role');
  await db.query("update private.payment_configuration set enabled=true,provider_mode='sandbox'");
  for (const key of ['finance.view','finance.manage']) {
    await db.query(`insert into public.staff_permission_catalog(permission_key,label,category)
      values ($1,$1,'Finance') on conflict do nothing`, [key]);
    for (const role of ['owner','admin','financial','support','coach']) {
      await db.query(`insert into public.staff_role_permission_defaults(role,permission_key,allowed)
        values ($1,$2,true) on conflict (role,permission_key) do update set allowed=true`, [role,key]);
    }
  }
});
after(() => Promise.all(clients.map(c => c.end())));

test('staff commands and public balance require enabled TEST billing in the database', async () => {
  const actor_id = await user('owner');
  try {
    for (const [enabled,mode] of [[false,'sandbox'],[true,'live']]) {
      await db.query('update private.payment_configuration set enabled=$1,provider_mode=$2',[enabled,mode]);
      await assert.rejects(command('list',{actor_id}), /payments_unavailable/);
      await assert.rejects(balance(digest()), /payments_unavailable/);
    }
  } finally {
    await db.query("update private.payment_configuration set enabled=true,provider_mode='sandbox'");
  }
});

test('private tables have RLS, no client grants, and no client role can call an internal issue or spend function', async () => {
  const owner = await user('owner');
  for (const role of ['anon','authenticated','service_role']) {
    for (const table of ['gift_cards','gift_card_ledger','gift_card_audit','gift_card_holds']) {
      assert.equal(await scalar(db, `select relrowsecurity and
        not has_table_privilege($1,oid,'select,insert,update,delete,truncate') from pg_class where oid=$2::regclass`,
        [role,'private.'+table]), true);
    }
    await worker.query('set role '+role);
    try {
      if (role !== 'service_role') {
        await assert.rejects(command('list',{actor_id:owner},worker), {code:'42501'});
        await assert.rejects(command('balance',{code_hash:digest()},worker), {code:'42501'});
      }
      await assert.rejects(issue(card(),worker), {code:'42501'});
      await assert.rejects(hold(worker,digest(),'CAD',1000,'invoice',randomUUID()), {code:'42501'});
      await assert.rejects(settle(worker,'invoice',randomUUID(),true), {code:'42501'});
    } finally {
      await worker.query('reset role');
    }
  }
});

test('service RPC rechecks each staff action and rejects members, disabled and out-of-scope actors', async () => {
  const revoked = await user('owner');
  await db.query(`insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by)
    values ($1,'finance.manage',false,$1)`, [revoked]);
  for (const actor_id of [null, await user(null), await user('coach'), await user('support'),
    await user('owner','inactive'), await user('admin','active','assigned'), revoked]) {
    for (const action of ['authorize','list','detail','void','resend','issue']) {
      await assert.rejects(command(action,{actor_id}), {code:'42501',message:'gift_card_forbidden'});
    }
  }
  for (const role of ['owner','admin','financial']) {
    const actor_id = await user(role);
    assert.deepEqual(await command('authorize',{actor_id}), {authorized:true});
    await db.query("update public.staff_access set status='inactive' where user_id=$1", [actor_id]);
    await assert.rejects(command('list',{actor_id}), {code:'42501'});
  }
});

test('manual USD issue, search, rotation and void have staff attribution and mandatory reasons', async () => {
  const actor_id = await user('admin');
  const data = card({
    actor_id, currency:'USD', amount_cents:5000, request_id:randomUUID(), reason:'  Staff giveaway  ',
    code_last4:'K67Q', purchaser_email:null, purchaser_name:null, order_id:null,
  });
  await assert.rejects(command('issue',{...data,reason:'  '}), /gift_card_reason_required/);
  await assert.rejects(command('issue',{...data,reason:'\n\t'}), /gift_card_reason_required/);
  for (const amount_cents of [999,100001]) {
    await assert.rejects(command('issue',{...data,amount_cents}), /invalid_request/);
  }
  await assert.rejects(command('purchase',data), /invalid_request/);
  const {card:manual} = await command('issue',data);
  const {id} = manual;
  assert.equal(manual.created_by,actor_id);
  assert.equal(manual.source,'manual');
  assert.equal(manual.balance_cents,5000);
  assert.equal('code_hash' in manual,false);
  await assert.rejects(command('issue',{...data,code_hash:digest()}), /gift_card_duplicate_issue/);
  for (const search of ['k67q','test recipient','RECIPIENT@EXAMPLE.INVALID']) {
    const {cards} = await command('list',{actor_id,search,status:'active'});
    assert.ok(cards.some(c => c.id === id));
    assert.ok(cards.every(c => !('code_hash' in c)));
  }
  assert.deepEqual(await command('list',{actor_id,status:'voided',search:'K67Q'}),{cards:[],total:0});
  const replacement = digest();
  await command('resend',{actor_id,id,expected_updated_at:manual.updated_at,code_hash:replacement,code_last4:'78TG'});
  await assert.rejects(balance(data.code_hash), /gift_card_invalid/);
  assert.deepEqual(await balance(replacement),{currency:'USD',balance_cents:5000,status:'active'});
  await assert.rejects(command('void',{actor_id,id}), /gift_card_reason_required/);
  const {card:voided} = await command('void',{actor_id,id,reason:'Duplicate promotion'});
  await assert.rejects(command('resend',{actor_id,id,expected_updated_at:voided.updated_at,
    code_hash:digest(),code_last4:'56AB'}), /gift_card_invalid/);
  await assert.rejects(hold(db,replacement,'USD',5000,'invoice',randomUUID()), /gift_card_invalid/);
  assert.deepEqual(await balance(replacement),{currency:'USD',balance_cents:0,status:'voided'});
  const {ledger} = await command('detail',{actor_id,id});
  assert.deepEqual(ledger.map(e => [e.entry_type,e.amount_cents,e.balance_after_cents,e.note,e.actor]),[
    ['issue_manual',5000,5000,'Staff giveaway',actor_id], ['void',-5000,0,'Duplicate promotion',actor_id],
  ]);
  const audit = await db.query('select action from private.gift_card_audit where actor_id=$1 order by created_at', [actor_id]);
  assert.deepEqual(audit.rows.map(r => r.action), ['issue','list','list','list','list','resend','void','detail']);
});

test('two staff resends from the same ledger view rotate the code exactly once', async () => {
  const original = card();
  const {card:{id,updated_at}} = await issue(original);
  const payloads = await Promise.all(['owner','admin'].map(async (role,i) => ({
    id, actor_id:await user(role), expected_updated_at:updated_at, code_hash:digest(), code_last4:i ? 'K8TM' : 'D6JA',
  })));
  for (const expected_updated_at of [undefined,null,'bad-version']) {
    await assert.rejects(command('resend',{...payloads[0],expected_updated_at}), /gift_card_changed/);
  }
  await worker.query('set role service_role');
  try {
    const results = await Promise.allSettled(payloads.map((payload,i) => command('resend',payload,i ? worker : api)));
    const winner = results.findIndex(r => r.status === 'fulfilled');
    assert.notEqual(winner,-1);
    assert.equal(results[1-winner].reason.message,'gift_card_changed');
    assert.notEqual(results[winner].value.card.updated_at,updated_at);
    await assert.rejects(command('resend',payloads[winner]), /gift_card_changed/);
    await assert.rejects(balance(original.code_hash), /gift_card_invalid/);
    await assert.rejects(balance(payloads[1-winner].code_hash), /gift_card_invalid/);
    assert.equal((await balance(payloads[winner].code_hash)).balance_cents,original.amount_cents);
    const audit = await db.query("select actor_id from private.gift_card_audit where gift_card_id=$1 and action='resend'",[id]);
    assert.deepEqual(audit.rows,[{actor_id:payloads[winner].actor_id}]);
  } finally {
    await worker.query('reset role');
  }
});

test('one issue under concurrent order replay, exact public response and no cross-currency redemption', async () => {
  const data = card({amount_cents:100000});
  const pair = await Promise.all([issue(data),issue(data,worker)]);
  assert.equal(pair[0].card.id,pair[1].card.id);
  assert.equal(pair.filter(p => p.issued).length,1);
  assert.deepEqual(await balance(data.code_hash),{currency:'CAD',balance_cents:100000,status:'active'});
  const actor_id = await user('owner');
  const found = await command('list',{actor_id,search:'BUYER@'});
  assert.ok(found.cards.some(c => c.id === pair[0].card.id));
  const {ledger} = await command('detail',{actor_id,id:pair[0].card.id});
  assert.equal(ledger.length,1);
  assert.equal(ledger[0].reference_type,'order');
  assert.equal(ledger[0].reference_id,data.order_id);
  assert.equal(ledger[0].actor,'system/webhook');
  await assert.rejects(hold(db,data.code_hash,'USD',2500,'invoice',randomUUID()), /gift_card_currency/);
  await assert.rejects(hold(db,data.code_hash,'CAD',0,'invoice',randomUUID()), /invalid_request/);
  await assert.rejects(balance(digest()), /gift_card_invalid/);
});

test('simultaneous redemption, paid replay, partial spend and exhausted-code reuse', async () => {
  const data = card();
  const {card:{id}} = await issue(data);
  const enrollment = randomUUID();
  const invoice = randomUUID();
  const installment = randomUUID();
  const partial = {applied_cents:8900,balance_after_cents:17800};
  const final = {applied_cents:17800,balance_after_cents:0};
  const quote = await scalar(db,"select private.gift_card_quote($1,'CAD',8900)",[data.code_hash]);
  assert.deepEqual(quote,partial);
  await db.query('begin');
  try {
    assert.deepEqual(await hold(db,data.code_hash,'CAD',8900,'enrollment',enrollment,installment),partial);
    // This session races the first before its transaction has committed.
    await assert.rejects(hold(worker,data.code_hash,'CAD',8900,'invoice',invoice), /gift_card_in_use/);
    await db.query('commit');
  } catch (error) {
    await db.query('rollback');
    throw error;
  }
  await assert.rejects(hold(worker,data.code_hash,'CAD',8900,'invoice',invoice), /gift_card_in_use/);
  const confirmed = await Promise.all([db,worker].map(c => settle(c,'enrollment',enrollment,true,installment)));
  assert.deepEqual(confirmed,[partial,partial]);
  await assert.rejects(hold(db,data.code_hash,'CAD',8900,'enrollment',enrollment,installment), /gift_card_already_applied/);
  assert.deepEqual(await balance(data.code_hash),{currency:'CAD',balance_cents:17800,status:'active'});
  assert.deepEqual(await hold(db,data.code_hash,'CAD',25000,'invoice',invoice),final);
  assert.deepEqual(await settle(worker,'invoice',invoice,true),final);
  assert.deepEqual(await balance(data.code_hash),{currency:'CAD',balance_cents:0,status:'fully_redeemed'});
  await assert.rejects(hold(db,data.code_hash,'CAD',100,'invoice',randomUUID()), /gift_card_invalid/);
  await assert.rejects(db.query('update private.gift_cards set balance_cents=-1 where id=$1',[id]),{code:'23514'});
  const {ledger} = await command('detail',{actor_id:await user('owner'),id});
  assert.deepEqual(ledger.map(e => [e.entry_type,e.amount_cents,e.reference_type,e.reference_id]),[
    ['issue_purchase',26700,'order',data.order_id], ['redeem',-8900,'enrollment',enrollment], ['redeem',-17800,'invoice',invoice],
  ]);
});

test('decline releases a hold, pending spend blocks void/rotation and a failed ledger write rolls back the debit', async () => {
  const data = card({currency:'USD',amount_cents:1000});
  const {card:{id,updated_at}} = await issue(data);
  const actor_id = await user('owner');
  const invoice = randomUUID();
  const reserve = () => hold(db,data.code_hash,'USD',400,'invoice',invoice);
  await reserve();
  await assert.rejects(command('void',{actor_id,id,reason:'Pending'}), /gift_card_in_use/);
  await assert.rejects(command('resend',{actor_id,id,expected_updated_at:updated_at,
    code_hash:digest(),code_last4:'H4K9'}), /gift_card_in_use/);
  assert.equal(await settle(worker,'invoice',invoice,false),null);
  assert.equal((await balance(data.code_hash)).balance_cents,1000);
  await reserve();
  await db.query(`create function pg_temp.fail_entry() returns trigger language plpgsql as $$
      begin raise exception 'test_unavailable'; end $$;
    create trigger fail_entry before insert on private.gift_card_ledger for each row execute function pg_temp.fail_entry()`);
  try {
    await assert.rejects(settle(db,'invoice',invoice,true), /test_unavailable/);
    assert.equal((await balance(data.code_hash)).balance_cents,1000);
    assert.equal((await command('detail',{actor_id,id})).ledger.length,1);
  } finally {
    await db.query('drop trigger fail_entry on private.gift_card_ledger');
  }
  assert.deepEqual(await settle(worker,'invoice',invoice,true),{applied_cents:400,balance_after_cents:600});
  assert.equal((await balance(data.code_hash)).balance_cents,600);
});
