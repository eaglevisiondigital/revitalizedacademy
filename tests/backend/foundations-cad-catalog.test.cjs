'use strict';
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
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
const migration = readFileSync(resolve(__dirname, '../../scripts/billing/foundations-cad-catalog.sql'), 'utf8');
const priceRows = [
  ['holistic_foundations_monthly_99', 1, 3, 9900],
  ['holistic_foundations_3_month', 3, 3, 26700],
  ['holistic_foundations_6_month', 6, 6, 47400],
  ['holistic_foundations_annual', 12, 12, 82800],
];

async function rejects(action, pattern) {
  await q('SAVEPOINT expected_rejection');
  await assert.rejects(action, pattern);
  await q('ROLLBACK TO expected_rejection');
  await q('RELEASE expected_rejection');
}

before(() => db.connect());
after(() => db.end());
beforeEach(async () => {
  await q('BEGIN');
  // Supply only the four terms absent or out of date in the schema fixture.
  for (const [code, months, minimum, cents] of priceRows) {
    await q(`INSERT INTO public.program_product_plans
      (plan_code,program_code,display_name,billing_cadence,minimum_commitment_months,
       minimum_contract_amount_cents,post_commitment_behavior,active)
      VALUES ($1,'holistic-foundations',$1,'monthly',$2,$3,'continues_month_to_month',true)
      ON CONFLICT (plan_code) DO NOTHING`, [code, minimum, cents * minimum / months]);
    await q(`INSERT INTO public.program_plan_prices
      (plan_code,market_code,country_code,currency,amount_cents,merchant_route,checkout_state)
      SELECT $1,'CA','CA','CAD',$2,route_key,'live_ready'
      FROM public.payment_merchant_routes WHERE market_code='CA'
      ON CONFLICT (plan_code,market_code,currency) DO UPDATE
      SET amount_cents=excluded.amount_cents,checkout_state=excluded.checkout_state`, [code, cents]);
  }
});
afterEach(() => q('ROLLBACK'));

const snapshot = () => first(`SELECT
  (SELECT jsonb_agg(p ORDER BY p.plan_code) FROM public.program_product_plans p) plans,
  (SELECT jsonb_agg(r ORDER BY r.id) FROM public.program_plan_prices r) prices,
  (SELECT jsonb_agg(s ORDER BY s.id) FROM public.membership_subscriptions s) subscriptions,
  (SELECT jsonb_agg(e ORDER BY e.id) FROM public.billing_events e) events,
  (SELECT jsonb_agg(m ORDER BY m.id) FROM public.client_memberships m) memberships,
  (SELECT count(*) FROM private.payment_requests) requests,
  (SELECT count(*) FROM public.payment_records) receipts`);

test('installs only the four exact monthly intervals, replay preserves every ID and timestamp', async () => {
  const state = await snapshot();
  await q(migration);
  const plans = () => q('SELECT * FROM public.billing_plans ORDER BY interval_count');
  const {rows} = await plans();
  assert.deepEqual(rows.map(r => [r.plan_key, r.interval_count, r.commitment_months, r.amount_cents]), priceRows);
  assert.ok(rows.every(r => r.active && r.program_code === 'holistic-foundations' &&
    r.currency === 'CAD' && r.billing_interval === 'monthly'));
  await q(migration);
  assert.deepEqual((await plans()).rows, rows);
  assert.deepEqual(await snapshot(), state);
  for (const role of ['anon','authenticated','service_role']) {
    assert.deepEqual(await first(`SELECT has_function_privilege($1,'private.guard_foundations_catalog()','EXECUTE') allowed`,
      [role]), {allowed: false});
  }
});

test('rejects drift before seeding and refuses a partially disabled installation', async () => {
  for (const sql of [
    "UPDATE public.app_runtime_config SET active=false WHERE config_key='client_onboarding'",
    "UPDATE public.program_plan_prices SET amount_cents=8900 WHERE market_code='CA' AND plan_code='holistic_foundations_3_month'",
    "UPDATE public.program_product_plans SET minimum_contract_amount_cents=9900 WHERE plan_code='holistic_foundations_monthly_99'",
    "UPDATE public.program_plan_prices SET checkout_state='held' WHERE market_code='CA' AND plan_code='holistic_foundations_annual'",
    "UPDATE public.program_product_plans SET active=false WHERE plan_code='holistic_foundations_6_month'",
    "INSERT INTO public.billing_plans(plan_key,name,billing_interval,amount_cents) VALUES ('custom','Custom','monthly',500)"
  ]) {
    await rejects(async () => { await q(sql); await q(migration); }, /Verify the project|exact current CAD|empty legacy/);
    assert.equal((await q('SELECT FROM public.billing_plans')).rowCount, 0);
  }
  await q(migration);
  await rejects(async () => {
    await q('ALTER TABLE public.membership_subscriptions DISABLE TRIGGER guard_foundations_assignment');
    await q(migration);
  }, /protections do not match/);
});

test('direct writes and the legacy Financial RPC cannot activate these plans or substitute generic prices', async () => {
  const staff = randomUUID();
  await q('INSERT INTO auth.users(id,email) VALUES ($1,$2)', [staff,staff+'@example.invalid']);
  await q(`INSERT INTO public.staff_access(user_id,role,status,onboarding_status,contact_scope)
    VALUES($1,'owner','active','complete','all')`,[staff]);
  await q("UPDATE public.staff_access SET onboarding_status='complete' WHERE user_id=$1",[staff]);
  for (const key of ['finance.view','finance.manage','crm.view','crm.manage']) {
    await q("INSERT INTO public.staff_permission_catalog(permission_key,label,category) VALUES($1,$1,'Finance') ON CONFLICT DO NOTHING",[key]);
    await q(`INSERT INTO public.staff_role_permission_defaults(role,permission_key,allowed)
      VALUES('owner',$1,true) ON CONFLICT(role,permission_key) DO UPDATE SET allowed=true`,[key]);
  }
  await q(`INSERT INTO public.program_catalog(program_code,name,program_type,default_commitment_months)
      VALUES ('other','Other','membership',1)`);
  const createMember = async program => {
    const {id} = await first("INSERT INTO public.contacts(first_name,email,country) VALUES('Local',$1,'CA') RETURNING id",
      [randomUUID()+'@example.invalid']);
    return first(`INSERT INTO public.client_memberships(primary_contact_id,program_code,currency)
      VALUES ($1,$2,'CAD') RETURNING id,primary_contact_id`, [id,program]);
  };
  const member = await createMember('holistic-foundations');
  const other = await createMember('other');
  await q(migration);
  const state = await snapshot();
  const plans = (await q('SELECT id FROM public.billing_plans')).rows;
  const {id: generic} = await first(`INSERT INTO public.billing_plans(plan_key,name,billing_interval,amount_cents)
      VALUES ('custom','Custom','monthly',500) RETURNING id`);
  const direct = (m, plan) => q(`INSERT INTO public.membership_subscriptions(membership_id,contact_id,billing_plan_id,status)
    VALUES($1,$2,$3,'active')`, [m.id,m.primary_contact_id,plan]);
  const denied = {code:'42501',message:/Holistic Foundations/};
  for (const {id} of plans) {
    await rejects(() => direct(other,id), denied);
    await rejects(() => q('UPDATE public.billing_plans SET amount_cents=8900 WHERE id=$1',[id]),denied);
  }
  await rejects(() => direct(member,generic),denied);
  await rejects(() => direct(member,null),denied);
  await rejects(() => q("UPDATE public.billing_plans SET program_code='holistic-foundations' WHERE id=$1",[generic]),denied);
  await rejects(() => q(`INSERT INTO public.billing_plans(plan_key,name,program_code,billing_interval,amount_cents)
    VALUES ('other','Other','holistic-foundations','monthly',8900)`),denied);
  await q('SET LOCAL ROLE authenticated');
  await q("SELECT set_config('request.jwt.claim.sub',$1,true)",[staff]);
  assert.equal((await q('SELECT FROM public.billing_plans')).rowCount, 5);
  await rejects(() => q("SELECT public.create_membership_subscription($1,$2,p_status=>'active')",
    [member.id,plans[0].id]),denied);
  await q('RESET ROLE');
  assert.deepEqual(await snapshot(), state);
  await direct(other,generic);
  await rejects(() => q('UPDATE public.membership_subscriptions SET billing_plan_id=$1',[plans[0].id]),denied);
  assert.equal((await first('SELECT billing_plan_id FROM public.membership_subscriptions')).billing_plan_id, generic);
});
