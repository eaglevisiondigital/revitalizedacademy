import {SaxesParser} from 'saxes';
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

type Approval = {
  operation: string;
  transactionId: string;
  securityKey: string;
  currency?: string;
  order: string | null;
  original: string | null;
  amount: string | null;
};

// Read direct children only. An action from another transaction, an error
// response or two copies of a matching field cannot supply evidence.
export function queryCondition(xml: string, expected: Omit<Approval, 'securityKey'>) {
  const parser = new SaxesParser();
  const path: string[] = [];
  const fields = new Map<string, string>();
  const actions: Map<string, string>[] = [];
  let transaction = false;
  let capture: Map<string, string> | undefined;
  let value = '';
  const ambiguous = () => { throw Error('Ambiguous sandbox query'); };
  parser.on('doctype', ambiguous);
  parser.on('opentag', ({name}) => {
    if (capture || name === 'error_response') ambiguous();
    path.push(name);
    if (path.length === 1 && name !== 'nm_response') ambiguous();
    if (name === 'transaction') {
      if (transaction || path.length !== 2) ambiguous();
      transaction = true;
    }
    if (path[1] !== 'transaction') return;
    if (path.length === 3 && name === 'action') actions.push(new Map());
    if (path.length === 3 && ['transaction_id', 'original_transaction_id', 'currency', 'order_id', 'condition'].includes(name)) {
      capture = fields;
    } else if (path.length === 4 && path[2] === 'action' && ['action_type', 'amount', 'success', 'response_code'].includes(name)) {
      capture = actions.at(-1);
    }
    if (capture?.has(name)) ambiguous();
    value = '';
  });
  const collect = (text: string) => { if (capture) value += text; };
  parser.on('text', collect);
  parser.on('cdata', collect);
  parser.on('closetag', ({name}) => {
    capture?.set(name, value.trim());
    capture = undefined;
    path.pop();
  });
  parser.write(xml).close();

  const condition = fields.get('condition');
  const {operation, transactionId, order, original, amount} = expected;
  const currency = expected.currency ?? 'CAD';
  if (currency !== 'CAD' && !(operation === 'sale' && currency === 'USD')) return null;
  if (fields.get('transaction_id') !== transactionId || fields.get('currency') !== currency) return null;
  // Hold releases must prove the same original *authorization*, not an
  // unsettled sale or a different order on the shared sandbox account.
  if (operation === 'auth' || operation === 'release') {
    if (!order || fields.get('order_id') !== order || amount !== '1.00') return null;
    // Any previous void attempt or incomplete action prevents another void.
    if (fields.has('original_transaction_id') && fields.get('original_transaction_id') !== transactionId) return null;
    if (actions.some(action => action.get('success') !== '1' ||
        (action.has('response_code') && action.get('response_code') !== '100'))) return null;
    const holds = actions.filter(action => action.get('action_type') === 'auth');
    if (holds.length !== 1 || holds[0].get('amount') !== amount) return null;
    if (operation === 'auth') return actions.length === 1 && (condition === 'pending' || condition === 'pendingcapture')
      ? condition : null;
    return original === transactionId && actions.length === 2 && actions.some(action => action.get('action_type') === 'void')
      && condition === 'canceled' ? condition : null;
  }
  if ((operation === 'sale' && (!order || fields.get('order_id') !== order)) ||
      (operation !== 'sale' && (!original ||
        (fields.has('original_transaction_id') ? fields.get('original_transaction_id') : transactionId) !== original))) return null;
  const matches = actions.filter(action => action.get('action_type') === operation);
  if (matches.length !== 1 || matches[0].get('success') !== '1' ||
      (matches[0].has('response_code') && matches[0].get('response_code') !== '100')) return null;
  if (operation === 'void') return condition === 'canceled' ? condition : null;
  const returned = matches[0].get('amount') ?? '';
  if (!amount || !/^\d+\.\d{2}$/.test(amount) || (operation === 'refund' ? returned.replace(/^-/, '') : returned) !== amount) {
    return null;
  }
  if (operation === 'sale' && actions.some(action =>
    ['refund', 'void'].includes(action.get('action_type') ?? '') && action.get('success') === '1')) return null;
  // Approval while settlement is pending is not evidence of completed settlement.
  return condition === 'complete' || condition === 'pendingsettlement' ? condition : null;
}

export function sandboxNmiEvidence(transport: typeof fetch = fetch) {
  const sandboxFetch = billingSandboxFetch(transport);
  let approved: Approval | undefined;

  const fetcher: typeof fetch = async (input, options) => {
    const response = await sandboxFetch(input, options);
    if (input !== transactionUrl || !(options?.body instanceof URLSearchParams)) return response;

    approved = undefined;
    const body = options.body;
    const operation = body.get('type');
    if (!operation || !['sale', 'refund', 'void'].includes(operation)) return response;
    try {
      const reply = new URLSearchParams(await response.clone().text());
      const transactionId = reply.get('transactionid') ?? '';
      const securityKey = body.get('security_key');
      const unique = ['response', 'response_code', 'transactionid', 'type'].every(key => reply.getAll(key).length === 1);
      const successful = response.ok && unique && reply.get('response') === '1' && reply.get('response_code') === '100' &&
        reply.get('type') === operation && /^\d{1,40}$/.test(transactionId) && /[1-9]/.test(transactionId);
      console.info('NMI sandbox outcome', JSON.stringify({operation, approved: successful}));
      if (successful && securityKey) approved = {
        operation, transactionId, securityKey, order: body.get('orderid'),
        currency: operation === 'sale' ? body.get('currency') ?? '' : 'CAD',
        original: body.get('transactionid'), amount: body.get('amount'),
      };
    } catch {
      console.info('NMI sandbox evidence unavailable');
    }
    return response;
  };

  async function verify() {
    if (!approved) return;
    const expected = approved;
    approved = undefined;
    const {operation, transactionId, securityKey} = expected;
    let condition = null;
    try {
      const reply = await sandboxFetch(queryUrl, {
        method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body: new URLSearchParams({security_key: securityKey, transaction_id: transactionId}),
        signal: AbortSignal.timeout(5000),
      });
      if (reply.ok) condition = queryCondition(await reply.text(), expected);
    } catch {
      // Missing evidence never justifies resubmitting a financial operation.
    }
    console.info('NMI sandbox query', JSON.stringify({operation, confirmed: condition !== null, condition}));
  }

  return {fetcher, verify};
}
