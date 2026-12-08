import {createHmac, randomUUID} from 'node:crypto';
import {PaymentError, isUuid, tokenHash} from './payment-domain.mjs';
import {enrollmentGateway, requireEnrollmentNmi} from './payment-gateway.mjs';
import {invoiceLinkToken} from './payment-invoices.mjs';
import {paymentMode, sandboxRecipient} from './payment-rpc.mjs';

export async function enrollmentDelivery(action, body, {env, origin, identity, rpc}) {
  if (env.get('RVA_BACKOFFICE_ENROLLMENT') !== 'true' || env.get('CONTEXT') !== 'deploy-preview' ||
      paymentMode(env) !== 'sandbox' || enrollmentGateway(env) !== 'nmi') {
    throw new PaymentError('payments_unavailable', 503);
  }
  const preview = env.get('DEPLOY_PRIME_URL');
  const signingKey = env.get('RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY');
  if (!signingKey) throw new PaymentError('database_not_configured', 503);
  const linkToken = (activation, nonce) => createHmac('sha256', signingKey)
    .update(`rva-enrollment-delivery-v1\0${preview}\0${activation}\0${nonce}`)
    .digest('base64url');

  if (action === 'enrollment-deliveries') {
    const deliveries = await rpc('member_enrollment_payment_deliveries', {
      p_actor: identity.actor_id, p_origin: preview,
    });
    return deliveries.map(({activation_id, invoice_id, nonce, token_hash}) => {
      const token = invoice_id ? invoiceLinkToken(signingKey, preview, invoice_id) : linkToken(activation_id, nonce);
      return tokenHash(token) === token_hash ? {activation_id, url: `${origin}/pay/${token}`} : null;
    }).filter(Boolean);
  }

  if (!isUuid(body.contact_id) || !isUuid(body.activation_id)) {
    throw new PaymentError('invalid_request');
  }
  const enrollment = {
    p_contact: body.contact_id.toLowerCase(), p_activation: body.activation_id.toLowerCase(),
    p_actor: identity.actor_id,
  };
  const {currency, recipient} = await rpc('staff_enrollment_delivery_context', enrollment);
  sandboxRecipient(env, recipient);
  requireEnrollmentNmi(env, currency);

  const nonce = randomUUID();
  return rpc('staff_send_enrollment_payment_delivery', {
    ...enrollment, p_origin: preview, p_recipient: recipient, p_nonce: nonce,
    p_token_hash: tokenHash(linkToken(enrollment.p_activation, nonce)),
  });
}
