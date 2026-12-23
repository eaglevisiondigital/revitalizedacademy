import {paymentMode, paymentRpc, verifiedPaymentActor} from '../functions/_shared/payment-rpc.mjs';
import {PaymentError} from '../functions/_shared/payment-domain.mjs';
import {billingPreviewEnvironment, type NetlifyPreviewContext} from './_shared/environment.mts';
import {acceptanceOrigin} from './_shared/test-identity.mts';

export const config = {path: '/api/payments/enrollment-consent'};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const reply = (status:number, data:object = {ready:false}) => Response.json(data, {
  status, headers: {'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff'},
});
function validQuote(data:Record<string,unknown>) {
  return data.version === 'ca350-consent-v1' && typeof data.rendered_hash === 'string' &&
    /^[a-f0-9]{64}$/.test(data.rendered_hash) && data.monthly_cents === 9900 &&
    ((data.option === 'monthly' && data.amount_cents === 9900 && data.next_due_months === 1) ||
      (data.option === 'prepaid' && data.amount_cents === 26700 && data.next_due_months === 3));
}

// No gateway, receipt or checkout actions. A rehearsal can never issue a
// permit. The database verifies the actor against the issued enrollment.
export async function recordConsent(request:Request, getEnv:()=>ReturnType<typeof billingPreviewEnvironment>) {
  if (request.method !== 'POST') return reply(405);
  if (request.url !== acceptanceOrigin+config.path || request.headers.get('origin') !== acceptanceOrigin ||
      !['same-origin',null].includes(request.headers.get('sec-fetch-site'))) return reply(403);
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json' ||
      Number(request.headers.get('content-length'))>2048) return reply(400);
  try {
    const raw = await request.text();
    if (raw.length>2048) return reply(400);
    const body = JSON.parse(raw);
    if (typeof body?.agreement_id !== 'string' || !uuid.test(body.agreement_id)) return reply(400);
    const {action,...data}=body;
    if (action === 'context') {
      if (Object.keys(data).length !== 1) return reply(400);
    } else if (action !== 'confirm' || Object.keys(data).length !== 9 || !validQuote(data) ||
        data.payment_consent !== true || data.saved_method_consent !== true) return reply(400);

    const env = getEnv();
    if (paymentMode(env)!=='sandbox' || env.get('RVA_PAYMENTS_ORIGIN')!==acceptanceOrigin ||
        env.get('RVA_PAYMENT_GATEWAY')!=='nmi' || env.get('RVA_NMI_SANDBOX_MERCHANT_ID')!=='1376550' ||
        env.get('RVA_NMI_SANDBOX_CAD_PROCESSOR_ID')!=='ccprocessora') return reply(503);
    const actor=await verifiedPaymentActor(env,request,env.transport,true);
    if (!actor.actor_id || !actor.actor_email) return reply(403);
    const result=await paymentRpc(env,env.transport)('billing_test_consent_350',{
      p_action:action,p_data:{...data,actor_id:actor.actor_id,actor_email:actor.actor_email},
    });
    if (result?.ready !== true || typeof result.recorded !== 'boolean' || typeof result.rehearsal !== 'boolean' ||
        result.agreement_id!==data.agreement_id || !validQuote(result) ||
        (action==='confirm' && (!result.recorded || result.rendered_hash!==data.rendered_hash ||
          result.option!==data.option))) return reply(409);
    const {ready,rehearsal,recorded,agreement_id,rendered_hash,version,option,amount_cents,monthly_cents,next_due_months}=result;
    return reply(200,{ready,rehearsal,recorded,agreement_id,rendered_hash,version,option,amount_cents,monthly_cents,next_due_months});
  } catch (error) {
    if (error instanceof SyntaxError) return reply(400);
    return reply(error instanceof PaymentError ? error.status : 503);
  }
}

export default function(request:Request, context:NetlifyPreviewContext) {
  return recordConsent(request,()=>billingPreviewEnvironment(request,context,Netlify.env));
}
