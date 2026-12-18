import {gateway, gatewayName, rejectGatewayOverrides, requireEnrollmentNmi} from './payment-gateway.mjs';
import {giftCodeHash, requireGiftPreview} from './gift-common.mjs';
import {validNmiToken} from './nmi.mjs';
import {recordNmiOutcome} from './nmi-outcomes.mjs';
import {handleInvoiceAction} from './payment-invoices.mjs';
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
 const nmiCheckout=(action,data)=>rpc(data.gift_code_hash?'gift_card_checkout_command':'nmi_checkout_command',{p_action:action,p_data:data});
 const nmiEnrollment=(action,data)=>rpc('nmi_enrollment_recurring_command',{p_action:action,p_data:data});
 const invoiceCommand=(action,data)=>rpc('payment_invoice_command',{p_action:action,p_data:data});
 const sandboxRecipient=email=>checkSandboxRecipient(env,email);
 async function nmiSummary(input){
  const summary=await command('summary',input);
  if(!isNmiRoute(summary?.merchant_route))throw new PaymentError('payments_unavailable',503);
  if(summary.gift_card_eligible){
   try{requireGiftPreview(env);}catch{delete summary.gift_card_eligible;}
  }
  // The billing preview records external receipts outside the NMI ledger.
  // Resolve those once, after the normal token and identity checks.
  const invoiceDetails=summary.gift_card_invoice_details;
  delete summary.gift_card_invoice_details;
  if(invoiceDetails&&summary.gift_card_eligible&&summary.product==='custom'&&summary.merchant_route==='CA_NMI'){
   const details=await invoiceCommand('public_details',input);
   if(details)summary.paid_cents=Number(summary.paid_cents)+Number(details.external_paid_cents);
  }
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
  const quote=action==='gift-quote';
  const usingGift=quote||['gift_card_code','gift_card_applied_cents','gift_card_due_cents'].some(key=>Object.hasOwn(body,key));
  if(usingGift)requireGiftPreview(env);
  if(!quote&&body.consent!==true)throw new PaymentError('consent_required');
  if(!usingGift&&action==='complete'&&!validNmiToken(body.payment_token))throw new PaymentError('invalid_payment_method');
  const paymentOption=body.enrollment_payment_option;
  if(paymentOption!==undefined&&!['monthly','prepaid'].includes(paymentOption))throw new PaymentError('invalid_request');
  const checkoutInput={...input,provider_mode:mode,consent_version:'payments-v1',recurring_consent:body.recurring_consent===true};
  if(paymentOption!==undefined)checkoutInput.enrollment_payment_option=paymentOption;
  if(mode==='sandbox'&&body.invoice_amount_cents!==undefined){
   if(!Number.isInteger(body.invoice_amount_cents)||body.invoice_amount_cents<1||body.invoice_amount_cents>2_000_000_000){
    throw new PaymentError('invalid_request');
   }
   checkoutInput.invoice_amount_cents=body.invoice_amount_cents;
  }
  if(usingGift)checkoutInput.gift_code_hash=giftCodeHash(body.gift_card_code);
  const context=await nmiCheckout(quote?'gift-quote':'context',checkoutInput);
  const gift=usingGift?context.gift_card:null;
  // A deployment without the matching migration must never charge the gross amount.
  if(usingGift&&(!Number.isInteger(gift?.applied_cents)||gift.applied_cents<=0||
    !Number.isInteger(gift.due_cents)||gift.due_cents<0||
    gift.applied_cents+gift.due_cents!==context.amount_cents)){
   throw new PaymentError('gift_card_unavailable',503);
  }
  const covered=gift?.due_cents===0;
  const recurring=context.product==='program_plan'&&context.plan==='monthly';
  if(context.product==='program_plan'){
   if(!covered&&!quote)requireEnrollmentNmi(env,context.currency);
   if(recurring&&!quote&&!checkoutInput.recurring_consent)throw new PaymentError('consent_required');
  }
  const quotedOption=context.enrollment_payment_option;
  if((quotedOption==='prepaid'&&paymentOption!=='prepaid')||
     (paymentOption!==undefined&&(!recurring||context.currency!=='CAD'||quotedOption!==paymentOption))){
   throw new PaymentError('enrollment_payment_option_unavailable',409);
  }
  sandboxRecipient(context.payer_email);
  if(quote)return {gift_card:gift};
  const provider=covered?null:nmiProviderFactory(env,fetcher);
  const form=provider?.cardForm(context.currency);
  if(action==='begin'){
   return {...form,...(gift&&{gift_card:gift}),
    ...(quotedOption&&{enrollment_payment_option:quotedOption,initial_amount_cents:context.amount_cents})};
  }

  if(gift){
   if(body.gift_card_applied_cents!==gift.applied_cents||body.gift_card_due_cents!==gift.due_cents)throw new PaymentError('gift_card_changed',409);
   if(covered?body.payment_token!=null:!validNmiToken(body.payment_token))throw new PaymentError('invalid_payment_method');
   // Recheck the exact quoted obligation and credit under the database locks.
   checkoutInput.gift_applied_cents=gift.applied_cents;
   checkoutInput.gift_due_cents=gift.due_cents;
  }
  const {attempt,description,payer_email,country,region,enrollment_payment_option:claimedOption,gift_card:claimedGift}=await nmiCheckout('claim',checkoutInput);
  if(gift&&(claimedGift?.applied_cents!==gift.applied_cents||claimedGift.due_cents!==gift.due_cents||
    (covered?attempt!=null:attempt?.amount_cents!==gift.due_cents||attempt.currency!==context.currency||attempt.provider_mode!==mode))){
   throw new PaymentError('payment_processing',409);
  }
  if(covered)return {...await nmiSummary(input),payment_outcome:'succeeded'};
  if(quotedOption&&(claimedOption!==quotedOption||attempt.currency!==context.currency||attempt.amount_cents!==(gift?.due_cents??context.amount_cents))){
   throw new PaymentError('enrollment_payment_option_unavailable',409);
  }
  const outcome=await recordNmiOutcome(nmiCommand,attempt,()=>provider.sale({
   reference:attempt.reference,amountCents:attempt.amount_cents,currency:attempt.currency,
   paymentToken:body.payment_token,description,email:payer_email,billing:{country,state:region},saveCard:recurring,
  }));
  return {...await nmiSummary(input),payment_outcome:outcome.status};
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
    if(body.enrollment_payment_option!==undefined&&!['begin','complete','gift-quote'].includes(action))throw new PaymentError('invalid_request');
    const identity=await actor(req,action.startsWith('staff-')||action==='cancel-recurring');
    const input={token_hash:body.token?tokenHash(body.token):null,...identity};delete input.jwt;
    if(env.get('CONTEXT')==='deploy-preview')input.preview_origin=origin;
    if(action==='summary')return response(await nmiSummary(input));
    if(action==='cancel-recurring')return response(await nmiEnrollment('cancel',{
     ...input,activation_id:body.activation_id,provider_mode:environmentMode,
    }));
    gatewayName(env);
    if(action.startsWith('staff-invoice-')){
     return response(await handleInvoiceAction(action,body,{env,fetcher,origin,identity,invoiceCommand,sandboxRecipient}));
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
    if(action==='complete'||action==='gift-quote')return response(await handleNmiCheckout(action,input,body));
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
   let processed=0;
   for(const job of await command('receipts_claim')){
    try{
     const r=job.request,key=env.get('RESEND_API_KEY'),from=env.get('REVITALIZED_EMAIL_FROM');if(!key||!from)throw Error();
     sandboxRecipient(r.payer_email);
     const amount=(job.amount_cents/100).toFixed(2)+' '+r.currency;
     const text='ReVitalized Academy\n\nPayment received: '+amount+'\n'+r.description+'\nTransaction: '+job.transaction_id+
      (r.product==='webinar'?'\nYour webinar registration is confirmed.':'\nYour payment is recorded. Enrollment/account access follows the separate enrollment process.');
     const res=await fetcher('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':'rva-payment-receipt-'+job.id},body:JSON.stringify({from,to:[r.payer_email],subject:'Your ReVitalized Academy payment receipt',text}),signal:AbortSignal.timeout(10000)});
     if(!res.ok)throw Error();await command('receipt_done',{id:job.id});processed++;
    }catch{await command('receipt_done',{id:job.id,error_code:'receipt_delivery_pending'});}
   }
   return{processed};
  }
 };
}
