const assert = require('node:assert/strict');
const {createHash, randomUUID} = require('node:crypto');
const {after, afterEach, before, beforeEach, test} = require('node:test');
const {Client} = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    !/^(127\.0\.0\.1|\/tmp\/rva-live-catalog-[A-Za-z0-9]+)$/.test(process.env.PGHOST) || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE) {
  throw new Error('Isolated local database required');
}

const db = new Client();
const email = 'member@example.invalid';
const fixtures = {provider_mode: 'live'};
const q = (sql, args = []) => db.query(sql, args);
const value = async (sql, args) => Object.values((await q(sql, args)).rows[0])[0];
const digest = () => createHash('sha256').update(randomUUID()).digest('hex');
let owner;
let contact;

async function rpc(role, fn, args) {
  await q('savepoint coaching_rpc');
  try {
    await q('set local role ' + role);
    await q("select set_config('request.jwt.claim.sub',$1,true)", [role === 'authenticated' ? owner : '']);
    const placeholders = args.map((_, index) => '$' + (index + 1)).join(',');
    const result = await value('select public.' + fn + '(' + placeholders + ')', args);
    await q('reset role');
    await q('release savepoint coaching_rpc');
    return result;
  } catch (error) {
    await q('rollback to savepoint coaching_rpc');
    await q('release savepoint coaching_rpc');
    throw error;
  }
}

const staff = (action, data = {}) => rpc('authenticated', 'staff_coaching_membership', [
  action, contact, {...fixtures, ...data},
]);
const lifecycle = (action, data = {}) => rpc('service_role', 'coaching_membership_command', [
  action, {...fixtures, ...data},
]);
const payments = (action, data = {}) => rpc('service_role', 'nmi_payment_command', [
  action, {...fixtures, ...data},
]);

async function create() {
  const token_hash = digest();
  const membership = await staff('create', {token_hash, currency: 'EUR', amount_cents: 1});
  return {...membership, token_hash};
}

const outcome = ({attempt}, status, extra = {}) => payments('outcome', {
  reference: attempt.reference, amount_cents: attempt.amount_cents, currency: attempt.currency, status, ...extra,
});
const forceDue = id => q("update private.coaching_memberships set next_charge_at=now()-interval '1 second' where id=$1", [id]);
before(() => db.connect());
after(() => db.end());
beforeEach(async () => {
  await q('begin');
  owner = randomUUID();
  await q('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [owner, 'staff@example.invalid']);
  await q("insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope) values($1,'owner','active','complete','all')", [owner]);
  await q("update public.staff_access set onboarding_status='complete' where user_id=$1", [owner]);
  for (const permission of ['finance.view', 'finance.manage', 'crm.view']) {
    await q("insert into public.staff_permission_catalog(permission_key,label,category) values($1,$1,'Finance') on conflict do nothing", [permission]);
    await q("insert into public.staff_role_permission_defaults(role,permission_key,allowed) values('owner',$1,true) on conflict(role,permission_key) do update set allowed=true", [permission]);
  }
  contact = await value("insert into public.contacts(first_name,last_name,email,country,state) values ('Local','Member',$1,'Canada','Ontario') returning id", [email]);
});
afterEach(() => q('rollback'));

const migration=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../scripts/billing/ca-monthly-coaching.sql'),'utf8');
test('independent coaching requires a confirmed payer and both consents for a CA$99 original and retained renewal',async()=>{
  await q("update private.payment_configuration set enabled=true,provider_mode='live'");
  await q(migration);
  const actor_id=randomUUID();
  const membership=await create();
  assert.equal(membership.amount_cents,9900);
  const data={token_hash:membership.token_hash, actor_email:email, actor_id, country:'CA',region:'ON',consent:true,saved_method_consent:true};
  await assert.rejects(lifecycle('checkout', data),/verified_sign_in_required/);
  await q('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[actor_id,email]);
  for (const action of ['checkout','token_claim']) {
    for (const k of ['consent','saved_method_consent']){
      await assert.rejects(lifecycle(action,{...data,[k]:false}),/consent_required/);
      await assert.rejects(lifecycle(action,{...data,[k]:'true'}),/consent_required/);
    }
    await assert.rejects(lifecycle(action,{...data,actor_email:'another@example.invalid'}),/verified_sign_in_required/);
    await assert.rejects(lifecycle(action,{...data,actor_id:owner}),/verified_sign_in_required/);
  }
  assert.equal((await lifecycle('checkout',data)).amount_cents,9900);
  const first=await lifecycle('token_claim',data);
  assert.equal(first.attempt.purpose,'membership_start');
  assert.equal(first.attempt.amount_cents,9900);
  await assert.rejects(lifecycle('token_claim',data),/nothing_due/);
  const row=(await q('select * from private.coaching_memberships where id=$1',[membership.id])).rows[0];
  assert.equal(row.consent_user_id,actor_id);
  assert.ok(row.consent_at && row.saved_method_consent_at);
  await outcome(first,'paid',{provider_transaction_id:'101',vault_id:'vault-fixture'});
  assert.equal(await lifecycle('due_claim'),null);
  await forceDue(membership.id);
  const next=await lifecycle('due_claim');
  assert.equal(next.attempt.amount_cents,9900);
  assert.equal(next.attempt.purpose,'membership_renewal');
  assert.equal(next.initial_transaction_id,'101');
  assert.equal(next.vault_id,'vault-fixture');
  assert.equal(await lifecycle('due_claim'),null);
});
test('any prior membership prevents a silent reprice',async()=>{
  await q("update private.payment_configuration set enabled=true,provider_mode='live'");
  const membership=await create();
  assert.equal(membership.amount_cents,8900);
  await assert.rejects(q(migration),/Review existing memberships/);
});
