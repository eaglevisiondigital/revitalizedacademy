import {decimal, PaymentError} from '../../functions/_shared/payment-domain.mjs';
import {paymentRpc, sandboxRecipient} from '../../functions/_shared/payment-rpc.mjs';
import {recordNmiOutcome} from '../../functions/_shared/nmi-outcomes.mjs';
import {nmiGateway} from '../../functions/_shared/nmi.mjs';
import {acceptanceOrigin, testIdentity} from './test-identity.mts';
import {queryCondition} from './sandbox-transport.mts';

type Env = {get(name: string): string | undefined};
type Preview = Env & {transport: typeof fetch};
type Action = 'due_claim' | 'staff_charge_due' | 'staff_retry';
type Cycle = {
  action: Action; subscription: string; initialAttempt: string; cycle: number;
  cents: number; expires: number; previousDecline?: string;
};
type Command = {
  action: Action; input: {subscription_id?: string; actor_id?: string};
  outcome: (action: string, data: object) => Promise<unknown>; fetcher: typeof fetch;
};

// No approval in this build. No request header, environment variable or
// scheduler event may enable collection. A future cycle requires review.
export function authorizedCycle(): Cycle | undefined {
  return undefined;
}

const uuid = (s?: string) => !!s && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/.test(s);
const unavailable = (): never => { throw new PaymentError('request_not_allowed', 403); };
const uncertain = (): never => { throw new PaymentError('provider_response_uncertain', 503); };
const host = 'https://secure.nmi.com/api/';

// Called only by the #350 wrapper. Offline tests supply synthetic authorization,
// bindings, claims and transport. Never accept any of these from the HTTP body.
export function managedRenewal(env: Preview, runtime: Env, cycle?: Cycle) {
  if (!cycle) return undefined;
  const grant = Object.freeze({...cycle});
  return async ({action, input, outcome, fetcher}: Command) => {
    const worker = action === 'due_claim';
    const payer = runtime.get('RVA_BILLING_PREVIEW_350_PAYER_EMAIL')?.trim().toLowerCase();
    if (env.get('RVA_PAYMENTS_ORIGIN') !== acceptanceOrigin || !payer ||
        !['due_claim', 'staff_charge_due', 'staff_retry'].includes(action) || action !== grant.action ||
        !uuid(grant.subscription) || !uuid(grant.initialAttempt) ||
        (action === 'staff_retry' ? !uuid(grant.previousDecline) : grant.previousDecline !== undefined) ||
        !Number.isSafeInteger(grant.cycle) || grant.cycle < 2 || !Number.isSafeInteger(grant.cents) || grant.cents < 1 ||
        !Number.isSafeInteger(grant.expires) || grant.expires <= Date.now() ||
        (worker ? Object.keys(input).length : input.subscription_id !== grant.subscription || !uuid(input.actor_id))) {
      return unavailable();
    }
    sandboxRecipient(env, payer);
    const bindings = await testIdentity(env, runtime, env.transport).catch(unavailable);
    const key = bindings.get('RVA_NMI_SANDBOX_API_KEY');
    if (!key || grant.expires <= Date.now()) return unavailable();
    // The restricted RPC locks the approved schedule, verifies the original
    // and calls the ordinary billing command in the same transaction.
    const claim = await paymentRpc(env, fetcher)('billing_test_claim_renewal', {
      p_action: action, p_data: {...input, provider_mode: 'sandbox', sandbox_recipients: [payer]},
      p_subscription: grant.subscription, p_initial: grant.initialAttempt,
      p_cycle: grant.cycle, p_amount: grant.cents, p_previous: grant.previousDecline ?? null,
      p_expires: new Date(grant.expires).toISOString(),
    });
    if (worker && claim === null) return {processed: 0};
    const a = claim?.attempt;
    if (!a || !uuid(a.id) || !uuid(a.reference) || a.provider_mode !== 'sandbox' || a.currency !== 'CAD' ||
        a.billing_subscription_id !== grant.subscription || a.membership_cycle !== grant.cycle ||
        a.amount_cents !== grant.cents || a.purpose !== 'membership_renewal' || a.status !== 'processing' ||
        a.original_attempt_id || a.provider_transaction_id || a.vault_id || claim.payer_email !== payer ||
        !claim.vault_id || !claim.initial_transaction_id) return uncertain();

    let used = false;
    const gateway = nmiGateway(bindings, async (url, options) => {
      const fields = options?.body;
      if (used || grant.expires <= Date.now() || url !== host + 'transact.php' || options?.method !== 'POST' ||
          options.redirect !== 'error' || !(fields instanceof URLSearchParams)) return uncertain();
      used = true;
      const expected = {
        type: 'sale', payment: 'creditcard', security_key: key, test_mode: 'enabled',
        processor_id: 'ccprocessora', amount: decimal(grant.cents), currency: 'CAD', orderid: a.reference,
        customer_vault_id: claim.vault_id, initial_transaction_id: claim.initial_transaction_id,
        initiated_by: 'merchant', stored_credential_indicator: 'used', billing_method: 'recurring',
      };
      if (fields.size !== Object.keys(expected).length ||
          Object.entries(expected).some(([field, value]) => fields.get(field) !== value)) return uncertain();
      const response = await env.transport(url, {...options, credentials: 'omit', cache: 'no-store'});
      if (response.status !== 200 || response.redirected) return uncertain();
      const result = new URLSearchParams(await response.clone().text());
      for (const name of result.keys()) if (result.getAll(name).length !== 1) return uncertain();
      if (result.has('processor_id') && !['ccprocessora','8548094'].includes(result.get('processor_id')!)) return uncertain();
      return response;
    }, {merchantTest: true});

    const result = await recordNmiOutcome(outcome, a, async () => {
      const sale = await gateway.sale({
        reference: a.reference, currency: 'CAD', amountCents: grant.cents,
        vaultId: claim.vault_id, initialTransactionId: claim.initial_transaction_id,
      });
      if (sale.status !== 'paid') return sale;
      const transaction = sale.provider_transaction_id;
      if (!transaction || transaction === claim.initial_transaction_id) return uncertain();
      try {
        const response = await env.transport(host + 'query.php', {
          method: 'POST', redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(6000),
          body: new URLSearchParams({security_key: key, transaction_id: transaction}),
        });
        if (response.status !== 200 || response.redirected || !queryCondition(await response.text(), {
          transactionId: transaction, operation: 'sale', order: a.reference, processorId: 'ccprocessora',
          currency: 'CAD', original: null, renewalInitial: claim.initial_transaction_id, amount: decimal(grant.cents),
        })) return uncertain();
      } catch { return uncertain(); }
      return sale;
    });
    if (!['succeeded', 'failed', 'review'].includes(result?.status)) return uncertain();
    return {processed: 1, status: result.status};
  };
}
