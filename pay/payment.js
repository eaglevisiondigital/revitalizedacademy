(()=>{'use strict';
 const $=id=>document.getElementById(id),path=location.pathname.split('/').filter(Boolean),token=path[1];
 const sandboxOnly=window.RVA_PUBLIC_CONFIG?.managedBillingOnly||window.RVA_ENV?.paymentMode==='synthetic'||window.RVA_PUBLIC_CONFIG?.paymentMode==='synthetic';
 const acceptance=location.origin==='https://deploy-preview-350--revitalizedacademy.netlify.app';
 const staffCheckout=new URLSearchParams(location.search).get('staff_checkout')==='1';
 const client=window.supabase?.createClient(window.RVA_PUBLIC_CONFIG.supabaseUrl,window.RVA_PUBLIC_CONFIG.supabaseKey);
 const money=(n,currency)=>'$'+(Number(n)/100).toFixed(2)+' '+currency;
 const nmiRequest=r=>(r?.merchant_route==='CA_NMI'&&r.currency==='CAD')||
  (r?.merchant_route==='US_NMI'&&r.currency==='USD');
 const billingInterval=r=>{
  // Older enrollment summaries omitted the interval for multi-month plans.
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
 let busy=false,disposeCard,cardRun=0,current,selectedOption,checkoutOption,invoiceAmount;
 let useLinkOnly=false;
 const optionFieldset=$('payment-enrollment-options');
 const monthlyOption=$('payment-option-monthly');
 const prepaidOption=$('payment-option-prepaid');
 const signIn='Sign in to your verified member account and return to this payment link.';
 // Only locally written messages may reach the member. Never echo server codes or exceptions.
 class CheckoutMessage extends Error {}
 const unavailable='We could not complete this step. Please contact ReVitalized Academy before retrying a payment.';
 const checkStatus='Use Check Payment Status or contact ReVitalized Academy before paying again.';
 const cardUnavailable='Secure card entry is unavailable. Please try again.';
 const installmentLabels={
  pending:'Scheduled',processing:'Being checked',authorized:'Authorized',paid:'Paid',settled:'Paid',
  failed:'Payment unsuccessful',voided:'Voided',refunded:'Refunded',past_due:'Past due',review:'Under review',
 };
 const paymentLabels={
  pending:'Payment pending.',processing:'Your payment is being checked. Please do not pay again.',
  authorized:'Payment authorized.',paid:'Payment received. Thank you.',settled:'Payment received. Thank you.',
  failed:'Payment unsuccessful.',voided:'Payment voided.',refunded:'Payment refunded.',
  past_due:'Payment past due.',review:'Your payment requires review. Please contact ReVitalized Academy before paying again.',
 };
 const label=(labels,key,fallback)=>typeof key==='string'&&Object.hasOwn(labels,key)?labels[key]:fallback;
 const messages={link_unavailable:'This payment link is unavailable. Contact ReVitalized Academy for help.',payments_unavailable:'Checkout is not available yet. Please contact ReVitalized Academy.',country_route_unavailable:'Checkout is unavailable for this payment market and currency.',payment_processing:'Your payment is being checked. Please do not pay again. Use Check Payment Status or contact support.',existing_request_requires_recovery:'Please use your existing payment link or contact ReVitalized Academy for help.',sign_in_required:signIn,verified_sign_in_required:signIn,consent_required:'Review and authorize the payment terms to continue.',enrollment_payment_option_unavailable:'Use Check Payment Status to review the current payment terms or contact support.',nothing_due:'There is no payment due on this link.',invoice_amount_changed:'The invoice balance changed. Check Payment Status before trying again.'};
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
 async function api(action,data={},linkOnly=useLinkOnly,payer){
  const session=client&&(staffCheckout||!linkOnly)?(await client.auth.getSession()).data.session:null;
  if(payer){
   if(action==='begin')payer.id=session?.access_token&&session.user?.id;
   else if(!payer.id||!session?.access_token||session.user?.id!==payer.id)throw new CheckoutMessage(signIn);
  }
  if(staffCheckout&&window.RVA_PUBLIC_CONFIG?.testFieldsKeySha256&&!session?.access_token){
   throw new CheckoutMessage('Sign in to the staff portal and reopen this checkout.');
  }
  const res=await fetch('/api/payments/'+action,{method:'POST',headers:{'Content-Type':'application/json',...(session?{Authorization:'Bearer '+session.access_token}:{})},body:JSON.stringify({token,...data,...(staffCheckout?{staff_checkout:true}:{})}),cache:'no-store'});
  const j=await res.json();
  if(staffCheckout&&['sign_in_required','invalid_session'].includes(j.error))throw new CheckoutMessage('Sign in to the staff portal and reopen this checkout.');
  if(!res.ok)throw new CheckoutMessage(label(messages,j.error,action==='complete'?checkStatus:unavailable));
  if(['summary','refresh','complete'].includes(action)&&(!nmiRequest(j)||(sandboxOnly&&j.provider_mode!=='sandbox'))){
   closeCard();
   current=null;
   $('payment-details').hidden=true;
   throw new CheckoutMessage(nmiRequest(j)?messages.payments_unavailable:messages.country_route_unavailable);
  }
  return j;
 }
 async function loadLink(action,option){
  // Never leave a mounted entry form usable during a failed revalidation.
  closeCard();
  current=null;
  $('payment-details').hidden=true;
  // Staff access is revalidated on every call, never delegated to the payer.
  if(staffCheckout){
   render(await api(action),option);
   return;
  }
  // Resolve emailed invoice links by their token, independently of the browser session.
  const summary=await api('summary',{},true);
  useLinkOnly=summary.product==='custom'&&summary.plan==='one_time'&&nmiRequest(summary);
  if(useLinkOnly||monthlyEnrollment(summary)){
   render(summary,option);
   return;
  }
  render(await api(action),option);
 }
 const acceptanceEnrollment=r=>acceptance&&monthlyEnrollment(r)&&r.currency==='CAD'&&
  r.plan_code==='holistic_foundations_3_month';
 function enrollmentOptions(request){
  if(!monthlyEnrollment(request)||request.currency!=='CAD'||request.merchant_route!=='CA_NMI')return;
  const options=request.enrollment_payment_options;
  if(options?.monthly?.initial_amount_cents!==request.monthly_amount_cents||
     options?.monthly?.prepaid_months!==1||options?.prepaid?.prepaid_months!==3||
     request.minimum_commitment_months!==3)return;
  if(acceptanceEnrollment(request)){
   // The upfront option is a separate quote. Never infer either price from the other.
   if(request.monthly_amount_cents===9900&&options.prepaid.initial_amount_cents===26700&&
      billingInterval(request)===1&&request.post_commitment_behavior==='continues_month_to_month')return options;
   return;
  }
  if(options.prepaid.initial_amount_cents===request.minimum_contract_amount_cents&&
     request.minimum_contract_amount_cents===3*request.monthly_amount_cents)return options;
 }
 function renderEnrollmentTerms(r,enabled,due,prepaid){
  const terms=$('payment-enrollment-terms'),price=n=>money(n,r.currency);
  terms.hidden=!enabled;
  terms.textContent='';
  $('payment-consent-text').textContent=enabled||r.invoice?
    'I authorize the payment due now of '+price(due?.amount_cents??r.monthly_amount_cents)+'.':
    'I authorize the displayed payment and, where applicable, the recurring or installment schedule using my securely stored payment method.';
  if(staffCheckout&&r.invoice)$('payment-consent-text').textContent='I have the payer’s authorization to collect '+price(due?.amount_cents??0)+' now.';
  if(!enabled)return;
  const months=r.minimum_commitment_months,total=r.minimum_contract_amount_cents;
  const pinned=acceptanceEnrollment(r)&&enrollmentOptions(r);
  if(pinned){
   terms.append(prepaid?
    'You pay '+price(pinned.prepaid.initial_amount_cents)+' up front for the first three months. Payments of '+price(r.monthly_amount_cents)+' per month start in month four. ':
    'You pay '+price(r.monthly_amount_cents)+' each month for the first three months. ');
   if(prepaid&&due?.number===1)$('payment-consent-text').textContent=
    'I authorize the upfront payment of '+price(due.amount_cents)+' for the first three months.';
  }else if(billingInterval(r)>1){
   terms.append('The '+price(r.monthly_amount_cents)+' payment covers '+billingInterval(r)+' months. ');
  }else if(months>1&&total>0){
   terms.append(prepaid?
    'The '+price(total)+' payment at signup covers the first '+months+' months. ':
    'Your initial commitment is '+months+' monthly payments totaling '+price(total)+'. ');
  }
  if(!(pinned&&prepaid)&&billingInterval(r)===1&&r.post_commitment_behavior==='continues_month_to_month'){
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
  const options=enrollmentOptions(r);
  // A stale or inconsistent initial offer cannot be accepted or silently repriced.
  if(acceptanceEnrollment(r)&&r.recurring_state==='not_started'&&
     (!options||r.schedule?.length!==1||r.schedule[0].number!==1||
      r.schedule[0].amount_cents!==options[r.enrollment_payment_option]?.initial_amount_cents)){
   current=null;
   $('payment-details').hidden=true;
   throw new CheckoutMessage(messages.enrollment_payment_option_unavailable);
  }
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
  const invoice=r.invoice;
  invoiceAmount=invoice?due?.amount_cents:undefined;
  $('payment-invoice-items').hidden=!invoice;
  $('payment-schedule-block').hidden=Boolean(invoice);
  $('payment-invoice-lines').replaceChildren();
  $('payment-invoice-note').textContent=invoice?.note||'';
  if(invoice){
   for(const line of invoice.line_items){
    const row=document.createElement('li');
    row.textContent=line.description+' — '+price(line.amount_cents);
    $('payment-invoice-lines').append(row);
   }
   $('payment-date').textContent=invoice.due_date?'Due '+new Date(invoice.due_date+'T00:00:00Z').toLocaleDateString(undefined,{timeZone:'UTC'}):'';
  }
  const pinnedPrepay=prepaid&&acceptanceEnrollment(r);
  const values=invoice?[['Invoice total',price(r.contract_total_cents)],['Paid',price(paid)],['Balance due',price(remaining)]]:
   [['Payment Plan',prepaid?'First three months prepaid, then monthly':r.plan==='monthly'?(billingInterval(r)===1?'Monthly recurring':'Recurring every '+billingInterval(r)+' months'):r.plan==='installments'?r.schedule.length+' installments':'One payment'],
   [pinnedPrepay?'Monthly payment from month four':r.plan==='monthly'?(billingInterval(r)===1?'Monthly Payment':'Payment per Billing Period'):'Total Investment',planPrice(r)],['Paid',price(paid)],['Scheduled',price(scheduledCents)],['Due Now',price(due?.amount_cents||0)],
   ['Remaining Balance',remaining===null?'Recurring schedule':price(remaining)],['Next Payment',r.next_due_at?new Date(r.next_due_at).toLocaleDateString():'None scheduled']];
  $('payment-totals').replaceChildren();for(const[k,v]of values){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=k;dd.textContent=v;$('payment-totals').append(dt,dd);}
  $('payment-schedule').replaceChildren();for(const i of schedule){const li=document.createElement('li');li.textContent=price(i.amount_cents)+' — '+new Date(i.due_at).toLocaleDateString()+' — '+label(installmentLabels,i.status,'Check payment status');$('payment-schedule').append(li);}
  const recurrence=label(recurringStates,r.recurring_state,checkStatus);
  $('payment-recurring').textContent=enrollmentMonthly?
    (prepaid&&r.recurring_state==='not_started'?'Automatic monthly payments begin after the first three months.':
      (billingInterval(r)>1&&r.recurring_state==='active'?'Automatic payments are active.':recurrence)):
    r.plan==='monthly'?'Recurring monthly billing: '+price(r.monthly_amount_cents)+'. '+recurrence:'';
  renderEnrollmentTerms(r,enrollmentMonthly,due,prepaid);
  $('payment-disclosure').textContent=r.checkout_disclosure||'';
  $('payment-terms').replaceChildren();for(const[label,url]of [['Terms / Cancellation',r.terms_url],['Refund Policy',r.refund_url]])if(url&&/^https:\/\//.test(url)){const a=document.createElement('a');a.textContent=label;a.href=url;a.target='_blank';a.rel='noopener noreferrer';$('payment-terms').append(a,document.createTextNode(' '));}
  const complete=r.schedule.every(i=>['paid','settled','refunded','voided'].includes(i.status));
  const outstanding=r.schedule.find(i=>!['paid','settled','refunded','voided'].includes(i.status));
  $('payment-begin').hidden=complete||!paymentDue(r)||((enrollmentMonthly||invoice)&&!due)||
    (r.plan==='monthly'&&!['not_started','payment_method_required'].includes(r.recurring_state))||
    (outstanding&&!['pending','failed','past_due'].includes(outstanding.status));
  $('payment-consent').hidden=$('payment-begin').hidden;
  $('payment-recurring-consent').hidden=$('payment-begin').hidden||!enrollmentMonthly;
  optionFieldset.hidden=!canChoose||$('payment-begin').hidden;
  if(!optionFieldset.hidden){
   monthlyOption.checked=!prepaid;
   prepaidOption.checked=prepaid;
   $('payment-option-monthly-text').textContent=price(options.monthly.initial_amount_cents)+' per month (default)';
   $('payment-option-prepaid-text').textContent=price(options.prepaid.initial_amount_cents)+
    (acceptanceEnrollment(r)?' up front for the first three months, then ':' at signup for the first three months, then ')+
    price(r.monthly_amount_cents)+' per month';
  }
  $('payment-cancel-recurring').hidden=!enrollmentMonthly||!['active','subscription_processing','attention','payment_method_required'].includes(r.recurring_state);
  const firstPaymentConfirmed=enrollmentMonthly&&['paid','settled'].includes(r.schedule.find(i=>i.number===1)?.status);
  $('payment-enrollment-return').hidden=r.product!=='program_plan'||!(['paid','settled'].includes(r.status)||firstPaymentConfirmed);
  if(r.provider_mode==='sandbox')$('payment-description').textContent='TEST checkout · Use a test card only · '+r.description;
  $('payment-begin').textContent=(r.provider_mode==='sandbox'?'TEST · ':'')+'Continue to Secure Card Entry';
  status(label(paymentLabels,r.status,checkStatus));
  if(!$('payment-begin').hidden&&(r.payment_outcome==='failed'||invoice&&r.status==='failed'))status('Your card was declined. You can use another card.');
  else if(firstPaymentConfirmed&&r.recurring_state==='active'&&r.status!=='review')status(billingInterval(r)===1?'Your first payment was received and automatic monthly payments are active.':'Your first payment was received and automatic payments are active.');
 }
 async function run(fn){
  if(busy)return;
  busy=true;
  optionFieldset.disabled=true;
  const buttons=Array.from(document.querySelectorAll('button')).filter(button=>!button.closest('.nmi-card-entry')&&!button.disabled);
  buttons.forEach(button=>button.disabled=true);
  status('Working securely…');
  try{await fn();}catch(error){status(error instanceof CheckoutMessage?error.message:unavailable);}finally{
   busy=false;
   optionFieldset.disabled=false;
   buttons.forEach(button=>button.disabled=false);
  }
 }
 function paymentConsent(){
  if(!nmiRequest(current))throw new CheckoutMessage(messages.country_route_unavailable);
  if(!$('consent').checked)throw new CheckoutMessage('Please review and authorize the displayed payment schedule.');
  if(current?.invoice)return {consent:true,invoice_amount_cents:invoiceAmount};
  if(!monthlyEnrollment(current))return {consent:true};
  if(!$('recurring-consent').checked)throw new CheckoutMessage('Authorize secure card storage and '+(billingInterval(current)===1?'monthly payments':'payments '+billingFrequency(current))+' to continue.');
  const terms=acceptanceEnrollment(current)&&enrollmentOptions(current)?.[checkoutOption];
  return {consent:true,recurring_consent:true,...(checkoutOption?{enrollment_payment_option:checkoutOption}:{}),
   ...(terms?{enrollment_initial_cents:terms.initial_amount_cents,enrollment_monthly_cents:current.monthly_amount_cents}:{})};
 }
 async function beginPayment(){
  const consent=paymentConsent();
  closeCard();
  const option=consent.enrollment_payment_option;
  const quotedAmount=enrollmentOptions(current)?.[option]?.initial_amount_cents;
  // Even a first-installment retry requires the verified payer after a decline.
  // Only the pinned acceptance link can use a verified payer on first entry.
  // Anonymous users may still check fields. Never retry a lost session anonymously.
  const payer=!staffCheckout&&window.RVA_PUBLIC_CONFIG?.testFieldsKeySha256&&
    acceptanceEnrollment(current)&&
    /^\/pay\/[A-Za-z0-9_-]{43}$/.test(location.pathname)&&!location.search&&!location.hash&&
    option&&monthlyEnrollment(current)&&current.recurring_state==='not_started'?{}:null;
  const linkOnly=useLinkOnly||(!payer&&monthlyEnrollment(current)&&current.recurring_state==='not_started');
  const form=await api('begin',consent,linkOnly,payer);
  paymentConsent();
  if(form?.gateway!=='nmi'||(sandboxOnly&&form.mode!=='sandbox')||
     (current.provider_mode&&form.mode!==current.provider_mode))throw new CheckoutMessage(messages.payments_unavailable);
  if(option&&(form.enrollment_payment_option!==option||form.initial_amount_cents!==quotedAmount)){
   throw new CheckoutMessage(messages.enrollment_payment_option_unavailable);
  }
  if(current?.invoice&&form.invoice_amount_cents!==invoiceAmount)throw new CheckoutMessage(messages.invoice_amount_changed);
  const invoiceAllowed=staffCheckout&&current.invoice&&current.product==='custom'&&current.plan==='one_time';
  const enrollmentAllowed=form.testEnrollmentReady===true&&payer?.id&&!current.invoice&&
    current.plan_code==='holistic_foundations_3_month'&&current.monthly_amount_cents===9900&&
    billingInterval(current)===1&&current.post_commitment_behavior==='continues_month_to_month'&&
    current.enrollment_payment_option_locked===false&&current.schedule.length===1&&
    current.schedule[0].status==='pending'&&current.schedule[0].amount_cents===9900;
  if(form.testCaptureReady===true&&(!(invoiceAllowed||enrollmentAllowed)||
     current.currency!=='CAD'||current.merchant_route!=='CA_NMI'||current.provider_mode!=='sandbox'||
     current.status!=='pending'||current.paid_cents!==0)){
   throw new CheckoutMessage(messages.payments_unavailable);
  }
  const entry=$('payment-card-entry');
  const mountRun=cardRun;
  entry.hidden=false;
  try {
   const dispose=await window.RVANmiCard.mount(entry,form,{
    buttonLabel:'Pay now',
    onError:message=>status(message==='Check your card details and try again.'?message:cardUnavailable),
    onToken:paymentToken=>{
     if(mountRun!==cardRun)return;
     return run(async()=>{
      const consent=paymentConsent();
      closeCard();
      try{
       render(await api('complete',{payment_token:paymentToken,...consent},linkOnly,payer));
      }catch(error){
       // A lost response may follow a successful charge. Require a fresh summary first.
       $('payment-begin').hidden=$('payment-consent').hidden=$('payment-recurring-consent').hidden=true;
       optionFieldset.hidden=true;
       throw error instanceof CheckoutMessage?error:new CheckoutMessage(checkStatus);
      }
     });
    },
   });
   if(mountRun!==cardRun){dispose();return;}
   disposeCard=dispose;
   status(window.RVA_PUBLIC_CONFIG?.testFieldsKeySha256&&form.testCaptureReady!==true?
    'Use a test card to check secure entry. No payment will be submitted.':
    'Enter your card details and select Pay now.');
  } catch {
   closeCard();
   throw new CheckoutMessage(cardUnavailable);
  }
 }
 async function stopAutomaticPayments(){
  const result=await api('cancel-recurring');
  const latest=await api('refresh').catch(()=>null);
  if(latest)render(latest);
  else{
   $('payment-cancel-recurring').hidden=true;
   $('payment-recurring').textContent=label(recurringStates,result.recurring_state,checkStatus);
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
