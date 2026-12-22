import {timingSafeEqual} from 'node:crypto';
import scope from '../../../config/nmi-billing-preview.json' with {type: 'json'};
import {decimal, hash} from '../../functions/_shared/payment-domain.mjs';
import {billingMail, sendBillingEmail, isTestBillingMail} from '../../functions/_shared/billing-mail.mjs';
import {paymentEnvironment, paymentMode, paymentRpc, sandboxRecipient, sandboxRecipients} from '../../functions/_shared/payment-rpc.mjs';

type Env = {get(key: string): string | undefined};
type Job = {id: string; claim: string; cycle: number; currency: string; amount_cents: number; payer_email: string};
type Letter = {subject: string; text: string};
const alias = `https://deploy-preview-${scope.acceptance.review}--${scope.host}`;
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

function inScope(env: Env) {
  if (env.get('CONTEXT') !== 'deploy-preview' || env.get('RVA_PAYMENTS_ORIGIN') !== alias ||
      env.get('DEPLOY_PRIME_URL') !== alias || env.get('RVA_PAYMENT_GATEWAY') !== 'nmi' ||
      env.get('RVA_PAYMENTS_MODE') !== 'sandbox') return false;
  return paymentEnvironment(env).url === `https://${scope.projectRef}.supabase.co` && paymentMode(env) === 'sandbox';
}

// Use the invoice sender's real serialization and idempotency contract. This
// transport has no network delegate, provider credentials or mailbox mapping.
// Only the canonical subject and text go back to the private TEST outbox.
async function render(env: Env, job: Job): Promise<Letter> {
  if (typeof job.payer_email !== 'string' || !/^[^@\s,;<>*"\\]+@[^@\s,;<>*"\\]+\.[^@\s,;<>*"\\]+$/.test(job.payer_email) ||
      !Number.isSafeInteger(job.cycle) || job.cycle < 1 || job.currency !== 'CAD' ||
      !Number.isSafeInteger(job.amount_cents) || job.amount_cents < 1) throw Error('Invalid managed receipt');
  sandboxRecipient(env, job.payer_email);
  const data = {kind: 'membership', mode: 'sandbox', currency: job.currency, cents: job.amount_cents, cycle: job.cycle};
  const {subject, html} = billingMail(data);
  // The TEST outbox function validates this private audit string byte for byte.
  // It is never used as an email body.
  const text = ['ReVitalized Academy', 'TEST receipt · No live funds were collected.', '',
    'Membership payment · Cycle ' + job.cycle, 'Payment received: ' + decimal(job.amount_cents) + ' CAD'].join('\n');
  const id = 'rva-managed-receipt-' + job.id;
  const bindings = {key: 'capture-only', from: 'receipts@example.invalid'};
  let letter: Letter | undefined;
  const capture: typeof fetch = async (url, init) => {
    if (letter || url !== 'https://api.resend.com/emails' || init?.method !== 'POST' ||
        new Headers(init.headers).get('idempotency-key') !== id || typeof init.body !== 'string') {
      throw Error('Invalid capture');
    }
    const msg = JSON.parse(init.body);
    if (Object.keys(msg).sort().join(',') !== 'from,html,subject,text,to' || msg.from !== bindings.from ||
        !Array.isArray(msg.to) || msg.to.length !== 1 || msg.to[0] !== job.payer_email ||
        msg.subject !== subject || !isTestBillingMail(msg) || msg.html !== html) throw Error('Unexpected receipt envelope');
    letter = {subject, text};
    return new Response(null, {status: 204});
  };
  await sendBillingEmail(capture, bindings, id, job.payer_email, data);
  if (!letter) throw Error('Missing receipt capture');
  return letter;
}

export async function captureManagedReceipt(env: Env, database: typeof fetch) {
  if (!inScope(env)) return {captured: 0};
  const recipients = sandboxRecipients(env);
  if (!recipients.length) return {captured: 0};
  const rpc = paymentRpc(env, database);
  const call = (action: string, data: Record<string, unknown>) => rpc('billing_test_subscription_receipt',
    {p_action: action, p_data: {...data, provider_mode: 'sandbox'}});
  const job = await call('claim', {recipients});
  if (job === null) return {captured: 0};
  if (!uuid.test(job?.id) || !uuid.test(job?.claim)) throw Error('Invalid receipt lease');
  const lease = {id: job.id, claim: job.claim};
  let letter: Letter;
  try {
    letter = await render(env, job);
  } catch (error) {
    await call('done', {...lease, captured: false});
    throw error;
  }
  // A lost acknowledgement is resolved by a later lease, never a second sale.
  const result = await call('done', {...lease, captured: true, ...letter});
  if (result?.accepted !== true) throw Error('Receipt capture was not accepted');
  return {captured: 1};
}

export async function captureMatchedSale(eventId: string, env: Env, database: typeof fetch) {
  if (!inScope(env)) return 'invoice'; // Keep the existing #336 handler untouched.
  const result = await paymentRpc(env, database)('billing_test_subscription_receipt', {
    p_action: 'webhook_kind', p_data: {provider_mode: 'sandbox', event_id: eventId},
  });
  if (result?.kind === 'managed') await captureManagedReceipt(env, database);
  return result?.kind;
}

export async function captureAfterPayment(action: string, response: Response, env: Env, database: typeof fetch) {
  const operation = action.replaceAll('-', '_');
  if (!response.ok || !inScope(env) || !['complete', 'staff_charge_due', 'staff_retry', 'run_due'].includes(operation)) return;
  const data = await response.clone().json();
  if ((operation === 'complete' ? data?.payment_outcome : data?.status) === 'succeeded') {
    await captureManagedReceipt(env, database);
  }
}

// The separate retry is intentionally incapable of calling any payment command.
export async function receiptWorker(request: Request, env: Env, database: typeof fetch) {
  const secret = env.get('RVA_BILLING_PREVIEW_WORKER_TOKEN');
  const header = request.headers.get('authorization') ?? '';
  const headers = {'cache-control': 'no-store'};
  if (request.method !== 'POST' || request.url !== alias + '/api/billing-subscriptions/capture-receipt' ||
      !inScope(env) || !secret || secret.length < 32 || header.length > 512 ||
      !timingSafeEqual(Buffer.from(hash(header)), Buffer.from(hash('Bearer ' + secret)))) {
    return Response.json({error: 'request_not_allowed'}, {status: 403, headers});
  }
  return Response.json(await captureManagedReceipt(env, database), {headers});
}
