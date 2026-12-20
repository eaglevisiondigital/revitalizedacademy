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
  const assignments = portal.createAuthenticatedTaskGuard();
  const canManage = () => portal.hasPermission?.("crm.view") === true && portal.hasPermission("crm.manage") === true;
  const status = (message,type="") => portal.showStatus(el("work-status"),message,type);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const weekdays = Object.fromEntries(Array.from(el("work-new-weekday").options, day => [day.value, day.textContent]));

  const deskCommand = (command, args) => deskRequest(client.rpc(command, args));

  // Bound both the auth wait and the HTTP request. Never replay a timed-out write.
  async function deskRequest(request) {
    const controller = new AbortController();
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = window.setTimeout(() => {
        controller.abort();
        reject(new Error("Task confirmation timed out"));
      }, 15000);
    });
    try {
      return await Promise.race([request.abortSignal?.(controller.signal) ?? request, timeout]);
    } finally {
      window.clearTimeout(timer);
    }
  }

  function weeklyLabel(row) {
    return "Weekly on " + weekdays[row.recurrence_weekday] + " · " + row.recurrence_timezone;
  }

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

  const personFilter = el("work-person-filter");

  function updatePeople() {
    const selected = personFilter.value;
    // Advocate invitations create staff identities. Use their unique assignment IDs,
    // even when a staff member and an advocate share a display name.
    const people = new Map(portal.staffDirectory().map(person => [person.user_id, person.display_name || "Staff member"]));
    for (const row of rows) {
      if (row.assigned_to && row.assigned_name && row.task_type !== "desk_client") {
        people.set(row.assigned_to, row.assigned_name);
      }
    }
    personFilter.replaceChildren(new Option("Everyone", ""), new Option("Unassigned", "unassigned"));
    for (const [id, name] of [...people].sort((a,b) => a[1].localeCompare(b[1]))) {
      personFilter.append(new Option(name, id));
    }
    personFilter.value = people.has(selected) || selected === "unassigned" ? selected : "";
  }

  function openRows() {
    const person = personFilter.value;
    return rows.filter(row => {
      if (row.status !== "open") return false;
      if (mode === "mine") return row.assigned_to === currentUserId();
      if (!person) return true;
      if (person === "unassigned") return !row.assigned_to && row.task_type !== "desk_client";
      return row.assigned_to === person;
    });
  }

  function workRows() {
    if (mode === "history") return rows;
    let filtered = openRows();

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
    const source = openRows();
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

  function action(label, className, onClick) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = label;
    button.addEventListener("click", onClick);
    return button;
  }

  function renderAssignment(row) {
    const item = document.createElement("article");
    item.className = "work-item work-assignment";
    const detail = (className, title, note) => {
      const field = document.createElement("div");
      field.className = className;
      const heading = document.createElement("strong");
      heading.textContent = title;
      const description = document.createElement("span");
      description.textContent = note;
      field.append(heading, description);
      item.append(field);
    };
    detail("work-person", row.previous_name ? "Reassignment" : "Assignment",
      row.previous_name ? "Previously " + row.previous_name : "");
    detail("work-task", row.title, "Assigned by " + row.assigned_by_name);
    detail("work-task", "Assigned to " + row.assigned_name, "");
    detail("work-due", portal.formatDate(row.assigned_at, true), "");
    if (row.contact_id) {
      const actions = document.createElement("div");
      actions.className = "work-actions";
      actions.append(action("Open Contact", "", () => portal.openContact(row.contact_id)));
      item.append(actions);
    }
    return item;
  }

  function render() {
    const history=mode==="history";
    personFilter.closest("label").hidden = mode !== "team";
    el("work-desk-stats").hidden=history;
    el("work-category-filter").closest("label").hidden=history;
    el("work-due-filter").closest("label").hidden=history;
    el("work-create").hidden=!canManage();
    el("work-check-in").hidden=!canManage() || !el("work-create-form").hidden;
    if(!history)renderStats();

    const list = el("work-desk-list");
    list.replaceChildren();

    const filtered = workRows();

    if (!filtered.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = mode === "mine"
        ? "Nothing is currently assigned to you in this view."
        : history ? "No assignments or completions yet." : "No open work matches these filters.";
      list.append(empty);
      return;
    }

    filtered.forEach((row) => {
      if (history && row.assigned_at) {
        list.append(renderAssignment(row));
        return;
      }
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
      const open = action(row.title, "work-open", () => openDetail(row));
      open.setAttribute("aria-haspopup", "dialog");
      open.setAttribute("aria-controls", "work-detail-dialog");
      taskStrong.append(open);
      // Keep real buttons for keyboard activation and for each independent shortcut.
      item.addEventListener("click", event => {
        if (event.target.closest("button")) return;
        open.focus({preventScroll:true});
        open.click();
      });
      const taskMeta = document.createElement("span");
      taskMeta.textContent = row.journey_step_name || row.journey_name || (row.task_type==="desk_client" ? "Client task" : row.task_type==="desk" ? "Team task" : "General follow-up");
      task.append(taskStrong, taskMeta);
      if (row.recurrence_weekday != null) {
        const repeat = document.createElement("span");
        repeat.className = "work-repeat";
        repeat.textContent = weeklyLabel(row);
        task.append(repeat);
      }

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

      if (!history && canManage() && row.task_type !== "desk_client") {
        if (row.assigned_to !== currentUserId()) {
          actions.append(action("Take It", "take", event => assignWork(row, currentUserId(), event.currentTarget)));
        }
        const assign = action("Assign", "assign", () => openAssignment(row));
        assign.setAttribute("aria-haspopup", "dialog");
        assign.setAttribute("aria-controls", "work-assign-dialog");
        actions.append(assign);
      }

      if (row.contact_id) actions.append(action("Open Contact", "", () => portal.openContact(row.contact_id)));
      if (!history && canManage()) {
        actions.append(action("Complete", "primary", event => completeWork(row, event.currentTarget)));
        if (row.recurrence_weekday != null) {
          actions.append(action("Stop repeating", "stop-repeat", event => stopRepeating(row, event.currentTarget)));
        }
      }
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
      const work=allPages(()=>{
        let query=client.from("admin_work_desk").select("*").eq("status",history?"completed":"open");
        if(history)query=query.order("completed_at",{ascending:false,nullsFirst:false});
        else query=query.order("overdue",{ascending:false}).order("due_at",{ascending:true,nullsFirst:false});
        return query.order("created_at",{ascending:false}).order("task_id");
      },current);
      const historyEvents = history ? allPages(() => client.from("admin_work_desk_assignments").select("*")
        .order("assigned_at", {ascending:false}).order("id", {ascending:false}), current) : [];
      const [tasks, events] = await Promise.all([work, historyEvents]);
      if(!current())return;
      const eventTime = row => Date.parse(row.assigned_at || row.completed_at) || 0;
      rows = history ? tasks.concat(events).sort((a,b) => eventTime(b) - eventTime(a)) : tasks;
      if (!history) updatePeople();
      render();
    }catch(error){
      if(!current())return;
      rows=[];
      list.textContent="The work queue could not be loaded. "+error.message;
    }
  }

  function toggleCreate(show, checkIn = false) {
    if (show && !canManage()) return;
    const form=el("work-create-form");
    el("work-create").setAttribute("aria-expanded",String(show));
    form.hidden=!show;
    el("work-check-in").hidden=show || !canManage();
    form.reset();
    if (checkIn) {
      // A coach's reminder belongs in My Work. "Client" sends work to the member.
      el("work-new-title").value = "Weekly client check-in";
      el("work-new-type").value = "staff";
      el("work-new-repeat").value = "weekly";
      el("work-new-weekday").value = String(new Date().getDay());
    }
    updateRecurrence();
    el("work-save").disabled=el("work-create").disabled=el("work-cancel").disabled=false;
    void loadChoices(checkIn ? currentUserId() : null);
    if(show)el("work-new-title").focus();
  }

  async function loadChoices(selectedStaff){
    const task=choices.begin();
    const type=el("work-new-type").value;
    const field=el("work-new-target-field");
    const target=el("work-new-target");
    field.hidden=type==="general";
    target.disabled=field.hidden;
    target.replaceChildren();
    el("work-new-hint").textContent=type==="client"?"Clients with full member access can see and complete this task in Messages.":
      type==="staff"?"This reminder appears in My Work for the assignee. Staff can also see it in Team Work. Keep private client details out of the title.":"Anyone on your team can pick up this task in Team Work.";
    if(field.hidden||!task)return;
    el("work-target-label").textContent=type==="client"?"Client":"Coach or staff member";
    target.append(new Option(type==="client"?"Choose a client":"Choose a team member",""));
    if(type==="staff"){
      for(const staff of portal.staffDirectory()){
        target.append(new Option((staff.display_name||"Staff")+" · "+portal.titleCase(staff.role),staff.user_id));
      }
      if (selectedStaff && [...target.options].some(option => option.value === selectedStaff)) {
        target.value = selectedStaff;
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

  // The date is a lower bound. Use calendar days in the same browser zone
  // that the server will use for future occurrences, including across DST.
  function updateRecurrence() {
    const weekly = el("work-new-repeat").value === "weekly";
    const day = el("work-new-weekday");
    const due = el("work-new-due");
    const hint = el("work-repeat-hint");
    el("work-weekday-field").hidden = day.disabled = hint.hidden = !weekly;
    el("work-due-label").textContent = weekly ? "Start on or after · Due time" : "Due date and time (optional)";
    due.required = weekly;
    due.setCustomValidity("");
    hint.textContent = "";
    const first = due.value ? new Date(due.value) : null;
    if (first && !Number.isFinite(first.getTime())) {
      due.setCustomValidity("Choose a valid date and time.");
      return null;
    }
    if (!weekly) return {p_due_at:first?.toISOString() || null};

    const weekday = Number(day.value);
    hint.textContent = "Choose a start date and time. The first task will be due on a " + weekdays[weekday] + ".";
    if (!first) return null;
    first.setDate(first.getDate() + (weekday - first.getDay() + 7) % 7);
    const [hour, minute] = due.value.split("T")[1].split(":").map(Number);
    if (!timeZone || first.getDay() !== weekday || first.getHours() !== hour || first.getMinutes() !== minute) {
      hint.textContent = "This time is unavailable in your time zone. Choose a different time.";
      due.setCustomValidity(hint.textContent);
      return null;
    }
    hint.textContent = "First due " + weekdays[weekday] + ", " + portal.formatDate(first.toISOString(), true) +
      " (" + timeZone + "). Completing a task creates the next weekly task.";
    return {p_due_at:first.toISOString(), p_weekday:weekday, p_timezone:timeZone};
  }

  async function createTask(event){
    event.preventDefault();
    const session=portal.captureStaffSession();
    const submit=el("work-save");
    if(!portal.isStaffSessionCurrent(session)||submit.disabled||!canManage())return;
    const type=el("work-new-type").value;
    const target=el("work-new-target").value;
    const title=el("work-new-title").value.trim();
    const schedule=updateRecurrence();
    if(!title)return status("Enter a task title.","error");
    if(type!=="general"&&!target)return status("Choose a recipient.","error");
    if(!schedule)return el("work-new-due").reportValidity();
    const assigned=type==="staff"?target:null;
    submit.disabled=el("work-create").disabled=el("work-cancel").disabled=true;
    try {
      const {data,error}=await deskCommand(schedule.p_weekday == null ? "create_work_desk_task" : "create_weekly_work_desk_task",{
        p_title:title,p_type:type,p_recipient:type==="general"?null:target,
        p_priority:el("work-new-priority").value,...schedule
      });
      if (!portal.isStaffSessionCurrent(session) || !canManage()) return;
      if(error||!data)return status("Task could not be saved. "+(error?.message||"Refresh the work desk before retrying."),"error");
    } catch {
      if (portal.isStaffSessionCurrent(session)) status("Could not confirm the save. Refresh Team Work before retrying.", "error");
      return;
    } finally {
      if (portal.isStaffSessionCurrent(session)) submit.disabled=el("work-create").disabled=el("work-cancel").disabled=false;
    }
    toggleCreate(false);
    personFilter.value = "";
    el("work-category-filter").value="";
    el("work-due-filter").value="";
    mode=assigned===session.userId?"mine":"team";
    rows=[];
    updateTabs();
    status("Task created. "+title,"success");
    await load();
  }

  const dialog = el("work-assign-dialog");
  const assignee = el("work-assignee");
  const assignSave = el("work-assign-save");
  const assignCancel = el("work-assign-cancel");
  const assignStatus = (message, type="") => portal.showStatus(el("work-assign-status"),message,type);
  let selectedTask = null;

  function closeAssignment() {
    assignments.cancel();
    if (dialog.open) dialog.close();
    selectedTask = null;
    assignee.replaceChildren();
    assignStatus("");
    el("work-assign-task").textContent = "";
    el("work-assign-hint").textContent = "";
  }

  async function openAssignment(row) {
    const request = assignments.begin();
    if (!request || !canManage()) return;
    const current = () => assignments.current(request) && canManage() && dialog.open;
    selectedTask = row;
    assignCancel.disabled = false;
    assignSave.disabled = assignee.disabled = true;
    assignee.replaceChildren(new Option("Choose a team member", ""));
    el("work-assign-task").textContent = row.title;
    el("work-assign-hint").textContent = (row.assigned_name ? "Currently assigned to " + row.assigned_name + "." : "Currently unassigned.") +
      (row.recurrence_weekday != null ? " This also assigns future occurrences." : "") +
      (row.contact_id ? " Contact ownership will stay the same." : "");
    assignStatus("Loading team members…");
    dialog.showModal();
    try {
      const {data,error} = await deskCommand("work_desk_assignees", {p_task:row.task_id});
      if (!current()) return;
      if (error) throw error;
      for (const staff of data) {
        if (staff.user_id === row.assigned_to || staff.user_id === currentUserId()) continue;
        const option = new Option(staff.display_name + " · " + portal.titleCase(staff.role), staff.user_id);
        option.dataset.name = staff.display_name;
        assignee.append(option);
      }
      if (assignee.options.length === 1) return assignStatus("No other team members have access to this task.");
      assignStatus("");
      assignSave.disabled = assignee.disabled = false;
      assignee.focus();
    } catch {
      if (current()) assignStatus("Could not load team members. Close and try again.", "error");
    }
  }

  // Use the same native dialog, form and button styles as Assign.
  const detail = document.createElement("dialog");
  detail.id = "work-detail-dialog";
  detail.setAttribute("aria-labelledby", "work-detail-title");
  detail.innerHTML = `
    <form id="work-detail-form" class="work-create-form">
      <h2 class="work-title" id="work-detail-title" tabindex="-1" autofocus></h2>
      <p class="work-title">Status · <strong id="work-detail-state"></strong></p>
      <div class="work-title">Contact · <button id="work-detail-contact" type="button" class="secondary-button compact"></button></div>
      <label class="work-title">Assigned to
        <select id="work-detail-assignee"></select>
      </label>
      <label class="work-title"><span id="work-detail-due-label"></span>
        <input type="datetime-local" id="work-detail-due">
      </label>
      <p class="work-title" id="work-detail-repeat" hidden></p>
      <div class="work-title"><strong>Notes</strong><div id="work-detail-notes"></div></div>
      <p class="work-title form-status" role="status" id="work-detail-status"></p>
      <div class="work-create-buttons">
        <button type="submit" class="primary-button compact" id="work-detail-save">Save changes</button>
        <button type="submit" class="secondary-button compact" id="work-detail-complete">Mark complete</button>
        <button type="button" class="secondary-button compact" id="work-detail-close">Close</button>
      </div>
    </form>`;
  dialog.after(detail);
  const details = portal.createAuthenticatedTaskGuard();
  const detailAssignee = el("work-detail-assignee");
  const detailDue = el("work-detail-due");
  const detailContact = el("work-detail-contact");
  const detailSave = el("work-detail-save");
  const detailComplete = el("work-detail-complete");
  const detailClose = el("work-detail-close");
  const detailStatus = (message, type="") => portal.showStatus(el("work-detail-status"), message, type);
  let editing = null;

  function localMinute(value) {
    const date = new Date(value);
    if (!value || !Number.isFinite(date.getTime())) return "";
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0,16);
  }

  function closeDetail() {
    details.cancel();
    editing = null;
    if (detail.open) detail.close();
    detailAssignee.replaceChildren();
    detailDue.value = "";
    detailContact.textContent = "";
    for (const field of ["title", "state", "notes", "repeat"]) el("work-detail-"+field).textContent = "";
    detailStatus("");
  }

  async function openDetail(row) {
    const request = details.begin();
    if (!request || !portal.hasPermission("crm.view")) return;
    const current = () => details.current(request) && detail.open && portal.hasPermission("crm.view");
    const editable = canManage() && row.status === "open";
    const canAssign = editable && row.task_type !== "desk_client";
    const name = row.task_type === "desk_client" ? "Client" : row.assigned_name || (row.assigned_to ? "Staff member" : "Unassigned");
    editing = {row:{...row}, request};
    el("work-detail-title").textContent = row.title;
    el("work-detail-state").textContent = portal.titleCase(row.status);
    detailContact.textContent = row.contact_id ? personName(row) : "No linked contact";
    detailContact.disabled = !row.contact_id;
    detailAssignee.replaceChildren(new Option(name, row.assigned_to || ""));
    el("work-detail-due-label").textContent = "Due date and time · " + timeZone;
    detailDue.value = localMinute(row.due_at);
    detailDue.required = row.recurrence_weekday != null;
    const repeat = el("work-detail-repeat");
    repeat.hidden = !detailDue.required;
    repeat.textContent = repeat.hidden ? "" : weeklyLabel(row) +
      (editable ? " · A due date change affects this occurrence only." : "") +
      (canAssign ? " Future tasks follow the assignment." : "");
    detailSave.hidden = detailComplete.hidden = !editable;
    detailClose.disabled = false;
    detailAssignee.disabled = detailDue.disabled = detailSave.disabled = detailComplete.disabled = true;
    const notes = el("work-detail-notes");
    notes.textContent = "Loading notes…";
    detailStatus("");
    detail.showModal();

    // Load only this task's instructions, under the signed-in staff user's RLS.
    const [read, picker] = await Promise.allSettled([
      deskRequest(client.from("follow_up_tasks").select("instructions").eq("id",row.task_id).maybeSingle()),
      canAssign ? deskCommand("work_desk_assignees",{p_task:row.task_id}) : null
    ]);
    if (!current()) return;
    if (read.status !== "fulfilled" || read.value.error || !read.value.data) {
      notes.textContent = "";
      return detailStatus("Could not load this task. Close and refresh Work Desk.", "error");
    }
    notes.textContent = read.value.data.instructions || "No notes.";
    if (!editable || !canManage()) return;
    detailDue.disabled = detailSave.disabled = detailComplete.disabled = false;
    if (!canAssign) return;
    if (picker.status !== "fulfilled" || picker.value.error || !picker.value.data) {
      return detailStatus("Could not load team members. Close and reopen to reassign.", "error");
    }
    for (const staff of picker.value.data) {
      if (staff.user_id !== row.assigned_to) {
        detailAssignee.append(new Option(staff.display_name + " · " + portal.titleCase(staff.role), staff.user_id));
      }
    }
    detailAssignee.disabled = detailAssignee.options.length === 1;
  }

  async function saveDetail(event) {
    event.preventDefault();
    if (!editing || detailSave.disabled || !canManage() || !details.current(editing.request)) return;
    const {row, request} = editing;
    const complete = event.submitter === detailComplete;
    const assigned = detailAssignee.value || null;
    // Preserve the original instant (including seconds and the DST offset)
    // when the user only changes the assignee or marks the task complete.
    const due = detailDue.value;
    if (due && localMinute(due) !== due) {
      return detailStatus("Choose a valid time in " + timeZone + ".", "error");
    }
    const dueAt = due === localMinute(row.due_at) ? row.due_at ?? null : due ? new Date(due).toISOString() : null;
    const wasDisabled = detailAssignee.disabled;
    detailContact.disabled = detailClose.disabled = detailAssignee.disabled = true;
    detailDue.disabled = detailSave.disabled = detailComplete.disabled = true;
    detailStatus(complete ? "Completing task…" : "Saving task…");
    let result;
    try {
      result = await deskCommand("save_work_desk_task", {
        p_task:row.task_id, p_expected_assignee:row.assigned_to ?? null, p_expected_due_at:row.due_at ?? null,
        p_assignee:assigned, p_due_at:dueAt, p_complete:complete
      });
    } catch {
      if (details.current(request)) detailStatus("Could not confirm the change. Refresh Team Work before retrying.", "error");
      return;
    } finally {
      if (details.current(request)) {
        detailClose.disabled = false;
        detailContact.disabled = !row.contact_id;
        detailAssignee.disabled = wasDisabled || !canManage();
        detailDue.disabled = detailSave.disabled = detailComplete.disabled = !canManage();
      }
    }
    if (!details.current(request) || !canManage()) return;
    if (result.error) return detailStatus("Could not save this task. " + result.error.message, "error");
    closeDetail();
    if (result.data !== true) {
      status("This task has changed. Check the updated list and try again.", "error");
      return load();
    }
    if (!complete && mode === "mine" && assigned !== currentUserId()) {
      mode = "team";
      updateTabs();
    }
    status(complete ? "Completed. " + row.title + " · View in Task History." : "Saved. " + row.title, "success");
    await Promise.all([load(), portal.loadDashboard()]);
  }

  el("work-detail-form").addEventListener("submit", saveDetail);
  detailClose.addEventListener("click", closeDetail);
  detailContact.addEventListener("click", () => {
    if (!editing || !details.current(editing.request) || !portal.hasPermission("crm.view")) return;
    const contact = editing.row.contact_id;
    closeDetail();
    portal.openContact(contact);
  });
  detail.addEventListener("cancel", event => {
    event.preventDefault();
    if (!detailClose.disabled) closeDetail();
  });

  async function assignWork(row, userId, button) {
    const session = portal.captureStaffSession();
    if (!portal.isStaffSessionCurrent(session) || !canManage() || !row || !userId || button.disabled) return;
    const taking = button !== assignSave;
    const notify = taking ? status : assignStatus;
    const name = taking ? portal.staffDirectory().find(staff => staff.user_id === userId)?.display_name || "you"
      : assignee.selectedOptions[0].dataset.name;
    button.disabled = true;
    if (!taking) assignCancel.disabled = assignee.disabled = true;
    notify("Assigning task…");
    let result;
    try {
      result = await deskCommand("assign_work_desk_task", {
        p_task:row.task_id, p_assignee:userId, p_expected_assignee:row.assigned_to ?? null
      });
    } catch {
      if (portal.isStaffSessionCurrent(session)) notify("Could not confirm assignment. Refresh Team Work before retrying.", "error");
      return;
    } finally {
      if (portal.isStaffSessionCurrent(session)) {
        button.disabled = false;
        if (!taking) assignCancel.disabled = assignee.disabled = false;
      }
    }
    if (!portal.isStaffSessionCurrent(session) || !canManage()) return;
    if (result.error) return notify("Could not assign the task. " + result.error.message, "error");
    if (!taking) closeAssignment();
    if (result.data !== true) {
      status("This task has changed. Check the updated list and try again.", "error");
      return load();
    }
    if (mode !== "history") {
      const updated = rows.find(item => item.task_id === row.task_id);
      if (updated) Object.assign(updated, {assigned_to:userId, assigned_name:name});
      mode = taking ? "mine" : "team";
      updateTabs();
    }
    status("Assigned to " + name + ". " + row.title + " · View in Task History.", "success");
    await Promise.all([load(), portal.loadDashboard()]);
  }

  async function stopRepeating(row, button) {
    const session = portal.captureStaffSession();
    if (!portal.isStaffSessionCurrent(session) || !canManage() || button.disabled) return;
    if (!window.confirm("Stop repeating “" + row.title + "”? This occurrence will stay open.")) return;
    button.disabled = true;
    try {
      const {data,error} = await deskCommand("stop_work_desk_recurrence", {p_task:row.task_id});
      if (!portal.isStaffSessionCurrent(session)) return;
      if (error) return status("Could not stop repeating. " + error.message, "error");
      if (data) status("Repeating stopped. This occurrence is still open.", "success");
      else status("This task has changed. Check the updated list.", "error");
      await load();
    } catch {
      if (portal.isStaffSessionCurrent(session)) status("Could not confirm the change. Refresh Team Work.", "error");
    } finally {
      if (portal.isStaffSessionCurrent(session)) button.disabled = false;
    }
  }

  async function completeWork(row, button) {
    const session=portal.captureStaffSession();
    if(!portal.isStaffSessionCurrent(session)||!canManage()||button.disabled)return;
    const desk=["desk","desk_client"].includes(row.task_type);
    button.disabled = true;
    try {
      const {data,error}=desk
        ? await deskCommand("finish_work_desk_task",{p_task:row.task_id})
        : await client.from("follow_up_tasks").update({status:"completed"}).eq("id",row.task_id).eq("status","open").select("id").maybeSingle();
      if(!portal.isStaffSessionCurrent(session))return;
      if(error||!data){
        status(error?"Could not complete this task. "+error.message:"This task is no longer open.","error");
        await load();
        return;
      }
      status("Completed. "+row.title+" · View in Task History.","success");
      if(!desk && row.contact_id)await portal.logActivity(
        row.contact_id,
        "task_completed",
        "Task completed",
        row.title,
        { task_id: row.task_id, journey_id: row.journey_id || null }
      );
      await Promise.all([load(), portal.loadDashboard()]);
    } catch {
      if (portal.isStaffSessionCurrent(session)) status("Could not confirm completion. Refresh Team Work before retrying.", "error");
    } finally {
      if (portal.isStaffSessionCurrent(session)) button.disabled = false;
    }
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
  el("work-check-in").addEventListener("click",()=>{
    if (!el("work-create-form").hidden || !canManage()) return;
    status("");
    toggleCreate(true, true);
  });
  el("work-new-type").addEventListener("change",()=>loadChoices());
  el("work-new-repeat").addEventListener("change",updateRecurrence);
  el("work-new-weekday").addEventListener("change",updateRecurrence);
  el("work-new-due").addEventListener("input",updateRecurrence);
  el("work-create-form").addEventListener("submit",createTask);

  el("work-assign-form").addEventListener("submit", event => {
    event.preventDefault();
    void assignWork(selectedTask, assignee.value, assignSave);
  });
  assignCancel.addEventListener("click", closeAssignment);
  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    if (!assignCancel.disabled) closeAssignment();
  });

  personFilter.addEventListener("change", render);
  el("work-category-filter").addEventListener("change", render);
  el("work-due-filter").addEventListener("change", render);
  el("work-refresh").addEventListener("click", load);

  document.addEventListener("ra:staff-access-reset",()=>{queueTasks.cancel();choices.cancel();closeAssignment();closeDetail();window.clearTimeout(startupTimer);rows=[];personFilter.replaceChildren();toggleCreate(false);status("");el("work-desk-list").replaceChildren();el("work-desk-stats").replaceChildren();});
  document.addEventListener("ra:dashboard-loaded", load);
  document.addEventListener("ra:staff-access-refreshing", closeDetail);
  document.addEventListener("ra:permissions-loaded", () => {
    if (!portal.hasPermission("crm.view")) {
      queueTasks.cancel();
      closeDetail();
      closeAssignment();
      rows = [];
      personFilter.replaceChildren();
      el("work-desk-list").replaceChildren();
      el("work-desk-stats").replaceChildren();
      status("");
      return;
    }
    if (!canManage() && !detailSave.hidden) closeDetail();
    void load();
  });

  document.addEventListener("ra:contact-closed", load);

  const startupTimer=window.setTimeout(() => {
    if (!document.getElementById("portal-view")?.classList.contains("hidden")) load();
  }, 650);
})();
