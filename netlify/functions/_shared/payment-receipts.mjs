import {sendBillingEmail} from './billing-mail.mjs';
import {hash} from './payment-domain.mjs';
import {paymentMode, paymentRpc} from './payment-rpc.mjs';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const kinds = new Set(['receipt','invoice_paid','webinar','enrollment','membership','renewal','refund','void']);

// Only the scheduled production worker consumes this queue. The restricted
// command revalidates the ledger, signed-event match and recipient at claim.
// A lost acknowledgement expires the lease without changing the delivery key.
export async function deliverPaymentReceipt(env, {fetcher = fetch} = {}) {
  if (env.get('CONTEXT') !== 'production' ||
      env.get('SITE_ID') !== 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06') return {processed: 0};
  const key = env.get('RESEND_API_KEY'), from = env.get('REVITALIZED_EMAIL_FROM');
  if (paymentMode(env) !== 'live' || env.get('RVA_PAYMENT_GATEWAY') !== 'nmi' ||
      !env.get('RVA_NMI_LIVE_WEBHOOK_SIGNING_KEY')?.trim() || !key?.trim() || !from?.trim()) {
    throw Error('Receipt worker unavailable');
  }
  const rpc = paymentRpc(env,fetcher);
  const command = (p_action,p_data) => rpc('nmi_receipt_command',{p_action,p_data});
  const job = await command('claim',{});
  if (job === null) return {processed: 0};

  const r = job.request;
  if (!uuid.test(job.id) || !uuid.test(job.lease) || !uuid.test(job.nmi_attempt_id) ||
      !uuid.test(r?.id) || !uuid.test(r.contact_id) || r.id !== job.request_id ||
      job.provider_mode !== 'live' || r.provider_mode !== 'live' || !kinds.has(job.kind) ||
      !((r.currency === 'CAD' && r.merchant_route === 'CA_NMI') ||
        (r.currency === 'USD' && r.merchant_route === 'US_NMI')) ||
      job.nmi_binding_sha256 !== hash([job.nmi_attempt_id,r.id,r.contact_id,r.payer_email,
        r.currency,job.amount_cents,job.kind].join('\n'))) {
    throw Error('Invalid receipt claim');
  }
  const dispatch_id = await sendBillingEmail(fetcher,{key,from},
    'rva-payment-receipt-' + job.id,r.payer_email,
    {mode:'live',kind:job.kind,currency:r.currency,cents:job.amount_cents});
  await command('sent',{id:job.id,lease:job.lease,dispatch_id});
  return {processed: 1};
}
