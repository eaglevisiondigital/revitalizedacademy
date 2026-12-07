'use strict';

const { after, afterEach, before, beforeEach, test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') || process.env.PGHOST !== '127.0.0.1') {
  throw new Error('Disposable local database required');
}

const db = new Client();
const query = (sql, args) => db.query(sql, args);
const value = async (sql, args) => (await query(sql, args)).rows[0].result;

async function actor(userId, sql, args = [], role = 'authenticated') {
  await query('SAVEPOINT catalog_actor');
  try {
    await query('SET LOCAL ROLE ' + role);
    await query("SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role',$2,true)", [
      userId || '', role
    ]);
    const result = await value(sql, args);
    await query('RESET ROLE');
    await query("SELECT set_config('request.jwt.claim.sub','',true),set_config('request.jwt.claim.role','',true)");
    await query('RELEASE SAVEPOINT catalog_actor');
    return result;
  } catch (error) {
    await query('ROLLBACK TO SAVEPOINT catalog_actor');
    await query('RELEASE SAVEPOINT catalog_actor');
    throw error;
  }
}

async function user(role, status = 'active', onboarding = 'complete') {
  const id = randomUUID();
  await query('INSERT INTO auth.users (id,email,email_confirmed_at) VALUES ($1,$2,now())', [id, id + '@example.invalid']);
  if (role) {
    await query("INSERT INTO public.staff_access (user_id,role,status,onboarding_status,contact_scope) VALUES ($1,$2,$3,$4,'all')", [
      id, role, status, onboarding
    ]);
  }
  return id;
}

const publicCatalog = 'SELECT public.selfserve_catalog() AS result';
const adminCatalog = 'SELECT public.selfserve_catalog_admin() AS result';
const savePlan = 'SELECT public.save_selfserve_catalog_plan($1,$2,$3,$4,$5,$6,$7,$8,$9) AS result';
const saveItem = 'SELECT public.save_selfserve_catalog_item($1,$2,$3,$4,$5,$6,$7) AS result';
const planInput = [null, '  Evening membership  ', 'Evening appointments', 7250, 'USD', 'monthly', 4, true, null];
const itemInput = [null, '  Field workbook  ', 'Activity worksheets', 1234, 'CAD', true, null];

before(() => db.connect());
after(() => db.end());
beforeEach(() => query('BEGIN'));
afterEach(() => query('ROLLBACK'));

test('first managed offers seed the existing monthly plan and a matching prepaid choice in native currencies', async () => {
  const { plans, items } = await actor(null, publicCatalog, [], 'anon');
  assert.deepEqual(items, []);
  assert.deepEqual(plans.slice(0, 4).map(plan => [
    plan.amount_cents, plan.currency, plan.billing_type, plan.minimum_term_months
  ]), [
    [8900, 'CAD', 'monthly', 3], [8900, 'USD', 'monthly', 3],
    [26700, 'CAD', 'prepaid', 3], [26700, 'USD', 'prepaid', 3]
  ]);
  assert.equal(plans[0].plan_code, 'holistic_foundations_3_month');

  const owner = await user('owner');
  const seeded = plans[0];
  const edited = await actor(owner, savePlan, [
    seeded.id, seeded.title, seeded.description, 9050, seeded.currency, seeded.billing_type,
    seeded.minimum_term_months, true, seeded.revision
  ]);
  assert.equal(edited.amount_cents, 9050);
  assert.notEqual(edited.plan_code, seeded.plan_code);
  const offers = (await actor(null, publicCatalog, [], 'anon')).plans;
  assert.equal(offers.filter(offer => offer.plan_code === seeded.plan_code).length, 1);
  assert.equal(offers[0].id, seeded.id);
});

test('active Owner and Admin can manage; non-admin, inactive, and direct readers are denied', async () => {
  const owner = await user('owner');
  const admin = await user('admin');
  const coach = await user('coach');
  const support = await user('support');
  const member = await user();
  const inactive = await user('admin', 'inactive');
  const pending = await user('admin', 'active', 'pending');

  assert.ok((await actor(owner, adminCatalog)).plans.length);
  await actor(admin, savePlan, planInput);
  await actor(owner, saveItem, itemInput);

  for (const id of [coach, support, member, inactive, pending]) {
    assert.equal((await actor(id, publicCatalog)).items.length, 1);
    await assert.rejects(actor(id, adminCatalog), { code: '42501' });
    await assert.rejects(actor(id, savePlan, planInput), { code: '42501' });
    await assert.rejects(actor(id, saveItem, itemInput), { code: '42501' });
  }
  for (const role of ['anon', 'authenticated', 'service_role']) {
    await assert.rejects(actor(owner, 'SELECT * FROM private.selfserve_catalog_items', [], role), { code: '42501' });
    await assert.rejects(actor(owner, 'SELECT * FROM private.selfserve_plan_offers', [], role), { code: '42501' });
  }
  await assert.rejects(actor(null, adminCatalog, [], 'anon'), { code: '42501' });
});

test('plan edit publishes a new immutable pricing revision; deactivation hides the offer', async () => {
  const owner = await user('owner');
  const plan = await actor(owner, savePlan, planInput);
  assert.equal(plan.title, 'Evening membership');
  assert.equal(plan.revision, 1);
  assert.ok((await actor(null, publicCatalog, [], 'anon')).plans.some(offer => offer.id === plan.id));

  const edit = [plan.id, 'Weekend membership', 'Weekend appointments', 8550, 'CAD', 'prepaid', 5, true, plan.revision];
  const revised = await actor(owner, savePlan, edit);
  assert.equal(revised.id, plan.id);
  assert.equal(revised.revision, 2);
  assert.notEqual(revised.plan_code, plan.plan_code);
  await assert.rejects(actor(owner, savePlan, edit), { code: '40001' });

  const { rows } = await query(
    `SELECT price.amount_cents,price.currency,price.active,plan.display_name,plan.coverage_months,
       plan.minimum_commitment_months, plan.minimum_contract_amount_cents
     FROM public.program_plan_prices price
     JOIN public.program_product_plans plan USING (plan_code)
     WHERE price.selfserve_offer_id=$1 ORDER BY price.amount_cents`, [plan.id]
  );
  assert.deepEqual(rows, [
    {
      amount_cents: 7250, currency: 'USD', active: false, display_name: 'Evening membership',
      coverage_months: null, minimum_commitment_months: 4, minimum_contract_amount_cents: 29000
    },
    {
      amount_cents: 8550, currency: 'CAD', active: true, display_name: 'Weekend membership',
      coverage_months: 5, minimum_commitment_months: 5, minimum_contract_amount_cents: 8550
    }
  ]);
  const deactivated = await actor(owner, savePlan, [...edit.slice(0, 7), false, revised.revision]);
  assert.equal(deactivated.plan_code, revised.plan_code);
  assert.equal(deactivated.active, false);
  assert.ok(!(await actor(null, publicCatalog, [], 'anon')).plans.some(offer => offer.id === plan.id));
  assert.ok((await actor(owner, adminCatalog)).plans.some(offer => offer.id === plan.id && !offer.active));
});

test('item create, edit and deactivate publish validated terms and reject stale writes', async () => {
  const admin = await user('admin');
  const item = await actor(admin, saveItem, itemInput);
  assert.equal(item.title, 'Field workbook');
  assert.deepEqual((await actor(null, publicCatalog, [], 'anon')).items, [item]);
  const edit = [item.id, 'Updated workbook', 'Expanded worksheets', 2350, 'USD', true, item.revision];
  const revised = await actor(admin, saveItem, edit);
  assert.equal(revised.id, item.id);
  assert.equal(revised.amount_cents, 2350);
  assert.deepEqual((await actor(null, publicCatalog, [], 'anon')).items, [revised]);
  await assert.rejects(actor(admin, saveItem, edit), { code: '40001' });
  const inactive = await actor(admin, saveItem, [...edit.slice(0, 5), false, revised.revision]);
  assert.equal(inactive.active, false);
  assert.deepEqual((await actor(null, publicCatalog, [], 'anon')).items, []);
  assert.deepEqual((await actor(admin, adminCatalog)).items, [inactive]);

  await assert.rejects(actor(admin, saveItem, [null, '', 'Item', 1, 'CAD', true, null]), { code: '22023' });
  await assert.rejects(actor(admin, saveItem, [null, 'Item', 'Desc', -1, 'GBP', true, null]), { code: '22023' });
  await assert.rejects(actor(admin, savePlan, [null, 'Plan', 'Desc', 100, 'CAD', 'trial', 0, true, null]), {
    code: '22023'
  });
});
