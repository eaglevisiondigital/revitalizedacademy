import {enrollmentGateway, gateway, gatewayName, requireEnrollmentNmi} from './payment-gateway.mjs';
import {validNmiToken} from './nmi.mjs';
import {recordNmiOutcome} from './nmi-outcomes.mjs';
import {handleInvoiceAction} from './payment-invoices.mjs';
import {enrollmentDelivery} from './payment-enrollment-delivery.mjs';
import {paymentEnvironment,paymentMode,paymentRpc,sandboxRecipient as checkSandboxRecipient} from './payment-rpc.mjs';
import {PaymentError,hash,isUuid,newToken,tokenHash,validatePlan,verifySignature,transactionMetadata,nextMonth} from './payment-domain.mjs';
const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex'}});
const authorizeProvider=(env,fetcher)=>gateway(env,fetcher,'authorize_net');
const nmiProvider=(env,fetcher)=>gateway(env,fetcher,'nmi');
const isNmiRoute=route=>route==='CA_NMI'||route==='US_NMI';

export function paymentApp(env,{fetcher=fetch,providerFactory=authorizeProvider,nmiProviderFactory=nmiProvider,clientIp}={}){
 const {origin,url}=paymentEnvironment(env);
 const environmentMode=origin==='https://revitalizedacademy.com'?'live':'sandbox';
 const rpc=paymentRpc(env,fetcher);
 const command=(action,data={})=>rpc('payment_service_command',{p_action:action,p_data:data});
 const nmiCommand=(action,data)=>rpc('nmi_payment_command',{p_action:action,p_data:data});
 const nmiCheckout=(action,data)=>rpc('nmi_checkout_command',{p_action:action,p_data:data});
 const nmiEnrollment=(action,data)=>rpc('nmi_enrollment_recurring_command',{p_action:action,p_data:data});
 const invoiceCommand=(action,data)=>rpc('payment_invoice_command',{p_action:action,p_data:data});
 const sandboxRecipient=email=>checkSandboxRecipient(env,email);
 async function actor(req,required=false){
  const auth=req.headers.get('authorization');if(!auth){if(required)throw new PaymentError('sign_in_required',401);return{};}
  if(!auth.startsWith('Bearer '))throw new PaymentError('invalid_session',401);
  const jwt=auth.slice(7),key=env.get('RVA_PAYMENTS_SUPABASE_ANON_KEY');
  const res=await fetcher(url+'/auth/v1/user',{headers:{apikey:key,Authorization:auth},signal:AbortSignal.timeout(10000)});
  if(!res.ok)throw new PaymentError('invalid_session',401);const user=await res.json();
  if(!user.id||!user.email_confirmed_at)throw new PaymentError('verified_sign_in_required',403);
  return{jwt,actor_id:user.id,actor_email:user.email};
 }
 async function configured(selected='authorize_net'){
  const mode=paymentMode(env);
  if(selected==='nmi')return {provider_mode:mode};
  const c=await command('configuration');
  if(!c.enabled||!c.canadian_currency_verified||c.provider_mode!==mode)throw new PaymentError('payments_unavailable',503);
  return c;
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
  const recurring=context.product==='program_plan'&&context.plan==='monthly';
  if(context.product==='program_plan'||context.product==='catalog_item'){
   requireEnrollmentNmi(env,context.currency);
   if(recurring&&!checkoutInput.recurring_consent)throw new PaymentError('consent_required');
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

  const {attempt,description,payer_email,country,region,enrollment_payment_option:claimedOption}=await nmiCheckout('claim',checkoutInput);
  if(quotedOption&&(claimedOption!==quotedOption||attempt.currency!==context.currency||attempt.amount_cents!==context.amount_cents)){
   throw new PaymentError('enrollment_payment_option_unavailable',409);
  }
  const outcome=await recordNmiOutcome(nmiCommand,attempt,()=>provider.sale({
   reference:attempt.reference,amountCents:attempt.amount_cents,currency:attempt.currency,
   paymentToken:body.payment_token,description,email:payer_email,billing:{country,state:region},saveCard:recurring,
  }));
  return {...await command('summary',input),payment_outcome:outcome.status};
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
 async function storeProfile(requestId,transactionId){
  const r=await command('profile_claim',{request_id:requestId});if(!r)return;
  const ids=await providerFactory(env,fetcher).profileFromTransaction(r,transactionId);
  if(!/^\d+$/.test(ids.customer_profile_id)||!/^\d+$/.test(ids.payment_profile_id))throw new PaymentError('profile_requires_review',409);
  await command('profile_saved',{request_id:r.id,...ids});
 }
 async function reconcile(p,id){
  let tx=transactionMetadata(await p.details(id),p.mode);
  if(tx.provider_currency&&tx.provider_currency!=='CAD')throw new PaymentError('provider_currency_mismatch',409);
  if(tx.original_transaction_id&&tx.status==='refunded'){
   const original=transactionMetadata(await p.details(tx.original_transaction_id),p.mode);
   if(tx.amount_cents!==original.amount_cents)throw new PaymentError('partial_refund_requires_review',409);
   tx={...original,status:'refunded'};
  }
  const result=await command('reconcile',tx);
  if(result.profile_required)await storeProfile(result.request_id,tx.provider_transaction_id);
  return result;
 }
 async function setupRecurring(r,schedule){
  if(r.plan!=='monthly')return;
  const claimed=await command('subscription_claim',{request_id:r.id});if(!claimed)return;
  const first=schedule[0];if(!first)throw new PaymentError('schedule_requires_review',409);
  const id=await providerFactory(env,fetcher).subscription(claimed,first.due_at,['paid','settled'].includes(first.status));
  const firstPaid=['paid','settled'].includes(first.status);
  await command('subscription_saved',{request_id:r.id,subscription_id:id,first_number:firstPaid?2:1,start_at:firstPaid?nextMonth(first.due_at):first.due_at});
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
    if(body.enrollment_payment_option!==undefined&&!['begin','complete'].includes(action))throw new PaymentError('invalid_request');
    const deliveryAction = action === 'staff-enrollment-send' || action === 'enrollment-deliveries';
    const identity=await actor(req,action.startsWith('staff-')||action==='cancel-recurring'||action==='item-start'||deliveryAction);
    const input={token_hash:body.token?tokenHash(body.token):null,...identity};delete input.jwt;
    if(env.get('CONTEXT')==='deploy-preview')input.preview_origin=env.get('DEPLOY_PRIME_URL');
    if(deliveryAction) return response(await enrollmentDelivery(action,body,{env,origin,identity,rpc}));
    if(action==='summary')return response(await command('summary',input));
    if(action==='cancel-recurring')return response(await nmiEnrollment('cancel',{
     ...input,activation_id:body.activation_id,provider_mode:environmentMode,
    }));
    if(action.startsWith('staff-invoice-')){
     const selected=gatewayName(env);
     return response(await handleInvoiceAction(action,body,{env,fetcher,origin,identity,invoiceCommand,sandboxRecipient,
      configured:(provider=selected)=>configured(provider),gatewayName:selected,nmiProviderFactory}));
    }
    if(action==='staff-nmi-reverse')return response(await reverseNmi(body,identity));
    if(action==='staff-list')return response(await rpc('staff_list_payment_requests',{p_contact:body.contact_id},identity.jwt));
    if(action==='item-start'){
     if(environmentMode!=='sandbox')throw new PaymentError('payments_unavailable',503);
     if(!isUuid(body.item_id)||!isUuid(body.nonce))throw new PaymentError('invalid_request');
     const mode=paymentMode(env),token=newToken();
     sandboxRecipient(identity.actor_email);
     const {items}=await rpc('selfserve_catalog',{},identity.jwt);
     const item=items.find(candidate=>candidate.id===body.item_id.toLowerCase());
     if(!item)throw new PaymentError('item_not_available',404);
     requireEnrollmentNmi(env,item.currency);
     await rpc('start_catalog_item_checkout',{
      p_item_id:item.id,p_nonce:body.nonce,p_token_hash:hash(token),p_actor:identity.actor_id,
      p_provider_mode:mode,p_currency:item.currency,p_amount_cents:item.amount_cents,
     });
     return response({url:origin+'/pay/'+token});
    }
    if(action==='staff-create'){
     const spec=validatePlan({...body,route:body.merchant_route,mode:body.plan});
     if(spec.product==='catalog_item'&&environmentMode!=='sandbox')throw new PaymentError('payments_unavailable',503);
     const token=newToken();
     const args={p_contact:body.contact_id,p_data:{...spec,plan:spec.mode},p_token_hash:hash(token),p_nonce:body.nonce};
     if(spec.product==='catalog_item'||(spec.product==='program_plan'&&enrollmentGateway(env)==='nmi')){
      const provider_mode=requireEnrollmentNmi(env,spec.currency);
      await rpc('staff_create_enrollment_payment_request',{
       ...args,p_data:{...args.p_data,actor_id:identity.actor_id,gateway:'nmi',provider_mode},
      });
     }else{
      await rpc('staff_create_payment_request',args,identity.jwt);
     }
     return response({url:origin+'/pay/'+token});
    }
    if(action==='complete')return response(await handleNmiCheckout(action,input,body));
    if(action==='begin'||action==='refresh'){
     const summary=await command('summary',input);
     if(isNmiRoute(summary.merchant_route)){
      if(action==='refresh')return response(summary);
      return response(await handleNmiCheckout(action,input,body));
     }
     if(body.enrollment_payment_option!==undefined)throw new PaymentError('enrollment_payment_option_unavailable',409);
    }
    await configured();const p=providerFactory(env,fetcher);
    if(action==='webinar-start'){
     const token=newToken(),now=new Date().toISOString();
     sandboxRecipient(body.email);
     if(identity.actor_email&&identity.actor_email.toLowerCase()!==String(body.email).toLowerCase())throw new PaymentError('account_email_mismatch',403);
     await command('webinar_start',{first_name:body.first_name,last_name:body.last_name,email:body.email,nonce:body.nonce,token_hash:hash(token),ip_hash:clientIp?hash(clientIp):null,product:'webinar',description:'ReVitalized Roadmap to a Healthy You Webinar',country:body.country,currency:'CAD',merchant_route:'CA_AUTHORIZE_NET',plan:'one_time',total_cents:5000,schedule:[{amount_cents:5000,due_at:now}],payer_email:body.email});
     return response({url:origin+'/pay/'+token});
    }
    if(action==='begin'){
     sandboxRecipient((await command('poll',input)).request.payer_email);
     const ctx=await command('begin',{...input,consent_version:body.consent===true?'payments-v1':null});
     if(ctx.profile_only){
      let r=ctx.request;
      if(!r.customer_profile_id){const claimed=await command('profile_claim',{request_id:r.id});if(!claimed)throw new PaymentError('profile_requires_review',409);
       const id=await p.newProfile(r);await command('profile_saved',{request_id:r.id,customer_profile_id:id});r={...r,customer_profile_id:id};}
      return response(await p.cardForm(r,origin,body.token));
     }
     try{const form=await p.hosted(ctx,origin,body.token);await command('attempt_state',{attempt_id:ctx.attempt.id,status:'pending'});return response(form);}
     catch(e){await command('attempt_state',{attempt_id:ctx.attempt.id,status:'review'});throw e;}
    }
    if(action==='refresh'){
     let ctx=await command('poll',input);
     const refs=new Set(ctx.attempts.filter(a=>['processing','pending','review'].includes(a.status)).map(a=>a.reference));
     if(refs.size){for(const candidate of await p.unsettled())if(refs.has(candidate.invoiceNumber))await reconcile(p,String(candidate.transId));}
     for(const a of ctx.attempts)if(a.provider_transaction_id)await reconcile(p,a.provider_transaction_id);
     ctx=await command('poll',input);
     if(ctx.request.customer_profile_id&&ctx.request.recurring_state==='profile_ready'&&!ctx.request.payment_profile_id){
      const ids=await p.profileDetails(ctx.request.customer_profile_id);if(ids.length!==1)throw new PaymentError('profile_requires_review',409);
      await command('profile_saved',{request_id:ctx.request.id,customer_profile_id:ctx.request.customer_profile_id,payment_profile_id:ids[0]});
     }
     ctx=await command('poll',input);const summary=await command('summary',input);await setupRecurring(ctx.request,summary.schedule);
     return response(await command('summary',input));
    }
    if(action==='update-card'){
     const r=await command('card_context',input);if(!r.customer_profile_id)throw new PaymentError('profile_requires_review',409);
     sandboxRecipient(r.payer_email);
     return response(await p.cardForm(r,origin,body.token));
    }
    throw new PaymentError('invalid_request');
   }catch(e){return response({error:e instanceof PaymentError?e.code:'request_unavailable'},e instanceof PaymentError?e.status:503);}
  },
  async webhook(req){
   try{
    if(req.method!=='POST')return response({},405);
    const raw=await req.text();if(raw.length>32000)return response({},413);
    const mode=env.get('RVA_PAYMENTS_MODE'),signatureKey=env.get(mode==='sandbox'?'RVA_CA_ANET_SANDBOX_SIGNATURE_KEY':'RVA_CA_ANET_LIVE_SIGNATURE_KEY');
    if(!verifySignature(raw,req.headers.get('x-anet-signature'),signatureKey))return response({},401);
    await configured();const event=JSON.parse(raw);
    const allowed=['net.authorize.payment.authcapture.created','net.authorize.payment.authorization.created','net.authorize.payment.capture.created','net.authorize.payment.priorAuthCapture.created','net.authorize.payment.refund.created','net.authorize.payment.void.created','net.authorize.customer.subscription.failed','net.authorize.customer.subscription.suspended','net.authorize.customer.subscription.terminated'];
    if(!allowed.includes(event.eventType))return response({received:true});
    if(!/^[A-Za-z0-9-]{1,100}$/.test(event.notificationId||'')||!/^\d+$/.test(String(event.payload?.id||'')))return response({},400);
    await command('inbox',{notification_id:event.notificationId,event_type:event.eventType,entity_id:String(event.payload.id)});
    return response({received:true});
   }catch{return response({error:'webhook_not_accepted'},503);}
  },
  async worker(){
   await configured();const p=providerFactory(env,fetcher);let processed=0;
   for(const e of await command('inbox_claim')){
    try{if(e.event_type.includes('.subscription.'))await command('subscription_state',{subscription_id:e.entity_id});else await reconcile(p,e.entity_id);
     await command('inbox_done',{notification_id:e.notification_id});processed++;
    }catch{await command('inbox_done',{notification_id:e.notification_id,error_code:'provider_reconciliation_required'});}
    return {processed};
   }
   const ready=await command('recurring_ready');if(ready){await setupRecurring(ready.request,ready.summary.schedule);return {processed};}
   const due=await command('due_claim');
   if(due){try{sandboxRecipient(due.request.payer_email);await reconcile(p,await p.charge(due));}catch{await command('attempt_state',{attempt_id:due.attempt.id,status:'review'});}return {processed};}
   const transaction=await command('transaction_due');
   if(transaction){await reconcile(p,transaction.transaction_id);return {processed};}
   for(const job of await command('receipts_claim')){
    try{
     const r=job.request,key=env.get('RESEND_API_KEY'),from=env.get('REVITALIZED_EMAIL_FROM');if(!key||!from)throw Error();
     sandboxRecipient(r.payer_email);
     const amount=(job.amount_cents/100).toFixed(2)+' '+r.currency;
     const text='ReVitalized Academy\n\nPayment received: '+amount+'\n'+r.description+'\nTransaction: '+job.transaction_id+
      (r.product==='webinar'?'\nYour webinar registration is confirmed.':'\nYour payment is recorded. Enrollment/account access follows the separate enrollment process.');
     const res=await fetcher('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':'rva-payment-receipt-'+job.id},body:JSON.stringify({from,to:[r.payer_email],subject:'Your ReVitalized Academy payment receipt',text}),signal:AbortSignal.timeout(10000)});
     if(!res.ok)throw Error();await command('receipt_done',{id:job.id});
    }catch{await command('receipt_done',{id:job.id,error_code:'receipt_delivery_pending'});}
   }
   return{processed};
  }
 };
}
