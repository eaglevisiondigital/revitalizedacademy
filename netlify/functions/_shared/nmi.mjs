import {verifyGiftAccount, verifyGiftSale} from './gift-merchant-test.mjs';
import {cents, decimal, PaymentError} from './payment-domain.mjs';

const endpoints = {
  sandbox: 'https://sandbox.nmi.com/api/transact.php',
  live: 'https://secure.nmi.com/api/transact.php',
};
const billingFields = ['first_name', 'last_name', 'address1', 'address2', 'city', 'state', 'zip', 'country'];
const approvedStatuses = {sale: 'paid', refund: 'refunded', void: 'voided'};
// A duplicate or communication error can indicate that the processor already acted.
const uncertainCodes = new Set(['400', '420', '421', '430']);
export const nmiRequiresReview = (code, text) => uncertainCodes.has(code) || /\bduplicate\b/i.test(text ?? '');
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value) && value !== '0';
const validVaultId = value => validId(value) && value.length <= 64;
const validTransactionId = value => typeof value === 'string' && /^\d{1,40}$/.test(value) && /[1-9]/.test(value);
export const validNmiToken = value => typeof value === 'string' &&
  /^[A-Za-z0-9_.~+/=:-]{8,512}$/.test(value) && !/^\d+$/.test(value) && !/^(?:\d-?){13,19}$/.test(value);

function matchingAmount(raw, amountCents, operation) {
  const amount = operation === 'refund' ? raw.replace(/^-/, '') : raw;
  try {
    return cents(amount) === amountCents;
  } catch {
    return false;
  }
}

export function nmiGateway(env, fetcher = fetch, {merchantTest = false} = {}) {
  return gateway(env, fetcher, merchantTest);
}

// A separate factory keeps this credential check and route inaccessible to
// ordinary merchantTest callers, including gift-funded invoice remainders.
export async function gift403Gateway(env, fetcher, currency) {
  const account = await verifyGiftAccount(env, fetcher, currency);
  const adapter = gateway(account, fetcher, true, true);
  let used = false;
  return {
    cardForm: adapter.cardForm,
    async sale({reference, amountCents, currency, paymentToken}) {
      if (used || currency !== 'CAD' || !Number.isSafeInteger(amountCents) ||
          amountCents < 1000 || amountCents > 100000 ||
          !/^gift-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(reference) ||
          !validNmiToken(paymentToken)) throw new PaymentError('payments_unavailable', 503);
      used = true;
      // One tokenized sale only. No payer email, vault, renewal or reversal.
      const result = await adapter.sale({reference, amountCents, currency, paymentToken});
      if (result.status === 'paid') await verifyGiftSale(account, fetcher, result);
      return result;
    },
  };
}

function gateway(env, fetcher, merchantTest, gift403 = false) {
  const mode = env.get('RVA_PAYMENTS_MODE');
  if (!Object.hasOwn(endpoints, mode) || env.get('RVA_PAYMENTS_ENABLED') !== 'true' ||
      (merchantTest && mode !== 'sandbox')) {
    throw new PaymentError('payments_unavailable', 503);
  }
  const endpoint = merchantTest ? endpoints.live : endpoints[mode];
  const prefix = `RVA_NMI_${mode.toUpperCase()}_`;
  const securityKey = env.get(prefix + 'API_KEY');
  if (!securityKey) throw new PaymentError('provider_not_configured', 503);

  function processorId(currency) {
    if (!['USD', 'CAD'].includes(currency)) throw new PaymentError('currency_not_supported');
    const processor = env.get(prefix + currency + '_PROCESSOR_ID');
    if (!processor || (gift403 && (currency !== 'CAD' || processor !== 'ccprocessora' ||
        env.get(prefix + 'MERCHANT_ID') !== '1376550'))) throw new PaymentError('provider_not_configured', 503);
    return processor;
  }

  async function transact(operation, input, fields) {
    const {reference, amountCents, currency, transactionId} = input;
    if (!validId(reference)) throw new PaymentError('invalid_reference');
    if (!['USD', 'CAD'].includes(currency)) throw new PaymentError('currency_not_supported');
    if (cents(decimal(amountCents)) !== amountCents) throw new PaymentError('invalid_amount');
    if (merchantTest && (operation !== 'sale' || currency !== 'CAD' || fields.processor_id !== (gift403 ? 'ccprocessora' : 'elavonemv'))) {
      throw new PaymentError('provider_not_configured', 503);
    }

    let reply;
    try {
      const body = new URLSearchParams({type: operation, security_key: securityKey, ...fields});
      if (merchantTest) body.set('test_mode', 'enabled');
      const result = await fetcher(endpoint, {
        method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      if (!result.ok || (gift403 && (result.status !== 200 || result.redirected))) throw new Error();
      reply = new URLSearchParams(await result.text());
      if (gift403) {
        for (const key of reply.keys()) if (reply.getAll(key).length !== 1) throw new Error();
        if ((reply.has('processor_id') && !['ccprocessora','8548094'].includes(reply.get('processor_id'))) ||
            (reply.has('merchant_id') && reply.get('merchant_id') !== '1376550') ||
            (reply.has('test_mode') && !['enabled','true','1'].includes(reply.get('test_mode')))) throw new Error();
      }
    } catch {
      throw new PaymentError('provider_response_uncertain', 503);
    }

    const response = reply.get('response');
    const code = reply.get('response_code');
    const returnedId = reply.get('transactionid');
    const returnedType = reply.get('type');
    const successful = response === '1' && code === '100' && validTransactionId(returnedId) && returnedType === operation;
    const rejected = ['2', '3'].includes(response) && /^[2-4]\d{2}$/.test(code ?? '') &&
      !nmiRequiresReview(code, reply.get('responsetext')) &&
      (!returnedType || returnedType === operation);
    if (!successful && !rejected) throw new PaymentError('provider_response_uncertain', 503);

    // Classic responses can omit the amount and currency. When supplied, they must match the request.
    const order = reply.get('orderid');
    const partialBalance = reply.get('partial_payment_balance');
    if ((reply.has('currency') && reply.get('currency') !== currency) ||
        (reply.has('amount') && !matchingAmount(reply.get('amount'), amountCents, operation)) ||
        (operation === 'sale' && order && order !== reference) ||
        (partialBalance && !/^0(?:\.0+)?$/.test(partialBalance))) {
      throw new PaymentError('provider_response_uncertain', 503);
    }
    const vaultId = reply.get('customer_vault_id');
    return {
      status: successful ? approvedStatuses[operation] : 'failed',
      provider_transaction_id: validTransactionId(returnedId) ? returnedId : null,
      reference,
      amount_cents: amountCents,
      currency,
      provider_mode: mode,
      ...(!successful && {failure_code: `nmi_${code}`}),
      ...(successful && input.saveCard && validVaultId(vaultId) && {vault_id: vaultId}),
      ...(transactionId && {original_transaction_id: transactionId}),
    };
  }

  function reversal(operation, input) {
    if (!validTransactionId(input.transactionId)) throw new PaymentError('invalid_transaction');
    // A void cancels the whole original transaction and accepts no partial amount.
    const fields = {transactionid: input.transactionId};
    if (operation === 'refund') fields.amount = decimal(input.amountCents);
    return transact(operation, input, fields);
  }

  return {
    name: 'nmi',
    mode,
    cardForm(currency) {
      if (currency !== undefined) processorId(currency);
      const tokenizationKey = env.get(prefix + 'TOKENIZATION_KEY');
      if (!tokenizationKey) throw new PaymentError('provider_not_configured', 503);
      return {gateway: 'nmi', mode, tokenizationKey};
    },
    async sale(input) {
      const {amountCents, currency, reference, paymentToken, description, email, billing, saveCard, vaultId, initialTransactionId} = input;
      const fields = {
        payment: 'creditcard',
        orderid: reference,
        amount: decimal(amountCents),
        currency,
        processor_id: processorId(currency),
      };
      if (description) fields.order_description = String(description).slice(0, 255);
      if (email) fields.email = String(email).slice(0, 254);
      for (const name of billingFields) {
        if (typeof billing?.[name] === 'string') fields[name] = billing[name].slice(0, 160);
      }
      if (vaultId !== undefined && vaultId !== null) {
        if (paymentToken || saveCard || !validVaultId(vaultId) || !validTransactionId(initialTransactionId)) {
          throw new PaymentError('invalid_payment_method');
        }
        Object.assign(fields, {
          customer_vault_id: vaultId,
          initial_transaction_id: initialTransactionId,
          initiated_by: 'merchant',
          stored_credential_indicator: 'used',
          billing_method: 'recurring',
        });
      } else {
        if (!validNmiToken(paymentToken) || initialTransactionId) throw new PaymentError('invalid_payment_method');
        fields.payment_token = paymentToken;
        if (saveCard) Object.assign(fields, {
          customer_vault: 'add_customer',
          initiated_by: 'customer',
          stored_credential_indicator: 'stored',
          billing_method: 'initial_recurring',
        });
      }
      return transact('sale', input, fields);
    },
    refund: input => reversal('refund', input),
    void: input => reversal('void', input),
  };
}
