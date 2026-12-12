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
    return (pickerOptions()?.plans||[]).filter(plan=>(plan.program_code||'holistic-foundations')===code);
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
    const readOnly=!options||options.country_required===true;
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
      if(pickerOptions()&&!programPlans().length)box.append(node('p',
        el('lifecycle-program').value?'No approved price for this market. Ask an Owner to review the program.':'No active programs are available.'));
      return;
    }
    box.append(node('strong',planText(plan)));
    if(plan.description)box.append(node('p',plan.description));
    if(plan.catalog_only){
      const duration=plan.duration_days?plan.duration_days+' days':plan.minimum_commitment_months?plan.minimum_commitment_months+' months':'Flexible duration';
      box.append(node('p',duration+' · Catalog assignment only. Confirm pricing with the coach before billing.'));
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
    const selected=(!el('lifecycle-enrollment-form').hidden&&programs.value)||state.program_code;
    programs.replaceChildren();
    const rows=source?(source.programs||[{program_code:'holistic-foundations',name:'Holistic Foundations'}]):[];
    for(const row of rows)programs.add(new Option(row.name,row.program_code));
    programs.disabled=!rows.length;
    if(rows.some(row=>row.program_code===selected))programs.value=selected;
    renderPlans();
  }
  function canRequestEnrollmentPayment(){
    return Boolean(state?.activation_id) && state.agreement_mapping_ready===true && ['signed','waived'].includes(state.agreement_status) &&
      state.payment_satisfied!==true && !['inactive','suspended'].includes(state.member_access);
  }
  function nextStep(){
    if(!state.enrollment_created)return options.country_required?'Enrollment not started. Choose a country to preview plans.':'Enrollment not started. Choose a program and plan.';
    if(state.enrollment_plan?.catalog_only)return 'Program assignment saved. Confirm the billing terms with the coach before proceeding.';
    if(state.agreement_publication_status==='held')return 'Agreement issuance is unavailable while the legal release gate is held.';
    if(!state.agreement_mapping_ready)return 'An approved plan-specific agreement mapping is required.';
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
    if(!['signed','waived'].includes(state.agreement_status))return 'The enrollment payment link requires a signed or waived agreement.';
    if(canRequestEnrollmentPayment())return 'Create a private payment link for this enrollment.';
    if(state.payment_satisfied===true)return 'The payment requirement is satisfied. Review the required agreements.';
    return 'Review the agreement and payment statuses.';
  }
  function render(){
    if(!state||!contact)return;
    el('client-lifecycle-section').hidden=false;
    const agreementState=state.agreement_publication_status==='held'?'Publication held — legal review pending':state.agreement_status||'Not prepared';
    const saved=state.enrollment_plan||options.plans?.find(plan=>plan.plan_code===state.plan_code);
    const billing=saved?.catalog_only?catalogPrice(saved):state.amount_cents!=null?approvedPrice(state,true):'Not selected';
    const payment=saved?.catalog_only?'Not configured':state.payment_satisfied===true?(state.payment_status==='waived'?'Waived':'Confirmed'):state.enrollment_created?'Awaiting payment':'Not prepared';
    const values={Recipient:state.email||'Email required',Account:state.account_claimed?'Verified account linked':'Setup not complete',Enrollment:state.enrollment_created?'Saved':'Not started',Program:state.program_name||'Not selected',Plan:saved?.display_name||state.plan_code||'Not selected',Market:state.market_code?`${state.market_code} / ${state.currency}`:options.market_code||'Set client country',Billing:billing,Agreement:agreementState,Invitation:state.invitation?(state.invitation.provider_accepted?'Provider accepted (receipt not verified)':state.invitation.status):'Not sent',Payment:payment,Membership:state.membership_status||'Not prepared',Access:state.member_access||'Not prepared'};
    const list=el('lifecycle-state');list.replaceChildren();for(const [key,value]of Object.entries(values)){const d=node('div');d.append(node('dt',key),node('dd',value));list.append(d);}
    if(state.enrollment_created)appendProgramDetails(list,state.program_code);
    status('lifecycle-next',nextStep());
    el('lifecycle-prepare-agreement').disabled=!state.enrollment_created||!state.agreement_mapping_ready;
    el('lifecycle-request-payment').disabled=!canRequestEnrollmentPayment();
    renderOptions();
  }
  async function load(){
    const run=++epoch,id=contact?.id,user=portal.currentUserId();if(!id||!allowed('finance.manage')){reset();return;}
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
      el('lifecycle-choose-program').disabled=false;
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
    event.preventDefault();if(!contact||!options||options.country_required||!allowed('finance.manage')||!event.target.reportValidity())return;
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
  el('lifecycle-prepare-agreement').addEventListener('click',()=>{if(state?.agreement_mapping_ready)el('client-agreement-assign').click();});
  el('lifecycle-request-payment').addEventListener('click',()=>{
    if(!contact||!allowed('finance.manage')||!canRequestEnrollmentPayment())return;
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
  document.addEventListener('ra:contact-closed',reset);document.addEventListener('ra:staff-access-reset',reset);
  document.addEventListener('ra:lifecycle-agreement-updated',()=>{if(contact)load();});
  document.addEventListener('ra:permissions-loaded',()=>{el('people-add-client').hidden=!allowed('crm.manage');if(contact)load();});
  client.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'||(portal.currentUserId()&&session?.user?.id!==portal.currentUserId()))reset();});
})();
