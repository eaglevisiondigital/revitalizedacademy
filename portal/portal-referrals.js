(() => {
  "use strict";

  const portal=window.RA_PORTAL;
  if(!portal)return;

  const client=portal.authClient;
  const el=(id)=>document.getElementById(id);

  let pipeline=[];
  let rewards=[];
  let metrics={};
  let pipelineVersion=0;

  function identify(target,marked){
    if(marked!==true)return;
    const badge=document.createElement("span");
    badge.className="referral-test-badge";
    badge.textContent="Test account";
    target.append(" ",badge);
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
      stat("Active Referral Profiles",metrics.active_ambassadors||0),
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
      identify(name,row.referred_is_test_account);
      const email=document.createElement("span");
      email.textContent=row.referred_email||row.referred_phone||"";
      referred.append(name,email);

      const copy=document.createElement("div");
      copy.className="referral-admin-copy";
      const referrer=document.createElement("strong");
      referrer.textContent="Referred by "+(row.referrer_name||row.referrer_email||"Unknown");
      identify(referrer,row.referrer_is_test_account);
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

  async function load(){
    const version=++pipelineVersion;
    if(!(portal.hasPermission?.("referrals.manage")??false)){
      el("referral-admin-panel").classList.add("hidden");
      return;
    }

    el("referral-admin-panel").classList.remove("hidden");

    const [pipelineResult,rewardResult,metricsResult]=await Promise.all([
      client.from("admin_referral_pipeline").select("*").order("first_touch_at",{ascending:false}),
      client.from("admin_referral_rewards").select("*").order("created_at",{ascending:false}),
      client.from("admin_referral_metrics").select("*").maybeSingle()
    ]);
    if(version!==pipelineVersion||!portal.hasPermission?.("referrals.manage"))return;

    const failed=[pipelineResult,rewardResult,metricsResult].find((r)=>r.error);
    if(failed?.error){
      el("referral-admin-list").textContent="Referral data could not be loaded. Refresh to try again.";
      el("referral-admin-metrics").replaceChildren();
      return;
    }

    pipeline=pipelineResult.data||[];
    rewards=rewardResult.data||[];
    metrics=metricsResult.data||{};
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


  function installAdvocateAssignment(){
    const panel=el("advocate-assignment");
    if(!panel||!portal.createAuthenticatedTaskGuard)return;
    const list=el("advocate-assignment-list");
    const availability=el("advocate-availability");
    const status=el("advocate-assignment-status");
    const refresh=el("advocate-assignment-refresh");
    const switchList=el("advocate-assignment-switch");
    const title=el("advocate-assignment-title");
    const description=el("advocate-assignment-description");
    const back=el("advocate-assignment-back");
    const more=el("advocate-assignment-more");
    const dialog=el("advocate-assignment-dialog");
    const question=el("advocate-assignment-question");
    const verify=el("advocate-verify");
    const verification=el("advocate-verification");
    const factor=verification.elements.namedItem("factor");
    const code=verification.elements.namedItem("code");
    const search=el("advocate-search");
    const term=search.elements.namedItem("term");
    const tasks=portal.createAuthenticatedTaskGuard();
    const dateOptions={
      month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"
    };
    const date=new Intl.DateTimeFormat("en-US",dateOptions);
    const historyDate=new Intl.DateTimeFormat("en-US",{...dateOptions,second:"2-digit"});
    let pages=[null],next=null,selection=null,busy=false;
    let controller=null,challengeTask=null,query="",assigned=false;
    let workspace=document.body.dataset.raWorkspace;
    let waitingForPermissions=false;

    function allowed(){
      return !waitingForPermissions&&workspace==="people"&&portal.captureStaffSession()&&
        ["owner","admin"].includes(portal.currentStaffRole?.())&&
        ["referrals.manage","crm.view","crm.manage"].every(key=>portal.hasPermission?.(key));
    }

    function node(tag,text,className){
      const item=document.createElement(tag);
      if(text)item.textContent=text;
      if(className)item.className=className;
      return item;
    }

    function when(value,formatter=date){
      const instant=new Date(value);
      return value&&Number.isFinite(instant.getTime())?formatter.format(instant):"";
    }

    function details(row){
      const box=node("div",null,"advocate-assignment-evidence");
      const source=[row.referral_source,row.sales_rep_name,row.referral_source_other].filter(Boolean).join(" · ");
      if(row.first_source)box.append(node("span","How added · "+portal.titleCase(row.first_source)));
      box.append(node("span","Source on file · "+(source||"Not recorded")));
      if(!row.evidence.length)box.append(node("strong","Referral · Not recorded"));
      for(const entry of row.evidence){
        const label=entry.kind==="touch"?"Link visit":"Referral";
        const surface=entry.surface==="vitality-roadmap"?"Vitality Roadmap":
          entry.surface==="health-hope-live"?"Health & Hope Live":entry.surface;
        const name=node("strong",label+" · "+(entry.advocate_name||"Advocate not recorded"));
        identify(name,entry.is_test_account);
        box.append(name);
        const info=[surface,when(entry.occurred_at)].filter(Boolean).join(" · ");
        if(info)box.append(node("span",info));
        if(entry.touch_id)box.append(node("span","Touch ID "+entry.touch_id));
        if(entry.kind==="referral"&&entry.referral_status){
          box.append(node("span","Referral status · "+portal.titleCase(entry.referral_status)));
        }
        if(entry.referral_code)box.append(node("span","Recorded referral code "+entry.referral_code));
      }
      return box;
    }

    function assignmentReceipt(entry){
      const first=entry.action==="affiliate_lead_assigned";
      if(!first&&entry.action!=="affiliate_lead_reassigned")throw Error("Unexpected assignment action");
      const receipt=node("li");
      const fields=node("dl");
      function field(label){
        const pair=node("div");
        const value=node("dd");
        pair.append(node("dt",label),value);
        fields.append(pair);
        return value;
      }
      const recorded=value=>typeof value==="string"&&value.trim()||"Not recorded";
      field(first?"Assigned by":"Reassigned by").textContent=recorded(entry.assigned_by_name);
      field("From").textContent=first?"Unassigned":recorded(entry.previous_advocate_name);
      field("To").textContent=recorded(entry.advocate_name);
      const stamp=typeof entry.assigned_at==="string"&&when(entry.assigned_at,historyDate);
      if(stamp){
        const time=node("time",stamp);
        time.dateTime=entry.assigned_at;
        field("When").append(time);
      }else field("When").textContent="Not recorded";
      receipt.append(fields);
      return receipt;
    }

    function assignmentHistory(row,name,task){
      const box=node("div",null,"advocate-history");
      const button=node("button","Assignment history");
      const history=node("div",null,"advocate-assignment-history");
      history.id="advocate-history-"+row.contact_id;
      history.hidden=true;
      history.setAttribute("aria-live","polite");
      button.type="button";
      button.dataset.advocateHistory="";
      button.setAttribute("aria-label","Assignment history for "+name);
      button.setAttribute("aria-expanded","false");
      button.setAttribute("aria-controls",history.id);
      box.append(button,history);

      // Share the list's session and lifetime without invalidating other rows.
      let pending=false;
      function current(){
        if(busy||!list.contains(button))return false;
        if(tasks.current(task)&&allowed())return true;
        reset();
        return false;
      }
      button.addEventListener("click",async()=>{
        if(!current())return;
        history.hidden=!history.hidden;
        button.setAttribute("aria-expanded",String(!history.hidden));
        if(history.hidden)return history.replaceChildren();
        history.textContent="Loading assignment history…";
        if(pending)return;
        pending=true;
        try{
          const {data,error}=await client.rpc("staff_get_affiliate_assignment_history",{p_contact_id:row.contact_id});
          if(!current())return;
          if(error)throw error;
          if(history.hidden)return;
          if(!Array.isArray(data))throw Error("Unexpected assignment history");
          if(!data.length){
            history.textContent="No assignment history is recorded.";
            return;
          }
          const receipts=node("ol");
          receipts.setAttribute("aria-label","Assignments, newest first");
          receipts.append(...data.map(assignmentReceipt));
          history.replaceChildren(receipts);
        }catch(error){
          if(!current())return;
          if(error?.code==="P0002")return load("This assignment is no longer available.");
          if(error?.code==="42501"){
            tasks.cancel();
            dismiss();
            list.replaceChildren();
            availability.replaceChildren();
            search.hidden=more.hidden=back.hidden=true;
            if(!verificationRequired(error))status.textContent="You do not have permission to view assignments.";
            status.focus();
            return;
          }
          if(!history.hidden)history.textContent="Could not load assignment history. Close and reopen it to try again.";
        }finally{
          pending=false;
        }
      });
      return box;
    }

    function dismiss(){
      selection=null;
      if(dialog.open)dialog.close();
      question.textContent="";
    }

    function setBusy(value){
      busy=value;
      list.inert=value;
      search.inert=verification.inert=value;
      list.setAttribute("aria-busy",String(value));
      switchList.disabled=verify.disabled=refresh.disabled=more.disabled=back.disabled=value;
    }

    function clearVerification(){
      controller?.cancel();
      controller=challengeTask=null;
      code.value="";
      factor.replaceChildren();
      verify.hidden=verification.hidden=true;
    }

    function verificationRequired(error){
      if(error?.code!=="42501"||error.hint!=="office_assignment_mfa_required")return false;
      clearVerification();
      search.hidden=true;
      verify.hidden=false;
      status.textContent="Verify your identity with your authenticator app to view and assign leads.";
      return true;
    }

    function retryVerification(message){
      clearVerification();
      verify.hidden=false;
      status.textContent=message;
      verify.focus();
    }

    async function startVerification(){
      if(busy||verify.hidden||!allowed())return;
      const task=tasks.begin();
      if(!task)return reset();
      challengeTask=task;
      setBusy(true);
      try{
        controller=window.RA_MFA.controller({portal});
        const view=await controller.inspect();
        if(!tasks.current(task)||!allowed())return;
        if(view.assurance==="aal2")return load();
        if(view.phase!=="existing"||!view.verified.length)throw Error("Authenticator unavailable");
        for(const choice of view.verified)factor.add(new Option(choice.label,String(choice.index)));
        verify.hidden=true;
        verification.hidden=false;
        status.textContent="Enter the code from your authenticator app.";
      }catch{
        if(tasks.current(task)&&allowed())retryVerification("Could not open your authenticator. Check your account settings and try again.");
      }finally{
        if(tasks.current(task)){
          setBusy(false);
          if(!verification.hidden)code.focus();
        }
      }
    }

    async function verifyIdentity(event){
      event.preventDefault();
      if(busy||verification.hidden)return;
      const task=challengeTask;
      if(!task||!tasks.current(task)||!allowed())return reset();
      const entered=code.value;
      code.value="";
      if(!/^\d{6}$/.test(entered))return;
      setBusy(true);
      status.textContent="Verifying your code…";
      try{
        // Both portal builds support verify on an inspected, existing factor.
        const result=await controller.verify(Number(factor.value),entered);
        if(!tasks.current(task)||!allowed())return;
        if(!result.verified||result.assurance!=="aal2")throw Error("Unconfirmed verification");
        // Only retry the read. A save always needs a fresh staff confirmation.
        return load();
      }catch{
        if(tasks.current(task)&&allowed())retryVerification("Could not verify your code. Try again with a fresh code.");
      }finally{
        if(tasks.current(task))setBusy(false);
      }
    }

    function reset(){
      tasks.cancel();
      clearVerification();
      search.hidden=true;
      term.value=query="";
      assigned=false;
      dismiss();
      setBusy(false);
      panel.hidden=true;
      list.replaceChildren();
      availability.replaceChildren();
      status.textContent="";
      pages=[null];
      next=null;
      back.hidden=more.hidden=true;
    }

    function profileLabel(profile){
      return [profile.display_name,profile.referral_code].filter(Boolean).join(" · ");
    }

    function availabilityLabel(profile){
      const reason={
        no_account:"No linked account",no_membership:"No Office membership",
        mismatch:"Account links need review",revoked:"Office access revoked",
        suspended:"Office access suspended",pending:"Office access pending",
        access_incomplete:"Office access incomplete"
      }[profile.reason];
      return profileLabel(profile)+" · "+(reason||"Unavailable");
    }

    function showAvailability(eligible,unavailable,testProfiles){
      const count=unavailable.length;
      const summary=node("strong",eligible+" of "+(eligible+count)+" active referral profiles can receive leads.");
      const explanation=node("p","Recording a referral by hand does not create an advocate profile or grant Office access.");
      availability.replaceChildren(summary,explanation);
      if(count){
        // Native phone pickers can clip or omit disabled options.
        const details=node("details");
        const reasons=node("ul");
        for(const profile of unavailable)reasons.append(node("li",availabilityLabel(profile)));
        details.append(node("summary","Why some profiles are unavailable ("+count+")"),reasons);
        availability.append(details);
      }
      if(testProfiles.length){
        // Keep test profiles visible outside the assignment control and its totals.
        const group=node("details");
        group.open=true;
        const profiles=node("ul");
        for(const profile of testProfiles){
          const row=node("li",profileLabel(profile));
          identify(row,true);
          profiles.append(row);
        }
        group.append(node("summary","Test accounts excluded from the picker and totals"),profiles);
        availability.append(group);
      }
    }

    function renderLead(row,advocates,unavailable,task){
      const item=node("li");
      item.dataset.contactId=row.contact_id;
      const name=[row.first_name,row.last_name].filter(Boolean).join(" ")||row.email||"Unnamed lead";
      const person=node("div",null,"advocate-assignment-person");
      const label=node("strong",name);
      identify(label,row.is_test_account);
      person.append(label);
      if(row.email&&row.email!==name)person.append(node("span",row.email));
      const context=[row.lifecycle_stage&&portal.titleCase(row.lifecycle_stage),when(row.created_at)].filter(Boolean);
      if(row.assessment_status)context.push(row.assessment_status==="completed"?"Assessment completed":"Assessment started");
      person.append(node("span",context.join(" · ")));
      const prior=row.current_assignment;
      if(prior){
        const owner=node("strong","Current advocate · "+prior.advocate_name);
        identify(owner,prior.is_test_account);
        person.append(owner);
        person.append(node("span",[prior.assigned_by_name,when(prior.assigned_at)].filter(Boolean).join(" · ")));
      }
      item.append(person,details(row));

      const choices=advocates.filter(a=>a.user_id!==prior?.affiliate_user_id);
      if(row.blocked_reason||(!choices.length&&!unavailable.length)){
        item.append(node("p",row.blocked_reason||(prior?"No other advocates are available.":"No advocates are available.")));
        if(prior)item.append(assignmentHistory(row,name,task));
        return item;
      }
      const controls=node("div",null,"advocate-assignment-choice");
      const select=node("select");
      select.dataset.advocateSelect="";
      select.setAttribute("aria-label","Choose an advocate for "+name);
      select.add(new Option("Choose an advocate",""));
      for(const advocate of choices){
        select.add(new Option(profileLabel(advocate)||advocate.user_id,advocate.user_id));
      }
      if(unavailable.length){
        const group=node("optgroup");
        group.label="Unavailable";
        for(const profile of unavailable){
          const option=new Option(availabilityLabel(profile),"");
          option.disabled=true;
          group.append(option);
        }
        select.append(group);
      }
      const review=node("button",prior?"Change advocate":"Assign advocate","secondary-button compact");
      review.type="button";
      review.dataset.advocateReview="";
      review.disabled=true;
      select.addEventListener("change",()=>{review.disabled=!select.value;});
      review.addEventListener("click",()=>{
        if(busy||selection||!list.contains(item)||!allowed())return;
        if(!tasks.current(task))return reset();
        const advocate=choices.find(a=>a.user_id===select.value);
        if(!advocate)return;
        const lead=row.email&&row.email!==name?name+" ("+row.email+")":name;
        const destination=select.selectedOptions[0].text;
        question.textContent=prior?"Change the advocate for "+lead+" from "+prior.advocate_name+" to "+destination+"?":
          "Assign "+lead+" to "+destination+"?";
        el("advocate-assignment-impact").textContent=prior?
          "The previous advocate will lose Office access to this lead. The new advocate will gain access. The recorded referral stays the same.":
          "This gives the advocate access to this lead in their Office. It does not change the recorded referral.";
        dialog.querySelector("[data-advocate-confirm]").textContent=prior?"Confirm change":"Confirm assignment";
        selection={row,advocate,lead,item,task};
        dialog.showModal();
      });
      controls.append(select,review);
      item.append(controls);
      if(prior)item.append(assignmentHistory(row,name,task));
      return item;
    }

    async function load(message=""){
      if(!allowed())return reset();
      const task=tasks.begin();
      if(!task)return reset();
      dismiss();
      clearVerification();
      panel.hidden=false;
      title.textContent=assigned?"Staff assignments":"Leads without an advocate";
      description.textContent=assigned?"Find a lead to review assignment history or change their advocate.":
        "Review the referral details and choose who should see each lead in their Office.";
      switchList.textContent=assigned?"View unassigned leads":"View staff assignments";
      setBusy(true);
      status.textContent=message||"Loading leads…";
      list.replaceChildren();
      availability.replaceChildren();
      back.hidden=more.hidden=true;
      const cursor=pages.at(-1);
      try{
        const {data,error}=await client.rpc("staff_list_assignable_affiliate_leads",{
          p_after:cursor,p_limit:25,p_search:query,p_assigned:assigned
        });
        if(!tasks.current(task)||!allowed())return;
        if(error)throw error;
        if(data.items.some(row=>assigned?
          !row.current_assignment?.affiliate_user_id||!row.current_assignment.revision:row.current_assignment)){
          throw Error("Unexpected lead list");
        }
        if(!data.items.length&&pages.length>1){
          pages.pop();
          return load(message);
        }
        search.hidden=false;
        term.value=query;
        const advocates=data.advocates.filter(a=>a.is_test_account!==true);
        const unavailable=(data.unavailable_advocates||[]).filter(a=>a.is_test_account!==true);
        if(data.unavailable_advocates||data.test_advocates)showAvailability(advocates.length,unavailable,data.test_advocates||[]);
        list.replaceChildren(...data.items.map(row=>renderLead(row,advocates,unavailable,task)));
        list.scrollTop=0;
        next=data.next_cursor;
        more.hidden=!next;
        back.hidden=pages.length<=1;
        status.textContent=message;
        if(!data.items.length)list.append(node("li",query?"No leads match your search.":
          assigned?"There are no staff assignments.":"No leads are waiting for an advocate."));
      }catch(error){
        if(!tasks.current(task)||!allowed())return;
        if(verificationRequired(error))return;
        if(error?.code==="42501")search.hidden=true;
        const reason=error?.code==="42501"?"You do not have permission to assign advocates.":
          "Could not load leads. Refresh the list to try again.";
        status.textContent=[message,reason].filter(Boolean).join(" ");
      }finally{
        if(tasks.current(task))setBusy(false);
      }
    }

    async function confirm(){
      if(!allowed())return reset();
      if(busy||!selection||!dialog.open||!list.contains(selection.item))return;
      if(!tasks.current(selection.task))return reset();
      const task=tasks.begin();
      if(!task)return reset();
      const {row,advocate,lead}=selection;
      dismiss();
      setBusy(true);
      status.textContent="Saving assignment…";
      status.focus();
      try{
        const prior=row.current_assignment;
        const args={p_contact_id:row.contact_id,p_affiliate_user_id:advocate.user_id};
        if(prior){
          args.p_previous_affiliate_user_id=prior.affiliate_user_id;
          args.p_expected_revision=prior.revision;
        }
        const {data,error}=await client.rpc(prior?"staff_reassign_existing_affiliate_contact":"staff_assign_existing_affiliate_contact",args);
        if(!tasks.current(task)||!allowed())return;
        if(error)throw error;
        if(data.contact_id!==row.contact_id||data.affiliate_user_id!==advocate.user_id||
          (prior&&data.previous_affiliate_user_id!==prior.affiliate_user_id)||
          !data.assigned_by||!when(data.assigned_at))throw Error("Incomplete assignment receipt");
        const actor=data.assigned_by_name||data.assigned_by;
        const name=data.advocate_name||advocate.display_name||advocate.user_id;
        const action=prior?" changed the advocate for "+lead+" from "+data.previous_advocate_name:" assigned "+lead;
        await load(actor+action+" to "+name+" on "+when(data.assigned_at)+".");
      }catch(error){
        if(!tasks.current(task)||!allowed())return;
        const messages={
          "42501":"You do not have permission to assign advocates.",
          "P0002":"This lead is no longer available.",
          "40001":"This assignment has changed or needs review.",
          "22023":"This advocate is no longer eligible."
        };
        list.replaceChildren();
        availability.replaceChildren();
        back.hidden=more.hidden=true;
        if(verificationRequired(error))return;
        if(error?.code==="42501")search.hidden=true;
        const message=messages[error?.code];
        if(message&&error.code!=="42501")return load(message);
        status.textContent=message||"Could not confirm the assignment. Refresh the list before trying again.";
      }finally{
        if(tasks.current(task))setBusy(false);
      }
    }

    function sync(){
      if(!allowed())reset();
      else if(panel.hidden)void load();
    }
    dialog.querySelector("[data-advocate-cancel]").addEventListener("click",dismiss);
    dialog.addEventListener("cancel",dismiss);
    dialog.querySelector("[data-advocate-confirm]").addEventListener("click",confirm);
    verify.addEventListener("click",startVerification);
    verification.addEventListener("submit",verifyIdentity);
    verification.querySelector('[type="button"]').addEventListener("click",()=>{
      if(!busy)retryVerification("Verification canceled. Verify your identity to load leads.");
    });
    function find(value){
      if(busy||search.hidden)return;
      query=value.trim();
      pages=[null];
      void load();
    }
    search.addEventListener("submit",event=>{event.preventDefault();find(term.value);});
    search.querySelector('[type="button"]').addEventListener("click",()=>find(""));
    switchList.addEventListener("click",()=>{
      if(busy||!allowed())return;
      assigned=!assigned;
      pages=[null];
      void load();
    });
    refresh.addEventListener("click",()=>{if(!busy){pages=[null];void load();}});
    document.addEventListener("ra:test-account-changed",()=>{
      // Reload from the authenticated source, including any choice under review.
      if(allowed())void load();
      else reset();
    });
    more.addEventListener("click",()=>{
      if(!busy&&next){pages.push(next);void load();status.focus();}
    });
    back.addEventListener("click",()=>{
      if(!busy&&pages.length>1){pages.pop();void load();status.focus();}
    });
    for(const event of ["ra:staff-access-reset","ra:staff-access-refreshing","ra:staff-access-unavailable"]){
      document.addEventListener(event,reset);
    }
    // Token renewal dispatches permissions-refresh immediately after access-refreshed.
    // Wait for fresh permissions before rendering and avoid issuing two reads.
    document.addEventListener("ra:staff-access-refreshed",()=>queueMicrotask(sync));
    document.addEventListener("ra:permissions-refresh",()=>{waitingForPermissions=true;reset();});
    document.addEventListener("ra:permissions-loaded",()=>{waitingForPermissions=false;sync();});
    document.addEventListener("ra:workspace-changed",event=>{
      workspace=event.detail?.workspace;
      sync();
    });
    sync();
  }

  installAdvocateAssignment();

  el("referral-admin-new-program").addEventListener("click",openProgram);
  el("referral-program-form").addEventListener("submit",publishProgram);
  document.querySelectorAll("[data-referral-program-close]").forEach((node)=>node.addEventListener("click",closeModal));

  document.addEventListener("ra:permissions-loaded",load);
  document.addEventListener("ra:dashboard-loaded",load);
  document.addEventListener("ra:test-account-changed",()=>{
    el("referral-admin-list").replaceChildren();
    el("referral-admin-metrics").replaceChildren();
    void load();
  });
  window.setTimeout(load,1150);

  document.addEventListener("keydown",(event)=>{
    if(event.key==="Escape"&&!el("referral-program-modal").classList.contains("hidden"))closeModal();
  });
})();
