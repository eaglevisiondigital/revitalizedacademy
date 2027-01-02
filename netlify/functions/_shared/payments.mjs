import {checkCadIssue, checkCadEnrollment, foundationsMode} from './production-billing.mjs';
import {sendBillingEmail} from './billing-mail.mjs';
import {deliverPaymentReceipt} from './payment-receipts.mjs';
import {gateway, gatewayName, rejectGatewayOverrides, requireEnrollmentNmi} from './payment-gateway.mjs';
import {liveCadInvoiceRoute, validNmiToken} from './nmi.mjs';
import {recordNmiOutcome} from './nmi-outcomes.mjs';
import {checkIntensiveQuote, handleInvoiceAction, requireIntensiveNmi} from './payment-invoices.mjs';
import {paymentEnvironment,paymentMode,paymentRpc,sandboxRecipient as checkSandboxRecipient} from './payment-rpc.mjs';
import {PaymentError,hash,newToken,tokenHash,validatePlan} from './payment-domain.mjs';
const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex'}});
const isNmiRoute=route=>route==='CA_NMI'||route==='US_NMI';

export function paymentApp(env,{fetcher=fetch,nmiProviderFactory=gateway}={}){
 const {origin,url}=paymentEnvironment(env);
 const environmentMode=origin==='https://revitalizedacademy.com'?'live':'sandbox';
 const rpc=paymentRpc(env,fetcher);
 const command=(action,data={})=>rpc('payment_service_command',{p_action:action,p_data:data});
 const nmiCommand=(action,data)=>rpc('nmi_payment_command',{p_action:action,p_data:data});
 const nmiCheckout=(action,data)=>rpc('nmi_checkout_command',{p_action:action,p_data:data});
 const nmiEnrollment=(action,data)=>rpc('nmi_enrollment_recurring_command',{p_action:action,p_data:data});
 const invoiceCommand=(action,data)=>rpc('payment_invoice_command',{p_action:action,p_data:data});
 const sandboxRecipient=email=>checkSandboxRecipient(env,email);
 async function nmiSummary(input){
  const summary=await command('summary',input);
  if(!isNmiRoute(summary?.merchant_route))throw new PaymentError('payments_unavailable',503);
  return summary;
 }
 async function actor(req,required=false){
  const auth=req.headers.get('authorization');if(!auth){if(required)throw new PaymentError('sign_in_required',401);return{};}
  if(!auth.startsWith('Bearer '))throw new PaymentError('invalid_session',401);
  const jwt=auth.slice(7),key=env.get('RVA_PAYMENTS_SUPABASE_ANON_KEY');
  const res=await fetcher(url+'/auth/v1/user',{headers:{apikey:key,Authorization:auth},signal:AbortSignal.timeout(10000)});
  if(!res.ok)throw new PaymentError('invalid_session',401);const user=await res.json();
  if(!user.id||!user.email_confirmed_at)throw new PaymentError('verified_sign_in_required',403);
  return{jwt,actor_id:user.id,actor_email:user.email};
 }
 async function handleNmiCheckout(action,input,body){
  const mode=paymentMode(env);
  if(body.consent!==true)throw new PaymentError('consent_required');
  if(action==='complete'&&!validNmiToken(body.payment_token))throw new PaymentError('invalid_payment_method');
  const paymentOption=body.enrollment_payment_option;
  if(paymentOption!==undefined&&!['monthly','prepaid'].includes(paymentOption))throw new PaymentError('invalid_request');
  const checkoutInput={...input,provider_mode:mode,consent_version:'payments-v1',recurring_consent:body.recurring_consent===true};
  if(paymentOption!==undefined)checkoutInput.enrollment_payment_option=paymentOption;
  const context=await nmiCheckout('context',checkoutInput);
  const intensive=context.intensive_signing===true;
  if(intensive){
   requireIntensiveNmi(env,context.currency);
   if(context.product!=='custom'||context.plan!=='one_time'||context.country!=='CA'){
    throw new PaymentError('plan_not_available',409);
   }
   checkIntensiveQuote(context);
  }
  const recurring=context.product==='program_plan'&&context.plan==='monthly';
  if(context.product==='program_plan'){
   requireEnrollmentNmi(env,context.currency);
   if(recurring&&!checkoutInput.recurring_consent)throw new PaymentError('consent_required');
  }
  const liveCadInvoice=mode==='live'&&context.product==='custom'&&context.plan==='one_time'&&context.currency==='CAD';
  if(liveCadInvoice){
   if(context.country!=='CA')throw new PaymentError('country_route_unavailable',409);
   liveCadInvoiceRoute(env); // Reject a missing or conflicting binding before claiming the installment.
  }
  const liveEnrollment=mode==='live'&&context.product==='program_plan'&&context.currency==='CAD';
  if(liveEnrollment){
   foundationsMode(env);
   if(!input.actor_id||!context.payer_email||input.actor_email?.toLowerCase()!==context.payer_email.toLowerCase()){
    throw new PaymentError('verified_sign_in_required',403);
   }
   checkCadEnrollment(await nmiSummary(input),context);
  }
  const quotedOption=context.enrollment_payment_option;
  if((quotedOption==='prepaid'&&paymentOption!=='prepaid')||
     (paymentOption!==undefined&&(!recurring||context.currency!=='CAD'||quotedOption!==paymentOption))){
   throw new PaymentError('enrollment_payment_option_unavailable',409);
  }
  sandboxRecipient(context.payer_email);
  const provider=nmiProviderFactory(env,fetcher);
  const form=provider.cardForm(context.currency);
  if(action==='begin'){
   return quotedOption?{...form,enrollment_payment_option:quotedOption,initial_amount_cents:context.amount_cents}:form;
  }

  const claim=await nmiCheckout('claim',checkoutInput);
  const {attempt,description,payer_email,country,region,payer_country,product:claimedProduct,plan:claimedPlan,enrollment_payment_option:claimedOption}=claim;
  if((claim.intensive_signing===true)!==intensive)throw new PaymentError('payment_processing',409);
  if(intensive){
   checkIntensiveQuote(claim);
   if(payer_country!==context.payer_country||claim.fx_rate!==context.fx_rate||claim.fx_date!==context.fx_date){
    throw new PaymentError('payment_processing',409);
   }
  }
  const claimedCadInvoice=mode==='live'&&claimedProduct==='custom'&&claimedPlan==='one_time'&&attempt.currency==='CAD';
  if((liveCadInvoice||claimedCadInvoice)&&(claimedProduct!==context.product||claimedPlan!==context.plan||
    country!==context.country||attempt.provider_mode!==mode||attempt.currency!==context.currency||
    attempt.amount_cents!==context.amount_cents||payer_email!==context.payer_email)){
   throw new PaymentError('payment_processing',409);
  }
  if((liveEnrollment||intensive)&&(claimedProduct!==context.product||claimedPlan!==context.plan||region!==context.region||
    attempt.provider_mode!==mode||attempt.currency!==context.currency||
    attempt.amount_cents!==context.amount_cents||country!==context.country||payer_email!==context.payer_email)){
   throw new PaymentError('payment_processing',409);
  }
  if(quotedOption&&(claimedOption!==quotedOption||attempt.currency!==context.currency||attempt.amount_cents!==context.amount_cents)){
   throw new PaymentError('enrollment_payment_option_unavailable',409);
  }
  const outcome=await recordNmiOutcome(nmiCommand,attempt,()=>provider.sale({
   reference:attempt.reference,amountCents:attempt.amount_cents,currency:attempt.currency,
   paymentToken:body.payment_token,description,email:payer_email,billing:{country:intensive?payer_country:country,state:region},saveCard:recurring,
   hostedCheckout:true,liveCadInvoice,liveCadFoundations:liveEnrollment,
  }));
  const summary=await nmiSummary(input);
  const declined=outcome.gateway_diagnostics?.response==='2'&&outcome.gateway_diagnostics.kind==='decline'&&/^nmi_2\d\d$/.test(outcome.failure_code);
  return {...summary,payment_outcome:outcome.status,
   ...(outcome.status==='failed'&&{payment_issue:declined?'decline':'processing_error'})};
 }
 async function reverseNmi(body,identity){
  const mode=paymentMode(env),purpose=body.purpose;
  if(!['refund','void'].includes(purpose)||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(body.attempt_id||''))throw new PaymentError('invalid_request');
  const input={actor_id:identity.actor_id,attempt_id:body.attempt_id,purpose,provider_mode:mode};
  const context=await nmiCommand('reversal_context',input);
  sandboxRecipient(context.payer_email);
  const provider=nmiProviderFactory(env,fetcher);
  const attempt=await nmiCommand('reversal_claim',input);
  const outcome=await recordNmiOutcome(nmiCommand,attempt,()=>provider[purpose]({
   reference:attempt.reference,transactionId:attempt.original_transaction_id,
   amountCents:attempt.amount_cents,currency:attempt.currency,
  }));
  return {status:outcome.status};
 }
 return{
  async handle(req){
   try{
    if(req.method!=='POST'||req.headers.get('origin')!==origin)throw new PaymentError('request_not_allowed',403);
    if(Number(req.headers.get('content-length')||0)>16000)throw new PaymentError('request_too_large',413);
    const raw=await req.text();if(raw.length>16000)throw new PaymentError('request_too_large',413);
    let body;try{body=JSON.parse(raw);}catch{throw new PaymentError('invalid_request');}
    if(!body||typeof body!=='object'||Array.isArray(body))throw new PaymentError('invalid_request');
    const action=new URL(req.url).pathname.split('/').at(-1);
    rejectGatewayOverrides(body);
    if(body.enrollment_payment_option!==undefined&&!['begin','complete'].includes(action))throw new PaymentError('invalid_request');
    const identity=await actor(req,action.startsWith('staff-')||action==='cancel-recurring'||action==='foundations-checkout');
    const input={token_hash:body.token?tokenHash(body.token):null,...identity};delete input.jwt;
    if(action==='foundations-checkout'){
     // Never accept a caller-supplied actor, route, price, consent or destination.
     if(Object.keys(body).length!==1||typeof body.activation_id!=='string'||
        !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(body.activation_id)){
      throw new PaymentError('invalid_request');
     }
     const mode=foundationsMode(env);
     sandboxRecipient(identity.actor_email);
     const token=newToken();
     const row=await rpc('foundations_checkout',{
      p_actor:identity.actor_id,p_activation:body.activation_id,p_mode:mode,p_token_hash:hash(token)
     });
     if(row?.activation_id!==body.activation_id||row.currency!=='CAD'||row.merchant_route!=='CA_NMI'||
        row.provider_mode!==mode)throw new PaymentError('plan_not_available',409);
     checkCadIssue({plan_code:row.plan_code,mode:'monthly',total_cents:row.amount_cents});
     return response({activation_id:row.activation_id,plan_code:row.plan_code,
      amount_cents:row.amount_cents,currency:row.currency,path:'/pay/'+token});
    }
    if(action==='summary')return response(await nmiSummary(input));
    if(action==='cancel-recurring')return response(await nmiEnrollment('cancel',{
     ...input,activation_id:body.activation_id,provider_mode:environmentMode,
    }));
    gatewayName(env);
    if(action.startsWith('staff-invoice-')){
     return response(await handleInvoiceAction(action,body,{env,fetcher,origin,identity,invoiceCommand,rpc,sandboxRecipient}));
    }
    if(action==='staff-nmi-reverse')return response(await reverseNmi(body,identity));
    if(action==='staff-list')return response(await rpc('staff_list_payment_requests',{p_contact:body.contact_id},identity.jwt));
    if(action==='staff-create'){
     if(env.get('RVA_PAYMENT_GATEWAY')!=='nmi')throw new PaymentError('provider_not_configured',503);
     if(Object.hasOwn(body,'recover_request_id')){
      // The locked portal can rotate an unused link. The service RPC checks
      // staff scope, NMI route, mode, payment status and pending attempts.
      const id=body.recover_request_id;
      if(Object.keys(body).length!==1||typeof id!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)){
       throw new PaymentError('invalid_request');
      }
      const token=newToken();
      await rpc('staff_recover_enrollment_payment_link',{
       p_request_id:id,p_actor:identity.actor_id,p_token_hash:hash(token),p_mode:paymentMode(env),
      });
      return response({url:origin+'/pay/'+token});
     }
     // The generic link RPC writes legacy routes. Only this enrollment RPC
     // resolves the approved catalog price and route for a verified staff actor.
     if(body.product!=='program_plan')throw new PaymentError('payments_unavailable',503);
     const {country,currency,activation_id,plan_code,description,total_cents,expires_at,internal_reference,schedule}=body;
     const plan=validatePlan({
      product:'program_plan',country,currency,plan_code,mode:body.plan,total_cents,schedule,expires_at,
      route:country==='CA'?'CA_NMI':'US_NMI',
     });
     const provider_mode=requireEnrollmentNmi(env,currency);
     if(provider_mode==='live'&&currency==='CAD'){foundationsMode(env);checkCadIssue(plan);}
     const token=newToken();
     await rpc('staff_create_enrollment_payment_request',{
      p_contact:body.contact_id,p_token_hash:hash(token),p_nonce:body.nonce,
      p_data:{
       actor_id:identity.actor_id,gateway:'nmi',provider_mode,activation_id,product:plan.product,plan_code,
       plan:plan.mode,country,currency,description,total_cents,expires_at,internal_reference,
       schedule:schedule.map(({amount_cents,due_at})=>({amount_cents,due_at})),
      },
     });
     return response({url:origin+'/pay/'+token});
    }
    if(action==='complete')return response(await handleNmiCheckout(action,input,body));
    if(action==='begin'||action==='refresh'){
     paymentMode(env);
     const summary=await nmiSummary(input);
     if(action==='refresh')return response(summary);
     return response(await handleNmiCheckout(action,input,body));
    }
    throw new PaymentError('invalid_request');
   }catch(e){return response({error:e instanceof PaymentError?e.code:'request_unavailable'},e instanceof PaymentError?e.status:503);}
  },
  async worker(){
   // Receipt delivery is independent of the dedicated NMI renewal worker.
   gatewayName(env);
   const mode=paymentMode(env);
   if(mode==='live')return deliverPaymentReceipt(env,{fetcher});
   const configuration=await command('configuration');
   if(!configuration.enabled||configuration.provider_mode!==mode)throw new PaymentError('payments_unavailable',503);
   let processed=0;
   for(const job of await command('receipts_claim')){
    try{
     const r=job.request,key=env.get('RESEND_API_KEY'),from=env.get('REVITALIZED_EMAIL_FROM');if(!key||!from)throw Error();
     if(!job.id||job.provider_mode!==mode||r.provider_mode!==mode)throw Error();
     sandboxRecipient(r.payer_email);
     // A reversal notice requires an explicit server-side outbox kind. Do
     // not infer it from a mutable request status or a staff submission.
     const kind=job.kind??(r.product==='webinar'?'webinar':r.product==='program_plan'?'enrollment':'receipt');
     if(!['receipt','invoice_paid','webinar','enrollment','membership','renewal','refund','void'].includes(kind))throw Error();
     await sendBillingEmail(fetcher,{key,from},'rva-payment-receipt-'+job.id,r.payer_email,
      {mode,kind,currency:r.currency,cents:job.amount_cents});
     await command('receipt_done',{id:job.id});processed++;
    }catch{await command('receipt_done',{id:job.id,error_code:'receipt_delivery_pending'});}
   }
   return{processed};
  }
 };
}
