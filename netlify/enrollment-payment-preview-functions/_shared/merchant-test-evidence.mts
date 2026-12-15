const transactUrl = 'https://secure.nmi.com/api/transact.php';
const queryUrl = 'https://secure.nmi.com/api/query.php';

function field(xml: string, name: string) {
  return new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml)?.[1] ?? null;
}

export function merchantTestEvidence(recipients: string | undefined, transport = fetch) {
  const proofEmails = (recipients ?? '').toLowerCase().split(',').map(email => email.trim()).filter(Boolean);
  let sale: {orderId: string; transactionId: string; securityKey: string} | undefined;

  const fetcher: typeof fetch = async (url, init) => {
    const response = await transport(url, init);
    const body = init?.body;
    if (url !== transactUrl || !(body instanceof URLSearchParams) || body.get('type') !== 'sale' ||
        !proofEmails.includes(body.get('email')?.toLowerCase() ?? '')) return response;

    try {
      const reply = new URLSearchParams(await response.clone().text());
      const orderId = body.get('orderid') ?? '';
      const securityKey = body.get('security_key') ?? '';
      const transactionId = reply.get('transactionid') ?? '';
      // Keep matching references in memory only. Raw response text can contain identifiers.
      const approved = response.ok && reply.get('response') === '1' && reply.get('response_code') === '100' &&
        reply.get('type') === 'sale' && /^[0-9]*[1-9][0-9]*$/.test(transactionId) && transactionId.length <= 40;
      console.info('NMI merchant test sale', JSON.stringify({httpStatus: response.status, approved}));
      if (approved) {
        sale = {transactionId, orderId, securityKey};
      }
    } catch {
      console.info('NMI merchant test sale evidence unavailable');
    }
    return response;
  };

  async function verify() {
    if (!sale) return;
    const {transactionId, orderId, securityKey} = sale;
    try {
      const response = await transport(queryUrl, {
        method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body: new URLSearchParams({security_key: securityKey, transaction_id: transactionId}),
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      });
      const xml = await response.text();
      const confirmed = response.ok && field(xml, 'transaction_id') === transactionId && field(xml, 'order_id') === orderId;
      console.info('NMI merchant test query', JSON.stringify({httpStatus: response.status, confirmed}));
    } catch {
      console.info('NMI merchant test query unavailable');
    }
  }

  return {fetcher, verify};
}
