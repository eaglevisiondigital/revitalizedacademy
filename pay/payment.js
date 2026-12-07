(()=>{'use strict';
 const $=id=>document.getElementById(id),path=location.pathname.split('/').filter(Boolean),token=path[1],webinar=token==='webinar';
 const client=window.supabase?.createClient(window.RVA_PUBLIC_CONFIG.supabaseUrl,window.RVA_PUBLIC_CONFIG.supabaseKey);
 const money=(n,currency)=>'$'+(Number(n)/100).toFixed(2)+' '+currency;
 const nmiRequest=r=>['CA_NMI','US_NMI'].includes(r?.merchant_route);
 const monthlyEnrollment=r=>r?.product==='program_plan'&&r.plan==='monthly'&&nmiRequest(r);
 let busy=false,disposeCard,cardRun=0,current;
 const signIn='Sign in to your verified member account and return to this payment link.';
 const messages={link_unavailable:'This payment link is unavailable. Contact ReVitalized Academy for help.',payments_unavailable:'Checkout is not available yet. Please contact ReVitalized Academy.',country_route_unavailable:'Checkout is unavailable for this payment market and currency.',payment_processing:'Your payment is being checked. Please do not pay again. Use Check Payment Status or contact support.',existing_request_requires_recovery:'Please use your existing payment link or contact ReVitalized Academy for help.',sign_in_required:signIn,verified_sign_in_required:signIn,consent_required:'Review and authorize the payment terms to continue.',nothing_due:'There is no payment due on this link.',webinar_full:'This webinar is full.',webinar_unconfigured:'Webinar checkout is not available yet.'};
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
 function renderEnrollmentTerms(r,enabled){
  const terms=$('payment-enrollment-terms'),price=n=>money(n,r.currency);
  terms.hidden=!enabled;
  terms.textContent='';
  $('payment-consent-text').textContent=enabled?
    'I authorize the payment due now of '+price(r.monthly_amount_cents)+'.':
    'I authorize the displayed payment and, where applicable, the recurring or installment schedule using my securely stored payment method.';
  if(!enabled)return;
  const months=r.minimum_commitment_months,total=r.minimum_contract_amount_cents;
  if(months>1&&total>0){
   terms.append('Your initial commitment is '+months+' monthly payments totaling '+price(total)+'. ');
  }
  if(r.post_commitment_behavior==='continues_month_to_month'){
   terms.append('After the initial term, billing continues monthly without a new minimum commitment. ');
  }
  const agreement=document.createElement('a');
  agreement.href='/member/onboarding/';
  agreement.textContent='Review your signed agreement for cancellation terms.';
  terms.append(agreement);
  $('payment-recurring-consent-text').textContent=
    'I authorize ReVitalized Academy to store my payment method securely with its payment processor and charge '+price(r.monthly_amount_cents)+' each month under my signed agreement.';
 }
 function render(r){
  closeCard();
  current=r;
  const enrollmentMonthly=monthlyEnrollment(r);
  $('consent').checked=false;
  $('recurring-consent').checked=false;
  $('payment-details').hidden=false;$('payment-description').textContent=r.description;$('payment-date').textContent=r.event_date_label||'';$('payment-name').textContent=r.payer_name;
  const price=n=>money(n,r.currency);
  const paid=Number(r.paid_cents),remaining=r.contract_total_cents===null?null:Math.max(0,r.contract_total_cents-paid);
  const due=r.schedule.find(i=>['pending','failed','past_due'].includes(i.status)&&new Date(i.due_at)<=new Date());
  const values=[['Payment Plan',r.plan==='monthly'?'Monthly recurring':r.plan==='installments'?r.schedule.length+' installments':'One payment'],
   [r.plan==='monthly'?'Monthly Payment':'Total Investment',price(r.monthly_amount_cents??r.contract_total_cents)],['Paid',price(paid)],['Scheduled',price(r.scheduled_cents)],['Due Now',price(due?.amount_cents||0)],
   ['Remaining Balance',remaining===null?'Recurring monthly schedule':price(remaining)],['Next Payment',r.next_due_at?new Date(r.next_due_at).toLocaleDateString():'None scheduled']];
  $('payment-totals').replaceChildren();for(const[k,v]of values){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=k;dd.textContent=v;$('payment-totals').append(dt,dd);}
  $('payment-schedule').replaceChildren();for(const i of r.schedule){const li=document.createElement('li');li.textContent=price(i.amount_cents)+' — '+new Date(i.due_at).toLocaleDateString()+' — '+i.status.replaceAll('_',' ');$('payment-schedule').append(li);}
  $('payment-recurring').textContent=enrollmentMonthly?
    (recurringStates[r.recurring_state]||'Check your payment status for monthly billing details.'):
    r.plan==='monthly'?'Recurring monthly billing: '+price(r.monthly_amount_cents)+'. Status: '+r.recurring_state+'.':'';
  renderEnrollmentTerms(r,enrollmentMonthly);
  $('payment-disclosure').textContent=r.checkout_disclosure||'';
  $('payment-terms').replaceChildren();for(const[label,url]of [['Terms / Cancellation',r.terms_url],['Refund Policy',r.refund_url]])if(url&&/^https:\/\//.test(url)){const a=document.createElement('a');a.textContent=label;a.href=url;a.target='_blank';a.rel='noopener noreferrer';$('payment-terms').append(a,document.createTextNode(' '));}
  const complete=r.schedule.every(i=>['paid','settled','refunded','voided'].includes(i.status));
  const outstanding=r.schedule.find(i=>!['paid','settled','refunded','voided'].includes(i.status));
  $('payment-begin').hidden=complete||(enrollmentMonthly&&!due)||
    (r.plan==='monthly'&&['active','subscription_processing','attention','cancelled'].includes(r.recurring_state))||
    (outstanding&&!['pending','failed','past_due'].includes(outstanding.status));
  $('payment-consent').hidden=$('payment-begin').hidden;
  $('payment-recurring-consent').hidden=$('payment-begin').hidden||!enrollmentMonthly;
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
  const buttons=Array.from(document.querySelectorAll('button')).filter(button=>!button.closest('.nmi-card-entry')&&!button.disabled);
  buttons.forEach(button=>button.disabled=true);
  status('Working securely…');
  try{await fn();}catch(error){status(error.message);}finally{
   busy=false;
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
  return {consent:true,recurring_consent:true};
 }
 async function beginPayment(){
  const form=await api('begin',paymentConsent());
  paymentConsent();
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
 $('payment-begin').addEventListener('click',()=>run(beginPayment));
 $('payment-refresh').addEventListener('click',()=>run(async()=>render(await api('refresh'))));
 $('payment-update-card').addEventListener('click',()=>run(async()=>providerPost(await api('update-card'))));
 $('consent').addEventListener('change',consentChanged);
 $('recurring-consent').addEventListener('change',consentChanged);
 $('payment-cancel-recurring').addEventListener('click',()=>{
  if(window.confirm('Stop future automatic payments? Your signed agreement still applies. A payment already processing can still complete.')){
   run(stopAutomaticPayments);
  }
 });
 if(webinar){$('webinar-entry').hidden=false;status('Canadian checkout — $50 CAD.');}else if(/^[A-Za-z0-9_-]{43}$/.test(token||''))run(async()=>render(await api(location.search?'refresh':'summary')));else status(messages.link_unavailable);
})();
