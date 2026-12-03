(() => {
  "use strict";
  const portal=window.RA_PORTAL;
  if(!portal)return;

  const client=portal.authClient;
  const tasks=portal.createAuthenticatedTaskGuard();
  const el=(id)=>document.getElementById(id);
  let rows=[];
  let active=null;
  let reloadTimer=null;
  let startupTimer=null;
  let ndaRequired=false;

  function setStatus(message,type=""){
    const target=el("staff-onboarding-status");
    if(target)portal.showStatus(target,message,type);
  }

  async function agreementAction(task,row,action,signerName=null,acceptedTerms=false){
    const {data}=window.RVA_PUBLIC_CONFIG?.affiliateOfficeEnabled===true
      ?await client.auth.getSession()
      :{};
    if(!tasks.current(task))return {};
    if(data?.session?.user?.user_metadata?.rva_advocate_invite){
      let expectedHash=null;
      if(action==="sign"){
        const documentText=el("staff-onboarding-document-content").textContent;
        const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(documentText));
        expectedHash=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
        if(!tasks.current(task))return {};
      }
      return client.rpc("advocate_agreement_action",{
        p_agreement_id:row.staff_agreement_id,p_action:action,p_signer_name:signerName,
        p_expected_hash:expectedHash,p_accepted_terms:acceptedTerms
      });
    }
    return client.functions.invoke("staff-agreement-sign",{body:{action,staff_agreement_id:row.staff_agreement_id,
      ...(action==="sign"?{
        expected_content_hash:row.rendered_content_hash||row.content_hash,
        signer_name:signerName,accepted_terms:acceptedTerms
      }:{})}});
  }

  function hide(){
    const modal=el("staff-onboarding-modal");
    if(!modal)return;
    modal.classList.add("hidden");
    modal.setAttribute("aria-hidden","true");
  }

  function showList(){
    if(!portal.captureStaffSession())return;
    active=null;
    const documentPanel=el("staff-onboarding-document");
    const list=el("staff-onboarding-list");
    if(!documentPanel||!list)return;
    documentPanel.classList.add("hidden");
    list.classList.remove("hidden");
    list.replaceChildren();

    const pending=rows.filter(r=>r.required&&!["signed","waived"].includes(r.status));
    if(!pending.length){
      hide();
      document.dispatchEvent(new Event("ra:permissions-refresh"));
      return;
    }

    pending.forEach((row)=>{
      const item=document.createElement("div");
      item.className="staff-onboarding-item";
      const heading=document.createElement("strong");
      heading.textContent=row.name;
      const meta=document.createElement("span");
      meta.textContent="Version "+row.template_version+" · "+portal.titleCase(row.status);
      const button=document.createElement("button");
      button.type="button";
      button.textContent="Review & Sign";
      button.addEventListener("click",()=>openAgreement(row));
      item.append(heading,meta,button);
      list.append(item);
    });
  }

  async function openAgreement(row){
    const task=tasks.begin();
    if(!task)return;
    const list=el("staff-onboarding-list");
    const documentPanel=el("staff-onboarding-document");
    if(!list||!documentPanel)return;
    active=row;
    list.classList.add("hidden");
    documentPanel.classList.remove("hidden");
    el("staff-onboarding-document-title").textContent=row.name;
    el("staff-onboarding-document-meta").textContent="Version "+row.template_version+" · Required for coach onboarding";
    el("staff-onboarding-document-content").textContent=row.content_text||"";
    el("staff-onboarding-signer-name").value=row.signer_name||"";
    el("staff-onboarding-accept").checked=false;
    setStatus("");

    const {error}=await agreementAction(task,row,"view");
    if(tasks.current(task)&&error)console.error("Staff agreement view update failed",error);
  }

  async function load(){
    const task=tasks.begin();
    if(!task)return;
    const {data,error}=await client.from("my_staff_agreements").select("*");
    if(!tasks.current(task))return;
    if(error){
      console.error("Staff onboarding agreements failed",error);
      if(ndaRequired){
        const modal=el("staff-onboarding-modal");
        const list=el("staff-onboarding-list");
        const documentPanel=el("staff-onboarding-document");
        if(modal&&list&&documentPanel){
          documentPanel.classList.add("hidden");
          list.classList.remove("hidden");
          list.replaceChildren();
          const warning=document.createElement("p");
          warning.setAttribute("role","alert");
          warning.textContent="Your required NDA could not load. Please retry, or contact a ReVitalized Academy owner for assistance.";
          const retry=document.createElement("button");
          retry.type="button";
          retry.className="secondary-button";
          retry.textContent="Retry NDA";
          retry.addEventListener("click",initialize);
          list.append(warning,retry);
          modal.classList.remove("hidden");
          modal.setAttribute("aria-hidden","false");
        }
      }
      return;
    }
    rows=data||[];
    const pending=rows.filter(r=>r.required&&!["signed","waived"].includes(r.status));
    if(!pending.length){hide();return;}
    el("staff-onboarding-modal").classList.remove("hidden");
    el("staff-onboarding-modal").setAttribute("aria-hidden","false");
    showList();
  }

  async function sign(event){
    event.preventDefault();
    if(!active)return;
    const task=tasks.begin();
    if(!task)return;

    setStatus("Signing agreement...");
    const {data,error}=await agreementAction(task,active,"sign",
      el("staff-onboarding-signer-name").value.trim(),el("staff-onboarding-accept").checked);

    if(!tasks.current(task))return;

    if(error||!data?.ok){
      setStatus(error?.message||data?.error||"Agreement could not be signed.","error");
      return;
    }

    if(data.office_granted===false){
      setStatus("Agreement signed. An Owner needs to review your Advocate Office access.","success");
      return;
    }
    setStatus("Agreement signed. Activating your staff access...","success");
    reloadTimer=window.setTimeout(()=>{
      if(tasks.current(task))window.location.reload();
    },700);
  }

  function teardown(){
    tasks.cancel();
    rows=[];
    active=null;
    ndaRequired=false;
    if(reloadTimer!==null)window.clearTimeout(reloadTimer);
    reloadTimer=null;
    if(startupTimer!==null)window.clearTimeout(startupTimer);
    startupTimer=null;
    hide();
  }

  function initialize(event){
    if(event?.type==="ra:staff-session-ready"){
      ndaRequired=event.detail?.ndaRequired===true;
    }
    if(startupTimer!==null)window.clearTimeout(startupTimer);
    startupTimer=null;
    load();
  }

  el("staff-onboarding-back").addEventListener("click",showList);
  el("staff-onboarding-sign-form").addEventListener("submit",sign);

  document.addEventListener("ra:staff-access-reset",teardown);
  // Fire when the verified staff session opens, even if data dashboard RPCs
  // are blocked until the NDA is signed. The dashboard refresh is secondary.
  document.addEventListener("ra:staff-session-ready",initialize);
  document.addEventListener("ra:dashboard-loaded",initialize);
  startupTimer=window.setTimeout(initialize,450);
})();

// Accounts awaiting role approval use the same own-agreement view and signer,
// while the existing staff controller above remains unchanged for Drew/staff.
(() => {
  "use strict";
  const portal=window.RA_PORTAL;
  if(!portal)return;
  const client=portal.authClient,el=id=>document.getElementById(id);
  const pending=el("pending-card"),authView=el("auth-view"),modal=el("staff-onboarding-modal");
  if(!pending||!authView||!modal)return;
  const home=modal.parentNode,intro=modal.querySelector(".staff-onboarding-intro"),oldIntro=intro?.textContent;
  let mode=false,epoch=0,userId=null,rows=[],active=null,attempted=false;
  const waiting=()=>!pending.classList.contains("hidden")&&!authView.classList.contains("hidden");
  const current=t=>mode&&t===epoch&&waiting();
  function status(text,type=""){portal.showStatus(el("staff-onboarding-status"),text,type);}
  function clear(){
    epoch++;mode=false;userId=null;rows=[];active=null;attempted=false;
    el("staff-onboarding-signer-name").value="";el("staff-onboarding-accept").checked=false;
    el("staff-onboarding-document-content").textContent="";el("staff-onboarding-list").replaceChildren();
    modal.classList.add("hidden");modal.setAttribute("aria-hidden","true");
    home.append(modal);if(intro)intro.textContent=oldIntro;
    pending.querySelector("[data-nda-only-state]")?.remove();
  }
  function held(text){
    let note=pending.querySelector("[data-nda-only-state]");
    if(!note){note=document.createElement("p");note.dataset.ndaOnlyState="";note.setAttribute("role","status");pending.append(note);}
    note.textContent=text;
  }
  async function verify(t){
    const {data,error}=await client.auth.getUser();
    if(!current(t)||error||!data?.user||data.user.id!==userId)return false;
    const access=await client.rpc("get_my_staff_access");
    if(!current(t)||access.error)return false;
    return !(Array.isArray(access.data)?access.data.length:access.data);
  }
  function list(){
    if(!mode||!waiting())return;
    active=null;el("staff-onboarding-document").classList.add("hidden");
    const target=el("staff-onboarding-list");target.classList.remove("hidden");target.replaceChildren();
    const unfinished=rows.filter(r=>r.required&&!["signed","waived"].includes(r.status));
    if(!unfinished.length){
      modal.classList.add("hidden");modal.setAttribute("aria-hidden","true");
      held(rows.some(r=>r.status==="signed")?"Your NDA is signed. Workspace access is checked separately. Contact an Owner if your workspace is still unavailable.":"Access remains restricted. Contact an Owner if your required NDA is not available.");
      return;
    }
    for(const row of unfinished){
      const item=document.createElement("div");item.className="staff-onboarding-item";
      const name=document.createElement("strong");name.textContent=row.name;
      const meta=document.createElement("span");meta.textContent="Version "+row.template_version+" · "+portal.titleCase(row.status);
      const button=document.createElement("button");button.type="button";button.textContent="Review & Sign";
      button.disabled=row.status==="declined";button.addEventListener("click",()=>review(row));
      item.append(name,meta,button);target.append(item);
    }
    modal.classList.remove("hidden");modal.setAttribute("aria-hidden","false");
  }
  async function load(t){
    if(!await verify(t))return;
    const result=await client.from("my_staff_agreements").select("*");
    if(!current(t))return;
    if(result.error){held("Your NDA could not load. Access remains restricted; refresh to retry or contact an Owner.");return;}
    rows=result.data||[];list();
  }
  async function review(row){
    const t=epoch;if(!await verify(t)||attempted)return;
    active=row;el("staff-onboarding-list").classList.add("hidden");el("staff-onboarding-document").classList.remove("hidden");
    el("staff-onboarding-document-title").textContent=row.name;
    el("staff-onboarding-document-meta").textContent="Version "+row.template_version+" · Access requires separate approval";
    el("staff-onboarding-document-content").textContent=row.content_text||"";
    el("staff-onboarding-signer-name").value=row.signer_name||"";el("staff-onboarding-accept").checked=false;
    el("staff-onboarding-sign-form").querySelector('button[type="submit"]').disabled=false;status("");
    try{const r=await client.functions.invoke("staff-agreement-sign",{body:{action:"view",staff_agreement_id:row.staff_agreement_id}});
      if(current(t)&&r.error)status("The view could not be recorded. Access remains restricted.","error");
    }catch{if(current(t))status("The view could not be recorded. Access remains restricted.","error");}
  }
  async function sign(event){
    if(!mode)return;
    event.preventDefault();if(!active||attempted)return;
    const row=active,t=epoch,name=el("staff-onboarding-signer-name").value.trim();
    if(name.length<2||!el("staff-onboarding-accept").checked){status("Type your legal name and accept the agreement to sign.","error");return;}
    // Claim locally before the first await; double submissions cannot race.
    attempted=true;el("staff-onboarding-sign-form").querySelector('button[type="submit"]').disabled=true;
    try{
      if(!await verify(t)){if(current(t))status("Your session or access changed. Refresh before continuing.","error");return;}
      status("Signing agreement...");
      const result=await client.functions.invoke("staff-agreement-sign",{body:{action:"sign",staff_agreement_id:row.staff_agreement_id,signer_name:name,accepted_terms:true}});
      if(!current(t))return;
      if(result.error||!result.data?.ok){status("Signing could not be confirmed. Refresh to check its status before trying again.","error");return;}
      status("NDA signed. Workspace access is checked separately. Contact an Owner if your workspace is still unavailable.","success");
      await load(t);
    }catch{if(current(t))status("Signing could not be confirmed. Refresh to check its status before trying again.","error");}
  }
  async function start(){
    if(mode||!waiting())return;
    mode=true;const t=++epoch;
    try{
      const result=await client.auth.getUser();
      if(!current(t)||result.error||!result.data?.user){if(current(t))clear();return;}
      userId=result.data.user.id;
      if(!await verify(t))return;
      document.body.append(modal);
      if(intro)intro.textContent="Review and sign your NDA. Workspace access is checked separately. Contact an Owner if your workspace is still unavailable.";
      await load(t);
    }catch{if(current(t))held("Your NDA could not load. Access remains restricted; refresh or contact an Owner.");}
  }
  function observe(){if(waiting()){if(!mode)void start();}else if(mode)clear();}
  const observer=new MutationObserver(observe);observer.observe(pending,{attributes:true,attributeFilter:["class"]});observer.observe(authView,{attributes:true,attributeFilter:["class"]});
  client.auth.onAuthStateChange((event,session)=>{
    if(mode&&(event==="SIGNED_OUT"||!session?.user||userId&&session.user.id!==userId))clear();
  });
  document.addEventListener("ra:staff-access-reset",()=>{if(mode)clear();});
  window.addEventListener("pagehide",()=>{observer.disconnect();if(mode)clear();});
  el("staff-onboarding-back").addEventListener("click",()=>{if(mode)list();});
  el("staff-onboarding-sign-form").addEventListener("submit",sign);
  observe();
})();
