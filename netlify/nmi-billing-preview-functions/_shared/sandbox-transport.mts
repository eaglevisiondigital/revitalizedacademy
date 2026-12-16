import scope from '../../../config/nmi-billing-preview.json' with {type: 'json'};

const gatewayOrigin = 'https://sandbox.nmi.com';
const transactionUrl = gatewayOrigin + '/api/transact.php';
const queryUrl = gatewayOrigin + '/api/query.php';
const allowedOrigins = new Set([gatewayOrigin, `https://${scope.projectRef}.supabase.co`, 'https://api.resend.com']);

export function billingSandboxFetch(transport: typeof fetch = fetch): typeof fetch {
  return async (input, options) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (!allowedOrigins.has(url.origin) || url.username || url.password) throw Error('Destination is outside the billing sandbox');
    return transport(input, {...options, redirect: 'error'});
  };
}

const transactionIdPattern = /^[0-9]{1,40}$/;
const responseCodePattern = /^[1-4][0-9]{2}$/;

export function sandboxNmiEvidence(transport: typeof fetch = fetch) {
  const sandboxFetch = billingSandboxFetch(transport);
  let approved: {operation: string; transactionId: string; securityKey: string} | undefined;

  const fetcher: typeof fetch = async (input, options) => {
    const response = await sandboxFetch(input, options);
    if (input !== transactionUrl || !(options?.body instanceof URLSearchParams)) return response;

    const operation = options.body.get('type');
    if (!operation || !['sale', 'refund', 'void'].includes(operation)) return response;
    try {
      const reply = new URLSearchParams(await response.clone().text());
      const responseCode = reply.get('response_code') ?? '';
      const transactionId = reply.get('transactionid') ?? '';
      const securityKey = options.body.get('security_key');
      const verifiedId = transactionIdPattern.test(transactionId) && /[1-9]/.test(transactionId);
      const successful = response.ok && reply.get('response') === '1' && responseCode === '100' &&
        reply.get('type') === operation && verifiedId;
      console.info('NMI sandbox outcome', JSON.stringify({
        operation,
        approved: successful,
        status: response.status,
        responseCode: responseCodePattern.test(responseCode) ? responseCode : null,
        transactionId: verifiedId ? transactionId : null,
      }));
      if (successful && securityKey) approved = {operation, transactionId, securityKey};
    } catch {
      console.info('NMI sandbox evidence unavailable');
    }
    return response;
  };

  async function verify() {
    if (!approved) return;
    const {operation, transactionId, securityKey} = approved;
    try {
      const reply = await sandboxFetch(queryUrl, {
        method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body: new URLSearchParams({security_key: securityKey, transaction_id: transactionId}),
        signal: AbortSignal.timeout(5000),
      });
      const result = await reply.text();
      const confirmed = reply.ok && result.includes(`<transaction_id>${transactionId}</transaction_id>`) &&
        /<currency>CAD<\/currency>/i.test(result);
      console.info('NMI sandbox query', JSON.stringify({operation, transactionId, status: reply.status, confirmed}));
    } catch {
      console.info('NMI sandbox query unavailable', JSON.stringify({operation, transactionId}));
    }
  }

  return {fetcher, verify};
}
