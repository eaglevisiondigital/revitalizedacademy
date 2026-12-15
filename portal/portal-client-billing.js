(() => {
  "use strict";

  const portal=window.RA_PORTAL;
  if(!portal)return;
  const client=portal.authClient;
  const el=(id)=>document.getElementById(id);

  let activeContact=null;
  let membership=null;
  let subscription=null;
  let plans=[];
  let revision=0;
  let saving=false;
  const submit=el("client-billing-form").querySelector('[type="submit"]');
  const current=(run,id)=>run===revision&&id===activeContact?.id&&portal.hasPermission?.("finance.view");
  const emptyPlans=document.createElement("div");
  emptyPlans.className="people-form-actions";
  el("client-billing-form-status").after(emptyPlans);

  function setStatus(id,message,type=""){
    const target=el(id);if(!target)return;
    target.textContent=message||"";
    target.className="form-status"+(type?" "+type:"");
  }

  function money(cents,currency){
    if(cents===null||cents===undefined)return "Not set";
    return new Intl.NumberFormat(undefined,{style:"currency",currency:currency||"USD"}).format(Number(cents)/100);
  }

  function localDateTime(value){
    if(!value)return "";
    const d=new Date(value);
    const pad=n=>String(n).padStart(2,"0");
    return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate())+"T"+pad(d.getHours())+":"+pad(d.getMinutes());
  }

  function closeModal(){
    el("client-billing-modal")?.classList.add("hidden");
    el("client-billing-modal")?.setAttribute("aria-hidden","true");
    emptyPlans.replaceChildren();
    setStatus("client-billing-form-status","");
  }

  function clearBilling(){
    revision++;
    membership=null;subscription=null;plans=[];saving=false;
    el("client-billing-section")?.classList.add("hidden");
    document.querySelector("#client-billing-section .client-billing-summary")?.replaceChildren();
    el("client-billing-plan")?.replaceChildren();
    el("client-billing-form")?.reset();
    submit.disabled=true;
    setStatus("client-billing-status","");
    closeModal();
  }

  function reset(){
    activeContact=null;
    clearBilling();
  }

  function render(){
    const section=el("client-billing-section");
    if(!activeContact||!membership||!(portal.hasPermission?.("finance.view")??false)){
      section.classList.add("hidden");
      return;
    }

    section.classList.remove("hidden");
    el("client-billing-chip").textContent=subscription?portal.titleCase(subscription.status):"Not Set";

    const summary=document.querySelector("#client-billing-section .client-billing-summary");
    summary.replaceChildren();

    const plan=plans.find(p=>p.id===subscription?.billing_plan_id)||null;
    const billingText=plan
      ?money(plan.amount_cents,plan.currency)+" / "+portal.titleCase(plan.billing_interval)
      :"No billing plan";

    [
      ["Plan",plan?.name||"Not assigned"],
      ["Billing",billingText],
      ["Next Charge",subscription?.next_charge_at?portal.formatDate(subscription.next_charge_at,true):"Not scheduled"],
      ["Commitment End",subscription?.commitment_ends_at?portal.formatDate(subscription.commitment_ends_at,true):(membership.commitment_ends_at?portal.formatDate(membership.commitment_ends_at,true):"Not set")]
    ].forEach(([label,value])=>{
      const item=document.createElement("div");
      const s=document.createElement("span");s.textContent=label;
      const b=document.createElement("strong");b.textContent=value;
      item.append(s,b);summary.append(item);
    });

    el("client-billing-manage").disabled=!(portal.hasPermission?.("finance.manage")??false);
  }

  async function load(contactId){
    clearBilling();
    const run=revision;
    if(!contactId||!current(run,contactId))return;
    try{
      const [accessResult,plansResult]=await Promise.all([
        client.from("client_access").select("membership_id").eq("contact_id",contactId).maybeSingle(),
        client.from("billing_plans").select("id,name,amount_cents,currency,billing_interval").eq("active",true).order("name")
      ]);

      if(!current(run,contactId))return;
      if(accessResult.error||plansResult.error)throw Error();

      plans=plansResult.data||[];
      membership=null;
      subscription=null;

      if(!accessResult.data?.membership_id){
        render();
        return;
      }

      const [membershipResult,subscriptionResult]=await Promise.all([
        client.from("client_memberships").select("id,starts_at,commitment_ends_at").eq("id",accessResult.data.membership_id).eq("primary_contact_id",contactId).maybeSingle(),
        client.from("membership_subscriptions").select("billing_plan_id,status,started_at,next_charge_at,commitment_ends_at").eq("membership_id",accessResult.data.membership_id).maybeSingle()
      ]);

      if(!current(run,contactId))return;
      if(membershipResult.error||subscriptionResult.error)throw Error();

      membership=membershipResult.data||null;
      subscription=subscriptionResult.data||null;
      setStatus("client-billing-status",plans.length?"":"No active billing plans. Open Manage Billing for setup instructions.");
      render();
      return membership?.id;
    }catch{
      if(!current(run,contactId))return;
      el("client-billing-section").classList.remove("hidden");
      el("client-billing-manage").disabled=true;
      el("client-billing-chip").textContent="Unavailable";
      setStatus("client-billing-status","Billing could not be verified. Reopen the contact to retry.","error");
    }
  }

  function openModal(){
    if(!membership||!(portal.hasPermission?.("finance.manage")??false))return;

    const select=el("client-billing-plan");
    select.replaceChildren();
    const blank=document.createElement("option");blank.value="";blank.textContent=plans.length?"Select approved billing plan":"No active billing plans";select.append(blank);
    plans.forEach((plan)=>{
      const option=document.createElement("option");
      option.value=plan.id;
      option.textContent=plan.name+" · "+money(plan.amount_cents,plan.currency)+" / "+portal.titleCase(plan.billing_interval);
      select.append(option);
    });

    select.value=subscription?.billing_plan_id||"";
    el("client-billing-subscription-status").value=subscription?.status||"pending";
    el("client-billing-start").value=localDateTime(subscription?.started_at||membership.starts_at);
    el("client-billing-next-charge").value=localDateTime(subscription?.next_charge_at);
    el("client-billing-start").readOnly=Boolean(subscription?.started_at);
    el("client-billing-form").querySelectorAll("input,select").forEach(field=>field.disabled=!plans.length);
    submit.disabled=!plans.length||saving;
    emptyPlans.replaceChildren();
    if(!plans.length){
      setStatus("client-billing-form-status","No active plans are available. Finance must add an approved plan under Membership Subscriptions, then reopen this contact. Enrollment offers are separate.");
      const newPlan=el("billing-new-plan");
      if(newPlan&&!newPlan.disabled){
        const setup=document.createElement("button");
        setup.type="button";
        setup.className="secondary-button";
        setup.textContent="New Billing Plan";
        setup.onclick=()=>{
          if(!membership||!portal.hasPermission?.("finance.manage")||newPlan.disabled)return;
          closeModal();
          newPlan.click();
        };
        emptyPlans.append(setup);
      }
    }else{
      setStatus("client-billing-form-status","Saving updates this billing record only. It does not charge a card or start automatic payments.");
    }

    el("client-billing-modal").classList.remove("hidden");
    el("client-billing-modal").setAttribute("aria-hidden","false");
  }

  async function save(event){
    event.preventDefault();
    if(!membership||saving||submit.disabled||!portal.hasPermission?.("finance.manage"))return;
    const planId=el("client-billing-plan").value;
    if(!plans.some(plan=>plan.id===planId)){setStatus("client-billing-form-status","Choose an approved billing plan.","error");return;}

    const run=revision,id=activeContact.id;
    saving=submit.disabled=true;
    setStatus("client-billing-form-status","Saving subscription...");
    // Save the internal plan only. Omitted gateway fields preserve existing links.
    const input={
      p_membership_id:membership.id,
      p_billing_plan_id:planId,
      p_status:el("client-billing-subscription-status").value,
      p_started_at:subscription?.started_at||(el("client-billing-start").value?new Date(el("client-billing-start").value).toISOString():null),
      p_next_charge_at:el("client-billing-next-charge").value?new Date(el("client-billing-next-charge").value).toISOString():null
    };
    try{
      const {error}=await client.rpc("create_membership_subscription",input);
      if(!current(run,id))return;
      if(error)throw error;
    }catch(error){
      if(current(run,id)){
        const message=error?.code==="22023"
          ?"Check that the plan matches the program, currency, amount and terms of the saved enrollment. Ask Finance to review any existing automatic payments."
          :"Could not confirm the subscription. Reopen the contact and verify the record before retrying.";
        setStatus("client-billing-form-status",message,"error");
        saving=false;
      }
      return;
    }
    const loaded=await load(id);
    if(!current(run+1,id)||!loaded)return;
    const confirmed=loaded===input.p_membership_id&&subscription?.billing_plan_id===planId&&
      subscription.status===input.p_status&&new Date(subscription.next_charge_at??0).getTime()===new Date(input.p_next_charge_at??0).getTime();
    if(!confirmed){
      setStatus("client-billing-status","The subscription could not be verified. Review the saved record before retrying.","error");
      return;
    }
    setStatus("client-billing-status","Subscription record saved. No payment was taken.","success");
    await portal.loadDashboard();
  }

  document.addEventListener("ra:contact-opened",(event)=>{
    activeContact=event.detail.contact;
    load(event.detail.contactId??activeContact?.id);
  });
  for(const event of ["ra:contact-closed","ra:identity-reset","ra:staff-access-reset","ra:permissions-reset"]){
    document.addEventListener(event,reset);
  }
  client.auth?.onAuthStateChange?.(event=>{if(["SIGNED_OUT","USER_UPDATED"].includes(event))reset();});
  document.addEventListener("ra:permissions-loaded",()=>{if(activeContact)load(activeContact.id);});

  el("client-billing-manage").addEventListener("click",openModal);
  el("client-billing-form").addEventListener("submit",save);
  document.querySelectorAll("[data-client-billing-close]").forEach((n)=>n.addEventListener("click",closeModal));
})();
