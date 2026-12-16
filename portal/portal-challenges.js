(() => {
  "use strict";

  const portal=window.RA_PORTAL;
  if(!portal)return;

  const client=portal.authClient;
  const el=(id)=>document.getElementById(id);

  let loadEpoch=0;
  let contact=null;
  let access=null;
  let summary=null;
  let challenges=[];
  let enrollments=[];
  let metrics=[];

  function title(value){return portal.titleCase(value||"");}
  function setStatus(id,message,type=""){
    const t=el(id); if(!t)return;
    t.textContent=message||"";
    t.className="form-status"+(type?" "+type:"");
  }
  function empty(message){
    const div=document.createElement("div");
    div.className="challenges-empty";
    div.textContent=message;
    return div;
  }
  function closeModal(){
    el("challenges-modal").classList.add("hidden");
    el("challenges-modal").setAttribute("aria-hidden","true");
    setStatus("challenge-create-status","");
  }

  async function loadChallenges(contactId,contactRecord=contact){
    const epoch=++loadEpoch;
    contact=contactRecord||contact;
    if(!contactId)return;

    const [accessResult,summaryResult,challengeResult,metricResult]=await Promise.all([
      client.from("client_access").select("*").eq("contact_id",contactId).maybeSingle(),
      client.from("admin_client_challenge_summary").select("*").eq("contact_id",contactId).maybeSingle(),
      client.from("wellness_challenges").select("*").in("status",["published","active"]).order("starts_on"),
      client.from("progress_metric_catalog").select("metric_key,label,unit,active").eq("active",true).order("display_order")
    ]);

    if(epoch!==loadEpoch)return;
    if(accessResult.error)throw accessResult.error;
    access=accessResult.data||null;
    if(summaryResult.error)throw summaryResult.error;
    summary=summaryResult.data||null;
    if(challengeResult.error)throw challengeResult.error;
    challenges=challengeResult.data||[];
    if(metricResult.error)throw metricResult.error;
    metrics=metricResult.data||[];

    let enrollmentQuery=client.from("challenge_enrollments")
      .select("*,wellness_challenges:challenge_id(*)")
      .eq("contact_id",contactId);

    if(access?.household_id){
      enrollmentQuery=client.from("challenge_enrollments")
        .select("*,wellness_challenges:challenge_id(*)")
        .or("contact_id.eq."+contactId+",household_id.eq."+access.household_id);
    }

    const {data:enrollmentData,error:enrollmentError}=await enrollmentQuery.order("enrolled_at",{ascending:false});
    if(epoch!==loadEpoch)return;
    if(enrollmentError)throw enrollmentError;
    enrollments=enrollmentData||[];

    renderSummary();
    return true;
  }

  function renderSummary(){
    const section=el("client-challenges-section");
    if(!access){
      section.classList.add("hidden");
      return;
    }
    section.classList.remove("hidden");
    const active=Number(summary?.active_challenges||0);
    const completed=Number(summary?.completed_challenges||0);
    const points=Number(summary?.challenge_points||0);
    el("client-challenges-chip").textContent=active+" Active";
    el("client-active-challenges").textContent=String(active);
    el("client-completed-challenges").textContent=String(completed);
    el("client-challenge-points").textContent=String(points);
  }

  function renderMetricOptions(){
    const select=el("challenge-metric");
    select.replaceChildren();
    metrics.forEach((metric)=>{
      const option=document.createElement("option");
      option.value=metric.metric_key;
      option.textContent=metric.label+(metric.unit?" · "+metric.unit:"");
      select.append(option);
    });
  }

  function enrollmentFor(challenge){
    return enrollments.find((row)=>row.challenge_id===challenge.id&&row.status!=="withdrawn")||null;
  }

  // A staff creator can participate without first becoming a client.
  // Keep this UI independent of the person open in the contact drawer.
  let progressDialog = null;
  function closeProgress() {
    const dialog = progressDialog;
    progressDialog = null;
    if (!dialog) return;
    window.removeEventListener("rva:local-day", dialog.refreshDay);
    dialog.close();
    dialog.remove();
  }

  function progressButton(row) {
    if (!portal.hasPermission?.("learning.manage") || !row.created_by ||
        row.created_by !== portal.currentUserId() || !["published","active","completed"].includes(row.status)) return null;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "primary publish";
    button.textContent = "My progress";
    button.setAttribute("aria-haspopup", "dialog");
    button.onclick = () => openProgress(row);
    return button;
  }

  function openProgress(row) {
    const authorized = () => portal.hasPermission?.("learning.manage") && portal.currentUserId() === row.created_by;
    if (!authorized()) return;
    closeProgress();
    const dialog = document.createElement("dialog");
    progressDialog = dialog;
    dialog.className = "program-content-dialog challenge-owner";
    dialog.setAttribute("aria-labelledby", "challenge-owner-title");
    dialog.innerHTML = `
      <button type="button" class="program-content-close" aria-label="Close my progress">×</button>
      <p class="eyebrow">My progress</p>
      <h2 id="challenge-owner-title"></h2>
      <div class="challenge-owner-score" hidden>
        <strong></strong>
        <progress max="100" aria-label="My challenge completion"></progress>
      </div>
      <form class="program-content-form" hidden>
        <label><span></span>
          <input name="amount" type="number" inputmode="decimal" required min="0" max="999999999.99"
                 step="0.01" aria-describedby="challenge-owner-help">
        </label>
        <small id="challenge-owner-help"></small>
        <button type="submit" class="primary-button"></button>
      </form>
      <p role="status" class="form-status"></p>`;
    const form = dialog.querySelector("form");
    const value = form.elements.amount;
    const save = form.querySelector("button");
    const status = dialog.querySelector("[role=status]");
    const heading = dialog.querySelector("h2");
    heading.textContent = row.title;
    dialog.querySelector(".program-content-close").onclick = closeProgress;
    dialog.addEventListener("cancel", event => {
      event.preventDefault();
      closeProgress();
    });
    document.body.append(dialog);
    dialog.showModal();

    const format = new Intl.NumberFormat(undefined, {maximumFractionDigits: 2});
    let snapshot, busy = false, rolloverPending = false;
    dialog.refreshDay = () => {
      if (progressDialog !== dialog) return;
      if (!authorized()) return closeProgress();
      if (busy) { rolloverPending = true; return; }
      snapshot = null;
      value.value = "";
      void refresh(false);
    };
    window.addEventListener("rva:local-day", dialog.refreshDay);
    async function refresh(write) {
      if (busy || progressDialog !== dialog || !authorized()) return;
      busy = value.disabled = save.disabled = true;
      status.textContent = write ? "Saving…" : "Loading progress…";
      try {
        const args = {p_challenge: row.id, p_time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone};
        if (write) Object.assign(args, {
          p_value: value.valueAsNumber, p_day: snapshot.day,
          p_definition: snapshot.definition, p_revision: snapshot.revision ?? null,
        });
        const {data, error} = await client.rpc("challenge_owner_progress", args);
        if (progressDialog !== dialog) return;
        if (!authorized()) return closeProgress();
        if (error) throw error;
        if (!data?.definition || !Number.isFinite(data.total)) throw Error();
        snapshot = data;
        heading.textContent = data.title;
        const score = dialog.querySelector(".challenge-owner-score");
        const unit = data.unit ? " " + data.unit : "";
        const goal = data.target > 0;
        const percent = goal ? Math.min(100, Math.round(100 * data.total / data.target)) : 0;
        const metric = {sum:"Total", average:"Average", latest:"Latest", count:"Days logged"}[data.aggregation];
        score.querySelector("strong").textContent = metric + " · " + format.format(data.total) +
          (goal ? " / " + format.format(data.target) : "") + (data.aggregation === "count" ? "" : unit) +
          (goal ? " · " + percent + "%" : "");
        const bar = score.querySelector("progress");
        bar.hidden = !goal;
        bar.value = percent;
        score.hidden = false;
        form.hidden = !data.can_record;
        form.querySelector("label span").textContent = "Your entry for " + data.day + " (local time)" + unit;
        form.querySelector("small").textContent = "Only you can see this entry. Saving again replaces today’s value." +
          (data.aggregation === "count" ? " Each day with an entry counts once." : "");
        value.value = data.entry ?? "";
        save.textContent = data.entry == null ? "Add progress" : "Update progress";
        status.textContent = !data.can_record ? "Progress entry is closed for this challenge." :
          write ? "Progress saved." : "";
      } catch (error) {
        if (progressDialog !== dialog) return;
        if (error?.code === "42501" || !authorized()) {
          dialog.querySelector(".challenge-owner-score").hidden = form.hidden = true;
          value.value = "";
          status.textContent = "Progress is unavailable for this account or challenge.";
        } else {
          status.textContent = ["40001", "PT409"].includes(error?.code) ? "This challenge changed. Reopen My progress before saving." :
            "Could not confirm progress. Reopen My progress to check.";
        }
        // An unknown write result may have committed. Require a fresh read.
        snapshot = null;
      } finally {
        busy = false;
        value.disabled = save.disabled = !snapshot?.can_record;
        if (rolloverPending) {
          rolloverPending = false;
          dialog.refreshDay();
        }
      }
    }
    form.onsubmit = event => {
      event.preventDefault();
      if (snapshot?.can_record && form.checkValidity()) refresh(true);
    };
    refresh(false);
  }

  window.RA_CHALLENGES = {progressButton};
  for (const name of ["ra:staff-access-reset", "ra:staff-access-refreshing", "ra:permissions-refresh"]) {
    document.addEventListener(name, closeProgress);
  }
  document.addEventListener("ra:permissions-loaded", () => {
    if (!portal.hasPermission?.("learning.manage")) closeProgress();
  });

  function renderAvailable(){
    const list=el("challenges-available-list");
    list.replaceChildren();

    if(!challenges.length){
      list.append(empty("No published challenges are available yet."));
      return;
    }

    challenges.forEach((challenge)=>{
      const existing=enrollmentFor(challenge);
      const item=document.createElement("div");
      item.className="challenges-item";
      const top=document.createElement("div");
      top.className="challenges-item-top";
      const heading=document.createElement("strong");
      heading.textContent=challenge.title;
      const state=document.createElement("span");
      state.textContent=existing?title(existing.status):title(challenge.scope);
      top.append(heading,state);
      item.append(top);

      if(challenge.description){
        const p=document.createElement("p");
        p.textContent=challenge.description;
        item.append(p);
      }

      const meta=document.createElement("small");
      meta.textContent=[
        title(challenge.aggregation),
        challenge.target_value!==null?String(challenge.target_value)+(challenge.unit?" "+challenge.unit:""):"",
        challenge.points_available+" points",
        portal.formatDate(challenge.starts_on)+" – "+portal.formatDate(challenge.ends_on)
      ].filter(Boolean).join(" · ");
      item.append(meta);

      const actions=document.createElement("div");
      actions.className="challenges-actions-row";
      const progress=progressButton(challenge);
      if(progress){
        actions.append(progress);
        if(window.RA_PROGRAM_CONTENT?.editChallenge){
          const edit=document.createElement("button");
          edit.type="button";
          edit.textContent="Edit challenge";
          edit.onclick=()=>window.RA_PROGRAM_CONTENT.editChallenge(challenge);
          actions.append(edit);
        }
      }
      if(!existing){

        if(["individual","both"].includes(challenge.scope)){
          const individual=document.createElement("button");
          individual.type="button";
          individual.className="primary";
          individual.textContent="Enroll Individual";
          individual.addEventListener("click",()=>enroll(challenge.id,"individual"));
          actions.append(individual);
        }

        if(["household","both"].includes(challenge.scope)&&access?.household_id){
          const household=document.createElement("button");
          household.type="button";
          household.textContent="Enroll Household";
          household.addEventListener("click",()=>enroll(challenge.id,"household"));
          actions.append(household);
        }

      }
      if(actions.childElementCount)item.append(actions);
      list.append(item);
    });
  }

  function renderCurrent(){
    const list=el("challenges-current-list");
    list.replaceChildren();
    const current=enrollments.filter((row)=>row.status!=="withdrawn");

    if(!current.length){
      list.append(empty("This client is not enrolled in a challenge yet."));
      return;
    }

    current.forEach((row)=>{
      const challenge=row.wellness_challenges||{};
      const item=document.createElement("div");
      item.className="challenges-item";

      const top=document.createElement("div");
      top.className="challenges-item-top";
      const heading=document.createElement("strong");
      heading.textContent=challenge.title||"Challenge";
      const state=document.createElement("span");
      state.textContent=row.completion_percent+"%";
      top.append(heading,state);
      item.append(top);

      const progress=document.createElement("div");
      progress.className="challenges-progress";
      const bar=document.createElement("i");
      bar.style.width=Math.max(0,Math.min(100,Number(row.completion_percent||0)))+"%";
      progress.append(bar);
      item.append(progress);

      const meta=document.createElement("small");
      meta.textContent=[
        title(row.scope),
        row.current_value+(challenge.unit?" "+challenge.unit:""),
        row.points_earned+" points",
        title(row.status)
      ].join(" · ");
      item.append(meta);
      list.append(item);
    });
  }

  function renderModal(){
    renderMetricOptions();
    renderAvailable();
    renderCurrent();

    const today=new Date();
    const pad=(n)=>String(n).padStart(2,"0");
    const iso=(date)=>date.getFullYear()+"-"+pad(date.getMonth()+1)+"-"+pad(date.getDate());
    if(!el("challenge-start").value)el("challenge-start").value=iso(today);
    if(!el("challenge-end").value){
      const end=new Date(today); end.setDate(end.getDate()+30);
      el("challenge-end").value=iso(end);
    }
  }

  function openModal(){
    if(!access)return;
    renderModal();
    el("challenges-modal").classList.remove("hidden");
    el("challenges-modal").setAttribute("aria-hidden","false");
  }

  async function refreshAll(){
    if(!contact||!await loadChallenges(contact.id,contact))return;
    renderModal();
    await portal.loadDashboard();
  }

  async function enroll(challengeId,scope){
    const epoch=loadEpoch;
    const {error}=await client.rpc("enroll_managed_challenge",{
      p_challenge_id:challengeId,
      p_contact_id:contact.id,
      p_scope:scope
    });
    if(epoch!==loadEpoch)return;
    if(error){
      window.alert("Challenge enrollment failed: "+error.message);
      return;
    }
    await refreshAll();
  }

  async function createChallenge(event){
    event.preventDefault();
    const epoch=loadEpoch;
    const form=event.currentTarget;

    const key=el("challenge-key").value.trim();
    const titleValue=el("challenge-title-input").value.trim();
    const target=Number(el("challenge-target").value);
    if(!key||!titleValue||!Number.isFinite(target)||target<=0){
      setStatus("challenge-create-status","Challenge key, title and valid target are required.","error");
      return;
    }

    setStatus("challenge-create-status","Publishing challenge...");

    const {error}=await client.from("wellness_challenges").insert({
      challenge_key:key,
      title:titleValue,
      description:el("challenge-description").value.trim()||null,
      scope:el("challenge-scope").value,
      goal_type:"metric",
      target_key:el("challenge-metric").value,
      aggregation:el("challenge-aggregation").value,
      target_value:target,
      unit:el("challenge-unit").value.trim()||null,
      starts_on:el("challenge-start").value,
      ends_on:el("challenge-end").value,
      status:"published",
      points_available:Number(el("challenge-points-input").value||100),
      created_by:portal.currentUserId(),
      published_at:new Date().toISOString()
    });

    if(epoch!==loadEpoch)return;
    if(error){
      setStatus("challenge-create-status",error.message,"error");
      return;
    }

    form.reset();
    el("challenge-points-input").value="100";
    setStatus("challenge-create-status","Challenge published.","success");
    await refreshAll();
  }

  document.addEventListener("ra:challenge-saved",async ()=>{
    if(!contact || el("challenges-modal").classList.contains("hidden"))return;
    try{
      if(await loadChallenges(contact.id,contact)){
        renderAvailable();
        renderCurrent();
      }
    }catch{
      setStatus("challenge-create-status","Challenge saved. Reopen this client to refresh the list.","error");
    }
  });

  document.addEventListener("ra:contact-opened",(event)=>{
    if(contact?.id!==event.detail.contactId)clearContact();
    loadChallenges(event.detail.contactId,event.detail.contact).catch((error)=>{
      console.error("Challenges failed",error);
    });
  });

  function clearContact(){
    loadEpoch++;
    contact=null;access=null;summary=null;challenges=[];enrollments=[];metrics=[];
    el("client-challenges-section").classList.add("hidden");
    closeModal();
    el("challenge-create-form").reset();
    el("challenges-current-list").replaceChildren();
    el("challenges-available-list").replaceChildren();
  }
  document.addEventListener("ra:contact-closed",clearContact);
  document.addEventListener("ra:staff-access-reset",clearContact);

  el("client-manage-challenges").addEventListener("click",openModal);
  el("challenge-create-form").addEventListener("submit",createChallenge);
  document.querySelectorAll("[data-challenges-close]").forEach((node)=>node.addEventListener("click",closeModal));
  document.addEventListener("keydown",(event)=>{
    if(event.key==="Escape"&&!progressDialog&&el("program-content-modal")?.classList.contains("hidden")&&!el("challenges-modal").classList.contains("hidden"))closeModal();
  });
})();