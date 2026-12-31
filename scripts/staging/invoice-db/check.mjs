import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

export const issuer = 'f66dcc46c251e0d976ae7e4763faf537f2bd9878520197a4549ec636fa652c61';
export const plans = [
  {code:'holistic_foundations_monthly_99', cents:9900, months:1, label:'monthly'},
  {code:'holistic_foundations_3_month', cents:26700, months:3, label:'three'},
  {code:'holistic_foundations_6_month', cents:47400, months:6, label:'six'},
  {code:'holistic_foundations_annual', cents:82800, months:12, label:'annual'},
];

// Synthetic idempotency keys scoped to one immutable preview. The DB, not this
// reader, must have assigned this identifier to each invoice.
export function nonce(deploy, code) {
  const s = createHash('sha256').update('invoice-455/' + deploy + '/' + code).digest('hex');
  return [s.slice(0,8), s.slice(8,12), '4'+s.slice(13,16), '8'+s.slice(17,20), s.slice(20,32)].join('-');
}

export async function read(db, commit, deploy) {
  return db.transaction(async tx => {
    await tx.exec('SET TRANSACTION READ ONLY');
    const {rows:[stats]} = await tx.query(`SELECT
      current_setting('transaction_read_only') as read_only,
      encode(sha256(convert_to(pg_get_functiondef(
        'public.staff_create_cad_enrollment_invoice(uuid,uuid,uuid,uuid,text,text)'::regprocedure),
        'UTF8')),'hex') as issuer_sha256,
      (select count(*)::int from public.contacts) as contacts,
      (select count(*)::int from private.payment_invoices) as invoices,
      (select count(*)::int from private.payment_requests) as requests,
      (select count(*)::int from private.payment_installments) as installments,
      (select count(*)::int from private.nmi_payment_attempts) as attempts,
      (select count(*)::int from private.nmi_payment_ledger) as ledger_entries,
      (select count(*)::int from public.payment_records) as payments,
      (select count(*)::int from private.payment_receipt_outbox) as receipt_jobs`);
    assert.deepEqual(stats,{read_only:'on',issuer_sha256:issuer,contacts:4,invoices:4,requests:4,
      installments:4,attempts:0,ledger_entries:0,payments:0,receipt_jobs:0});
    const drafts = [];
    for (const p of plans) {
      const months = Math.max(3,p.months);
      const id = nonce(deploy,p.code);
      const {rows} = await tx.query(`
        select i.id invoice_id, r.plan_code, i.currency, i.total_cents, r.billing_interval_months,
               r.minimum_commitment_months, r.minimum_contract_amount_cents,
               private.payment_invoice_snapshot(i)->>'status' status,
               r.provider_mode, r.merchant_route, r.status request_status, t.status installment_status,
               i.sent_at, i.paid_at
        from private.payment_invoices i
        join private.payment_requests r on r.id=i.payment_request_id and r.nonce=i.id
          and r.contact_id=i.contact_id and r.created_by=i.created_by and r.total_cents=i.total_cents
          and r.country=i.country and r.currency=i.currency and r.plan='monthly' and r.product='program_plan'
        join private.payment_installments t on t.request_id=r.id and t.number=1 and t.amount_cents=i.total_cents
        join public.contacts c on c.id=i.contact_id and c.assigned_to=i.created_by
        join public.journey_enrollment_activations a on a.contact_id=c.id and a.id=r.activation_id
          and a.plan_code=r.plan_code and a.plan_price_id=r.plan_price_id and a.amount_cents=i.total_cents
          and a.currency=i.currency and a.payment_status='pending' and a.agreement_status='signed'
        where i.id=$1 and i.nonce=i.id and i.country='CA' and c.email=$2
          and i.send_started_at is null and i.send_claim_id is null and i.send_claimed_at is null
          and i.reconciled_at is null and i.reconciled_entry_id is null
          and private.staff_action_allowed(i.created_by,'finance.manage',c.id)
          and private.payment_invoice_snapshot(i)->>'ledger_paid_cents'='0'`, [id,p.label+'@invoice455.invalid']);
      assert.deepEqual(rows,[{invoice_id:id,plan_code:p.code,currency:'CAD',total_cents:p.cents,
        billing_interval_months:p.months,minimum_commitment_months:months,
        minimum_contract_amount_cents:p.cents*months/p.months,status:'draft',provider_mode:'sandbox',
        merchant_route:'CA_NMI',request_status:'pending',installment_status:'pending',sent_at:null,paid_at:null}]);
      drafts.push(rows[0]);
    }
    return {synthetic:true, database:'PostgreSQL (PGlite)', commit, deploy, ...stats, drafts};
  });
}
