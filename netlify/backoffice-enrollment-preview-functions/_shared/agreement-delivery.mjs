import scope from '../../../config/backoffice-enrollment-preview.json' with {type: 'json'};
import {isUuid, PaymentError} from '../../functions/_shared/payment-domain.mjs';
import {paymentEnvironment, paymentMode, paymentRpc, sandboxRecipient} from '../../functions/_shared/payment-rpc.mjs';
import {configuredResend} from '../../functions/_shared/resend-mail.mjs';

const previewOrigin = `https://deploy-preview-${scope.review}--${scope.host}`;
const onboardingPath = '/member/onboarding/';
const canonicalOnboardingUrl = 'https://revitalizedacademy.com' + onboardingPath;
const safeHtml = value => value.replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]));

export const agreementDeliveryJson = (body, status = 200) => Response.json(body, {
  status, headers: {'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex'},
});

function invitationEmail(body) {
  const links = typeof body === 'string' ? body.match(/https?:\/\/[^\s<>"']+/g) : null;
  if (links?.length !== 1) throw new PaymentError('agreement_invitation_unavailable', 409);
  const [queuedUrl] = links;
  const previewOnboardingUrl = previewOrigin + onboardingPath;
  const baseUrl = queuedUrl.startsWith(previewOnboardingUrl) ? previewOnboardingUrl : canonicalOnboardingUrl;
  const fragment = queuedUrl.slice(baseUrl.length);
  if (!queuedUrl.startsWith(baseUrl) || (fragment && !/^#enroll=[0-9a-f]{64}$/.test(fragment))) {
    throw new PaymentError('agreement_invitation_unavailable', 409);
  }

  // The shared outbox builds the canonical onboarding URL. Keep its claim credential on the isolated preview.
  const link = previewOnboardingUrl + fragment;
  const text = body.replace(queuedUrl, link);
  const html = '<main style="font-family:Arial,sans-serif;color:#154734"><h1>Your agreement is ready</h1>' +
    '<p>Create or sign in to your own account, verify your email, then reopen this invitation to review and sign your agreement.</p>' +
    '<p><a style="display:inline-block;padding:14px;background:#154734;color:white" href="' + safeHtml(link) + '">Review My Agreement</a></p>' +
    '<p>' + safeHtml(text) + '</p></main>';
  return {text, html};
}

export function createAgreementDelivery(env, fetcher = fetch) {
  const {origin, url} = paymentEnvironment(env);
  if (env.get('CONTEXT') !== 'deploy-preview' || env.get('DEPLOY_PRIME_URL') !== previewOrigin || paymentMode(env) !== 'sandbox') {
    throw new PaymentError('agreement_delivery_unavailable', 503);
  }
  const rpc = paymentRpc(env, fetcher);

  async function getPreviousDelivery(actorId, agreementId) {
    const job = await rpc('backoffice_agreement_delivery_status', {p_actor: actorId, p_agreement_id: agreementId});
    if (job?.status === 'processing') throw new PaymentError('agreement_delivery_in_progress', 409);
    if (job?.status !== 'sent' || !isUuid(job.id) || !isUuid(job.provider_message_id) || !Number.isFinite(Date.parse(job.sent_at))) {
      throw new PaymentError('agreement_delivery_job_unavailable', 409);
    }
    return agreementDeliveryJson({
      ok: true, provider_accepted: true, previously_accepted: true, agreement_id: agreementId, job_id: job.id,
      provider: 'resend', provider_message_id: job.provider_message_id, accepted_at: job.sent_at,
    });
  }

  return async request => {
    try {
      if (request.method !== 'POST' || request.headers.get('origin') !== origin || new URL(request.url).origin !== origin) {
        throw new PaymentError('request_not_allowed', 403);
      }
      const bearer = request.headers.get('authorization');
      if (!bearer?.startsWith('Bearer ')) throw new PaymentError('sign_in_required', 401);
      if (Number(request.headers.get('content-length') || 0) > 1024) throw new PaymentError('request_too_large', 413);
      const raw = await request.text();
      if (raw.length > 1024) throw new PaymentError('request_too_large', 413);
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        throw new PaymentError('invalid_request', 400);
      }
      if (!isUuid(body?.client_agreement_id) || Object.keys(body).length !== 1) throw new PaymentError('invalid_request', 400);

      const key = env.get('RVA_PAYMENTS_SUPABASE_ANON_KEY');
      if (!key) throw new PaymentError('agreement_delivery_unavailable', 503);
      const caller = await fetcher(url + '/auth/v1/user', {
        headers: {apikey: key, Authorization: bearer}, redirect: 'error', signal: AbortSignal.timeout(10_000),
      });
      if (!caller.ok) throw new PaymentError('invalid_session', 401);
      const {id, email_confirmed_at: verifiedAt} = await caller.json();
      if (!isUuid(id) || !verifiedAt) throw new PaymentError('verified_sign_in_required', 403);

      const send = configuredResend(env, 'agreement_email_unavailable', fetcher);
      const agreementId = body.client_agreement_id.toLowerCase();
      const job = await rpc('claim_production_agreement_delivery', {p_actor: id, p_agreement_id: agreementId});
      // A null result from the scoped claim still establishes the actor's contact permission.
      if (!job) return await getPreviousDelivery(id, agreementId);
      if (!isUuid(job.id)) throw new PaymentError('agreement_delivery_job_unavailable', 409);
      const finish = messageId => rpc('finish_production_agreement_delivery', {p_actor: id, p_job_id: job.id, p_message_id: messageId});

      let email;
      try {
        sandboxRecipient(env, job.recipient);
        email = invitationEmail(job.body);
      } catch (error) {
        await finish(null);
        throw error;
      }

      let messageId;
      try {
        messageId = await send({
          idempotencyKey: `rva-preview-${scope.review}-agreement-${job.id}`,
          to: job.recipient, subject: job.subject, ...email,
        });
      } catch {
        // An ambiguous provider response must be retried with the same outbox job and Resend key.
        throw new PaymentError('agreement_delivery_pending', 503);
      }

      const acceptedAt = new Date().toISOString();
      try {
        await finish(messageId);
      } catch {
        // Keep the lease so a retry uses the same Resend idempotency key.
        throw new PaymentError('agreement_delivery_record_unavailable', 503);
      }
      return agreementDeliveryJson({
        ok: true, provider_accepted: true, agreement_id: agreementId, job_id: job.id,
        provider: 'resend', provider_message_id: messageId, accepted_at: acceptedAt,
      });
    } catch (error) {
      return agreementDeliveryJson({error: error instanceof PaymentError ? error.code : 'agreement_delivery_unavailable'},
        error instanceof PaymentError ? error.status : 503);
    }
  };
}
