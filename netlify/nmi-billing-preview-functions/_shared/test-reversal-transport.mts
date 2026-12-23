import {cents, decimal, PaymentError} from '../../functions/_shared/payment-domain.mjs';
import {nmiRequiresReview, reversalFailureCategory} from '../../functions/_shared/nmi.mjs';
import {testIdentity} from './test-identity.mts';
import {queryCondition} from './sandbox-transport.mts';
import {testUsdProcessorAlias} from './environment.mts';

type Env = {get(name: string): string | undefined};
type Preview = Env & {transport: typeof fetch};
type Sale = {attemptId: string; transactionId: string; order: string; amountCents: number};
type Operation = 'refund' | 'void';
// Never derive a refund amount from the sale, a link, the operator or a claim.
export const TEST_REFUND_CENTS = 1;
type Reversal = Sale & {operation: Operation; reversalTransactionId: string};
type Claim = {
  id: string; original_attempt_id: string; original_transaction_id: string; amount_cents: number;
  currency: string; purpose: string; reference: string; status: string; provider_mode: string;
};

const uuid = (s: unknown) => typeof s === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/.test(s);
const validId = (s: unknown): s is string => typeof s === 'string' && /^\d{1,40}$/.test(s) && /[1-9]/.test(s);
const stop = (code: string, status = 503): never => { throw new PaymentError(code, status); };
const uncertain = (): never => stop('provider_response_uncertain');
const host = 'https://secure.nmi.com/api/';

function checkOriginal(sale: Sale) {
  if (!uuid(sale.attemptId) || !uuid(sale.order) || !validId(sale.transactionId) ||
      cents(decimal(sale.amountCents)) !== sale.amountCents) stop('invalid_test_original', 400);
}

// The runtime's dedicated merchant binding is accessible only after BOTH
// test_mode_status and profile have independently passed on the #350 alias.
async function authenticated(env: Preview, runtime: Env) {
  const transport = env.transport;
  const verified = await testIdentity(env, runtime, transport).catch(() => stop('test_identity_unavailable'));
  const key = verified.get('RVA_NMI_SANDBOX_API_KEY');
  if (!key) return stop('test_identity_unavailable');
  return async (file: 'query.php' | 'transact.php', fields: Record<string, string>) => {
    const response = await transport(host + file, {
      method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'},
      body: new URLSearchParams({...fields, security_key: key}),
      redirect: 'error', cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(8000),
    });
    if (response.status !== 200 || response.redirected || Number(response.headers.get('content-length')) > 1048576)
      throw Error('Invalid TEST response');
    const body = await response.text();
    if (!body || body.length > 1048576) throw Error('Invalid TEST response');
    return body;
  };
}
type Post = Awaited<ReturnType<typeof authenticated>>;

async function query(post: Post, sale: Sale, reversal?: {operation: Operation; reversalTransactionId: string}, observedSettlement?: () => void) {
  const transactionId = reversal?.reversalTransactionId ?? sale.transactionId;
  const xml = await post('query.php', {transaction_id: transactionId}).catch(() => stop('test_query_transport'));
  let reason = 'state_or_actions_mismatch';
  let condition;
  try {
    condition = queryCondition(xml, {
      transactionId, operation: reversal?.operation ?? 'sale', order: sale.order,
      original: reversal ? sale.transactionId : null,
      amount: decimal(reversal?.operation === 'refund' ? TEST_REFUND_CENTS : sale.amountCents),
      currency: 'CAD', processorId: 'ccprocessora',
    }, code => { reason = code; }, observedSettlement);
  } catch {
    return stop('test_query_malformed');
  }
  if (!condition) return stop('test_query_' + reason, 409);
  return condition;
}

// Recovery/read-back never arms another reversal. Use the stored original
// plus the returned reversal ID (which may equal the sale ID for a void).
export async function inspectTestReversal(env: Preview, runtime: Env, input: Reversal) {
  const item = {...input};
  checkOriginal(item);
  if (!['refund', 'void'].includes(item.operation) || !validId(item.reversalTransactionId) ||
      (item.operation === 'refund' && item.reversalTransactionId === item.transactionId))
    return stop('invalid_test_reversal', 400);
  const post = await authenticated(env, runtime);
  return {operation: item.operation, condition: await query(post, item, item)};
}

async function submitOnce(post: Post, sale: Sale, operation: Operation, reference: string) {
  const amountCents = operation === 'refund' ? TEST_REFUND_CENTS : sale.amountCents;
  const amount = decimal(amountCents);
  // Classic links a reversal to the original, which pins the currency and
  // processor. A void cancels that full original and takes no amount.
  const response = new URLSearchParams(await post('transact.php', {
    type: operation, transactionid: sale.transactionId, test_mode: 'enabled',
    ...(operation === 'refund' && {amount}),
  }));
  for (const name of response.keys()) if (response.getAll(name).length !== 1) return uncertain();
  const id = response.get('transactionid');
  const code = response.get('response_code') ?? '';
  const text = response.get('responsetext');
  const returnedType = response.get('type');
  const partial = response.get('partial_payment_balance');
  if ((response.has('currency') && response.get('currency') !== 'CAD') ||
      (response.has('processor_id') && testUsdProcessorAlias(response.get('processor_id') ?? '') !== 'ccprocessora') ||
      (response.has('merchant_id') && response.get('merchant_id') !== '1376550') ||
      (response.has('test_mode') && !['1', 'true', 'enabled'].includes(response.get('test_mode') ?? '')) ||
      (response.get('orderid') && response.get('orderid') !== sale.order) ||
      (response.has('original_transaction_id') && response.get('original_transaction_id') !== sale.transactionId) ||
      (response.has('amount') && ![amount, '-' + amount, ...(operation === 'void' ? ['0.00'] : [])].includes(response.get('amount') ?? '')) ||
      (partial && !/^0(?:\.0+)?$/.test(partial)) || nmiRequiresReview(code, text)) return uncertain();
  const result = {
    reference, original_transaction_id: sale.transactionId, amount_cents: amountCents,
    currency: 'CAD', provider_mode: 'sandbox', provider_transaction_id: validId(id) ? id : null,
  };
  if (['2', '3'].includes(response.get('response') ?? '') && /^[2-4]\d{2}$/.test(code) &&
      (!returnedType || returnedType === operation)) {
    return {...result, status: 'failed', failure_code: 'nmi_' + code, reason_category: reversalFailureCategory(operation, text)};
  }
  if (response.get('response') !== '1' || code !== '100' || returnedType !== operation ||
      !validId(id) || (operation === 'refund' && id === sale.transactionId)) return uncertain();
  const condition = await query(post, sale, {operation, reversalTransactionId: id});
  return {...result, status: operation === 'refund' ? 'refunded' : 'voided', condition};
}

// Caller supplies the exact locked sale from the TEST ledger. Inspection
// alone is read-only. Only an independently acquired, matching DB claim can
// consume this one-shot capability inside recordNmiOutcome.
export async function inspectTestSale(env: Preview, runtime: Env, input: Sale) {
  const sale = {...input};
  checkOriginal(sale);
  const post = await authenticated(env, runtime);
  let settleAction = false;
  const condition = await query(post, sale, undefined, () => { settleAction = true; });
  if (condition !== 'complete' && condition !== 'pendingsettlement') return stop('test_query_condition_mismatch', 409);
  const operation: Operation = condition === 'complete' ? 'refund' : 'void';
  const expires = Date.now() + 30000;
  let consumed = false;
  return Object.freeze({
    operation, condition, settleAction,
    async reverse(claim: Claim) {
      if (consumed || Date.now() >= expires || !uuid(claim?.id) || !uuid(claim.reference) ||
          claim.id === sale.attemptId || claim.reference === sale.order ||
          claim.original_attempt_id !== sale.attemptId || claim.original_transaction_id !== sale.transactionId ||
          (operation === 'refund' && (!settleAction || sale.amountCents <= TEST_REFUND_CENTS)) ||
          claim.amount_cents !== (operation === 'refund' ? TEST_REFUND_CENTS : sale.amountCents) ||
          claim.provider_mode !== 'sandbox' || claim.currency !== 'CAD' ||
          claim.purpose !== operation || claim.status !== 'processing') return stop('reversal_not_available', 409);
      consumed = true;
      // A timeout, malformed approval or missing Query result is ambiguous.
      // Persist review through the caller. Never retry the financial POST.
      return submitOnce(post, sale, operation, claim.reference).catch(uncertain);
    },
  });
}
