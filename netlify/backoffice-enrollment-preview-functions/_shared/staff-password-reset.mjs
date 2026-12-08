import scope from '../../../config/backoffice-enrollment-preview.json' with {type: 'json'};
import {hash, isUuid, PaymentError} from '../../functions/_shared/payment-domain.mjs';
import {paymentEnvironment, paymentMode, paymentRpc} from '../../functions/_shared/payment-rpc.mjs';
import {configuredResend} from '../../functions/_shared/resend-mail.mjs';

const previewOrigin = `https://deploy-preview-${scope.review}--${scope.host}`;
const emailPattern = /^[^\s@*]+@[^\s@*]+\.[^\s@*]+$/;
const generic = 'If that email belongs to a staff account, a password reset email will be sent.';
const unavailable = 'staff_recovery_unavailable';

export const staffRecoveryJson = (body, status = 200) => Response.json(body, {
  status, headers: {'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex'},
});

async function resetToken(fetcher, url, key, email, userId) {
  const response = await fetcher(url + '/auth/v1/admin/generate_link', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
    headers: {apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json'},
    body: JSON.stringify({type: 'recovery', email}),
  });
  if (!response.ok) throw Error('Unable to generate recovery credential');
  const {id, email: authEmail, action_link: actionLink, hashed_token: token, verification_type: type} = await response.json();
  if (id !== userId || authEmail?.toLowerCase() !== email || type !== 'recovery' ||
      typeof token !== 'string' || !/^[a-f0-9]{56,128}$/.test(token)) {
    throw Error('Invalid recovery credential');
  }
  const action = new URL(actionLink);
  if (action.origin !== url || action.username || action.password || action.pathname !== '/auth/v1/verify' ||
      action.searchParams.get('type') !== 'recovery' ||
      action.searchParams.get('token') !== token) throw Error('Invalid recovery credential');
  return token;
}

export function createStaffPasswordReset(env, fetcher = fetch) {
  const {origin, url} = paymentEnvironment(env);
  if (env.get('CONTEXT') !== 'deploy-preview' || env.get('DEPLOY_PRIME_URL') !== previewOrigin || paymentMode(env) !== 'sandbox') {
    throw new PaymentError(unavailable, 503);
  }
  const rpc = paymentRpc(env, fetcher);

  return async request => {
    if (request.method !== 'POST' || request.headers.get('origin') !== origin || new URL(request.url).origin !== origin) {
      return staffRecoveryJson({error: 'request_not_allowed'}, 403);
    }
    const contentType = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
    if (contentType !== 'application/json') return staffRecoveryJson({error: 'invalid_request'}, 400);
    if (Number(request.headers.get('content-length') || 0) > 1024) return staffRecoveryJson({error: 'request_too_large'}, 413);
    const raw = await request.text();
    if (raw.length > 1024) return staffRecoveryJson({error: 'request_too_large'}, 413);
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return staffRecoveryJson({error: 'invalid_request'}, 400);
    }
    if (typeof body?.email !== 'string' || Object.keys(body).length !== 1) {
      return staffRecoveryJson({error: 'invalid_request'}, 400);
    }

    const recipients = (env.get('RVA_BACKOFFICE_STAFF_RECOVERY_RECIPIENTS') || '').split(',')
      .map(email => email.trim().toLowerCase()).filter(Boolean);
    const key = env.get('RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY');
    if (!key || !recipients.length || recipients.some(email => email.length > 254 || !emailPattern.test(email))) {
      return staffRecoveryJson({error: unavailable}, 503);
    }
    let send;
    try {
      send = configuredResend(env, unavailable, fetcher);
    } catch {
      return staffRecoveryJson({error: unavailable}, 503);
    }

    const accepted = () => staffRecoveryJson({ok: true, message: generic});
    const email = body.email.trim().toLowerCase();
    if (!recipients.includes(email)) return accepted();
    let stage = 'eligibility';
    try {
      const userId = await rpc('backoffice_staff_recovery_eligible', {p_email: email});
      if (!isUuid(userId)) return accepted();
      stage = 'auth_link';
      const token = await resetToken(fetcher, url, key, email, userId);
      const landing = previewOrigin + '/portal/password-reset.html#type=recovery&token_hash=' + encodeURIComponent(token);
      stage = 'mail';
      await send({
        idempotencyKey: 'rva-backoffice-staff-recovery-' + hash(token),
        to: email, subject: 'Reset your ReVitalized Academy preview staff password',
        text: 'A password reset was requested for your ReVitalized Academy staff preview account.\n\n' +
          'Use this secure page to choose a new password:\n' + landing +
          '\n\nIf you did not request this, you can ignore this email.',
      });
    } catch {
      // Keep reset outcomes indistinguishable and keep provider errors and credentials private.
      console.warn('Preview staff recovery failed', stage);
    }
    return accepted();
  };
}
