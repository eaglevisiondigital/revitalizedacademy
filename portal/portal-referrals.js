(() => {
  "use strict";

  const portal=window.RA_PORTAL;
  if(!portal)return;

  const client=portal.authClient;
  const el=(id)=>document.getElementById(id);
  const reportTasks=portal.createAuthenticatedTaskGuard();
  const contactTasks=portal.createAuthenticatedTaskGuard();
  const canManage=()=>portal.hasPermission?.("referrals.manage");

  let pipeline=[];
  let rewards=[];
  let metrics={};
  let contactId=null;

  function clearMarker(){
    contactTasks.cancel();
    el("contact-advocate-badge")?.remove();
  }

  async function loadMarker(){
    clearMarker();
    if(!contactId||!canManage()||!portal.hasPermission("crm.view"))return;
    const task=contactTasks.begin();
    if(!task)return;
    let result;
    try{result=await client.rpc("staff_contact_advocate",{p_contact_id:contactId});}
    catch(error){result={error};}
    if(!contactTasks.current(task)||!canManage()||!portal.hasPermission("crm.view"))return;
    const {data,error}=result;
    if(!error&&!data)return;
    const badge=document.createElement("span");
    badge.id="contact-advocate-badge";
    badge.className="status-badge";
    badge.textContent=error?"Advocate Office unavailable":
      "Advocate Office · "+portal.titleCase(data.office_status)+
      " · Referral code "+(data.office_referral_code||data.referral_code)+
      (data.office_referral_code?" · Client referral code "+data.referral_code:"")+
      " ("+portal.titleCase(data.referral_status)+")";
    el("contact-badges").append(badge);
  }

  async function loadAdvocates(task){
    // Keyset pagination keeps the list complete beyond the API's row limit.
    const rows=[];
    const pageSize=250;
    while(reportTasks.current(task)){
      let query=client.from("staff_active_advocates").select("contact_id,name,referral_code")
        .order("contact_id").limit(pageSize);
      if(rows.length)query=query.gt("contact_id",rows.at(-1).contact_id);
      const {data,error}=await query;
      if(error)throw error;
      rows.push(...data);
      if(data.length<pageSize)break;
    }
    return rows.sort((a,b)=>a.name.localeCompare(b.name));
  }

  function renderAdvocates(rows){
    const list=el("referral-admin-advocates");
    list.replaceChildren();
    if(!rows?.length){
      list.textContent=rows?"No active advocates in your scope.":"Active advocates could not be loaded.";
      return;
    }
    for(const row of rows){
      const item=document.createElement("div");
      item.className="referral-admin-item";
      item.setAttribute("role","listitem");
      const person=document.createElement("div");
      person.className="referral-admin-person";
      const name=document.createElement("strong");
      name.textContent=row.name;
      const code=document.createElement("span");
      code.textContent=row.referral_code;
      person.append(name,code);
      const actions=document.createElement("div");
      actions.className="referral-admin-actions";
      const open=document.createElement("button");
      open.type="button";
      open.textContent="Open person";
      open.setAttribute("aria-label","Open "+row.name);
      open.addEventListener("click",()=>portal.openContact(row.contact_id));
      actions.append(open);
      item.append(person,actions);
      list.append(item);
    }
  }

  function setStatus(id,message,type=""){
    const target=el(id);
    if(!target)return;
    target.textContent=message||"";
    target.className="form-status"+(type?" "+type:"");
  }

  function stat(label,value){
    const card=document.createElement("div");
    card.className="referral-admin-stat";
    const span=document.createElement("span");span.textContent=label;
    const strong=document.createElement("strong");strong.textContent=String(value);
    card.append(span,strong);
    return card;
  }

  function closeModal(){
    el("referral-program-modal").classList.add("hidden");
    el("referral-program-modal").setAttribute("aria-hidden","true");
    setStatus("referral-program-status","");
  }

  function renderMetrics(){
    el("referral-admin-metrics").replaceChildren(
      stat("Total Referrals",metrics.total_referrals||0),
      stat("Converted",metrics.converted_referrals||0),
      stat("Active Advocates",metrics.active_ambassadors),
      stat("Pending Rewards",metrics.pending_rewards||0),
      stat("Issued Rewards",metrics.issued_rewards||0)
    );
  }

  function rewardForReferral(referralId){
    return rewards.find((row)=>row.referral_id===referralId)||null;
  }

  function renderPipeline(){
    renderMetrics();
    const list=el("referral-admin-list");
    list.replaceChildren();

    if(!pipeline.length){
      list.innerHTML='<div class="empty-state">No structured referrals have been recorded yet.</div>';
      return;
    }

    pipeline.forEach((row)=>{
      const item=document.createElement("article");
      item.className="referral-admin-item";

      const referred=document.createElement("div");
      referred.className="referral-admin-person";
      const name=document.createElement("strong");
      name.textContent=row.referred_name||row.referred_email||"Referred person";
      const email=document.createElement("span");
      email.textContent=row.referred_email||row.referred_phone||"";
      referred.append(name,email);

      const copy=document.createElement("div");
      copy.className="referral-admin-copy";
      const referrer=document.createElement("strong");
      referrer.textContent="Referred by "+(row.referrer_name||row.referrer_email||"Unknown");
      const meta=document.createElement("span");
      meta.textContent=[
        row.referral_program_name||"",
        row.source_channel?portal.titleCase(row.source_channel):"",
        row.first_touch_at?portal.formatDate(row.first_touch_at,true):""
      ].filter(Boolean).join(" · ");
      copy.append(referrer,meta);

      const state=document.createElement("div");
      state.className="referral-admin-state";
      state.textContent=portal.titleCase(row.status);

      const actions=document.createElement("div");
      actions.className="referral-admin-actions";
      const reward=rewardForReferral(row.referral_id);

      if(reward){
        if(reward.status==="pending"){
          const approve=document.createElement("button");
          approve.type="button";
          approve.textContent="Approve Reward";
          approve.addEventListener("click",()=>updateReward(reward,"approved"));
          actions.append(approve);
        }
        if(reward.status==="approved"){
          const issue=document.createElement("button");
          issue.type="button";
          issue.className="primary";
          issue.textContent="Mark Issued";
          issue.addEventListener("click",()=>updateReward(reward,"issued"));
          actions.append(issue);
        }
      }

      item.append(referred,copy,state,actions);
      list.append(item);
    });
  }

  function clearReport(){
    reportTasks.cancel();
    pipeline=[];
    rewards=[];
    metrics={};
    el("referral-admin-panel").classList.add("hidden");
    el("referral-admin-metrics").replaceChildren();
    el("referral-admin-list").replaceChildren();
    el("referral-admin-advocates").replaceChildren();
  }

  async function load(){
    const task=reportTasks.begin();
    if(!task||!canManage()){clearReport();return;}
    el("referral-admin-panel").classList.remove("hidden");

    const [pipelineResult,rewardResult,metricsResult,advocates]=await Promise.all([
      client.from("admin_referral_pipeline").select("*").order("first_touch_at",{ascending:false}),
      client.from("admin_referral_rewards").select("*").order("created_at",{ascending:false}),
      client.from("admin_referral_metrics").select("*").maybeSingle(),
      loadAdvocates(task).catch(()=>null)
    ]);

    if(!reportTasks.current(task)||!canManage())return;
    renderAdvocates(advocates);
    const failed=[pipelineResult,rewardResult,metricsResult].find((r)=>r.error);
    if(failed?.error){
      el("referral-admin-metrics").replaceChildren();
      el("referral-admin-list").textContent="Referral data could not be loaded.";
      return;
    }

    pipeline=pipelineResult.data||[];
    rewards=rewardResult.data||[];
    // Always count the same in-scope active profiles as the names below.
    metrics={...metricsResult.data,active_ambassadors:advocates?.length??"—"};
    renderPipeline();
  }

  function openProgram(){
    el("referral-program-form").reset();
    el("referral-program-reward-type").value="none";
    el("referral-program-currency").value="USD";
    el("referral-program-modal").classList.remove("hidden");
    el("referral-program-modal").setAttribute("aria-hidden","false");
    setStatus("referral-program-status","");
  }

  async function publishProgram(event){
    event.preventDefault();
    const key=el("referral-program-key").value.trim();
    const name=el("referral-program-name").value.trim();
    if(!key||!name){
      setStatus("referral-program-status","Program key and name are required.","error");
      return;
    }

    const rewardType=el("referral-program-reward-type").value;
    const rewardValue=el("referral-program-reward-value").value
      ?Number(el("referral-program-reward-value").value)
      :null;

    setStatus("referral-program-status","Publishing referral program...");

    const {error}=await client.from("referral_programs").insert({
      program_key:key,
      name,
      description:el("referral-program-description").value.trim()||null,
      status:"published",
      reward_type:rewardType,
      reward_value:Number.isFinite(rewardValue)?rewardValue:null,
      currency:rewardType==="none"?null:el("referral-program-currency").value,
      created_by:portal.currentUserId(),
      published_at:new Date().toISOString()
    });

    if(error){
      setStatus("referral-program-status",error.message,"error");
      return;
    }

    setStatus("referral-program-status","Referral program published.","success");
    await load();
    window.setTimeout(closeModal,500);
  }

  async function updateReward(row,statusValue){
    const note=window.prompt(
      statusValue==="approved"
        ?"Optional note for approving this referral reward:"
        :"Optional note for issuing this referral reward:",
      ""
    );

    const {error}=await client.rpc("update_referral_reward_status",{
      p_reward_id:row.reward_id,
      p_status:statusValue,
      p_notes:note||null
    });

    if(error){
      window.alert(error.message);
      return;
    }

    await load();
  }

  el("referral-admin-new-program").addEventListener("click",openProgram);
  el("referral-program-form").addEventListener("submit",publishProgram);
  document.querySelectorAll("[data-referral-program-close]").forEach((node)=>node.addEventListener("click",closeModal));

  document.addEventListener("ra:permissions-loaded",()=>{load();loadMarker();});
  document.addEventListener("ra:contact-opened",(event)=>{contactId=event.detail.contactId;loadMarker();});
  document.addEventListener("ra:contact-closed",()=>{contactId=null;clearMarker();});
  document.addEventListener("ra:staff-access-reset",()=>{contactId=null;clearMarker();clearReport();});
  document.addEventListener("ra:staff-access-unavailable",()=>{clearMarker();clearReport();});

  document.addEventListener("keydown",(event)=>{
    if(event.key==="Escape"&&!el("referral-program-modal").classList.contains("hidden"))closeModal();
  });
})();
