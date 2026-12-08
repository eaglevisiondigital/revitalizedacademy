import {PaymentError} from './payment-domain.mjs';
import {requireEnrollmentNmi} from './payment-gateway.mjs';
import {nmiGateway} from './nmi.mjs';
import {recordNmiOutcome} from './nmi-outcomes.mjs';
import {paymentMode, paymentRpc, sandboxRecipient, sandboxRecipients} from './payment-rpc.mjs';

function readyCurrencies(env) {
  return ['CAD', 'USD'].filter(currency => {
    try {
      requireEnrollmentNmi(env, currency);
      return true;
    } catch (error) {
      if (error instanceof PaymentError && error.code === 'provider_not_configured') return false;
      throw error;
    }
  });
}

export async function runNmiEnrollmentRenewal(env, fetcher = fetch) {
  const mode = paymentMode(env);
  const recipients = mode === 'sandbox' ? sandboxRecipients(env) : [];
  const currencies = readyCurrencies(env);
  if (!currencies.length || (mode === 'sandbox' && !recipients.length)) return {processed: 0};

  const rpc = paymentRpc(env, fetcher);
  const outcomes = (action, data) => rpc('nmi_payment_command', {p_action: action, p_data: data});
  await outcomes('review_stale', {provider_mode: mode});
  const claim = await rpc('nmi_enrollment_recurring_command', {
    p_action: 'due_claim', p_data: {provider_mode: mode, currencies, sandbox_recipients: recipients},
  });
  if (!claim) return {processed: 0};

  const {attempt} = claim;
  if (attempt.provider_mode !== mode || !currencies.includes(attempt.currency)) {
    throw new PaymentError('provider_response_uncertain', 503);
  }
  const provider = nmiGateway(env, fetcher);
  const outcome = await recordNmiOutcome(outcomes, attempt, () => {
    sandboxRecipient(env, claim.payer_email);
    return provider.sale({
      reference: attempt.reference,
      amountCents: attempt.amount_cents,
      currency: attempt.currency,
      description: claim.description,
      email: claim.payer_email,
      billing: {country: claim.country, state: claim.region},
      vaultId: claim.vault_id,
      initialTransactionId: claim.initial_transaction_id,
    });
  });
  return {processed: 1, outcome: outcome.status};
}
