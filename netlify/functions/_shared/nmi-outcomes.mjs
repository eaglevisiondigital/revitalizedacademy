import {PaymentError} from './payment-domain.mjs';

async function persistOutcome(command, data) {
  try {
    return await command('outcome', data);
  } catch (error) {
    if (!(error instanceof PaymentError) || error.status !== 503) throw error;
    return command('outcome', data);
  }
}

export async function recordNmiOutcome(command, attempt, run) {
  const expected = {
    reference: attempt.reference,
    provider_mode: attempt.provider_mode,
    amount_cents: attempt.amount_cents,
    currency: attempt.currency,
  };

  let result;
  try {
    result = await run();
    if (Object.keys(expected).some(key => result?.[key] !== expected[key]) ||
        (attempt.original_transaction_id && attempt.original_transaction_id !== result.original_transaction_id)) {
      throw new PaymentError('provider_response_uncertain', 503);
    }
  } catch (error) {
    await persistOutcome(command, {...expected, status: 'review'});
    throw error;
  }

  return persistOutcome(command, {
    ...expected,
    status: result.status,
    provider_transaction_id: result.provider_transaction_id ?? null,
    vault_id: result.vault_id ?? null,
    failure_code: result.failure_code ?? null,
    ...(result.status === 'failed' && result.gateway_diagnostics && {
      gateway_diagnostics: result.gateway_diagnostics,
    }),
  });
}
