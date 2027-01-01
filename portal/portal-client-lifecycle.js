/* Client enrollment lifecycle. Catalog and readiness values are server authoritative. */
(() => {
  'use strict';
  const portal=window.RA_PORTAL;if(!portal)return;
  const client=portal.authClient,el=id=>document.getElementById(id);
  const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
  const allowed=key=>['owner','admin'].includes(portal.currentStaffRole?.())&&portal.hasPermission?.(key)===true;
  let epoch=0,contact=null,state=null,options=null,creationRequest=null,creationPayload=null;
  let enrollmentStatus=null,foundation=null;
  let countryPreview=null,previewRequest=0,contactUser=null;
  let externalPreview=null,externalSelection=null,receipt=null;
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
  const retryEnrollment=node('button','Retry Enrollment');
  retryEnrollment.id='lifecycle-retry';
  retryEnrollment.type='button';
  retryEnrollment.className='secondary-button';
  retryEnrollment.hidden=true;
  el('lifecycle-status').after(retryEnrollment);
  retryEnrollment.addEventListener('click',async()=>{
    if(retryEnrollment.hidden||!contact||contactUser!==portal.currentUserId()||!allowed('finance.manage'))return;
    const run=epoch+1,id=contact.id,user=contactUser;
    await load();
    if(valid(run,id,user)&&state&&!state.terms_locked)el('lifecycle-choose-program').click();
  });
  function reset(){
    contactUser=null;
    retryEnrollment.hidden=true;
    accountInvite.hidden=true;
    enrollmentStatus=foundation=null;status('lifecycle-next','');status('lifecycle-status','');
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
  function foundationsTerms(plan){
    const pricing=window.RVAFoundationsPricing;
    const foundations=pricing?.isFoundations(plan)??(plan.program_code==='holistic-foundations');
    if(!foundations||plan.external_payment||plan.amount_cents===0)return null;
    const tier=pricing?.tier(plan);
    if(tier)return tier;
    // Keep the established-member annual contract distinct from today's offers.
    if(plan.plan_code==='holistic_foundations_annual_established'&&plan.billing_cadence==='annual')return null;
    const name=plan.catalog_only?'Catalog plan':plan.plan_code==='holistic_foundations_monthly_flex'?'Monthly Flex':'Other plan';
    return {name,label:name+' · Review the recorded terms with Finance.'};
  }
  function planText(plan,terms=foundationsTerms(plan)){
    if(terms)return terms.label;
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
  function requiresSchedule(plan){
    return plan.amount_cents!==0&&(plan.catalog_only||!['live_ready','sandbox_ready'].includes(plan.checkout_state));
  }
  function proposedSchedule(plan){
    const market=pickerOptions()?.market_code,currency={CA:'CAD',US:'USD',GB:'GBP'}[market];
    const total=plan.catalog_only?(plan.billing_cadence==='one_time'?plan.catalog_cents:null):plan.minimum_contract_amount_cents;
    if(!currency||plan.currency!==currency||!Number.isSafeInteger(total)||total<=0)return null;
    return {plan_code:plan.plan_code,program_name:plan.display_name,currency,fixed_total_cents:total};
  }
  function renderPlanDetail(){
    const plan=selectedPlan(),box=el('lifecycle-plan-detail'),override=el('lifecycle-annual-override');
    const readOnly=!options||options.country_required===true||state?.terms_locked===true;
    box.replaceChildren();
    appendProgramDetails(box,el('lifecycle-program').value,pickerOptions());
    const save=el('lifecycle-save-enrollment');
    save.textContent='Save Enrollment';
    save.disabled=readOnly||plan?.eligibility?.eligible!==true;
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
    const terms=foundationsTerms(plan);
    box.append(node('strong',planText(plan,terms)));
    if(!terms&&plan.description)box.append(node('p',plan.description));
    if(plan.catalog_only){
      const duration=plan.duration_days?plan.duration_days+' days':plan.minimum_commitment_months?plan.minimum_commitment_months+' months':'Flexible duration';
      box.append(node('p',duration));
    }
    const eligibility=plan.eligibility||{};
    if(!terms&&plan.minimum_contract_amount_cents)box.append(node('p',money(plan.minimum_contract_amount_cents,plan.currency)+' minimum.'));
    if(plan.plan_code==='holistic_foundations_annual_established'){
      box.append(node('p',eligibility.eligible?`Annual Discount Eligible (${eligibility.qualifying_months||0} qualifying months).`:`Annual plan unavailable: ${eligibility.reason||'six qualifying months required'}.`));
      override.hidden=readOnly||!!eligibility.eligible;
      el('lifecycle-override-reason').disabled=override.hidden;
    }
    if(requiresSchedule(plan)&&!state?.external_payment){
      const proposal=proposedSchedule(plan);
      const currency={CA:'CAD',US:'USD',GB:'GBP'}[pickerOptions()?.market_code]||'the selected market';
      if(!proposal){
        save.disabled=true;
        box.append(node('p','Enrollment blocked for '+currency+'. No checkout-ready price or fixed total for an external payment schedule. Ask Finance to configure the price.'));
      }else{
        save.textContent='Set Up External Payments';
        box.append(node('p','No checkout-ready price for '+currency+'. Save a payment schedule with this enrollment.'));
      }
      return;
    }
    if(readOnly)return;
    if(state?.agreement_publication_status==='held')box.append(node('p','Agreement publication is held. You can save the enrollment intent.'));
    else box.append(node('p','Save the enrollment, then prepare the required agreement.'));
  }
  function renderPlans(){
    const select=el('lifecycle-plan'),current=state?.plan_code||state?.enrollment_plan?.plan_code;
    const plans=programPlans();
    if(el('lifecycle-program').value==='holistic-foundations'){
      // Only order the displayed options. Keep the saved selection and server IDs.
      const order=plan=>window.RVAFoundationsPricing?.tier(plan)?.months??Infinity;
      plans.sort((a,b)=>order(a)-order(b));
    }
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
      state.payment_satisfied!==true && !['inactive','suspended'].includes(state.member_access);
  }
  function canRecordExternal(){
    if(externalSelection)return !state?.terms_locked&&allowed('finance.manage')&&externalSelection.plan_code===selectedPlan()?.plan_code;
    return state?.terms_locked===false&&state.fixed_total_cents>0&&state.activation_id&&state.currency&&!state.external_payment&&
      (state.plan_code||state.enrollment_plan?.plan_code)&&allowed('finance.manage');
  }
  function nextStep(){
    if(state.staff_finance_review)return state.agreement_status==='not_sent'
      ?'Prepare the agreement or record a prior signature in Enrollment adjustments.'
      :'Open Enrollment adjustments to review payments, scheduled amounts and the current balance.';
    if(signingInvoiceAvailable())return state.currency==='USD'
      ?'Create the signing invoice, or record a payment already collected at the terminal under Invoices.'
      :'Create the signing invoice under Invoices.';
    if(state.signing_blocker)return state.signing_blocker;
    if(!state.enrollment_created)return options.country_required?'Enrollment not started. Choose a country to preview plans.':'Enrollment not started. Choose a program and plan.';
    if(state.agreement_publication_status==='held')return 'Agreement issuance is unavailable while the legal release gate is held.';
    if(!state.agreement_mapping_ready)return 'An approved plan-specific agreement mapping is required.';
    if(state.external_payment&&!state.external_payment.threshold_met){
      return ['signed','waived'].includes(state.agreement_status)?
        'Waiting for the deposit threshold. Record each installment when received.':
        'The program starts after signing and reaching the deposit threshold.';
    }
    if(state.ready_for_access===true){
      // Readiness alone doesn't establish that this journey and membership are active.
      if(enrollmentStatus==='not_started')return 'Enrollment not started. Review the journey and membership before confirming access.';
      if(enrollmentStatus!=='completed')return 'Review the enrollment journey before confirming access.';
      if(state.activation_id && state.activation_status==='active' && state.account_claimed===true &&
         state.member_access==='active' && state.membership_status==='active' &&
         foundation?.activationId===state.activation_id && foundation.active && foundation.activeEntitlements>0)
        return 'Enrollment is complete and member access is active.';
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
    // Use the saved activation and its snapshot, never the current offer's price.
    const terms=state.plan_code||state.amount_cents!=null||state.enrollment_plan
      ?foundationsTerms({...state.enrollment_plan,...state}):null;
    const planName=terms?.name||saved?.display_name||state.plan_code||'Not selected';
    const billing=terms?.label||(saved?.catalog_only?catalogPrice(saved):state.amount_cents!=null?approvedPrice(state,true):'Not selected');
    const payment=saved?.catalog_only?'Not configured':state.payment_satisfied===true?(state.payment_status==='waived'?'Waived':'Confirmed'):state.enrollment_created?'Awaiting payment':'Not prepared';
    const values={Recipient:state.email||'Email required',Account:state.account_claimed?'Verified account linked':'Setup not complete',Enrollment:state.enrollment_created?'Saved':'Not started',Program:state.program_name||'Not selected',Plan:planName,Market:state.market_code?`${state.market_code} / ${state.currency}`:options.market_code||'Set client country',Billing:billing,Agreement:agreementState,Invitation:state.invitation?(state.invitation.provider_accepted?'Provider accepted (receipt not verified)':state.invitation.status):'Not sent',Payment:payment,Membership:state.membership_status||'Not prepared',Access:state.member_access||'Not prepared'};
    const external=state.external_payment;
    if(external){
      const format=cents=>money(cents,external.currency);
      values.Billing=external.threshold_met?'Phase 2 · Remaining balance':'Phase 1 · Deposit';
      if(external.paid_cents===external.total_cents)values.Billing='Paid in full externally';
      values.Payment=`${format(external.paid_cents)} received · ${format(external.total_cents-external.paid_cents)} remaining · ${format(external.total_cents)} total`;
      values['Deposit threshold']=depositProgress(external);
      if(external.installment_count)values['Remainder plan']=installmentSummary(external);
    }else if(saved?.catalog_only&&!state.fixed_total_cents&&state.terms_locked===false){
      values.Payment='In Programs, set the one-time price and program currency to match this enrollment. Then save the updated plan here.';
    }
    showSigningBalance(values);
    if(state.terms_locked)values.Terms='Locked';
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
    el('lifecycle-prepare-agreement').disabled=!state.enrollment_created||!state.agreement_mapping_ready||
      state.agreement_publication_status==='held'||state.agreement_status==='signed';
    el('lifecycle-request-payment').disabled=!canRequestEnrollmentPayment();
    configureSigningAction();
    accountInvite.hidden=!canInviteSignedAccount();
    accountInvite.disabled=invitationRequest===state.activation_id;
    renderOptions();
  }
  async function load(){
    accountInvite.hidden=true;
    retryEnrollment.hidden=true;
    const run=++epoch,id=contact?.id,user=portal.currentUserId();
    if(!id||!user||user!==contactUser||!allowed('finance.manage')){reset();return;}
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
      retryEnrollment.hidden=false;
      status('lifecycle-status',error.message||'Enrollment could not be loaded. Try again.');
    }
  }
  el('people-add-client').addEventListener('click',()=>{if(!allowed('crm.manage'))return;close();el('lifecycle-create-modal').hidden=false;el('lifecycle-first-name').focus();});
  el('lifecycle-create-close').addEventListener('click',close);
  el('lifecycle-create-modal').addEventListener('click',event=>{if(event.target===el('lifecycle-create-modal'))close();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!el('lifecycle-create-modal').hidden)close();});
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
    if(!state||state.terms_locked||contactUser!==portal.currentUserId()||!allowed('finance.manage'))return;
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
    if(requiresSchedule(plan)&&!state.external_payment){
      const proposal=proposedSchedule(plan);
      if(!proposal){renderPlanDetail();return;}
      closeExternal();
      externalSelection=proposal;
      showExternal(proposal);
      return;
    }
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
  // Only the authenticated preview can set installment amounts and dates.
  function closeExternal(){
    externalSelection=externalPreview=null;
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
    const source=externalSelection||state;
    const deposit=cents('deposit'),threshold=cents('threshold'),total=source.fixed_total_cents;
    const phaseOne=deposit<threshold,phaseTwo=Math.max(deposit,threshold)<total;
    for(const [id,show] of [['deposit-installments',phaseOne],['installments',phaseTwo]]){
      const fields=el('lifecycle-'+id);
      fields.hidden=fields.disabled=!show;
    }
    if(!Number.isInteger(deposit)||!threshold||deposit>total||threshold>total)return null;
    return {
      p_contact_id:contact.id,p_activation_id:source.activation_id,p_plan_code:source.plan_code||source.enrollment_plan.plan_code,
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
       payment.currency!==(externalSelection||state).currency||payment.total_cents!==(externalSelection||state).fixed_total_cents)return false;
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
  function externalRequest(terms,preview){
    if(!externalSelection)return rpc(preview?'preview_external_enrollment_deposit':'record_external_enrollment_deposit',terms);
    const {p_contact_id,p_plan_code,p_activation_id,...schedule}=terms;
    return rpc('enroll_with_external_schedule',{p_contact_id,p_plan_code,p_preview:preview,
      p_schedule:{...schedule,currency:externalSelection.currency}});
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
      const payment=await externalRequest(terms,true);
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
    showExternal(state);
  });
  function showExternal(source){
    el('lifecycle-enrollment-form').hidden=true;
    status('lifecycle-status','');
    status('lifecycle-external-plan',source.program_name+' · '+source.currency+' '+money(source.fixed_total_cents,source.currency)+' total');
    if(el('lifecycle-external-form').hidden){
      for(const id of ['threshold','deposit'])el('lifecycle-'+id).max=(source.fixed_total_cents/100).toFixed(2);
      el('lifecycle-threshold').value=(Math.ceil(source.fixed_total_cents/3)/100).toFixed(2);
      el('lifecycle-external-form').hidden=false;
    }
    el('lifecycle-deposit').focus();
  }
  el('lifecycle-cancel-external').addEventListener('click',()=>{
    if(externalSelection)el('lifecycle-enrollment-form').hidden=false;
    closeExternal();
  });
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
      const data=await externalRequest(terms,false);
      if(!valid(run,id,user))return;
      if(!data?.activation_id||(!externalSelection&&data.activation_id!==terms.p_activation_id)||(data.plan_code||data.enrollment_plan?.plan_code)!==terms.p_plan_code||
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
  function signingInvoiceAvailable(){
    return !state?.staff_finance_review && state?.program_code==='total-wellness-12' && state.agreement_status==='signed' &&
      state.agreement_mapping_ready && state.payment_status==='pending' && !state.payment_satisfied &&
      !state.external_payment && !state.supersession && state.activation_id && !state.signing_blocker &&
      state.agreement_publication_status!=='held' && !['inactive','suspended'].includes(state.member_access) &&
      allowed('finance.manage') && allowed('finance.view');
  }
  // The Action Center and legacy override drawer read a frozen activation.
  // Share only the current, server-derived status for the same enrollment.
  portal.enrollmentPaymentStatus=activationId=>{
    if(!activationId||activationId!==state?.activation_id||!state.payment_summary||
       !contact||contactUser!==portal.currentUserId()||!allowed('finance.manage'))return null;
    const square=state.payment_summary.square_cents;
    return {status:state.payment_status,viaSquare:Number.isSafeInteger(square)&&square>0};
  };
  function showSigningBalance(values){
    const square=state.payment_summary?.square_cents;
    if(Number.isSafeInteger(square)&&square>0)values['Paid via Square']=money(square,state.currency);
    if(state.staff_finance_review){
      values.Payment=money(state.credited_cents,state.currency)+' credited · '+
        (state.balance_cents<0?money(-state.balance_cents,state.currency)+' surplus credit':money(state.balance_cents,state.currency)+' still owed');
      values.Billing=money(state.total_cents,state.currency)+' total · See Enrollment adjustments';
      return;
    }
    if(state.program_code!=='total-wellness-12')return;
    if(state.signing_payment_state==='partially_paid'){
      values.Payment=money(state.signing_credit_cents,state.currency)+' received at signing · '+
        money(state.balance_cents,state.currency)+' still owed';
    }else if(signingInvoiceAvailable())values.Payment='Awaiting signing payment';
  }
  const signingAction=el('lifecycle-request-payment');
  const standardLabel=signingAction.textContent;
  function configureSigningAction(){
    if(state.staff_finance_review){
      signingAction.disabled=!allowed('finance.manage');
      signingAction.textContent='Review Enrollment adjustments';
      return;
    }
    if(signingAction.textContent==='Review Enrollment adjustments')signingAction.textContent=standardLabel;
    if(signingInvoiceAvailable()){
      signingAction.textContent='Create signing invoice';
      signingAction.disabled=false;
    }else if(signingAction.textContent==='Create signing invoice')signingAction.textContent=standardLabel;
  }
  signingAction.addEventListener('click',event=>{
    if(contact&&state?.staff_finance_review&&allowed('finance.manage')&&!signingAction.disabled){
      event.stopImmediatePropagation();
      document.dispatchEvent(new CustomEvent('ra:enrollment-adjustments-requested',{
        detail:{contactId:contact.id,activationId:state.activation_id}
      }));
      return;
    }
    if(!contact||!signingInvoiceAvailable()||signingAction.disabled)return;
    event.stopImmediatePropagation();
    document.dispatchEvent(new CustomEvent('ra:lifecycle-invoice-requested',{
      detail:{contactId:contact.id,activationId:state.activation_id}
    }));
  },true);
  // Signed enrollment account invitation. No contract preparation or payment mutation.
  const accountInvite=node('button','Send Account Invitation');
  accountInvite.type='button';
  accountInvite.id='lifecycle-invite-account';
  accountInvite.className='secondary-button';
  accountInvite.hidden=true;
  el('lifecycle-prepare-agreement').after(accountInvite);
  let invitationRequest=null;
  function canInviteSignedAccount(){
    return Boolean(contact && allowed('finance.manage') && state?.activation_id && state.email &&
      state.account_claimed===false && state.agreement_status==='signed' &&
      ['pending','ready'].includes(state.activation_status) &&
      !['inactive','suspended','active','payment_suspended'].includes(state.member_access));
  }
  accountInvite.addEventListener('click',async()=>{
    if(!canInviteSignedAccount() || invitationRequest===state.activation_id)return;
    const run=epoch,id=contact.id,user=portal.currentUserId(),activation=state.activation_id,email=state.email;
    if(!window.confirm('Send a private account invitation to '+email+'? The signed agreement and payment terms will stay unchanged.'))return;
    invitationRequest=activation;
    accountInvite.disabled=true;
    status('lifecycle-status','Preparing the private account invitation…');
    try{
      const agreement=await rpc('issue_signed_account_invitation',{
        p_contact_id:id,p_activation_id:activation,p_expected_email:email
      });
      if(!valid(run,id,user)||state?.activation_id!==activation)return;
      if(!agreement)throw Error('Invitation unavailable');
      const result=await client.functions.invoke('client-lifecycle-delivery',{body:{client_agreement_id:agreement}});
      if(!valid(run,id,user)||state?.activation_id!==activation)return;
      if(result.error||result.data?.provider_accepted!==true)throw Error('Delivery unconfirmed');
      state.invitation={status:'sent',provider_accepted:true};
      render();
      status('lifecycle-status','The email provider accepted the account invitation. The client must verify their email to claim this enrollment.');
    }catch{
      if(valid(run,id,user)&&state?.activation_id===activation)
        status('lifecycle-status','Account invitation delivery could not be confirmed. Refresh the enrollment and check the recipient and account status before retrying.');
    }finally{
      if(invitationRequest===activation)invitationRequest=null;
      if(state?.activation_id===activation)accountInvite.disabled=false;
    }
  });
  el('lifecycle-prepare-agreement').addEventListener('click',()=>{if(state?.agreement_mapping_ready)el('client-agreement-assign').click();});
  el('lifecycle-request-payment').addEventListener('click',()=>{
    if(!contact||!allowed('finance.manage')||!canRequestEnrollmentPayment())return;
    document.dispatchEvent(new CustomEvent('ra:lifecycle-payment-requested',{
      detail:{contactId:contact.id,activationId:state.activation_id}
    }));
  });
  document.addEventListener('ra:contact-opened',event=>{
    reset();
    const {contact:record,contactId,enrollmentStatus:progress}=event.detail;
    if(!record?.id||(contactId&&contactId!==record.id))return;
    contactUser=portal.currentUserId();
    if(!contactUser)return;
    // Contacts may open while permissions are loading. Retain this identity
    // until the scoped permission event, without fetching enrollment data.
    contact=record;
    enrollmentStatus=progress;
    if(allowed('finance.manage'))load();
  });
  document.addEventListener('ra:lifecycle-enrollment-saved',event=>{
    if(event.detail?.activationId&&contact?.id===event.detail.contactId&&allowed('finance.manage'))load();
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
