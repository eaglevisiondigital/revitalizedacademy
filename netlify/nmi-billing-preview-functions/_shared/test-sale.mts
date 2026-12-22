import {decimal, PaymentError} from '../../functions/_shared/payment-domain.mjs';
import {nmiGateway, validNmiToken} from '../../functions/_shared/nmi.mjs';
import {queryCondition} from './sandbox-transport.mts';
import {acceptanceOrigin, testIdentity} from './test-identity.mts';

type Runtime = {get(name:string): string | undefined};
type Environment = Runtime & {transport:typeof fetch};
type Checkout = {
  action:string; context:{payer_email:string;product?:string;plan?:string;country?:string;currency?:string;
    invoice_expected_amount?:number;amount_cents?:number;enrollment_payment_option?:string};
};
type Invoice = Checkout & {
  staffCheckout:boolean; invoiceAmount?:number;
  checkoutInput:{actor_id?:string;actor_email?:string;provider_mode:string;recurring_consent:boolean;
    enrollment_payment_option?:string;enrollment_initial_cents?:number;enrollment_monthly_cents?:number};
  rpc:(name:string,args:object)=>Promise<{qualified?:boolean}>;
  summary:()=>Promise<{status:string;product:string;plan:string;merchant_route:string;provider_mode:string;
    currency:string;invoice?:object;paid_cents:number;contract_total_cents:number;
    schedule?:Array<{status:string;number:number;amount_cents:number}>}>;
};
type Setup = Checkout & {actor:{actor_email:string}; summary:{amount_cents:number}};
type Sale = {currency:string;paymentToken:string;reference:string;email:string;amountCents:number;
  saveCard:boolean;vaultId?:string;initialTransactionId?:string;billing?:{country?:string}};

function unavailable():never {throw new PaymentError('payments_unavailable',503);}
function uncertain():never {throw new PaymentError('provider_response_uncertain',503);}

// billingPreviewEnvironment has checked the synthetic payer and delivery
// digests. Only this request-local adapter gets the dedicated merchant key.
// No shared host rewrite, key fallback, vault replay or reversal path.
async function qualified(env:Environment, runtime:Runtime, checkout:Checkout, amount:number, managed:boolean) {
  const payer = runtime.get('RVA_BILLING_PREVIEW_350_PAYER_EMAIL')?.trim().toLowerCase();
  if (!payer || payer !== checkout.context.payer_email?.toLowerCase() ||
      !Number.isSafeInteger(amount) || amount < 1) unavailable();
  const bindings = await testIdentity(env,runtime,env.transport).catch(unavailable);
  const key = bindings.get('RVA_NMI_SANDBOX_API_KEY');
  if (!key) unavailable();

  let used = false;
  const gateway = nmiGateway(bindings, async (url, init) => {
    const form = init?.body;
    if (url !== 'https://secure.nmi.com/api/transact.php' || init?.method !== 'POST' ||
        init.redirect !== 'error' || !(form instanceof URLSearchParams) ||
        form.get('security_key') !== key || form.get('test_mode') !== 'enabled' ||
        form.get('processor_id') !== 'ccprocessora' || form.get('currency') !== 'CAD' ||
        form.get('type') !== 'sale' || form.get('amount') !== decimal(amount) ||
        form.get('customer_vault') !== (managed ? 'add_customer' : null) ||
        form.has('customer_vault_id') || form.has('email') || !validNmiToken(form.get('payment_token'))) unavailable();
    const reply = await env.transport(url, {...init, credentials:'omit', cache:'no-store'});
    if (reply.status !== 200 || reply.redirected) uncertain();
    const body = new URLSearchParams(await reply.clone().text());
    for (const name of body.keys()) if (body.getAll(name).length !== 1) uncertain();
    if (body.has('processor_id') && !['ccprocessora','8548094'].includes(body.get('processor_id')!)) uncertain();
    return reply;
  }, {merchantTest:true});

  return {
    // Signed sale handling owns the receipt. Never dispatch from this response.
    deferReceipt:true,
    cardForm(currency:string) {
      return {...gateway.cardForm(currency), testCaptureReady:true};
    },
    async sale(input:Sale) {
      if (used || checkout.action !== 'complete' || input.currency !== 'CAD' ||
          input.email?.toLowerCase() !== payer || input.amountCents !== amount ||
          input.billing?.country !== 'CA' || input.saveCard !== managed ||
          input.vaultId || input.initialTransactionId || !validNmiToken(input.paymentToken)) unavailable();
      used = true;
      // Do not put the synthetic account email into gateway correspondence.
      const result = await gateway.sale({...input, email:undefined});
      if (result.status !== 'paid') return result;
      try {
        if (!result.provider_transaction_id || (managed && !result.vault_id)) uncertain();
        const reply = await env.transport('https://secure.nmi.com/api/query.php', {
          method:'POST', redirect:'error', credentials:'omit', cache:'no-store', signal:AbortSignal.timeout(6000),
          body:new URLSearchParams({security_key:key, transaction_id:result.provider_transaction_id}),
        });
        if (reply.status !== 200 || reply.redirected || !queryCondition(await reply.text(), {
          operation:'sale', currency:'CAD', processorId:'ccprocessora', order:input.reference,
          transactionId:result.provider_transaction_id, original:null, amount:decimal(amount),
        })) uncertain();
      } catch {
        // recordNmiOutcome persists review against the same reference. No second sale.
        uncertain();
      }
      return result;
    },
  };
}

export function invoiceCheckout(env:Environment, runtime:Runtime) {
  if (env.get('DEPLOY_PRIME_URL') !== acceptanceOrigin) return undefined;
  return async (input:Invoice) => {
    const {context, invoiceAmount} = input;
    if (!input.staffCheckout) {
      // A matching program link alone is never authority to collect. Recheck the
      // signed TEST permit in the service database and again under the claim lock.
      const data = input.checkoutInput;
      const option = context.enrollment_payment_option;
      const cents = option === 'monthly' ? 9900 : option === 'prepaid' ? 26700 : 0;
      if (cents && cents === context.amount_cents && data?.actor_id && data.actor_email &&
          data.actor_email.toLowerCase() === context.payer_email?.toLowerCase() &&
          data.enrollment_initial_cents === cents && data.enrollment_monthly_cents === 9900 &&
          data.recurring_consent === true && data.enrollment_payment_option === option &&
          data.provider_mode === 'sandbox' && context.product === 'program_plan' && context.plan === 'monthly' &&
          context.country === 'CA' && context.currency === 'CAD' && invoiceAmount === undefined &&
          context.invoice_expected_amount === undefined && env.get('RVA_PAYMENTS_ORIGIN') === acceptanceOrigin) {
        const scoped = (action:'context'|'claim') =>
          input.rpc('billing_test_enrollment_checkout',{p_action:action,p_data:data});
        if ((await scoped('context'))?.qualified === true) {
          const provider = await qualified(env,runtime,input,cents,true);
          return {
            ...provider,
            cardForm:(currency:string)=>({...provider.cardForm(currency),testEnrollmentReady:true}),
            claimCheckout:()=>scoped('claim'),
          };
        }
      }
      // Anonymous, unsigned and unlisted ordinary links stay fields-only.
      if (input.action !== 'begin') unavailable();
      return {cardForm:(currency:string)=>nmiGateway(env, unavailable).cardForm(currency)};
    }
    if (!invoiceAmount || context.invoice_expected_amount !== invoiceAmount || context.amount_cents !== invoiceAmount ||
        context.product !== 'custom' || context.plan !== 'one_time' || context.country !== 'CA' ||
        context.currency !== 'CAD') unavailable();
    const s = await input.summary();
    if (s.status !== 'pending' || s.product !== 'custom' || s.plan !== 'one_time' ||
        s.merchant_route !== 'CA_NMI' || s.currency !== 'CAD' || s.provider_mode !== 'sandbox' ||
        !s.invoice || s.paid_cents !== 0 || s.contract_total_cents !== invoiceAmount ||
        s.schedule?.length !== 1 || s.schedule[0].number !== 1 ||
        s.schedule[0].status !== 'pending' || s.schedule[0].amount_cents !== invoiceAmount) unavailable();
    return qualified(env, runtime, input, invoiceAmount, false);
  };
}

export function managedCheckout(env:Environment, runtime:Runtime) {
  if (env.get('DEPLOY_PRIME_URL') !== acceptanceOrigin) return undefined;
  return async (input:Setup) => {
    if (input.actor.actor_email !== input.context.payer_email?.toLowerCase()) unavailable();
    return qualified(env, runtime, input, input.summary.amount_cents, true);
  };
}
