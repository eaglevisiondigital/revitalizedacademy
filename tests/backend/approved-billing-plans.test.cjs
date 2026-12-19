const assert = require('node:assert/strict');
const {createHash, randomUUID} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {before, after, beforeEach, afterEach, test} = require('node:test');
const {Client} = require('pg');
const {JSDOM} = require('jsdom');

const {PGHOST, PGDATABASE, RVA_TEST_DATABASE} = process.env;
if (PGHOST !== '127.0.0.1' || PGDATABASE !== RVA_TEST_DATABASE || !/^rva_gate_\d+_\d+$/.test(PGDATABASE)) {
  throw new Error('Isolated local database required');
}
const db = new Client();
const seed = readFileSync('scripts/billing/seed-approved-plans.sql', 'utf8');
const catalog = async () => (await db.query('select * from public.billing_plans order by plan_key')).rows;
const approved = [
  ['rva_3_month', '3-Month', 26700, 3],
  ['rva_6_month', '6-Month', 47400, 6],
  ['rva_annual', 'Annual', 82800, 12],
  ['rva_coaching_monthly', 'Monthly Coaching Membership', 9900, 1],
  ['rva_established_annual', 'Established Member Annual', 94800, 12],
  ['rva_flex', 'Flex', 10000, 1],
];

before(async () => {
  await db.connect();
  const [, target, counts, , boundary] = await db.query(readFileSync('scripts/billing/preflight.sql', 'utf8'));
  assert.deepEqual(target.rows[0], {current_database: PGDATABASE, current_user: 'postgres', read_only: 'on'});
  assert.equal(counts.rows[0].active, '0');
  assert.deepEqual(boundary.rows[0], {managed_list: true, managed_command: true, direct_command_enabled: false, legacy_editor_enabled: false});
});
after(() => db.end());
beforeEach(() => db.query('begin'));
afterEach(() => db.query('rollback'));

test('the approved CAD seed inserts six exact cycle amounts once and preserves every row on replay', async t => {
  const notices = [];
  const notice = event => notices.push(event.message);
  db.on('notice', notice);
  t.after(() => db.off('notice', notice));
  const pricing = 'select * from public.program_plan_prices order by id';
  const originalPrices = (await db.query(pricing)).rows;
  await db.query(seed);
  const saved = await catalog();
  assert.deepEqual(saved.map(p => [p.plan_key, p.name, p.amount_cents, p.interval_count]), approved);
  for (const p of saved) {
    assert.equal(p.currency, 'CAD');
    assert.equal(p.billing_interval, p.interval_count === 1 ? 'monthly' : 'custom');
    assert.equal(p.commitment_months, p.interval_count);
    assert.equal(p.program_code, p.plan_key === 'rva_established_annual' ? 'holistic-foundations' : null);
    assert.equal(p.active, true);
  }
  await db.query(seed);
  assert.deepEqual(await catalog(), saved);
  assert.deepEqual((await db.query(pricing)).rows, originalPrices);
  assert.deepEqual(notices, [
    'Active billing plans before=0, inserted=6, after=6',
    'Active billing plans before=6, inserted=0, after=6',
  ]);
  for (const line of notices) t.diagnostic(line);
});

test('conflicts roll the entire seed back without repricing, enabling or hiding existing rows', async () => {
  for (const [key, name, cents, active, reason] of [
    ['rva_annual', 'Annual', 82801, true, /mismatched plan/],
    ['rva_annual', 'Annual', 82800, false, /Inactive/],
    ['existing', ' ANNUAL ', 82800, true, /Conflicting plan name/],
    ['other', 'Other plan', 82800, true, /Unapproved active plans/],
  ]) {
    await db.query('savepoint fixture');
    await db.query(`insert into public.billing_plans
      (plan_key, name, amount_cents, active, currency, billing_interval, interval_count, commitment_months)
      values ($1,$2,$3,$4,'CAD','custom',12,12)`, [key, name, cents, active]);
    const original = await catalog();
    await db.query('savepoint seed');
    await assert.rejects(db.query(seed), reason);
    await db.query('rollback to seed');
    assert.deepEqual(await catalog(), original);
    await db.query('rollback to fixture');
  }
});

test('an authenticated portal role cannot run the owner seed', async () => {
  await db.query('set local role authenticated');
  await assert.rejects(db.query(seed), {code: '42501'});
});

// Render the same rows read under the finance owner's RLS context in the portal.
async function renderPlans(t, membership, plans) {
  const {window} = new JSDOM(readFileSync('portal/index.html', 'utf8'), {runScripts: 'outside-only'});
  t.after(() => window.close());
  const {document} = window;
  const element = id => document.getElementById(id);
  window.RA_PORTAL = {
    authClient: {
      from(table) {
        const data = {client_memberships: [membership], billing_plans: plans}[table];
        assert.ok(data);
        return {select() {return this;}, eq() {return this;}, in() {return this;}, order: () => ({data})};
      },
      rpc: () => ({data: []}),
    },
    captureStaffSession: () => ({}),
    hasPermission: permission => ['finance.manage', 'finance.view'].includes(permission),
    createAuthenticatedTaskGuard: () => ({begin: () => true, current: () => true, cancel() {}}),
    showStatus: (node, text) => {node.textContent = text;},
    formatDate: String, titleCase: String,
  };
  for (const file of ['portal-billing.js', 'portal-client-billing.js']) {
    window.eval(readFileSync('portal/' + file, 'utf8'));
  }
  document.dispatchEvent(new window.CustomEvent('ra:contact-opened', {detail: {contactId: membership.primary_contact_id}}));
  await new Promise(resolve => setImmediate(resolve));
  element('client-billing-manage').click();
  const select = element('client-billing-plan');
  assert.equal(select.disabled, false);
  const options = [...select.options].filter(o => o.value);
  assert.equal(options.length, approved.length);
  for (const plan of plans) {
    const option = options.find(o => o.value === plan.id);
    assert.ok(option.textContent.includes(plan.name));
    assert.ok(option.textContent.includes(String(plan.amount_cents / 100)));
    t.diagnostic(option.textContent);
  }
}

test('the finance owner can see all six seeded plans in Manage Billing and save a pending quarterly assignment without a charge', async t => {
  await db.query(seed);
  const owner = randomUUID(), coach = randomUUID();
  await db.query(`insert into auth.users(id,email,email_confirmed_at) values
    ($1,'seed-owner@example.invalid',now()),($2,'seed-coach@example.invalid',now())`, [owner, coach]);
  await db.query(`insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope)
    values ($1,'owner','active','complete','all'),($2,'coach','active','complete','all')`, [owner, coach]);
  await db.query("update public.staff_access set onboarding_status='complete' where user_id in ($1,$2)", [owner, coach]);
  for (const key of ['finance.view', 'finance.manage', 'crm.view']) {
    await db.query(`insert into public.staff_permission_catalog(permission_key,label,category)
      values($1,$1,'Finance') on conflict do nothing`, [key]);
    await db.query(`insert into public.staff_role_permission_defaults(role,permission_key,allowed)
      values ('owner',$1,true),('coach',$1,false)
      on conflict(role,permission_key) do update set allowed=excluded.allowed`, [key]);
  }
  const email = 'seed-member@example.invalid';
  const {id: contact} = (await db.query(`insert into public.contacts(first_name,email,country,state)
    values ('Test',$1,'Canada','Ontario') returning id`, [email])).rows[0];
  const membership = (await db.query(`insert into public.client_memberships(primary_contact_id,program_code,currency)
    values ($1,'holistic-foundations','CAD') returning *`, [contact])).rows[0];
  const list = `select id,name,program_code,billing_interval,interval_count,amount_cents,currency
    from public.billing_plans where active and currency='CAD' and billing_interval in ('monthly','custom') order by name`;
  await db.query('set local role authenticated');
  await db.query("select set_config('request.jwt.claim.sub',$1,true)", [coach]);
  assert.equal((await db.query(list)).rowCount, 0);
  await db.query("select set_config('request.jwt.claim.sub',$1,true)", [owner]);
  const plans = (await db.query(list)).rows;
  await renderPlans(t, membership, plans);
  await db.query('reset role');
  await db.query("update private.payment_configuration set enabled=true,provider_mode='sandbox'");
  await db.query("select set_config('request.jwt.claim.sub','',true)");
  await db.query('set local role service_role');
  const {saved} = (await db.query("select public.nmi_billing_subscription_command('staff_assign',$1) as saved", [{
    actor_id: owner, membership_id: membership.id, billing_plan_id: plans.find(p => p.name === '3-Month').id,
    provider_mode: 'sandbox', sandbox_recipients: [email], token_hash: createHash('sha256').update(randomUUID()).digest('hex'),
  }])).rows[0];
  assert.equal(saved.status, 'pending');
  assert.equal(saved.amount_cents, 26700);
  assert.equal(saved.interval_count, 3);
  await db.query('reset role');
  assert.deepEqual((await db.query('select * from public.client_memberships where id=$1', [membership.id])).rows[0], membership);
  assert.equal((await db.query('select 1 from private.nmi_payment_attempts where contact_id=$1', [contact])).rowCount, 0);
  await db.query('set local role authenticated');
  await db.query("select set_config('request.jwt.claim.sub',$1,true)", [owner]);
  const {records} = (await db.query('select public.staff_billing_subscription_list($1) as records', [contact])).rows[0];
  assert.equal(records.length, 1);
  assert.equal(records[0].subscription_id, saved.subscription_id);
  assert.equal(records[0].billing_plan_name, '3-Month');
  assert.equal(records[0].status, 'pending');
});
