import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { after, before, test } from 'node:test';
import pg from 'pg';
import { deliverNext, syntheticResend } from '../../previews/foundation-payments/delivery.mjs';

const contact = randomUUID();
const otherContact = randomUUID();
const manager = randomUUID();
const viewer = randomUUID();
const pendingCoach = randomUUID();
const outsider = randomUUID();
const recipient = 'foundation@example.invalid';
const pool = new pg.Pool({
  host: '127.0.0.1',
  port: Number(process.env.RVA_FOUNDATION_PREVIEW_PGPORT),
  database: 'rva_foundation_preview',
  user: 'postgres',
  password: '',
  ssl: false,
});
const read = path => readFile(new URL('../../' + path, import.meta.url), 'utf8');
const first = async (client, sql, params) => (await client.query(sql, params)).rows[0];

before(async () => {
  assert.ok(Number.isInteger(Number(process.env.RVA_FOUNDATION_PREVIEW_PGPORT)),
    'Set the disposable PostgreSQL port');
  // Platform fixtures for the two dependency boundaries. Load the actual
  // payment authorization predicate and pricing seed SQL from this checkout.
  await pool.query(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema private;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
    create table public.contacts (id uuid primary key);
    create table public.staff_access (user_id uuid primary key, status text, role text, onboarding_status text);
    create table private.preview_permissions (actor uuid, permission text, contact uuid);
    create function private.staff_has_permission(uuid, text) returns boolean language sql stable as
      $$select exists(select from private.preview_permissions where actor = $1 and permission = $2)$$;
    create function private.staff_can_access_contact(uuid, uuid) returns boolean language sql stable as
      $$select exists(select from private.preview_permissions where actor = $1 and contact = $2)$$;
    create table public.program_product_plans (plan_code text primary key);
    create table public.payment_merchant_routes (route_key text primary key);
    insert into public.program_product_plans values
      ('holistic_foundations_monthly_flex'), ('holistic_foundations_3_month'), ('holistic_foundations_annual_established');
    insert into public.payment_merchant_routes values
      ('CA_AUTHORIZE_NET'), ('US_AUTHORIZE_NET'), ('GB_PAYMENT_PROVIDER_PENDING');
  `);
  await pool.query('insert into public.contacts values ($1), ($2)', [contact, otherContact]);
  await pool.query(`
    insert into public.staff_access values
      ($1,'active','admin','complete'), ($2,'active','admin','complete'),
      ($3,'active','coach','pending'), ($4,'inactive','admin','complete')
  `, [manager, viewer, pendingCoach, outsider]);
  await pool.query(`
    insert into private.preview_permissions values
      ($1,'finance.manage',$5), ($1,'finance.view',$5), ($2,'finance.view',$5),
      ($3,'finance.manage',$5), ($3,'finance.view',$5), ($4,'finance.manage',$5)
  `, [manager, viewer, pendingCoach, outsider, contact]);

  const pricing = await read('supabase/migrations/20261010120000_holistic_foundations_pricing_v2.sql');
  const payments = await read('supabase/migrations/20261010121000_payments_v1.sql');
  await pool.query(pricing.match(/CREATE TABLE public\.program_plan_prices \([\s\S]*?\n\);/)[0]);
  await pool.query(pricing.match(/INSERT INTO public\.program_plan_prices\([\s\S]*?AS m\(market_code,currency,route_key\);/)[0]);
  await pool.query(payments.match(/create function private\.can_manage_payment_contact\([\s\S]*?\$\$;/)[0]);
  await pool.query(await read('previews/foundation-payments/schema.sql'));
});
after(() => pool.end());

async function staff(actor, sql, params, role = 'authenticated') {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(role === 'anon' ? 'set local role anon' : 'set local role authenticated');
    await client.query("select set_config('request.jwt.claim.sub', $1, true)", [actor ?? '']);
    const { rows } = await client.query(sql, params);
    await client.query('commit');
    return rows;
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}

const create = (actor, reference, scopedContact = contact) => staff(actor,
  'select * from foundation_preview.staff_create($1,$2,$3,$4,$5)',
  [scopedContact, reference, 'CA', 'ON', recipient]);
const action = (actor, id, command) => staff(actor,
  'select * from foundation_preview.staff_action($1,$2)', [id, command]);
const list = (actor, filters = [], scopedContact = contact) => staff(actor,
  'select * from foundation_preview.staff_reconcile($1,$2,$3,$4,$5,$6)',
  [scopedContact, ...Array.from({ length: 5 }, (_, index) => filters[index] ?? null)]);
const event = (reference, overrides = {}) => {
  const { country, region, currency, eventId, transaction, status, amount, mid } = {
    country: 'US', region: 'NY', currency: 'USD', eventId: 'event-' + reference,
    transaction: 'txn-' + reference, status: 'paid', amount: 8900, mid: 'SYNTHETIC-US',
    ...overrides,
  };
  return first(pool, 'select * from foundation_preview.synthetic_event($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
    [contact, reference, country, region, recipient, eventId, transaction, status, currency, amount, mid]);
};
const denied = { code: '42501' };

test('US USD 89 and Canada CAD 89 are priced independently, with Quebec excluded', async () => {
  const us = await event(randomUUID());
  const ca = await event(randomUUID(), { country: 'CA', region: 'ON', currency: 'CAD', mid: 'SYNTHETIC-CA' });
  assert.deepEqual([us.country, us.currency, us.amount_cents], ['US', 'USD', 8900]);
  assert.deepEqual([ca.country, ca.currency, ca.amount_cents], ['CA', 'CAD', 8900]);
  for (const region of ['QC', ' qc ', 'Québec', 'Quebec', null]) {
    await assert.rejects(event(randomUUID(), { country: 'CA', region, currency: 'CAD', mid: 'SYNTHETIC-CA' }),
      { message: 'country_or_region_unavailable' });
  }
  await assert.rejects(event(randomUUID(), { region: 'QC' }), { message: 'country_or_region_unavailable' });
  await assert.rejects(event(randomUUID(), { currency: 'CAD' }), { message: 'payment_identity_mismatch' });
  await assert.rejects(event(randomUUID(), { amount: 8901 }), { message: 'payment_identity_mismatch' });
  await assert.rejects(event(randomUUID(), { mid: 'SYNTHETIC-CA' }), { message: 'payment_identity_mismatch' });
});

test('issued documents keep their price and number when the catalog price changes', async () => {
  const reference = randomUUID();
  const issued = await event(reference);
  const setPrice = amount => pool.query(
    "update public.program_plan_prices set amount_cents=$1 where market_code='US' and plan_code='holistic_foundations_3_month'",
    [amount]);
  await setPrice(9000);
  try {
    const replay = await event(reference);
    assert.equal(replay.number, issued.number);
    assert.equal(replay.receipt_number, issued.receipt_number);
    assert.equal(replay.amount_cents, 8900);
    await assert.rejects(event(randomUUID()), { message: 'preview_price_unavailable' });
  } finally {
    await setPrice(8900);
  }
});

test('concurrent duplicate events and reordered statuses keep one invoice and receipt', async () => {
  const reference = randomUUID();
  const [original, duplicate] = await Promise.all([event(reference), event(reference)]);
  assert.equal(duplicate.number, original.number);
  assert.equal(duplicate.receipt_number, original.receipt_number);
  await assert.rejects(event(reference, { status: 'failed' }), { message: 'event_identity_conflict' });
  const settled = await event(reference, { eventId: randomUUID(), status: 'settled' });
  const late = await event(reference, { eventId: randomUUID(), status: 'failed' });
  assert.equal(late.status, 'settled');
  assert.equal(settled.receipt_number, original.receipt_number);
  const refunded = await event(reference, { eventId: randomUUID(), status: 'refunded' });
  const stale = await event(reference, { eventId: randomUUID(), status: 'paid' });
  assert.equal(stale.status, 'refunded');
  assert.equal(refunded.receipt_number, original.receipt_number);
  await assert.rejects(event(randomUUID(), { transaction: original.transaction_id }), { code: '23505' });
  assert.equal((await first(pool, 'select count(*)::int n from foundation_preview.delivery where invoice_id=$1',
    [original.id])).n, 2);
});

test('staff create, send and mark-paid are retry-safe and share automatic numbering', async () => {
  const reference = randomUUID();
  const [[invoice], [duplicate]] = await Promise.all([create(manager, reference), create(manager, reference)]);
  assert.equal(invoice.id, duplicate.id);
  await Promise.all([action(manager, invoice.id, 'send'), action(manager, invoice.id, 'send')]);
  const [[paid], [retried]] = await Promise.all([
    action(manager, invoice.id, 'mark-paid'), action(manager, invoice.id, 'mark-paid'),
  ]);
  assert.equal(paid.status, 'paid');
  assert.equal(paid.paid_by, manager);
  assert.equal(paid.receipt_number, retried.receipt_number);
  const synthetic = await event(randomUUID());
  assert.ok(Number(invoice.number) < Number(paid.receipt_number));
  assert.ok(Number(paid.receipt_number) < Number(synthetic.number));
  assert.ok(Number(synthetic.number) < Number(synthetic.receipt_number));
  await assert.rejects(action(manager, synthetic.id, 'mark-paid'), { message: 'invalid_staff_action' });
});

test('staff authorization and reconciliation filters enforce finance and contact scope', async () => {
  const [invoice] = await create(manager, randomUUID());
  for (const actor of [viewer, pendingCoach, outsider, null, randomUUID()]) {
    await assert.rejects(create(actor, randomUUID()), denied);
    await assert.rejects(action(actor, invoice.id, 'send'), denied);
    await assert.rejects(action(actor, invoice.id, 'mark-paid'), denied);
  }
  for (const actor of [pendingCoach, outsider, null, randomUUID()]) await assert.rejects(list(actor), denied);
  await assert.rejects(list(manager, [], otherContact), denied);
  await assert.rejects(staff(null, 'select * from foundation_preview.invoice', [], 'anon'), denied);
  await assert.rejects(staff(manager, 'select * from foundation_preview.invoice', []), denied);
  await assert.rejects(staff(manager, 'select foundation_preview.synthetic_event(null,null,null,null,null,null,null,null,null,null,null)', []), denied);
  const rows = await list(viewer, ['pending', 'CA', 'CAD', 'MANUAL']);
  assert.ok(rows.some(row => row.id === invoice.id));
  assert.ok(rows.every(row => row.status === 'pending' && row.country === 'CA' && row.currency === 'CAD' && row.mid_tag === 'MANUAL'));
  assert.deepEqual(await list(viewer, ['pending', 'CA', 'USD', 'MANUAL']), []);
  assert.ok((await list(viewer, [], contact)).some(row => row.mid_tag === 'SYNTHETIC-US'));
});

test('PDF attachments render and synthetic Resend deduplicates retries and parallel workers', async () => {
  const mock = syntheticResend();
  const client = await pool.connect();
  const second = await pool.connect();
  try {
    const injectFailure = { emails: { async send(...args) {
      await mock.emails.send(...args);
      return { error: 'synthetic acknowledgement loss' };
    } } };
    await assert.rejects(deliverNext(client, injectFailure), { message: 'Synthetic delivery failed' });
    assert.equal(mock.messages.size, 1);
    while ((await Promise.all([deliverNext(client, mock), deliverNext(second, mock)])).some(Boolean)) {
      // Drain the disposable outbox.
    }
    const { n } = await first(pool, 'select count(*)::int n from foundation_preview.delivery where sent_at is not null');
    assert.equal(mock.messages.size, n);
    assert.equal(await deliverNext(client, mock), false);
    const contents = [...mock.messages.values()].map(message => {
      const [attachment] = message.attachments;
      assert.match(attachment.filename, /^RVA-[IR]-\d+\.pdf$/);
      assert.deepEqual(message.to, [recipient]);
      return execFileSync('pdftotext', ['-', '-'], { input: Buffer.from(attachment.content, 'base64'), encoding: 'utf8' });
    });
    assert.ok(contents.some(text => /Invoice total: USD 89\.00/.test(text)));
    assert.ok(contents.some(text => /Amount paid: CAD 89\.00/.test(text) && /Invoice: RVA-I-/.test(text)));
    assert.ok(contents.every(text => text.includes('SYNTHETIC PREVIEW')));
  } finally {
    client.release();
    second.release();
  }
});
