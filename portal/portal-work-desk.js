(() => {
  "use strict";

  const portal = window.RA_PORTAL;
  if (!portal) return;

  const client = portal.authClient;
  const queueTasks=portal.createAuthenticatedTaskGuard();
  const el = (id) => document.getElementById(id);

  let mode = "mine";
  let rows = [];
  const choices = portal.createAuthenticatedTaskGuard();
  const canManage = () => portal.hasPermission?.("crm.manage") === true;
  const status = (message,type="") => portal.showStatus(el("work-status"),message,type);

  function currentUserId() {
    return portal.currentUserId();
  }

  function personName(row) {
    if (!row.contact_id && row.task_type==="desk") return row.assigned_name || (row.assigned_to ? "Staff task" : "General work");
    return [row.first_name, row.last_name].filter(Boolean).join(" ").trim() || row.email || "Unnamed contact";
  }

  function dueLabel(row) {
    if (row.status==="completed") return row.completed_at ? portal.formatDate(row.completed_at,true) : "Completion date unavailable";
    if (!row.due_at) return "No due date";
    const prefix = row.overdue ? "Overdue · " : row.due_bucket === "today" ? "Today · " : "";
    return prefix + portal.formatDate(row.due_at, true);
  }

  function workRows() {
    if (mode === "history") return rows.filter(row=>row.status==="completed");
    let filtered = rows.filter(row=>row.status==="open");

    if (mode === "mine") {
      filtered = filtered.filter((row) => row.assigned_to === currentUserId());
    }

    const category = el("work-category-filter").value;
    const due = el("work-due-filter").value;

    if (category) filtered = filtered.filter((row) => row.work_category === category);
    if (due) filtered = filtered.filter((row) => row.due_bucket === due);

    return filtered;
  }

  function statCard(label, value, className = "") {
    const card = document.createElement("div");
    card.className = "work-stat" + (className ? " " + className : "");
    const name = document.createElement("span");
    name.textContent = label;
    const count = document.createElement("strong");
    count.textContent = String(value);
    card.append(name, count);
    return card;
  }

  function renderStats() {
    const source = rows.filter(row=>row.status==="open"&&(mode!=="mine"||row.assigned_to===currentUserId()));
    const stats = el("work-desk-stats");
    stats.replaceChildren(
      statCard("Open", source.length),
      statCard("Overdue", source.filter((row) => row.overdue).length, "overdue"),
      statCard("Due Today", source.filter((row) => row.due_bucket === "today").length, "today"),
      statCard("Reports", source.filter((row) => row.work_category === "Report Review").length),
      statCard("Check-Ins", source.filter((row) => row.work_category === "Check-In Review").length),
      statCard("Coaching", source.filter((row) => row.work_category === "Coaching").length),
      statCard("Scheduling", source.filter((row) => row.work_category === "Scheduling").length)
    );
  }

  function render() {
    const history=mode==="history";
    el("work-desk-stats").hidden=history;
    el("work-category-filter").closest("label").hidden=history;
    el("work-due-filter").closest("label").hidden=history;
    el("work-create").hidden=!canManage();
    if(!history)renderStats();

    const list = el("work-desk-list");
    list.replaceChildren();

    const filtered = workRows();

    if (!filtered.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = mode === "mine"
        ? "Nothing is currently assigned to you in this view."
        : history ? "No completed tasks yet." : "No open work matches these filters.";
      list.append(empty);
      return;
    }

    filtered.forEach((row) => {
      const item = document.createElement("article");
      item.className = "work-item" + (row.overdue ? " overdue" : "");

      const person = document.createElement("div");
      person.className = "work-person";
      const personStrong = document.createElement("strong");
      personStrong.textContent = personName(row);
      const personMeta = document.createElement("span");
      personMeta.textContent = row.contact_id ? row.email || row.phone || portal.titleCase(row.lifecycle_stage)
        : row.assigned_to ? "Coach or staff" : "No person attached";
      person.append(personStrong, personMeta);

      if (!history && row.contact_id && !row.assigned_to && row.task_type!=="desk_client") {
        const unassigned = document.createElement("em");
        unassigned.className = "work-unassigned";
        unassigned.textContent = "Unassigned";
        person.append(unassigned);
      }

      const task = document.createElement("div");
      task.className = "work-task";
      const taskStrong = document.createElement("strong");
      taskStrong.textContent = row.title;
      const taskMeta = document.createElement("span");
      taskMeta.textContent = row.journey_step_name || row.journey_name || (row.task_type==="desk_client" ? "Client task" : row.task_type==="desk" ? "Team task" : "General follow-up");
      task.append(taskStrong, taskMeta);

      const meta = document.createElement("div");
      meta.className = "work-meta";
      const category = document.createElement("span");
      category.className = "work-category";
      category.textContent = row.work_category || "Follow-Up";
      const assignee = document.createElement("span");
      assignee.textContent = history ? "Completed by " + (row.completed_by_name || "unknown · legacy record")
        : row.task_type==="desk_client" ? "Assigned to client"
        : row.assigned_name ? "Assigned to " + row.assigned_name : "Unassigned";
      meta.append(category, assignee);

      const due = document.createElement("div");
      due.className = "work-due" + (row.overdue ? " overdue" : "");
      const dueStrong = document.createElement("strong");
      dueStrong.textContent = dueLabel(row);
      const dueMeta = document.createElement("span");
      dueMeta.textContent = portal.titleCase(row.priority || "normal") + " priority";
      due.append(dueStrong, dueMeta);

      const actions = document.createElement("div");
      actions.className = "work-actions";

      if (!history && canManage() && row.task_type!=="desk_client" && row.assigned_to !== currentUserId()) {
        const take = document.createElement("button");
        take.type = "button";
        take.className = "take";
        take.textContent = "Take It";
        take.addEventListener("click", () => takeWork(row));
        actions.append(take);
      }

      const open = document.createElement("button");
      open.type = "button";
      open.textContent = "Open Contact";
      open.addEventListener("click", () => portal.openContact(row.contact_id));

      const complete = document.createElement("button");
      complete.type = "button";
      complete.className = "primary";
      complete.textContent = "Complete";
      complete.addEventListener("click", () => completeWork(row));

      if(row.contact_id)actions.append(open);
      if(!history&&canManage())actions.append(complete);
      item.append(person, task, meta, due, actions);
      list.append(item);
    });
  }

  async function allPages(makeQuery,valid) {
    const result=[];
    for(let start=0; ;start+=250){
      const {data,error}=await makeQuery().range(start,start+249);
      if(!valid())return null;
      if(error)throw error;
      result.push(...data);
      if(data.length<250)return result;
    }
  }

  async function load() {
    const task=queueTasks.begin();
    const current=()=>queueTasks.current(task)&&portal.hasPermission?.("crm.view")===true;
    if(!current())return;
    const list = el("work-desk-list");
    if (!rows.length)list.innerHTML='<div class="empty-state">Loading work queue…</div>';
    try{
      const history=mode==="history";
      const result=await allPages(()=>{
        let query=client.from("admin_work_desk").select("*").eq("status",history?"completed":"open");
        if(history)query=query.order("completed_at",{ascending:false,nullsFirst:false});
        else query=query.order("overdue",{ascending:false}).order("due_at",{ascending:true,nullsFirst:false});
        return query.order("created_at",{ascending:false}).order("task_id");
      },current);
      if(!current())return;
      rows=result;
      render();
    }catch(error){
      if(!current())return;
      rows=[];
      list.textContent="The work queue could not be loaded. "+error.message;
    }
  }

  function toggleCreate(show) {
    const form=el("work-create-form");
    el("work-create").setAttribute("aria-expanded",String(show));
    form.hidden=!show;
    form.reset();
    el("work-save").disabled=false;
    void loadChoices();
    if(show)el("work-new-title").focus();
  }

  async function loadChoices(){
    const task=choices.begin();
    const type=el("work-new-type").value;
    const field=el("work-new-target-field");
    const target=el("work-new-target");
    field.hidden=type==="general";
    target.disabled=field.hidden;
    target.replaceChildren();
    el("work-new-hint").textContent=type==="client"?"Clients with full member access can see and complete this task in Messages.":
      type==="staff"?"This task appears in the selected team member’s My Work list.":"Anyone on your team can pick up this task in Team Work.";
    if(field.hidden||!task)return;
    el("work-target-label").textContent=type==="client"?"Client":"Coach or staff member";
    target.append(new Option(type==="client"?"Choose a client":"Choose a team member",""));
    if(type==="staff"){
      for(const staff of portal.staffDirectory()){
        target.append(new Option((staff.display_name||"Staff")+" · "+portal.titleCase(staff.role),staff.user_id));
      }
      return;
    }
    const current=()=>choices.current(task)&&type===el("work-new-type").value&&canManage();
    try{
      const clients=await allPages(()=>client.from("work_desk_clients").select("*")
        .order("last_name").order("first_name").order("id"),current);
      if(!current())return;
      for(const row of clients)target.append(new Option([personName(row),row.email].filter(Boolean).join(" · "),row.id));
      if(!clients.length)status("No active clients in your directory.");
    }catch{
      if(current())status("The client list could not be loaded. Reopen Create Task to try again.","error");
    }
  }

  async function createTask(event){
    event.preventDefault();
    const session=portal.captureStaffSession();
    const submit=el("work-save");
    if(!portal.isStaffSessionCurrent(session)||submit.disabled||!canManage())return;
    const type=el("work-new-type").value;
    const target=el("work-new-target").value;
    const title=el("work-new-title").value.trim();
    const due=el("work-new-due").value;
    if(!title)return status("Enter a task title.","error");
    if(type!=="general"&&!target)return status("Choose a recipient.","error");
    const task={
      title, task_type:type==="client"?"desk_client":"desk",
      contact_id:type==="client"?target:null,
      assigned_to:type==="staff"?target:null,
      created_by:session.userId,priority:el("work-new-priority").value,
      due_at:due?new Date(due).toISOString():null
    };
    submit.disabled=true;
    const {data,error}=await client.from("follow_up_tasks").insert(task).select("id").single();
    if(!portal.isStaffSessionCurrent(session))return;
    submit.disabled=false;
    if(error)return status("Task could not be saved. "+error.message,"error");
    if(task.contact_id)await portal.logActivity(task.contact_id,"task_created","Client task created",title,{task_id:data.id});
    if(!portal.isStaffSessionCurrent(session))return;
    toggleCreate(false);
    el("work-category-filter").value="";
    el("work-due-filter").value="";
    mode=task.assigned_to===session.userId?"mine":"team";
    rows=[];
    updateTabs();
    status("Task created. "+title,"success");
    await load();
  }

  async function syncOwnership(row, userId) {
    const updates = [
      client.from("follow_up_tasks").update({ assigned_to: userId }).eq("id", row.task_id)
    ];

    if (row.journey_step_id) {
      updates.push(
        client.from("contact_journey_steps")
          .update({ assigned_to: userId, updated_at: new Date().toISOString() })
          .eq("id", row.journey_step_id)
      );
    }

    if (row.journey_id) {
      updates.push(
        client.from("contact_journeys")
          .update({ assigned_to: userId, updated_at: new Date().toISOString() })
          .eq("id", row.journey_id)
      );
    }

    if(row.contact_id)updates.push(
      client.from("contacts")
        .update({ assigned_to: userId, updated_at: new Date().toISOString() })
        .eq("id", row.contact_id)
    );

    const results = await Promise.all(updates);
    const failed = results.find((result) => result.error);
    if (failed?.error) throw failed.error;
  }

  async function takeWork(row) {
    const userId = currentUserId();
    if (!userId) return;

    try {
      await syncOwnership(row, userId);
      if(row.contact_id)await portal.logActivity(
        row.contact_id,
        "work_assigned",
        "Work assigned",
        row.title,
        { task_id: row.task_id, assigned_to: userId, journey_id: row.journey_id || null }
      );
      mode = "mine";
      updateTabs();
      await Promise.all([load(), portal.loadDashboard()]);
    } catch (error) {
      window.alert("Could not assign this work: " + (error.message || error));
    }
  }

  async function completeWork(row) {
    const session=portal.captureStaffSession();
    if(!portal.isStaffSessionCurrent(session)||!canManage())return;
    const {data,error}=await client.from("follow_up_tasks")
      .update({status:"completed"}).eq("id",row.task_id).eq("status","open").select("id").maybeSingle();
    if(!portal.isStaffSessionCurrent(session))return;
    if(error||!data){
      status(error?"Could not complete this task. "+error.message:"This task is no longer open.","error");
      await load();
      return;
    }
    status("Completed. "+row.title+" · View in Task History.","success");
    if(row.contact_id)await portal.logActivity(
      row.contact_id,
      "task_completed",
      "Task completed",
      row.title,
      { task_id: row.task_id, journey_id: row.journey_id || null }
    );

    await Promise.all([load(), portal.loadDashboard()]);
  }

  function updateTabs() {
    for(const key of ["mine","team","history"]){
      const tab=el("work-tab-"+key);
      tab.classList.toggle("active",key===mode);
      tab.setAttribute("aria-selected",String(key===mode));
    }
    render();
  }

  for(const key of ["mine","team","history"]){
    el("work-tab-"+key).addEventListener("click",()=>{
      if((key==="history")!==(mode==="history"))rows=[];
      mode=key;
      updateTabs();
      status("");
      void load();
    });
  }
  el("work-create").addEventListener("click",()=>{
    status("");
    toggleCreate(el("work-create-form").hidden);
  });
  el("work-cancel").addEventListener("click",()=>{toggleCreate(false);status("");el("work-create").focus();});
  el("work-new-type").addEventListener("change",loadChoices);
  el("work-create-form").addEventListener("submit",createTask);

  el("work-category-filter").addEventListener("change", render);
  el("work-due-filter").addEventListener("change", render);
  el("work-refresh").addEventListener("click", load);

  document.addEventListener("ra:staff-access-reset",()=>{queueTasks.cancel();choices.cancel();window.clearTimeout(startupTimer);rows=[];toggleCreate(false);status("");el("work-desk-list").replaceChildren();el("work-desk-stats").replaceChildren();});
  document.addEventListener("ra:dashboard-loaded", load);
  document.addEventListener("ra:permissions-loaded", load);

  document.addEventListener("ra:contact-closed", load);

  const startupTimer=window.setTimeout(() => {
    if (!document.getElementById("portal-view")?.classList.contains("hidden")) load();
  }, 650);
})();