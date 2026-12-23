import {PaymentError} from '../../functions/_shared/payment-domain.mjs';
import {paymentMode, paymentRpc, sandboxRecipient, sandboxRecipients, verifiedPaymentActor} from '../../functions/_shared/payment-rpc.mjs';
import {recordNmiOutcome} from '../../functions/_shared/nmi-outcomes.mjs';
import {isFixturePayer} from './delivery.mts';
import {acceptanceOrigin} from './test-identity.mts';
import {inspectTestSale,inspectTestReversal} from './test-reversal-transport.mts';
import {deliverReversalReceipt} from './reversal-receipt.mts';

type Runtime = {get(name:string):string|undefined};
type Env = Runtime & {transport: typeof fetch};
type Original = Parameters<typeof inspectTestSale>[2] & {subscriptionId:string|null};
type Operation = 'void'|'refund';
const unavailable = () => new PaymentError('reversal_not_available',409);

// Only called with a verified operator snapshot of the original on #350. The
// session, TEST fixture, Financial scope, settlement and ledger lock are
// independent requirements. A managed cycle cannot be voided.
export async function testReversal(env:Env, runtime:Runtime, request:Request, sale:Original,
  operation:Operation, contact:string, actor:string, execute=false) {
  if (paymentMode(env)!=='sandbox' || env.get('RVA_PAYMENTS_ORIGIN')!==acceptanceOrigin ||
      !['refund','void'].includes(operation) || (sale.subscriptionId && operation!=='refund')) throw unavailable();
  const who=await verifiedPaymentActor(env,request,env.transport,true);
  if (!actor || who.actor_id!==actor) throw unavailable();
  const rpc=paymentRpc(env,env.transport);
  const invoke=(action:string,data:object)=>rpc('nmi_payment_command',{p_action:action,p_data:data});
  const recipients=sandboxRecipients(env);
  const input={actor_id:actor,attempt_id:sale.attemptId,provider_mode:'sandbox',purpose:operation,
    reason:'Authorized TEST only. Full '+operation+' of verified synthetic payment on preview 350.'};
  const staff=(step:'context'|'claim')=>sale.subscriptionId
    ?rpc('nmi_billing_subscription_command',{p_action:'staff_refund_'+step,p_data:{...input,
      subscription_id:sale.subscriptionId,contact_id:contact,sandbox_recipients:recipients}})
    :invoke('reversal_'+step,input);
  const context=await staff('context');
  if (!context?.payer_email || !isFixturePayer(context.payer_email) || context.currency!=='CAD' ||
      context.payer_email!==runtime.get('RVA_BILLING_PREVIEW_350_PAYER_EMAIL')?.trim().toLowerCase() ||
      !env.get('RESEND_API_KEY') || !env.get('REVITALIZED_EMAIL_FROM')) throw unavailable();
  sandboxRecipient(env,context.payer_email);
  const proof=await inspectTestSale(env,runtime,sale);
  const check={operation,condition:proof.condition,financial:true,allowed:operation===proof.operation};
  if (!execute) return check;
  if (!check.allowed) throw unavailable();
  const claim=await staff('claim');
  let after:string|undefined;
  const recorded=await recordNmiOutcome(invoke,claim,async()=>{
    if (claim.contact_id!==contact || (claim.billing_subscription_id??null)!==sale.subscriptionId ||
        (claim.reversal_actor_id!=null && claim.reversal_actor_id!==actor)) throw unavailable();
    const reply=await proof.reverse(claim);
    if ('condition' in reply) after=reply.condition;
    return reply;
  });
  return {...check,status:recorded.status,after,category:recorded.reversal_reason_category??null};
}

// Receipt-only recovery. The operator verifies the signed webhook and negative
// posting against the locked child before signing this attestation. Re-read
// the exact NMI action independently here. No transaction submission capability.
export async function sendTestReversalNotice(env:Env,runtime:Runtime,sale:Original,operation:Operation,
  evidence:{job:string;reversalTransactionId:string;original:string;net:number;postings:number;matches:number;
    status:string;amountCents:number;operation:Operation}) {
  if (!evidence || evidence.original!==sale.attemptId || evidence.status!=='succeeded' ||
      evidence.operation!==operation || evidence.net!==0 || evidence.postings!==1 || evidence.matches!==1 ||
      evidence.amountCents!==sale.amountCents || evidence.job===sale.attemptId) throw unavailable();
  const verified=await inspectTestReversal(env,runtime,{...sale,operation,reversalTransactionId:evidence.reversalTransactionId});
  const accepted=await deliverReversalReceipt({job:evidence.job,operation,currency:'CAD',
    cents:evidence.amountCents,original_cents:sale.amountCents},env,runtime);
  return {...verified,accepted};
}
