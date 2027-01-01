(()=>{'use strict';
 const $=id=>document.getElementById(id),path=location.pathname.split('/').filter(Boolean),token=path[1];
 const client=window.supabase?.createClient(window.RVA_PUBLIC_CONFIG.supabaseUrl,window.RVA_PUBLIC_CONFIG.supabaseKey);
 const money=(n,currency)=>'$'+(Number(n)/100).toFixed(2)+' '+currency;
 const nmiRequest=r=>(r?.merchant_route==='CA_NMI'&&r.currency==='CAD')||
  (r?.merchant_route==='US_NMI'&&r.currency==='USD');
 const billingInterval=r=>{
  // Older enrollment summaries omitted the interval. Keep the three verified
  // multi-month charges distinct from the retired monthly commitment.
  if(r.product==='program_plan'&&r.plan==='monthly'&&['CAD','USD'].includes(r.currency)&&
     (r.billing_interval_months==null||r.billing_interval_months===1)){
   return ({26700:3,47400:6,82800:12})[r.monthly_amount_cents]??1;
  }
  return r.billing_interval_months||1;
 };
 const billingFrequency=r=>billingInterval(r)===1?'each month':'every '+billingInterval(r)+' months';
 function enrollmentTier(r){
  if(r.product!=='program_plan')return null;
  // Some older program_plan summaries omit the plan code.
  return window.RVAFoundationsPricing?.tier({
   ...r,program_code:r.program_code||(!r.plan_code?'holistic-foundations':undefined),
   amount_cents:r.monthly_amount_cents??r.contract_total_cents,
  });
 }
 function planPrice(r){
  const cents=r.monthly_amount_cents??r.contract_total_cents;
  if(r.product!=='program_plan')return money(cents,r.currency);
  // For enrollment, monthly_amount_cents holds the full billing-period charge.
  const tier=enrollmentTier(r);
  if(tier)return tier.label;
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
 const signIn='Sign in to your verified member account and return to this payment link.';
 const messages={plan_not_available:'This agreement does not match the current billing terms. Contact ReVitalized Academy before paying.',link_unavailable:'This payment link is unavailable. Contact ReVitalized Academy for help.',payments_unavailable:'Checkout is not available yet. Please contact ReVitalized Academy.',country_route_unavailable:'Checkout is unavailable for this payment market and currency.',payment_processing:'Your payment is being checked. Please do not pay again. Use Check Payment Status or contact support.',existing_request_requires_recovery:'Please use your existing payment link or contact ReVitalized Academy for help.',sign_in_required:signIn,verified_sign_in_required:signIn,consent_required:'Review and authorize the payment terms to continue.',enrollment_payment_option_unavailable:'Use Check Payment Status to review the current payment terms or contact support.',nothing_due:'There is no payment due on this link.'};
 const recurringStates={
  not_started:'Automatic payments begin after the first payment.',
  subscription_processing:'Automatic payments are being set up.',
  active:'Automatic monthly payments are active.',
  attention:'Automatic payments require review. Contact ReVitalized Academy for help.',
  payment_method_required:'A payment method is required. Use another card for the amount due.',
  cancelled:'Automatic payments stopped. The terms of your signed agreement still apply.',
 };
 function status(t){$('payment-status').textContent=t;}
 function closeCard(){cardRun++;disposeCard?.();disposeCard=undefined;$('payment-card-entry').hidden=true;}
 async function api(action,data={},linkOnly=useLinkOnly){
  const session=client&&!linkOnly?(await client.auth.getSession()).data.session:null;
  const res=await fetch('/api/payments/'+action,{method:'POST',headers:{'Content-Type':'application/json',...(session?{Authorization:'Bearer '+session.access_token}:{})},body:JSON.stringify({token,...data}),cache:'no-store'});
  const j=await res.json();
  if(!res.ok)throw Error(messages[j.error]||'We could not complete this step. Please contact ReVitalized Academy before retrying a payment.');
  if(['summary','refresh','complete'].includes(action)&&!nmiRequest(j)){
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
  $('payment-details').hidden=true;
  // Resolve emailed invoice links by their token, independently of the browser session.
  const summary=await api('summary',{},true);
  useLinkOnly=summary.product==='custom'&&summary.plan==='one_time'&&nmiRequest(summary);
  if(useLinkOnly||monthlyEnrollment(summary)){
   render(summary,option);
   return;
  }
  render(await api(action),option);
 }
 // Old statements remain readable. Only offer card entry for an exact
 // production election, including the saved term and current installment.
 function validLiveElection(r,due){
  if(!monthlyEnrollment(r)||r.currency!=='CAD'||
     (window.RVA_PUBLIC_CONFIG?.environment!=='production'&&r.provider_mode!=='live'))return true;
  const choice=new Map([
   ['holistic_foundations_monthly_99',[9900,1,3,29700]],
   ['holistic_foundations_3_month',[26700,3,3,26700]],
   ['holistic_foundations_6_month',[47400,6,6,47400]],
   ['holistic_foundations_annual',[82800,12,12,82800]],
  ]).get(r.plan_code);
  return Boolean(choice&&r.provider_mode==='live'&&r.market_code==='CA'&&
    r.monthly_amount_cents===choice[0]&&r.billing_interval_months===choice[1]&&
    r.minimum_commitment_months===choice[2]&&r.minimum_contract_amount_cents===choice[3]&&
    (!due||due.amount_cents===choice[0]));
 }
 function enrollmentOptions(request){
  if(request?.provider_mode==='live'||window.RVA_PUBLIC_CONFIG?.environment==='production')return;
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
 function render(r,choice){
  closeCard();
  current=r;
  const enrollmentMonthly=monthlyEnrollment(r);
  // Never turn a historical transaction into a current offer. Keep settled
  // payment history and stop-recurring controls accessible on a saved link.
  const retired=enrollmentMonthly&&r.monthly_amount_cents===8900;
  const options=retired?undefined:enrollmentOptions(r);
  selectedOption=options?(r.enrollment_payment_option_locked?r.enrollment_payment_option:choice??r.enrollment_payment_option) : undefined;
  if(options&&!Object.hasOwn(options,selectedOption))selectedOption='monthly';
  const prepaid=selectedOption==='prepaid';
  $('consent').checked=false;
  $('recurring-consent').checked=false;
  const description=retired||enrollmentTier(r)?'Holistic Foundations':r.description;
  $('payment-details').hidden=false;$('payment-description').textContent=description;$('payment-date').textContent=r.event_date_label||'';$('payment-name').textContent=r.payer_name;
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
  const values=retired?[['Paid',price(paid)]]:[['Payment Plan',prepaid?'First three months prepaid, then monthly':r.plan==='monthly'?(billingInterval(r)===1?'Monthly recurring':'Recurring every '+billingInterval(r)+' months'):r.plan==='installments'?r.schedule.length+' installments':'One payment'],
   [r.plan==='monthly'?(billingInterval(r)===1?'Monthly Payment':'Payment per Billing Period'):'Total Investment',planPrice(r)],['Paid',price(paid)],['Scheduled',price(scheduledCents)],['Due Now',price(due?.amount_cents||0)],
   ['Remaining Balance',remaining===null?'Recurring schedule':price(remaining)],['Next Payment',r.next_due_at?new Date(r.next_due_at).toLocaleDateString():'None scheduled']];
  $('payment-totals').replaceChildren();for(const[k,v]of values){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=k;dd.textContent=v;$('payment-totals').append(dt,dd);}
  $('payment-schedule').replaceChildren();
  for(const i of schedule){
   if(retired&&!['paid','settled','refunded','voided'].includes(i.status))continue;
   const li=document.createElement('li');
   li.textContent=price(i.amount_cents)+' — '+new Date(i.due_at).toLocaleDateString()+' — '+i.status.replaceAll('_',' ');
   $('payment-schedule').append(li);
  }
  $('payment-recurring').textContent=enrollmentMonthly?
    (prepaid&&r.recurring_state==='not_started'?'Automatic monthly payments begin after the first three months.':
      (billingInterval(r)>1&&r.recurring_state==='active'?'Automatic payments are active.':recurringStates[r.recurring_state])||'Check your payment status for billing details.'):
    r.plan==='monthly'?(r.product==='program_plan'?'Recurring billing: '+planPrice(r):'Recurring monthly billing: '+price(r.monthly_amount_cents))+'. Status: '+r.recurring_state+'.':'';
  renderEnrollmentTerms(r,enrollmentMonthly&&!retired,due,prepaid);
  if(retired){
   $('payment-recurring-consent-text').textContent='';
   $('payment-recurring').textContent='This offer is retired. Contact ReVitalized Academy to review your saved terms.';
   $('payment-schedule').previousElementSibling.textContent='Payment history';
  }else $('payment-schedule').previousElementSibling.textContent='Payment schedule';
  $('payment-disclosure').textContent=retired?'':r.checkout_disclosure||'';
  $('payment-terms').replaceChildren();for(const[label,url]of [['Terms / Cancellation',r.terms_url],['Refund Policy',r.refund_url]])if(url&&/^https:\/\//.test(url)){const a=document.createElement('a');a.textContent=label;a.href=url;a.target='_blank';a.rel='noopener noreferrer';$('payment-terms').append(a,document.createTextNode(' '));}
  const complete=r.schedule.every(i=>['paid','settled','refunded','voided'].includes(i.status));
  const outstanding=r.schedule.find(i=>!['paid','settled','refunded','voided'].includes(i.status));
  const invalidElection=retired||(!complete&&!validLiveElection(r,due));
  $('payment-begin').hidden=invalidElection||complete||(enrollmentMonthly&&!due)||
    (r.plan==='monthly'&&['active','subscription_processing','attention','cancelled'].includes(r.recurring_state))||
    (outstanding&&!['pending','failed','past_due'].includes(outstanding.status));
  $('payment-consent').hidden=$('payment-begin').hidden;
  $('payment-recurring-consent').hidden=$('payment-begin').hidden||!enrollmentMonthly;
  optionFieldset.hidden=!canChoose||$('payment-begin').hidden;
  if(!optionFieldset.hidden){
   monthlyOption.checked=!prepaid;
   prepaidOption.checked=prepaid;
   $('payment-option-monthly-text').textContent='Pay the first installment of '+price(options.monthly.initial_amount_cents);
   $('payment-option-prepaid-text').textContent=price(options.prepaid.initial_amount_cents)+' for 3 months paid up front';
  }
  $('payment-cancel-recurring').hidden=!enrollmentMonthly||!['active','subscription_processing','attention','payment_method_required'].includes(r.recurring_state);
  const firstPaymentConfirmed=enrollmentMonthly&&['paid','settled'].includes(r.schedule.find(i=>i.number===1)?.status);
  $('payment-enrollment-return').hidden=r.product!=='program_plan'||!(['paid','settled'].includes(r.status)||firstPaymentConfirmed);
  if(r.provider_mode==='sandbox')$('payment-description').textContent='Sandbox — '+description;
  status(['paid','settled'].includes(r.status)?'Payment received. Thank you.':r.status==='review'?'Your payment requires review. Please contact ReVitalized Academy before paying again.':'Payment status: '+r.status.replaceAll('_',' ')+'.');
  if(invalidElection){
   $('payment-enrollment-terms').hidden=true;
   status(messages.plan_not_available);
   return;
  }
  if(r.payment_outcome==='failed'&&r.status==='failed'){
   if(r.payment_issue==='decline')status('Your card was declined. You can use another card.');
   else {
    status('We could not process this payment. Please contact ReVitalized Academy before trying again.');
    $('payment-begin').hidden=$('payment-consent').hidden=$('payment-recurring-consent').hidden=true;
    optionFieldset.hidden=true;
    if(enrollmentMonthly)$('payment-recurring').textContent='';
   }
  }
  else if(firstPaymentConfirmed&&r.recurring_state==='active'&&r.status!=='review')status(billingInterval(r)===1?'Your first payment was received and automatic monthly payments are active.':'Your first payment was received and automatic payments are active.');
 }
 async function run(fn){
  if(busy)return;
  busy=true;
  optionFieldset.disabled=true;
  const buttons=Array.from(document.querySelectorAll('button')).filter(button=>!button.closest('.nmi-card-entry')&&!button.disabled);
  buttons.forEach(button=>button.disabled=true);
  status('Working securely…');
  try{await fn();}catch(error){status(error.message);}finally{
   busy=false;
   optionFieldset.disabled=false;
   buttons.forEach(button=>button.disabled=false);
  }
 }
 function paymentConsent(){
  if(!nmiRequest(current))throw Error(messages.country_route_unavailable);
  if(!$('consent').checked)throw Error('Please review and authorize the displayed payment schedule.');
  if(!monthlyEnrollment(current))return {consent:true};
  if(!$('recurring-consent').checked)throw Error('Authorize secure card storage and '+(billingInterval(current)===1?'monthly payments':'payments '+billingFrequency(current))+' to continue.');
  return {consent:true,recurring_consent:true,...(checkoutOption?{enrollment_payment_option:checkoutOption}:{})};
 }
 async function beginPayment(){
  if($('payment-begin').hidden||!current)throw Error(messages.plan_not_available);
  const consent=paymentConsent();
  closeCard();
  const option=consent.enrollment_payment_option;
  const quotedAmount=enrollmentOptions(current)?.[option]?.initial_amount_cents;
  // A private link can display a quote. Live Canadian enrollment requires
  // a verified payer session for both authorization and submission.
  const liveCad=(current.provider_mode==='live'||window.RVA_PUBLIC_CONFIG?.environment==='production')&&current.currency==='CAD';
  const firstFailed=current.schedule.some(item=>item.number===1&&item.status==='failed');
  const linkOnly=useLinkOnly||(!liveCad&&monthlyEnrollment(current)&&(current.recurring_state==='not_started'||
   (current.recurring_state==='payment_method_required'&&firstFailed)));
  const form=await api('begin',consent,linkOnly);
  paymentConsent();
  if(form?.gateway!=='nmi')throw Error(messages.payments_unavailable);
  if(option&&(form.enrollment_payment_option!==option||form.initial_amount_cents!==quotedAmount)){
   throw Error(messages.enrollment_payment_option_unavailable);
  }
  const entry=$('payment-card-entry');
  const mountRun=cardRun;
  entry.hidden=false;
  try {
   const dispose=await window.RVANmiCard.mount(entry,form,{
    buttonLabel:'Pay now',
    onError:status,
    onToken:paymentToken=>{
     if(mountRun!==cardRun)return;
     return run(async()=>{
      const consent=paymentConsent();
      closeCard();
      render(await api('complete',{payment_token:paymentToken,...consent},linkOnly));
     });
    },
   });
   if(mountRun!==cardRun){dispose();return;}
   disposeCard=dispose;
   status('Enter your card details and select Pay now.');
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
 $('payment-refresh').addEventListener('click',()=>run(()=>loadLink('refresh',selectedOption)));
 $('consent').addEventListener('change',consentChanged);
 $('recurring-consent').addEventListener('change',consentChanged);
 optionFieldset.addEventListener('change',event=>{
  if(busy||optionFieldset.hidden||!event.target.checked)return;
  render(current,event.target.value);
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
