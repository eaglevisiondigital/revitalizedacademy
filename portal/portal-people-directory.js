(() => {
  "use strict";
  const portal=window.RA_PORTAL;
  if(!portal)return;
  const client=portal.authClient;
  const directoryTasks=portal.createAuthenticatedTaskGuard();
  const filterTasks=portal.createAuthenticatedTaskGuard();
  const savedViewTasks=portal.createAuthenticatedTaskGuard();
  const exportTasks=portal.createAuthenticatedTaskGuard();
  const programTasks=portal.createAuthenticatedTaskGuard();
  const el=(id)=>document.getElementById(id);

  let mode="recent";
  let page=0;
  const pageSize=100;
  let total=0;
  let currentRows=[];
  let loadVersion=0;
  const selectedIds=new Set();
  let timer=null;
  let quickView="all";
  let savedViews=[];
  let importRows=[];
  let importFilename="";

  function dateText(value){
    return value?portal.formatDate(value,true):"—";
  }

  // Review only. Never select, hide, persist or change the underlying record.
  function cleanupReasons(row){
    const reasons=[];
    const email=String(row.email||"").trim().toLowerCase();
    const name=[row.first_name,row.last_name].map(value=>String(value||"").trim()).join(" ").trim()
      || String(row.person_name||"").trim();
    if(/^[^@\s]+@(?:[\w-]+\.)*(?:example\.(?:com|org|net)|invalid|test|example|localhost)$/.test(email))
      reasons.push("R1 reserved email domain");
    if(/^(?:test|demo|dummy|junk|fake|synthetic|sample)[+._-]?(?:\d+|user|client|member|account)?@/.test(email))
      reasons.push("R2 placeholder mailbox");
    if(/^(?:test|demo|dummy|junk|fake|synthetic|sample)\s+(?:test|user|client|member|account|record|person)(?:\s*\d+)?$/i.test(name))
      reasons.push("R3 placeholder full name");
    return reasons;
  }

  // Use only fields the current list already received. Task and appointment IDs
  // identify their own rows, so the hint follows the associated contact instead.
  function appendReviewHint(container,row){
    const env=window.RVA_ENV;
    if(env?.environment!=="staging" ||
      !["bvooallokgfktssadsrv","ferlxtisjxdvkjkgkqiy"].includes(env.projectRef) ||
      env.supabaseUrl!=="https://"+env.projectRef+".supabase.co" ||
      portal.currentStaffRole?.()!=="owner")return;
    const id=row.contact_id||row.id;
    if(!id)return;
    const reasons=cleanupReasons(row);
    if(!reasons.length)return;
    const label="Review only · v1 · "+reasons.join(" · ");
    if(container.tagName==="OPTION"){
      container.dataset.reviewId=id;
      container.label=container.textContent+" · "+label;
      return;
    }
    const flag=document.createElement("span");
    flag.dataset.reviewId=id;
    flag.style.display="block";
    flag.textContent=label;
    container.append(flag);
  }
  portal.appendReviewHint=appendReviewHint;

  function clearReviewHints(){
    for(const hint of document.querySelectorAll("[data-review-id]")){
      if(hint.tagName==="OPTION"){
        hint.removeAttribute("label");
        delete hint.dataset.reviewId;
      }else hint.remove();
    }
  }
  document.addEventListener("ra:staff-access-reset",clearReviewHints);
  document.addEventListener("ra:permissions-loaded",()=>{
    if(portal.currentStaffRole?.()!=="owner")clearReviewHints();
  });

  // The URL always identifies the contact, never a row position, name or appointment.
  portal.clientRecordUrl=(id,from)=>"/portal/?record="+encodeURIComponent(id)+
    (from==="calendar"?"#calendar":"#people");

  // A direct record visit gets the complete, permission-scoped contact workspace.
  // Reuse its existing loaders and controls, with no backdrop or modal semantics.
  function setupRecord(){
    const query=new URLSearchParams(location.search);
    const id=query.get("record");
    if(query.has("contact")||query.getAll("record").length!==1||
       !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))return;
    const content=document.querySelector("#portal-view .portal-content");
    const record=el("contact-drawer");
    const panel=record.querySelector(".contact-drawer-panel");
    const back=el("contact-close");
    const origin=location.hash==="#calendar"?"Calendar":"People";
    const header=el("ra-header-title");
    let active=false;
    function leave(){
      if(!active)return;
      active=false;
      record.classList.add("hidden");
      // A normal workspace keeps the drawer for quick actions.
      location.replace(location.pathname+location.hash);
    }
    function open(){
      if(!portal.captureStaffSession()||portal.staffAgreementRequired?.())return;
      if(!canRead()&&!portal.hasPermission("coaching.view")){
        if(active)leave();
        return;
      }
      if(active)return;
      active=true;
      record.querySelector("[data-contact-close]").remove();
      record.classList.replace("contact-drawer","client-record-page");
      record.classList.add("portal-content","office-main");
      panel.classList.remove("contact-drawer-panel");
      panel.setAttribute("role","region");
      panel.removeAttribute("aria-modal");
      panel.querySelector(".eyebrow").textContent="CLIENT RECORD";
      back.className="secondary-button";
      back.textContent="Back to "+origin;
      back.removeAttribute("aria-label");
      content.classList.add("hidden");
      content.after(record);
      header.textContent="Client record";
      document.title="Client record | ReVitalized Academy";
      document.addEventListener("ra:contact-closed",leave);
      document.addEventListener("ra:workspace-changed",leave);
      document.addEventListener("ra:staff-access-reset",()=>{
        active=false;
        document.removeEventListener("ra:permissions-loaded",open);
        record.classList.add("hidden");
      },{once:true});
      portal.openContact(id);
      back.focus();
    }
    document.addEventListener("ra:permissions-loaded",open);
  }
  setupRecord();

  // Only display a saved marker. The optional staging review hints above
  // are never treated as evidence for a marker or as a reason to save one.
  function testBadge(){
    const badge=document.createElement("span");
    badge.className="people-test-badge";
    badge.textContent="Test account";
    return badge;
  }

  function setupTestMarker(){
    const actions=document.querySelector("#contact-content > .contact-actions");
    const badges=el("contact-badges");
    if(!actions||!badges)return;
    const tasks=portal.createAuthenticatedTaskGuard();
    const box=document.createElement("div");
    box.className="people-test-marker";
    const status=document.createElement("p");
    status.setAttribute("role","status");
    actions.after(box);
    let id=null,controller=null;

    function clear(){
      tasks.cancel();
      controller?.cancel();
      controller=null;
      box.replaceChildren();
      badges.querySelector(".people-test-badge")?.remove();
    }
    function current(task){
      return tasks.current(task)&&canRead()&&!el("contact-content").classList.contains("hidden");
    }
    function button(label){
      const node=document.createElement("button");
      node.type="button";
      node.className="secondary-button compact";
      node.textContent=label;
      return node;
    }

    // Use the same verified factors and transport as the existing staff
    // assignment screen. Verification must never submit the saved draft.
    async function stepUp(task,review){
      status.textContent="Checking your authenticator…";
      const unavailable=()=>{
        if(!current(task))return;
        status.textContent="Could not open your authenticator. Check account settings and try again.";
        review();
      };
      try{
        controller=window.RA_MFA.controller({portal});
        const view=await controller.inspect();
        if(!current(task))return;
        if(view.assurance==="aal2")return review(true);
        if(view.phase!=="existing"||!view.verified.length)return unavailable();
        const challenge=document.createElement("form");
        const factor=document.createElement("select");
        factor.setAttribute("aria-label","Authenticator");
        for(const item of view.verified)factor.add(new Option(item.label,String(item.index)));
        const code=document.createElement("input");
        code.type="text";
        code.inputMode="numeric";
        code.autocomplete="one-time-code";
        code.setAttribute("aria-label","Authenticator code");
        code.maxLength=6;
        code.pattern="[0-9]{6}";
        code.required=true;
        const verify=button("Verify identity");
        verify.type="submit";
        challenge.append(factor,code,verify);
        status.textContent="Enter the six-digit code from your authenticator app. Then review the change and confirm it again.";
        status.after(challenge);
        code.focus();
        challenge.addEventListener("submit",async event=>{
          event.preventDefault();
          if(!current(task)||!challenge.isConnected||verify.disabled||!/^\d{6}$/.test(code.value))return;
          const entered=code.value;
          code.value="";
          factor.disabled=code.disabled=verify.disabled=true;
          status.textContent="Checking your code…";
          try{
            const result=await (controller.verifyStepUp||controller.verify)(Number(factor.value),entered);
            if(!current(task))return;
            if(result.verified&&result.assurance==="aal2")return review(true);
            status.textContent="Try a fresh code from your authenticator.";
            factor.disabled=code.disabled=verify.disabled=false;
            code.focus();
          }catch{unavailable();}
        });
      }catch{unavailable();}
    }

    function display(task,row,notice=""){
      const marked=row.is_test_account;
      badges.querySelector(".people-test-badge")?.remove();
      if(marked)badges.append(testBadge());
      status.textContent=notice;
      box.replaceChildren(status);
      if(row.can_manage!==true||!portal.hasPermission("crm.manage"))return;

      const edit=button(marked?"Remove test marker":"Mark as test account");
      box.prepend(edit);
      edit.addEventListener("click",()=>{
        if(!current(task))return;
        const form=document.createElement("form");
        const impact=document.createElement("p");
        impact.textContent=marked?
          "This account will count again. Advocate eligibility still depends on Office access.":
          "This excludes the account from lead and advocate counts and the advocate picker. Records stay intact.";
        const label=document.createElement("label");
        label.textContent="Reason for this change";
        const reason=document.createElement("textarea");
        reason.maxLength=500;
        reason.required=true;
        reason.rows=2;
        label.append(reason);
        const audit=document.createElement("small");
        audit.textContent="Your identity, the time and the reason will be recorded.";
        const save=button(marked?"Confirm removal":"Confirm test account");
        save.type="submit";
        save.className="primary-button compact";
        const cancel=button("Cancel");
        cancel.addEventListener("click",()=>{
          if(!current(task))return;
          if(controller)return refresh();
          box.replaceChildren(edit,status);
          status.textContent="";
          edit.focus();
        });
        form.append(impact,label,audit,save,cancel);
        status.textContent="";
        box.replaceChildren(form,status);
        reason.focus();
        form.addEventListener("submit",async event=>{
          event.preventDefault();
          if(!current(task)||!form.isConnected||save.disabled||!portal.hasPermission("crm.manage"))return;
          if(!reason.value.trim()){
            status.textContent="Enter a reason for the audit record.";
            reason.focus();
            return;
          }
          save.disabled=cancel.disabled=reason.disabled=true;
          status.textContent="Saving…";
          const contactId=id,next=!marked;
          try{
            const {data,error}=await client.rpc("staff_set_contact_test_marker",{
              p_contact_id:contactId,p_marked:next,p_reason:reason.value.trim(),p_expected_revision:row.revision
            });
            if(!current(task))return;
            if(error||data?.contact_id!==contactId||data.is_test_account!==next||
              !Number.isInteger(data.revision)||data.revision<=row.revision)throw error;
            display(task,data,marked?"Test marker removed.":"Test account marked.");
            document.dispatchEvent(new CustomEvent("ra:test-account-changed",{
              detail:{contact_id:contactId,is_test_account:data.is_test_account}
            }));
            // A dashboard refresh also reloads the current directory filters.
            if(portal.loadDashboard)void portal.loadDashboard();
            else void load();
          }catch(error){
            if(!current(task))return;
            if(error?.code==="42501"&&error.hint==="test_marker_mfa_required"){
              cancel.disabled=false;
              return stepUp(task,verified=>{
                controller?.cancel();
                controller=null;
                save.disabled=reason.disabled=false;
                box.replaceChildren(form,status);
                if(verified)status.textContent="Identity verified. Review the change and confirm it again.";
                reason.focus();
              });
            }
            status.textContent=error?.code==="42501"?"You cannot change this marker. Reopen the record to check access.":
              "Could not confirm the change. Reopen the record to check its latest status.";
            box.replaceChildren(status);
          }
        });
      });
    }
    async function refresh(){
      clear();
      if(!id||!canRead())return;
      const task=tasks.begin();
      if(!current(task))return;
      try{
        const {data,error}=await client.rpc("staff_get_contact_test_markers",{p_contact_ids:[id]});
        if(!current(task))return;
        const row=data?.[0];
        if(error||row?.contact_id!==id||typeof row.is_test_account!=="boolean"||
          !Number.isInteger(row.revision)||row.revision<0)throw error;
        display(task,row);
      }catch{
        if(!current(task))return;
        status.textContent="Could not check the test marker. Reopen the record to try again.";
        box.replaceChildren(status);
      }
    }
    document.addEventListener("ra:contact-opened",event=>{id=event.detail.contactId;void refresh();});
    document.addEventListener("ra:permissions-loaded",refresh);
    for(const event of ["ra:staff-access-refreshing","ra:staff-access-unavailable","ra:permissions-refresh"])
      document.addEventListener(event,clear);
    for(const event of ["ra:contact-closed","ra:staff-access-reset"])
      document.addEventListener(event,()=>{id=null;clear();});
  }

  function render(rows){
    const body=el("contacts-body");
    body.replaceChildren();

    currentRows=rows||[];
    if(!rows.length){
      const tr=document.createElement("tr");
      const td=document.createElement("td");
      td.colSpan=10;
      td.className="empty-state";
      td.textContent="No people match this view.";
      tr.append(td); body.append(tr);
      return;
    }

    rows.forEach((row)=>{
      const tr=document.createElement("tr");

      const selectTd=document.createElement("td");
      selectTd.className="people-select-col";
      const checkbox=document.createElement("input");
      checkbox.type="checkbox";
      checkbox.className="people-row-select";
      checkbox.checked=selectedIds.has(row.id);
      checkbox.addEventListener("click",(event)=>event.stopPropagation());
      checkbox.addEventListener("change",()=>{
        if(checkbox.checked)selectedIds.add(row.id); else selectedIds.delete(row.id);
        updateBulkBar();
      });
      selectTd.append(checkbox);

      const name=document.createElement("td");
      const wrap=document.createElement("div");
      wrap.className="people-directory-name";
      const strong=document.createElement("strong");
      // Clicks and keyboard activation use the same contact drawer as the rest of the row.
      const button=document.createElement("button");
      button.type="button";
      button.textContent=portal.personName(row);
      strong.append(button);
      const small=document.createElement("span");
      small.textContent=[row.email,row.phone].filter(Boolean).join(" · ");
      wrap.append(strong,small); name.append(wrap);
      if(row.is_test_account===true)wrap.append(testBadge());
      appendReviewHint(wrap,row);

      const stage=document.createElement("td"); stage.append(portal.makeBadge?portal.makeBadge(row.lifecycle_stage):document.createTextNode(portal.titleCase(row.lifecycle_stage||"")));
      const assess=document.createElement("td"); assess.textContent=portal.titleCase(row.vitality_status||"not_started");
      const enroll=document.createElement("td"); enroll.textContent=row.enrollment_status==null?"No workflow record":portal.titleCase(row.enrollment_status);
      const assigned=document.createElement("td");
      assigned.textContent=row.assigned_name?.trim()||(row.assigned_to?"Staff name unavailable":"No staff assigned");
      const enrolled=document.createElement("td"); enrolled.textContent=dateText(row.enrolled_at);
      const activity=document.createElement("td"); activity.textContent=dateText(row.last_activity_at);
      const follow=document.createElement("td"); follow.textContent=row.next_follow_up_at?dateText(row.next_follow_up_at):portal.titleCase(row.follow_up_status||"");
      const created=document.createElement("td"); created.textContent=dateText(row.created_at);

      tr.append(selectTd,name,stage,assess,enroll,assigned,enrolled,activity,follow,created);
      tr.addEventListener("click",()=>{
        if(tr.isConnected&&canRead())portal.openContact(row.id);
      });
      body.append(tr);
    });
  }

  function applySort(q){
    const sort=el("people-sort").value;
    const map={
      recent:["created_at",false],
      oldest:["created_at",true],
      first_az:["first_name",true],
      first_za:["first_name",false],
      last_az:["last_name",true],
      last_za:["last_name",false],
      enrolled_recent:["enrolled_at",false],
      activity_recent:["last_activity_at",false],
      followup_soon:["next_follow_up_at",true]
    };
    const [col,asc]=map[sort]||map.recent;
    return q.order(col,{ascending:asc,nullsFirst:false});
  }

  const planFilter=el("people-program-filter");
  const canRead=()=>Boolean(portal.captureStaffSession()&&portal.hasPermission?.("crm.view"));
  setupTestMarker();

  // Page eligibility rows before applying directory sort/search and pagination.
  // Keep even a large membership cohort out of a single PostgREST URL.
  async function pages(query,current){
    const rows=[];
    while(current()){
      const result=await query().range(rows.length,rows.length+249);
      if(result.error||!Array.isArray(result.data))throw result.error||new Error("Incomplete directory response");
      rows.push(...result.data);
      if(!result.data.length||(result.count!=null?rows.length>=result.count:result.data.length<250))break;
    }
    return rows;
  }
  async function filterByPlan(directory,value,start,end,task,countOnly){
    const current=()=>directoryTasks.current(task)&&canRead();
    const course=value.startsWith("course:");
    const field=course?"contact_id":"primary_contact_id";
    try{
      const eligible=await pages(()=>{
        if(course)return client.from("client_course_enrollments").select("id,contact_id",{count:"exact"})
          .eq("course_id",value.slice(7)).in("status",["active","completed"]).order("id");
        let request=client.from("client_memberships").select("id,primary_contact_id",{count:"exact"}).eq("status","active");
        if(value!=="members")request=request.eq("program_code",value.slice(5));
        return request.order("id");
      },current);
      const ids=new Set(eligible.map(r=>r[field]));
      if(!current()||!ids.size)return {data:[],count:0};
      if(ids.size<=80)return await directory.in("id",[...ids]).range(start,end);
      // Large cohorts use only IDs for the sorted intersection. Load private
      // contact details only for this page, with directory RLS applied again.
      const ordered=directory.select("id");
      const candidates=await pages(()=>ordered,current);
      const matches=candidates.filter(r=>ids.has(r.id));
      if(countOnly)return {count:matches.length};
      const selected=matches.slice(start,end+1).map(r=>r.id);
      const byId=new Map();
      for(let i=0;i<selected.length&&current();i+=80){
        const batch=await client.from("admin_people_directory").select("*").in("id",selected.slice(i,i+80));
        if(batch.error)throw batch.error;
        for(const row of batch.data||[])byId.set(row.id,row);
      }
      return {data:selected.map(id=>byId.get(id)).filter(Boolean),count:matches.length};
    }catch(error){return {error};}
  }
  function selectPlan(value,label){
    if(value&&![...planFilter.options].some(o=>o.value===value)){
      const option=new Option(label||"Saved plan or course",value);
      planFilter.append(option);
    }
    planFilter.value=value||"";
    selectedIds.clear();
    updateBulkBar();
  }
  async function populatePlanFilters(){
    const task=programTasks.begin();
    const current=()=>programTasks.current(task)&&canRead();
    if(!current())return;
    const groups=await Promise.allSettled([
      pages(()=>client.from("program_catalog").select("program_code,name,active",{count:"exact"}).order("program_code"),current),
      pages(()=>client.from("learning_courses").select("id,title",{count:"exact"}).order("id"),current)
    ]);
    if(!current())return;
    const selected=planFilter.value;
    const previous=planFilter.selectedOptions[0]?.textContent;
    planFilter.replaceChildren(new Option("All plans and courses",""),new Option("All active members","members"));
    const choices=[["Plans · active memberships","plan:",p=>p.program_code,p=>p.name+(p.active?"":" · Disabled")],
      ["Courses · active or completed","course:",c=>c.id,c=>c.title]];
    choices.forEach(([label,prefix,key,name],index)=>{
      const group=document.createElement("optgroup");
      group.label=label;
      const rows=groups[index].value;
      if(rows){
        for(const item of rows.sort((a,b)=>name(a).localeCompare(name(b)))){
          group.append(new Option(name(item),prefix+key(item)));
        }
      }else{
        group.disabled=true;
        group.append(new Option("Could not load options",""));
      }
      planFilter.append(group);
    });
    if(selected&&![...planFilter.options].some(o=>o.value===selected))planFilter.append(new Option(previous,selected));
    planFilter.value=selected;
  }

  function directoryPage(search,task,countLeads=false){
    let q=client.from("admin_people_directory").select(countLeads?"id":"*",{count:"exact"});
    if(countLeads)q=q.eq("is_test_account",false);

    if(search)q=q.or(searchFilter(search));

    const type=el("people-type-filter").value;
    if(type)q=q.eq("record_kind",type);

    const stage=el("people-stage-filter").value;
    if(stage)q=q.eq("lifecycle_stage",stage);

    if(quickView==="new_leads")q=q.in("lifecycle_stage",["lead","assessment_lead","webinar_lead"]).eq("follow_up_status","new");
    if(quickView==="unassigned")q=q.is("assigned_to",null);
    if(quickView==="needs_followup")q=q.eq("follow_up_status","needs_follow_up");
    if(quickView==="applicants")q=q.eq("lifecycle_stage","applicant");
    if(quickView==="clients")q=q.eq("lifecycle_stage","client");

    const assigned=el("people-assigned-filter").value;
    if(assigned==="unassigned")q=q.is("assigned_to",null);
    else if(assigned)q=q.eq("assigned_to",assigned);

    const source=el("people-source-filter").value;
    if(source)q=q.eq("first_source",source);

    const assessment=el("people-assessment-filter").value;
    if(assessment==="not_started")q=q.is("vitality_status",null);
    else if(assessment)q=q.eq("vitality_status",assessment);

    const enrollment=el("people-enrollment-filter").value;
    if(enrollment==="not_started")q=q.is("enrollment_status",null);
    else if(enrollment)q=q.eq("enrollment_status",enrollment);

    q=applySort(q);

    const start=countLeads||mode==="recent"?0:page*pageSize;
    const end=countLeads?0:mode==="recent"?24:start+pageSize-1;
    return planFilter.value?filterByPlan(q.order("id"),planFilter.value,start,end,task,countLeads):q.range(start,end);
  }

  function searchFilter(search){
    // Quote PostgREST logic values separately from escaping ILIKE wildcards.
    const pattern=value=>JSON.stringify("%"+value.replace(/[\\%_*]/g,"\\$&")+"%");
    const terms=search.split(/[\s,]+/).filter(Boolean);
    const names=terms.map(term=>{
      const match=pattern(term);
      return "or(first_name.ilike."+match+",last_name.ilike."+match+")";
    });
    // Every name token must match. Keep formatted phone and email queries intact.
    const full=pattern(search);
    const fields=["email.ilike."+full,"phone.ilike."+full];
    if(names.length)fields.unshift(names.length===1?names[0]:"and("+names.join(",")+")");
    return fields.join(",");
  }

  async function load(){
    const version=++loadVersion;
    const search=el("people-search-input").value.trim();
    const task=directoryTasks.begin();
    if(!task||!canRead())return;
    const leads=quickView==="new_leads"||
      ["lead","assessment_lead","webinar_lead"].includes(el("people-stage-filter").value);
    if(planFilter.value){
      el("contacts-body").replaceChildren();
      el("people-result-count").textContent="Filtering people…";
    }

    // Keep every row available for review and use the full result size for
    // pagination. A lead count must use the same filters across all pages.
    const q=directoryPage(search,task);
    const leadCount=leads?await directoryPage(search,task,true):null;
    const {data,error,count}=await q;
    if(version!==loadVersion||search!==el("people-search-input").value.trim())return;
    if(!directoryTasks.current(task)||!canRead())return;
    if(error){
      el("people-result-count").textContent="People could not be loaded.";
      return;
    }
    total=count||0;
    render(data||[]);
    updateBulkBar();
    const summary=mode==="recent"?"Showing recent people · ":"All people · ";
    const leadText=leadCount?.error||leadCount?.count==null?"Lead count unavailable":
      leadCount.count+(leadCount.count===1?" lead":" leads")+" excluding test accounts";
    el("people-result-count").textContent=summary+(leads?leadText:total+" total");
    el("people-page-label").textContent=mode==="recent"?"Recent 25":"Page "+(page+1);
    el("people-prev").disabled=mode==="recent"||page===0;
    el("people-next").disabled=mode==="recent"||(page+1)*pageSize>=total;
  }

  async function populateFilters(){
    const task=filterTasks.begin();
    if(!task||portal.hasPermission?.("crm.view")!==true)return;
    const staff=portal.staffDirectory();
    const assigned=el("people-assigned-filter");
    const previousAssigned=assigned.value;
    assigned.replaceChildren(...Array.from(assigned.options).slice(0,2).map(o=>o.cloneNode(true)));
    staff.forEach((row)=>{
      const o=document.createElement("option");
      o.value=row.user_id;o.textContent=row.display_name;
      assigned.append(o);
    });

    assigned.value=previousAssigned;
    const {data}=await client.from("admin_people_directory").select("first_source").not("first_source","is",null).limit(1000);
    if(!filterTasks.current(task)||portal.hasPermission?.("crm.view")!==true)return;
    const source=el("people-source-filter");
    const previousSource=source.value;
    source.replaceChildren(source.options[0].cloneNode(true));
    [...new Set((data||[]).map(r=>r.first_source).filter(Boolean))].sort().forEach((v)=>{
      const o=document.createElement("option");o.value=v;o.textContent=portal.titleCase(v);source.append(o);
    });
    source.value=previousSource;
  }


  function updateBulkBar(){
    el("people-selected-count").textContent=selectedIds.size+" selected";
    el("people-bulk-bar").classList.toggle("hidden",selectedIds.size===0);
    el("people-select-page").checked=currentRows.length>0&&currentRows.every((row)=>selectedIds.has(row.id));
  }

  function populateBulkValue(){
    const action=el("people-bulk-action").value;
    const select=el("people-bulk-value");
    select.replaceChildren();
    const add=(value,label)=>{const o=document.createElement("option");o.value=value;o.textContent=label;select.append(o);};

    if(action==="assign_staff"){
      add("","Remove staff assignment");
      portal.staffDirectory().forEach((s)=>add(s.user_id,s.display_name));
    }else if(action==="set_stage"){
      [["lead","Lead"],["assessment_lead","Assessment Lead"],["webinar_lead","Webinar Lead"],["applicant","Applicant"],["client","Client"],["inactive","Inactive"]].forEach(([v,l])=>add(v,l));
    }else if(action==="set_followup_status"){
      [["new","New"],["needs_follow_up","Needs Follow-Up"],["contacted","Contacted"],["consultation_scheduled","Consultation Scheduled"],["consultation_completed","Consultation Completed"],["nurture","Nurture"],["not_ready","Not Ready"],["closed","Closed"]].forEach(([v,l])=>add(v,l));
    }else if(action==="add_tag"){
      const o=document.createElement("option");o.value="__custom__";o.textContent="Enter tag when applying";select.append(o);
    }else{
      add("","Select action first");
    }
  }

  async function applyBulk(){
    if(!selectedIds.size)return;
    const action=el("people-bulk-action").value;
    if(!action)return;

    let value=el("people-bulk-value").value;
    if(action==="add_tag"){
      value=window.prompt("Tag to add to "+selectedIds.size+" selected people:","")||"";
      if(!value.trim())return;
    }

    const reason=window.prompt("Optional internal reason/note for this bulk change:","")||null;
    const {data,error}=await client.rpc("bulk_update_people",{
      p_contact_ids:[...selectedIds],
      p_action:action,
      p_value:value,
      p_reason:reason
    });
    if(error){window.alert(error.message);return;}

    selectedIds.clear();
    updateBulkBar();
    await Promise.all([load(),portal.loadDashboard()]);
  }

  async function exportCsv(){
    // The existing export RPC does not implement a plan/course predicate.
    if(planFilter.value){
      window.alert("CSV export cannot apply the plan or course filter. No file was created.");
      return;
    }
    if(!(portal.hasPermission?.("people.export")??false)){
      window.alert("You do not have permission to export the People database.");
      return;
    }
    const task=exportTasks.begin();
    if(!task||!canRead())return;
    const {program,...filters}=currentConfiguration();
    const {data,error}=await client.rpc("export_people",{p_filters:filters});
    if(!exportTasks.current(task)||!canRead()||!portal.hasPermission("people.export"))return;
    if(error){window.alert("Export was blocked: "+error.message);return;}

    const headers=["First Name","Last Name","Email","Phone","Stage","Assessment","Enrollment","Assigned staff","Source","Created","Enrolled","Last Activity","Follow-Up"];
    const rows=(data||[]).map((r)=>[
      r.first_name||"",r.last_name||"",r.email||"",r.phone||"",r.lifecycle_stage||"",
      r.vitality_status||"not_started",r.enrollment_status||"not_started",r.assigned_name||"",
      r.first_source||"",r.created_at||"",r.enrolled_at||"",r.last_activity_at||"",r.next_follow_up_at||""
    ]);
    const esc=(v)=>{const value=String(v);return '"'+(/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(value)?"'":"")+value.replace(/"/g,'""')+'"';};
    const csv=[headers,...rows].map((row)=>row.map(esc).join(",")).join("\n");
    const blob=new Blob([csv],{type:"text/csv;charset=utf-8"});
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");
    a.href=url;a.download="revitalized-people-"+new Date().toISOString().slice(0,10)+".csv";
    a.click();URL.revokeObjectURL(url);
  }



  function closeImport(){
    importRows=[];
    importFilename="";
    el("people-import-form").reset();
    el("people-import-preview").classList.add("hidden");
    el("people-import-preview").replaceChildren();
    el("people-import-submit").disabled=true;
    portal.showStatus(el("people-import-status"),"");
    el("people-import-modal").classList.add("hidden");
    el("people-import-modal").setAttribute("aria-hidden","true");
  }

  function openImport(){
    if(!(portal.hasPermission?.("people.import")??false))return;
    closeImport();
    el("people-import-modal").classList.remove("hidden");
    el("people-import-modal").setAttribute("aria-hidden","false");
  }

  function csvParse(text){
    const rows=[];let row=[];let field="";let quoted=false;
    for(let i=0;i<text.length;i++){
      const ch=text[i];
      if(quoted){
        if(ch==='"'&&text[i+1]==='"'){field+='"';i++;}
        else if(ch==='"')quoted=false;
        else field+=ch;
      }else{
        if(ch==='"')quoted=true;
        else if(ch===","){row.push(field);field="";}
        else if(ch==="\n"){row.push(field.replace(/\r$/,""));rows.push(row);row=[];field="";}
        else field+=ch;
      }
    }
    if(field.length||row.length){row.push(field.replace(/\r$/,""));rows.push(row);}
    return rows;
  }

  function normalizeHeader(value){
    return String(value||"").trim().toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_|_$/g,"");
  }

  function previewImport(file,text){
    const parsed=csvParse(text).filter(row=>row.some(cell=>String(cell).trim()!==""));
    if(parsed.length<2){portal.showStatus(el("people-import-status"),"The CSV needs a header row and at least one data row.","error");return;}

    const headers=parsed[0].map(normalizeHeader);
    const aliases={
      firstname:"first_name",first:"first_name",
      lastname:"last_name",last:"last_name",
      email_address:"email",emailaddress:"email",
      phone_number:"phone",phonenumber:"phone",
      province:"state",state_province:"state",
      stage:"lifecycle_stage",lifecycle:"lifecycle_stage",
      lead_source:"source",interests:"tags"
    };
    const normalized=headers.map(h=>aliases[h]||h);
    const supported=new Set(["first_name","last_name","email","phone","city","state","country","lifecycle_stage","source","tags"]);

    importRows=parsed.slice(1).map(cells=>{
      const item={};
      normalized.forEach((header,index)=>{
        if(!supported.has(header))return;
        const value=String(cells[index]??"").trim();
        if(header==="tags")item.tags=value.split(/[;,]/).map(v=>v.trim()).filter(Boolean);
        else item[header]=value;
      });
      return item;
    }).filter(row=>Object.values(row).some(v=>Array.isArray(v)?v.length:Boolean(v)));

    if(importRows.length>5000){
      portal.showStatus(el("people-import-status"),"This file has more than 5,000 data rows. Split it into smaller imports.","error");
      importRows=[];return;
    }

    importFilename=file.name;
    const preview=el("people-import-preview");
    preview.replaceChildren();
    const table=document.createElement("table");
    const thead=document.createElement("thead");
    const hr=document.createElement("tr");
    ["First","Last","Email","Phone","Stage","Source","Tags"].forEach(label=>{const th=document.createElement("th");th.textContent=label;hr.append(th);});
    thead.append(hr);table.append(thead);
    const tbody=document.createElement("tbody");
    importRows.slice(0,10).forEach(row=>{
      const tr=document.createElement("tr");
      [row.first_name,row.last_name,row.email,row.phone,row.lifecycle_stage||"lead",row.source||"csv_import",(row.tags||[]).join(", ")].forEach(value=>{
        const td=document.createElement("td");td.textContent=value||"";tr.append(td);
      });
      tbody.append(tr);
    });
    table.append(tbody);preview.append(table);
    preview.classList.remove("hidden");
    el("people-import-submit").disabled=!importRows.length;
    portal.showStatus(el("people-import-status"),importRows.length+" row"+(importRows.length===1?"":"s")+" ready to import. Showing the first "+Math.min(10,importRows.length)+" for review.","success");
  }

  async function handleImportFile(event){
    const file=event.target.files?.[0];
    if(!file)return;
    if(file.size>10*1024*1024){portal.showStatus(el("people-import-status"),"CSV file must be 10 MB or smaller.","error");return;}
    const text=await file.text();
    previewImport(file,text);
  }

  async function submitImport(event){
    event.preventDefault();
    if(!importRows.length)return;
    if(!(portal.hasPermission?.("people.import")??false))return;
    if(!window.confirm("Import "+importRows.length+" People rows now? Existing matching email/phone records will be updated rather than duplicated."))return;

    el("people-import-submit").disabled=true;
    portal.showStatus(el("people-import-status"),"Importing People...");

    const {data,error}=await client.rpc("import_people_batch",{
      p_rows:importRows,
      p_filename:importFilename||null
    });
    if(error){
      el("people-import-submit").disabled=false;
      portal.showStatus(el("people-import-status"),error.message,"error");
      return;
    }

    const result=data||{};
    portal.showStatus(el("people-import-status"),
      "Import complete: "+(result.created_rows||0)+" created, "+(result.updated_rows||0)+" updated, "+(result.error_rows||0)+" errors.",
      result.error_rows?"error":"success"
    );
    await Promise.all([load(),portal.loadDashboard()]);
    if(!result.error_rows)window.setTimeout(closeImport,900);
  }

  function downloadImportTemplate(){
    const csv=[
      "first_name,last_name,email,phone,city,state,country,lifecycle_stage,source,tags",
      "Jane,Doe,jane@example.com,+1 555 555 1212,Toronto,Ontario,Canada,lead,referral,\"low energy,coaching interest\""
    ].join("\n");
    const blob=new Blob([csv],{type:"text/csv;charset=utf-8"});
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");a.href=url;a.download="revitalized-people-import-template.csv";a.click();URL.revokeObjectURL(url);
  }

  function applyDataPermissions(){
    if(!portal.captureStaffSession())return;
    const canExport=portal.hasPermission?.("people.export")??false;
    const canImport=portal.hasPermission?.("people.import")??false;
    el("people-export").classList.toggle("hidden",!canExport);
    el("people-import").classList.toggle("hidden",!canImport);
  }

  function currentConfiguration(){
    return {
      mode,
      quickView,
      search:el("people-search-input").value.trim(),
      sort:el("people-sort").value,
      type:el("people-type-filter").value,
      program:planFilter.value,
      stage:el("people-stage-filter").value,
      assigned:el("people-assigned-filter").value,
      source:el("people-source-filter").value,
      assessment:el("people-assessment-filter").value,
      enrollment:el("people-enrollment-filter").value
    };
  }

  function applyConfiguration(config){
    mode=config.mode||"all";
    quickView=config.quickView||"all";
    el("people-search-input").value=config.search||"";
    el("people-sort").value=config.sort||"recent";
    el("people-type-filter").value=config.type||"";
    selectPlan(config.program);
    el("people-stage-filter").value=config.stage||"";
    el("people-assigned-filter").value=config.assigned||"";
    el("people-source-filter").value=config.source||"";
    el("people-assessment-filter").value=config.assessment||"";
    el("people-enrollment-filter").value=config.enrollment||"";
    el("people-view-recent").classList.toggle("active",mode==="recent");
    el("people-view-all").classList.toggle("active",mode==="all");
    document.querySelectorAll("[data-people-quick]").forEach((b)=>b.classList.toggle("active",b.dataset.peopleQuick===quickView));
    page=0;load();
  }

  async function loadSavedViews(){
    const task=savedViewTasks.begin();
    if(!task||portal.hasPermission?.("crm.view")!==true)return;
    const {data,error}=await client.from("people_saved_views").select("*").order("name");
    if(!savedViewTasks.current(task)||portal.hasPermission?.("crm.view")!==true)return;
    if(error)return;
    savedViews=data||[];
    const select=el("people-saved-view");
    const previousView=select.value;
    select.innerHTML='<option value="">Choose saved view...</option>';
    savedViews.forEach((row)=>{
      const option=document.createElement("option");
      option.value=row.id;
      option.textContent=row.name+(row.shared?" · Shared":"");
      select.append(option);
    });
    select.value=previousView;
    el("people-delete-view").disabled=!select.value;
  }

  async function saveCurrentView(){
    const name=window.prompt("Name this People view:","");
    if(!name?.trim())return;
    const shared=window.confirm("Share this saved view with other authorized staff?");
    const {error}=await client.from("people_saved_views").upsert({
      name:name.trim(),
      owner_user_id:portal.currentUserId(),
      shared,
      configuration:currentConfiguration(),
      updated_at:new Date().toISOString()
    },{onConflict:"owner_user_id,name"});
    if(error){window.alert(error.message);return;}
    await loadSavedViews();
  }

  async function deleteSavedView(){
    const id=el("people-saved-view").value;
    if(!id)return;
    if(!window.confirm("Delete this saved People view?"))return;
    const {error}=await client.from("people_saved_views").delete().eq("id",id);
    if(error){window.alert(error.message);return;}
    await loadSavedViews();
  }

  function setMode(next){
    mode=next;page=0;
    el("people-view-recent").classList.toggle("active",mode==="recent");
    el("people-view-all").classList.toggle("active",mode==="all");
    load();
  }

  document.querySelectorAll("[data-people-quick]").forEach((button)=>{
    button.addEventListener("click",()=>{
      quickView=button.dataset.peopleQuick||"all";
      document.querySelectorAll("[data-people-quick]").forEach((b)=>b.classList.toggle("active",b===button));
      page=0;load();
    });
  });

  el("people-bulk-action").addEventListener("change",populateBulkValue);
  el("people-apply-bulk").addEventListener("click",applyBulk);
  el("people-clear-selection").addEventListener("click",()=>{selectedIds.clear();updateBulkBar();document.querySelectorAll(".people-row-select").forEach((c)=>c.checked=false);});
  el("people-select-page").addEventListener("change",(event)=>{
    currentRows.forEach((row)=>event.target.checked?selectedIds.add(row.id):selectedIds.delete(row.id));
    document.querySelectorAll(".people-row-select").forEach((c)=>c.checked=event.target.checked);
    updateBulkBar();
  });
  el("people-export").addEventListener("click",exportCsv);
  el("people-import").addEventListener("click",openImport);
  el("people-import-file").addEventListener("change",handleImportFile);
  el("people-import-form").addEventListener("submit",submitImport);
  el("people-download-template").addEventListener("click",downloadImportTemplate);
  document.querySelectorAll("[data-people-import-close]").forEach(n=>n.addEventListener("click",closeImport));
  document.addEventListener("ra:permissions-loaded",applyDataPermissions);
  populateBulkValue();

  el("people-save-view").addEventListener("click",saveCurrentView);
  el("people-delete-view").addEventListener("click",deleteSavedView);
  el("people-saved-view").addEventListener("change",(event)=>{
    const row=savedViews.find((v)=>v.id===event.target.value);
    el("people-delete-view").disabled=!row;
    if(row)applyConfiguration(row.configuration||{});
  });

  el("people-view-recent").addEventListener("click",()=>setMode("recent"));
  el("people-view-all").addEventListener("click",()=>setMode("all"));
  el("people-prev").addEventListener("click",()=>{if(page>0){page--;load();}});
  el("people-next").addEventListener("click",()=>{if((page+1)*pageSize<total){page++;load();}});
  el("people-search-input").addEventListener("input",()=>{clearTimeout(timer);timer=setTimeout(()=>{page=0;load();},220);});

  ["people-sort","people-type-filter","people-stage-filter","people-assigned-filter","people-source-filter","people-assessment-filter","people-enrollment-filter"]
    .forEach(id=>el(id).addEventListener("change",()=>{page=0;load();}));

  el("people-clear-filters").addEventListener("click",()=>{
    el("people-search-input").value="";
    el("people-sort").value="recent";
    el("people-type-filter").value="";
    selectPlan("");
    el("people-stage-filter").value="";
    el("people-assigned-filter").value="";
    el("people-source-filter").value="";
    el("people-assessment-filter").value="";
    el("people-enrollment-filter").value="";
    quickView="all";
    document.querySelectorAll("[data-people-quick]").forEach((b)=>b.classList.toggle("active",b.dataset.peopleQuick==="all"));
    page=0;load();
  });

  planFilter.addEventListener("change",()=>{
    selectPlan(planFilter.value);
    setMode("all");
  });
  document.addEventListener("ra:directory-plan",event=>{
    if(!canRead())return;
    const {value,label}=event.detail||{};
    if(typeof value!=="string"||!(value==="members"||value.startsWith("plan:")))return;
    selectPlan(value,label);
    applyConfiguration({program:value,mode:"all"});
  });
  function clearDirectory(){
    loadVersion++;
    [directoryTasks,filterTasks,savedViewTasks,programTasks,exportTasks].forEach(tasks=>tasks.cancel());
    clearTimeout(timer);
    currentRows=[];
    selectedIds.clear();
    savedViews=[];
    planFilter.replaceChildren();
    el("contacts-body").replaceChildren();
    el("people-saved-view").replaceChildren();
    el("people-result-count").textContent="";
    updateBulkBar();
    closeImport();
  }
  function initialize(){
    if(!canRead())return;
    populatePlanFilters();
    populateFilters();
    loadSavedViews();
    load();
  }
  document.addEventListener("ra:staff-access-reset",clearDirectory);
  document.addEventListener("ra:permissions-loaded",()=>canRead()?initialize():clearDirectory());
  document.addEventListener("ra:dashboard-loaded",initialize);
  applyDataPermissions();
  initialize();
})();
