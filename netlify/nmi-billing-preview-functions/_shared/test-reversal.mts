import {hash, PaymentError} from '../../functions/_shared/payment-domain.mjs';
import {paymentMode, paymentRpc, sandboxRecipient, sandboxRecipients, verifiedPaymentActor} from '../../functions/_shared/payment-rpc.mjs';
import {recordNmiOutcome} from '../../functions/_shared/nmi-outcomes.mjs';
import {isFixturePayer} from './delivery.mts';
import {acceptanceOrigin} from './test-identity.mts';
import {inspectTestSale,inspectTestReversal,TEST_REFUND_CENTS} from './test-reversal-transport.mts';
import {deliverReversalReceipt} from './reversal-receipt.mts';

type Runtime = {get(name:string):string|undefined};
type Env = Runtime & {transport: typeof fetch};
type Original = Parameters<typeof inspectTestSale>[2] & {subscriptionId:string|null};
type Operation = 'void'|'refund';
const unavailable = () => new PaymentError('reversal_not_available',409);

// The inspection key cannot authorize this operation. A separate, short-lived
// signed command supplies all six locked snapshots in ascending CAD order.
// Inspect smaller originals first. The selected one is re-read immediately
// before taking the single database claim.
export async function requireSmallest(env:Env, runtime:Runtime, selected:Original,
  sales:Original[], expectedPins:readonly string[]) {
  const amounts=[9900,10000,26700,47400,82800,94800];
  if (!Array.isArray(sales) || sales.length!==amounts.length || expectedPins.length!==amounts.length ||
      !amounts.every((amount,i)=>sales[i]?.amountCents===amount && sales[i].subscriptionId &&
        hash(JSON.stringify(sales[i]))===expectedPins[i])) throw unavailable();
  const index=expectedPins.indexOf(hash(JSON.stringify(selected)));
  if (index<0) throw unavailable();
  for (const sale of sales.slice(0,index)) {
    const proof=await inspectTestSale(env,runtime,sale);
    if (proof.condition!=='pendingsettlement' || proof.settleAction) throw unavailable();
  }
}

function managedInput(env:Env, runtime:Runtime, sale:Original, contact:string, actor:string) {
  const payer=runtime.get('RVA_BILLING_PREVIEW_350_PAYER_EMAIL')?.trim().toLowerCase();
  if (!sale.subscriptionId || !payer || !isFixturePayer(payer) || !sandboxRecipients(env).includes(payer))
    throw unavailable();
  return {actor_id:actor,contact_id:contact,subscription_id:sale.subscriptionId,attempt_id:sale.attemptId,
    provider_mode:'sandbox',purpose:'refund',currency:'CAD',amount_cents:TEST_REFUND_CENTS,
    sandbox_recipients:[payer],sale:JSON.stringify(sale)};
}

// Only called with a verified operator snapshot of the original on #350. The
// session, TEST fixture, Financial scope, settlement and ledger lock are
// independent requirements. A managed cycle cannot be voided.
export async function testReversal(env:Env, runtime:Runtime, request:Request, sale:Original,
  operation:Operation, contact:string, actor:string, execute=false) {
  if (paymentMode(env)!=='sandbox' || env.get('RVA_PAYMENTS_ORIGIN')!==acceptanceOrigin ||
      operation!==(sale.subscriptionId ? 'refund' : 'void')) throw unavailable();
  const who=await verifiedPaymentActor(env,request,env.transport,true);
  if (!actor || who.actor_id!==actor) throw unavailable();
  const rpc=paymentRpc(env,env.transport);
  const invoke=(action:string,data:object)=>rpc('nmi_payment_command',{p_action:action,p_data:data});
  const staff=(step:'context'|'claim',settlement?:{condition:string;settleAction:boolean})=>sale.subscriptionId
    ?rpc('preview_350_cent_refund',{p_action:step,p_data:{...managedInput(env,runtime,sale,contact,actor),...settlement}})
    :invoke('reversal_'+step,{actor_id:actor,attempt_id:sale.attemptId,provider_mode:'sandbox',purpose:operation,
      reason:'Authorized TEST only. Full void of verified synthetic payment on preview 350.'});
  const context=await staff('context');
  if (!context?.payer_email || !isFixturePayer(context.payer_email) || context.currency!=='CAD' ||
      (sale.subscriptionId && (context.amount_cents!==sale.amountCents || sale.amountCents<=TEST_REFUND_CENTS)) ||
      context.payer_email!==runtime.get('RVA_BILLING_PREVIEW_350_PAYER_EMAIL')?.trim().toLowerCase() ||
      !env.get('RESEND_API_KEY') || !env.get('REVITALIZED_EMAIL_FROM')) throw unavailable();
  sandboxRecipient(env,context.payer_email);
  const proof=await inspectTestSale(env,runtime,sale);
  const check={operation,condition:proof.condition,financial:true,allowed:operation===proof.operation &&
    (operation!=='refund' || (proof.condition==='complete' && proof.settleAction))};
  if (!execute) return check;
  if (!check.allowed) throw unavailable();
  const claim=await staff('claim',{condition:proof.condition,settleAction:proof.settleAction});
  let after:string|undefined;
  const recorded=await recordNmiOutcome(invoke,claim,async()=>{
    if (claim.contact_id!==contact || (claim.billing_subscription_id??null)!==sale.subscriptionId ||
        ((sale.subscriptionId || claim.reversal_actor_id!=null) && claim.reversal_actor_id!==actor)) throw unavailable();
    const reply=await proof.reverse(claim);
    if ('condition' in reply) after=reply.condition;
    return reply;
  });
  return {...check,status:recorded.status,after,category:recorded.reversal_reason_category??null};
}

// Never accept webhook or ledger evidence from the request body.
export async function managedRefundReceipt(env:Env,runtime:Runtime,sale:Original,contact:string,actor:string) {
  const evidence=await paymentRpc(env,env.transport)('preview_350_cent_refund',{
    p_action:'receipt',p_data:managedInput(env,runtime,sale,contact,actor)});
  return sendTestReversalNotice(env,runtime,sale,'refund',evidence);
}

// Receipt-only recovery. Re-read the exact NMI action independently here.
export async function sendTestReversalNotice(env:Env,runtime:Runtime,sale:Original,operation:Operation,
  evidence:{job:string;reversalTransactionId:string;original:string;net:number;postings:number;matches:number;
    status:string;amountCents:number;operation:Operation}) {
  if (!evidence || evidence.original!==sale.attemptId || evidence.status!=='succeeded' ||
      operation!==(sale.subscriptionId?'refund':'void') || evidence.operation!==operation ||
      evidence.net!==sale.amountCents-evidence.amountCents || evidence.postings!==1 || evidence.matches!==1 ||
      evidence.amountCents!==(sale.subscriptionId?TEST_REFUND_CENTS:sale.amountCents) ||
      evidence.job===sale.attemptId) throw unavailable();
  const verified=await inspectTestReversal(env,runtime,{...sale,operation,reversalTransactionId:evidence.reversalTransactionId});
  const accepted=await deliverReversalReceipt({job:evidence.job,operation,currency:'CAD',
    cents:evidence.amountCents,original_cents:sale.amountCents},env,runtime);
  return {...verified,accepted};
}
