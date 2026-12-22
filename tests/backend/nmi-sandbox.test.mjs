import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import pg from 'pg';
import { coachingMembershipApp } from '../../netlify/functions/_shared/coaching-membership.mjs';
import { nmiWebhook } from '../../netlify/functions/_shared/nmi-webhook.mjs';
import { paymentApp } from '../../netlify/functions/_shared/payments.mjs';

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE ?? '') ||
    process.env.PGHOST !== '127.0.0.1' || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE) {
  throw new Error('Isolated local database required');
}

const origin = 'https://deploy-preview-999--revitalizedacademy.netlify.app';
const supabase = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const gatewayURL = 'https://sandbox.nmi.com/api/transact.php';
const mailURL = 'https://api.resend.com/emails';
const email = 'buyer@example.invalid';
const fixture = {
  CONTEXT: 'deploy-preview',
  SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
  DEPLOY_PRIME_URL: origin,
  RVA_PAYMENTS_PREVIEW_ORIGIN: origin,
  RVA_PAYMENTS_ORIGIN: origin,
  RVA_PAYMENTS_SUPABASE_URL: supabase,
  RVA_PAYMENTS_SUPABASE_ANON_KEY: 'fixture-anon',
  RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY: 'fixture-service',
  RVA_PAYMENTS_MODE: 'sandbox',
  RVA_PAYMENTS_ENABLED: 'true',
  RVA_PAYMENT_GATEWAY: 'nmi',
  RVA_PAYMENTS_SANDBOX_RECIPIENTS: email,
  RVA_NMI_SANDBOX_API_KEY: 'fixture-security-key',
  RVA_NMI_SANDBOX_TOKENIZATION_KEY: 'fixture-tokenization-key',
  RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY: 'fixture-webhook-key',
  RVA_NMI_SANDBOX_CAD_PROCESSOR_ID: 'fixture-cad-processor',
  RVA_NMI_SANDBOX_USD_PROCESSOR_ID: 'fixture-usd-processor',
  RESEND_API_KEY: 'fixture-resend',
  REVITALIZED_EMAIL_FROM: 'billing@example.invalid',
};
const env = { get: name => fixture[name] };
const staffToken = 'fixture-staff-token';

const rpcSignatures = {
  payment_invoice_command: ['p_action', 'p_data'],
  payment_service_command: ['p_action', 'p_data'],
  nmi_checkout_command: ['p_action', 'p_data'],
  nmi_payment_command: ['p_action', 'p_data'],
  staff_coaching_membership: ['p_action', 'p_contact', 'p_data'],
  coaching_membership_command: ['p_action', 'p_data'],
};

function mockTransport(db, staff) {
  const mails = [];
  const transactions = [];
  const rpcErrors = [];
  async function rpc(name, body, authorization) {
    const signature = rpcSignatures[name];
    assert(signature, `unexpected RPC ${name}`);
    const isStaff = authorization === `Bearer ${staffToken}`;
    if (!isStaff) assert.equal(authorization, `Bearer ${fixture.RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY}`);
    const role = isStaff ? 'authenticated' : 'service_role';
    await db.query('savepoint sandbox_rpc');
    try {
      await db.query(`set local role ${role}`);
      await db.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', $2, true),
        set_config('request.jwt.claims', $3, true)`,
      [isStaff ? staff.id : '', role, JSON.stringify({ sub: isStaff ? staff.id : null, role })]);
      const args = signature.map((arg, i) => `${arg} => $${i + 1}`).join(', ');
      const { rows: [row] } = await db.query(`select public.${name}(${args}) as result`, signature.map(arg => body[arg]));
      await db.query('reset role');
      await db.query('release savepoint sandbox_rpc');
      return Response.json(row.result);
    } catch (error) {
      await db.query('rollback to savepoint sandbox_rpc');
      await db.query('release savepoint sandbox_rpc');
      rpcErrors.push(`${name}/${body.p_action}: ${error.message}`);
      return Response.json({ message: error.message }, { status: error.code === '42501' ? 403 : 409 });
    }
  }

  async function fetcher(url, options) {
    const headers = new Headers(options.headers);
    if (url === `${supabase}/auth/v1/user`) {
      assert.equal(headers.get('authorization'), `Bearer ${staffToken}`);
      return Response.json(staff);
    }
    if (url.startsWith(`${supabase}/rest/v1/rpc/`)) {
      return rpc(url.split('/').at(-1), JSON.parse(options.body), headers.get('authorization'));
    }
    if (url === mailURL) {
      mails.push(JSON.parse(options.body));
      return Response.json({ id: 'fixture-email-1' });
    }
    assert.equal(url, gatewayURL, 'mock transport allows the sandbox transaction endpoint only');
    const fields = new URLSearchParams(options.body);
    assert.equal(fields.get('security_key'), fixture.RVA_NMI_SANDBOX_API_KEY);
    for (const cardField of ['ccnumber', 'ccexp', 'cvv']) assert(!fields.has(cardField));
    const type = fields.get('type');
    const id = String(1001 + transactions.length);
    const reply = new URLSearchParams({ response: '1', response_code: '100', transactionid: id, type });
    if (fields.get('customer_vault') === 'add_customer') reply.set('customer_vault_id', 'fixture-vault');
    if (fields.has('amount')) reply.set('amount', fields.get('amount'));
    if (fields.has('currency')) reply.set('currency', fields.get('currency'));
    fields.delete('security_key');
    transactions.push({ id, fields });
    return new Response(reply);
  }

  return { fetcher, transactions, mails, rpcErrors };
}

async function post(handler, path, data, { staff = false, status = 200, errors } = {}) {
  const headers = new Headers({ Origin: origin, 'Content-Type': 'application/json' });
  if (staff) headers.set('Authorization', `Bearer ${staffToken}`);
  const response = await handler(new Request(`${origin}/api/payments/${path}`, {
    method: 'POST', headers, body: JSON.stringify(data),
  }));
  const body = await response.json();
  assert.equal(response.status, status, `${path} returned ${body.error ?? response.status}${errors?.length ? ` (${errors.at(-1)})` : ''}`);
  return body;
}

test('sandbox invoice and coaching lifecycle writes exactly one ledger outcome per mocked transaction', async t => {
  const db = new pg.Client();
  await db.connect();
  await db.query('begin');
  try {
    const staff = { id: randomUUID(), email: 'staff@example.invalid', email_confirmed_at: new Date().toISOString() };
    const contact = randomUUID();
    await db.query('insert into auth.users(id, email, email_confirmed_at) values($1,$2,now())', [staff.id, staff.email]);
    await db.query(`insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope)
      values($1,'owner','active','complete','all')`, [staff.id]);
    await db.query(`update public.staff_access set onboarding_status='complete' where user_id=$1`, [staff.id]);
    for (const permission of ['finance.view', 'finance.manage', 'crm.view']) {
      await db.query(`insert into public.staff_permission_catalog(permission_key,label,category) values($1,$1,'Finance')
        on conflict do nothing`, [permission]);
      await db.query(`insert into public.staff_role_permission_defaults(role,permission_key,allowed) values('owner',$1,true)
        on conflict(role,permission_key) do update set allowed=true`, [permission]);
    }
    await db.query(`insert into public.contacts(id,first_name,last_name,email,country,state)
      values($1,'Sandbox','Buyer',$2,'CA','ON')`, [contact, email]);
    await db.query(`update private.payment_configuration set enabled=true,provider_mode='sandbox',canadian_currency_verified=true`);

    const transport = mockTransport(db, staff);
    const { fetcher, transactions, mails, rpcErrors } = transport;
    const payment = paymentApp(env, { fetcher });
    const membership = coachingMembershipApp(env, { fetcher });
    const staffCall = (path, data, status) => post(payment.handle, path, data, { staff: true, status, errors: rpcErrors });
    const payerCall = (path, data, status) => post(payment.handle, path, data, { status, errors: rpcErrors });
    const membershipCall = (path, data, signedIn = false) => post(membership.handle, `coaching/${path}`, data, { staff: signedIn, errors: rpcErrors });

    const invoice = await staffCall('staff-invoice-create', {
      contact_id: contact, nonce: randomUUID(), due_date: new Date().toISOString().slice(0, 10),
      line_items: [{description: 'Sandbox coaching invoice', amount_cents: 10000}, {description: 'Materials', amount_cents: 2500}],
    });
    assert.equal(invoice.status, 'draft');
    assert.equal((await staffCall('staff-invoice-send', { invoice_id: invoice.id })).status, 'sent');
    assert.equal((await staffCall('staff-invoice-send', { invoice_id: invoice.id })).status, 'sent');
    assert.equal(mails.length, 1);
    assert.deepEqual(mails[0].to, [email]);
    assert.match(mails[0].subject, /^TEST .*invoice/);
    assert.match(mails[0].html, /href="https:\/\/.*Open TEST checkout.*TEST invoice .*test card only\./s);
    assert.match(mails[0].html, /CA\$125\.00/);
    const [, token] = mails[0].html.match(/\/pay\/([A-Za-z0-9_-]{43})/);
    assert.equal((await staffCall('staff-invoice-mark-paid', { invoice_id: invoice.id }, 409)).error, 'invoice_ledger_unmatched');
    const checkout = { token, consent: true, invoice_amount_cents: 12500 };
    assert.equal((await payerCall('begin', checkout)).tokenizationKey, fixture.RVA_NMI_SANDBOX_TOKENIZATION_KEY);
    assert.equal(transactions.length, 0);

    const invoicePaid = await payerCall('complete', { ...checkout, payment_token: 'fixture-invoice-token' });
    assert.equal(invoicePaid.status, 'paid');
    assert.equal(invoicePaid.paid_cents, 12500);
    assert.equal(mails.length, 2);
    assert.deepEqual(mails[1].to, [email]);
    assert.match(mails[1].subject, /^TEST .*payment receipt/);
    assert.match(mails[1].html, /TEST receipt .*No live funds were collected/);
    const [received] = await staffCall('staff-invoice-list', { contact_id: contact });
    assert.equal(received.status, 'paid');
    assert(received.attempt_id);

    const noticeJSON = JSON.stringify({
      event_type: 'transaction.sale.success', event_id: 'fixture-invoice-success', event_body: {
        transaction_id: transactions[0].id, action: { action_type: 'sale', amount: '125.00' }, transaction_type: 'cc',
        currency: 'CAD', features: { is_test_mode: true }, order_id: transactions[0].fields.get('orderid'),
      },
    });
    const nonce = 'fixture-webhook-nonce';
    const digest = createHmac('sha256', fixture.RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY).update(`${nonce}.${noticeJSON}`).digest('hex');
    const webhook = nmiWebhook(env, { fetcher });
    for (const signature of [`t=${nonce},s=${'0'.repeat(64)}`, `t=${nonce},s=${digest}`, `t=${nonce},s=${digest}`]) {
      const response = await webhook(new Request(`${origin}/api/payments/nmi-webhook`, {
        method: 'POST', headers: { 'Webhook-Signature': signature }, body: noticeJSON,
      }));
      assert.equal(response.status, signature.endsWith(digest) ? 200 : 401, rpcErrors.at(-1));
    }
    assert.equal((await db.query('select count(*)::int as count from private.nmi_webhook_inbox')).rows[0].count, 1);

    const retired = await post(membership.handle, 'coaching/staff-create', {contact_id: contact}, {staff: true, status: 410});
    assert.equal(retired.error, 'subscription_managed');
    assert.equal((await membershipCall('staff-list', {contact_id: contact}, true)).length, 0);

    // A synthetic preexisting agreement keeps its historical price and renewal cycle.
    const {rows: [existing]} = await db.query(`insert into private.coaching_memberships
      (contact_id,payer_email,token_hash,provider_mode,country,region,currency)
      values($1,$2,repeat('a',64),'sandbox','CA','ON','CAD') returning id`, [contact, email]);
    const onboarding = await membershipCall('staff-link', {contact_id: contact, membership_id: existing.id}, true);
    const membershipToken = new URL(onboarding.url).hash.slice(1);
    assert(membershipToken);
    const membershipForm = await membershipCall('checkout', { token: membershipToken });
    assert.equal(membershipForm.tokenizationKey, fixture.RVA_NMI_SANDBOX_TOKENIZATION_KEY);
    await membershipCall('charge', { token: membershipToken, payment_token: 'fixture-membership-token', consent: true, country: 'CA', region: 'ON' });
    const active = (await db.query(`select id,status,currency,next_charge_at from private.coaching_memberships
      where contact_id=$1`, [contact])).rows[0];
    assert.equal(active.status, 'active');
    assert.equal(active.currency, 'CAD');
    assert(active.next_charge_at > new Date());

    await db.query(`update private.coaching_memberships set next_charge_at=now()-interval '1 minute' where id=$1`, [active.id]);
    await membership.worker();
    await membership.worker();
    const renewed = (await db.query('select status,next_charge_at from private.coaching_memberships where id=$1', [active.id])).rows[0];
    assert.equal(renewed.status, 'active');
    assert(renewed.next_charge_at > new Date());

    const reversalInput = { attempt_id: received.attempt_id, purpose: 'refund' };
    assert.equal((await staffCall('staff-nmi-reverse', reversalInput, 400)).error, 'invalid_reversal_reason');
    await db.query(`insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by)
      values($1,'finance.manage',false,$1)`, [staff.id]);
    const reason = 'Synthetic client requested a refund';
    assert.equal((await staffCall('staff-nmi-reverse', { ...reversalInput, reason }, 403)).error, 'reversal_not_available');
    assert.equal(transactions.length, 3);
    await db.query(`delete from public.staff_permission_overrides where user_id=$1 and permission_key='finance.manage'`, [staff.id]);
    const refund = await staffCall('staff-nmi-reverse', { ...reversalInput, reason });
    assert.equal(refund.status, 'succeeded');
    const [refunded] = await staffCall('staff-invoice-list', { contact_id: contact });
    assert.equal(refunded.status, 'refunded');
    assert.equal(refunded.ledger_paid_cents, 0);
    const { rows: [{ audit: [audit] }] } = await db.query(`select private.invoice_reversal_history(payment_request_id) audit
      from private.payment_invoices where id=$1`, [invoice.id]);
    assert.equal(audit.issued_by, staff.id);
    assert.equal(audit.amount_cents, 12500);
    assert.equal(audit.reason, reason);
    assert.equal(audit.status, 'succeeded');

    const refundNotice = JSON.stringify({
      event_type: 'transaction.refund.success', event_id: 'fixture-refund-success', event_body: {
        transaction_id: transactions.at(-1).id, action: { action_type: 'refund', amount: '-125.00' }, transaction_type: 'cc',
        currency: 'CAD', features: { is_test_mode: true }, order_id: transactions[0].fields.get('orderid'),
      },
    });
    const refundDigest = createHmac('sha256', fixture.RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY)
      .update(`${nonce}.${refundNotice}`).digest('hex');
    for (let delivery = 0; delivery < 2; delivery++) {
      const reply = await webhook(new Request(`${origin}/api/payments/nmi-webhook`, {
        method: 'POST', headers: { 'Webhook-Signature': `t=${nonce},s=${refundDigest}` }, body: refundNotice,
      }));
      assert.equal(reply.status, 200, rpcErrors.at(-1));
    }
    assert.equal((await db.query("select count(*)::int as count from private.nmi_webhook_inbox where attempt_id is not null")).rows[0].count, 2);

    assert.deepEqual(transactions.map(({ fields }) => [fields.get('type'), fields.get('amount')]),
      [['sale', '125.00'], ['sale', '89.00'], ['sale', '89.00'], ['refund', '125.00']]);
    assert(transactions.slice(0, 3).every(({ fields }) => fields.get('currency') === 'CAD' && fields.get('processor_id') === fixture.RVA_NMI_SANDBOX_CAD_PROCESSOR_ID));
    assert.equal(new Set(transactions.slice(0, 3).map(({ fields }) => fields.get('orderid'))).size, 3);
    assert.equal(transactions[1].fields.get('billing_method'), 'initial_recurring');
    assert.equal(transactions[2].fields.get('billing_method'), 'recurring');
    assert.equal(transactions[2].fields.get('customer_vault_id'), 'fixture-vault');
    assert.equal(transactions[2].fields.get('initial_transaction_id'), transactions[1].id);
    assert.equal(transactions[3].fields.get('transactionid'), transactions[0].id);

    const { rows } = await db.query(`select purpose,status,currency,signed_amount_cents,provider_transaction_id
      from private.nmi_payment_ledger where contact_id=$1 order by provider_transaction_id`, [contact]);
    assert.deepEqual(rows.map(row => [row.purpose, row.status, row.currency, row.signed_amount_cents, row.provider_transaction_id]), [
      ['sale', 'succeeded', 'CAD', 12500, '1001'],
      ['membership_start', 'succeeded', 'CAD', 8900, '1002'],
      ['membership_renewal', 'succeeded', 'CAD', 8900, '1003'],
      ['refund', 'succeeded', 'CAD', -12500, '1004'],
    ]);
    t.diagnostic(`Sandbox outcomes (mocked): ${rows.map(row => `${row.purpose} ${row.signed_amount_cents} ${row.currency} cents`).join(', ')}. Two emails and two persisted signed webhooks.`);
  } finally {
    await db.query('rollback');
    await db.end();
  }
});
