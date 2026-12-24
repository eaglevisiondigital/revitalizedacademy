(()=>{'use strict';const portal=window.RA_PORTAL;if(!portal)return;
 const section=document.getElementById('payment-requests-section'),list=document.getElementById('payment-requests-list'),status=document.getElementById('payment-requests-status'),button=document.getElementById('payment-request-create');
 let contact=null,generation=0,dialog=null;const money=(n,c='CAD')=>new Intl.NumberFormat(undefined,{style:'currency',currency:c}).format(Number(n)/100);
 const requestErrors={
  payments_unavailable:'Payment processing is unavailable for this plan and market.',
  provider_not_configured:'Payment processing is unavailable for this plan and market.',
  enrollment_region_unavailable:'Canadian checkout requires an eligible province or territory on the contact record. Checkout is unavailable in Quebec.',
  enrollment_link_recovery_unavailable:'Only an unpaid enrollment link with no active payment attempt can be recovered.',
  enrollment_payment_request_exists:'A payment request already exists for this enrollment. Use the original link or review the request with Finance.',
 };
 async function api(action,data,allowSession){
  const session=(await portal.authClient.auth.getSession()).data.session;
  if(!session||(allowSession&&!allowSession(session)))throw Error('Sign in again to continue.');
  const res=await fetch('/api/payments/'+action,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify(data),cache:'no-store'});const j=await res.json();if(!res.ok)throw Error(requestErrors[j.error]||'Payment request unavailable. Check contact scope, catalog configuration and the balanced schedule.');return j;}
 async function enrollment(contactId){const r=await portal.authClient.rpc('production_client_enrollment_state',{p_contact_id:contactId});if(r.error)throw r.error;return r.data;}
 const testOnly=()=>window.RVA_PUBLIC_CONFIG?.managedBillingOnly||window.RVA_PUBLIC_CONFIG?.paymentMode==='synthetic'||
  window.RVA_ENV?.paymentMode==='synthetic';
 // The lifecycle RPC is restricted to Owner/Admin. On the isolated billing
 // preview Financial can read an assigned activation through RLS and its
 // terms through the existing contact-scoped billing RPC. Neither creates a link.
 const financialPreview=()=>location.origin==='https://deploy-preview-350--revitalizedacademy.netlify.app'&&
  window.RVA_PUBLIC_CONFIG?.managedBillingOnly===true&&window.RVA_ENV?.appOrigin===location.origin&&
  window.RVA_ENV?.environment==='staging'&&window.RVA_ENV?.paymentMode==='synthetic'&&
  window.RVA_ENV?.projectRef==='nqijwrtgnivvkocwqkmh';
 async function assignedEnrollment(id,valid){
  const unavailable='Unable to verify one assigned Canadian TEST enrollment. Review the contact and approved plan.';
  if(!valid()||!['CA','Canada'].includes(contact.country))throw Error(unavailable);
  const {data:rows,error}=await portal.authClient.from('journey_enrollment_activations')
   .select('id,contact_id,journey_id,program_code,plan_code,commitment_months,payment_status')
   .eq('contact_id',id).limit(2);
  const row=rows?.[0];
  if(!valid()||error||!Array.isArray(rows)||rows.length!==1||!row?.id||row.contact_id!==id||!row.journey_id||
     row.program_code!=='holistic-foundations'||row.plan_code!=='holistic_foundations_3_month'||
     row.commitment_months!==3||row.payment_status!=='pending')throw Error(unavailable);
  const {data:terms,error:denied}=await portal.authClient.rpc('staff_enrollment_billing_summary',{p_journey_id:row.journey_id});
  if(!valid()||denied||terms?.id!==row.id||terms.program_code!==row.program_code||
     terms.payment_status!==row.payment_status||terms.commitment_months!==row.commitment_months||
     terms.billing_choice!=='monthly'||terms.currency!=='CAD'||terms.amount_cents!==9900)throw Error(unavailable);
  return {activation_id:row.id,plan_code:row.plan_code,market_code:'CA',currency:terms.currency,
   amount_cents:terms.amount_cents,billing_cadence:terms.billing_choice};
 }
 function paymentLink(url){
  const path=typeof url==='string'&&url.startsWith(location.origin+'/')?url.slice(location.origin.length):url;
  if(typeof path!=='string'||!/^\/pay\/[A-Za-z0-9_-]{43}$/.test(path)){
   throw Error('The private payment link could not be verified. Reopen the request.');
  }
  return url;
 }
 async function verifyCheckout(target,id,currency,expectedMode){
  target.dataset.checkoutSafety='';
  target.setAttribute('role','status');
  target.textContent='Checking payment safety…';
  let result;
  try{result=await api('staff-checkout-safety',{contact_id:id,currency});}
  catch{/* A disabled or unreachable service cannot certify a test link. */}
  if(result?.checkout==='test'&&(!expectedMode||expectedMode==='sandbox')){
   target.dataset.checkoutSafety='test';
   target.textContent='TEST · No live funds. Use only an approved test account.';
   return true;
  }
  if(result?.checkout==='live'&&!testOnly()&&(!expectedMode||expectedMode==='live')){
   target.textContent='LIVE · Completing checkout can move real money. Do not use for testing.';
   return true;
  }
  target.textContent='Cannot verify TEST or LIVE checkout. Link creation is disabled. Ask Finance to verify the payment service.';
  return false;
 }
 function clear(){generation++;contact=null;list.replaceChildren();status.textContent='';section.classList.add('hidden');dialog?.remove();dialog=null;}
 // A recurring program quote can hold the full period charge in the monthly amount field.
 function enrollmentInterval(row,cents){
  for(const value of [row.billing_interval_months,row.enrollment_plan?.billing_interval_months]){
   const interval=Number(value);
   if(Number.isSafeInteger(interval)&&interval>1)return interval;
  }
  // Older CAD program summaries omit the interval or default it to one.
  return row.currency==='CAD'&&Number(cents)===26700?3:1;
 }
 function requestPrice(r){
  if(r.contract_total_cents!==null)return money(r.contract_total_cents,r.currency);
  const amount=money(r.monthly_amount_cents,r.currency);
  const interval=r.product==='program_plan'?enrollmentInterval(r,r.monthly_amount_cents):1;
  if(interval>1)return amount+' every '+interval+' months';
  const upfront=r.enrollment_payment_options?.prepaid;
  if(r.product==='program_plan'&&r.plan_code==='holistic_foundations_3_month'&&r.currency==='CAD'&&
    r.monthly_amount_cents===9900&&r.enrollment_payment_option==='prepaid'&&
    upfront?.initial_amount_cents===26700&&upfront.prepaid_months===3){
   return money(upfront.initial_amount_cents,r.currency)+' up front for the first three months, then '+amount+'/month';
  }
  return amount+'/month';
 }
 async function load(){const g=++generation,id=contact?.id;list.replaceChildren();if(!id||!portal.hasPermission?.('finance.manage')){section.classList.add('hidden');return;}section.classList.remove('hidden');if(testOnly())button.textContent='TEST · Create Payment Request';button.disabled=!portal.hasPermission('finance.manage');status.textContent='Loading payment ledger…';try{const rows=await api('staff-list',{contact_id:id});if(g!==generation)return;for(const r of rows){const card=document.createElement('div');card.className='payment-request-summary';const title=document.createElement('strong');title.textContent=(r.provider_mode==='sandbox'?'TEST · No live funds · ':'')+r.description;const p=document.createElement('p');p.textContent='Plan: '+(r.plan_code||r.product)+' · Total: '+requestPrice(r)+' · Paid: '+money(r.paid_cents,r.currency)+' · '+r.status;card.append(title,p);if(r.product==='program_plan'&&['pending','failed'].includes(r.status)&&portal.hasPermission('finance.manage'))card.append(linkRecovery(r));list.append(card);}status.textContent=rows.length?'':'No payment requests yet.';}catch(e){if(g===generation)status.textContent=e.message;}}
 function linkRecovery({id,currency,provider_mode}){
  const actions=document.createElement('div');
  actions.className='payment-request-actions';
  if(provider_mode!=='sandbox'&&(testOnly()||provider_mode!=='live')){
   actions.textContent='Payment mode could not be verified. Link recovery is disabled.';
   return actions;
  }
  const recover=document.createElement('button');
  recover.type='button';
  recover.className='secondary-button';
  recover.textContent=(provider_mode==='sandbox'?'TEST · ':'')+'Recover payment link';
  const warning=document.createElement('span');
  warning.textContent='An older link for this request may stop working.';
  const confirm=document.createElement('button');
  confirm.type='button';
  confirm.className='secondary-button';
  confirm.textContent='Confirm recovery';
  const cancel=document.createElement('button');
  cancel.type='button';
  cancel.className='secondary-button';
  cancel.textContent='Cancel';
  let safety;
  recover.onclick=async()=>{
   if(!recover.isConnected||!portal.hasPermission?.('finance.manage'))return;
   // Each check owns its label. A late response after cancellation cannot
   // overwrite the current mode or re-enable the next confirmation.
   const check=document.createElement('strong');
   safety=check;
   confirm.disabled=true;
   actions.replaceChildren(safety,warning,confirm,cancel);
   const verified=await verifyCheckout(check,contact.id,currency,provider_mode);
   if(!check.isConnected||!portal.hasPermission?.('finance.manage'))return;
   confirm.disabled=!verified;
   (verified?confirm:cancel).focus();
  };
  cancel.onclick=()=>{actions.replaceChildren(recover);recover.focus();};
  confirm.onclick=async()=>{
   if(!confirm.isConnected||confirm.disabled||!portal.hasPermission?.('finance.manage'))return;
   confirm.disabled=true;
   cancel.disabled=true;
   status.textContent='Recovering private payment link…';
   try{
    const url=paymentLink((await api('staff-create',{recover_request_id:id})).url);
    if(!actions.isConnected||!portal.hasPermission?.('finance.manage'))return;
    const link=document.createElement('a');
    link.href=url;
    link.textContent=(provider_mode==='sandbox'?'TEST · ':'')+'Open payment link';
    const copy=document.createElement('button');
    copy.type='button';
    copy.className='secondary-button';
    copy.textContent='Copy payment link';
    copy.onclick=async()=>{
     if(!copy.isConnected||!portal.hasPermission?.('finance.manage'))return;
     try{await navigator.clipboard.writeText(url);status.textContent='Payment link copied.';}
     catch{status.textContent='Use Open payment link to access the private URL.';}
    };
    actions.replaceChildren(safety,link,copy);
    status.textContent='Payment link recovered.';
    link.focus();
   }catch(error){if(actions.isConnected)status.textContent=error.message;}
   finally{cancel.disabled=false;}
  };
  actions.append(recover);
  return actions;
 }
 async function open(expectedActivationId=null){if(!contact||!portal.hasPermission?.('finance.manage')||dialog)return;const id=contact.id,nonce=crypto.randomUUID();dialog=document.createElement('dialog');dialog.className='payment-request-dialog';dialog.innerHTML='<form><h2>Create Payment Request</h2><label>Product<select name="product" disabled><option value="program_plan">Current approved enrollment plan</option></select></label><label>Description<input name="description" maxlength="500" required></label><label>Market<input name="market" readonly></label><label>Currency<input name="currency" readonly></label><label><span data-amount-label>Amount</span><input name="total" type="number" min="0.01" step="0.01" required></label><label>Payment plan<select name="plan"><option value="one_time">One time</option><option value="monthly">Monthly recurring</option></select></label><div data-schedule></div><label>Optional link expiration<input name="expires" type="datetime-local"></label><label>Notes / Internal reference<textarea name="internal_reference" maxlength="1000"></textarea></label><p data-gate></p><p data-status role="status" aria-live="polite"></p><div class="payment-request-actions"><button type="submit">Create Secure Payment Link</button><button type="button" data-close>Cancel</button></div></form>';
 const paymentDialog=dialog,form=paymentDialog.querySelector('form'),fields=form.elements;
 const financial=financialPreview()&&portal.currentStaffRole?.()==='financial';
 const session=financial&&portal.captureStaffSession?.();
 const valid=()=>dialog===paymentDialog&&contact?.id===id&&portal.hasPermission?.('finance.manage')&&
  (!financial||(financialPreview()&&session&&portal.isStaffSessionCurrent?.(session)&&
    portal.currentStaffRole?.()==='financial'&&portal.hasPermission?.('crm.view')));
 const info=form.querySelector('[data-status]'),gate=form.querySelector('[data-gate]'),schedule=form.querySelector('[data-schedule]');
 const submit=form.querySelector('[type=submit]');
 let current=null,submitting=false;
 function closeDialog(){
  paymentDialog.remove();
  if(dialog===paymentDialog)dialog=null;
 }
 const cents=s=>{if(!/^\d+(\.\d{1,2})?$/.test(s))throw Error('Use an amount with at most two decimal places.');const[a,b='']=s.split('.');return Number(a)*100+Number(b.padEnd(2,'0'));};
 function showSchedule(){
  const row=document.createElement('div');
  row.className='payment-request-row';
  row.innerHTML='<label>Amount<input data-amount type="number" step="0.01" min="0.01" readonly></label><label>Due date<input data-date type="datetime-local" required></label>';
  row.querySelector('[data-amount]').value=fields.total.value;
  const date=new Date();
  date.setMinutes(date.getMinutes()-date.getTimezoneOffset());
  row.querySelector('[data-date]').value=date.toISOString().slice(0,16);
  schedule.replaceChildren(row);
 }
 function showExternalPaymentLink(selected,user){
  const currentStaff=()=>dialog===paymentDialog&&paymentDialog.isConnected&&contact?.id===id&&user&&
    portal.currentUserId?.()===user&&['owner','admin'].includes(portal.currentStaffRole?.())&&portal.hasPermission?.('finance.manage')===true;
  if(!currentStaff())return closeDialog();
  const plan=selected.external_payment,waived=selected.payment_status==='waived';
  const {activation_id:activation,currency}=selected;
  const node=(tag,text)=>{const element=document.createElement(tag);element.textContent=text;return element;};
  const title=node('h2','Member payment link');
  const close=node('button','Close');close.type='button';close.dataset.close='';close.onclick=closeDialog;
  if(waived&&(!activation||plan||currency!=='CAD'||selected.amount_cents!==0||selected.verified_zero_due!==true)){
   const blocked=node('p','Payment waiver could not be verified. No charge is available. '+(selected.signing_blocker||'Review the enrollment and verify trial or complimentary access.'));
   blocked.dataset.waivedEnrollment='';
   paymentDialog.replaceChildren(title,blocked,close);
   return close.focus();
  }
  if(!waived&&plan?.supersession!==true)throw Error('This enrollment is paid externally. Review the saved schedule.');
  const paid=waived?0:plan.paid_cents,due=waived?0:plan.due_today_cents;
  const online=plan?.gateway_paid_cents??0;
  if(!waived&&(!activation||currency!==plan.currency||!['CAD','USD','GBP'].includes(currency)||
    ![paid,due,online,plan.total_cents,plan.balance_cents].every(Number.isSafeInteger)||online<0||online>paid||plan.total_cents<=0||
    paid<0||plan.balance_cents!==plan.total_cents-paid||due<0||due>plan.balance_cents)){
   throw Error('Unable to verify the amount due. Refresh the enrollment.');
  }
  const display=new Intl.NumberFormat('en-CA',{style:'currency',currency,currencyDisplay:'narrowSymbol'});
  const amount=cents=>currency+' '+display.format(cents/100);
  const summary=node('p',(selected.program_name||'Enrollment')+' · '+(waived?'Payment waived':
   amount(paid-online)+' paid externally · '+(online?amount(online)+' paid online · ':'')+amount(plan.balance_cents)+' remaining'));
  const today=node('strong','Due today · '+amount(due));
  const message=node('p','');message.dataset.enrollmentLinkStatus='';message.setAttribute('role','status');
  const safety=node('strong','');
  const actions=document.createElement('div');actions.className='payment-request-actions';
  const create=node('button',due===0?'Create member statement link':'Create payment link');
  create.type='button';create.dataset.createEnrollmentLink='';
  paymentDialog.replaceChildren(title,summary,today);
  if(due>0&&(selected.agreement_status!=='signed'||selected.activation_status!=='active'||selected.member_access!=='active'||
      currency!=='CAD'||selected.market_code!=='CA')){
   message.textContent=selected.signing_blocker||'A payment link requires a signed agreement and active Canadian enrollment with CAD billing.';
   paymentDialog.append(message,close);
   return close.focus();
  }
  let custom,reason;
  if(due===0){
   paymentDialog.append(node('p','The member must sign in to view this statement. It cannot collect a payment.'));
  }else{
   create.disabled=true;
   paymentDialog.append(safety);
   paymentDialog.append(node('p','Leave both fields blank to request the amount due today. A smaller request leaves the unpaid balance due.'));
   const amountLabel=node('label','Optional amount in CAD, from $0.01 up to '+amount(due));
   custom=document.createElement('input');custom.inputMode='decimal';custom.dataset.linkAmount='';
   amountLabel.append(custom);
   const reasonLabel=node('label','Reason for a custom amount (at least 12 characters)');
   reason=document.createElement('textarea');reason.maxLength=1000;reason.dataset.linkReason='';
   reasonLabel.append(reason);
   paymentDialog.append(amountLabel,reasonLabel);
  }
  actions.append(create,close);
  paymentDialog.append(message,actions);
  if(due>0)verifyCheckout(safety,id,currency).then(verified=>{
   if(!currentStaff())return;
   if(verified&&safety.dataset.checkoutSafety==='test')create.textContent='TEST · Create payment link';
   create.disabled=!verified;
  });
  create.focus();
  create.onclick=async()=>{
   if(create.disabled)return;
   if(!currentStaff())return closeDialog();
   const entered=custom?.value,note=reason?.value.trim()||null;
   let requested=null;
   if(entered){
    try{requested=cents(entered.trim());}catch(error){message.textContent=error.message;return custom.focus();}
    if(!Number.isSafeInteger(requested)||requested<1||requested>due){
     message.textContent='Enter an amount from $0.01 up to '+amount(due)+'.';return custom.focus();
    }
    if(!note||note.length<12||note.length>1000||note.replace(/\s/g,'').length<6){
     message.textContent='Give a reason of at least 12 characters for the custom amount.';return reason.focus();
    }
   }else if(note){
    message.textContent='Enter a custom amount or clear the reason to use the full amount due.';return custom.focus();
   }
   create.disabled=true;
   if(custom)custom.disabled=reason.disabled=true;
   message.textContent='Verifying the balance and creating a private link…';
   const failed='Could not verify the link. Refresh the enrollment and check existing requests before trying again.';
   try{
    const {data,error}=await portal.authClient.rpc('issue_enrollment_payment_link',{
     p_contact_id:id,p_activation_id:activation,p_expected_paid_cents:paid,p_expected_due_cents:due,
     p_amount_cents:requested,p_reason:note,
    });
    if(!currentStaff())return closeDialog();
    if(error){
     message.textContent=['22023','40001','42501'].includes(error.code)&&error.message?error.message:failed;
     return;
    }
    const validPath=due===0?
     data?.kind==='statement'&&/^\/member\/#payment\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(data.path):
     data?.kind==='payment'&&/^\/pay\/[A-Za-z0-9_-]{43}$/.test(data.path);
    const expires=new Date(data?.expires_at);
    if(!validPath||typeof data.path!=='string'||data.currency!==currency||data.amount_cents!==(requested??due)||
       typeof data.expires_at!=='string'||!(expires>Date.now())){
     message.textContent=failed;return;
    }
    const url=location.origin+data.path;
    const link=node('a',url);link.href=url;link.dataset.issuedEnrollmentLink='';
    const copy=node('button','Copy link');copy.type='button';copy.dataset.copyEnrollmentLink='';
    copy.onclick=async()=>{
     if(!currentStaff())return closeDialog();
     try{await navigator.clipboard.writeText(url);message.textContent='Private link copied.';}
     catch{message.textContent='Select and copy the private link above.';link.focus();}
    };
    actions.replaceChildren(copy,close);
    const details=node('p',(due===0?'Statement':'Payment request')+' · '+amount(data.amount_cents)+' · Expires '+expires.toLocaleString());
    message.before(details,link);
    message.textContent='Share this private link only with the intended member.';
    copy.focus();
    if(due>0)await load();
   }catch{
    if(!currentStaff())return closeDialog();
    message.textContent=failed;
   }
  };
 }
 async function loadEnrollment(){
  submit.disabled=true;
  fields.plan.disabled=true;
  for(const field of [fields.description,fields.market,fields.currency,fields.total])field.readOnly=true;
  const user=portal.currentUserId?.();
  const selected=financial?await assignedEnrollment(id,valid):await enrollment(id);
  if(dialog!==paymentDialog)return;
  if(!valid())return closeDialog();
  if(expectedActivationId&&expectedActivationId!==selected?.activation_id)throw Error('The enrollment changed. Refresh its status before creating a link.');
  if(selected?.supersession&&!selected.external_payment)throw Error('Unable to verify the corrected payment schedule. Refresh the enrollment.');
  if(selected?.external_payment||selected?.payment_status==='waived')return showExternalPaymentLink(selected,user);
  if(!selected?.plan_code)throw Error('Save an approved enrollment plan first.');
  current=selected;
  fields.description.value=current.plan_code;
  fields.market.value=current.market_code;
  fields.currency.value=current.currency;
  fields.total.value=(current.amount_cents/100).toFixed(2);
  fields.plan.value=current.billing_cadence==='monthly'?'monthly':'one_time';
  gate.textContent='Price, currency, route, commitment and eligibility will be re-resolved by the server. Agreement and payment gates still apply.';
  const recurring=fields.plan.value==='monthly';
  const interval=recurring?enrollmentInterval(current,current.amount_cents):1;
  const period=interval>1?'every '+interval+' months':'';
  // Keep the server plan code unchanged. Only the displayed charge frequency changes.
  if(period)fields.plan.selectedOptions[0].textContent='Recurring '+period;
  form.querySelector('[data-amount-label]').textContent=period?'Payment '+period:recurring?'Monthly payment':'Amount';
  if(recurring)gate.append(' The payment link shows the initial charge and asks the client to authorize '+
    (period?'billing '+period:'monthly billing')+'.');
  const missingProvince=current.market_code==='CA'&&!contact.state?.trim();
  if(missingProvince)gate.textContent=requestErrors.enrollment_region_unavailable;
  showSchedule();
  const safety=document.createElement('strong');
  form.querySelector('h2').after(safety);
  const verified=await verifyCheckout(safety,id,current.currency);
  if(!valid())return closeDialog();
  if(verified&&safety.dataset.checkoutSafety==='test')submit.textContent='TEST · Create Secure Payment Link';
  submit.disabled=!verified||missingProvince;
 }
 form.querySelector('[data-close]').addEventListener('click',closeDialog);
 paymentDialog.addEventListener('cancel',closeDialog);
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(submitting||submit.disabled||!current||!valid())return;
  if(current?.market_code==='CA'&&!contact.state?.trim()){
   info.textContent=requestErrors.enrollment_region_unavailable;
   info.scrollIntoView({block:'nearest'});
   return;
  }
  submitting=true;
  submit.disabled=true;
  info.textContent='Creating secure link…';
  try{
   const data={
    contact_id:id,nonce,product:'program_plan',activation_id:current.activation_id,
    plan_code:current.plan_code,description:fields.description.value,
    country:fields.market.value,currency:fields.currency.value,
    plan:fields.plan.value,total_cents:cents(fields.total.value),
    expires_at:fields.expires.value?new Date(fields.expires.value).toISOString():null,
    internal_reference:fields.internal_reference.value,
    schedule:Array.from(schedule.children,row=>({
     amount_cents:cents(row.querySelector('[data-amount]').value),
     due_at:new Date(row.querySelector('[data-date]').value).toISOString(),
    })),
   };
   if(data.schedule.reduce((sum,item)=>sum+item.amount_cents,0)!==data.total_cents)throw Error('Schedule must exactly equal the total.');
   const result=await api('staff-create',data,financial?auth=>valid()&&auth.user?.id===session.userId:undefined);
   if(!valid())return closeDialog();
   const url=paymentLink(result.url);
   const safety=form.querySelector('[data-checkout-safety]');
   form.replaceChildren();
   const title=document.createElement('h2');title.textContent='Payment Request Created';
   const link=document.createElement('a');link.href=url;link.textContent=url;
   const p=document.createElement('p');p.textContent='Copy this private link for the intended payer. The link is shown once.';
   const close=document.createElement('button');close.type='button';close.textContent='Close';close.onclick=closeDialog;
   form.append(title,safety,p,link,close);
   await load();
  }catch(error){
   if(dialog===paymentDialog){
    info.textContent=error.message;
    info.scrollIntoView({block:'nearest'});
   }
  }finally{
   submitting=false;
   submit.disabled=false;
  }
 });
 document.body.append(paymentDialog);
 paymentDialog.showModal();
 try{await loadEnrollment();}
 catch(error){if(dialog===paymentDialog)info.textContent=error.message;}
 }
 button.addEventListener('click',()=>open().catch(e=>status.textContent=e.message));
 document.addEventListener('ra:lifecycle-payment-requested',event=>{
  if(!contact||contact.id!==event.detail?.contactId)return;
  open(event.detail.activationId).catch(error=>status.textContent=error.message);
 });
 document.addEventListener('ra:lifecycle-enrollment-saved',event=>{
  if(!contact||contact.id!==event.detail?.contactId)return;
  // Discard stale amounts and recovered links when enrollment terms change.
  dialog?.remove();
  dialog=null;
  load();
 });
 document.addEventListener('ra:contact-opened',e=>{clear();contact=e.detail.contact;load();});document.addEventListener('ra:contact-closed',clear);document.addEventListener('ra:permissions-loaded',()=>{if(contact)load();});for(const e of ['ra:staff-access-reset','ra:identity-reset','ra:permissions-reset'])document.addEventListener(e,clear);portal.authClient.auth.onAuthStateChange?.(event=>{if(['SIGNED_OUT','USER_UPDATED'].includes(event))clear();});
})();
