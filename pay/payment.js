(()=>{'use strict';
 const $=id=>document.getElementById(id),path=location.pathname.split('/').filter(Boolean),token=path[1],webinar=token==='webinar';
 const client=window.supabase?.createClient(window.RVA_PUBLIC_CONFIG.supabaseUrl,window.RVA_PUBLIC_CONFIG.supabaseKey);
 const itemId=!token&&window.RVA_PUBLIC_CONFIG?.commerceCatalogEnabled===true ? new URLSearchParams(location.search).get('item') : null;
 const money=(n,currency)=>'$'+(Number(n)/100).toFixed(2)+' '+currency;
 const nmiRequest=r=>['CA_NMI','US_NMI'].includes(r?.merchant_route);
 const monthlyEnrollment=r=>r?.product==='program_plan'&&r.plan==='monthly'&&nmiRequest(r);
 let busy=false,disposeCard,cardRun=0,current,selectedOption,checkoutOption;
 const optionFieldset=$('payment-enrollment-options');
 const monthlyOption=$('payment-option-monthly');
 const prepaidOption=$('payment-option-prepaid');
 const signIn='Sign in to your verified member account and return to this payment link.';
 const messages={link_unavailable:'This payment link is unavailable. Contact ReVitalized Academy for help.',payments_unavailable:'Checkout is not available yet. Please contact ReVitalized Academy.',country_route_unavailable:'Checkout is unavailable for this payment market and currency.',payment_processing:'Your payment is being checked. Please do not pay again. Use Check Payment Status or contact support.',existing_request_requires_recovery:'Please use your existing payment link or contact ReVitalized Academy for help.',sign_in_required:signIn,verified_sign_in_required:signIn,consent_required:'Review and authorize the payment terms to continue.',enrollment_payment_option_unavailable:'Use Check Payment Status to review the current payment terms or contact support.',nothing_due:'There is no payment due on this link.',webinar_full:'This webinar is full.',webinar_unconfigured:'Webinar checkout is not available yet.'};
 messages.enrollment_payment_option_locked=messages.enrollment_payment_option_unavailable;
 messages.item_not_available='This item changed or is no longer available. Refresh to see the current offer.';
 messages.item_market_unavailable='This item is unavailable in your account’s payment market.';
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
 async function api(action,data={}){
  const session=client?(await client.auth.getSession()).data.session:null;
  const res=await fetch('/api/payments/'+action,{method:'POST',headers:{'Content-Type':'application/json',...(session?{Authorization:'Bearer '+session.access_token}:{})},body:JSON.stringify({token:!webinar?token:undefined,...data}),cache:'no-store'});
  const j=await res.json();if(!res.ok)throw Error(messages[j.error]||'We could not complete this step. Please contact ReVitalized Academy before retrying a payment.');return j;
 }
 async function showCatalogItem(){
  if(!client)throw Error(messages.payments_unavailable);
  const [{data,error},{data:{session}}]=await Promise.all([client.rpc('selfserve_catalog'),client.auth.getSession()]);
  if(error)throw Error(messages.payments_unavailable);
  const item=data?.items?.find(entry=>entry.id===itemId.toLowerCase());
  if(!item)throw Error(messages.item_not_available);
  $('catalog-item-title').textContent=item.title;
  $('catalog-item-description').textContent=item.description;
  $('catalog-item-price').textContent=money(item.amount_cents,item.currency);
  $('catalog-item-entry').hidden=false;
  showBuyerControls(session);
 }
 function showBuyerControls(session){
  $('catalog-item-sign-in').hidden=Boolean(session);
  $('catalog-item-buy').hidden=!session;
  status(session?'Review your item before continuing.':'Sign in to buy this item.');
 }
 function enrollmentOptions(request){
  if(!monthlyEnrollment(request)||request.currency!=='CAD'||request.merchant_route!=='CA_NMI')return;
  const options=request.enrollment_payment_options;
  if(options?.monthly&&options.prepaid&&options.monthly.initial_amount_cents===request.monthly_amount_cents&&
     options.prepaid.initial_amount_cents===request.minimum_contract_amount_cents&&
     options.monthly.prepaid_months===1&&Number.isInteger(options.prepaid.prepaid_months)&&
     options.prepaid.prepaid_months>1&&options.prepaid.prepaid_months===request.minimum_commitment_months&&
     request.minimum_contract_amount_cents===request.minimum_commitment_months*request.monthly_amount_cents)return options;
 }
 function renderEnrollmentTerms(r,enabled,due,prepaid){
  const terms=$('payment-enrollment-terms'),price=n=>money(n,r.currency);
  terms.hidden=!enabled;
  terms.textContent='';
  $('payment-consent-text').textContent=enabled?
    'I authorize the payment due now of '+price(due?.amount_cents??r.monthly_amount_cents)+'.':
    'I authorize the displayed payment and, where applicable, the recurring or installment schedule using my securely stored payment method.';
  if(!enabled){
   if(r.product==='program_plan'&&r.plan==='one_time'&&r.coverage_months>0){
    terms.hidden=false;
    terms.textContent=`One prepaid term of ${r.coverage_months} ${r.coverage_months===1?'month':'months'}.`;
   }
   return;
  }
  const months=r.minimum_commitment_months,total=r.minimum_contract_amount_cents;
  if(months>1&&total>0){
   terms.append(prepaid?
    'The '+price(total)+' payment at signup covers the first '+months+' months. ':
    'Your initial commitment is '+months+' monthly payments totaling '+price(total)+'. ');
  }
  if(r.post_commitment_behavior==='continues_month_to_month'){
   terms.append('After the initial term, billing continues monthly without a new minimum commitment. ');
  }
  const agreement=document.createElement('a');
  agreement.href='/member/onboarding/';
  agreement.textContent='Review your signed agreement for cancellation terms.';
  terms.append(agreement);
  $('payment-recurring-consent-text').textContent=
    'I authorize ReVitalized Academy to store my payment method securely with its payment processor and charge '+price(r.monthly_amount_cents)+' each month'+
    (prepaid&&due?.number===1?' after the first '+months+' months are covered':'')+' under my signed agreement.';
 }
 function render(r,choice){
  closeCard();
  current=r;
  const enrollmentMonthly=monthlyEnrollment(r);
  const options=enrollmentOptions(r);
  selectedOption=options?(r.enrollment_payment_option_locked?r.enrollment_payment_option:choice??r.enrollment_payment_option) : undefined;
  if(options&&!Object.hasOwn(options,selectedOption))selectedOption='monthly';
  const prepaid=selectedOption==='prepaid';
  $('consent').checked=false;
  $('recurring-consent').checked=false;
  $('payment-details').hidden=false;$('payment-description').textContent=r.description;$('payment-date').textContent=r.event_date_label||'';$('payment-name').textContent=r.payer_name;
  $('payment-item-description').textContent=r.item_description||'';
  $('payment-item-description').hidden=!r.item_description;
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
  const prepaidMonths=options?.prepaid.prepaid_months===3?'three':options?.prepaid.prepaid_months;
  const values=[['Payment Plan',prepaid?`First ${prepaidMonths} months prepaid, then monthly`:r.plan==='monthly'?'Monthly recurring':r.plan==='installments'?r.schedule.length+' installments':'One payment'],
   [r.plan==='monthly'?'Monthly Payment':'Total Investment',price(r.monthly_amount_cents??r.contract_total_cents)],['Paid',price(paid)],['Scheduled',price(scheduledCents)],['Due Now',price(due?.amount_cents||0)],
   ['Remaining Balance',remaining===null?'Recurring monthly schedule':price(remaining)],['Next Payment',r.next_due_at?new Date(r.next_due_at).toLocaleDateString():'None scheduled']];
  $('payment-totals').replaceChildren();for(const[k,v]of values){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=k;dd.textContent=v;$('payment-totals').append(dt,dd);}
  $('payment-schedule').replaceChildren();for(const i of schedule){const li=document.createElement('li');li.textContent=price(i.amount_cents)+' — '+new Date(i.due_at).toLocaleDateString()+' — '+i.status.replaceAll('_',' ');$('payment-schedule').append(li);}
  $('payment-recurring').textContent=enrollmentMonthly?
    (prepaid&&r.recurring_state==='not_started'?`Automatic monthly payments begin after the first ${prepaidMonths} months.`:
      recurringStates[r.recurring_state]||'Check your payment status for monthly billing details.'):
    r.plan==='monthly'?'Recurring monthly billing: '+price(r.monthly_amount_cents)+'. Status: '+r.recurring_state+'.':'';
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
   $('payment-option-prepaid-text').textContent=price(options.prepaid.initial_amount_cents)+` at signup for the first ${prepaidMonths} months, then `+price(r.monthly_amount_cents)+' per month';
  }
  $('payment-update-card').hidden=r.plan==='one_time'||nmiRequest(r);
  $('payment-cancel-recurring').hidden=!enrollmentMonthly||!['active','subscription_processing','attention','payment_method_required'].includes(r.recurring_state);
  const firstPaymentConfirmed=enrollmentMonthly&&['paid','settled'].includes(r.schedule.find(i=>i.number===1)?.status);
  $('payment-enrollment-return').hidden=r.product!=='program_plan'||!(['paid','settled'].includes(r.status)||firstPaymentConfirmed);
  if(r.provider_mode==='sandbox')$('payment-description').textContent='Sandbox — '+r.description;
  status(['paid','settled'].includes(r.status)?'Payment received. Thank you.':r.status==='review'?'Your payment requires review. Please contact ReVitalized Academy before paying again.':'Payment status: '+r.status.replaceAll('_',' ')+'.');
  if(r.payment_outcome==='failed')status('Your card was declined. You can use another card.');
  else if(firstPaymentConfirmed&&r.recurring_state==='active'&&r.status!=='review')status('Your first payment was received and automatic monthly payments are active.');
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
 function providerPost(form){
  if(!/^https:\/\/(test|accept)\.authorize\.net\/(payment\/payment|customer\/(addPayment|manage))$/.test(form.url)||typeof form.token!=='string')throw Error('Secure card entry is unavailable.');
  const f=document.createElement('form');f.method='POST';f.action=form.url;const input=document.createElement('input');input.type='hidden';input.name='token';input.value=form.token;f.append(input);document.body.append(f);f.submit();
 }
 function paymentConsent(){
  if(!$('consent').checked)throw Error('Please review and authorize the displayed payment schedule.');
  if(!monthlyEnrollment(current))return {consent:true};
  if(!$('recurring-consent').checked)throw Error('Authorize secure card storage and monthly payments to continue.');
  return {consent:true,recurring_consent:true,...(checkoutOption?{enrollment_payment_option:checkoutOption}:{})};
 }
 async function beginPayment(){
  const consent=paymentConsent();
  const option=consent.enrollment_payment_option;
  const quotedAmount=enrollmentOptions(current)?.[option]?.initial_amount_cents;
  const form=await api('begin',consent);
  paymentConsent();
  if(option&&(form.gateway!=='nmi'||form.enrollment_payment_option!==option||form.initial_amount_cents!==quotedAmount)){
   throw Error(messages.enrollment_payment_option_unavailable);
  }
  if(form.gateway!=='nmi'){providerPost(form);return;}
  const entry=$('payment-card-entry');
  closeCard();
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
      render(await api('complete',{payment_token:paymentToken,...consent}));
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
 $('webinar-form').addEventListener('submit',e=>{e.preventDefault();run(async()=>{const data=Object.fromEntries(new FormData(e.target));data.nonce=crypto.randomUUID();const result=await api('webinar-start',data);location.assign(result.url);});});
 $('catalog-item-sign-in').addEventListener('submit',event=>{
  event.preventDefault();
  const form=event.currentTarget;
  run(async()=>{
   const {data,error}=await client.auth.signInWithPassword({email:form.elements.email.value.trim(),password:form.elements.password.value});
   form.elements.password.value='';
   if(error||!data.session)throw Error('Sign-in failed. Check your email and password.');
   showBuyerControls(data.session);
  });
 });
 $('catalog-item-buy').addEventListener('click',()=>run(async()=>{
  const result=await api('item-start',{item_id:itemId,nonce:crypto.randomUUID()});
  const destination=new URL(result.url,location.origin);
  if(destination.origin!==location.origin||!/^\/pay\/[A-Za-z0-9_-]{43}$/.test(destination.pathname))throw Error(messages.link_unavailable);
  location.assign(destination.href);
 }));
 $('payment-begin').addEventListener('click',()=>run(beginPayment));
 $('payment-refresh').addEventListener('click',()=>run(async()=>render(await api('refresh'),selectedOption)));
 $('payment-update-card').addEventListener('click',()=>run(async()=>providerPost(await api('update-card'))));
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
 if(webinar){$('webinar-entry').hidden=false;status('Canadian checkout — $50 CAD.');}
 else if(/^[A-Za-z0-9_-]{43}$/.test(token||''))run(async()=>render(await api(location.search?'refresh':'summary')));
 else if(/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(itemId||''))run(showCatalogItem);
 else status(messages.link_unavailable);
})();
