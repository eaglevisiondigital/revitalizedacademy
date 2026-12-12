(() => {
  "use strict";

  const portal=window.RA_PORTAL;
  if(!portal)return;

  const client=portal.authClient;
  const el=(id)=>document.getElementById(id);

  let staffRows=[];
  let inviteRows=[];
  let matrixRows=[];
  let activeStaff=null;
  let myPermissions={};
  let inviteSubmitting=false;
  let advocateInvite=false;
  let invitationCheck=0;
  let invitationTimer;
  let verifiedInviteEmail="";

  function setStatus(id,message,type=""){
    const target=el(id);
    if(!target)return;
    target.textContent=message||"";
    target.className="form-status"+(type?" "+type:"");
  }

  function title(value){
    const labels={admin:"Administrator",financial:"Financial",support:"Support",coach:"Coach",owner:"Owner"};
    return labels[value]||portal.titleCase(value||"");
  }

  function roleLabel(row){
    return title(row.role)+(row.is_coach&&row.role!=="coach"?" · Coach":"");
  }

  function readyForAssignment(row){
    return row.status==="active"&&["complete","waived"].includes(row.onboarding_status);
  }

  function closeInvite(){
    invitationCheck++;
    window.clearTimeout(invitationTimer);
    verifiedInviteEmail="";
    el("staff-invite-modal").classList.add("hidden");
    el("staff-invite-modal").setAttribute("aria-hidden","true");
    setStatus("staff-invite-status","");
    el("staff-invite-preview")?.setAttribute("hidden","");
    el("staff-invite-preview-link")?.removeAttribute("href");
  }

  function canInviteAdvocate(){
    const role=portal.currentStaffRole?.()||staffRows.find(row=>row.user_id===portal.currentUserId())?.role;
    return window.RVA_PUBLIC_CONFIG?.affiliateOfficeEnabled===true&&role==="owner"&&
      Boolean(myPermissions["staff.manage"]&&myPermissions["referrals.manage"]);
  }

  function closePermissions(){
    activeStaff=null;
    el("staff-permissions-modal").classList.add("hidden");
    el("staff-permissions-modal").setAttribute("aria-hidden","true");
    setStatus("staff-account-status","");
    setStatus("staff-permission-status","");
  }

  async function invoke(body){
    const {data,error}=await client.functions.invoke("staff-management",{body});
    if(error){
      let message=error.message||"Staff management request failed.";
      try{
        const response=error.context;
        if(response&&typeof response.clone==="function"){
          const payload=await response.clone().json();
          if(payload?.error)message=payload.error;
        }
      }catch(_error){}
      throw Object.assign(new Error(message),{status:error.context?.status});
    }
    if(!data?.ok)throw new Error(data?.error||"Staff management request failed.");
    return data;
  }

  async function loadMyPermissions(){
    const {data,error}=await client.from("my_staff_permissions_view").select("*");
    if(error){
      myPermissions={};
      return;
    }
    myPermissions=Object.fromEntries((data||[]).map((row)=>[row.permission_key,Boolean(row.allowed)]));
  }

  function statCard(label,value){
    const card=document.createElement("div");
    card.className="staff-access-stat";
    const span=document.createElement("span");span.textContent=label;
    const strong=document.createElement("strong");strong.textContent=String(value);
    card.append(span,strong);
    return card;
  }

  function renderSummary(){
    const active=staffRows.filter((row)=>row.status==="active").length;
    const coaches=staffRows.filter(row=>readyForAssignment(row)&&(row.role==="coach"||row.is_coach)).length;
    const admins=staffRows.filter((row)=>row.status==="active"&&["owner","admin"].includes(row.role)).length;
    const financial=staffRows.filter((row)=>row.status==="active"&&row.role==="financial").length;
    const pending=inviteRows.filter((row)=>["pending","invited"].includes(row.status)).length;

    el("staff-access-summary").replaceChildren(
      statCard("Active Staff",active),
      statCard("Owners/Admins",admins),
      statCard("Coaches",coaches),
      statCard("Financial",financial),
      statCard("Pending Invites",pending)
    );
  }

  function permissionHighlights(row){
    const perms=row.effective_permissions||{};
    const labels=[];
    if(perms["finance.manage"])labels.push("Financial");
    if(perms["coaching.manage"])labels.push("Coaching");
    if(perms["health.private.view"])labels.push("Private Health");
    if(perms["analytics.view"])labels.push("Analytics");
    if(perms["staff.manage"])labels.push("Staff Admin");
    if(perms["companion.manage"])labels.push("Coach Companion");
    return labels.slice(0,4);
  }

  function renderStaff(){
    renderSummary();
    const list=el("staff-access-list");
    list.replaceChildren();

    const allItems=[
      ...staffRows.map((row)=>({kind:"staff",row})),
      ...inviteRows
        .filter((row)=>["pending","invited"].includes(row.status)&&!staffRows.some((s)=>s.user_id===row.auth_user_id))
        .map((row)=>({kind:"invite",row}))
    ];

    if(!allItems.length){
      list.innerHTML='<div class="empty-state">No staff accounts have been added yet.</div>';
      return;
    }

    allItems.forEach(({kind,row})=>{
      const item=document.createElement("article");
      item.className="staff-access-item"+(kind==="staff"&&row.status!=="active"?" inactive":"");

      const person=document.createElement("div");
      person.className="staff-access-person";
      const name=document.createElement("strong");
      name.textContent=row.display_name||[row.first_name,row.last_name].filter(Boolean).join(" ")||row.email||"Staff member";
      const email=document.createElement("span");
      email.textContent=row.email||"Invitation pending";
      person.append(name,email);

      const role=document.createElement("span");
      role.className="staff-role-pill "+String(row.role||"").toLowerCase();
      role.textContent=roleLabel(row)+(kind==="staff"?" · "+(row.contact_scope==="all"?"All People":row.contact_scope==="assigned"?"Assigned Only":"No People"):"");

      const state=document.createElement("span");
      state.className="staff-status-pill "+String(row.status||"").toLowerCase();
      state.textContent=kind==="invite"
        ?"Invitation "+portal.titleCase(row.status)
        :portal.titleCase(row.status)+(row.onboarding_status==="pending"?" · NDA Pending":"");

      const perms=document.createElement("div");
      perms.className="staff-access-perms";
      if(kind==="staff"&&row.onboarding_status==="complete"&&row.last_staff_agreement_signed_at){
        const nda=document.createElement("span");
        nda.className="staff-access-perm-chip";
        nda.textContent="NDA Signed";
        perms.append(nda);
      }
      if(kind==="staff"){
        const highlights=permissionHighlights(row);
        if(!highlights.length){
          const chip=document.createElement("span");
          chip.className="staff-access-perm-chip";
          chip.textContent="Limited access";
          perms.append(chip);
        }else{
          highlights.forEach((label)=>{
            const chip=document.createElement("span");
            chip.className="staff-access-perm-chip";
            chip.textContent=label;
            perms.append(chip);
          });
        }
      }else{
        const chip=document.createElement("span");
        chip.className="staff-access-perm-chip";
        chip.textContent="Awaiting acceptance";
        perms.append(chip);
      }

      const actions=document.createElement("div");
      actions.className="staff-access-actions";
      if(kind==="staff"){
        if(row.is_coach||["owner","admin","coach"].includes(row.role)){
          const capacity=document.createElement("button");
          capacity.type="button";
          capacity.textContent="Capacity";
          capacity.addEventListener("click",()=>document.dispatchEvent(new CustomEvent("ra:open-capacity",{detail:{staff:row}})));
          actions.append(capacity);
        }
        const manage=document.createElement("button");
        manage.type="button";
        manage.textContent="Manage";
        manage.addEventListener("click",()=>openPermissions(row));
        actions.append(manage);
      }

      item.append(person,role,state,perms,actions);
      list.append(item);
    });
  }

  async function loadWorkload(){
    if(!myPermissions["staff.view"]){
      el("team-workload-panel").classList.add("hidden");
      return;
    }

    const {data,error}=await client.from("admin_staff_workload").select("*");
    if(error){
      el("team-workload-list").innerHTML='<div class="empty-state">Team workload could not be loaded. '+error.message+'</div>';
      return;
    }

    el("team-workload-panel").classList.remove("hidden");
    const list=el("team-workload-list");
    list.replaceChildren();

    (data||[]).forEach((row)=>{
      const item=document.createElement("article");
      item.className="team-workload-item";

      const person=document.createElement("div");
      person.className="team-workload-person";
      const name=document.createElement("strong");
      name.textContent=row.display_name||"Staff member";
      const role=document.createElement("span");
      role.textContent=roleLabel(staffRows.find(staff=>staff.user_id===row.user_id)||row);
      person.append(name,role);

      const metrics=[
        ["Contacts",row.assigned_contacts||0,false],
        ["Clients",row.active_clients||0,false],
        ["Open Tasks",row.open_tasks||0,false],
        ["Overdue",row.overdue_tasks||0,Number(row.overdue_tasks||0)>0],
        ["Sessions · 7d",row.coaching_sessions_7d||0,false],
        ["Unread / Reviews",Number(row.unread_member_messages||0)+Number(row.companion_reviews||0),Number(row.unread_member_messages||0)+Number(row.companion_reviews||0)>0]
      ];

      item.append(person);
      metrics.forEach(([label,value,warn])=>{
        const metric=document.createElement("div");
        metric.className="team-workload-metric"+(warn?" warn":"");
        const strong=document.createElement("strong");
        strong.textContent=String(value);
        const span=document.createElement("span");
        span.textContent=label;
        metric.append(strong,span);
        item.append(metric);
      });

      list.append(item);
    });
  }

  async function load(){
    await loadMyPermissions();

    const panel=el("staff-access-panel");
    if(!myPermissions["staff.view"]){
      panel.classList.add("hidden");
      return;
    }
    panel.classList.remove("hidden");
    el("staff-invite-button").disabled=!myPermissions["staff.manage"];
    const advocateButton=el("staff-advocate-invite-button");
    if(advocateButton)advocateButton.hidden=!canInviteAdvocate();

    const [staffResult,inviteResult]=await Promise.all([
      client.from("admin_staff_access_directory").select("*").order("display_name"),
      client.from("staff_invitations").select("*").order("created_at",{ascending:false}).limit(50)
    ]);

    if(staffResult.error){
      el("staff-access-list").innerHTML='<div class="empty-state">Staff directory could not be loaded. '+staffResult.error.message+'</div>';
      return;
    }

    staffRows=staffResult.data||[];
    inviteRows=inviteResult.error?[]:(inviteResult.data||[]);
    if(advocateButton)advocateButton.hidden=!canInviteAdvocate();
    renderStaff();
    await loadWorkload();
    return staffRows;
  }

  function openInvite(advocate=false){
    if(!myPermissions["staff.manage"]||inviteSubmitting||(advocate&&!canInviteAdvocate()))return;
    advocateInvite=advocate;
    el("staff-invite-form").reset();
    el("staff-invite-role").value="coach";
    el("staff-invite-contact-scope").value="assigned";
    el("staff-invite-role").closest("label").classList.toggle("hidden",advocate);
    el("staff-invite-contact-scope").closest("label").classList.toggle("hidden",advocate);
    el("staff-invite-eyebrow").textContent=advocate?"ADVOCATE INVITATION":"STAFF INVITATION";
    el("staff-invite-title").textContent=advocate?"Invite an Advocate":"Add a ReVitalized team member";
    el("staff-invite-intro").textContent=advocate
      ?"The invitation creates their login, referral profile and assigned-people staff access. The Advocate signs the required NDA to activate access."
      :"This creates a staff account directly. It does not send the person through the lead or sales journey.";
    const submit=el("staff-invite-form").querySelector('button[type="submit"]');
    submit.textContent=advocate?"Send Advocate Invitation":"Send Staff Invitation";
    submit.disabled=!advocate;
    el("staff-invite-modal").classList.remove("hidden");
    el("staff-invite-modal").setAttribute("aria-hidden","false");
    window.setTimeout(()=>el("staff-invite-name").focus(),30);
  }

  function checkInviteEmail(){
    if(advocateInvite||inviteSubmitting||!myPermissions["staff.manage"])return;
    const input=el("staff-invite-email");
    const email=input.value.trim().toLowerCase();
    const submit=el("staff-invite-form").querySelector('button[type="submit"]');
    const check=++invitationCheck;
    window.clearTimeout(invitationTimer);
    verifiedInviteEmail="";
    submit.disabled=true;
    setStatus("staff-invite-status","");
    if(!email||!input.validity.valid)return;
    const task=portal.captureStaffSession();
    const current=()=>check===invitationCheck&&portal.isStaffSessionCurrent(task)&&
      email===input.value.trim().toLowerCase()&&!el("staff-invite-modal").classList.contains("hidden");
    invitationTimer=window.setTimeout(async()=>{
      if(!current())return;
      setStatus("staff-invite-status","Checking email...");
      try{
        const {conflict}=await invoke({action:"check_invite",email});
        if(!current())return;
        if(conflict!==null)throw new Error(conflict||"Could not verify this email.");
        verifiedInviteEmail=email;
        submit.disabled=false;
        setStatus("staff-invite-status","");
      }catch(error){
        if(current())setStatus("staff-invite-status",error.message,"error");
      }
    },300);
  }

  async function inviteStaff(event){
    event.preventDefault();
    if(inviteSubmitting||!myPermissions["staff.manage"]||(advocateInvite&&!canInviteAdvocate()))return;
    const email=el("staff-invite-email").value.trim().toLowerCase();
    if(!advocateInvite&&(!email||email!==verifiedInviteEmail))return;
    const submitLabel=advocateInvite?"Send Advocate Invitation":"Send Staff Invitation";
    inviteSubmitting=true;
    const submitButton=el("staff-invite-form").querySelector('button[type="submit"]');
    if(submitButton){submitButton.disabled=true;submitButton.textContent="Sending Invitation...";}
    const name=el("staff-invite-name").value.trim();
    const phone=el("staff-invite-phone").value.trim();
    const role=el("staff-invite-role").value;
    const reason=el("staff-invite-reason").value.trim();

    if(!name||!email||!phone){
      setStatus("staff-invite-status","Name, email and phone are required.","error");
      inviteSubmitting=false;
      if(submitButton){submitButton.disabled=false;submitButton.textContent=submitLabel;}
      return;
    }

    setStatus("staff-invite-status",advocateInvite?"Preparing Advocate access...":"Creating staff account and sending invitation...");

    try{
      if(advocateInvite){
        const task=portal.captureStaffSession();
        if(!task)return;
        const {data,error}=await client.functions.invoke("staff-advocate-onboarding",{body:{
          display_name:name,email,phone,reason
        }});
        if(!portal.isStaffSessionCurrent(task)||el("staff-invite-modal").classList.contains("hidden"))return;
        if(error){
          const details=await error.context?.json?.().catch(()=>null);
          throw new Error(details?.error||error.message||"Advocate setup could not be confirmed.");
        }
        if(!data?.ok)throw new Error("Advocate setup could not be confirmed.");
        if(data.preview_invite_url){
          const link=new URL(data.preview_invite_url);
          if(link.origin!==window.RVA_PUBLIC_CONFIG?.supabaseUrl||link.pathname!=="/auth/v1/verify")throw new Error("The preview invitation could not be verified.");
          el("staff-invite-preview-link").href=link.href;
          el("staff-invite-preview").hidden=false;
        }
        setStatus("staff-invite-status",data.already_provisioned
          ?"Advocate setup is already recorded."
          :"Advocate setup is ready. Their staff access activates after they sign the NDA.","success");
        await load();
        return;
      }
      await invoke({
        action:"invite",
        display_name:name,
        email,
        phone,
        role,
        contact_scope:el("staff-invite-contact-scope").value,
        reason
      });
      verifiedInviteEmail="";

      const {error:phoneError}=await client.rpc("set_staff_phone_by_email",{
        p_email:email,
        p_phone:phone
      });
      if(phoneError)throw phoneError;
      setStatus(
        "staff-invite-status",
        "Staff invitation sent. Their account is already assigned the selected access role.",
        "success"
      );
      await load();
      window.setTimeout(closeInvite,650);
    }catch(error){
      if(!advocateInvite&&error.status===409)verifiedInviteEmail="";
      setStatus("staff-invite-status",error.message,"error");
    }finally{
      inviteSubmitting=false;
      if(submitButton){submitButton.disabled=!advocateInvite&&!verifiedInviteEmail;submitButton.textContent=submitLabel;}
      // An edit made while sending needs its own check, even if the original
      // address failed at the server after a successful preflight.
      if(!advocateInvite&&!el("staff-invite-modal").classList.contains("hidden")&&
        el("staff-invite-email").value.trim().toLowerCase()!==email)checkInviteEmail();
    }
  }

  async function loadMatrix(userId){
    const [matrixResult,auditResult,agreementResult]=await Promise.all([
      client.from("admin_staff_permission_matrix").select("*").eq("user_id",userId).order("sort_order"),
      client.from("staff_access_audit").select("*").eq("staff_user_id",userId).order("created_at",{ascending:false}).limit(20),
      client.from("admin_staff_agreements").select("*").eq("staff_user_id",userId).order("created_at",{ascending:false})
    ]);
    if(activeStaff?.user_id!==userId)return;
    if(matrixResult.error)throw matrixResult.error;
    matrixRows=matrixResult.data||[];
    renderPermissionMatrix();

    const agreements=el("staff-agreement-file-list");
    agreements.replaceChildren();
    if(agreementResult.error||!(agreementResult.data||[]).length){
      agreements.innerHTML='<div class="empty-state">No required staff agreements on file.</div>';
    }else{
      (agreementResult.data||[]).forEach((row)=>{
        const item=document.createElement("div");
        item.className="staff-agreement-file-item";
        const copy=document.createElement("div");
        const heading=document.createElement("strong");
        heading.textContent=row.agreement_name;
        const meta=document.createElement("span");
        meta.textContent=[
          "v"+row.template_version,
          portal.titleCase(row.status),
          row.acceptance_signed_at?"Signed "+portal.formatDate(row.acceptance_signed_at,true):""
        ].filter(Boolean).join(" · ");
        copy.append(heading,meta);
        const state=document.createElement("span");
        state.className="staff-status-pill "+(row.status==="signed"?"":"suspended");
        state.textContent=portal.titleCase(row.status);
        item.append(copy,state);
        agreements.append(item);
      });
    }

    const audit=el("staff-audit-list");
    audit.replaceChildren();
    if(auditResult.error||!(auditResult.data||[]).length){
      audit.innerHTML='<div class="empty-state">No access changes recorded yet.</div>';
    }else{
      (auditResult.data||[]).forEach((row)=>{
        const item=document.createElement("div");
        item.className="staff-audit-item";
        const heading=document.createElement("strong");
        heading.textContent=portal.titleCase(row.action);
        const meta=document.createElement("span");
        meta.textContent=portal.formatDate(row.created_at,true);
        item.append(heading,meta);
        if(row.reason){
          const p=document.createElement("p");
          p.textContent="Reason: "+row.reason;
          item.append(p);
        }
        audit.append(item);
      });
    }
  }

  function renderCoachControl(row){
    const owner=portal.currentStaffRole()==="owner";
    const canEdit=myPermissions["staff.manage"]&&row.role!=="coach"&&
      (owner||(row.role!=="owner"&&row.user_id!==portal.currentUserId()))&&
      (readyForAssignment(row)||row.is_coach);
    el("staff-edit-coach").value=String(row.is_coach===true&&row.role!=="coach");
    el("staff-edit-coach").disabled=!canEdit;
    el("staff-save-coach").disabled=!canEdit;
    el("staff-permissions-meta").textContent=[
      row.email||"",roleLabel(row),portal.titleCase(row.status)
    ].filter(Boolean).join(" · ");
  }

  async function openPermissions(row){
    activeStaff=row;
    el("staff-permissions-title").textContent=row.display_name||"Team member permissions";
    renderCoachControl(row);
    el("staff-edit-role").value=row.role;
    el("staff-edit-status").value=row.status;
    el("staff-edit-contact-scope").value=row.contact_scope||"assigned";
    el("staff-edit-email").value=row.email||"";
    el("staff-edit-reason").value="";
    el("staff-permission-list").innerHTML='<div class="empty-state">Loading permissions...</div>';
    el("staff-agreement-file-list").innerHTML='<div class="empty-state">Loading staff agreements...</div>';
    el("staff-audit-list").innerHTML='<div class="empty-state">Loading audit trail...</div>';
    el("staff-permissions-modal").classList.remove("hidden");
    el("staff-permissions-modal").setAttribute("aria-hidden","false");
    setStatus("staff-account-status","");
    setStatus("staff-permission-status","");

    try{
      await loadMatrix(row.user_id);
    }catch(error){
      setStatus("staff-permission-status",error.message,"error");
    }
  }

  function renderPermissionMatrix(){
    const target=el("staff-permission-list");
    target.replaceChildren();

    const groups=new Map();
    matrixRows.forEach((row)=>{
      if(!groups.has(row.category))groups.set(row.category,[]);
      groups.get(row.category).push(row);
    });

    groups.forEach((rows,category)=>{
      const group=document.createElement("section");
      group.className="staff-permission-category";
      const heading=document.createElement("h3");
      heading.textContent=category;
      group.append(heading);

      rows.forEach((row)=>{
        const line=document.createElement("div");
        line.className="staff-permission-row";

        const copy=document.createElement("div");
        copy.className="staff-permission-copy";
        const label=document.createElement("strong");
        label.textContent=row.label+(row.sensitive?" · Sensitive":"");
        const description=document.createElement("span");
        description.textContent=row.description||"";
        copy.append(label,description);

        const defaultValue=document.createElement("div");
        defaultValue.className="staff-permission-default";
        defaultValue.textContent="Role default: "+(row.role_default_allowed?"Allowed":"Denied");

        const control=document.createElement("div");
        control.className="staff-permission-control";
        const select=document.createElement("select");
        select.innerHTML=
          '<option value="inherit">Inherited</option>'+
          '<option value="allow">Allow</option>'+
          '<option value="deny">Deny</option>';
        select.value=row.override_allowed===null||row.override_allowed===undefined
          ?"inherit"
          :(row.override_allowed?"allow":"deny");
        select.disabled=!myPermissions["staff.manage"];
        select.addEventListener("change",()=>savePermission(row,select.value));
        control.append(select);

        line.append(copy,defaultValue,control);
        group.append(line);
      });

      target.append(group);
    });
  }

  async function savePermission(row,value){
    if(!activeStaff)return;
    const reason=el("staff-edit-reason").value.trim()||"Permission updated from Staff & Access manager.";
    setStatus("staff-permission-status","Saving permission...");

    try{
      if(value==="inherit"){
        await invoke({
          action:"clear_permission_override",
          user_id:activeStaff.user_id,
          permission_key:row.permission_key,
          reason
        });
      }else{
        await invoke({
          action:"set_permission",
          user_id:activeStaff.user_id,
          permission_key:row.permission_key,
          allowed:value==="allow",
          reason
        });
      }

      setStatus("staff-permission-status","Permission saved.","success");
      await Promise.all([loadMatrix(activeStaff.user_id),load()]);
    }catch(error){
      setStatus("staff-permission-status",error.message,"error");
      await loadMatrix(activeStaff.user_id);
    }
  }

  async function saveCoach(){
    const target=activeStaff;
    const button=el("staff-save-coach");
    const session=portal.captureStaffSession();
    if(!session||!target||button.disabled||!myPermissions["staff.manage"])return;
    const reason=el("staff-edit-reason").value.trim();
    if(!reason){
      setStatus("staff-account-status","Enter a reason before changing Coach status.","error");
      return;
    }
    const enabled=el("staff-edit-coach").value==="true";
    const current=()=>activeStaff===target&&portal.isStaffSessionCurrent(session);
    button.disabled=true;
    el("staff-edit-coach").disabled=true;
    setStatus("staff-account-status","Saving Coach status...");
    try{
      const {data,error}=await client.rpc("set_staff_coach",{
        p_user_id:target.user_id,p_is_coach:enabled,p_reason:reason
      });
      if(!portal.isStaffSessionCurrent(session))return;
      if(error)throw error;
      const [directory,refreshed]=await Promise.all([load(),portal.loadStaffDirectory(),loadMatrix(target.user_id)]);
      if(!current())return;
      const saved=directory?.find(row=>row.user_id===target.user_id);
      const assigned=portal.staffDirectory().find(row=>row.user_id===target.user_id);
      if(data!==enabled||!refreshed||saved?.is_coach!==enabled||
         (readyForAssignment(saved)&&assigned?.is_coach!==enabled)){
        throw Error("Coach status could not be confirmed. Reload Team before retrying.");
      }
      activeStaff=saved;
      renderCoachControl(saved);
      setStatus("staff-account-status","Coach status saved.","success");
    }catch(error){
      if(!current())return;
      renderCoachControl(target);
      setStatus("staff-account-status",error.message,"error");
    }
  }

  async function saveRole(){
    if(!activeStaff)return;
    const role=el("staff-edit-role").value;
    const reason=el("staff-edit-reason").value.trim();
    if(!reason){
      setStatus("staff-account-status","Enter a reason before changing a staff role.","error");
      return;
    }
    setStatus("staff-account-status","Saving role...");
    try{
      const data=await invoke({
        action:"update_role",
        user_id:activeStaff.user_id,
        role,
        reason
      });
      activeStaff={...activeStaff,...data.staff};
      renderCoachControl(activeStaff);
      setStatus("staff-account-status","Role updated.","success");
      await Promise.all([load(),loadMatrix(activeStaff.user_id),portal.loadStaffDirectory()]);
    }catch(error){
      setStatus("staff-account-status",error.message,"error");
    }
  }


  async function saveContactScope(){
    if(!activeStaff)return;
    const contactScope=el("staff-edit-contact-scope").value;
    const reason=el("staff-edit-reason").value.trim();
    if(!reason){
      setStatus("staff-account-status","Enter a reason before changing People data scope.","error");
      return;
    }
    setStatus("staff-account-status","Saving People data scope...");
    try{
      const data=await invoke({
        action:"set_contact_scope",
        user_id:activeStaff.user_id,
        contact_scope:contactScope,
        reason
      });
      activeStaff={...activeStaff,...data.staff};
      setStatus("staff-account-status","People data scope updated.","success");
      await load();
    }catch(error){
      setStatus("staff-account-status",error.message,"error");
    }
  }

  async function saveStatus(){
    if(!activeStaff)return;
    const statusValue=el("staff-edit-status").value;
    const reason=el("staff-edit-reason").value.trim();
    if(!reason){
      setStatus("staff-account-status","Enter a reason before changing staff status.","error");
      return;
    }
    setStatus("staff-account-status","Saving status...");
    try{
      const data=await invoke({
        action:"set_status",
        user_id:activeStaff.user_id,
        status:statusValue,
        reason
      });
      activeStaff={...activeStaff,...data.staff};
      renderCoachControl(activeStaff);
      setStatus("staff-account-status","Staff status updated.","success");
      await Promise.all([load(),portal.loadStaffDirectory()]);
    }catch(error){
      setStatus("staff-account-status",error.message,"error");
    }
  }

  async function reconcilePendingEmail(){
    if(!activeStaff)return;
    const email=el("staff-edit-email").value.trim().toLowerCase();
    const reason=el("staff-edit-reason").value.trim();
    if(!email||!/^\S+@\S+\.\S+$/.test(email)){
      setStatus("staff-account-status","Enter a valid staff email address.","error");
      return;
    }
    if(!reason){
      setStatus("staff-account-status","Enter a reason before changing a staff email.","error");
      return;
    }
    const button=el("staff-reconcile-email");
    button.disabled=true;
    setStatus("staff-account-status","Updating the pending staff identity and reissuing secure setup...");
    try{
      const data=await invoke({
        action:"reconcile_pending_email",
        user_id:activeStaff.user_id,
        email,
        reason
      });
      activeStaff={...activeStaff,email:data.email};
      el("staff-permissions-meta").textContent=[
        data.email||"",
        roleLabel(activeStaff),
        portal.titleCase(activeStaff.status)
      ].filter(Boolean).join(" · ");
      setStatus("staff-account-status","Email updated and a fresh secure setup message was sent.","success");
      await Promise.all([load(),loadMatrix(activeStaff.user_id)]);
    }catch(error){
      setStatus("staff-account-status",error.message,"error");
    }finally{
      button.disabled=false;
    }
  }

  el("staff-invite-button").addEventListener("click",()=>openInvite());
  el("staff-advocate-invite-button")?.addEventListener("click",()=>openInvite(true));
  el("staff-invite-email").addEventListener("input",checkInviteEmail);
  el("staff-invite-form").addEventListener("submit",inviteStaff);
  el("staff-save-role").addEventListener("click",saveRole);
  el("staff-save-coach").addEventListener("click",saveCoach);
  el("staff-save-status").addEventListener("click",saveStatus);
  el("staff-save-contact-scope").addEventListener("click",saveContactScope);
  el("staff-reconcile-email").addEventListener("click",reconcilePendingEmail);

  document.querySelectorAll("[data-staff-invite-close]").forEach((node)=>node.addEventListener("click",closeInvite));
  document.querySelectorAll("[data-staff-permissions-close]").forEach((node)=>node.addEventListener("click",closePermissions));

  document.addEventListener("ra:dashboard-loaded",load);
  document.addEventListener("ra:permissions-loaded",load);
  document.addEventListener("ra:staff-access-reset",closePermissions);
  document.addEventListener("ra:staff-access-refreshing",closePermissions);
  document.addEventListener("ra:staff-access-reset",closeInvite);
  document.addEventListener("ra:staff-access-refreshing",closeInvite);
  window.addEventListener("pagehide",closeInvite);
  window.setTimeout(load,500);

  document.addEventListener("keydown",(event)=>{
    if(event.key!=="Escape")return;
    if(!el("staff-invite-modal").classList.contains("hidden"))closeInvite();
    if(!el("staff-permissions-modal").classList.contains("hidden"))closePermissions();
  });
})();
