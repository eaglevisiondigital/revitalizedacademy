import {isUuid, PaymentError} from './payment-domain.mjs';

export function configuredResend(env, errorCode, fetcher = fetch) {
  const key = env.get('RVA_BACKOFFICE_RESEND_API_KEY')?.trim();
  const from = env.get('RVA_BACKOFFICE_EMAIL_FROM')?.trim();
  if (!key || !from) throw new PaymentError(errorCode, 503);

  return async ({idempotencyKey, to, subject, text, html}) => {
    try {
      const result = await fetcher('https://api.resend.com/emails', {
        method: 'POST',
        redirect: 'error',
        headers: {
          Authorization: 'Bearer ' + key,
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({from, to: [to], subject, text, html}),
        signal: AbortSignal.timeout(10_000),
      });
      if (!result.ok) throw Error('Resend rejected delivery');
      const {id} = await result.json();
      if (!isUuid(id)) throw Error('Resend message ID unavailable');
      return id;
    } catch {
      throw new PaymentError(errorCode, 503);
    }
  };
}
