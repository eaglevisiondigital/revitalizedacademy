import {sendBillingEmail} from './billing-mail.mjs';
import {gateway, gatewayName, rejectGatewayOverrides, requireEnrollmentNmi} from './payment-gateway.mjs';
import {validNmiToken} from './nmi.mjs';
import {recordNmiOutcome} from './nmi-outcomes.mjs';
import {billingInvoiceTestMode, dispatchInvoiceReceipts, handleInvoiceAction} from './payment-invoices.mjs';
import {paymentEnvironment,paymentMode,paymentRpc,verifiedPaymentActor,sandboxRecipient as checkSandboxRecipient} from './payment-rpc.mjs';
import {PaymentError,hash,newToken,tokenHash,validatePlan} from './payment-domain.mjs';
const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex'}});
const isNmiRoute=route=>route==='CA_NMI'||route==='US_NMI';

export function paymentApp(env,{fetcher=fetch,nmiProviderFactory=gateway,prepareCheckout}={}){
 const {origin}=paymentEnvironment(env);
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
  if(summary.product!=='custom'||summary.merchant_route!=='CA_NMI')return summary;
  const details=await invoiceCommand('public_details',input);
  if(!details)return summary;
  const {external_paid_cents,...invoice}=details;
  return {...summary,paid_cents:Number(summary.paid_cents)+Number(external_paid_cents),invoice};
 }
 async function handleNmiCheckout(action,input,body){
  const mode=paymentMode(env);
  if(body.consent!==true)throw new PaymentError('consent_required');
  if(action==='complete'&&!validNmiToken(body.payment_token))throw new PaymentError('invalid_payment_method');
  const paymentOption=body.enrollment_payment_option;
  if(paymentOption!==undefined&&!['monthly','prepaid'].includes(paymentOption))throw new PaymentError('invalid_request');
  const checkoutInput={...input,provider_mode:mode,consent_version:'payments-v1',recurring_consent:body.recurring_consent===true};
  if(paymentOption!==undefined)checkoutInput.enrollment_payment_option=paymentOption;
  if(body.invoice_amount_cents!==undefined){
   if(!Number.isInteger(body.invoice_amount_cents)||body.invoice_amount_cents<1||body.invoice_amount_cents>2_000_000_000){
    throw new PaymentError('invalid_request');
   }
   checkoutInput.invoice_amount_cents=body.invoice_amount_cents;
  }
  const context=await nmiCheckout('context',checkoutInput);
  if(context.invoice_expected_amount!==undefined)billingInvoiceTestMode(env);
  const recurring=context.product==='program_plan'&&context.plan==='monthly';
  if(context.product==='program_plan'){
   requireEnrollmentNmi(env,context.currency);
   if(recurring&&!checkoutInput.recurring_consent)throw new PaymentError('consent_required');
  }
  const quotedOption=context.enrollment_payment_option;
  if((quotedOption==='prepaid'&&paymentOption!=='prepaid')||
     (paymentOption!==undefined&&(!recurring||context.currency!=='CAD'||quotedOption!==paymentOption))){
   throw new PaymentError('enrollment_payment_option_unavailable',409);
  }
  if(prepareCheckout&&recurring&&context.currency==='CAD'){
   checkoutInput.enrollment_initial_cents=body.enrollment_initial_cents;
   checkoutInput.enrollment_monthly_cents=body.enrollment_monthly_cents;
  }
  sandboxRecipient(context.payer_email);
  // The isolated billing preview can qualify a checkout before the RPC locks
  // an attempt. The provider is request-local and never reused for reversals.
  const provider=prepareCheckout&&context.currency==='CAD'
   ? await prepareCheckout({action,context,staffCheckout:body.staff_checkout===true,
      summary:()=>nmiSummary(input),invoiceAmount:body.invoice_amount_cents,checkoutInput,rpc})
   : nmiProviderFactory(env,fetcher);
  const form=provider.cardForm(context.currency);
  if(action==='begin'){
   if(context.invoice_expected_amount!==undefined)return {...form,invoice_amount_cents:context.invoice_expected_amount};
   return quotedOption?{...form,enrollment_payment_option:quotedOption,initial_amount_cents:context.amount_cents}:form;
  }

  const {attempt,description,payer_email,country,region,enrollment_payment_option:claimedOption}=
   await (provider.claimCheckout?provider.claimCheckout():nmiCheckout('claim',checkoutInput));
  if(quotedOption&&(claimedOption!==quotedOption||attempt.currency!==context.currency||attempt.amount_cents!==context.amount_cents)){
   throw new PaymentError('enrollment_payment_option_unavailable',409);
  }
  const outcome=await recordNmiOutcome(nmiCommand,attempt,()=>{
   if(form.testCaptureReady===true&&(attempt.provider_mode!=='sandbox'||attempt.purpose!=='sale'||
      attempt.original_transaction_id||attempt.amount_cents!==context.amount_cents||attempt.currency!==context.currency)){
    throw new PaymentError('provider_response_uncertain',503);
   }
   return provider.sale({
    reference:attempt.reference,amountCents:attempt.amount_cents,currency:attempt.currency,
    paymentToken:body.payment_token,description,email:payer_email,billing:{country,state:region},saveCard:recurring,
   });
  });
  if(!provider.deferReceipt&&context.invoice_expected_amount!==undefined&&outcome.status==='succeeded'){
   await dispatchInvoiceReceipts(env,fetcher).catch(()=>{});
  }
  return {...await nmiSummary(input),payment_outcome:outcome.status};
 }
 async function reverseNmi(body,identity){
  const mode=paymentMode(env),purpose=body.purpose;
  if(!['refund','void'].includes(purpose)||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(body.attempt_id||''))throw new PaymentError('invalid_request');
  const reason=typeof body.reason==='string'?body.reason.trim():'';
  const reasonLength=[...reason].length;
  if(reasonLength<3||reasonLength>240||/\p{Cc}/u.test(reason))throw new PaymentError('invalid_reversal_reason');
  const input={actor_id:identity.actor_id,attempt_id:body.attempt_id,purpose,reason,provider_mode:mode};
  const context=await nmiCommand('reversal_context',input);
  sandboxRecipient(context.payer_email);
  const provider=nmiProviderFactory(env,fetcher);
  provider.assertReversalAvailable?.();
  const attempt=await nmiCommand('reversal_claim',input);
  const outcome=await recordNmiOutcome(nmiCommand,attempt,()=>provider[purpose]({
   reference:attempt.reference,transactionId:attempt.original_transaction_id,
   amountCents:attempt.amount_cents,currency:attempt.currency,
  }));
  return {status:outcome.status,reason_category:outcome.status==='failed'?(outcome.reversal_reason_category||'declined'):null};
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
    const staffCheckout=body.staff_checkout===true;
    if(staffCheckout && !['summary','refresh','begin','complete'].includes(action))throw new PaymentError('invalid_request');
    const identity=await verifiedPaymentActor(env,req,fetcher,staffCheckout||action.startsWith('staff-')||action==='cancel-recurring');
    let input={token_hash:body.token?tokenHash(body.token):null,...identity};delete input.jwt;
    if(staffCheckout){
     billingInvoiceTestMode(env);
     const access=await invoiceCommand('staff_checkout_access',{actor_id:identity.actor_id,checkout_hash:input.token_hash});
     if(!/^[a-f0-9]{64}$/.test(access?.token_hash||''))throw new PaymentError('link_unavailable',403);
     // Keep the staff identity separate from the payer. Never return the private token.
     input={token_hash:access.token_hash};
    }
    if(action==='summary')return response(await nmiSummary(input));
    if(action==='cancel-recurring')return response(await nmiEnrollment('cancel',{
     ...input,activation_id:body.activation_id,provider_mode:environmentMode,
    }));
    gatewayName(env);
    if(action.startsWith('staff-invoice-')){
     return response(await handleInvoiceAction(action,body,{env,fetcher,identity,invoiceCommand,nmiProviderFactory}));
    }
    if(action==='staff-nmi-reverse')return response(await reverseNmi(body,identity));
    if(action==='staff-list')return response(await rpc('staff_list_payment_requests',{p_contact:body.contact_id},identity.jwt));
    if(action==='staff-checkout-safety'){
     // Reuse the contact-scoped authorization check. No link, payment or email is created.
     await rpc('staff_list_payment_requests',{p_contact:body.contact_id},identity.jwt);
     if(env.get('RVA_PAYMENT_GATEWAY')!=='nmi')throw new PaymentError('payments_unavailable',503);
     const mode=requireEnrollmentNmi(env,body.currency);
     const configuration=await command('configuration');
     if(configuration?.enabled!==true||configuration.provider_mode!==mode){
      throw new PaymentError('payments_unavailable',503);
     }
     return response({checkout:mode==='sandbox'?'test':'live'});
    }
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
     if(prepareCheckout&&currency==='CAD'&&plan.plan_code==='holistic_foundations_3_month'&&
        (plan.mode!=='monthly'||plan.total_cents!==9900))throw new PaymentError('plan_not_available',409);
     const provider_mode=requireEnrollmentNmi(env,currency);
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
   const configuration=await command('configuration');
   if(!configuration.enabled||configuration.provider_mode!==mode)throw new PaymentError('payments_unavailable',503);
   if(env.get('CONTEXT')==='deploy-preview')return dispatchInvoiceReceipts(env,fetcher);
   let processed=0;
   for(const job of await command('receipts_claim')){
    try{
     const r=job.request,key=env.get('RESEND_API_KEY'),from=env.get('REVITALIZED_EMAIL_FROM');if(!key||!from)throw Error();
     sandboxRecipient(r.payer_email);
     await sendBillingEmail(fetcher,{key,from},'rva-payment-receipt-'+job.id,r.payer_email,{
       kind:r.product==='webinar'?'webinar':r.product==='program_plan'?'enrollment':'receipt',
       mode, cents:job.amount_cents, currency:r.currency, description:r.description,
     });
     await command('receipt_done',{id:job.id});processed++;
    }catch{await command('receipt_done',{id:job.id,error_code:'receipt_delivery_pending'});}
   }
   return{processed};
  }
 };
}
