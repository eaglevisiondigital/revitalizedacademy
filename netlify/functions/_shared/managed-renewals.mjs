import {PaymentError} from './payment-domain.mjs';

// An existing original-payment switch alone must never activate renewals.
export function renewalEnabled(env, action) {
  // The scheduled worker evaluates this before its collection guard.
  // Setup must end the check before it reads any provider setting.
  return env.get('RVA_MANAGED_SETUP_ENABLED') !== 'true' &&
    env.get('RVA_MANAGED_RENEWALS_ENABLED') === 'true' &&
    env.get('RVA_NMI_LIVE_MERCHANT_ID') === '1373228' &&
    ((action === 'due' && env.get('RVA_MANAGED_RENEWAL_SCHEDULE_ENABLED') === 'true') ||
      (action === 'retry' && env.get('RVA_MANAGED_RETRY_ENABLED') === 'true'));
}

function timestamp(value) {
  return typeof value === 'string' && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(value) ? Date.parse(value) : NaN;
}

// Times, decline and cycle come from the locked claim, never a browser.
export function validateRenewal(claim, action, input, now = Date.now()) {
  const due = timestamp(claim.due_at), deadline = timestamp(claim.deadline);
  const approval = timestamp(claim.approved_at), expiry = timestamp(claim.expires_at);
  const retry = action === 'retry';
  if (!(due <= now && now < deadline && approval <= now && now < expiry && expiry - approval <= 900000) ||
      (retry ? (!input.prior_decline || claim.prior_decline !== input.prior_decline ||
        claim.prior_decline === claim.attempt.id) : claim.prior_decline !== null) ||
      typeof claim.vault_id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(claim.vault_id) || claim.vault_id === '0' ||
      typeof claim.initial_transaction_id !== 'string' || !/^[1-9][0-9]{0,39}$/.test(claim.initial_transaction_id)) {
    throw new PaymentError('payment_processing', 409);
  }
}
