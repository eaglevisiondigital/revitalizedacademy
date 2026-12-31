import {sendBillingEmail} from './billing-mail.mjs';
import {paymentRpc} from './payment-rpc.mjs';
import {requireEnrollmentNmi} from './payment-gateway.mjs';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

// Receipt delivery only. The database chooses the recipient and amount.
// The lease rotates, but the mail idempotency key stays fixed across retries.
export async function deliverCoachingReceipt(env, {fetcher = fetch} = {}) {
  if (env.get('CONTEXT') !== 'production' ||
      env.get('SITE_ID') !== 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06') return {processed: 0};
  const key = env.get('RESEND_API_KEY'), from = env.get('REVITALIZED_EMAIL_FROM');
  if (env.get('RVA_PAYMENT_GATEWAY') !== 'nmi' || requireEnrollmentNmi(env,'CAD') !== 'live' ||
      !key?.trim() || !from?.trim()) throw Error('Receipt worker unavailable');

  const rpc = paymentRpc(env,fetcher);
  const command = (p_action,p_data) => rpc('coaching_receipt_command',{p_action,p_data});
  const job = await command('claim',{});
  if (job === null) return {processed: 0};
  if (!uuid.test(job?.id) || !uuid.test(job?.lease) || job.provider_mode !== 'live' ||
      job.currency !== 'CAD' || job.amount_cents !== 9900 || !['membership','renewal'].includes(job.kind)) {
    throw Error('Invalid receipt claim');
  }

  await sendBillingEmail(fetcher,{key,from},'rva-coaching-receipt-' + job.id,job.payer_email,
    {mode:'live',currency:'CAD',cents:9900,kind:job.kind});
  await command('sent',{id:job.id,lease:job.lease});
  return {processed: 1};
}
