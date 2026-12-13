/* Client enrollment lifecycle. Catalog and readiness values are server authoritative. */
(() => {
  'use strict';
  const portal=window.RA_PORTAL;if(!portal)return;
  const client=portal.authClient,el=id=>document.getElementById(id);
  const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
  const allowed=key=>['owner','admin'].includes(portal.currentStaffRole?.())&&portal.hasPermission?.(key)===true;
  let epoch=0,contact=null,state=null,options=null,creationRequest=null,creationPayload=null;
  let enrollmentStatus=null,foundation=null;
  let countryPreview=null,previewRequest=0;
  let externalPreview=null,receipt=null;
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
    enrollmentStatus=foundation=null;status('lifecycle-next','');status('lifecycle-status','');
    clearReplacement();
    closeExternal();
    resetReceipt();
    close();contact=null;state=null;options=countryPreview=null;
    const section=el('client-lifecycle-section'),summary=el('lifecycle-state'),form=el('lifecycle-enrollment-form'),plan=el('lifecycle-plan');
    if(section)section.hidden=true;
    if(summary)summary.replaceChildren();
    if(form){form.hidden=true;form.reset();}
    el('lifecycle-program')?.replaceChildren();
    el('lifecycle-plan-detail')?.replaceChildren();
    if(plan)plan.replaceChildren(new Option('Choose an approved plan',''));
  }
  function valid(run,id,user){return run===epoch&&contact?.id===id&&portal.currentUserId()===user&&allowed('finance.manage');}
  const money=(amount,currency)=>new Intl.NumberFormat(undefined,{style:'currency',currency}).format(Number(amount)/100);
  function catalogPrice(plan){
    if(plan.catalog_cents==null)return 'Price discussed with coach';
    return plan.currency?money(plan.catalog_cents,plan.currency):'$'+(plan.catalog_cents/100).toFixed(2);
  }
  function approvedPrice(plan,summary=false){
    const interval=plan.billing_interval_months??plan.enrollment_plan?.billing_interval_months??1;
    const total=money(plan.amount_cents,plan.currency);
    if(interval>1)return `${money(plan.amount_cents/interval,plan.currency)}/month · ${total} every ${interval} months`;
    if(plan.billing_cadence==='annual')return total+(summary?'/year · one payment':'/year');
    if(!summary)return total+'/month';
    return total+(plan.commitment_months===3?'/month · 3-month minimum':'/month · flexible');
  }
  function planText(plan){
    const name=plan.display_name||plan.name||plan.plan_code;
    if(plan.catalog_only)return plan.catalog_cents==null?name:name+' · '+catalogPrice(plan);
    return name+' · '+approvedPrice(plan);
  }
  // Preview data can populate the picker but must never replace the saved market.
  function pickerOptions(){return options?.country_required?countryPreview:options;}
  function programPlans(){
    const code=el('lifecycle-program').value;
    if(!code)return [];
    return (pickerOptions()?.plans||[]).filter(plan=>(plan.program_code||state?.program_code)===code);
  }
  function selectedPlan(){
    return programPlans().find(plan=>plan.plan_code===el('lifecycle-plan').value);
  }
  function appendProgramDetails(target,code,source=options){
    const program=source?.programs?.find(row=>row.program_code===code);
    if(!program)return;
    const add=(label,content)=>{
      content.style.overflowWrap='anywhere';
      if(target.tagName==='DL'){
        const row=node('div'),value=node('dd');
        row.className='lifecycle-wide';
        value.append(content);
        row.append(node('dt',label),value);
        target.append(row);
      }else{
        target.append(node('strong',label),content);
      }
    };
    if(typeof program.description==='string'&&program.description.trim()){
      const copy=node('p',program.description.trim());
      copy.style.whiteSpace='pre-line';
      add('Program description',copy);
    }
    if(Array.isArray(program.inclusions)){
      const items=node('ul');
      for(const item of program.inclusions){
        if(typeof item==='string'&&item.trim())items.append(node('li',item.trim()));
      }
      if(items.childElementCount)add("What's included",items);
    }
  }
  function renderPlanDetail(){
    const plan=selectedPlan(),box=el('lifecycle-plan-detail'),override=el('lifecycle-annual-override');
    const readOnly=!options||options.country_required===true||state?.terms_locked===true;
    box.replaceChildren();
    appendProgramDetails(box,el('lifecycle-program').value,pickerOptions());
    el('lifecycle-save-enrollment').disabled=readOnly||plan?.eligibility?.eligible!==true;
    override.hidden=true;
    el('lifecycle-override-reason').disabled=true;
    el('lifecycle-override-save').disabled=readOnly;
    if(!plan){
      const annual=programPlans().find(p=>p.plan_code==='holistic_foundations_annual_established');
      if(annual?.eligibility?.eligible===false){
        box.append(node('p','Annual plan unavailable: '+(annual.eligibility.reason||'six qualifying months required')+'.'));
        override.hidden=readOnly;
        el('lifecycle-override-reason').disabled=readOnly;
      }
      if(pickerOptions()&&el('lifecycle-program').disabled)box.append(node('p','No active programs are available.'));
      else if(el('lifecycle-program').value&&!programPlans().length)box.append(node('p','No approved price for this market. Ask an Owner to review the program.'));
      return;
    }
    box.append(node('strong',planText(plan)));
    if(plan.description)box.append(node('p',plan.description));
    if(plan.catalog_only){
      const duration=plan.duration_days?plan.duration_days+' days':plan.minimum_commitment_months?plan.minimum_commitment_months+' months':'Flexible duration';
      box.append(node('p',duration+' · Catalog assignment only. Confirm pricing with the coach before recording an external payment.'));
      return;
    }
    const eligibility=plan.eligibility||{};
    if(plan.minimum_contract_amount_cents)box.append(node('p',money(plan.minimum_contract_amount_cents,plan.currency)+' minimum.'));
    if(plan.plan_code==='holistic_foundations_annual_established'){
      box.append(node('p',eligibility.eligible?`Annual Discount Eligible (${eligibility.qualifying_months||0} qualifying months).`:`Annual plan unavailable: ${eligibility.reason||'six qualifying months required'}.`));
      override.hidden=readOnly||!!eligibility.eligible;
      el('lifecycle-override-reason').disabled=override.hidden;
    }
    if(readOnly)return;
    if(plan.checkout_state==='configuration_pending')box.append(node('p','Payment configuration pending for this market. Enrollment intent may be saved; checkout is unavailable.'));
    else if(state?.agreement_publication_status==='held')box.append(node('p','Agreement publication is held. You can save the enrollment intent.'));
    else box.append(node('p','Save the enrollment, then prepare the required agreement.'));
  }
  function renderPlans(){
    const select=el('lifecycle-plan'),current=state?.plan_code||state?.enrollment_plan?.plan_code;
    const plans=programPlans();
    select.replaceChildren(new Option('Choose an approved plan',''));
    for(const plan of plans){
      const option=new Option(planText(plan),plan.plan_code);
      option.disabled=plan.eligibility?.eligible===false;
      select.add(option);
    }
    select.disabled=!plans.length;
    if([...select.options].some(o=>o.value===current&&!o.disabled))select.value=current;
    renderPlanDetail();
  }
  function renderOptions(){
    const needsCountry=options.country_required===true,canEdit=allowed('crm.manage');
    el('lifecycle-country-step').hidden=!needsCountry;
    el('lifecycle-client-country').disabled=!needsCountry||!canEdit;
    el('lifecycle-save-country').disabled=!needsCountry||!canEdit;
    const note=countryPreview?'Preview only. Save Country to assign a plan.':'Choose a country to preview plans.';
    status('lifecycle-country-note',canEdit?note:'Ask staff with Manage People & CRM to set the client country to Canada, United States or United Kingdom.');
    const source=pickerOptions();
    el('lifecycle-choices').hidden=!source;
    el('lifecycle-plan-detail').hidden=!source;
    const programs=el('lifecycle-program');
    const selected=(!el('lifecycle-enrollment-form').hidden&&programs.value)||(state.enrollment_created&&state.program_code);
    programs.replaceChildren(new Option('Choose a program',''));
    // Older plan responses can describe an existing enrollment without a catalog.
    // Never infer a program for a new enrollment from the first row or a default.
    const rows=source?(source.programs||(state.enrollment_created&&state.program_code?
      [{program_code:state.program_code,name:state.program_name}]:[])):[];
    for(const row of rows)programs.add(new Option(row.name,row.program_code));
    programs.disabled=!rows.length;
    if(rows.some(row=>row.program_code===selected))programs.value=selected;
    renderPlans();
  }
  function canRequestEnrollmentPayment(){
    return Boolean(state?.activation_id) && !state.external_payment && !state.enrollment_plan?.catalog_only &&
      state.agreement_mapping_ready===true && ['signed','waived'].includes(state.agreement_status) &&
      state.payment_status!=='waived' && state.payment_satisfied!==true && !['inactive','suspended'].includes(state.member_access);
  }
  function canViewPaymentLink(){
    if(!state?.activation_id)return false;
    if(state.payment_status==='waived')return !state.external_payment&&state.currency==='CAD'&&
      state.amount_cents===0&&state.verified_zero_due===true;
    return state.external_payment?.supersession===true;
  }
  function canRecordExternal(){
    return state?.terms_locked===false&&state.fixed_total_cents>0&&state.activation_id&&state.currency&&!state.external_payment&&
      (state.plan_code||state.enrollment_plan?.plan_code)&&allowed('finance.manage');
  }
  function nextStep(){
    if(state.signing_blocker)return state.signing_blocker;
    if(state.payment_status==='waived'&&!canViewPaymentLink())return 'Verify the trial or complimentary payment waiver before creating a statement. No charge is available.';
    if(!state.enrollment_created)return options.country_required?'Enrollment not started. Choose a country to preview plans.':'Enrollment not started. Choose a program and plan.';
    if(state.agreement_publication_status==='held')return 'Agreement issuance is unavailable while the legal release gate is held.';
    if(!state.agreement_mapping_ready)return 'An approved plan-specific agreement mapping is required.';
    if(state.external_payment&&!state.external_payment.threshold_met){
      return ['signed','waived'].includes(state.agreement_status)?
        'Waiting for the deposit threshold. Record each installment when received.':
        'The program starts after signing and reaching the deposit threshold.';
    }
    if(state.ready_for_access===true){
      // Access can be verified independently. Only an explicit completed workflow proves completion.
      const activeAccess=state.activation_id && state.activation_status==='active' && state.account_claimed===true &&
        state.member_access==='active' && state.membership_status==='active' &&
        foundation?.activationId===state.activation_id && foundation.active && foundation.activeEntitlements>0;
      if(enrollmentStatus===null)return activeAccess
        ? 'Member access is active. The enrollment workflow record is missing. Review the enrollment history.'
        : 'No enrollment workflow record was found. Review membership and active entitlements before confirming access.';
      if(enrollmentStatus==='not_started')return activeAccess
        ? 'Member access is active. The enrollment workflow has not started. Review the enrollment history.'
        : 'Enrollment not started. Review the journey and membership before confirming access.';
      if(enrollmentStatus!=='completed')return 'Review the enrollment journey before confirming access.';
      if(activeAccess)return 'Enrollment is complete and member access is active.';
      return 'Review membership and active entitlements before confirming access.';
    }
    if(state.enrollment_plan?.catalog_only&&!state.external_payment&&!state.terms_locked&&state.fixed_total_cents){
      return 'Record the external payment schedule before the member signs. This program has no online checkout.';
    }
    if(!['signed','waived'].includes(state.agreement_status)){
      if(state.agreement_status==='not_sent')return 'Prepare the agreement for this program and plan.';
      return 'The member can review and sign the agreement at login.';
    }
    if(state.external_payment)return 'External deposit recorded. Review the membership and access requirements.';
    if(canRequestEnrollmentPayment())return 'Create a private payment link for this enrollment.';
    if(state.payment_satisfied===true)return 'The payment requirement is satisfied. Review the required agreements.';
    return 'Review the agreement and payment statuses.';
  }
  function render(){
    if(!state||!contact)return;
    el('client-lifecycle-section').hidden=false;
    const agreementState=state.agreement_publication_status==='held'?'Publication held — legal review pending':state.agreement_status?.replaceAll('_',' ')||'Not prepared';
    const saved=state.enrollment_plan||options.plans?.find(plan=>plan.plan_code===state.plan_code);
    const billing=saved?.catalog_only?catalogPrice(saved):state.amount_cents!=null?approvedPrice(state,true):'Not selected';
    const payment=state.payment_status==='waived'?(canViewPaymentLink()?'Waived · CAD $0.00 due':'Waived · Verification required'):
      saved?.catalog_only?'Not configured':state.payment_satisfied===true?'Confirmed':state.enrollment_created?'Awaiting payment':'Not prepared';
    const values={Recipient:state.email||'Email required',Account:state.account_claimed?'Verified account linked':'Setup not complete',Enrollment:state.enrollment_created?'Saved':'Not started',Program:state.program_name||'Not selected',Plan:saved?.display_name||state.plan_code||'Not selected',Market:state.market_code?`${state.market_code} / ${state.currency}`:options.market_code||'Set client country',Billing:billing,Agreement:agreementState,Invitation:state.invitation?(state.invitation.provider_accepted?'Provider accepted (receipt not verified)':state.invitation.status):'Not sent',Payment:payment,Membership:state.membership_status||'Not prepared',Access:state.member_access||'Not prepared'};
    if(state.verified_zero_due===false)values.Account='Verify the account and waiver';
    const external=state.external_payment;
    if(external){
      const format=cents=>money(cents,external.currency);
      values.Billing=external.threshold_met?'Phase 2 · Remaining balance':'Phase 1 · Deposit';
      if(external.paid_cents===external.total_cents)values.Billing=external.gateway_paid_cents>0?'Paid in full':'Paid in full externally';
      values.Payment=`${format(external.paid_cents)} received · ${format(external.total_cents-external.paid_cents)} remaining · ${format(external.total_cents)} total`;
      values['Deposit threshold']=depositProgress(external);
      if(external.installment_count)values['Remainder plan']=installmentSummary(external);
    }else if(state.payment_status!=='waived'&&saved?.catalog_only&&!state.fixed_total_cents&&state.terms_locked===false){
      values.Payment='In Programs, set the one-time price and program currency to match this enrollment. Then save the updated plan here.';
    }
    if(state.terms_locked)values.Terms='Locked';
    if(state.supersession){
      const change=state.supersession;
      values['Superseded agreement']=`${change.old_program_name} · ${change.original_agreement_id} · ${new Date(change.superseded_at).toLocaleString()}`;
      values['Replacement agreement']=change.agreement_id;
      values['Replaced by']=change.actor||change.actor_id;
      values['Reason for replacement']=change.reason;
    }
    const list=el('lifecycle-state');list.replaceChildren();for(const [key,value]of Object.entries(values)){const d=node('div');d.append(node('dt',key),node('dd',value));list.append(d);}
    if(external?.installment_count||external?.deposit_installment_count){
      const row=node('div'),value=node('dd'),details=node('details'),schedule=node('ol');
      row.className='lifecycle-wide';
      renderSchedule(schedule,external);
      details.append(node('summary','View installments'),schedule);
      value.append(details);
      row.append(node('dt','External payment schedule'),value);
      list.append(row);
    }
    const receiptForm=el('lifecycle-receipt-form');
    receiptForm.hidden=!external||external.paid_cents>=external.total_cents;
    if(!receiptForm.hidden){
      el('lifecycle-receipt-amount').max=((external.total_cents-external.paid_cents)/100).toFixed(2);
      status('lifecycle-receipt-note',depositProgress(external)+' Record only new payments received in '+external.currency+'.');
    }
    const change=state.last_correction;
    if(change){
      const row=node('div');row.className='lifecycle-wide';
      const when=new Date(change.changed_at).toLocaleString();
      row.append(node('dt','Last correction'),node('dd',
        `${change.actor} changed ${change.from_program} (${change.from_plan}) to ${change.to_program} (${change.to_plan}) on ${when}`));
      list.append(row);
    }
    if(state.enrollment_created)appendProgramDetails(list,state.program_code);
    status('lifecycle-next',nextStep());
    el('lifecycle-choose-program').disabled=state.terms_locked===true;
    if(state.terms_locked)el('lifecycle-enrollment-form').hidden=true;
    el('lifecycle-record-external').hidden=!canRecordExternal();
    el('lifecycle-prepare-agreement').disabled=!!state.supersession||!state.enrollment_created||!state.agreement_mapping_ready||
      state.agreement_publication_status==='held'||state.agreement_status==='signed';
    el('lifecycle-request-payment').textContent=canViewPaymentLink()?'View member payment link':'Create Enrollment Payment Link';
    el('lifecycle-request-payment').disabled=!(canRequestEnrollmentPayment()||canViewPaymentLink());
    replaceButton.hidden=!canReplace();
    renderOptions();
  }
  async function load(){
    const run=++epoch,id=contact?.id,user=portal.currentUserId();if(!id||!allowed('finance.manage')){reset();return;}
    clearReplacement();
    closeExternal();
    resetReceipt();
    el('lifecycle-record-external').hidden=true;
    if(options?.country_required){
      countryPreview=null;
      renderOptions();
      el('lifecycle-client-country').value='';
    }
    state=options=null;
    status('lifecycle-next','');
    status('lifecycle-status','');
    for(const action of ['choose-program','prepare-agreement','request-payment','save-enrollment','save-country','client-country'])el('lifecycle-'+action).disabled=true;
    try{
      const [enrollment,plans]=await Promise.all([rpc('production_client_enrollment_state',{p_contact_id:id}),rpc('production_client_plan_options',{p_contact_id:id})]);
      if(!valid(run,id,user))return;
      if(!enrollment||!Array.isArray(plans?.plans))throw new Error('Enrollment could not be loaded. Reopen the record.');
      state=enrollment;options=plans;
      render();
    }catch(error){
      if(!valid(run,id,user))return;
      state=options=null;
      el('lifecycle-state').replaceChildren();
      el('lifecycle-enrollment-form').hidden=true;
      el('client-lifecycle-section').hidden=false;
      status('lifecycle-status',error.message);
    }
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
  el('lifecycle-choose-program').addEventListener('click',()=>{
    if(!state||state.terms_locked)return;
    closeExternal();
    el('lifecycle-enrollment-form').hidden=false;
    el(options.country_required?'lifecycle-client-country':'lifecycle-program').focus();
  });
  el('lifecycle-client-country').addEventListener('change',async event=>{
    if(!contact||!options?.country_required||!allowed('finance.manage')||!allowed('crm.manage')||event.target.disabled)return;
    const country=event.target.value,request=++previewRequest,run=epoch,id=contact.id,user=portal.currentUserId();
    const current=()=>request===previewRequest&&valid(run,id,user)&&allowed('crm.manage')&&event.target.value===country;
    countryPreview=null;
    renderOptions();
    status('lifecycle-status','');
    if(!country)return;
    status('lifecycle-country-note','Loading plan preview…');
    try{
      const data=await rpc('preview_enrollment_plans',{p_contact_id:id,p_country:country});
      if(!current())return;
      if(data?.country_required!==true||data.market_code!==country||!Array.isArray(data.programs)||!Array.isArray(data.plans))
        throw new Error('Plan preview unavailable. Choose the country again.');
      countryPreview=data;
      renderOptions();
    }catch(error){
      if(!current())return;
      countryPreview=null;
      renderOptions();
      status('lifecycle-status',error.message);
    }
  });
  el('lifecycle-save-country').addEventListener('click',async()=>{
    const field=el('lifecycle-client-country');
    if(!contact||!allowed('crm.manage')||!allowed('finance.manage')||!options?.country_required||field.disabled)return;
    const country=field.value;
    if(!country){status('lifecycle-status','Choose Canada, United States or United Kingdom.');return;}
    const run=epoch,id=contact.id,user=portal.currentUserId(),button=el('lifecycle-save-country');
    const program=el('lifecycle-program'),plan=el('lifecycle-plan');
    const programCode=program.value,planCode=plan.value;
    previewRequest++;
    button.disabled=field.disabled=program.disabled=plan.disabled=true;
    try{
      await rpc('set_enrollment_country',{p_contact_id:id,p_country:country});
      if(!valid(run,id,user))return;
      contact.country=country;
      status('contact-location',[contact.city,contact.state,country].filter(Boolean).join(', '));
      await load();
      if(!valid(run+1,id,user)||options?.country_required||options?.market_code!==country)return;
      // A preview is only a preference. Recheck it against the persisted country's fresh options.
      if(programCode&&[...program.options].some(o=>o.value===programCode)){
        program.value=programCode;
        renderPlans();
        if(planCode&&[...plan.options].some(o=>o.value===planCode&&!o.disabled)){
          plan.value=planCode;
          renderPlanDetail();
        }
      }
      program.focus();
    }catch(error){
      if(valid(run,id,user)){countryPreview=null;renderOptions();status('lifecycle-status',error.message);}
    }
  });
  el('lifecycle-program').addEventListener('change',()=>{
    el('lifecycle-override-reason').value='';
    renderPlans();
  });
  el('lifecycle-plan').addEventListener('change',renderPlanDetail);
  document.addEventListener('ra:program-catalog-changed',()=>{if(contact)load();});
  el('lifecycle-override-save').addEventListener('click',async()=>{
    if(!contact||!options||options.country_required||!allowed('finance.manage')||el('lifecycle-annual-override').hidden)return;
    const reason=el('lifecycle-override-reason').value.trim();if(reason.length<12){status('lifecycle-status','Enter a specific reason of at least 12 characters.');return;}
    const button=el('lifecycle-override-save'),run=epoch,id=contact.id,user=portal.currentUserId();
    button.disabled=true;
    try{
      await rpc('set_program_plan_eligibility_override',{p_contact_id:id,p_plan_code:'holistic_foundations_annual_established',p_enabled:true,p_reason:reason,p_expires_at:null});
      if(!valid(run,id,user))return;
      el('lifecycle-override-reason').value='';
      await load();
      if(valid(run+1,id,user)&&state)status('lifecycle-status','Annual eligibility override recorded in the audit trail.');
    }catch(error){
      if(valid(run,id,user)){status('lifecycle-status',error.message);button.disabled=false;}
    }
  });
  el('lifecycle-enrollment-form').addEventListener('submit',async event=>{
    event.preventDefault();if(!contact||!options||options.country_required||state?.terms_locked||event.target.hidden||!allowed('finance.manage')||!event.target.reportValidity())return;
    const plan=selectedPlan();if(!plan||plan.eligibility?.eligible!==true||el('lifecycle-save-enrollment').disabled){status('lifecycle-status','Choose an eligible approved plan.');return;}
    const run=epoch,id=contact.id,user=portal.currentUserId(),button=el('lifecycle-save-enrollment');
    button.disabled=true;
    el('lifecycle-plan').disabled=el('lifecycle-program').disabled=true;
    try{
      const data=await rpc('save_production_client_plan_intent',{p_contact_id:id,p_plan_code:plan.plan_code});
      if(!valid(run,id,user))return;
      if(data?.enrollment_created!==true||(data.plan_code||data.enrollment_plan?.plan_code)!==plan.plan_code)
        throw new Error('The selected plan was not confirmed. Reopen the record and check the enrollment.');
      state=data;render();
      el('lifecycle-enrollment-form').hidden=true;
      document.dispatchEvent(new CustomEvent('ra:lifecycle-enrollment-saved',{detail:{contactId:id}}));
      await portal.openContact(id);
      if(contact?.id===id&&portal.currentUserId()===user)status('lifecycle-status','Enrollment plan saved.');
    }catch(error){
      if(valid(run,id,user)){
        status('lifecycle-status',error.message);
        el('lifecycle-program').disabled=false;
        el('lifecycle-plan').disabled=!programPlans().length;
        renderPlanDetail();
      }
    }
  });
  // This action never unlocks the ordinary editor. Only the dedicated RPC can
  // approve a new document, including the external receipt, in one transaction.
  const replaceButton=node('button','Replace signed agreement');
  replaceButton.id='lifecycle-supersede';
  replaceButton.className='secondary-button';
  replaceButton.type='button';
  replaceButton.hidden=true;
  el('lifecycle-request-payment').after(replaceButton);
  let replacementForm=null;
  function clearReplacement(){
    replacementForm?.remove();
    replacementForm=null;
    replaceButton.hidden=true;
  }
  function canReplace(){
    return allowed('finance.manage')&&state?.terms_locked===true&&state.agreement_status==='signed'&&
      state.agreement_publication_status!=='held'&&!state.signing_blocker&&
      state.agreement_mapping_ready===true&&state.agreement_count===1&&state.account_claimed===true&&
      state.payment_status==='pending'&&state.payment_satisfied===false&&state.activation_status==='pending'&&
      state.membership_status==='pending'&&state.member_access==='onboarding'&&!state.external_payment&&
      !state.supersession&&state.activation_id&&state.currency&&options?.country_required===false;
  }
  function validReplacementPreview(data,terms,plan){
    const rows=data?.schedule;
    return data?.original_agreement_id&&data.contract_name&&data.contract_version&&data.program_name&&
      typeof data.rendered_content_text==='string'&&data.rendered_content_text.trim()&&
      typeof data.review_hash==='string'&&data.review_hash.trim()&&data.currency===plan.currency&&
      data.total_cents===plan.catalog_cents&&data.deposit_cents===terms.p_deposit_cents&&
      data.balance_cents===data.total_cents-data.deposit_cents&&Array.isArray(rows)&&
      rows.length===terms.p_installment_count&&rows[0]?.due_date===terms.p_first_due_date&&
      rows.every(row=>Number.isSafeInteger(row?.amount_cents)&&row.amount_cents>0&&row.due_date)&&
      rows.reduce((sum,row)=>sum+row.amount_cents,0)===data.balance_cents;
  }
  replaceButton.addEventListener('click',()=>{
    if(!canReplace()||!contact||replacementForm)return;
    const run=epoch,id=contact.id,user=portal.currentUserId();
    const form=replacementForm=node('form');
    const current=()=>replacementForm===form&&valid(run,id,user)&&canReplace();
    form.id='lifecycle-supersede-form';
    form.className='lifecycle-plan-detail';
    form.autocomplete='off';
    const grid=node('div'),actions=node('div'),review=node('section'),note=node('p');
    grid.className='lifecycle-grid contact-form-grid';
    actions.className='lifecycle-actions';
    review.id='lifecycle-supersede-review';
    note.id='lifecycle-supersede-note';
    note.setAttribute('role','status');
    const control=(name,tag,label,attributes={})=>{
      const wrapper=node('label',label),field=node(tag);
      Object.assign(field,{id:'lifecycle-supersede-'+name,required:true},attributes);
      wrapper.className='lifecycle-wide';
      wrapper.append(field);
      grid.append(wrapper);
      return field;
    };
    const plans=options.plans.filter(p=>p.catalog_only===true&&p.billing_cadence==='one_time'&&
      p.eligibility?.eligible===true&&p.currency===state.currency&&p.catalog_cents>0&&p.program_code!==state.program_code);
    const plan=control('plan','select','Replacement program');
    plan.add(new Option('Choose a fixed-price program',''));
    for(const row of plans)plan.add(new Option(planText(row),row.plan_code));
    const deposit=control('deposit','input','Payment received outside the platform ('+state.currency+')',
      {type:'number',min:'0.01',step:'0.01',inputMode:'decimal'});
    const frequency=control('frequency','select','Remaining payment frequency');
    for(const [value,label] of [['','Choose frequency'],['weekly','Weekly'],['biweekly','Bi-weekly'],['monthly','Monthly']]){
      frequency.add(new Option(label,value));
    }
    const count=control('count','input','Number of installments',{type:'number',min:'1',max:'520',step:'1'});
    const due=control('first-due','input','First installment date',
      {type:'date',min:new Date(Date.now()+86400000).toISOString().slice(0,10),max:'9999-12-31'});
    const reason=control('reason','textarea','Reason for correction (saved in the audit history)',
      {minLength:12,maxLength:1000,rows:3});
    const button=(name,label,type='button')=>{
      const b=node('button',label);
      b.id='lifecycle-supersede-'+name;
      b.type=type;
      b.className='secondary-button';
      return b;
    };
    const preview=button('preview','Review replacement','submit'),cancel=button('cancel','Cancel');
    const save=button('save','Record payment and assign replacement'),confirm=node('input');
    save.className='primary-button';
    confirm.id='lifecycle-supersede-confirm';
    confirm.type='checkbox';
    actions.append(preview,cancel);
    form.append(node('h4','Replace signed agreement'),
      node('p',`${state.email} · ${state.program_name} · ${state.currency} ${money(state.amount_cents,state.currency)} agreed charge`),
      node('p','This correction covers one signer. Check the exact contract and its terms before confirming. The signed original stays in the audit history. The member must sign the replacement at login before access can start. No card will be charged.'),
      grid,actions,note,review);
    el('lifecycle-enrollment-form').before(form);
    replaceButton.hidden=true;
    el('lifecycle-request-payment').disabled=true;
    status('lifecycle-status','');
    if(!plans.length){
      grid.hidden=preview.hidden=true;
      note.textContent='No eligible fixed-price program is available. Check the one-time price and program currency for this market.';
      cancel.focus();
    }else plan.focus();
    let request=null,saving=false;
    const args=()=>({
      p_contact_id:id,p_activation_id:state.activation_id,p_plan_code:plan.value,
      p_deposit_cents:cents('supersede-deposit'),p_frequency:frequency.value,
      p_installment_count:Number(count.value),p_first_due_date:due.value,p_reason:reason.value.trim()
    });
    function invalidate(){
      request=null;
      confirm.checked=false;
      save.disabled=true;
      review.replaceChildren();
      note.textContent='';
      preview.disabled=false;
    }
    for(const event of ['input','change'])grid.addEventListener(event,invalidate);
    cancel.addEventListener('click',()=>{
      if(saving||!current())return;
      clearReplacement();
      render();
      replaceButton.focus();
    });
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      if(!current()||saving||preview.disabled||preview.hidden||!form.reportValidity())return;
      invalidate();
      const selected=plans.find(row=>row.plan_code===plan.value),terms=args();
      if(!selected||!terms.p_deposit_cents||terms.p_deposit_cents>=selected.catalog_cents){
        note.textContent='Enter the amount already received, less than the program total.';
        return;
      }
      if(terms.p_reason.length<12||terms.p_reason.length>1000){
        note.textContent='Enter a specific reason of 12–1,000 characters.';
        return;
      }
      const check=request={terms};
      preview.disabled=true;
      note.textContent='Checking the existing signature, agreement mapping and payment schedule…';
      try{
        const data=await rpc('preview_signed_enrollment_supersession',terms);
        if(!current()||request!==check)return;
        if(!validReplacementPreview(data,terms,selected)){
          throw new Error('The returned terms do not match the proposed correction. Reopen the record and review the catalog.');
        }
        check.data=data;
        const schedule=node('ol'),contract=node('p',data.rendered_content_text),attestation=node('label');
        for(const row of data.schedule)schedule.append(node('li',row.due_date+' · '+money(row.amount_cents,data.currency)));
        contract.style.whiteSpace='pre-wrap';
        contract.style.overflowWrap='anywhere';
        attestation.append(confirm,' I verified this outside payment and approve the full replacement agreement.');
        const approval=node('div');
        approval.className='lifecycle-actions';
        approval.append(save);
        review.append(node('h4',data.program_name+' · '+data.currency+' '+money(data.total_cents,data.currency)),
          node('p',money(data.deposit_cents,data.currency)+' received externally · '+money(data.balance_cents,data.currency)+' remaining'),
          schedule,node('strong',data.contract_name+' · '+data.contract_version),
          node('p','Supersedes signed agreement '+data.original_agreement_id),contract,attestation,approval);
        note.textContent='This review is logged. The enrollment and payment stay unchanged until you confirm.';
      }catch(error){
        if(current()&&request===check){invalidate();note.textContent=error.message;}
      }
    });
    confirm.addEventListener('change',()=>{save.disabled=saving||!request?.data||!confirm.checked;});
    save.addEventListener('click',async()=>{
      if(!current()||saving||save.disabled||!request?.data||!confirm.checked)return;
      if(!form.reportValidity()||JSON.stringify(request.terms)!==JSON.stringify(args())){
        invalidate();
        note.textContent='Review the updated terms before continuing.';
        return;
      }
      const {data,terms}=request;
      saving=true;
      for(const field of form.elements)field.disabled=true;
      note.textContent='Recording the payment and assigning the replacement…';
      try{
        const result=await rpc('supersede_signed_enrollment',{...terms,p_review_hash:data.review_hash});
        if(!current())return;
        if(!result?.activation_id||!result.agreement_id||result.agreement_id===data.original_agreement_id||
            result.original_agreement_id!==data.original_agreement_id||result.review_hash!==data.review_hash){
          throw new Error('The replacement could not be confirmed.');
        }
      }catch(error){
        if(!current())return;
        clearReplacement();
        status('lifecycle-status',error.message+' Reopen this record and check the agreement and payment before retrying.');
        return;
      }
      clearReplacement();
      document.dispatchEvent(new CustomEvent('ra:lifecycle-enrollment-saved',{detail:{contactId:id}}));
      await portal.openContact(id);
      if(contact?.id===id&&portal.currentUserId()===user&&allowed('finance.manage')){
        status('lifecycle-status','Outside payment recorded. Original agreement preserved and replacement assigned for signature at login.');
      }
    });
  });
  // Only the authenticated preview can set installment amounts and dates.
  function closeExternal(){
    externalPreview=null;
    const form=el('lifecycle-external-form');
    if(!form)return;
    form.hidden=true;
    form.reset();
    for(const field of form.elements)field.disabled=false;
    el('lifecycle-installments').hidden=false;
    el('lifecycle-deposit-installments').hidden=el('lifecycle-deposit-installments').disabled=true;
    for(const id of ['threshold','deposit'])el('lifecycle-'+id).removeAttribute('max');
    el('lifecycle-save-external').disabled=true;
    status('lifecycle-external-plan','');
    status('lifecycle-external-total','');
    el('lifecycle-external-schedule').replaceChildren();
  }
  function cents(id){
    const value=el('lifecycle-'+id).value;
    if(!/^\d+(?:\.\d{1,2})?$/.test(value))return NaN;
    const [units,fraction='']=value.split('.');
    return Number(units)*100+Number(fraction.padEnd(2,'0'));
  }
  function externalTerms(){
    const deposit=cents('deposit'),threshold=cents('threshold'),total=state.fixed_total_cents;
    const phaseOne=deposit<threshold,phaseTwo=Math.max(deposit,threshold)<total;
    for(const [id,show] of [['deposit-installments',phaseOne],['installments',phaseTwo]]){
      const fields=el('lifecycle-'+id);
      fields.hidden=fields.disabled=!show;
    }
    if(!Number.isInteger(deposit)||!threshold||deposit>total||threshold>total)return null;
    return {
      p_contact_id:contact.id,p_activation_id:state.activation_id,p_plan_code:state.plan_code||state.enrollment_plan.plan_code,
      p_expected_total_cents:total,p_deposit_cents:deposit,p_threshold_cents:threshold,
      p_deposit_frequency:phaseOne?el('lifecycle-deposit-frequency').value:null,
      p_deposit_installment_count:phaseOne?Number(el('lifecycle-deposit-count').value):0,
      p_deposit_first_due_date:phaseOne?el('lifecycle-deposit-first-due').value:null,
      p_frequency:phaseTwo?el('lifecycle-frequency').value:null,
      p_installment_count:phaseTwo?Number(el('lifecycle-installment-count').value):0,
      p_first_due_date:phaseTwo?el('lifecycle-first-due').value:null
    };
  }
  function matchesTerms(payment,terms){
    if(payment?.deposit_cents!==terms.p_deposit_cents||payment.threshold_cents!==terms.p_threshold_cents||
       payment.currency!==state.currency||payment.total_cents!==state.fixed_total_cents)return false;
    let total=payment.deposit_cents;
    for(const prefix of ['deposit_','']){
      const rows=payment[prefix+'schedule'];
      if(!Array.isArray(rows)||rows.length!==terms['p_'+prefix+'installment_count'])return false;
      for(const key of ['installment_count','frequency','first_due_date']){
        if(payment[prefix+key]!==terms['p_'+prefix+key])return false;
      }
      for(const row of rows)total+=row.amount_cents;
      if(prefix&&total!==Math.max(payment.deposit_cents,payment.threshold_cents))return false;
    }
    return total===payment.total_cents;
  }
  function depositProgress(payment){
    const format=value=>money(value,payment.currency),threshold=format(payment.threshold_cents);
    return payment.threshold_met?`${threshold} threshold reached.`:
      `${format(payment.paid_cents)} of ${threshold} received. ${format(payment.threshold_cents-payment.paid_cents)} to go.`;
  }
  function renderSchedule(list,payment){
    list.replaceChildren();
    for(const [name,rows] of [['Deposit',payment.deposit_schedule],['Remainder',payment.schedule]]){
      for(const row of rows)list.append(node('li',name+' · '+row.due_date+' · '+money(row.amount_cents,payment.currency)));
    }
  }
  function installmentSummary(payment){
    if(!payment.installment_count)return '';
    const amounts=payment.schedule.map(row=>row.amount_cents);
    const min=Math.min(...amounts),max=Math.max(...amounts);
    const range=money(min,payment.currency)+(min===max?'':'–'+money(max,payment.currency));
    const frequency=payment.frequency==='biweekly'?'bi-weekly':payment.frequency;
    return `${payment.installment_count} ${frequency} × ${range} starting ${payment.first_due_date}`;
  }
  async function previewExternal(){
    const form=el('lifecycle-external-form'),submit=el('lifecycle-save-external');
    if(!contact||form.hidden||!canRecordExternal()||el('lifecycle-deposit').disabled)return;
    const terms=externalTerms(),key=JSON.stringify(terms);
    if(externalPreview?.key===key)return;
    externalPreview=null;
    submit.disabled=true;
    el('lifecycle-external-schedule').replaceChildren();
    status('lifecycle-external-total','');
    status('lifecycle-status','');
    if(!terms||!form.checkValidity())return;
    const request=externalPreview={key};
    const run=epoch,id=contact.id,user=portal.currentUserId();
    status('lifecycle-external-total','Calculating payment schedule…');
    try{
      const payment=await rpc('preview_external_enrollment_deposit',terms);
      if(externalPreview!==request||!valid(run,id,user))return;
      if(!matchesTerms(payment,terms))throw new Error('Payment terms changed. Reopen the record before recording payment.');
      const balance=money(payment.total_cents-payment.deposit_cents,payment.currency);
      status('lifecycle-external-total',[depositProgress(payment),installmentSummary(payment),balance+' remaining'].filter(Boolean).join(' · '));
      renderSchedule(el('lifecycle-external-schedule'),payment);
      request.terms=terms;
      submit.disabled=false;
    }catch(error){
      if(externalPreview!==request||!valid(run,id,user))return;
      externalPreview=null;
      status('lifecycle-external-total',error.message);
    }
  }
  el('lifecycle-record-external').addEventListener('click',()=>{
    if(!canRecordExternal())return;
    const form=el('lifecycle-enrollment-form');
    if(!form.hidden&&selectedPlan()?.plan_code!==(state.plan_code||state.enrollment_plan?.plan_code)){
      status('lifecycle-status','Save the selected enrollment before recording a deposit.');
      return;
    }
    form.hidden=true;
    status('lifecycle-status','');
    status('lifecycle-external-plan',`${state.program_name} · ${state.currency} ${money(state.fixed_total_cents,state.currency)} total`);
    if(el('lifecycle-external-form').hidden){
      for(const id of ['threshold','deposit'])el('lifecycle-'+id).max=(state.fixed_total_cents/100).toFixed(2);
      el('lifecycle-threshold').value=(Math.ceil(state.fixed_total_cents/3)/100).toFixed(2);
      el('lifecycle-external-form').hidden=false;
    }
    el('lifecycle-deposit').focus();
  });
  el('lifecycle-cancel-external').addEventListener('click',closeExternal);
  el('lifecycle-external-form').addEventListener('input',previewExternal);
  el('lifecycle-external-form').addEventListener('change',previewExternal);
  el('lifecycle-external-form').addEventListener('submit',async event=>{
    event.preventDefault();
    const form=event.target,submit=el('lifecycle-save-external');
    if(!contact||form.hidden||submit.disabled||!canRecordExternal()||!form.reportValidity())return;
    if(!externalPreview?.terms||externalPreview.key!==JSON.stringify(externalTerms()))return previewExternal();
    const run=epoch,id=contact.id,user=portal.currentUserId(),terms=externalPreview.terms;
    for(const field of form.elements)field.disabled=true;
    el('lifecycle-choose-program').disabled=el('lifecycle-prepare-agreement').disabled=true;
    status('lifecycle-status','Saving external payment…');
    try{
      const data=await rpc('record_external_enrollment_deposit',terms);
      if(!valid(run,id,user))return;
      if(data?.activation_id!==terms.p_activation_id||(data.plan_code||data.enrollment_plan?.plan_code)!==terms.p_plan_code||
        !matchesTerms(data.external_payment,terms))
        throw new Error('Payment not confirmed. Reopen the record and check the payment before retrying.');
      state=data;
      closeExternal();
      document.dispatchEvent(new CustomEvent('ra:lifecycle-enrollment-saved',{detail:{contactId:id}}));
      status('lifecycle-status','External payment plan saved.');
    }catch(error){
      if(valid(run,id,user))status('lifecycle-status',error.message);
    }finally{
      if(valid(run,id,user)){
        if(!form.hidden){
          for(const field of form.elements)field.disabled=false;
          for(const id of ['installments','deposit-installments'])el('lifecycle-'+id).disabled=el('lifecycle-'+id).hidden;
        }
        render();
      }
    }
  });
  function resetReceipt(){
    receipt=null;
    const form=el('lifecycle-receipt-form');
    if(!form)return;
    form.hidden=true;
    form.reset();
    el('lifecycle-receipt-amount').removeAttribute('max');
    el('lifecycle-receipt-amount').disabled=el('lifecycle-save-receipt').disabled=false;
    status('lifecycle-receipt-note','');
  }
  el('lifecycle-receipt-form').addEventListener('submit',async event=>{
    event.preventDefault();
    const field=el('lifecycle-receipt-amount'),button=el('lifecycle-save-receipt');
    const external=state?.external_payment;
    if(!contact||!external||event.target.hidden||button.disabled||!allowed('finance.manage')||!event.target.reportValidity())return;
    const amount=cents('receipt-amount');
    if(!amount||amount>external.total_cents-external.paid_cents){
      status('lifecycle-status','Enter a positive amount up to the outstanding balance.');
      return;
    }
    // Keep the receipt ID across retries in case the first response was lost.
    if(receipt?.amount!==amount)receipt={amount,id:crypto.randomUUID()};
    const run=epoch,id=contact.id,user=portal.currentUserId(),activation=state.activation_id;
    button.disabled=field.disabled=true;
    status('lifecycle-status','Recording installment…');
    try{
      const data=await rpc('record_external_enrollment_receipt',{
        p_contact_id:id,p_activation_id:activation,p_received_cents:amount,p_receipt_id:receipt.id
      });
      if(!valid(run,id,user))return;
      if(data?.activation_id!==activation||!(data.external_payment?.paid_cents>=external.paid_cents+amount))
        throw new Error('Payment not confirmed. Reopen the record and review the amount received.');
      resetReceipt();
      state=data;
      render();
      await portal.openContact(id);
      if(contact?.id===id&&portal.currentUserId()===user)status('lifecycle-status','Installment recorded.');
    }catch(error){
      if(valid(run,id,user))status('lifecycle-status',error.message);
    }finally{
      if(valid(run,id,user))button.disabled=field.disabled=false;
    }
  });
  el('lifecycle-prepare-agreement').addEventListener('click',()=>{if(state?.agreement_mapping_ready&&!state.supersession)el('client-agreement-assign').click();});
  el('lifecycle-request-payment').addEventListener('click',()=>{
    if(!contact||!allowed('finance.manage')||replacementForm||!(canRequestEnrollmentPayment()||canViewPaymentLink()))return;
    document.dispatchEvent(new CustomEvent('ra:lifecycle-payment-requested',{
      detail:{contactId:contact.id,activationId:state.activation_id}
    }));
  });
  document.addEventListener('ra:contact-opened',event=>{
    reset();contact=event.detail.contact;enrollmentStatus=event.detail.enrollmentStatus;load();
  });
  document.addEventListener('ra:client-foundation-loaded',event=>{
    if(!contact || event.detail.contactId!==contact.id)return;
    foundation=event.detail;
    if(state)status('lifecycle-next',nextStep());
  });
  for(const event of ['ra:contact-closed','ra:staff-access-reset','ra:identity-reset','ra:permissions-reset']){
    document.addEventListener(event,reset);
  }
  document.addEventListener('ra:lifecycle-agreement-updated',()=>{if(contact)load();});
  document.addEventListener('ra:permissions-loaded',()=>{el('people-add-client').hidden=!allowed('crm.manage');if(contact)load();});
  client.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'||(portal.currentUserId()&&session?.user?.id!==portal.currentUserId()))reset();});
})();
