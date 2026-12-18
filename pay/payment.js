(()=>{'use strict';
 const $=id=>document.getElementById(id),path=location.pathname.split('/').filter(Boolean),token=path[1];
 const client=window.supabase?.createClient(window.RVA_PUBLIC_CONFIG.supabaseUrl,window.RVA_PUBLIC_CONFIG.supabaseKey);
 const money=(n,currency)=>'$'+(Number(n)/100).toFixed(2)+' '+currency;
 const nmiRequest=r=>(r?.merchant_route==='CA_NMI'&&r.currency==='CAD')||
  (r?.merchant_route==='US_NMI'&&r.currency==='USD');
 const billingInterval=r=>{
  // Older enrollment summaries omitted the interval. Keep the three verified
  // multi-month charges distinct from the legacy 89/month commitment.
  if(r.product==='program_plan'&&r.plan==='monthly'&&['CAD','USD'].includes(r.currency)&&
     (r.billing_interval_months==null||r.billing_interval_months===1)){
   return ({26700:3,47400:6,82800:12})[r.monthly_amount_cents]??1;
  }
  return r.billing_interval_months||1;
 };
 const billingFrequency=r=>billingInterval(r)===1?'each month':'every '+billingInterval(r)+' months';
 function planPrice(r){
  const cents=r.monthly_amount_cents??r.contract_total_cents;
  if(r.product!=='program_plan')return money(cents,r.currency);
  // For enrollment, monthly_amount_cents holds the full billing-period charge.
  const price=r.currency+' '+(cents/100).toFixed(2);
  if(r.plan==='monthly')return price+(billingInterval(r)===1?'/month':' per '+billingInterval(r)+' months');
  if(r.plan==='one_time'&&Number.isSafeInteger(r.coverage_months)&&r.coverage_months>0){
   return price+' for '+r.coverage_months+(r.coverage_months===1?' month':' months');
  }
  return price;
 }
 const monthlyEnrollment=r=>r?.product==='program_plan'&&r.plan==='monthly'&&nmiRequest(r);
 let busy=false,disposeCard,cardRun=0,current,selectedOption,checkoutOption;
 let useLinkOnly=false;
 const optionFieldset=$('payment-enrollment-options');
 const monthlyOption=$('payment-option-monthly');
 const prepaidOption=$('payment-option-prepaid');
 const giftPanel=$('payment-gift'),giftInput=$('payment-gift-code');
 const giftPreview=window.RVA_ENV?.giftCheckoutPreview===true;
 let gift,amountDue;
 const giftErrors={
  gift_card_invalid:'Check the gift card code. It may be invalid, voided or already used.',
  gift_card_currency:'The gift card currency must match the currency of this payment.',
  gift_card_in_use:'This gift card is in use. Check the other payment before trying again.',
  gift_card_already_applied:'This gift card has already been applied. Check payment status.',
  gift_card_changed:'The gift card balance or amount due changed. Apply the code again to review the new amounts.',
  gift_card_unavailable:'Gift cards are unavailable for this payment.',
  invoice_amount_changed:'Your invoice balance changed. Check payment status to review the updated amount.',
 };
 const signIn='Sign in to your verified member account and return to this payment link.';
 const messages={link_unavailable:'This payment link is unavailable. Contact ReVitalized Academy for help.',payments_unavailable:'Checkout is not available yet. Please contact ReVitalized Academy.',country_route_unavailable:'Checkout is unavailable for this payment market and currency.',payment_processing:'Your payment is being checked. Please do not pay again. Use Check Payment Status or contact support.',existing_request_requires_recovery:'Please use your existing payment link or contact ReVitalized Academy for help.',sign_in_required:signIn,verified_sign_in_required:signIn,consent_required:'Review and authorize the payment terms to continue.',enrollment_payment_option_unavailable:'Use Check Payment Status to review the current payment terms or contact support.',nothing_due:'There is no payment due on this link.'};
 const recurringStates={
  not_started:'Automatic payments begin after the first payment.',
  subscription_processing:'Automatic payments are being set up.',
  active:'Automatic monthly payments are active.',
  attention:'Automatic payments require review. Contact ReVitalized Academy for help.',
  payment_method_required:'Your payment was declined. Use another card for the amount due.',
  cancelled:'Automatic payments stopped. The terms of your signed agreement still apply.',
 };
 function status(t){$('payment-status').textContent=t;}
 function closeCard(){cardRun++;disposeCard?.();disposeCard=undefined;$('payment-card-entry').hidden=true;}
 async function api(action,data={},linkOnly=useLinkOnly){
  // The TEST billing bridge compares the displayed invoice amount with the locked installment.
  if(giftPreview&&current?.provider_mode==='sandbox'&&current.product==='custom'&&
     ['gift-quote','begin','complete'].includes(action)){
   data={...data,invoice_amount_cents:amountDue};
  }
  const session=client&&!linkOnly?(await client.auth.getSession()).data.session:null;
  const res=await fetch('/api/payments/'+action,{method:'POST',headers:{'Content-Type':'application/json',...(session?{Authorization:'Bearer '+session.access_token}:{})},body:JSON.stringify({token,...data}),cache:'no-store'});
  const j=await res.json();
  if(!res.ok){
   const message=giftErrors[j.error]||messages[j.error]||'We could not complete this step. Please contact ReVitalized Academy before retrying a payment.';
   throw Object.assign(Error(message),{code:j.error});
  }
  if(['summary','refresh','complete'].includes(action)&&(!nmiRequest(j)||(giftPreview&&j.provider_mode!=='sandbox'))){
   closeCard();
   current=null;
   $('payment-details').hidden=true;
   throw Error(messages.country_route_unavailable);
  }
  return j;
 }
 async function loadLink(action,option){
  // Never leave a mounted entry form usable during a failed revalidation.
  closeCard();
  current=null;
  gift=null;
  giftInput.value='';
  $('payment-details').hidden=true;
  // Resolve emailed invoice links by their token, independently of the browser session.
  let summary;
  try{summary=await api('summary',{},true);}
  catch(error){
   // Some TEST enrollment links require their signed-in payer before the summary is available.
   if(!giftPreview||!client||!['link_unavailable','verified_sign_in_required'].includes(error.code)||
      !(await client.auth.getSession()).data.session)throw error;
   summary=await api('summary',{},false);
  }
  useLinkOnly=summary.product==='custom'&&summary.plan==='one_time'&&nmiRequest(summary);
  if(useLinkOnly||monthlyEnrollment(summary)){
   render(summary,option);
   return;
  }
  render(await api(action),option);
 }
 function enrollmentOptions(request){
  if(!monthlyEnrollment(request)||request.currency!=='CAD'||request.merchant_route!=='CA_NMI')return;
  const options=request.enrollment_payment_options;
  if(options?.monthly&&options.prepaid&&options.monthly.initial_amount_cents===request.monthly_amount_cents&&
     options.prepaid.initial_amount_cents===request.minimum_contract_amount_cents&&
     options.monthly.prepaid_months===1&&options.prepaid.prepaid_months===3&&
     request.minimum_commitment_months===3&&request.minimum_contract_amount_cents===3*request.monthly_amount_cents)return options;
 }
 function renderEnrollmentTerms(r,enabled,due,prepaid){
  const terms=$('payment-enrollment-terms'),price=n=>money(n,r.currency);
  terms.hidden=!enabled;
  terms.textContent='';
  $('payment-consent-text').textContent=enabled?
    'I authorize the payment due now of '+price(due?.amount_cents??r.monthly_amount_cents)+'.':
    'I authorize the displayed payment and, where applicable, the recurring or installment schedule using my securely stored payment method.';
  if(!enabled)return;
  const months=r.minimum_commitment_months,total=r.minimum_contract_amount_cents;
  if(billingInterval(r)>1){
   terms.append('The '+price(r.monthly_amount_cents)+' payment covers '+billingInterval(r)+' months. ');
  }else if(months>1&&total>0){
   terms.append(prepaid?
    'The '+price(total)+' payment at signup covers the first '+months+' months. ':
    'Your initial commitment is '+months+' monthly payments totaling '+price(total)+'. ');
  }
  if(billingInterval(r)===1&&r.post_commitment_behavior==='continues_month_to_month'){
   terms.append('After the initial term, billing continues monthly without a new minimum commitment. ');
  }
  const agreement=document.createElement('a');
  agreement.href='/member/#agreements';
  agreement.textContent='Review your signed agreement for cancellation terms.';
  terms.append(agreement);
  $('payment-recurring-consent-text').textContent=
    'I authorize ReVitalized Academy to store my payment method securely with its payment processor and charge '+price(r.monthly_amount_cents)+' '+billingFrequency(r)+
    (prepaid&&due?.number===1?' after the first '+months+' months are covered':'')+' under my signed agreement.';
 }
 function giftFeedback(text,error=false){
  const note=$('payment-gift-feedback');
  note.textContent=text;
  note.classList.toggle('is-error',error);
  giftInput.setAttribute('aria-invalid',String(error));
 }
 function validGift(value){
  return Number.isSafeInteger(value?.applied_cents)&&value.applied_cents>0&&
   Number.isSafeInteger(value.due_cents)&&value.due_cents>=0&&
   Number.isSafeInteger(value.balance_after_cents)&&value.balance_after_cents>=0;
 }
 function renderGift(r,due,prepaid){
  const price=n=>money(n,r.currency);
  const receipt=$('payment-gift-receipt');
  const enabled=giftPreview&&r.provider_mode==='sandbox';
  const paid=enabled&&validGift(r.gift_card)?r.gift_card:null;
  receipt.hidden=!paid;
  receipt.textContent=paid?(due?'Previous payment · ':'')+'You used '+price(paid.applied_cents)+' from your gift card. The remaining balance is '+price(paid.balance_after_cents)+'.':'';
  if(paid&&paid.due_cents===0&&monthlyEnrollment(r)&&r.recurring_state==='payment_method_required'){
   $('payment-recurring').textContent=due?'Please pay the installment due now.':'Your gift card covered this payment. Return to pay the next installment when it is due.';
  }
  amountDue=due?.amount_cents;
  giftPanel.hidden=!enabled||r.gift_card_eligible!==true||!(amountDue>0)||$('payment-begin').hidden;
  giftInput.value='';
  $('payment-gift-entry').hidden=Boolean(gift);
  $('payment-gift-breakdown').hidden=!gift;
  $('payment-gift-remove').hidden=!gift;
  const covered=gift?.due_cents===0;
  $('payment-card-privacy').hidden=covered;
  $('payment-begin').textContent=covered?'Pay with Gift Card':'Continue to Secure Card Entry';
  giftFeedback('');
  if(!gift)return;
  $('payment-gift-applied').textContent=price(gift.applied_cents);
  $('payment-gift-due').textContent=price(gift.due_cents);
  $('payment-gift-after').textContent=price(gift.balance_after_cents);
  if(covered)giftFeedback('No card payment needed.');
  $('payment-consent-text').textContent='I authorize '+price(gift.applied_cents)+' from my gift card'+
   (covered?'':' and '+price(gift.due_cents)+' from my payment card')+' for this payment.';
  if(covered&&monthlyEnrollment(r)){
   $('payment-recurring').textContent='No payment card will be saved today.';
   $('payment-recurring-consent-text').textContent='I understand I owe '+price(r.monthly_amount_cents)+' '+billingFrequency(r)+
    (prepaid?' after the prepaid term':'')+' under my signed agreement. I will need to pay when the next installment is due.';
  }
 }
 function render(r,choice,quote=null){
  closeCard();
  current=r;
  gift=quote;
  const enrollmentMonthly=monthlyEnrollment(r);
  const options=enrollmentOptions(r);
  selectedOption=options?(r.enrollment_payment_option_locked?r.enrollment_payment_option:choice??r.enrollment_payment_option) : undefined;
  if(options&&!Object.hasOwn(options,selectedOption))selectedOption='monthly';
  const prepaid=selectedOption==='prepaid';
  $('consent').checked=false;
  $('recurring-consent').checked=false;
  $('payment-details').hidden=false;$('payment-description').textContent=r.description;$('payment-date').textContent=r.event_date_label||'';$('payment-name').textContent=r.payer_name;
  const price=n=>money(n,r.currency);
  const paid=Number(r.paid_cents),remaining=r.contract_total_cents===null?null:Math.max(0,r.contract_total_cents-paid);
  const first=r.schedule.find(i=>i.number===1);
  const paymentDue=i=>['pending','failed','past_due'].includes(i.status);
  const canChoose=Boolean(options&&!r.enrollment_payment_option_locked&&first&&paymentDue(first));
  const previewAmount=canChoose?options[selectedOption].initial_amount_cents:first?.amount_cents;
  const schedule=canChoose?r.schedule.map(i=>i===first?{...i,amount_cents:previewAmount}:i):r.schedule;
  const scheduledCents=Number(r.scheduled_cents)+(canChoose?previewAmount-first.amount_cents:0);
  const due=schedule.find(i=>paymentDue(i)&&new Date(i.due_at)<=new Date());
  checkoutOption=due?.number===1?selectedOption:undefined;
  const values=[['Payment Plan',prepaid?'First three months prepaid, then monthly':r.plan==='monthly'?(billingInterval(r)===1?'Monthly recurring':'Recurring every '+billingInterval(r)+' months'):r.plan==='installments'?r.schedule.length+' installments':'One payment'],
   [r.plan==='monthly'?(billingInterval(r)===1?'Monthly Payment':'Payment per Billing Period'):'Total Investment',planPrice(r)],['Paid',price(paid)],['Scheduled',price(scheduledCents)],['Due Now',price(due?.amount_cents||0)],
   ['Remaining Balance',remaining===null?'Recurring schedule':price(remaining)],['Next Payment',r.next_due_at?new Date(r.next_due_at).toLocaleDateString():'None scheduled']];
  $('payment-totals').replaceChildren();for(const[k,v]of values){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=k;dd.textContent=v;$('payment-totals').append(dt,dd);}
  $('payment-schedule').replaceChildren();for(const i of schedule){const li=document.createElement('li');li.textContent=price(i.amount_cents)+' — '+new Date(i.due_at).toLocaleDateString()+' — '+i.status.replaceAll('_',' ');$('payment-schedule').append(li);}
  $('payment-recurring').textContent=enrollmentMonthly?
    (prepaid&&r.recurring_state==='not_started'?'Automatic monthly payments begin after the first three months.':
      (billingInterval(r)>1&&r.recurring_state==='active'?'Automatic payments are active.':recurringStates[r.recurring_state])||'Check your payment status for billing details.'):
    r.plan==='monthly'?(r.product==='program_plan'?'Recurring billing: '+planPrice(r):'Recurring monthly billing: '+price(r.monthly_amount_cents))+'. Status: '+r.recurring_state+'.':'';
  renderEnrollmentTerms(r,enrollmentMonthly,due,prepaid);
  $('payment-disclosure').textContent=r.checkout_disclosure||'';
  $('payment-terms').replaceChildren();for(const[label,url]of [['Terms / Cancellation',r.terms_url],['Refund Policy',r.refund_url]])if(url&&/^https:\/\//.test(url)){const a=document.createElement('a');a.textContent=label;a.href=url;a.target='_blank';a.rel='noopener noreferrer';$('payment-terms').append(a,document.createTextNode(' '));}
  const complete=r.schedule.every(i=>['paid','settled','refunded','voided'].includes(i.status));
  const outstanding=r.schedule.find(i=>!['paid','settled','refunded','voided'].includes(i.status));
  $('payment-begin').hidden=complete||(enrollmentMonthly&&!due)||
    (r.plan==='monthly'&&['active','subscription_processing','attention','cancelled'].includes(r.recurring_state))||
    (outstanding&&!['pending','failed','past_due'].includes(outstanding.status));
  $('payment-consent').hidden=$('payment-begin').hidden;
  $('payment-recurring-consent').hidden=$('payment-begin').hidden||!enrollmentMonthly;
  optionFieldset.hidden=!canChoose||$('payment-begin').hidden;
  if(!optionFieldset.hidden){
   monthlyOption.checked=!prepaid;
   prepaidOption.checked=prepaid;
   $('payment-option-monthly-text').textContent=price(options.monthly.initial_amount_cents)+' per month (default)';
   $('payment-option-prepaid-text').textContent=price(options.prepaid.initial_amount_cents)+' at signup for the first three months, then '+price(r.monthly_amount_cents)+' per month';
  }
  $('payment-cancel-recurring').hidden=!enrollmentMonthly||!['active','subscription_processing','attention','payment_method_required'].includes(r.recurring_state);
  const firstPaymentConfirmed=enrollmentMonthly&&['paid','settled'].includes(r.schedule.find(i=>i.number===1)?.status);
  $('payment-enrollment-return').hidden=r.product!=='program_plan'||!(['paid','settled'].includes(r.status)||firstPaymentConfirmed);
  if(r.provider_mode==='sandbox')$('payment-description').textContent='Sandbox — '+r.description;
  renderGift(r,due,prepaid);
  status(['paid','settled'].includes(r.status)?'Payment received. Thank you.':r.status==='review'?'Your payment requires review. Please contact ReVitalized Academy before paying again.':'Payment status: '+r.status.replaceAll('_',' ')+'.');
  if(r.payment_outcome==='failed')status('Your card was declined. You can use another card.');
  else if(firstPaymentConfirmed&&r.recurring_state==='active'&&r.status!=='review')status(billingInterval(r)===1?'Your first payment was received and automatic monthly payments are active.':'Your first payment was received and automatic payments are active.');
 }
 async function run(fn){
  if(busy)return;
  busy=true;
  optionFieldset.disabled=true;
  const buttons=Array.from(document.querySelectorAll('button')).filter(button=>!button.closest('.nmi-card-entry')&&!button.disabled);
  giftPanel.disabled=true;
  buttons.forEach(button=>button.disabled=true);
  status('Working securely…');
  try{await fn();}catch(error){
   if(gift&&current&&Object.hasOwn(giftErrors,error.code)){
    render(current,selectedOption);
    giftFeedback(error.message,true);
   }
   status(error.message);
  }finally{
   busy=false;
   optionFieldset.disabled=false;
   giftPanel.disabled=false;
   buttons.forEach(button=>button.disabled=false);
  }
 }
 function paymentConsent(){
  if(!nmiRequest(current))throw Error(messages.country_route_unavailable);
  if(!giftPanel.hidden&&giftInput.value.trim()){
   const message='Apply your gift card or clear the code before continuing.';
   giftFeedback(message,true);
   throw Error(message);
  }
  if(!$('consent').checked)throw Error('Please review and authorize the displayed payment schedule.');
  if(!monthlyEnrollment(current))return {consent:true};
  if(!$('recurring-consent').checked&&gift?.due_cents===0)throw Error('Please acknowledge the remaining payment schedule.');
  if(!$('recurring-consent').checked)throw Error('Authorize secure card storage and '+(billingInterval(current)===1?'monthly payments':'payments '+billingFrequency(current))+' to continue.');
  return {consent:true,recurring_consent:true,...(checkoutOption?{enrollment_payment_option:checkoutOption}:{})};
 }
 function checkoutByLink(){
  // Some TEST enrollment links also require a verified payer session.
  if(giftPreview&&current.product==='program_plan')return false;
  // Initial enrollment checkout uses its private link. Later billing actions use the payer session.
  const firstFailed=current.schedule.some(item=>item.number===1&&item.status==='failed');
  return useLinkOnly||(monthlyEnrollment(current)&&(current.recurring_state==='not_started'||
   (current.recurring_state==='payment_method_required'&&firstFailed)));
 }
 async function applyGift(){
  if(giftPanel.hidden||gift)return;
  closeCard();
  const quoteRun=cardRun;
  const code=giftInput.value.trim();
  try{
   if(!code)throw Error('Enter your gift card code.');
   const {gift_card:quote}=await api('gift-quote',{
    gift_card_code:code,enrollment_payment_option:checkoutOption,
   },checkoutByLink());
   if(quoteRun!==cardRun)return;
   if(!validGift(quote)||quote.applied_cents+quote.due_cents!==amountDue)throw Error(giftErrors.gift_card_changed);
   // Keep the code in memory only, never in the URL, rendered receipt or browser storage.
   render(current,selectedOption,{...quote,code});
   status('Review the amounts and confirm your payment.');
   $('consent').focus({preventScroll:true});
  }catch(error){
   giftFeedback(error.message,true);
   throw error;
  }
 }
 async function completePayment(linkOnly,paymentToken){
  const consent=paymentConsent();
  closeCard();
  const result=await api('complete',{
   ...consent,payment_token:paymentToken,
   ...(gift?{gift_card_code:gift.code,gift_card_applied_cents:gift.applied_cents,gift_card_due_cents:gift.due_cents}:{}),
  },linkOnly);
  const usedGift=Boolean(gift);
  render(result);
  if(usedGift&&result.payment_outcome==='failed')status('Your payment was declined. Reapply the gift card before trying another card.');
  if(usedGift&&result.payment_outcome==='succeeded'&&validGift(result.gift_card))$('payment-gift-receipt').scrollIntoView?.({block:'center'});
 }
 async function beginPayment(){
  const consent=paymentConsent();
  closeCard();
  const option=consent.enrollment_payment_option;
  const quotedAmount=enrollmentOptions(current)?.[option]?.initial_amount_cents;
  const linkOnly=checkoutByLink();
  const form=await api('begin',{...consent,...(gift?{gift_card_code:gift.code}:{})},linkOnly);
  paymentConsent();
  if(giftPreview&&form?.mode!==undefined&&form.mode!=='sandbox')throw Error(messages.payments_unavailable);
  if(option&&(form?.enrollment_payment_option!==option||form.initial_amount_cents!==quotedAmount)){
   throw Error(messages.enrollment_payment_option_unavailable);
  }
  if(gift){
   const quote=form?.gift_card;
   if(!validGift(quote)||quote.applied_cents!==gift.applied_cents||quote.due_cents!==gift.due_cents||
      quote.balance_after_cents!==gift.balance_after_cents){
    throw Object.assign(Error(giftErrors.gift_card_changed),{code:'gift_card_changed'});
   }
   if(!gift.due_cents)return completePayment(linkOnly);
  }
  if(form?.gateway!=='nmi'||(giftPreview&&form.mode!=='sandbox'))throw Error(messages.payments_unavailable);
  const entry=$('payment-card-entry');
  const mountRun=cardRun;
  entry.hidden=false;
  try {
   const dispose=await window.RVANmiCard.mount(entry,form,{
    buttonLabel:gift?'Pay '+money(gift.due_cents,current.currency)+' by card':'Pay now',
    onError:status,
    onToken:paymentToken=>{
     if(mountRun!==cardRun)return;
     return run(()=>completePayment(linkOnly,paymentToken));
    },
   });
   if(mountRun!==cardRun){dispose();return;}
   disposeCard=dispose;
   status(gift?'Enter your card details for the remaining '+money(gift.due_cents,current.currency)+'.':'Enter your card details and select Pay now.');
  } catch(error) {
   closeCard();
   throw error;
  }
 }
 async function stopAutomaticPayments(){
  const result=await api('cancel-recurring');
  const latest=await api('refresh').catch(()=>null);
  if(latest)render(latest);
  else{
   $('payment-cancel-recurring').hidden=true;
   $('payment-recurring').textContent=recurringStates[result.recurring_state];
  }
  status(result.in_flight?
   'Automatic payments stopped. A payment already processing can still complete.':
   'Automatic payments stopped. Your signed agreement still applies.');
 }
 function consentChanged(){
  if($('payment-card-entry').hidden)return;
  closeCard();
  status('Review and authorize the payment terms to open secure card entry.');
 }
 $('payment-begin').addEventListener('click',()=>run(beginPayment));
 $('payment-gift-apply').addEventListener('click',()=>run(applyGift));
 window.addEventListener('pagehide',()=>{
  if(!current||giftPanel.hidden||(!gift&&!giftInput.value))return;
  render(current,selectedOption);
  giftFeedback('Apply your gift card again to review the current balance.');
 });
 giftInput.addEventListener('keydown',event=>{
  if(event.key==='Enter'){event.preventDefault();run(applyGift);}
 });
 giftInput.addEventListener('input',()=>{
  closeCard();
  $('consent').checked=$('recurring-consent').checked=false;
  giftFeedback('');
 });
 $('payment-gift-remove').addEventListener('click',()=>{
  if(busy||!gift)return;
  render(current,selectedOption);
  status('Gift card removed. Review the payment before continuing.');
  giftInput.focus();
 });
 $('payment-refresh').addEventListener('click',()=>run(()=>loadLink('refresh',selectedOption)));
 $('consent').addEventListener('change',consentChanged);
 $('recurring-consent').addEventListener('change',consentChanged);
 optionFieldset.addEventListener('change',event=>{
  if(busy||optionFieldset.hidden||!event.target.checked)return;
  const reapply=Boolean(gift||giftInput.value.trim());
  render(current,event.target.value);
  if(reapply)giftFeedback('Your payment option changed. Apply the gift card again to update the amounts.');
  status('Review and authorize the selected payment terms.');
 });
 $('payment-cancel-recurring').addEventListener('click',()=>{
  if(window.confirm('Stop future automatic payments? Your signed agreement still applies. A payment already processing can still complete.')){
   run(stopAutomaticPayments);
  }
 });
 if(token==='webinar')status('Webinar checkout is unavailable. Please contact ReVitalized Academy.');
 else if(/^[A-Za-z0-9_-]{43}$/.test(token||''))run(()=>loadLink(location.search?'refresh':'summary'));else status(messages.link_unavailable);
})();
