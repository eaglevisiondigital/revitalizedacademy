const assert = require('node:assert/strict');
const {createHash, randomUUID} = require('node:crypto');
const {after, afterEach, before, beforeEach, test} = require('node:test');
const {Client} = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGHOST !== '127.0.0.1' || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE) {
  throw new Error('Isolated local database required');
}

const db = new Client();
const email = 'member@example.invalid';
const fixtures = {provider_mode: 'sandbox', sandbox_recipients: [email]};
const q = (sql, args = []) => db.query(sql, args);
const value = async (sql, args) => Object.values((await q(sql, args)).rows[0])[0];
const digest = () => createHash('sha256').update(randomUUID()).digest('hex');
let owner;
let contact;

async function rpc(role, fn, args) {
  await q('savepoint coaching_rpc');
  try {
    await q('set local role ' + role);
    await q("select set_config('request.jwt.claim.sub',$1,true)", [role === 'authenticated' || role === 'postgres' ? owner : '']);
    const placeholders = args.map((_, index) => '$' + (index + 1)).join(',');
    const schema = role === 'postgres' ? 'private' : 'public';
    const result = await value('select ' + schema + '.' + fn + '(' + placeholders + ')', args);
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

// Reproduce pre-migration records using the original private function only
// as the local fixture owner. All subsequent actions use the actual RPC roles.
async function legacyFixture() {
  const token_hash = digest();
  const membership = await rpc('postgres', 'staff_coaching_membership', [
    'create', contact, {...fixtures, token_hash, currency: 'EUR', amount_cents: 1},
  ]);
  return {...membership, token_hash};
}

const summary = membership => lifecycle('summary', {token_hash: membership.token_hash});
const checkout = (membership, data = {}) => lifecycle('token_claim', {
  token_hash: membership.token_hash, consent: true, country: membership.country, region: membership.region, ...data,
});
const outcome = ({attempt}, status, extra = {}) => payments('outcome', {
  reference: attempt.reference, amount_cents: attempt.amount_cents, currency: attempt.currency, status, ...extra,
});
const forceDue = id => q("update private.coaching_memberships set next_charge_at=now()-interval '1 second' where id=$1", [id]);
const forceRetry = id => q("update private.coaching_memberships set next_retry_at=now()-interval '1 second' where id=$1", [id]);
const ledger = id => q(
  'select purpose,status,signed_amount_cents from private.nmi_payment_ledger where membership_id=$1 order by purpose,status',
  [id],
).then(result => result.rows);

async function start() {
  const membership = await legacyFixture();
  const claim = await checkout(membership);
  await outcome(claim, 'paid', {provider_transaction_id: '101', vault_id: 'vault-start'});
  return {membership, claim};
}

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

test('staff cannot create new standalone records or invoke the retired command directly', async () => {
  for (const role of ['anon', 'authenticated', 'service_role']) {
    assert.equal(await value(`select has_function_privilege($1,
      'private.staff_coaching_membership(text,uuid,jsonb)','execute')`, [role]), false);
    assert.equal(await value(`select has_function_privilege($1,
      'public.staff_coaching_membership(text,uuid,jsonb)','execute')`, [role]), role === 'authenticated');
    await assert.rejects(rpc(role, 'staff_coaching_membership', [
      'create', contact, {...fixtures, token_hash: digest()},
    ]), {code: '42501'});
  }
  assert.deepEqual(await staff('list'), []);
  assert.equal(await value('select count(*)::int from private.coaching_memberships where contact_id=$1', [contact]), 0);
});

test('staff can replace a historical link, retain its price, and cancel only within contact scope', async () => {
  const previous = await legacyFixture();
  const replacement = {membership_id: previous.id, token_hash: digest()};
  await q("update public.staff_access set contact_scope='assigned' where user_id=$1", [owner]);
  for (const action of ['list', 'link', 'cancel']) {
    await assert.rejects(staff(action, replacement), {code: '42501'});
  }
  await q('update public.contacts set assigned_to=$1 where id=$2', [owner, contact]);
  assert.equal((await staff('link', replacement)).id, previous.id);
  await assert.rejects(summary(previous), /link_unavailable/);
  assert.equal((await summary(replacement)).amount_cents, 8900);
  assert.equal((await staff('cancel', replacement)).status, 'cancelled');
  const records = await staff('list');
  assert.equal(records.length, 1);
  assert.equal(records[0].status, 'cancelled');
  assert.deepEqual(await ledger(previous.id), []);
});

test('historical coaching pricing uses 8900 native cents and blocks Quebec in contact and checkout', async () => {
  for (const spelling of ['QC', 'Québec', 'CA-QC', 'PQ', 'Quebec']) {
    await q('update public.contacts set state=$1 where id=$2', [spelling, contact]);
    await assert.rejects(legacyFixture(), /coaching_quebec_unavailable/);
  }
  await q("update public.contacts set state='' where id=$1", [contact]);
  await assert.rejects(legacyFixture(), /coaching_province_required/);
  await q("update public.contacts set state='Ontario' where id=$1", [contact]);
  const canadian = await legacyFixture();
  assert.equal(canadian.currency, 'CAD');
  assert.equal(canadian.amount_cents, 8900);
  await assert.rejects(checkout(canadian, {country: 'US'}), /coaching_market_unavailable/);
  await assert.rejects(checkout(canadian, {region: 'Québec'}), /coaching_quebec_unavailable/);
  await assert.rejects(checkout(canadian, {region: 'BC'}), /coaching_province_mismatch/);
  await assert.rejects(checkout(canadian, {consent: false}), /consent_required/);
  assert.equal((await ledger(canadian.id)).length, 0);
  assert.equal((await checkout(canadian)).attempt.amount_cents, 8900);

  contact = await value("insert into public.contacts(first_name,email,country,state) values ('US Member','us@example.invalid','United States','IL') returning id");
  const american = await legacyFixture();
  assert.equal(american.currency, 'USD');
  assert.equal(american.amount_cents, 8900);
  assert.equal((await checkout(american)).attempt.currency, 'USD');
});

test('start and renewal share the ledger and remain exclusive across duplicate calls', async () => {
  const {membership, claim} = await start();
  assert.equal((await summary(membership)).status, 'active');
  await assert.rejects(legacyFixture(), /coaching_membership_exists/);
  await assert.rejects(checkout(membership), /nothing_due/);
  await outcome(claim, 'paid', {provider_transaction_id: '101', vault_id: 'vault-start'});

  await forceDue(membership.id);
  assert.equal(await lifecycle('due_claim', {sandbox_recipients: ['another@example.invalid']}), null);
  const renewal = await lifecycle('due_claim');
  assert.equal(renewal.vault_id, 'vault-start');
  assert.equal(renewal.initial_transaction_id, '101');
  assert.equal(renewal.attempt.membership_cycle, 2);
  assert.equal(await lifecycle('due_claim'), null);
  await outcome(renewal, 'paid', {provider_transaction_id: '102'});
  assert.equal((await summary(membership)).status, 'active');
  assert.equal(await value('select cycle from private.coaching_memberships where id=$1', [membership.id]), 3);
  assert.deepEqual(await ledger(membership.id), [
    {purpose: 'membership_renewal', status: 'succeeded', signed_amount_cents: 8900},
    {purpose: 'membership_start', status: 'succeeded', signed_amount_cents: 8900},
  ]);
});

test('declined first payment requires a new card and never schedules a vaulted retry', async () => {
  const membership = await legacyFixture();
  await outcome(await checkout(membership), 'failed', {failure_code: 'nmi_200'});
  const afterDecline = await summary(membership);
  assert.equal(afterDecline.status, 'payment_method_required');
  assert.equal(afterDecline.next_retry_at, null);
  assert.equal(await lifecycle('due_claim'), null);
  const retry = await checkout(membership);
  assert.equal(retry.attempt.membership_cycle, 1);
  await outcome(retry, 'paid', {provider_transaction_id: '103', vault_id: 'vault-retry'});
  assert.equal((await summary(membership)).status, 'active');
  assert.deepEqual((await ledger(membership.id)).map(row => row.status), ['failed', 'succeeded']);
});

test('renewal declines persist dunning dates, cap automatic retries, and recover with a replacement vault', async () => {
  const {membership} = await start();
  await forceDue(membership.id);
  for (const [index, retryAfter] of [1, 3, null].entries()) {
    const claim = await lifecycle('due_claim');
    await outcome(claim, 'failed', {failure_code: index === 0 ? 'nmi_200' : 'nmi_264'});
    const declined = await summary(membership);
    assert.equal(declined.failed_payment_count, index + 1);
    if (retryAfter) {
      assert.equal(declined.status, 'retry_scheduled');
      const next = await value("select now()+$1::int*interval '1 day'", [retryAfter]);
      assert.equal(new Date(declined.next_retry_at).toISOString(), next.toISOString());
      assert.equal(await lifecycle('due_claim'), null);
      await forceRetry(membership.id);
    } else {
      assert.equal(declined.status, 'payment_method_required');
      assert.equal(declined.next_retry_at, null);
      assert.equal(await lifecycle('due_claim'), null);
    }
  }
  const replacement = await checkout(membership);
  await outcome(replacement, 'paid', {provider_transaction_id: '104'});
  assert.equal((await summary(membership)).status, 'review');
  await outcome(replacement, 'paid', {provider_transaction_id: '104', vault_id: 'vault-new'});
  const recovered = await summary(membership);
  assert.equal(recovered.status, 'active');
  assert.equal(recovered.failed_payment_count, 0);
  await forceDue(membership.id);
  const next = await lifecycle('due_claim');
  assert.equal(next.vault_id, 'vault-new');
  assert.equal(next.initial_transaction_id, '104');
  assert.equal(next.attempt.membership_cycle, 3);
  assert.equal((await ledger(membership.id)).length, 5);
});

test('issuer stop-retry decline has no automatic retry', async () => {
  const {membership} = await start();
  await forceDue(membership.id);
  await outcome(await lifecycle('due_claim'), 'failed', {failure_code: 'nmi_261'});
  assert.equal((await summary(membership)).status, 'payment_method_required');
  assert.equal(await lifecycle('due_claim'), null);
});

test('review is durable and blocks another charge until the original attempt is resolved', async () => {
  const membership = await legacyFixture();
  const claim = await checkout(membership);
  await outcome(claim, 'review');
  assert.equal((await summary(membership)).status, 'review');
  await assert.rejects(checkout(membership), /nothing_due/);
  assert.equal(await lifecycle('due_claim'), null);
  assert.deepEqual(await ledger(membership.id), [
    {purpose: 'membership_start', status: 'review', signed_amount_cents: 0},
  ]);
  await outcome(claim, 'paid', {provider_transaction_id: '105', vault_id: 'vault-after-review'});
  assert.equal((await summary(membership)).status, 'active');
  assert.deepEqual(await ledger(membership.id), [
    {purpose: 'membership_start', status: 'succeeded', signed_amount_cents: 8900},
  ]);
});

test('cancellation requires a matching payer or finance staff and stops future renewal', async () => {
  const {membership} = await start();
  const token_hash = membership.token_hash;
  await assert.rejects(lifecycle('cancel', {token_hash, actor_email: 'somebody@example.invalid'}), /verified_sign_in_required/);
  await forceDue(membership.id);
  assert.equal((await lifecycle('cancel', {token_hash, actor_email: email.toUpperCase()})).status, 'cancelled');
  assert.equal(await lifecycle('due_claim'), null);
  assert.equal(await value('select vault_id from private.coaching_memberships where id=$1', [membership.id]), null);
  assert.equal((await lifecycle('cancel', {token_hash, actor_email: email})).status, 'cancelled');
  const next = await legacyFixture();
  const uncertain = await checkout(next);
  await outcome(uncertain, 'review');
  assert.equal((await staff('cancel', {membership_id: next.id})).status, 'cancelled');
  await assert.rejects(legacyFixture(), /payment_processing/);
  await outcome(uncertain, 'failed');
  assert.equal((await legacyFixture()).status, 'pending');
});

test('latest refund writes the reversal and pauses renewal for review', async () => {
  const {membership, claim} = await start();
  assert.equal((await staff('list'))[0].reversible_attempt_id, claim.attempt.id);
  const reversed = await payments('reversal_claim', {
    attempt_id: claim.attempt.id, purpose: 'refund', actor_id: owner, reason: 'Synthetic coaching refund',
  });
  await outcome({attempt: reversed}, 'refunded', {provider_transaction_id: '106'});
  assert.equal((await summary(membership)).status, 'review');
  assert.equal((await staff('list'))[0].reversible_attempt_id, null);
  assert.equal(await lifecycle('due_claim'), null);
  assert.deepEqual(await ledger(membership.id), [
    {purpose: 'membership_start', status: 'succeeded', signed_amount_cents: 8900},
    {purpose: 'refund', status: 'succeeded', signed_amount_cents: -8900},
  ]);
});

test('moving to Quebec blocks automatic renewal and sends the membership to review', async () => {
  const {membership} = await start();
  await q("update public.contacts set state='Québec' where id=$1", [contact]);
  await forceDue(membership.id);
  assert.equal(await lifecycle('due_claim'), null);
  assert.equal((await summary(membership)).status, 'review');
  assert.equal((await ledger(membership.id)).length, 1);
});

test('the missing-province save uses current contact permissions, never overwrites and never starts checkout', async () => {
  const save = async (actor, region) => {
    await q("select set_config('request.jwt.claim.sub',$1,true)", [actor]);
    await q('set local role authenticated');
    const result = await q("update public.contacts set state=$2 where id=$1 and country='Canada' and state is null returning id,state", [contact,region]);
    await q('reset role');
    return result.rows;
  };
  await q('update public.contacts set state=null where id=$1',[contact]);
  await q("insert into public.staff_permission_catalog(permission_key,label,category) values('crm.manage','Manage contacts','CRM') on conflict do nothing");
  await q("insert into public.staff_role_permission_defaults(role,permission_key,allowed) values('owner','crm.manage',true) on conflict(role,permission_key) do update set allowed=true");
  assert.deepEqual(await save(randomUUID(),'BC'),[]);
  assert.deepEqual(await save(owner,'ON'),[{id:contact,state:'ON'}]);
  assert.deepEqual(await save(owner,'AB'),[]);
  assert.equal(await value('select state from public.contacts where id=$1',[contact]),'ON');
  assert.deepEqual(await staff('list'),[]);
});
