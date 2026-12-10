(() => {
  "use strict";

  const portal = window.RA_PORTAL;
  if (!portal) return;

  const client = portal.authClient;
  const el = (id) => document.getElementById(id);
  const workList = el("work-desk-list");
  if (!workList) return;

  const advocate = portal.schedulingWorkspace === "advocate";
  const panel = workList.closest(".work-desk-panel");
  const board = el("project-task-board");
  const projectStatuses = { todo: "To do", in_progress: "In progress", done: "Done" };
  const emptyResult = { data: [] };
  let mode = "mine";
  let rows = [];
  let loadingSequence = 0;
  let loadFailures = [];
  let projectTasks = [];
  let assignees = [];
  let projectFailure = "";
  let projectAction = false;
  let session = 0;

  function currentUserId() {
    return portal.currentUserId();
  }

  function canUseWork() {
    if (!advocate) return true;
    const access = portal.schedulingAccess?.();
    return !access?.member && Boolean(access?.advocate || access?.book);
  }

  function personName(row) {
    return [row.first_name, row.last_name].filter(Boolean).join(" ").trim() || row.email || "Unnamed contact";
  }

  function dueLabel(row) {
    if (!row.due_at) return "No due date";
    const prefix = row.overdue ? "Overdue · " : row.due_bucket === "today" ? "Today · " : "";
    return prefix + portal.formatDate(row.due_at, row.source !== "project");
  }

  function scopedWork(row, source) {
    const dueAt = row.due_date ? row.due_date + "T12:00:00" : row.due_at;
    const due = dueAt ? new Date(dueAt) : null;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const overdue = Boolean(due && due < (source === "project" ? today : now));
    let dueBucket = "upcoming";
    if (overdue) dueBucket = "overdue";
    else if (due && due < tomorrow) dueBucket = "today";
    else if (due && due - now < 72 * 60 * 60 * 1000) dueBucket = "soon";
    return {
      ...row,
      task_id: row.id,
      source,
      due_at: dueAt,
      overdue,
      due_bucket: dueBucket,
      work_category: source === "project" ? "Project" : source === "booking" ? "Scheduling" : "Follow-Up"
    };
  }

  function workRows() {
    let filtered = [...rows];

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
    const source = mode === "mine"
      ? rows.filter((row) => row.assigned_to === currentUserId())
      : rows;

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
    renderStats();

    const list = workList;
    list.replaceChildren();
    loadFailures.forEach((failure) => {
      const message = document.createElement("p");
      message.className = "empty-state";
      message.setAttribute("role", "status");
      message.textContent = failure;
      list.append(message);
    });

    const filtered = workRows();

    if (!filtered.length) {
      if (loadFailures.length) return;
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = mode === "mine"
        ? "Nothing is currently assigned to you in this view."
        : "No open work matches these filters.";
      list.append(empty);
      return;
    }

    filtered.forEach((row) => {
      const item = document.createElement("article");
      item.className = "work-item" + (row.overdue ? " overdue" : "");
      item.dataset.workSource = row.source || "crm";
      item.dataset.taskId = row.task_id;
      const sourceLabel = { project: "Project task", booking: "Booking follow-up", referral: "Health Advocate follow-up" }[row.source];

      const person = document.createElement("div");
      person.className = "work-person";
      const personStrong = document.createElement("strong");
      personStrong.textContent = sourceLabel || personName(row);
      const personMeta = document.createElement("span");
      personMeta.textContent = sourceLabel ? "" : row.email || row.phone || portal.titleCase(row.lifecycle_stage);
      person.append(personStrong, personMeta);

      if (!row.assigned_to) {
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
      taskMeta.textContent = sourceLabel ? (row.instructions || "") : row.journey_step_name || row.journey_name || "General follow-up";
      task.append(taskStrong, taskMeta);

      const meta = document.createElement("div");
      meta.className = "work-meta";
      const category = document.createElement("span");
      category.className = "work-category";
      category.textContent = row.work_category || "Follow-Up";
      const assignee = document.createElement("span");
      assignee.textContent = row.assigned_name
        ? "Assigned to " + row.assigned_name
        : row.assigned_to === currentUserId() ? "Assigned to you" : row.assigned_to ? "Assigned" : "No owner yet";
      meta.append(category, assignee);

      const due = document.createElement("div");
      due.className = "work-due" + (row.overdue ? " overdue" : "");
      const dueStrong = document.createElement("strong");
      dueStrong.textContent = dueLabel(row);
      const dueMeta = document.createElement("span");
      dueMeta.textContent = row.source === "project" ? projectStatuses[row.status] : portal.titleCase(row.priority || "normal") + " priority";
      due.append(dueStrong, dueMeta);

      const actions = document.createElement("div");
      actions.className = "work-actions";

      if (!row.source && (!row.assigned_to || row.assigned_to !== currentUserId())) {
        const take = document.createElement("button");
        take.type = "button";
        take.className = "gold";
        take.textContent = "Take It";
        take.addEventListener("click", () => takeWork(row));
        actions.append(take);
      }

      if (!row.source && row.contact_id) {
        const open = document.createElement("button");
        open.type = "button";
        open.textContent = "Open Contact";
        open.addEventListener("click", () => portal.openContact(row.contact_id));
        actions.append(open);
      }

      if (!row.source || row.source === "project" || (row.source === "booking" && row.assigned_to === currentUserId())) {
        const complete = document.createElement("button");
        complete.type = "button";
        complete.className = "primary";
        complete.textContent = "Complete";
        complete.addEventListener("click", () => completeWork(row, complete));
        actions.append(complete);
      }

      item.append(person, task, meta, due, actions);
      list.append(item);
    });
  }

  function loadLegacyWork(userId) {
    let query = client
      .from("admin_work_queue")
      .select("*")
      .order("overdue", { ascending: false })
      .order("due_at", { ascending: true, nullsFirst: false })
      .limit(100);
    if (mode === "mine") query = query.eq("assigned_to", userId);
    return query;
  }

  function projectStatus(message, error = false) {
    if (!board) return;
    const status = el("project-task-status");
    status.textContent = message;
    status.className = "form-status" + (error ? " error" : "");
  }

  function renderProjectBoard() {
    if (!board) return;
    board.hidden = !assignees.length && !projectFailure;
    const select = el("project-task-assignee");
    const previousAssignee = select.value;
    select.replaceChildren(...assignees.map(assignee => {
      const option = document.createElement("option");
      option.value = assignee.user_id;
      option.textContent = assignee.is_self ? assignee.display_name + " (you)" : assignee.display_name;
      return option;
    }));
    if (assignees.some(assignee => assignee.user_id === previousAssignee)) select.value = previousAssignee;
    el("project-task-submit").disabled = !assignees.length || projectAction;
    if (projectFailure) projectStatus(projectFailure, true);

    Object.entries(projectStatuses).forEach(([status, label]) => {
      const column = el("project-task-column-" + status);
      const heading = document.createElement("h3");
      heading.textContent = label;
      column.replaceChildren(heading);
      const entries = projectTasks.filter(task => task.status === status);
      if (!entries.length) {
        const empty = document.createElement("p");
        empty.className = "project-task-empty";
        empty.textContent = "No tasks";
        column.append(empty);
      }
      entries.forEach(task => column.append(projectTaskCard(task, status)));
    });
  }

  function projectTaskCard(task, status) {
    const card = document.createElement("article");
    card.className = "project-task-card";
    card.dataset.taskId = task.id;
    const title = document.createElement("h4");
    title.textContent = task.title;
    const assignee = document.createElement("p");
    assignee.textContent = task.assigned_to ? task.assigned_name : "Unassigned";
    const due = document.createElement(task.due_date ? "time" : "span");
    if (task.due_date) due.dateTime = task.due_date;
    due.textContent = task.due_date ? "Due " + portal.formatDate(task.due_date + "T12:00:00", false) : "No due date";
    const actions = document.createElement("div");
    actions.className = "project-task-actions work-actions";
    Object.entries(projectStatuses).filter(([value]) => value !== status).forEach(([value, label]) => {
      const move = document.createElement("button");
      move.type = "button";
      move.textContent = "Move to " + label;
      move.setAttribute("aria-label", "Move " + task.title + " to " + label);
      move.addEventListener("click", () => moveProjectTask(task, value, move));
      actions.append(move);
    });
    card.append(title, assignee, due, actions);
    return card;
  }

  async function createProjectTask(event) {
    event.preventDefault();
    if (projectAction || !currentUserId() || !canUseWork() || !assignees.length) return;
    const form = event.currentTarget;
    const title = el("project-task-title").value.trim();
    if (!title) {
      projectStatus("Enter a task title.", true);
      return;
    }

    const actionSession = session;
    projectAction = true;
    el("project-task-submit").disabled = true;
    projectStatus("Saving task…");
    const { error } = await client.rpc("rva_project_task_create", {
      p_title: title,
      p_assigned_to: el("project-task-assignee").value,
      p_due_date: el("project-task-due").value || null
    });
    if (actionSession !== session) return;
    projectAction = false;
    el("project-task-submit").disabled = false;
    if (error) {
      projectStatus("The project task could not be created. Check the task details and try again.", true);
      return;
    }
    form.reset();
    projectStatus("Project task created.");
    await load();
  }

  async function moveProjectTask(task, next, button) {
    if (projectAction || !currentUserId() || !canUseWork()) return;
    const actionSession = session;
    projectAction = true;
    button.disabled = true;
    const { error } = await client.rpc("rva_project_task_move", {
      p_task_id: task.id || task.task_id,
      p_expected_status: task.status,
      p_status: next
    });
    if (actionSession !== session) return;
    projectAction = false;
    button.disabled = false;
    projectStatus(error ? "The task changed or could not be moved." : "Project task moved to " + projectStatuses[next] + ".", Boolean(error));
    await load();
  }

  async function loadProjectTasks() {
    const data = [];
    const pageSize = 500;
    for (let start = 0; ; start += pageSize) {
      const result = await client.from("project_tasks")
        .select("id,title,assigned_to,assigned_name,due_date,status")
        .order("created_at").order("id").range(start, start + pageSize - 1);
      if (result.error) return { data, error: result.error };
      data.push(...(result.data || []));
      if ((result.data || []).length < pageSize) return { data };
    }
  }

  async function load() {
    const userId = currentUserId();
    const allowed = Boolean(userId) && canUseWork();
    if (advocate) panel?.classList.toggle("hidden", !allowed);
    if (!allowed) return;
    const sequence = ++loadingSequence;
    if (!rows.length) workList.innerHTML = '<div class="empty-state">Loading work queue...</div>';

    let bookingQuery = client.from("scheduling_booking_tasks")
      .select("id,booking_id,title,assigned_to,due_at,status,instructions").eq("status", "open");
    if (mode === "mine") bookingQuery = bookingQuery.eq("assigned_to", userId);
    const [legacy, booked, projects, people, referrals] = await Promise.all([
      advocate ? emptyResult : loadLegacyWork(userId),
      bookingQuery,
      board ? loadProjectTasks() : emptyResult,
      board ? client.rpc("rva_project_task_access") : emptyResult,
      advocate ? client.rpc("my_portal_work_items", { p_limit: 100, p_offset: 0 }) : emptyResult
    ]);
    if (sequence !== loadingSequence || userId !== currentUserId()) return;

    assignees = people.data || [];
    projectTasks = projects.data || [];
    projectFailure = projects.error || people.error ? "Project tasks could not be loaded." : "";
    loadFailures = [
      [legacy.error, "The staff work queue could not be loaded."],
      [booked.error, "Booking follow-ups could not be loaded."],
      [projects.error, "Project tasks could not be loaded."],
      [referrals.error && referrals.error.code !== "PGRST202", "Health Advocate follow-ups could not be loaded."]
    ].filter(([error]) => error).map(([, message]) => message);
    rows = [
      ...(legacy.data || []),
      ...(booked.data || []).map(row => scopedWork(row, "booking")),
      ...projectTasks.filter(row => row.status !== "done").map(row => scopedWork(row, "project")),
      ...(referrals.data || []).filter(row => row.status === "open")
        .map(row => scopedWork({ ...row, id: row.item_id, assigned_to: userId }, "referral"))
    ].sort((a, b) => Number(b.overdue) - Number(a.overdue) ||
      (a.due_at ? Date.parse(a.due_at) : Infinity) - (b.due_at ? Date.parse(b.due_at) : Infinity));
    render();
    renderProjectBoard();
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

    updates.push(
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
      await portal.logActivity(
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

  async function completeWork(row, button) {
    if (!canUseWork()) return;
    if (row.source === "project") {
      await moveProjectTask(row, "done", button);
      return;
    }
    if (row.source === "booking") {
      button.disabled = true;
      const { error } = await client.rpc("rva_scheduling_complete_follow_up", { p_task_id: row.task_id });
      if (error) window.alert("Could not complete this booking follow-up.");
      else await load();
      button.disabled = false;
      return;
    }
    const now = new Date().toISOString();
    const { error } = await client
      .from("follow_up_tasks")
      .update({ status: "completed", completed_at: now })
      .eq("id", row.task_id);

    if (error) {
      window.alert("Could not complete this task: " + error.message);
      return;
    }

    await portal.logActivity(
      row.contact_id,
      "task_completed",
      "Task completed",
      row.title,
      { task_id: row.task_id, journey_id: row.journey_id || null }
    );

    await Promise.all([load(), portal.loadDashboard()]);
  }

  function updateTabs() {
    const mine = el("work-tab-mine");
    const team = el("work-tab-team");
    const mineActive = mode === "mine";

    mine.classList.toggle("active", mineActive);
    team.classList.toggle("active", !mineActive);
    mine.setAttribute("aria-selected", String(mineActive));
    team.setAttribute("aria-selected", String(!mineActive));
  }

  el("work-tab-mine").addEventListener("click", () => {
    mode = "mine";
    updateTabs();
    void load();
  });

  el("work-tab-team").addEventListener("click", () => {
    if (advocate) return;
    mode = "team";
    updateTabs();
    void load();
  });

  el("work-category-filter").addEventListener("change", render);
  el("work-due-filter").addEventListener("change", render);
  el("work-refresh").addEventListener("click", load);

  if (board) {
    board.hidden = true;
    board.innerHTML = `
      <h2 id="project-task-board-title">Project Task Board</h2>
      <form id="project-task-form" class="project-task-form">
        <label>Task title <input id="project-task-title" maxlength="160" required></label>
        <label>Assignee <select id="project-task-assignee" required></select></label>
        <label>Due date <input id="project-task-due" type="date"></label>
        <button id="project-task-submit" class="primary-button compact" type="submit">Create task</button>
      </form>
      <p id="project-task-status" class="form-status" role="status" aria-live="polite"></p>
      <div class="project-task-columns">
        <section id="project-task-column-todo" aria-label="To do"></section>
        <section id="project-task-column-in_progress" aria-label="In progress"></section>
        <section id="project-task-column-done" aria-label="Done"></section>
      </div>`;
    board.setAttribute("aria-labelledby", "project-task-board-title");
    el("project-task-form").addEventListener("submit", createProjectTask);
  }

  if (advocate) el("work-tab-team").hidden = true;
  document.addEventListener("ra:permissions-loaded", load);
  document.addEventListener("ra:dashboard-loaded", load);
  document.addEventListener("ra:contact-closed", load);
  document.addEventListener("ra:scheduling-booked", load);
  document.addEventListener("ra:staff-access-reset", () => {
    if (advocate) panel?.classList.add("hidden");
    loadingSequence++;
    session++;
    rows = [];
    projectTasks = [];
    assignees = [];
    loadFailures = [];
    projectFailure = "";
    projectAction = false;
    mode = "mine";
    workList.replaceChildren();
    el("work-desk-stats").replaceChildren();
    if (board) {
      el("project-task-form").reset();
      projectStatus("");
      renderProjectBoard();
    }
    updateTabs();
  });

  window.setTimeout(() => {
    if (!document.getElementById("portal-view")?.classList.contains("hidden")) load();
  }, 650);
})();
