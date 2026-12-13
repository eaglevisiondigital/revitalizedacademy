(() => {
  "use strict";

  const portal=window.RA_PORTAL;
  if(!portal)return;

  const client=portal.authClient;
  const el=(id)=>document.getElementById(id);
  let submitting=false, personEpoch=0;
  const current=(token)=>token===personEpoch&&portal.hasPermission?.("crm.manage")===true;

  function resetPersonForm(){
    const form=el("people-add-form");
    form.reset();
    el("people-stage").value="lead";
    el("people-source").value="manual_referral";
    el("people-country").value="";
    el("people-assigned-to").value="";
    el("people-journey").value="";
    syncReferralField();
  }

  function closeModal(){
    personEpoch++;submitting=false;
    el("people-modal").classList.add("hidden");
    el("people-modal").setAttribute("aria-hidden","true");
    portal.showStatus(el("people-form-status"),"");
    resetPersonForm();
  }

  async function openModal(){
    if(portal.hasPermission?.("crm.manage")!==true)return;
    const token=++personEpoch;submitting=false;
    resetPersonForm();
    populateStaff();
    await populateReferrers();
    if(!current(token))return;
    syncReferralField();
    el("people-modal").classList.remove("hidden");
    el("people-modal").setAttribute("aria-hidden","false");
    portal.showStatus(el("people-form-status"),"");
    window.setTimeout(()=>el("people-first-name").focus(),30);
  }


  async function populateReferrers(){
    const select=el("people-referrer");
    select.replaceChildren();
    const blank=document.createElement("option");
    blank.value="";
    blank.textContent="Unknown / not in ReVitalized";
    select.append(blank);

    const {data,error}=await client.from("contacts")
      .select("id,first_name,last_name,email")
      .not("email","is",null)
      .order("first_name")
      .limit(500);

    if(error)return;

    (data||[]).forEach((row)=>{
      const option=document.createElement("option");
      option.value=row.id;
      option.textContent=[
        [row.first_name,row.last_name].filter(Boolean).join(" ")||row.email,
        row.email
      ].filter(Boolean).join(" · ");
      select.append(option);
    });
  }

  function syncReferralField(){
    const referral=el("people-source").value==="manual_referral";
    el("people-referrer-field").classList.toggle("hidden",!referral);
    if(!referral)el("people-referrer").value="";
  }

  function populateStaff(){
    const select=el("people-assigned-to");
    select.replaceChildren();
    const blank=document.createElement("option");
    blank.value="";
    blank.textContent="Unassigned";
    select.append(blank);

    portal.staffDirectory().forEach((staff)=>{
      const option=document.createElement("option");
      option.value=staff.user_id;
      option.textContent=staff.display_name+" · "+portal.titleCase(staff.role);
      select.append(option);
    });
  }

  function normalizedPhone(value){
    return String(value||"").replace(/\D/g,"");
  }

  async function findExisting(email,phone){
    if(email){
      const {data,error}=await client.from("contacts")
        .select("id,first_name,last_name,email,phone")
        .ilike("email",email.replace(/[\\%_]/g,"\\$&"))
        .limit(1)
        .maybeSingle();
      if(error)throw error;
      if(data)return data;
    }

    if(phone){
      const digits=normalizedPhone(phone);
      if(digits){
        const {data,error}=await client.from("contacts")
          .select("id,first_name,last_name,email,phone")
          .not("phone","is",null)
          .limit(500);
        if(error)throw error;
        const match=(data||[]).find((row)=>normalizedPhone(row.phone)===digits);
        if(match&&email&&match.email&&match.email.toLowerCase()!==email)throw Error("This phone matches a different email. Review the existing person before changing their identity.");
        if(match)return match;
      }
    }

    return null;
  }

  async function createPerson(event){
    event.preventDefault();
    if(submitting||portal.hasPermission?.("crm.manage")!==true)return;
    const token=personEpoch,form=event.currentTarget;

    const first=el("people-first-name").value.trim();
    const last=el("people-last-name").value.trim();
    const email=el("people-email").value.trim().toLowerCase();
    const phone=el("people-phone").value.trim();

    if(!first||!last){
      portal.showStatus(el("people-form-status"),"First and last name are required.","error");
      return;
    }
    if(!email&&!phone){
      portal.showStatus(el("people-form-status"),"Add an email address or phone number so this person can be identified and contacted.","error");
      return;
    }

    submitting=true;
    portal.showStatus(el("people-form-status"),"Checking for an existing person...");

    try{
      const source=el("people-source").value||"manual_staff_entry";
      const followUp=el("people-follow-up").value
        ? new Date(el("people-follow-up").value).toISOString()
        : null;
      const journeyKey=el("people-journey").value;
      const note=el("people-note").value.trim();
      const tags=el("people-tags").value
        .split(",")
        .map((tag)=>tag.trim().toLowerCase())
        .filter(Boolean)
        .filter((tag,index,array)=>array.indexOf(tag)===index);
      const referrerContactId=el("people-referrer").value||null;

      const existing=await findExisting(email,phone);
      if(!current(token))return;
      if(existing){
        portal.showStatus(
          el("people-form-status"),
          "This person already exists. Updating the existing ReVitalized record with the information you entered..."
        );

        const updates={
          first_name:first,
          last_name:last,
          lifecycle_stage:el("people-stage").value,
          last_source:source,
          updated_at:new Date().toISOString()
        };
        if(email)updates.email=email;
        if(phone)updates.phone=phone;

        const city=el("people-city").value.trim();
        const state=el("people-state").value.trim();
        const country=el("people-country").value;
        const assignedTo=el("people-assigned-to").value;
        if(city)updates.city=city;
        if(state)updates.state=state;
        if(country)updates.country=country;
        if(assignedTo)updates.assigned_to=assignedTo;
        if(followUp)updates.next_follow_up_at=followUp;

        const {error:updateError}=await client.from("contacts").update(updates).eq("id",existing.id);
        if(updateError)throw updateError;
        if(!current(token))return;

        if(note){
          const {error}=await client.from("contact_notes").insert({
            contact_id:existing.id,
            note,
            author_user_id:portal.currentUserId()
          });
          if(error)throw error;
        if(!current(token))return;
        }

        if(tags.length){
          const {error}=await client.from("contact_tags").upsert(
            tags.map((tag)=>({
              contact_id:existing.id,
              tag,
              source:"manual",
              rule_key:"manual-entry",
              updated_at:new Date().toISOString()
            })),
            {onConflict:"contact_id,tag"}
          );
          if(error)throw error;
        if(!current(token))return;
        }

        if(source==="manual_referral"&&referrerContactId){
          const {data:profile}=await client.from("referral_profiles")
            .select("referral_code").eq("contact_id",referrerContactId).maybeSingle();
          const {data:priorReferral,error:priorReferralError}=await client.from("referrals")
            .select("id")
            .eq("referrer_contact_id",referrerContactId)
            .eq("referred_contact_id",existing.id)
            .limit(1)
            .maybeSingle();
          if(priorReferralError)throw priorReferralError;
          if(!priorReferral){
            const {error:referralError}=await client.from("referrals").insert({
              referrer_contact_id:referrerContactId,
              referred_contact_id:existing.id,
              referral_code:profile?.referral_code||null,
              source_channel:"staff_manual",
              status:"referred",
              notes:note||null
            });
            if(referralError)throw referralError;
          }
        }

        if(journeyKey){
          const {error}=await client.rpc("ensure_contact_journey",{
            p_contact_id:existing.id,
            p_journey_key:journeyKey,
            p_metadata:{source:"manual_staff_entry",existing_contact:true}
          });
          if(error)throw error;
        if(!current(token))return;
        }

        await portal.logActivity(
          existing.id,
          "manual_contact_updated",
          "Existing contact updated manually",
          "Staff-entered People information was merged into the existing ReVitalized record.",
          {source,tags,referrer_contact_id:referrerContactId,journey_key:journeyKey||null}
        );

        portal.showStatus(
          el("people-form-status"),
          "Existing person updated. No duplicate was created.",
          "success"
        );
        await portal.loadDashboard();
        window.setTimeout(async()=>{
          if(!current(token))return;
          closeModal();
          await portal.openContact(existing.id);
        },450);
        return;
      }

      portal.showStatus(el("people-form-status"),"Adding person...");

      const {data:contact,error:contactError}=await client.from("contacts").insert({
        first_name:first,
        last_name:last,
        email:email||null,
        phone:phone||null,
        city:el("people-city").value.trim()||null,
        state:el("people-state").value.trim()||null,
        country:el("people-country").value||null,
        lifecycle_stage:el("people-stage").value,
        first_source:source,
        last_source:source,
        follow_up_status:"new",
        consultation_status:"not_scheduled",
        assigned_to:el("people-assigned-to").value||null,
        next_follow_up_at:followUp
      }).select("id").single();

      if(contactError)throw contactError;

      if(!current(token))return;
      const contactId=contact.id;

      if(note){
        const {error}=await client.from("contact_notes").insert({
          contact_id:contactId,
          note,
          author_user_id:portal.currentUserId()
        });
        if(error)throw error;
        if(!current(token))return;
      }

      if(tags.length){
        const {error}=await client.from("contact_tags").upsert(
          tags.map((tag)=>({
            contact_id:contactId,
            tag,
            source:"manual",
            rule_key:"manual-entry",
            updated_at:new Date().toISOString()
          })),
          {onConflict:"contact_id,tag"}
        );
        if(error)throw error;
        if(!current(token))return;
      }

      if(source==="manual_referral"&&referrerContactId){
        const {data:profile}=await client.from("referral_profiles")
          .select("referral_code").eq("contact_id",referrerContactId).maybeSingle();

        const {error:referralError}=await client.from("referrals").insert({
          referrer_contact_id:referrerContactId,
          referred_contact_id:contactId,
          referral_code:profile?.referral_code||null,
          source_channel:"staff_manual",
          status:"referred",
          notes:note||null
        });
        if(referralError)throw referralError;
      }

      await portal.logActivity(
        contactId,
        "manual_contact_created",
        "Contact added manually",
        "Added from the ReVitalized People workspace.",
        {source,tags,referrer_contact_id:referrerContactId}
      );

      if(journeyKey){
        const {error}=await client.rpc("ensure_contact_journey",{
          p_contact_id:contactId,
          p_journey_key:journeyKey,
          p_metadata:{source:"manual_staff_entry"}
        });
        if(error)throw error;
        if(!current(token))return;
      }

      portal.showStatus(el("people-form-status"),"Person added to ReVitalized.","success");
      form.reset();
      el("people-stage").value="lead";
      el("people-source").value="manual_referral";
      el("people-country").value="";
      el("people-journey").value="";

      await portal.loadDashboard();

      window.setTimeout(async()=>{
        if(!current(token))return;
        closeModal();
        await portal.openContact(contactId);
      },450);
    }catch(error){
      if(!current(token))return;
      portal.showStatus(
        el("people-form-status"),
        error?.message||"This person could not be added.",
        "error"
      );
    }finally{
      if(token===personEpoch)submitting=false;
    }
  }

  function filterPeople(){
    const query=el("people-search-input").value.trim().toLowerCase();
    document.querySelectorAll("#contacts-body tr").forEach((row)=>{
      if(row.querySelector(".empty-state"))return;
      const visible=!query||row.textContent.toLowerCase().includes(query);
      row.style.display=visible?"":"none";
    });
  }

  const assignmentRoles={advocate:"Health Advocate",coach:"Coach"};
  let assignmentContactId=null;
  let assignmentPanel=null;

  function clearAssignmentPanel(){
    assignmentPanel?.remove();
    assignmentPanel=null;
  }

  function closeContactAssignments(){
    assignmentContactId=null;
    clearAssignmentPanel();
  }

  function createElement(tag,className,text){
    const element=document.createElement(tag);
    if(className)element.className=className;
    if(text)element.textContent=text;
    return element;
  }

  async function loadContactAssignments(message=""){
    clearAssignmentPanel();
    const contactId=assignmentContactId;
    const session=portal.captureStaffSession();
    const anchor=el("contact-email")?.closest(".contact-section");
    if(!contactId||!session||!anchor)return;

    const panel=createElement("section","contact-section");
    panel.id="contact-care-team";
    const heading=createElement("div","contact-section-heading");
    heading.append(createElement("h3","","Care team"));
    const status=createElement("p","form-status","Loading assignments…");
    status.setAttribute("role","status");
    panel.append(heading,status);
    anchor.after(panel);
    assignmentPanel=panel;
    const active=()=>assignmentPanel===panel&&portal.isStaffSessionCurrent(session)
      &&!el("contact-content")?.classList.contains("hidden");

    let result;
    try{
      result=await client.rpc("staff_contact_assignments",{p_contact_id:contactId});
    }catch(error){result={error};}
    if(!active())return;
    if(result.error||!result.data){
      if(result.error?.code==="42501"){clearAssignmentPanel();return;}
      portal.showStatus(status,"Care team assignments could not be loaded.","error");
      const retry=createElement("button","secondary-button compact-action","Retry");
      retry.type="button";
      retry.addEventListener("click",()=>loadContactAssignments());
      panel.append(retry);
      return;
    }

    portal.showStatus(status,message,message?"error":"");
    status.hidden=!message;
    const slots=createElement("div","journey-grid");
    panel.append(slots);
    const {data}=result;
    const slotControls={};
    const syncControls=()=>Object.values(slotControls).forEach(control=>control.update());
    let writing=false;

    for(const [role,roleName] of Object.entries(assignmentRoles)){
      const slot=createElement("div","journey-card");
      slots.append(slot);
      let current=data[role];
      const slotStatus=createElement("p","form-status");
      slotStatus.setAttribute("role","status");
      renderSlot(data);

      function renderSlot(state){
        current=state[role];
        const label=createElement("span","",`Assigned ${roleName}`);
        const assignee=createElement("strong","",current?.display_name||"Unassigned");
        slot.replaceChildren(label,assignee);
        if(current?.assigned_at){
          slot.append(createElement("small","",`Assigned ${portal.formatDate(current.assigned_at,true)}`));
        }
        if(!state.can_manage)return;

        const form=createElement("form","contact-form-grid");
        const pickerLabel=createElement("label","contact-form-wide");
        const select=createElement("select");
        select.id=`contact-assigned-${role}`;
        pickerLabel.append(createElement("span","",`Choose ${roleName}`),select);
        const blank=createElement("option","",`Select a ${roleName}`);
        blank.value="";
        select.append(blank);
        for(const candidate of state[`${role}_options`]||[]){
          const option=createElement("option","",candidate.display_name);
          option.value=candidate.assignee_id;
          select.append(option);
        }
        select.value=[...select.options].some(option=>option.value===current?.assignee_id)
          ? current.assignee_id : "";

        const actions=createElement("div","contact-form-actions contact-form-wide");
        const save=createElement("button","primary-button compact-action","Save");
        save.type="submit";
        save.setAttribute("aria-label",`Save ${roleName} assignment`);
        const clear=createElement("button","secondary-button compact-action","Clear");
        clear.type="button";
        clear.setAttribute("aria-label",`Clear ${roleName} assignment`);
        const retryNotice=createElement("button","secondary-button compact-action","Retry email");
        retryNotice.type="button";
        retryNotice.setAttribute("aria-label",`Retry ${roleName} assignment email`);
        let noticeId=current?.notice_assignment_id||null;
        let delivering=false;
        actions.append(save,clear,retryNotice);
        slotStatus.classList.add("contact-form-wide");
        form.append(pickerLabel,actions,slotStatus);
        slot.append(form);

        function updateControls(){
          save.disabled=writing||!select.value||select.value===current?.assignee_id;
          clear.disabled=writing||!current;
          retryNotice.hidden=!noticeId||delivering;
          retryNotice.disabled=writing||delivering;
        }

        async function sendAssignmentNotice(id){
          try{
            const {data,error}=await client.functions.invoke("notification-delivery",{
              body:{action:"process_contact_assignment",assignment_id:id}
            });
            return error?null:data?.status;
          }catch{return null;}
        }

        async function showAssignmentNotice(id){
          noticeId=id;
          delivering=true;
          updateControls();
          portal.showStatus(slotStatus,"Assignment saved. Sending email…");
          const delivery=await sendAssignmentNotice(id);
          if(!active()||slotControls[role]?.update!==updateControls)return;
          delivering=false;
          if(delivery==="sent")noticeId=null;
          updateControls();
          if(delivery==="sent")portal.showStatus(slotStatus,"Assignment saved. Email sent.","success");
          else if(delivery==="processing")portal.showStatus(slotStatus,"Assignment saved. Email is processing.");
          else portal.showStatus(slotStatus,"Assignment saved. Email could not be sent.","error");
        }

        async function setAssignee(assigneeId){
          const previousId=current?.assignee_id||null;
          if(writing||!active()||assigneeId===previousId)return;
          writing=true;
          syncControls();
          portal.showStatus(slotStatus,"Saving assignment…");
          let saved;
          try{
            saved=await client.rpc("staff_set_contact_assignment",{
              p_contact_id:contactId,
              p_role:role,
              p_assignee_id:assigneeId,
              p_expected_assignee_id:previousId
            });
          }catch(error){saved={error};}
          if(!active()){
            if(saved.data?.notice_assignment_id&&portal.isStaffSessionCurrent(session)){
              void sendAssignmentNotice(saved.data.notice_assignment_id);
            }
            return;
          }
          writing=false;
          if(saved.error?.code==="40001"||saved.error?.code==="42501"){
            await loadContactAssignments("Assignment access or values changed. Review this contact and try again.");
            return;
          }
          if(saved.error||!saved.data){
            syncControls();
            portal.showStatus(slotStatus,"Assignment could not be saved. Try again.","error");
            return;
          }
          if(!saved.data.can_manage){
            if(saved.data.notice_assignment_id)void sendAssignmentNotice(saved.data.notice_assignment_id);
            await loadContactAssignments();
            return;
          }
          const focusInForm=form.contains(document.activeElement);
          renderSlot(saved.data);
          syncControls();
          if(focusInForm)el(`contact-assigned-${role}`)?.focus();
          portal.showStatus(slotStatus,assigneeId?"Assignment saved.":"Assignment cleared.","success");
          if(saved.data.notice_assignment_id){
            void slotControls[role].sendNotice(saved.data.notice_assignment_id);
          }
        }

        select.addEventListener("change",updateControls);
        form.addEventListener("submit",event=>{
          event.preventDefault();
          if(!save.disabled)void setAssignee(select.value);
        });
        clear.addEventListener("click",()=>{if(!clear.disabled)void setAssignee(null);});
        retryNotice.addEventListener("click",()=>{
          if(active()&&!retryNotice.disabled&&noticeId)void showAssignmentNotice(noticeId);
        });
        slotControls[role]={update:updateControls,sendNotice:showAssignmentNotice};
        updateControls();
      }
    }
  }

  document.addEventListener("ra:contact-opened",event=>{
    assignmentContactId=event.detail.contactId;
    void loadContactAssignments();
  });
  document.addEventListener("ra:contact-closed",closeContactAssignments);
  document.addEventListener("ra:staff-access-reset",closeContactAssignments);
  document.addEventListener("ra:staff-access-refreshing",clearAssignmentPanel);
  document.addEventListener("ra:staff-access-refreshed",()=>{if(assignmentContactId)void loadContactAssignments();});
  const drawerContent=el("contact-content");
  if(drawerContent){
    new MutationObserver(()=>{
      if(drawerContent.classList.contains("hidden"))closeContactAssignments();
    }).observe(drawerContent,{attributes:true,attributeFilter:["class"]});
  }

  document.addEventListener("ra:staff-access-reset",closeModal);
  el("people-add-button").addEventListener("click",openModal);
  el("people-source").addEventListener("change",syncReferralField);
  el("people-add-form").addEventListener("submit",createPerson);

  document.querySelectorAll("[data-people-close]").forEach((node)=>node.addEventListener("click",closeModal));

  document.addEventListener("keydown",(event)=>{
    if(event.key==="Escape"&&!el("people-modal").classList.contains("hidden"))closeModal();
  });

  // Full People Directory search and filtering are handled by portal-people-directory.js.
})();
