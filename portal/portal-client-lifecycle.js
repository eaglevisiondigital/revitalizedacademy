/* Client enrollment lifecycle. Catalog and readiness values are server authoritative. */
(() => {
  'use strict';
  const portal=window.RA_PORTAL;if(!portal)return;
  const client=portal.authClient,el=id=>document.getElementById(id);
  const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
  const allowed=key=>['owner','admin'].includes(portal.currentStaffRole?.())&&portal.hasPermission?.(key)===true;
  const backofficeEnabled = window.RVA_ENV?.backofficeEnrollmentEnabled === true;
  const catalogEnabled = window.RVA_ENV?.commerceCatalogEnabled === true;
  const useSavedTerms = backofficeEnabled || catalogEnabled;
  let epoch=0,contact=null,state=null,options=null,requestedPlan=null,creationRequest=null,creationPayload=null;
  let enrollmentOutcome = null;
  let invoiceNonce = null;
  const status=(id,message)=>{const target=el(id);if(target)target.textContent=message||'';};
  async function rpc(name,args){const r=await client.rpc(name,args);if(r.error)throw r.error;return r.data;}
  function close(){
    epoch++;
    const modal=el('lifecycle-create-modal'),form=el('lifecycle-create-form');
    if(modal)modal.hidden=true;
    if(form)form.reset();
    if(el('lifecycle-referral'))conditional();
    creationRequest=null;creationPayload=null;status('lifecycle-create-status','');
  }
  function reset(){
    close();contact=null;state=null;options=null;requestedPlan=null;
    enrollmentOutcome = null;
    invoiceNonce = null;
    renderEnrollmentOutcomes();
    showOutcomeStatus('');
    const section=el('client-lifecycle-section'),summary=el('lifecycle-state'),form=el('lifecycle-enrollment-form'),plan=el('lifecycle-plan');
    if(section)section.hidden=true;
    if(summary)summary.replaceChildren();
    if(form)form.hidden=true;
    if(plan)plan.replaceChildren(new Option('Choose an approved plan',''));
  }
  function valid(run,id,user){return run===epoch&&contact?.id===id&&portal.currentUserId()===user&&allowed('finance.manage');}
  const money=(amount,currency)=>new Intl.NumberFormat(undefined,{style:'currency',currency}).format(Number(amount)/100);
  function planText(plan){
    const price=money(plan.amount_cents,plan.currency);
    if(!useSavedTerms){
      if(plan.plan_code==='holistic_foundations_monthly_flex')return `${price}/month · flexible monthly`;
      if(plan.plan_code==='holistic_foundations_3_month')return `${price}/month · 3-month minimum (${money(plan.minimum_contract_amount_cents,plan.currency)} minimum)`;
      return `${price}/year · one annual payment · 12-month coverage`;
    }
    const term=plan.minimum_commitment_months;
    const billing=plan.billing_cadence==='monthly'?
      `${price}/month · ${term}-month minimum`:
      `${price} one time · ${plan.coverage_months||term}-month term`;
    return `${plan.display_name} · ${billing}`;
  }
  function selectedPlan(){return options?.plans?.find(plan=>plan.plan_code===el('lifecycle-plan').value)||null;}
  function renderPlanDetail(){
    const plan=selectedPlan(),box=el('lifecycle-plan-detail'),override=el('lifecycle-annual-override');box.replaceChildren();override.hidden=true;
    if(!plan)return;
    box.append(node('strong',planText(plan)),node('p',plan.description||''));
    const eligibility=plan.eligibility||{};
    if(plan.plan_code==='holistic_foundations_annual_established'){
      box.append(node('p',eligibility.eligible?`Annual Discount Eligible (${eligibility.qualifying_months||0} qualifying months).`:`Annual plan unavailable: ${eligibility.reason||'six qualifying months required'}.`));
      override.hidden=!!eligibility.eligible;
    }
    if(plan.checkout_state==='configuration_pending')box.append(node('p','Payment configuration pending for this market. Enrollment intent may be saved; checkout is unavailable.'));
    else if(state?.agreement_publication_status==='held')box.append(node('p','Agreement publication is held. You can save the enrollment intent.'));
    else box.append(node('p','Save the enrollment, then prepare the required agreement.'));
  }
  const planIneligible=plan=>plan.eligibility?.eligible===false||
    (plan.plan_code==='holistic_foundations_annual_established'&&!plan.eligibility?.eligible);
  function renderOptions(){
    const select=el('lifecycle-plan');
    const requested=options?.plans?.find(plan=>plan.plan_code===requestedPlan?.selected_plan_code&&
      plan.currency===requestedPlan?.selected_plan_currency&&!planIneligible(plan));
    const current=state?.plan_code||select.value||requested?.plan_code;
    select.replaceChildren(new Option('Choose an approved plan',''));
    for(const plan of options?.plans||[]){const option=new Option(planText(plan),plan.plan_code);option.disabled=planIneligible(plan);select.add(option);}
    if([...select.options].some(o=>o.value===current&&!o.disabled))select.value=current;renderPlanDetail();
    if(!state?.enrollment_created&&requestedPlan?.selected_plan_code&&!requested&&!select.value){
      el('lifecycle-plan-detail').append(node('p','The requested plan has changed or is unavailable in this market. Confirm a current choice with the applicant.'));
    }
  }
  function canRequestEnrollmentPayment(){
    return Boolean(state?.activation_id) && state.agreement_mapping_ready===true && ['signed','waived'].includes(state.agreement_status) &&
      state.payment_satisfied!==true && !['inactive','suspended'].includes(state.member_access);
  }
  function canCreateEnrollmentInvoice() {
    return Boolean(state?.activation_id && state.amount_cents > 0) && state.payment_satisfied !== true &&
      !['active', 'inactive', 'suspended', 'payment_suspended'].includes(state.member_access);
  }
  function renderEnrollmentOutcomes() {
    if (!backofficeEnabled) return;
    const visible = Boolean(contact && allowed('finance.manage') && state?.enrollment_created);
    for (const [id, available] of [
      ['lifecycle-send-enrollment', canRequestEnrollmentPayment()],
      ['lifecycle-create-invoice', canCreateEnrollmentInvoice()],
    ]) {
      const button = el(id);
      if (!button) continue;
      button.hidden = !visible;
      button.disabled = !visible || !available || Boolean(enrollmentOutcome);
    }
  }
  function showOutcomeStatus(message) {
    const target = el('lifecycle-outcome-status');
    if (!target) return;
    target.textContent = message;
    target.hidden = !message;
  }
  async function completeEnrollmentOutcome(kind) {
    const send = kind === 'send';
    if (!backofficeEnabled || !contact || !allowed('finance.manage') || enrollmentOutcome ||
        (send ? !canRequestEnrollmentPayment() : !canCreateEnrollmentInvoice())) return;

    const contactId = contact.id;
    const activationId = state.activation_id;
    const userId = portal.currentUserId();
    const operation = {};
    enrollmentOutcome = operation;
    const current = () => enrollmentOutcome === operation && contact?.id === contactId &&
      state?.activation_id === activationId && portal.currentUserId() === userId && allowed('finance.manage');
    renderEnrollmentOutcomes();
    showOutcomeStatus(send ? 'Sending enrollment…' : 'Creating enrollment invoice…');

    try {
      const {data: {session}} = await client.auth.getSession();
      if (!current()) return;
      if (!session?.access_token || session.user?.id !== userId) throw Error('Sign in again to continue.');

      const body = {contact_id: contactId, activation_id: activationId};
      if (!send) {
        if (invoiceNonce?.activationId !== activationId) invoiceNonce = {activationId, value: crypto.randomUUID()};
        body.nonce = invoiceNonce.value;
      }
      const response = await fetch(send ? '/api/payments/staff-enrollment-send' : '/api/payments/staff-invoice-create', {
        method: 'POST', cache: 'no-store', redirect: 'error',
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token},
        body: JSON.stringify(body),
      });
      const result = await response.json().catch(() => ({}));
      if (!current()) return;
      if (!response.ok) {
        const messages = {
          enrollment_agreement_required: 'The required agreement must be complete before sending the enrollment.',
          enrollment_delivery_not_available: 'Enrollment delivery is unavailable for the saved plan.',
          enrollment_recipient_unavailable: 'The contact profile needs a valid email address.',
          invoice_market_unavailable: 'This invoice requires a supported country and currency.',
          payments_unavailable: 'Enrollment payment actions are unavailable in this preview.',
          plan_not_available: 'The saved enrollment is unavailable for this action. Refresh the profile and check its status.',
          sandbox_recipient_not_allowed: 'This contact is outside the sandbox recipient list.',
          sign_in_required: 'Sign in again to continue.',
        };
        throw Error(messages[result.error] || (send ? 'Enrollment could not be sent.' : 'Enrollment invoice could not be created.'));
      }
      if (send) {
        if (result.status !== 'sent') throw Error('Enrollment delivery could not be confirmed.');
        showOutcomeStatus('Enrollment sent to the client’s Enrollment & Signature Center.');
      } else {
        if (!result.id || !Number.isSafeInteger(result.total_cents) || !result.currency || !result.status) {
          throw Error('Enrollment invoice creation could not be confirmed. Refresh invoices to check.');
        }
        showOutcomeStatus(`Invoice ${result.id} · ${money(result.total_cents, result.currency)} ${result.currency} · ${result.status}`);
        document.dispatchEvent(new CustomEvent('ra:lifecycle-invoice-created', {detail: {contactId}}));
      }
    } catch (error) {
      if (current()) showOutcomeStatus(error.message || 'The enrollment action is unavailable.');
    } finally {
      if (enrollmentOutcome === operation) {
        enrollmentOutcome = null;
        renderEnrollmentOutcomes();
      }
    }
  }
  function nextStep(){
    if(!state.enrollment_created)return 'Choose an approved Holistic Foundations plan.';
    if(state.agreement_publication_status==='held')return 'Agreement issuance is unavailable while the legal release gate is held.';
    if(!state.agreement_mapping_ready)return 'An approved plan-specific agreement mapping is required.';
    if(state.ready_for_access===true)return state.member_access==='active'?'Enrollment is complete and member access is active.':'Enrollment requirements are complete.';
    if(state.agreement_status==='not_sent' || !state.agreement_status)return 'Prepare and send the approved agreement.';
    if(canRequestEnrollmentPayment())return 'Create a private payment link for this enrollment.';
    if(state.payment_satisfied===true)return 'The payment requirement is satisfied. Review the required agreements.';
    return 'Review the agreement and payment statuses.';
  }
  function render(){
    if(!state||!contact)return;
    el('client-lifecycle-section').hidden=false;
    const agreementState=state.agreement_publication_status==='held'?'Publication held — legal review pending':state.agreement_status||'Not prepared';
    let billing='Not selected';
    if(state.amount_cents!=null){
      const price=money(state.amount_cents,state.currency),months=state.commitment_months;
      if(useSavedTerms){
        billing=state.billing_choice==='one_time'||state.billing_cadence==='annual'?
          `${price} one time · ${state.coverage_months||months}-month term`:
          `${price}/month · ${months}-month minimum`;
      }else{
        billing=price+(state.billing_cadence==='annual'?'/year · one payment':months===3?'/month · 3-month minimum':'/month · flexible');
      }
    }
    const payment=state.payment_satisfied===true?(state.payment_status==='waived'?'Waived':'Confirmed'):state.enrollment_created?'Awaiting payment':'Not prepared';
    const values={Recipient:state.email||'Email required',Account:state.account_claimed?'Verified account linked':'Setup not complete',Enrollment:state.enrollment_created?'Saved':'Not started',Program:state.program_name||'Not selected',Plan:state.plan_title||state.plan_code||'Not selected',Market:state.market_code?`${state.market_code} / ${state.currency}`:'Set client country',Billing:billing,Agreement:agreementState,Invitation:state.invitation?(state.invitation.provider_accepted?'Provider accepted (receipt not verified)':state.invitation.status):'Not sent',Payment:payment,Membership:state.membership_status||'Not prepared',Access:state.member_access||'Not prepared'};
    const list=el('lifecycle-state');list.replaceChildren();for(const [key,value]of Object.entries(values)){const d=node('div');d.append(node('dt',key),node('dd',value));list.append(d);}
    status('lifecycle-next',nextStep());
    el('lifecycle-prepare-agreement').disabled=!state.enrollment_created||!state.agreement_mapping_ready;
    el('lifecycle-request-payment').disabled=!canRequestEnrollmentPayment();
    renderEnrollmentOutcomes();
    renderOptions();
  }
  async function load(){
    const run=++epoch,id=contact?.id,user=portal.currentUserId();if(!id||!allowed('finance.manage')){reset();return;}
    try{
      const args={p_contact_id:id};
      const preference=catalogEnabled
        ? rpc('production_client_catalog_preference',args).catch(()=>null) : null;
      const [enrollment,plans,request]=await Promise.all([
        rpc('production_client_enrollment_state',args),rpc('production_client_plan_options',args),preference
      ]);
      if(!valid(run,id,user))return;
      state=enrollment;options=plans;requestedPlan=request;render();
    }
    catch(error){if(valid(run,id,user)){el('client-lifecycle-section').hidden=false;status('lifecycle-status',error.message);}}
  }
  el('people-add-client').addEventListener('click',()=>{if(!allowed('crm.manage'))return;close();el('lifecycle-create-modal').hidden=false;el('lifecycle-first-name').focus();});
  el('lifecycle-create-close').addEventListener('click',close);
  el('lifecycle-create-modal').addEventListener('click',event=>{if(event.target===el('lifecycle-create-modal'))close();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape')close();});
  function conditional(){const source=el('lifecycle-referral').value;for(const [id,value]of [['sales-rep','Sales Rep'],['other-source','Other']]){const input=el('lifecycle-'+id);input.closest('label').hidden=source!==value;input.required=source===value;if(source!==value)input.value='';}}
  el('lifecycle-referral').addEventListener('change',conditional);
  el('lifecycle-create-form').addEventListener('submit',async event=>{
    event.preventDefault();if(!allowed('crm.manage')||!event.target.reportValidity())return;
    const payload={first_name:el('lifecycle-first-name').value.trim(),last_name:el('lifecycle-last-name').value.trim(),email:el('lifecycle-email').value.trim().toLowerCase(),phone:el('lifecycle-phone').value.trim(),country:el('lifecycle-country').value,state:el('lifecycle-state-province').value.trim()||null,source:'manual_staff_entry',referral_source:el('lifecycle-referral').value,sales_rep_name:el('lifecycle-referral').value==='Sales Rep'?el('lifecycle-sales-rep').value.trim():null,referral_source_other:el('lifecycle-referral').value==='Other'?el('lifecycle-other-source').value.trim():null};
    const fingerprint=JSON.stringify(payload);if(fingerprint!==creationPayload){creationRequest=crypto.randomUUID();creationPayload=fingerprint;}
    const run=epoch,user=portal.currentUserId(),button=el('lifecycle-create-save');button.disabled=true;status('lifecycle-create-status','Saving client…');
    try{const id=await rpc('create_production_client',{p_request_id:creationRequest,p_payload:payload});if(run!==epoch||user!==portal.currentUserId())return;close();await portal.openContact(id);await portal.loadDashboard();}catch(error){if(run===epoch&&user===portal.currentUserId())status('lifecycle-create-status',error.message);}finally{button.disabled=false;}
  });
  el('lifecycle-choose-program').addEventListener('click',()=>{el('lifecycle-enrollment-form').hidden=false;el('lifecycle-plan').focus();});
  el('lifecycle-plan').addEventListener('change',renderPlanDetail);
  el('lifecycle-override-save').addEventListener('click',async()=>{
    if(!contact||!allowed('finance.manage'))return;const reason=el('lifecycle-override-reason').value.trim();if(reason.length<12){status('lifecycle-status','Enter a specific reason of at least 12 characters.');return;}
    const button=el('lifecycle-override-save');button.disabled=true;
    try{await rpc('set_program_plan_eligibility_override',{p_contact_id:contact.id,p_plan_code:'holistic_foundations_annual_established',p_enabled:true,p_reason:reason,p_expires_at:null});status('lifecycle-status','Annual eligibility override recorded in the audit trail.');await load();}catch(error){status('lifecycle-status',error.message);}finally{button.disabled=false;}
  });
  el('lifecycle-enrollment-form').addEventListener('submit',async event=>{
    event.preventDefault();if(!contact||enrollmentOutcome||!allowed('finance.manage')||!event.target.reportValidity())return;
    const plan=selectedPlan();if(!plan||planIneligible(plan)){status('lifecycle-status','Choose an eligible approved plan.');return;}
    const run=epoch,id=contact.id,user=portal.currentUserId(),button=el('lifecycle-save-enrollment');button.disabled=true;
    try{const data=await rpc('save_production_client_plan_intent',{p_contact_id:id,p_plan_code:plan.plan_code});if(!valid(run,id,user))return;state=data;render();el('lifecycle-enrollment-form').hidden=true;status('lifecycle-status','Enrollment plan saved.');document.dispatchEvent(new CustomEvent('ra:lifecycle-enrollment-saved',{detail:{contactId:id}}));}catch(error){if(valid(run,id,user))status('lifecycle-status',error.message);}finally{button.disabled=false;}
  });
  el('lifecycle-prepare-agreement').addEventListener('click',()=>{if(state?.agreement_mapping_ready)el('client-agreement-assign').click();});
  el('lifecycle-request-payment').addEventListener('click',()=>{
    if(!contact||!allowed('finance.manage')||!canRequestEnrollmentPayment())return;
    document.dispatchEvent(new CustomEvent('ra:lifecycle-payment-requested',{
      detail:{contactId:contact.id,activationId:state.activation_id}
    }));
  });
  el('lifecycle-send-enrollment')?.addEventListener('click', () => completeEnrollmentOutcome('send'));
  el('lifecycle-create-invoice')?.addEventListener('click', () => completeEnrollmentOutcome('invoice'));
  document.addEventListener('ra:contact-opened',event=>{reset();contact=event.detail.contact;load();});
  for (const event of ['ra:contact-closed', 'ra:staff-access-reset', 'ra:identity-reset', 'ra:permissions-reset']) {
    document.addEventListener(event, reset);
  }
  document.addEventListener('ra:lifecycle-agreement-updated',()=>{if(contact)load();});
  document.addEventListener('ra:commerce-catalog-saved',event=>{if(contact&&event.detail?.kind==='plan')load();});
  document.addEventListener('ra:permissions-loaded',()=>{el('people-add-client').hidden=!allowed('crm.manage');if(contact)load();});
  client.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'||(portal.currentUserId()&&session?.user?.id!==portal.currentUserId()))reset();});
})();
