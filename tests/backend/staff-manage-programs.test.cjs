const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

if (process.env.PGHOST !== '127.0.0.1' || !/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '')
    || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE) throw Error('Disposable loopback database required');

const db = new Client();
const query = (sql, args) => db.query(sql, args);
const owner = randomUUID(), admin = randomUUID(), member = randomUUID();
const code = 'test-program-' + randomUUID();
const save = 'SELECT public.staff_update_program($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) AS program';
const read = 'SELECT to_jsonb(p) AS program FROM public.program_catalog p WHERE program_code=$1';
const override = `INSERT INTO public.staff_permission_overrides(user_id,permission_key,allowed,updated_by)
  VALUES($1,'programs.manage',$2,$3)`;
let edit;

async function asUser(id, sql, args) {
  await query('SAVEPOINT program_actor');
  try {
    await query(id ? 'SET LOCAL ROLE authenticated' : 'SET LOCAL ROLE anon');
    await query("SELECT set_config('request.jwt.claim.sub',$1,true)", [id || '']);
    const { rows } = await query(sql, args);
    await query('RESET ROLE');
    await query("SELECT set_config('request.jwt.claim.sub','',true)");
    return rows[0];
  } catch (error) {
    await query('ROLLBACK TO program_actor');
    throw error;
  } finally {
    await query('RELEASE program_actor');
  }
}

before(() => db.connect());
after(() => db.end());
beforeEach(async () => {
  await query('BEGIN');
  for (const id of [owner, admin, member]) {
    await query('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,$2,now())', [id, id + '@example.invalid']);
  }
  await query("INSERT INTO public.staff_access(user_id,role) VALUES($1,'owner'),($2,'admin')", [owner, admin]);
  await query(`INSERT INTO public.program_catalog(program_code, name, program_type, default_commitment_months, pricing, metadata)
    VALUES ($1, 'TEST Foundations', 'membership', 6, '{"weekly_cents":2500,"monthly_cents":9900,"currency":"CAD"}',
            '{"family_profiles":5,"preserve":null}')`, [code]);
  const { program } = await asUser(owner, read, [code]);
  edit = [code, program.updated_at, 'TEST Foundations', 'membership', true, 6, null, 2500, 9900, null];
});
afterEach(() => query('ROLLBACK'));

test('Manage Programs inherits only for Owner, and appears in the existing staff matrix', async () => {
  const { rows } = await query("SELECT role,allowed FROM public.staff_role_permission_defaults WHERE permission_key='programs.manage'");
  assert.deepEqual(Object.fromEntries(rows.map(r => [r.role, r.allowed])),
    { owner: true, admin: false, support: false, coach: false, financial: false });
  const matrix = `SELECT label,role_default_allowed,override_allowed,effective_allowed
    FROM public.admin_staff_permission_matrix WHERE permission_key='programs.manage' AND user_id=$1`;
  assert.deepEqual(await asUser(owner, matrix, [owner]), {
    label: 'Manage Programs', role_default_allowed: true, override_allowed: null, effective_allowed: true,
  });
  for (const id of [owner, admin]) {
    const row = await asUser(id, "SELECT allowed FROM public.my_staff_permissions_view WHERE permission_key='programs.manage'");
    assert.equal(row.allowed, id === owner);
  }
});

test('Owner edits all fields, preserves unrelated values and reads back status, price, duration and audit', async () => {
  const { program: first } = await asUser(owner, save, edit);
  assert.deepEqual(first.pricing, { currency: 'CAD', weekly_cents: 2500, monthly_cents: 9900 });
  assert.deepEqual(first.metadata, { family_profiles: 5, preserve: null });
  const { program: second } = await asUser(owner, save,
    [code, first.updated_at, 'TEST Cohort', 'cohort', false, null, 40, null, null, 123456]);
  assert.deepEqual((await asUser(owner, read, [code])).program, second);
  assert.deepEqual(second, {
    ...first, name: 'TEST Cohort', program_type: 'cohort', active: false, default_commitment_months: null,
    metadata: { ...first.metadata, duration_days: 40 }, pricing: { currency: 'CAD', one_time_cents: 123456 },
    updated_at: second.updated_at,
  });
  const audit = await query(`SELECT actor_user_id, previous_value, new_value FROM public.manual_override_audit
    WHERE action='program_updated' AND new_value->>'program_code'=$1 AND new_value->>'name'='TEST Cohort'`, [code]);
  assert.deepEqual(audit.rows, [{ actor_user_id: owner, previous_value: first, new_value: second }]);
  const { program: third } = await asUser(owner, save,
    [code, second.updated_at, 'TEST Intensive', 'coaching', true, 12, null, null, null, null]);
  assert.equal(third.active, true);
  assert.equal(third.default_commitment_months, 12);
  assert.deepEqual(third.metadata, first.metadata);
  assert.deepEqual(third.pricing, { currency: 'CAD' });
  await assert.rejects(asUser(owner, save, edit), { code: '40001' });
  assert.deepEqual((await asUser(owner, read, [code])).program, third);
});

test('RPC enforces overrides and active staff membership, with no direct browser write path', async () => {
  await query("INSERT INTO public.staff_permission_catalog(permission_key,label,category) VALUES('learning.manage','Learning','Learning') ON CONFLICT DO NOTHING");
  await query("INSERT INTO public.staff_permission_overrides(user_id,permission_key,allowed,updated_by) VALUES($1,'learning.manage',true,$2)", [admin, owner]);
  for (const id of [null, member, admin]) await assert.rejects(asUser(id, save, edit), { code: '42501' });
  await assert.rejects(asUser(owner, 'UPDATE public.program_catalog SET active=false WHERE program_code=$1', [code]), { code: '42501' });
  await query("UPDATE public.staff_permission_catalog SET active=false WHERE permission_key='programs.manage'");
  await assert.rejects(asUser(owner, save, edit), { code: '42501' });
  await query("UPDATE public.staff_permission_catalog SET active=true WHERE permission_key='programs.manage'");
  await query(override, [owner, false, owner]);
  await assert.rejects(asUser(owner, save, edit), { code: '42501' });
  await query(override, [admin, true, owner]);
  const { program } = await asUser(admin, save, edit.with(8, 9100));
  assert.equal(program.pricing.monthly_cents, 9100);
  await query("UPDATE public.staff_access SET onboarding_status='pending' WHERE user_id=$1", [admin]);
  await assert.rejects(asUser(admin, save, edit.with(1, program.updated_at)), { code: '42501' });
  await query("UPDATE public.staff_access SET status='inactive', onboarding_status='complete' WHERE user_id=$1", [admin]);
  await assert.rejects(asUser(admin, save, edit.with(1, program.updated_at)), { code: '42501' });
});

test('Malformed prices, durations and required fields fail without changing the program', async () => {
  for (const [field, value] of [[2, '  '], [2, 'A'.repeat(161)], [3, 'invalid'], [4, null], [5, -1], [6, 40], [7, -50], [9, 1]]) {
    await assert.rejects(asUser(owner, save, edit.with(field, value)), { code: '22023' });
  }
  await assert.rejects(asUser(owner, save, edit.with(0, 'test-missing')), { code: 'P0002' });
  assert.equal((await asUser(owner, read, [code])).program.updated_at, edit[1]);
});

const saveCopy = 'SELECT public.staff_update_program($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) AS program';
const saveCurrency = 'SELECT public.staff_update_program($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) AS program';

test('One-time catalog currency requires Manage Programs, is audited and cannot be replaced', async () => {
  await query("UPDATE public.program_catalog SET pricing='{}' WHERE program_code=$1", [code]);
  const { program: unpriced } = await asUser(owner, read, [code]);
  const args = [code, unpriced.updated_at, '6-Month Wellness Intensive', 'coaching', true, 6, null,
    null, null, 900000, 'TEST coaching', ['TEST kickoff'], 'CAD'];
  for (const id of [null, member, admin]) await assert.rejects(asUser(id, saveCurrency, args), { code: '42501' });
  for (const currency of [null, '', 'EUR', 'cad']) {
    await assert.rejects(asUser(owner, saveCurrency, args.with(12, currency)), { code: '22023' });
  }
  for (const invalid of [args.with(9, null), args.with(9, null).with(8, 8900)]) {
    await assert.rejects(asUser(owner, saveCurrency, invalid), { code: '22023' });
  }
  assert.deepEqual((await asUser(owner, read, [code])).program, unpriced);
  const { program: priced } = await asUser(owner, saveCurrency, args);
  assert.deepEqual(priced.pricing, { one_time_cents: 900000, currency: 'CAD' });
  assert.deepEqual(priced.metadata, { ...unpriced.metadata, description: args[10], inclusions: args[11] });
  await assert.rejects(asUser(owner, saveCurrency, args), { code: '40001' });
  const replace = args.with(1, priced.updated_at).with(12, 'USD').with(9, 700000);
  await assert.rejects(asUser(owner, saveCurrency, replace), { code: '22023' });
  assert.deepEqual((await asUser(owner, read, [code])).program, priced);
  const { rows } = await query(`SELECT action,actor_user_id,previous_value,new_value FROM public.manual_override_audit
    WHERE permission_key='programs.manage' AND new_value->>'program_code'=$1 ORDER BY action`, [code]);
  const interim = { ...priced, pricing: { one_time_cents: 900000 } };
  assert.deepEqual(rows, [
    { action: 'program_currency_set', actor_user_id: owner, previous_value: interim, new_value: priced },
    { action: 'program_updated', actor_user_id: owner, previous_value: unpriced, new_value: interim },
  ]);
});

test('Older clients keep unqualified catalog prices until an authorized editor chooses a currency', async () => {
  await query("UPDATE public.program_catalog SET pricing='{}' WHERE program_code=$1", [code]);
  const args = [code, edit[1], '12-Month Total Wellness Intensive', 'coaching', true, 12, null, null, null, 123456];
  const { program: legacy } = await asUser(owner, save, args);
  assert.deepEqual(legacy.pricing, { one_time_cents: 123456 });
  await query(override, [admin, true, owner]);
  const updated = [...args.with(1, legacy.updated_at), null, null, 'GBP'];
  const { program: priced } = await asUser(admin, saveCurrency, updated);
  assert.deepEqual(priced.pricing, { one_time_cents: 123456, currency: 'GBP' });
  const { program: reopened } = await asUser(owner, save, args.with(1, priced.updated_at));
  assert.deepEqual(reopened.pricing, priced.pricing);
});

test('Manage Programs protects, preserves and audits description and ordered inclusions including explicit clears', async () => {
  const description = 'TEST multi-line description\nSecond paragraph.';
  const inclusions = ['TEST welcome call', 'TEST coach check-in', 'TEST meal guide'];
  const args = [...edit, description, inclusions];
  for (const id of [null, member, admin]) await assert.rejects(asUser(id, saveCopy, args), { code: '42501' });
  const { program: authored } = await asUser(owner, saveCopy, args);
  assert.deepEqual(authored.metadata, { family_profiles: 5, preserve: null, description, inclusions });
  assert.deepEqual((await asUser(owner, read, [code])).program, authored);
  await assert.rejects(asUser(owner, saveCopy, args), { code: '40001' });
  // A previous editor version or a partial payload must not delete authored copy.
  const { program: legacy } = await asUser(owner, save, edit.with(1, authored.updated_at));
  assert.deepEqual(legacy.metadata, authored.metadata);
  const { program: updated } = await asUser(owner, saveCopy, [...edit.with(1, legacy.updated_at), 'TEST revised', null]);
  assert.deepEqual(updated.metadata, { ...authored.metadata, description: 'TEST revised' });
  const { program: cleared } = await asUser(owner, saveCopy, [...edit.with(1, updated.updated_at), '', []]);
  assert.deepEqual(cleared.metadata, { family_profiles: 5, preserve: null, description: '', inclusions: [] });
  const audit = await query(`SELECT previous_value,new_value FROM public.manual_override_audit
    WHERE actor_user_id=$1 AND action='program_updated' AND new_value->>'program_code'=$2
      AND new_value->'metadata'->>'description'=''`, [owner, code]);
  assert.deepEqual(audit.rows, [{ previous_value: updated, new_value: cleared }]);
});

test('Description and inclusion limits are enforced before changing the catalog', async () => {
  for (const [text, items] of [
    ['X'.repeat(4001), []], ['TEST\x01', []], ['', Array(51).fill('TEST')], ['', ['X'.repeat(301)]],
    ['', [' ']], ['', ['two\nlines']], ['', [null]], ['', [['nested']]],
  ]) {
    await assert.rejects(asUser(owner, saveCopy, [...edit, text, items]), { code: '22023' });
  }
  assert.equal((await asUser(owner, read, [code])).program.updated_at, edit[1]);
  const description = 'X'.repeat(4000);
  const inclusions = Array.from({ length: 50 }, (_, i) => String(i).padEnd(300, 'X'));
  const { program } = await asUser(owner, saveCopy, [...edit, description, inclusions]);
  assert.equal(program.metadata.description, description);
  assert.deepEqual(program.metadata.inclusions, inclusions);
});
