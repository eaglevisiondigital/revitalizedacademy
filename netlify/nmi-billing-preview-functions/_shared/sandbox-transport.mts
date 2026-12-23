import {SaxesParser} from 'saxes';
import {testUsdProcessorAlias} from './environment.mts';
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
  processorId?: string;
  order: string | null;
  original: string | null;
  renewalInitial?: string;
  amount: string | null;
};

type UsdReversal = {
  operation: 'refund' | 'void';
  transactionId: string;
  order: string;
  amountCents: number;
  securityKey: string;
  processorId: string;
};

// Read direct children only. An action from another transaction, an error
// response or two copies of a matching field cannot supply evidence.
export function queryCondition(xml: string, expected: Omit<Approval, 'securityKey'>, diagnostic?: (reason: string) => void, observedSettlement?: () => void) {
  const currency = expected.currency ?? 'CAD';
  const pinnedCad = currency === 'CAD' && expected.processorId !== undefined;
  const pinnedHold = pinnedCad && (expected.operation === 'auth' || expected.operation === 'release');
  const pinnedSale = pinnedCad && expected.operation === 'sale';
  const pinnedReversal = pinnedCad && (expected.operation === 'refund' || expected.operation === 'void');
  const parser = new SaxesParser();
  const path: string[] = [];
  const fields = new Map<string, string>();
  const actions: Map<string, string>[] = [];
  let transaction = false;
  let capture: Map<string, string> | undefined;
  let value = '';
  const ambiguous = () => { throw Error('Ambiguous sandbox query'); };
  parser.on('doctype', ambiguous);
  parser.on('opentag', ({name, attributes}) => {
    if (capture || name === 'error_response') ambiguous();
    path.push(name);
    if (path.length === 1 && name !== 'nm_response') ambiguous();
    if (name === 'transaction') {
      if (transaction || path.length !== 2) ambiguous();
      transaction = true;
    }
    if ((pinnedHold || pinnedSale || pinnedReversal) && (Object.hasOwn(attributes, 'processor_id') ||
        (name === 'processor_id' && (path.length !== 3 || path[1] !== 'transaction')))) ambiguous();
    if ((pinnedSale || pinnedReversal) && name === 'action' && (path.length !== 3 || path[1] !== 'transaction')) ambiguous();
    if (path[1] !== 'transaction') return;
    if (path.length === 3 && name === 'action') actions.push(new Map());
    if (path.length === 3 && (['transaction_id', 'original_transaction_id', 'currency', 'order_id', 'condition', 'processor_id'].includes(name) ||
        (diagnostic && ['test_mode', 'test_mode_enabled', 'merchant_id'].includes(name)))) {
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
  // Optional #350 diagnostics return a fixed field name only. Do not send
  // raw Query values, identifiers or payer data to the operator response.
  if (diagnostic && (pinnedSale || pinnedReversal)) {
    const reject = (reason: string) => { diagnostic(reason); return null; };
    if (!transaction) return reject('transaction_missing');
    if (fields.get('transaction_id') !== transactionId) return reject('transaction_id_mismatch');
    if (fields.get('currency') !== currency) return reject('currency_mismatch');
    if (testUsdProcessorAlias(fields.get('processor_id')) !== 'ccprocessora') return reject('processor_id_mismatch');
    if (fields.has('merchant_id') && fields.get('merchant_id') !== '1376550') return reject('merchant_id_mismatch');
    if (['test_mode', 'test_mode_enabled'].some(name => fields.has(name) &&
        !['true', 'enabled', '1'].includes(fields.get(name) ?? ''))) return reject('mode_mismatch');
    if ((pinnedSale || transactionId === original || fields.has('order_id')) && fields.get('order_id') !== order)
      return reject('order_id_mismatch');
    if ((fields.get('original_transaction_id') ?? transactionId) !== (original ?? transactionId))
      return reject('original_transaction_id_mismatch');
    const expectedActions = actions.filter(action => action.get('action_type') === operation);
    if (expectedActions.length !== 1) return reject('action_mismatch');
    const returnedAmount = expectedActions[0].get('amount');
    if (operation !== 'void' && (operation === 'refund' ? returnedAmount?.replace(/^-/, '') : returnedAmount) !== amount)
      return reject('amount_mismatch');
    if (operation === 'void' ? condition !== 'canceled' : !['complete', 'pendingsettlement'].includes(condition ?? ''))
      return reject('condition_mismatch');
  }
  if (fields.get('transaction_id') !== transactionId || fields.get('currency') !== currency) return null;
  if (pinnedReversal) {
    // The #350 merchant may report a void on the sale itself or as a
    // separate linked transaction. A matching action alone is insufficient.
    if (testUsdProcessorAlias(expected.processorId) !== 'ccprocessora' ||
        testUsdProcessorAlias(fields.get('processor_id')) !== 'ccprocessora' ||
        !original || !order || !amount || !/[1-9]/.test(amount) ||
        (fields.has('order_id') && fields.get('order_id') !== order) ||
        actions.some(action => action.get('success') !== '1' ||
          (action.has('response_code') && action.get('response_code') !== '100'))) return null;
    const types = actions.map(action => action.get('action_type'));
    const sameId = transactionId === original;
    if (sameId && (fields.get('order_id') !== order || types[0] !== 'sale' || actions[0].get('amount') !== amount)) return null;
    const sequence = types.slice(sameId ? 1 : 0);
    if (operation === 'void') {
      const value = actions.at(-1)?.get('amount');
      if (sequence.length !== 1 || sequence[0] !== 'void' ||
          (value !== undefined && ![amount, '-' + amount, '0.00'].includes(value))) return null;
    } else {
      if (sameId || sequence[0] !== 'refund' || sequence.length > 2 ||
          (sequence.length === 2 && (condition !== 'complete' || sequence[1] !== 'settle' ||
            actions[1].get('amount')?.replace(/^-/, '') !== amount))) return null;
    }
    // The common checks below enforce original_transaction_id, full amount
    // and the final condition for this exact operation.
  }
  if (pinnedSale) {
    // Only the commissioned CAD sale route may substantiate this checkout.
    // Any additional action except one matching settlement requires review,
    // including a failed reversal. The common checks below verify the sale.
    const processor = testUsdProcessorAlias(expected.processorId);
    const initial = expected.renewalInitial;
    if (initial !== undefined && (!/^\d{1,40}$/.test(initial) || !/[1-9]/.test(initial) || initial === transactionId)) return null;
    if (processor !== 'ccprocessora' || processor !== testUsdProcessorAlias(fields.get('processor_id')) ||
        original != null || !/^\d{1,40}$/.test(transactionId) || !/[1-9]/.test(transactionId) ||
        !amount || !/[1-9]/.test(amount) ||
        (fields.has('original_transaction_id') && fields.get('original_transaction_id') !== transactionId &&
          fields.get('original_transaction_id') !== initial) ||
        actions.length > 2) return null;
    for (const action of actions) {
      if (action.get('action_type') === 'sale') continue;
      if (condition !== 'complete' || action.get('action_type') !== 'settle' ||
          action.get('success') !== '1' || action.get('amount') !== amount ||
          (action.has('response_code') && action.get('response_code') !== '100')) return null;
    }
  }
  if (currency === 'USD') {
    const processor = testUsdProcessorAlias(expected.processorId);
    if (!processor || processor !== testUsdProcessorAlias(fields.get('processor_id')) ||
        !order || amount !== '89.00' || actions.some(action => action.get('success') !== '1' ||
        (action.has('response_code') && action.get('response_code') !== '100'))) return null;
    const sales = actions.filter(action => action.get('action_type') === 'sale');
    if (sales.length > 1 || sales.some(action => action.get('amount') !== amount)) return null;
    if (operation === 'sale') {
      // Even a failed prior reversal may still need reconciliation.
      if (fields.has('original_transaction_id') && fields.get('original_transaction_id') !== transactionId) return null;
      if (actions.some(action => action.get('action_type') !== 'sale' &&
          !(condition === 'complete' && action.get('action_type') === 'settle'))) return null;
    } else if (operation === 'refund' || operation === 'void') {
      if (!original || (fields.has('order_id') && fields.get('order_id') !== order) ||
          actions.some(action => !['sale', operation, 'settle'].includes(action.get('action_type') ?? ''))) return null;
      // A same-ID reversal must include the original sale. A different ID
      // must link back to that sale via original_transaction_id below.
      if (transactionId === original && (sales.length !== 1 || fields.get('order_id') !== order)) return null;
      if (operation === 'void' && actions.some(action => action.get('action_type') === 'settle')) return null;
    } else return null;
  } else if (currency !== 'CAD') return null;
  // Hold releases must prove the same original *authorization*, not an
  // unsettled sale or a different order on the shared sandbox account.
  if (operation === 'auth' || operation === 'release') {
    if (!order || fields.get('order_id') !== order || amount !== '1.00') return null;
    // The commissioned numeric IDs and routing aliases are shared across
    // currencies. Only the acceptance preview pins the CAD processor.
    if (pinnedHold) {
      const processor = testUsdProcessorAlias(expected.processorId);
      if (!processor || processor !== testUsdProcessorAlias(fields.get('processor_id'))) return null;
    }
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
  if (operation === 'void') {
    const voidAmount = matches[0].get('amount');
    if (currency === 'USD' && voidAmount && ![amount, '-' + amount, '0.00'].includes(voidAmount)) return null;
    return condition === 'canceled' ? condition : null;
  }
  const returned = matches[0].get('amount') ?? '';
  if (!amount || !/^\d+\.\d{2}$/.test(amount) || (operation === 'refund' ? returned.replace(/^-/, '') : returned) !== amount) {
    return null;
  }
  if (operation === 'sale' && actions.some(action =>
    ['refund', 'void'].includes(action.get('action_type') ?? '') && action.get('success') === '1')) return null;
  // Only report a successful matching action after the strict CAD sale
  // validation above. A completed state alone does not invent an action.
  if (pinnedSale && condition==='complete' && actions.length===2 &&
      actions.some(a=>a.get('action_type')==='settle')) observedSettlement?.();
  // Approval while settlement is pending is not evidence of completed settlement.
  return condition === 'complete' || condition === 'pendingsettlement' ? condition : null;
}

export function sandboxNmiEvidence(transport: typeof fetch = fetch) {
  const sandboxFetch = billingSandboxFetch(transport);
  let approved: Approval | undefined;
  let usdChecked = false;
  let usdPermit: UsdReversal | undefined;

  async function query(expected: Approval) {
    try {
      const reply = await sandboxFetch(queryUrl, {
        method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body: new URLSearchParams({security_key: expected.securityKey, transaction_id: expected.transactionId}),
        signal: AbortSignal.timeout(5000),
      });
      if (reply.ok) return queryCondition(await reply.text(), expected);
    } catch {
      // Missing evidence never justifies resubmitting a financial operation.
    }
    return null;
  }

  // Only the scoped server-side readback may supply the original sale details.
  // A separate proof object is created for every request.
  async function preflightUsdReversal(input: UsdReversal) {
    if (usdChecked) return false;
    usdChecked = true;
    const original = {...input};
    const {operation, transactionId, order, amountCents, securityKey, processorId} = original;
    if (!['refund', 'void'].includes(operation) || amountCents !== 8900 ||
        typeof transactionId !== 'string' || !/^\d{1,40}$/.test(transactionId) || !/[1-9]/.test(transactionId) ||
        typeof order !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(order) ||
        !securityKey?.trim() || !testUsdProcessorAlias(processorId)) return false;
    const condition = await query({operation: 'sale', transactionId, order, amount: '89.00', currency: 'USD',
      original: null, securityKey, processorId});
    if (condition !== (operation === 'refund' ? 'complete' : 'pendingsettlement')) return false;
    usdPermit = original;
    return true;
  }

  const fetcher: typeof fetch = async (input, options) => {
    let reversal: UsdReversal | undefined;
    if (usdChecked && new URL(input instanceof Request ? input.url : input).origin === gatewayOrigin) {
      reversal = usdPermit;
      usdPermit = undefined;
      const body = options?.body;
      if (!reversal || input !== transactionUrl || options?.method !== 'POST' || !(body instanceof URLSearchParams) ||
          body.get('type') !== reversal.operation || body.get('transactionid') !== reversal.transactionId ||
          body.get('security_key') !== reversal.securityKey ||
          (reversal.operation === 'refund' ? body.get('amount') !== '89.00' : body.has('amount')) ||
          body.size !== (reversal.operation === 'refund' ? 4 : 3)) throw Error('Unverified USD reversal');
    }
    const fields = options?.body;
    const usdSale = input === transactionUrl && fields instanceof URLSearchParams && fields.get('currency') === 'USD';
    if (usdSale && (fields.get('type') !== 'sale' || fields.get('country') !== 'CA' ||
        fields.get('amount') !== '89.00' || !testUsdProcessorAlias(fields.get('processor_id') ?? undefined) ||
        !fields.get('payment_token') || fields.has('customer_vault') || fields.has('customer_vault_id'))) {
      throw Error('Unverified USD sale');
    }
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
      if ((reversal || usdSale) && [...reply.keys()].some(key => reply.getAll(key).length !== 1)) throw Error('Ambiguous USD reply');
      const unique = ['response', 'response_code', 'transactionid', 'type'].every(key => reply.getAll(key).length === 1);
      const successful = response.ok && unique && reply.get('response') === '1' && reply.get('response_code') === '100' &&
        reply.get('type') === operation && /^\d{1,40}$/.test(transactionId) && /[1-9]/.test(transactionId);
      console.info('NMI sandbox outcome', JSON.stringify({operation, approved: successful}));
      if (successful && securityKey) approved = {
        operation, transactionId, securityKey, order: reversal?.order ?? body.get('orderid'),
        currency: reversal ? 'USD' : operation === 'sale' ? body.get('currency') ?? '' : 'CAD',
        original: body.get('transactionid'), amount: reversal ? '89.00' : body.get('amount'),
        processorId: reversal?.processorId ?? (usdSale ? body.get('processor_id') ?? undefined : undefined),
      };
      if ((reversal || usdSale) && reply.get('response') === '1' && (!approved || !await verify())) {
        throw Error('Unverified USD outcome');
      }
    } catch {
      // The gateway maps transport uncertainty to review before ledger persistence.
      if (reversal || usdSale) throw Error('USD transaction requires reconciliation');
      console.info('NMI sandbox evidence unavailable');
    }
    return response;
  };

  async function verify() {
    if (!approved) return;
    const expected = approved;
    approved = undefined;
    const condition = await query(expected);
    console.info('NMI sandbox query', JSON.stringify({operation: expected.operation, confirmed: condition !== null, condition}));
    return condition !== null;
  }

  return {fetcher, verify, preflightUsdReversal};
}
