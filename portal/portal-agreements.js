(() => {
  "use strict";
  const portal=window.RA_PORTAL;
  if(!portal)return;

  const client=portal.authClient;
  const el=(id)=>document.getElementById(id);

  let templates=[];
  let programRequirements=[];
  let programs=[];
  let activeContact=null;
  let clientAgreements=[];
  let agreementEpoch=0;
  let modalEpoch=0;
  let prefillEpoch=0;
  let preparedTemplate=null;
  let assignmentBusy=false;
  const current=(epoch,contactId,user)=>epoch===agreementEpoch&&contactId===activeContact?.id&&user===portal.currentUserId();

  function moneyInput(cents,currency){
    if(cents===null||cents===undefined)return "";
    return (Number(cents)/100).toFixed(2);
  }

  function todayLocal(){
    const d=new Date();
    const pad=(n)=>String(n).padStart(2,"0");
    return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
  }

  function displayDateFromInput(value){
    if(!value)return "";
    const [y,m,d]=value.split("-");
    const date=new Date(Number(y),Number(m)-1,Number(d));
    return date.toLocaleDateString(undefined,{year:"numeric",month:"long",day:"numeric"});
  }

  function currencyText(amount,currency){
    if(amount===""||amount===null||amount===undefined)return "";
    const value=Number(amount);
    if(!Number.isFinite(value))return "";
    return new Intl.NumberFormat("en-US",{style:"currency",currency:currency||"USD",currencyDisplay:"code"}).format(value);
  }

  function prefillEnrollmentTerms(intent,periodField=null){
    // Pricing overlays also call this after the saved external schedule branch.
    // Never fall through to the generic flexible monthly copy for fixed plans.
    const review=message=>{
      preparedTemplate=null;
      portal.showStatus(el("client-agreement-assign-status"),message,"error");
      return true;
    };
    const lockTerms=()=>{
      for(const field of ["monthly-fee","term-duration","good-faith-deposit","adjusted-monthly-payment","appendix-a"]){
        el("contract-"+field).readOnly=true;
      }
    };
    if(intent.program_code==="total-wellness-12"&&intent.plan_code==="total_wellness_12_annual"){
      if(intent.amount_cents!==3000000||intent.minimum_contract_amount_cents!==3000000||
         intent.commitment_months!==12||intent.coverage_months!==12||intent.billing_choice!=="one_time"||
         intent.billing_cadence!=="annual"||!["CAD","USD"].includes(intent.currency)){
        return review("Review the saved Intensive total, duration and currency before assigning the agreement.");
      }
      lockTerms();
      el("contract-good-faith-deposit").value="10000.00";
      el("contract-term-duration").value="12 months";
      el("contract-appendix-a").value=[intent.program_name+" · Total "+intent.currency+" 30000.00",
        "Due at signing: "+intent.currency+" 10000.00",
        "Remaining after signing payment: "+intent.currency+" 20000.00"].join("\n");
      return true;
    }
    if(intent.program_code==="holistic-foundations"&&intent.amount_cents===8900&&
       ["CAD","USD"].includes(intent.currency)){
      return review("Retired Foundations price. Review and correct the saved plan before assigning new terms.");
    }
    const tier=window.RVAFoundationsPricing?.tier(intent);
    const period={
      holistic_foundations_monthly_99:1,holistic_foundations_3_month:3,
      holistic_foundations_6_month:6,holistic_foundations_annual:12
    }[intent.plan_code];
    if(intent.program_code==="holistic-foundations"&&period&&["CAD","USD"].includes(intent.currency)&&
       (tier?.months!==period||intent.billing_choice!=="monthly"||
        (periodField!=null&&Number(periodField)!==period))){
      return review("Check the current Foundations plan, price and interval before assigning the agreement.");
    }
    if(!tier)return false;
    if(tier.savedTerm){
      return review("The advertised 3-month minimum differs from the saved minimum of "+tier.savedTerm+
        ". Review the saved terms before assigning this agreement.");
    }
    if(period&&(intent.billing_cadence!=="monthly"||intent.commitment_months!==Math.max(3,period)||
      intent.minimum_contract_amount_cents!==(period===1?29700:intent.amount_cents)||
      Number(intent.billing_interval_months??1)!==period)){
      return review("Review the saved Foundations price, interval and minimum before assigning the agreement.");
    }
    const monthly=tier.months===1;
    const recurring=intent.billing_choice==="monthly";
    const amount=moneyInput(intent.amount_cents,intent.currency);
    if(monthly&&recurring){
      el("contract-monthly-fee").value=amount;
      el("contract-adjusted-monthly-payment").value=amount;
    }else if(recurring&&periodField===tier.months){
      // Only the deployed interval-aware form has a per-period merge field.
      el("contract-adjusted-monthly-payment").value=amount;
    }
    lockTerms();
    el("contract-term-duration").value=monthly?"3-month minimum":tier.name+(tier.months===3?" paid up front":"");
    el("contract-appendix-a").value=intent.program_name+"\n"+tier.label;
    return true;
  }

  async function prefillClientContract(){
    preparedTemplate=null;
    portal.showStatus(el("client-agreement-assign-status"),"");
    const templateId=el("client-agreement-template-select").value;
    const template=templates.find(t=>t.id===templateId);
    const isContract=template?.document_type==="client_contract";
    el("client-contract-fields").classList.toggle("hidden",!isContract);
    const usesProgramName=(template?.merge_schema?.required||[]).includes("program_name");
    el("contract-program-name").closest("label").classList.toggle("hidden",!usesProgramName);
    el("contract-program-level").closest("label").classList.toggle("hidden",usesProgramName);
    if(!isContract||!activeContact)return;
    const run=agreementEpoch,id=activeContact.id,user=portal.currentUserId(),modal=modalEpoch,prefill=++prefillEpoch;
    el("contract-effective-date").value=todayLocal();
    el("contract-client-name").value=portal.personName(activeContact);
    el("contract-program-name").value="";
    for(const field of ["secondary-client-name","program-level","monthly-fee","term-duration","good-faith-deposit","adjusted-monthly-payment","special-conditions","appendix-a"])el("contract-"+field).value="";
    const enrollment=await client.rpc("production_client_enrollment_state",{p_contact_id:id});
    if(!current(run,id,user)||modal!==modalEpoch||prefill!==prefillEpoch||templateId!==el("client-agreement-template-select").value)return;
    if(enrollment.error){portal.showStatus(el("client-agreement-assign-status"),"Could not load the current enrollment. Try again.","error");return;}
    const intent=enrollment.data;
    if(Array.isArray(intent?.agreement_template_ids)&&!intent.agreement_template_ids.includes(templateId)){
      portal.showStatus(el("client-agreement-assign-status"),"This agreement no longer matches the enrollment. Reopen the client record.","error");
      return;
    }
    if(intent?.enrollment_created){
      preparedTemplate=templateId;
      subscriptionsCurrencyCache=intent.currency;
      el("contract-program-name").value=intent.program_name;
      const payment=intent.external_payment;
      const fixed=!!payment||intent.enrollment_plan?.catalog_only===true;
      for(const field of ["monthly-fee","term-duration","good-faith-deposit","adjusted-monthly-payment","appendix-a"]){
        el("contract-"+field).readOnly=fixed;
      }
      if(fixed){
        const currency=intent.currency;
        const price=payment?.total_cents??intent.fixed_total_cents;
        el("contract-term-duration").value=intent.commitment_months?intent.commitment_months+" months":intent.program_name;
        const appendix=["Program: "+intent.program_name];
        if(price)appendix.push("Total: "+currencyText(moneyInput(price),currency));
        if(payment){
          el("contract-good-faith-deposit").value=moneyInput(payment.threshold_cents);
          if(payment.frequency==="monthly"&&payment.schedule.length){
            el("contract-monthly-fee").value=moneyInput(payment.schedule[0].amount_cents);
            el("contract-adjusted-monthly-payment").value=moneyInput(payment.schedule[0].amount_cents);
          }
          appendix.push("Deposit required to start: "+currencyText(moneyInput(payment.threshold_cents),currency));
          appendix.push("Received at setup: "+currencyText(moneyInput(payment.deposit_cents),currency));
          for(const [label,rows] of [["Deposit",payment.deposit_schedule],["Remainder",payment.schedule]]){
            for(const row of rows)appendix.push(label+" · "+row.due_date+" · "+currencyText(moneyInput(row.amount_cents),currency));
          }
        }
        el("contract-appendix-a").value=appendix.join("\n");
        return;
      }
      if(prefillEnrollmentTerms(intent))return;
      if(intent.billing_choice==="monthly"){
        el("contract-monthly-fee").value=moneyInput(intent.amount_cents,intent.currency);
        el("contract-adjusted-monthly-payment").value=moneyInput(intent.amount_cents,intent.currency);
      }else{
        portal.showStatus(el("client-agreement-assign-status"),"Pay-in-full enrollment saved. Use approved pay-in-full agreement terms; do not enter the total as a monthly fee.");
      }
      el("contract-term-duration").value=intent.plan_code==="holistic_foundations_annual_established"?"12-month paid term":intent.plan_code==="holistic_foundations_3_month"?"3-month minimum; month-to-month afterward":"Flexible monthly; no multi-month minimum";
      el("contract-appendix-a").value="Program: "+intent.program_name+"\nPlan: "+intent.plan_code+"\nBilling cadence: "+intent.billing_cadence+"\nSelected amount: "+currencyText(moneyInput(intent.amount_cents,intent.currency),intent.currency);
    }
  }

  function contractMergeValues(){
    const secondary=el("contract-secondary-client-name").value.trim();
    const currency=(subscriptionsCurrencyCache||"USD");
    return {
      currency,
      effective_date:displayDateFromInput(el("contract-effective-date").value),
      client_name:el("contract-client-name").value.trim(),
      secondary_client_name:secondary,
      secondary_client_clause:secondary?" and "+secondary:"",
      program_level:el("contract-program-level").value,
      program_name:el("contract-program-name").value,
      monthly_fee:currencyText(el("contract-monthly-fee").value,currency),
      term_duration:el("contract-term-duration").value.trim(),
      good_faith_deposit:currencyText(el("contract-good-faith-deposit").value,currency),
      adjusted_monthly_payment:currencyText(el("contract-adjusted-monthly-payment").value,currency),
      special_conditions:el("contract-special-conditions").value.trim()||"None.",
      appendix_a_plan_structure:el("contract-appendix-a").value.trim(),
      company_approver_name:portal.staffDirectory().find(s=>s.user_id===portal.currentUserId())?.display_name||"Authorized ReVitalized Representative",
      company_approval_date:new Date().toLocaleDateString(undefined,{year:"numeric",month:"long",day:"numeric"})
    };
  }

  let subscriptionsCurrencyCache="USD";


  function stat(label,value){
    const card=document.createElement("div");
    card.className="agreement-library-stat";
    const s=document.createElement("span");s.textContent=label;
    const b=document.createElement("strong");b.textContent=String(value);
    card.append(s,b);return card;
  }

  let editor=null;
  let libraryRequest=0;
  const canManage=()=>Boolean(portal.currentUserId()&&portal.hasPermission?.("finance.view")&&
    portal.hasPermission?.("finance.manage")&&["owner","admin"].includes(portal.currentStaffRole?.()));
  const field=key=>el("agreement-template-"+key);
  const editing=state=>state&&state===editor&&state.actor===portal.currentUserId()&&canManage();
  const editorStatus=(message,type)=>portal.showStatus(field("status"),message,type);

  function closeTemplateModal(){
    editor=null;
    field("modal").classList.add("hidden");
    field("modal").setAttribute("aria-hidden","true");
    field("form").reset();
    field("plan").replaceChildren();
    el("agreement-attachment-note").textContent="";
    editorStatus("");
  }

  function clearLibrary(){
    libraryRequest++;
    templates=[];programs=[];programRequirements=[];
    el("agreement-library-panel").classList.add("hidden");
    el("agreement-library-list").replaceChildren();
    el("agreement-library-metrics").replaceChildren();
    closeTemplateModal();
  }

  for(const event of ["ra:staff-access-reset","ra:identity-reset","ra:permissions-reset","ra:staff-access-unavailable"]){
    document.addEventListener(event,clearLibrary);
  }

  function closeClientModal(){
    preparedTemplate=null;
    modalEpoch++;prefillEpoch++;
    el("client-agreement-assign-form").reset();
    el("client-contract-fields").classList.add("hidden");
    subscriptionsCurrencyCache="USD";
    el("client-agreement-assign-modal").classList.add("hidden");
    el("client-agreement-assign-modal").setAttribute("aria-hidden","true");
    portal.showStatus(el("client-agreement-assign-status"),"");
  }

  let reader=null;
  function closeReader(){
    if(!reader)return;
    reader.close();
    reader.remove();
    reader=null;
  }

  for(const event of ["ra:contact-opened","ra:contact-closed","ra:staff-access-reset",
    "ra:identity-reset","ra:permissions-reset","ra:staff-access-unavailable"]){
    document.addEventListener(event,closeReader);
  }

  function instanceText(row){
    if(row.rendered_content_text?.trim())return row.rendered_content_text;
    // Unmerged agreements use the immutable template identified at issuance.
    // Never substitute another revision or unfilled contract for a lost snapshot.
    if(row.document_type==="client_contract"||row.rendered_content_hash||!row.content_hash)return;
    return templates.find(t=>t.id===row.agreement_template_id&&t.version===row.template_version&&
      t.content_hash===row.content_hash)?.content_text;
  }

  function instanceDetails(row){
    const signed=row.signed_at||row.acceptance_signed_at;
    const count=row.signature_count,required=row.required_client_signatures;
    return ["v"+row.template_version,
      row.sent_at?"Sent "+portal.formatDate(row.sent_at):"No email send recorded",
      signed?"Signed "+portal.formatDate(signed):"",
      count!=null&&required?count+" of "+required+" client signatures":
        !signed&&row.status!=="signed"?"Unsigned":""
    ].filter(Boolean).join(" · ");
  }

  function addAgreementView(item,actions,row,instance){
    const user=portal.currentUserId();
    const title=instance?row.agreement_name:row.name;
    const view=document.createElement("button");
    view.type="button";
    view.textContent="View";
    view.setAttribute("aria-label","View "+title+" v"+(instance?row.template_version:row.version));
    actions.prepend(view);
    item.addEventListener("click",event=>{
      const button=event.target.closest("button");
      if(button&&button!==view)return;
      if(!user||user!==portal.currentUserId()||!portal.hasPermission?.("finance.view"))return;
      if(instance?(!activeContact||row.contact_id!==activeContact.id||!clientAgreements.includes(row)):
        !templates.includes(row))return;

      closeReader();
      const dialog=document.createElement("dialog");
      reader=dialog;
      dialog.className="agreement-reader";
      dialog.setAttribute("aria-labelledby","agreement-reader-title");
      const close=document.createElement("button");
      close.type="button";
      close.textContent="Close";
      close.addEventListener("click",closeReader);
      dialog.addEventListener("cancel",event=>{event.preventDefault();closeReader();});
      const heading=document.createElement("h2");
      heading.id="agreement-reader-title";
      heading.textContent=title;
      const details=document.createElement("p");
      details.textContent=portal.titleCase(row.status)+" · "+(instance?instanceDetails(row):"v"+row.version);
      const body=document.createElement("div");
      body.tabIndex=0;
      const content=instance?instanceText(row):row.content_text;
      body.textContent=content?.trim()?content:"The text for this agreement version is unavailable.";
      dialog.append(close,heading,details,body);
      document.body.append(dialog);
      dialog.showModal();
    });
  }

  function renderLibrary(aggregateAgreements){
    const panel=el("agreement-library-panel");
    if(!(portal.hasPermission?.("finance.view")??false)){
      panel.classList.add("hidden");
      return;
    }
    panel.classList.remove("hidden");
    el("agreement-new-template").disabled=!canManage();

    const published=templates.filter(t=>t.status==="published").length;
    const draft=templates.filter(t=>t.status==="draft").length;
    const signed=aggregateAgreements.filter(a=>a.status==="signed").length;
    const pending=aggregateAgreements.filter(a=>["not_sent","sent","viewed"].includes(a.status)).length;
    const declined=aggregateAgreements.filter(a=>a.status==="declined").length;

    el("agreement-library-metrics").replaceChildren(
      stat("Published",published),
      stat("Drafts",draft),
      stat("Signed",signed),
      stat("Pending",pending),
      stat("Declined",declined)
    );

    const list=el("agreement-library-list");
    list.replaceChildren();

    if(!templates.length){
      list.innerHTML='<div class="empty-state">No agreement templates have been created yet.</div>';
      return;
    }

    templates.forEach((row)=>{
      const item=document.createElement("article");
      item.className="agreement-template-item";

      const copy=document.createElement("div");
      copy.className="agreement-template-copy";
      const name=document.createElement("strong");name.textContent=row.name;
      const meta=document.createElement("span");
      const requirements=programRequirements.filter(r=>r.agreement_template_id===row.id&&r.active);
      meta.textContent=[
        row.agreement_key,
        "v"+row.version,
        requirements.length?requirements.map(r=>{
          const program=programs.find(p=>p.program_code===r.program_code)?.name||r.program_code;
          return [program,r.plan_code,r.billing_choice?portal.titleCase(r.billing_choice):null,r.currency].filter(Boolean).join(" · ");
        }).join(", "):"No program requirement"
      ].join(" · ");
      copy.append(name,meta);

      const version=document.createElement("div");version.className="agreement-template-state";version.textContent="v"+row.version;
      const status=document.createElement("div");status.className="agreement-template-state";status.textContent=portal.titleCase(row.status);

      const actions=document.createElement("div");actions.className="agreement-template-actions";
      if(canManage()&&["general","client_contract"].includes(row.document_type)&&row.status!=="retired"&&row.agreement_key!=="revitalized-academy-complimentary-client-contract"){
        const action=(label,callback)=>{
          const button=document.createElement("button");
          button.type="button";button.textContent=label;
          button.addEventListener("click",callback);
          actions.append(button);
        };
        action("Edit as new version",()=>openTemplateModal(row));
        if(row.document_type==="client_contract"){
          action(row.status==="draft"?"Publish & attach":"Attach to plan",()=>openTemplateModal(row,true));
        }else if(row.status==="draft"){
          action("Publish",()=>publishDraft(row));
        }
      }

      addAgreementView(item,actions,row,false);
      item.append(copy,version,status,actions);
      list.append(item);
    });
  }

  async function loadLibrary(){
    const user=portal.currentUserId(),run=++libraryRequest;
    if(!user||!portal.hasPermission?.("finance.view"))return clearLibrary();
    if(editor&&!editing(editor))closeTemplateModal();

    const [templatesResult,requirementsResult,programsResult,agreementsResult]=await Promise.all([
      client.from("agreement_templates").select("*").eq("audience","client").order("created_at",{ascending:false}),
      client.from("program_agreement_requirements").select("*"),
      client.from("program_catalog").select("program_code,name,active").eq("active",true).order("name"),
      client.from("admin_client_agreements").select("id,status").limit(5000)
    ]);

    if(user!==portal.currentUserId()||run!==libraryRequest||!portal.hasPermission?.("finance.view"))return;
    const failed=[templatesResult,requirementsResult,programsResult,agreementsResult].find(r=>r.error);
    if(failed?.error){
      clearLibrary();
      el("agreement-library-panel").classList.remove("hidden");
      el("agreement-new-template").disabled=true;
      el("agreement-library-list").textContent="Agreement library could not be loaded. Try again.";
      return;
    }

    templates=templatesResult.data||[];
    programRequirements=requirementsResult.data||[];
    programs=programsResult.data||[];
    renderLibrary(agreementsResult.data||[]);
  }

  function showPlan(){
    if(!editing(editor)||!editor.attach||editor.busy)return;
    const option=editor.plans.find(item=>item.key===field("plan").value);
    field("confirm").checked=false;
    field("confirm").disabled=!option||!!option.blocker;
    field("submit").disabled=field("confirm").disabled;
    if(!option){el("agreement-attachment-note").textContent="";return;}
    el("agreement-attachment-note").textContent=option.blocker||
      (option?.replaces?"Supersedes "+option.replaces+" for this plan.":"The agreement will be required for this plan. No email will be sent.");
  }

  async function openTemplateModal(row=null,attach=false){
    if(!canManage()||editor?.busy)return;
    closeTemplateModal();
    const state=editor={actor:portal.currentUserId(),row,attach,plans:[],busy:false};
    field("modal-title").textContent=attach?"Review agreement and plan":row?"Edit as new version":"Create versioned agreement";
    for(const [key,value] of Object.entries({key:row?.agreement_key,version:row?(attach?row.version:""):"1.0",
      name:row?.name,description:row?.description,content:row?.content_text})){
      field(key).value=value||"";
      field(key).readOnly=attach||(key==="key"&&!!row);
    }
    field("kind").value=row?.document_type||"client_contract";
    field("kind").disabled=!!row;
    field("guidance").classList.toggle("hidden",attach);
    el("agreement-attachment").classList.toggle("hidden",!attach);
    field("confirm").required=field("plan").required=attach;
    field("confirm").disabled=field("plan").disabled=field("submit").disabled=attach;
    field("submit").textContent=attach?(row.status==="draft"?"Publish & attach":"Attach to plan"):"Save draft";
    field("modal").classList.remove("hidden");
    field("modal").setAttribute("aria-hidden","false");
    field(attach?"content":row?"version":"key").focus();
    if(!attach)return;
    editorStatus("Checking approved plans…");
    try{
      const result=await client.rpc("staff_agreement_plans",{p_template_id:row.id});
      if(!editing(state))return;
      if(result.error||!Array.isArray(result.data))throw Error();
      state.plans=result.data;
      field("plan").add(new Option("Choose a plan",""));
      for(const item of state.plans)field("plan").add(new Option(item.label,item.key));
      field("plan").disabled=!state.plans.length;
      editorStatus(state.plans.length?"":"No active plan with a confirmed currency is available.");
    }catch{
      if(editing(state))editorStatus("Plan options could not be loaded. Reopen the library and try again.","error");
    }
  }

  async function createTemplate(event){
    event.preventDefault();
    const state=editor;
    if(!editing(state)||state.busy)return;
    const row=state.row;
    const plan=state.plans.find(item=>item.key===field("plan").value);
    if(state.attach&&(!plan||plan.blocker||!field("confirm").checked)){
      editorStatus("Choose an available plan and confirm the reviewed version.","error");
      return;
    }
    const version=field("version").value.trim();
    if(!state.attach&&row&&version===row.version){
      editorStatus("Use a new version. The current agreement will stay unchanged.","error");return;
    }
    state.busy=true;
    field("submit").disabled=true;
    field("plan").disabled=true;
    editorStatus(state.attach?"Saving plan requirement…":"Saving a new draft…");
    try{
      const result=state.attach
        ?await client.rpc("staff_attach_agreement",{p_template_id:row.id,p_expected_hash:row.content_hash,
            p_plan_key:plan.key,p_previous:plan.previous,p_expected_status:row.status})
        :await client.rpc("staff_draft_agreement",{p_source:row?.id||null,p_expected_hash:row?.content_hash||null,
            p_kind:field("kind").value,p_key:field("key").value.trim(),p_version:version,p_name:field("name").value.trim(),
            p_description:field("description").value.trim(),p_content:field("content").value});
      if(!editing(state))return;
      if(result.error)throw result.error;
      editorStatus(state.attach?"Agreement attached to the selected plan.":"Draft saved. Review the new version in the library.","success");
      await loadLibrary();
      if(editing(state))window.setTimeout(()=>{if(editing(state))closeTemplateModal();},850);
    }catch(error){
      if(!editing(state))return;
      state.busy=false;
      field("submit").disabled=false;
      if(state.attach){field("plan").disabled=false;showPlan();}
      const message=error.code==="23505"?"That version or attachment already exists. Refresh the library.":
        ["22023","40001","42501"].includes(error.code)?error.message:
        "Save could not be confirmed. Check the library before retrying.";
      editorStatus(message,"error");
    }
  }

  field("plan").addEventListener("change",showPlan);
  field("modal").addEventListener("keydown",event=>{if(event.key==="Escape")closeTemplateModal();});

  async function publishDraft(row){
    if(!canManage()||row.document_type==="client_contract")return;
    const {error}=await client.from("agreement_templates").update({
      status:"published",
      published_by:portal.currentUserId(),
      published_at:new Date().toISOString()
    }).eq("id",row.id).eq("status","draft").eq("document_type","general").eq("content_hash",row.content_hash);
    if(error){window.alert(error.message);return;}
    await loadLibrary();
  }

  async function loadClientAgreements(contactId){
    const run=agreementEpoch,user=portal.currentUserId();
    if(!(portal.hasPermission?.("finance.view")??false)){
      el("client-agreements-section").classList.add("hidden");
      return;
    }

    const {data,error}=await client.from("admin_client_agreements")
      .select("*").eq("contact_id",contactId).order("created_at",{ascending:false});
    if(!current(run,contactId,user))return;
    if(error){
      portal.showStatus(el("client-agreements-status"),error.message,"error");
      return;
    }

    if(run!==agreementEpoch||activeContact?.id!==contactId||portal.currentUserId()!==user)return;
    // A superseded unsigned contract is detached and cannot be sent again.
    clientAgreements=(data||[]).filter(row=>!(row.document_type==="client_contract"&&row.status==="not_sent"&&
      !row.activation_id&&!row.membership_id&&!row.rendered_content_hash));
    renderClientAgreements();
  }

  function renderClientAgreements(){
    const section=el("client-agreements-section");
    if(!activeContact){
      section.classList.add("hidden");
      return;
    }

    section.classList.remove("hidden");
    el("client-agreements-chip").textContent=clientAgreements.length+" Agreement"+(clientAgreements.length===1?"":"s");
    el("client-agreement-assign").disabled=!(portal.hasPermission?.("finance.manage")??false);

    const list=el("client-agreements-list");
    list.replaceChildren();

    if(!clientAgreements.length){
      list.innerHTML='<div class="drawer-empty">No agreements assigned yet.</div>';
      return;
    }

    clientAgreements.forEach((row)=>{
      const item=document.createElement("div");
      item.className="client-agreement-item";

      const copy=document.createElement("div");copy.className="client-agreement-copy";
      const heading=document.createElement("strong");heading.textContent=row.agreement_name;
      const meta=document.createElement("span");meta.textContent=instanceDetails(row);
      copy.append(heading,meta);

      const version=document.createElement("div");version.className="client-agreement-state";version.textContent="v"+row.template_version;
      const state=document.createElement("div");state.className="client-agreement-state";state.textContent=portal.titleCase(row.status);

      const actions=document.createElement("div");actions.className="client-agreement-actions-row";
      if((portal.hasPermission?.("finance.manage")??false)&&!["signed","waived"].includes(row.status)){
        const send=document.createElement("button");
        send.type="button";send.textContent=row.status==="not_sent"?"Send":"Resend";
        send.addEventListener("click",()=>sendAgreement(row));

        const role=portal.currentStaffRole?.()||"";
        if(["owner","admin"].includes(role)){
          const waive=document.createElement("button");
          waive.type="button";waive.className="warn";waive.textContent="Waive";
          waive.addEventListener("click",()=>waiveAgreement(row));
          actions.append(send,waive);
        }else{
          actions.append(send);
        }
      }

      addAgreementView(item,actions,row,true);
      item.append(copy,version,state,actions);
      list.append(item);
    });
  }

  async function openClientAssign(){
    const run=agreementEpoch,id=activeContact?.id,user=portal.currentUserId(),modal=++modalEpoch;
    if(!activeContact||!(portal.hasPermission?.("finance.manage")??false))return;
    const select=el("client-agreement-template-select");
    select.replaceChildren();
    const enrollment=await client.rpc("production_client_enrollment_state",{p_contact_id:activeContact.id});
    if(!current(run,id,user)||modal!==modalEpoch)return;
    const mapped=enrollment.data?.agreement_template_ids??programRequirements.filter(r=>
      r.program_code===enrollment.data?.program_code&&
      r.plan_code===enrollment.data?.plan_code&&
      (r.currency==null||r.currency===enrollment.data?.currency)&&
      r.active&&r.required
    ).map(r=>r.agreement_template_id);
    if(mapped.some(id=>!templates.some(template=>template.id===id))){
      await loadLibrary();
      if(!current(run,id,user)||modal!==modalEpoch)return;
    }
    const available=templates.filter(t=>t.status==="published"&&mapped.includes(t.id));
    const blank=document.createElement("option");blank.value="";blank.textContent=available.length?"Select published agreement":enrollment.data?.agreement_publication_status==="held"?"Agreement publication pending legal review":"No billing-specific published agreement available";select.append(blank);
    available.forEach((row)=>{
      const o=document.createElement("option");o.value=row.id;o.textContent=row.name+" · v"+row.version;select.append(o);
    });
    el("client-agreement-send-now").checked=true;
    el("client-contract-fields").classList.add("hidden");

    subscriptionsCurrencyCache=enrollment.data?.currency||"USD";
    if(enrollment.error){portal.showStatus(el("client-agreements-status"),"Enrollment could not be loaded.","error");return;}
    if(!available.length)portal.showStatus(el("client-agreement-assign-status"),
      enrollment.data?.signing_blocker||"No published agreement matches the saved program and plan.","error");
    el("client-agreement-assign-modal").classList.remove("hidden");
    el("client-agreement-assign-modal").setAttribute("aria-hidden","false");
  }

  async function assignAgreement(event){
    event.preventDefault();
    if(assignmentBusy||!activeContact)return;
    const run=agreementEpoch,id=activeContact.id,user=portal.currentUserId(),modal=modalEpoch;
    const templateId=el("client-agreement-template-select").value,sendNow=el("client-agreement-send-now").checked;
    if(!templateId){portal.showStatus(el("client-agreement-assign-status"),"Choose an agreement.","error");return;}
    const template=templates.find(t=>t.id===templateId);
    if(!template||(template.document_type==="client_contract"&&preparedTemplate!==templateId)){
      portal.showStatus(el("client-agreement-assign-status"),"Wait for the current enrollment details before assigning.","error");
      return;
    }
    assignmentBusy=true;
    const submit=el("client-agreement-assign-form").querySelector('[type="submit"]');if(submit)submit.disabled=true;
    try{
      portal.showStatus(el("client-agreement-assign-status"),"Preparing agreement...");
      const args={p_contact_id:id,p_agreement_template_id:templateId,p_send:sendNow};
      if(template?.document_type==="client_contract")args.p_merge_values=contractMergeValues();
      const result=await client.rpc(template.document_type==="client_contract"?"assign_enrollment_agreement":"issue_client_agreement",args);
      if(!current(run,id,user)||modal!==modalEpoch)return;
      if(result.error)throw result.error;
      try{
        if(sendNow&&result.data){
          const delivery=await client.functions.invoke("client-lifecycle-delivery",{body:{client_agreement_id:result.data}});
          if(delivery.error||!delivery.data?.ok)throw Error("Agreement assigned. Email delivery failed. Check the client record before retrying.");
        }
      }finally{
        if(current(run,id,user)){
          document.dispatchEvent(new CustomEvent("ra:lifecycle-agreement-updated"));
          await loadClientAgreements(id);
        }
      }
      if(!current(run,id,user)||modal!==modalEpoch)return;
      portal.showStatus(el("client-agreement-assign-status"),sendNow?"Agreement assigned. Check email status in Program & Next Steps.":"Agreement assigned without email.","success");
      await portal.loadDashboard();
      window.setTimeout(()=>{if(current(run,id,user)&&modal===modalEpoch)closeClientModal();},500);
    }catch(error){if(current(run,id,user)&&modal===modalEpoch)portal.showStatus(el("client-agreement-assign-status"),error.message,"error");}
    finally{assignmentBusy=false;if(submit)submit.disabled=false;}
  }

  async function sendAgreement(row){
    if(!activeContact||row.contact_id&&row.contact_id!==activeContact.id)return;
    const run=agreementEpoch,id=activeContact.id,user=portal.currentUserId();
    const template=templates.find(t=>t.id===row.agreement_template_id);
    const result=(row.document_type||template?.document_type)==="client_contract"
      ?await client.rpc("assign_enrollment_agreement",{
          p_contact_id:id,
          p_agreement_template_id:row.agreement_template_id,
          p_merge_values:row.merge_values||{},
          p_send:true
        })
      :await client.rpc("issue_client_agreement",{
          p_contact_id:id,
          p_agreement_template_id:row.agreement_template_id,
          p_send:true
        });
    if(!current(run,id,user))return;
    const {error}=result;
    if(error){window.alert(error.message);return;}
    const delivery=await client.functions.invoke("client-lifecycle-delivery",{body:{client_agreement_id:result.data}});
    if(!current(run,id,user))return;
    if(delivery.error||!delivery.data?.ok){window.alert("Agreement queued; delivery was not accepted. Review the enrollment email status.");}
    document.dispatchEvent(new CustomEvent("ra:lifecycle-agreement-updated"));
    await loadClientAgreements(id);
  }

  async function waiveAgreement(row){
    const reason=window.prompt("Reason for waiving this agreement requirement:","");
    if(!reason?.trim())return;
    const {error}=await client.rpc("waive_client_agreement",{
      p_client_agreement_id:row.id,
      p_reason:reason.trim()
    });
    if(error){window.alert(error.message);return;}
    await Promise.all([loadClientAgreements(activeContact.id),portal.loadDashboard()]);
  }

  document.addEventListener("ra:contact-opened",(event)=>{
    agreementEpoch++;activeContact=event.detail.contact;clientAgreements=[];closeClientModal();
    el("client-agreements-list").replaceChildren();
    loadClientAgreements(event.detail.contactId);
  });
  document.addEventListener("ra:contact-closed",()=>{
    agreementEpoch++;activeContact=null;clientAgreements=[];el("client-agreements-list").replaceChildren();
    el("client-agreements-section").classList.add("hidden");
    closeClientModal();
  });

  document.addEventListener("ra:staff-access-reset",()=>{agreementEpoch++;activeContact=null;clientAgreements=[];el("client-agreements-list").replaceChildren();closeClientModal();});
  document.addEventListener("ra:lifecycle-enrollment-saved",()=>{if(activeContact)loadClientAgreements(activeContact.id);});
  el("agreement-new-template").addEventListener("click",()=>openTemplateModal());
  el("agreement-template-form").addEventListener("submit",createTemplate);
  el("client-agreement-assign").addEventListener("click",openClientAssign);
  el("client-agreement-template-select").addEventListener("change",prefillClientContract);
  el("client-agreement-assign-form").addEventListener("submit",assignAgreement);

  document.querySelectorAll("[data-agreement-template-close]").forEach(n=>n.addEventListener("click",closeTemplateModal));
  document.querySelectorAll("[data-client-agreement-close]").forEach(n=>n.addEventListener("click",closeClientModal));

  document.addEventListener("ra:permissions-loaded",()=>{
    loadLibrary();
    if(activeContact)loadClientAgreements(activeContact.id);
  });
  document.addEventListener("ra:dashboard-loaded",loadLibrary);
  window.setTimeout(loadLibrary,1250);
})();
