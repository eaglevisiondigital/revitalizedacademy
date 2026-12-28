(() => {
  "use strict";

  const portal = window.RA_PORTAL;
  if (!portal) return;

  const client = portal.authClient;
  const el = (id) => document.getElementById(id);

  let contact = null;
  let access = null;
  let membership = null;
  let summary = null;
  let goals = [];
  let habits = [];
  let habitEdit = null;
  let habitWrite = 0;
  let assignments = [];
  let weeklyCheckinLoad = 0;
  let progress = [];
  let metricCatalog = [];
  let sessions = [];
  let pendingSession = null;
  let notes = [];
  let coachCapacity = [];
  let contactVersion = 0;
  let coachingLoad = 0;
  let habitCheckinLoad = 0;
  let permissionsRefreshing = false;

  function setStatus(id, message, type = "") {
    const target = el(id);
    if (!target) return;
    target.textContent = message || "";
    target.className = "form-status" + (type ? " " + type : "");
  }

  function title(value) {
    return portal.titleCase(value || "");
  }

  function staffRows() {
    return portal.staffDirectory().filter((row) => ["owner","admin","coach"].includes(row.role));
  }

  function staffName(userId) {
    if (!userId) return "Unassigned";
    return portal.staffDirectory().find((row) => row.user_id === userId)?.display_name || "Assigned coach";
  }

  function toDatetimeLocal(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const pad = (n) => String(n).padStart(2, "0");
    return date.getFullYear() + "-" + pad(date.getMonth()+1) + "-" + pad(date.getDate()) +
      "T" + pad(date.getHours()) + ":" + pad(date.getMinutes());
  }

  function fromDatetimeLocal(value) {
    return value ? new Date(value).toISOString() : null;
  }

  function clearHabitCheckins() {
    habitCheckinLoad++;
    el("coaching-habit-checkins").replaceChildren();
    setStatus("coaching-habit-checkin-status", "");
  }

  function closeModal() {
    resetDelivery();
    clearHabitCheckins();
    clearWeeklyCheckins();
    if (habitEdit) resetHabitForm();
    el("coaching-modal").classList.add("hidden");
    el("coaching-modal").setAttribute("aria-hidden", "true");
  }

  function openModal(scrollToSessions = false) {
    if (!contact || !membership || !portal.hasPermission("coaching.view")) return;
    renderManager();
    el("coaching-modal").classList.remove("hidden");
    el("coaching-modal").setAttribute("aria-hidden", "false");
    loadHabitCheckins();
    if (scrollToSessions) {
      window.setTimeout(() => {
        el("coaching-sessions-block").scrollIntoView({ behavior: "smooth", block: "start" });
      }, 100);
    }
  }

  function populateCoachSelect(select, selected = "") {
    select.replaceChildren();

    const blank = document.createElement("option");
    blank.value = "";
    blank.textContent = "Unassigned";
    select.append(blank);

    staffRows().forEach((row) => {
      if (!["owner","admin","coach"].includes(row.role)) return;
      const cap = coachCapacity.find((c) => c.user_id === row.user_id);
      const option = document.createElement("option");
      option.value = row.user_id;
      const capacityText = cap
        ? [
            cap.accepts_new_clients ? "accepting clients" : "not accepting",
            cap.max_active_clients === null || cap.max_active_clients === undefined
              ? cap.active_clients + " active"
              : cap.active_clients + "/" + cap.max_active_clients + " clients",
            cap.max_sessions_per_week === null || cap.max_sessions_per_week === undefined
              ? cap.scheduled_sessions_this_week + " sessions this week"
              : cap.scheduled_sessions_this_week + "/" + cap.max_sessions_per_week + " sessions this week"
          ].join(" · ")
        : "capacity not configured";
      option.textContent = row.display_name + " · " + capacityText;
      option.selected = row.user_id === selected;
      if (cap && !cap.accepts_new_clients && row.user_id !== selected) option.disabled = true;
      select.append(option);
    });
  }

  function renderSummary() {
    const section = el("client-coaching-section");

    if (!access || !membership) {
      section.classList.add("hidden");
      return;
    }

    section.classList.remove("hidden");
    el("client-coaching-chip").textContent = title(membership.status || access.status || "active");
    el("client-coach-name").textContent = summary?.coach_name || staffName(membership.assigned_coach_id);
    el("client-goal-count").textContent = String(goals.filter((row) => row.status === "active").length);
    el("client-habit-count").textContent = String(habits.filter((row) => row.status === "active").length);
    el("client-assignment-count").textContent = String(assignments.filter((row) => ["assigned","in_progress"].includes(row.status)).length);
    el("client-last-checkin").textContent = summary?.last_checkin_at
      ? portal.formatDate(summary.last_checkin_at, true)
      : "None yet";
    el("client-last-progress").textContent = summary?.last_progress_at
      ? portal.formatDate(summary.last_progress_at, true)
      : "None yet";
    setStatus("client-coaching-status", "");
  }

  function captureContact() {
    const version = contactVersion;
    const actor = portal.currentUserId();
    return () => Boolean(actor && portal.currentUserId() === actor && contactVersion === version);
  }

  async function loadCoaching(contactId) {
    const request = ++coachingLoad;
    const current = captureContact();
    if (!current()) return false;

    const accessResult = await client
      .from("client_access")
      .select("*")
      .eq("contact_id", contactId)
      .maybeSingle();

    if (!current() || request !== coachingLoad) return false;
    if (accessResult.error) throw accessResult.error;
    const nextAccess = accessResult.data || null;

    if (!nextAccess?.membership_id) {
      access = nextAccess;
      membership = null;
      closeModal();
      renderSummary();
      return true;
    }

    const [
      membershipResult,
      summaryResult,
      goalsResult,
      habitsResult,
      assignmentsResult,
      progressResult,
      metricResult,
      sessionsResult,
      notesResult,
      capacityResult
    ] = await Promise.all([
      client.from("client_memberships").select("*").eq("id", nextAccess.membership_id).maybeSingle(),
      client.from("admin_client_coaching_summary").select("*").eq("contact_id", contactId).maybeSingle(),
      client.from("client_goals").select("*").eq("contact_id", contactId).order("priority").order("created_at", { ascending: false }),
      client.from("client_habits").select("*").eq("contact_id", contactId).order("created_at", { ascending: false }),
      client.from("client_assignments").select("*").eq("contact_id", contactId).order("created_at", { ascending: false }),
      client.from("progress_entries").select("*").eq("contact_id", contactId).order("recorded_at", { ascending: false }).limit(20),
      client.from("progress_metric_catalog").select("*").eq("active", true).order("display_order"),
      client.from("staff_coaching_sessions").select("*").eq("contact_id", contactId).order("scheduled_start", { ascending: false }).limit(15),
      client.from("coaching_session_notes").select("*").eq("contact_id", contactId).order("created_at", { ascending: false }).limit(20),
      client.from("admin_coach_capacity").select("*")
    ]);

    if (!current() || request !== coachingLoad) return false;
    const failed = [
      membershipResult,summaryResult,goalsResult,habitsResult,assignmentsResult,
      progressResult,metricResult,sessionsResult,notesResult,capacityResult
    ].find((result) => result.error);

    if (failed?.error) throw failed.error;

    access = nextAccess;
    membership = membershipResult.data || null;
    summary = summaryResult.data || null;
    goals = goalsResult.data || [];
    habits = habitsResult.data || [];
    assignments = assignmentsResult.data || [];
    progress = progressResult.data || [];
    metricCatalog = metricResult.data || [];
    sessions = sessionsResult.data || [];
    notes = notesResult.data || [];
    coachCapacity = capacityResult.data || [];

    if (!membership) closeModal();
    renderSummary();
    return true;
  }

  function empty(message) {
    const div = document.createElement("div");
    div.className = "coaching-empty";
    div.textContent = message;
    return div;
  }

  function renderGoals() {
    const list = el("coaching-goal-list");
    list.replaceChildren();
    const active = goals.filter((row) => row.status === "active");

    if (!active.length) {
      list.append(empty("No active goals yet."));
      return;
    }

    active.forEach((row) => {
      const item = document.createElement("div");
      item.className = "coaching-item";
      const top = document.createElement("div");
      top.className = "coaching-item-top";
      const heading = document.createElement("strong");
      heading.textContent = row.title;
      const badge = document.createElement("span");
      badge.className = "coaching-badge";
      badge.textContent = "Priority " + row.priority;
      top.append(heading, badge);
      item.append(top);

      if (row.description) {
        const p = document.createElement("p");
        p.textContent = row.description;
        item.append(p);
      }

      const meta = document.createElement("small");
      meta.textContent = row.target_date ? "Target " + portal.formatDate(row.target_date) : "No target date";
      item.append(meta);

      const actions = document.createElement("div");
      actions.className = "coaching-item-actions";
      const complete = document.createElement("button");
      complete.type = "button";
      complete.className = "primary";
      complete.textContent = "Complete";
      complete.addEventListener("click", () => updateGoal(row.id, "completed"));
      const pause = document.createElement("button");
      pause.type = "button";
      pause.textContent = "Pause";
      pause.addEventListener("click", () => updateGoal(row.id, "paused"));
      actions.append(complete, pause);
      item.append(actions);
      list.append(item);
    });
  }

  function habitScheduleLabel() {
    const frequency = el("coaching-habit-frequency").value;
    el("coaching-habit-amount").textContent = frequency === "daily" ? "Target per day"
      : frequency === "weekly" ? "Target per week" : "Target per period";
  }

  function resetHabitForm() {
    habitWrite++;
    habitEdit = null;
    el("coaching-habit-form").reset();
    el("coaching-add-habit").textContent = "Add Habit";
    el("coaching-add-habit").disabled = false;
    el("coaching-cancel-habit").hidden = true;
    el("coaching-cancel-habit").disabled = false;
    setStatus("coaching-habit-status", "");
    habitScheduleLabel();
  }

  function editHabit(row) {
    if (permissionsRefreshing || !portal.hasPermission("coaching.manage") ||
        row.contact_id !== contact?.id || el("coaching-add-habit").disabled) return;
    habitEdit = row;
    el("coaching-habit-title").value = row.title;
    el("coaching-habit-category").value = row.category || "";
    el("coaching-habit-frequency").value = row.frequency;
    el("coaching-habit-target").value = row.target_per_period;
    el("coaching-habit-unit").value = row.unit || "";
    habitScheduleLabel();
    el("coaching-add-habit").textContent = "Save changes";
    el("coaching-cancel-habit").hidden = false;
    setStatus("coaching-habit-status", "Editing this member’s assignment only.");
    el("coaching-habit-title").focus();
  }

  function renderHabits() {
    const list = el("coaching-habit-list");
    list.replaceChildren();
    const active = habits.filter((row) => row.status === "active");

    if (!active.length) {
      list.append(empty("No active habits yet."));
      return;
    }

    active.forEach((row) => {
      const item = document.createElement("div");
      item.className = "coaching-item";
      const top = document.createElement("div");
      top.className = "coaching-item-top";
      const heading = document.createElement("strong");
      heading.textContent = row.title;
      const badge = document.createElement("span");
      badge.className = "coaching-badge";
      badge.textContent = title(row.frequency);
      top.append(heading, badge);
      item.append(top);

      const meta = document.createElement("small");
      meta.textContent = [
        row.category || "",
        "Target " + row.target_per_period + (row.unit ? " " + row.unit : "")
      ].filter(Boolean).join(" · ");
      item.append(meta);

      const actions = document.createElement("div");
      actions.className = "coaching-item-actions";
      const pause = document.createElement("button");
      pause.type = "button";
      pause.textContent = "Pause";
      const edit = document.createElement("button");
      edit.type = "button";
      edit.textContent = "Edit habit";
      edit.addEventListener("click", () => editHabit(row));
      pause.addEventListener("click", () => updateHabit(row.id, "paused"));
      const complete = document.createElement("button");
      complete.type = "button";
      complete.className = "primary";
      complete.textContent = "Complete";
      complete.addEventListener("click", () => updateHabit(row.id, "completed"));
      if (portal.hasPermission("coaching.manage")) {
        actions.append(edit, pause, complete);
        item.append(actions);
      }
      list.append(item);
    });
  }

  async function loadHabitCheckins() {
    clearHabitCheckins();
    const current = captureContact();
    const request = habitCheckinLoad;
    const canRender = () => current() && request === habitCheckinLoad && !permissionsRefreshing &&
      portal.hasPermission("coaching.view") && portal.hasPermission("health.private.view");
    el("coaching-habit-checkin-section").classList.toggle("hidden", !canRender());
    if (!canRender()) return;

    const list = el("coaching-habit-checkins");
    setStatus("coaching-habit-checkin-status", "Loading habit check-ins...");
    try {
      const { data, error } = await client.rpc("read_coaching_habit_checkins", { p_contact_id: contact.id });
      if (!canRender()) return;
      if (error) throw error;
      if (!data?.length) {
        setStatus("coaching-habit-checkin-status", "No habit check-ins yet.");
        return;
      }

      const habitsById = new Map(habits.map((habit) => [habit.id, habit]));
      for (const checkin of data) {
        const habit = habitsById.get(checkin.habit_id);
        const row = document.createElement("div");
        row.className = "coaching-item";
        const name = document.createElement("strong");
        name.textContent = habit?.title || "Habit";
        const meta = document.createElement("small");
        const date = document.createElement("time");
        date.dateTime = checkin.checkin_date;
        date.textContent = portal.formatDate(checkin.checkin_date + "T12:00:00");
        meta.append(date, " · " + checkin.value + (habit?.unit ? " " + habit.unit : ""));
        row.append(name, meta);
        list.append(row);
      }
      setStatus("coaching-habit-checkin-status", "");
    } catch {
      if (!canRender()) return;
      list.replaceChildren();
      setStatus("coaching-habit-checkin-status", "Habit check-ins could not be loaded.", "error");
    }
  }

  function renderAssignments() {
    const list = el("coaching-assignment-list");
    list.replaceChildren();

    if (!assignments.length) {
      list.append(empty("No client assignments yet."));
      return;
    }

    assignments.slice(0,8).forEach((row) => {
      const item = document.createElement("div");
      item.className = "coaching-item";
      const top = document.createElement("div");
      top.className = "coaching-item-top";
      const heading = document.createElement("strong");
      heading.textContent = row.title;
      const badge = document.createElement("span");
      badge.className = "coaching-badge" + (row.status === "completed" ? " completed" : "");
      badge.textContent = title(row.status);
      top.append(heading, badge);
      item.append(top);

      if (row.instructions) {
        const p = document.createElement("p");
        p.textContent = row.instructions;
        item.append(p);
      }

      const meta = document.createElement("small");
      meta.textContent = [
        title(row.assignment_type),
        row.due_at ? "Due " + portal.formatDate(row.due_at, true) : ""
      ].filter(Boolean).join(" · ");
      item.append(meta);

      if (row.member_note) {
        const response = document.createElement("div");
        response.className = "coaching-response";
        response.textContent = "Member note: " + row.member_note;
        item.append(response);
      }

      if (row.status !== "completed" && row.status !== "cancelled") {
        const actions = document.createElement("div");
        actions.className = "coaching-item-actions";
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.textContent = "Cancel";
        cancel.addEventListener("click", () => updateAssignment(row.id, "cancelled"));
        actions.append(cancel);
        item.append(actions);
      }

      list.append(item);
    });
  }

  function canReadCheckins() {
    return contact?.id && !permissionsRefreshing && portal.hasPermission("coaching.view") &&
      portal.hasPermission("health.private.view");
  }

  function clearWeeklyCheckins() {
    weeklyCheckinLoad++;
    el("coaching-checkin-list").replaceChildren();
    el("coaching-checkin-review-form").classList.add("hidden");
    el("coaching-review-checkin-id").value = "";
    el("coaching-checkin-response").value = "";
    setStatus("coaching-checkin-status", "");
  }

  // Read on opening review so the coach sees new submissions even if the
  // contact was already open. A late response must never cross contacts.
  async function loadWeeklyCheckins() {
    clearWeeklyCheckins();
    if (!canReadCheckins()) return;
    const current = captureContact();
    const request = weeklyCheckinLoad;
    const canRender = () => current() && request === weeklyCheckinLoad && canReadCheckins();
    const list = el("coaching-checkin-list");
    list.append(empty("Loading weekly check-ins…"));
    try {
      const [rows, fields] = await Promise.all([
        client.from("client_checkins").select("id,template_id,period_start,status,responses,coach_response")
          .eq("contact_id", contact.id).order("period_start", { ascending: false, nullsFirst: false }).limit(8),
        client.from("checkin_template_fields").select("template_id,field_key,label,display_order,metadata").order("display_order")
      ]);
      if (!canRender()) return;
      if (rows.error || fields.error) throw Error();
      renderCheckins(list, rows.data.filter(row => ["submitted", "reviewed"].includes(row.status)), fields.data);
    } catch {
      if (canRender()) list.replaceChildren(empty("Could not load weekly check-ins. Reopen Coaching to try again."));
    }
  }

  function renderCheckins(list, checkins, fields) {
    list.replaceChildren();
    if (!checkins.length) {
      list.append(empty("No weekly check-ins submitted yet."));
      return;
    }

    checkins.forEach((row) => {
      const item = document.createElement("div");
      item.className = "coaching-item";
      const top = document.createElement("div");
      top.className = "coaching-item-top";
      const heading = document.createElement("strong");
      heading.textContent = row.period_start
        ? "Week of " + portal.formatDate(row.period_start + "T12:00:00")
        : "Weekly check-in";
      const badge = document.createElement("span");
      badge.className = "coaching-badge" + (row.status === "reviewed" ? " completed" : " review");
      badge.textContent = title(row.status);
      top.append(heading, badge);
      item.append(top);

      // JSONB does not preserve question order. Use this submission's template,
      // retaining any historical answers whose fields have since been retired.
      const responses = row.responses || {};
      // The template ID survives the cutover. Old weeks must never inherit
      // new prompts (e.g. mood) or an inferred smart-tech answer.
      const replacement = Object.hasOwn(responses, "best_health");
      const definitions = new Map(fields.filter(field => field.template_id === row.template_id)
        .map(field => [field.field_key, field]));
      const keys = new Set([...definitions.keys(), ...Object.keys(responses)]);
      keys.forEach(key => {
        const smartSleep = replacement && key === "sleep_hours" && !Object.hasOwn(responses, key);
        if (!smartSleep && !Object.hasOwn(responses, key)) return;
        const value = smartSleep ? "Via smart tech" : responses[key];
        if (value === "" || value === null || value === undefined) return;
        const field = definitions.get(key);
        const p = document.createElement("p");
        const label = document.createElement("strong");
        const legacy = !replacement && definitions.has("best_health");
        label.textContent = legacy ? title(key) : field?.label || title(key);
        const unit = !legacy && !smartSleep && field?.metadata?.unit;
        p.append(label, " " + String(value) + (unit ? " " + unit : ""));
        item.append(p);
      });

      if (row.coach_response) {
        const response = document.createElement("div");
        response.className = "coaching-response";
        response.textContent = "Coach response: " + row.coach_response;
        item.append(response);
      }

      if (row.status === "submitted" && portal.hasPermission("coaching.manage")) {
        const actions = document.createElement("div");
        actions.className = "coaching-item-actions";
        const review = document.createElement("button");
        review.type = "button";
        review.className = "primary";
        review.textContent = "Review";
        review.addEventListener("click", () => beginCheckinReview(row));
        actions.append(review);
        item.append(actions);
      }

      list.append(item);
    });
  }

  function renderProgress() {
    const list = el("coaching-progress-list");
    list.replaceChildren();

    if (!progress.length) {
      list.append(empty("No progress metrics recorded yet."));
      return;
    }

    const metricMap = new Map(metricCatalog.map((row) => [row.metric_key, row]));

    progress.slice(0,12).forEach((row) => {
      const metric = metricMap.get(row.metric_key);
      const item = document.createElement("div");
      item.className = "coaching-item";
      const grid = document.createElement("div");
      grid.className = "coaching-metric-grid";
      const label = document.createElement("strong");
      label.textContent = metric?.label || title(row.metric_key);
      const value = document.createElement("span");
      const raw = row.value_boolean !== null && row.value_boolean !== undefined
        ? (row.value_boolean ? "Yes" : "No")
        : row.value_numeric;
      value.textContent = String(raw) + (metric?.unit ? " " + metric.unit : "");
      const date = document.createElement("small");
      date.textContent = portal.formatDate(row.recorded_at, true) + " · " + title(row.source);
      grid.append(label, value, date);
      item.append(grid);
      list.append(item);
    });
  }

  function renderSessions() {
    const list = el("coaching-session-list");
    list.replaceChildren();
    const sessionSelect = el("coaching-note-session");
    sessionSelect.replaceChildren();

    if (!sessions.length) {
      list.append(empty("No coaching sessions scheduled yet."));
      const blank = document.createElement("option");
      blank.value = "";
      blank.textContent = "Schedule a coaching session first";
      sessionSelect.append(blank);
      return;
    }

    sessions.forEach((row) => {
      const option = document.createElement("option");
      option.value = row.id;
      option.textContent = (row.scheduled_start ? portal.formatDate(row.scheduled_start, true) : "Unscheduled") + " · " + title(row.status);
      sessionSelect.append(option);
    });

    sessions.slice(0,8).forEach((row) => {
      const item = document.createElement("div");
      item.className = "coaching-item";
      const top = document.createElement("div");
      top.className = "coaching-item-top";
      const heading = document.createElement("strong");
      heading.textContent = row.scheduled_start
        ? portal.formatDate(row.scheduled_start, true)
        : "Coaching session";
      const badge = document.createElement("span");
      badge.className = "coaching-badge" + (row.status === "completed" ? " completed" : "");
      badge.textContent = title(row.status);
      top.append(heading, badge);
      item.append(top);

      const meta = document.createElement("small");
      meta.textContent = [
        staffName(row.coach_user_id),
        row.format || "",
        row.session_number ? "Session " + row.session_number : ""
      ].filter(Boolean).join(" · ");
      item.append(meta);

      if (row.secondary_email) {
        const email = document.createElement("p");
        email.textContent = "Second email: " + row.secondary_email;
        item.append(email);
      }

      if (row.client_agenda) {
        const p = document.createElement("p");
        p.textContent = row.client_agenda;
        item.append(p);
      }

      const actions = document.createElement("div");
      actions.className = "coaching-item-actions";

      if (row.status === "scheduled") {
        const complete = document.createElement("button");
        complete.type = "button";
        complete.className = "primary";
        complete.textContent = "Complete";
        complete.addEventListener("click", () => updateSession(row.id, "completed"));
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.textContent = "Cancel";
        cancel.addEventListener("click", () => updateSession(row.id, "cancelled"));
        const noShow = document.createElement("button");
        noShow.type = "button";
        noShow.textContent = "No Show";
        noShow.addEventListener("click", () => updateSession(row.id, "no_show"));
        actions.append(complete, cancel, noShow);
      }

      const note = document.createElement("button");
      note.type = "button";
      note.textContent = "Add Note";
      note.addEventListener("click", () => {
        el("coaching-note-session").value = row.id;
        el("coaching-note-text").focus();
        el("coaching-note-form").scrollIntoView({ behavior: "smooth", block: "center" });
      });
      actions.append(note);
      item.append(actions);
      list.append(item);
    });
  }

  function renderNotes() {
    const list = el("coaching-note-list");
    list.replaceChildren();

    if (!notes.length) {
      list.append(empty("No private coaching notes yet."));
      return;
    }

    const sessionMap = new Map(sessions.map((row) => [row.id, row]));
    notes.slice(0,10).forEach((row) => {
      const item = document.createElement("div");
      item.className = "coaching-item";
      const top = document.createElement("div");
      top.className = "coaching-item-top";
      const heading = document.createElement("strong");
      heading.textContent = title(row.note_type);
      const date = document.createElement("small");
      date.textContent = portal.formatDate(row.created_at, true);
      top.append(heading, date);
      item.append(top);

      const session = sessionMap.get(row.session_id);
      if (session?.scheduled_start) {
        const meta = document.createElement("small");
        meta.textContent = "Session " + portal.formatDate(session.scheduled_start, true);
        item.append(meta);
      }

      const p = document.createElement("p");
      p.textContent = row.note;
      item.append(p);
      list.append(item);
    });
  }

  let deliveryVersion = 0;
  let contentRequest = 0;
  let searchTimer;

  function canDeliver() {
    return !permissionsRefreshing && contact?.id && access?.status === "active" &&
      membership?.status === "active" && !access.needs_onboarding_claim &&
      portal.hasPermission("coaching.view") && portal.hasPermission("coaching.manage");
  }

  function resetDelivery() {
    deliveryVersion++;
    clearTimeout(searchTimer);
    el("coach-delivery").classList.add("hidden");
    el("coach-ping-form").reset();
    el("coach-content-form").reset();
    el("coach-content-item").replaceChildren();
    el("coach-ping-recipient").textContent = "";
    el("coach-content-recipient").textContent = "";
    el("coach-ping-submit").disabled = false;
    el("coach-content-submit").disabled = true;
    el("coach-content-search").disabled = false;
    el("coach-content-item").disabled = false;
    el("coach-ping-message").disabled = false;
    setStatus("coach-ping-status", "");
    setStatus("coach-content-status", "");
  }

  function deliveryCurrent() {
    const version = deliveryVersion;
    const current = captureContact();
    return () => version === deliveryVersion && current() && canDeliver();
  }

  function findContent(delay = 0) {
    if (!canDeliver()) return;
    clearTimeout(searchTimer);
    const current = deliveryCurrent();
    const request = ++contentRequest;
    const select = el("coach-content-item");
    select.replaceChildren(new Option("Loading…", ""));
    el("coach-content-submit").disabled = true;
    setStatus("coach-content-status", "");
    searchTimer = setTimeout(async () => {
      if (!current() || request !== contentRequest) return;
      try {
        const { data, error } = await client.rpc("coach_core_content", {
          p_contact_id: contact.id, p_search: el("coach-content-search").value.trim()
        });
        if (!current() || request !== contentRequest) return;
        if (error || !Array.isArray(data)) throw Error();
        select.replaceChildren(new Option(data.length ? "Choose a post or article" : "No matches", ""));
        for (const row of data) {
          const label = row.kind === "post" ? "Post" : "Article";
          select.append(new Option(label + " · " + row.title + " · " + portal.formatDate(row.published_at), row.kind + ":" + row.item_id));
        }
        if (data.length === 100) setStatus("coach-content-status", "Showing 100 matches. Enter a title to narrow the list.");
        el("coach-content-submit").disabled = !data.length;
      } catch {
        if (!current() || request !== contentRequest) return;
        select.replaceChildren(new Option("Unavailable", ""));
        setStatus("coach-content-status", "Could not load posts and articles. Search again to retry.", "error");
      }
    }, delay);
  }

  function showDelivery() {
    if (!canDeliver()) return resetDelivery();
    if (!el("coach-delivery").classList.contains("hidden")) return;
    const name = [contact.first_name, contact.last_name].filter(Boolean).join(" ") || "this client";
    el("coach-ping-recipient").textContent = "Send a reminder to " + name;
    el("coach-content-recipient").textContent = "Tag " + name;
    el("coach-delivery").classList.remove("hidden");
    findContent();
  }

  async function deliver(event) {
    event.preventDefault();
    const ping = event.currentTarget.id === "coach-ping-form";
    const prefix = ping ? "coach-ping-" : "coach-content-";
    const submit = el(prefix + "submit");
    if (!canDeliver() || submit.disabled) return;
    const message = el("coach-ping-message").value.trim();
    const [kind, id] = el("coach-content-item").value.split(":");
    if (ping ? !message : !id) {
      setStatus(prefix + "status", ping ? "Enter a message." : "Choose a post or article.", "error");
      return;
    }
    const current = deliveryCurrent();
    const controls = Array.from(event.currentTarget.elements);
    controls.forEach(control => { control.disabled = true; });
    setStatus(prefix + "status", "Saving…");
    try {
      const result = ping
        ? await client.rpc("send_coach_ping", {p_contact_id: contact.id, p_message: message})
        : await client.rpc("tag_core_content", {p_contact_id: contact.id, p_kind: kind, p_item_id: id});
      if (!current()) return;
      if (result.error) throw result.error;
      if (ping) el("coach-ping-message").value = "";
      setStatus(prefix + "status", ping ? "Ping sent." : "Added to Core Content.", "success");
    } catch {
      if (current()) setStatus(prefix + "status", "Could not confirm the save. Check this client’s access and try again.", "error");
    } finally {
      if (current()) controls.forEach(control => { control.disabled = false; });
    }
  }

  function renderManager() {
    if (!membership) return;

    showDelivery();

    el("coaching-habit-form").classList.toggle("hidden", !portal.hasPermission("coaching.manage"));
    populateCoachSelect(el("coaching-primary-coach"), membership.assigned_coach_id || "");
    populateCoachSelect(el("coaching-session-coach"), membership.assigned_coach_id || portal.currentUserId() || "");
    el("coaching-session-form").classList.toggle("hidden", !portal.hasPermission("coaching.manage"));
    if (portal.hasPermission("coaching.manage")) portal.scheduling?.prepare("coaching",contact.id);
    renderGoals();
    renderHabits();
    renderAssignments();
    loadWeeklyCheckins();
    renderProgress();
    renderSessions();
    renderNotes();
  }

  async function refreshAll() {
    if (!contact?.id) return;
    if (!(await loadCoaching(contact.id))) return;
    renderManager();
    await portal.loadDashboard();
  }

  async function saveCoach() {
    if (!membership) return;
    const coachId = el("coaching-primary-coach").value || null;
    setStatus("coaching-coach-status", "Saving coach...");

    const { error } = await client
      .from("client_memberships")
      .update({ assigned_coach_id: coachId, updated_at: new Date().toISOString() })
      .eq("id", membership.id);

    if (error) {
      setStatus("coaching-coach-status", error.message, "error");
      return;
    }

    await portal.logActivity(
      contact.id,
      "primary_coach_assigned",
      "Primary coach updated",
      coachId ? staffName(coachId) : "Unassigned",
      { membership_id: membership.id, coach_user_id: coachId }
    );

    setStatus("coaching-coach-status", "Primary coach saved.", "success");
    await refreshAll();
  }

  async function addGoal(event) {
    event.preventDefault();
    if (!membership || !access) return;

    const titleValue = el("coaching-goal-title").value.trim();
    if (!titleValue) return;

    setStatus("coaching-goal-status", "Adding goal...");
    const { error } = await client.from("client_goals").insert({
      contact_id: contact.id,
      household_id: access.household_id || null,
      membership_id: membership.id,
      scope: "individual",
      title: titleValue,
      description: el("coaching-goal-description").value.trim() || null,
      target_date: el("coaching-goal-date").value || null,
      priority: Number(el("coaching-goal-priority").value || 3),
      status: "active",
      created_by_user_id: portal.currentUserId(),
      created_by_type: "staff"
    });

    if (error) {
      setStatus("coaching-goal-status", error.message, "error");
      return;
    }

    event.currentTarget.reset();
    el("coaching-goal-priority").value = "3";
    setStatus("coaching-goal-status", "Goal added.", "success");
    await refreshAll();
  }

  async function updateGoal(id, statusValue) {
    const payload = {
      status: statusValue,
      updated_at: new Date().toISOString()
    };
    if (statusValue === "completed") payload.completed_at = new Date().toISOString();

    const { error } = await client.from("client_goals").update(payload).eq("id", id);
    if (error) {
      window.alert(error.message);
      return;
    }
    await refreshAll();
  }

  async function addHabit(event) {
    event.preventDefault();
    const submit = el("coaching-add-habit");
    const sameContact = captureContact();
    const request = habitWrite;
    const current = () => sameContact() && request === habitWrite;
    const editing = habitEdit;
    if (!current() || !membership || submit.disabled || permissionsRefreshing || !portal.hasPermission("coaching.manage")) return;

    const titleValue = el("coaching-habit-title").value.trim();
    if (!titleValue) return;

    const details = {
      title: titleValue,
      category: el("coaching-habit-category").value.trim() || null,
      frequency: el("coaching-habit-frequency").value,
      target_per_period: Number(el("coaching-habit-target").value),
      unit: el("coaching-habit-unit").value.trim() || null
    };
    if (!event.currentTarget.reportValidity()) return;
    setStatus("coaching-habit-status", editing ? "Saving changes…" : "Adding habit…");
    submit.disabled = true;
    el("coaching-cancel-habit").disabled = true;
    try {
      const { error, data } = editing
        ? await client.rpc("edit_coaching_habit", {
          p_contact_id: contact.id, p_habit_id: editing.id, p_updated_at: editing.updated_at,
          p_title: details.title, p_category: details.category, p_frequency: details.frequency,
          p_target: details.target_per_period, p_unit: details.unit
        })
        : await client.from("client_habits").insert({
          ...details, contact_id: contact.id, membership_id: membership.id,
          status: "active", created_by: portal.currentUserId()
        });
      if (editing && !error && data !== editing.id) throw new Error("Unable to confirm the updated habit.");
      if (!current()) return;
      if (error) throw error;
    } catch (error) {
      if (current()) setStatus("coaching-habit-status", error.message || "Unable to save habit.", "error");
      return;
    } finally {
      if (current()) {
        submit.disabled = false;
        el("coaching-cancel-habit").disabled = false;
      }
    }

    resetHabitForm();
    const message = editing ? "Habit updated." : "Habit added.";
    setStatus("coaching-habit-status", message, "success");
    try {
      await refreshAll();
    } catch {
      if (sameContact() && !habitEdit) setStatus("coaching-habit-status", message + " Reopen the client record to refresh the list.", "success");
    }
  }

  async function updateHabit(id, statusValue) {
    const { error } = await client
      .from("client_habits")
      .update({ status: statusValue, updated_at: new Date().toISOString() })
      .eq("id", id);

    if (error) {
      window.alert(error.message);
      return;
    }
    await refreshAll();
  }

  async function addAssignment(event) {
    event.preventDefault();
    if (!membership) return;

    const titleValue = el("coaching-assignment-title").value.trim();
    if (!titleValue) return;

    setStatus("coaching-assignment-status", "Assigning...");
    const { error } = await client.from("client_assignments").insert({
      contact_id: contact.id,
      membership_id: membership.id,
      assigned_by: portal.currentUserId(),
      title: titleValue,
      instructions: el("coaching-assignment-instructions").value.trim() || null,
      assignment_type: el("coaching-assignment-type").value,
      due_at: fromDatetimeLocal(el("coaching-assignment-due").value),
      status: "assigned"
    });

    if (error) {
      setStatus("coaching-assignment-status", error.message, "error");
      return;
    }

    event.currentTarget.reset();
    el("coaching-assignment-type").value = "action";
    setStatus("coaching-assignment-status", "Assignment added to the Member Dashboard.", "success");
    await refreshAll();
  }

  async function updateAssignment(id, statusValue) {
    const { error } = await client
      .from("client_assignments")
      .update({ status: statusValue, updated_at: new Date().toISOString() })
      .eq("id", id);

    if (error) {
      window.alert(error.message);
      return;
    }
    await refreshAll();
  }

  function beginCheckinReview(row) {
    if (!canReadCheckins() || !portal.hasPermission("coaching.manage")) return;
    el("coaching-review-checkin-id").value = row.id;
    el("coaching-checkin-response").value = row.coach_response || "";
    el("coaching-checkin-review-form").classList.remove("hidden");
    el("coaching-checkin-response").focus();
  }

  async function reviewCheckin(event) {
    event.preventDefault();
    const id = el("coaching-review-checkin-id").value;
    if (!id || !canReadCheckins() || !portal.hasPermission("coaching.manage")) return;
    const contactId = contact.id;
    const current = captureContact();
    const request = weeklyCheckinLoad;
    const canContinue = () => current() && request === weeklyCheckinLoad && canReadCheckins() &&
      portal.hasPermission("coaching.manage");

    setStatus("coaching-checkin-status", "Saving review...");
    const now = new Date().toISOString();
    const { data, error } = await client.from("client_checkins").update({
      status: "reviewed",
      reviewed_at: now,
      reviewed_by: portal.currentUserId(),
      coach_response: el("coaching-checkin-response").value.trim() || null,
      updated_at: now
    }).eq("id", id).eq("contact_id", contactId).eq("status", "submitted").select("id").maybeSingle();
    if (!canContinue()) return;
    if (error || data?.id !== id) {
      setStatus("coaching-checkin-status", "Could not confirm this review. Reopen Coaching to check its status.", "error");
      return;
    }

    await client.from("follow_up_tasks")
      .update({ status: "completed", completed_at: now })
      .eq("contact_id", contactId)
      .eq("title", "Review client weekly check-in")
      .eq("status", "open");

    if (!canContinue()) return;
    await portal.logActivity(
      contactId,
      "weekly_checkin_reviewed",
      "Weekly check-in reviewed",
      null,
      { checkin_id: id, reviewed_by: portal.currentUserId() }
    );

    if (!canContinue()) return;
    setStatus("coaching-checkin-status", "Check-in reviewed.", "success");
    await refreshAll();
  }

  // A request can stall before fetch (e.g. while obtaining a session token).
  // Bound the entire operation as well as cancelling an in-flight HTTP request.
  async function bookingRequest(ms, send) {
    const controller = new AbortController();
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = window.setTimeout(() => {
        controller.abort();
        reject(new Error("Booking confirmation timed out"));
      }, ms);
    });
    try {
      return await Promise.race([send(controller.signal), timeout]);
    } finally {
      window.clearTimeout(timer);
    }
  }

  async function saveSession(row, secondary, retry, current) {
    // A write may commit even if its HTTP response never arrives. Reserve the
    // last 3s of the 15s deadline for one read, never a second insert.
    const result = await bookingRequest(12000, signal => secondary
      ? client.rpc("save_contact_appointment", {
          p_item_type: "coaching_session", p_booking: row, p_secondary_email: secondary
        }).abortSignal(signal)
      : client.from("coaching_sessions").insert(row).select().abortSignal(signal).single()
    ).catch(() => null);
    if (result?.data?.id === row.id && !result.error) return result;
    if (result?.error?.code && !(retry && result.error.code === "23505")) return result;
    if (!current() || !portal.hasPermission("coaching.view")) return {};

    setStatus("coaching-session-status", "Checking whether this session was saved…");
    const { data, error } = await bookingRequest(3000, signal =>
      client.from(secondary ? "staff_coaching_sessions" : "coaching_sessions").select("*")
        .eq("id", row.id).eq("contact_id", row.contact_id).eq("created_by", row.created_by)
        .abortSignal(signal).maybeSingle()
    );
    if (error || data?.id !== row.id || data.status !== "scheduled" ||
        data.contact_id !== row.contact_id || data.created_by !== row.created_by ||
        data.coach_user_id !== row.coach_user_id || (secondary && data.secondary_email !== secondary) ||
        Date.parse(data.scheduled_start) !== Date.parse(row.scheduled_start)) {
      throw new Error("No matching session confirmation");
    }
    return { data };
  }

  async function scheduleSession(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector("button[type=submit]");
    const current = captureContact();
    if (!membership || !current() || button.disabled || !portal.hasPermission("coaching.manage")) return;

    const coachId = el("coaching-session-coach").value;
    const start = fromDatetimeLocal(el("coaching-session-start").value);
    if (!coachId || !start) {
      setStatus("coaching-session-status", "Choose a coach and session start time.", "error");
      return;
    }

    let meeting, secondary;
    try {
      meeting = portal.scheduling.location("coaching");
      secondary = portal.scheduling.secondaryEmail("coaching", contact.email);
    } catch (error) {
      setStatus("coaching-session-status", error.message, "error");
      return;
    }
    const end = fromDatetimeLocal(el("coaching-session-end").value);
    if (end && end <= start) {
      setStatus("coaching-session-status", "Choose an end time after the start.", "error");
      return;
    }
    const nextNumber = sessions.length
      ? Math.max(...sessions.map((row) => Number(row.session_number || 0))) + 1
      : 1;

    const fields = {
      contact_id: contact.id,
      membership_id: membership.id,
      coach_user_id: coachId,
      session_number: nextNumber,
      status: "scheduled",
      scheduled_start: start,
      scheduled_end: end,
      format: el("coaching-session-format").value || null,
      location_url: meeting,
      client_agenda: el("coaching-session-agenda").value.trim() || null,
      created_by: portal.currentUserId()
    };
    const key = JSON.stringify([fields, secondary]);
    const retry = pendingSession?.key === key;
    if (!retry) pendingSession = { key, id: crypto.randomUUID() };
    const id = pendingSession.id;
    button.disabled = true;
    setStatus("coaching-session-status", "Scheduling session...");
    let saved = false;
    try {
      const { data, error } = await saveSession({ ...fields, id }, secondary, retry, current);
      if (!current() || !portal.hasPermission("coaching.view")) return;
      if (error?.code && error.code !== "23505") {
        const message = error.code === "23P01" ? "This coach already has a booking at that time."
          : error.code === "42501" ? "You do not have permission to schedule this session."
          : error.message?.startsWith("Over capacity.") ? error.message
          : "Session could not be scheduled. Check the booking details and try again.";
        setStatus("coaching-session-status", message, "error");
        return;
      }
      if (error || data?.id !== id) throw new Error("No session confirmation");
      saved = true;
      pendingSession = null;
      sessions = [data, ...sessions.filter(row => row.id !== id)].slice(0, 15);
      form.reset();
      populateCoachSelect(el("coaching-session-coach"), membership.assigned_coach_id || portal.currentUserId() || "");
      portal.scheduling.prepare("coaching", contact.id);
      renderSessions();
      setStatus("coaching-session-status", "Coaching session scheduled. View it on the Team Calendar.", "success");
      // Dashboard refresh is independent of the confirmed write.
      void portal.loadDashboard().catch(() => {});
    } catch {
      if (current()) setStatus("coaching-session-status", saved
        ? "Session saved. Refresh the Team Calendar to see it."
        : "Could not confirm this booking. Check the Team Calendar or retry with the same details.", saved ? "success" : "error");
    } finally {
      if (current()) {
        button.disabled = false;
        if (!portal.hasPermission("coaching.view")) setStatus("coaching-session-status", "");
      }
    }
  }

  async function updateSession(id, statusValue) {
    const payload = {
      status: statusValue,
      updated_at: new Date().toISOString()
    };
    if (statusValue === "completed") payload.completed_at = new Date().toISOString();

    const { error } = await client.from("coaching_sessions").update(payload).eq("id", id);
    if (error) {
      window.alert(error.message);
      return;
    }
    await refreshAll();
  }

  async function saveNote(event) {
    event.preventDefault();
    const sessionId = el("coaching-note-session").value;
    const noteText = el("coaching-note-text").value.trim();

    if (!sessionId || !noteText) {
      setStatus("coaching-note-status", "Choose a session and enter a note.", "error");
      return;
    }

    setStatus("coaching-note-status", "Saving private note...");
    const { error } = await client.from("coaching_session_notes").insert({
      session_id: sessionId,
      contact_id: contact.id,
      author_user_id: portal.currentUserId(),
      note_type: el("coaching-note-type").value,
      note: noteText,
      private: true
    });

    if (error) {
      setStatus("coaching-note-status", error.message, "error");
      return;
    }

    el("coaching-note-text").value = "";
    setStatus("coaching-note-status", "Private coaching note saved.", "success");
    await refreshAll();
  }

  function resetContact() {
    contactVersion++;
    contact = null;
    access = null;
    membership = null;
    summary = null;
    goals = [];
    habits = [];
    assignments = [];
    progress = [];
    metricCatalog = [];
    sessions = [];
    pendingSession = null;
    notes = [];
    coachCapacity = [];
    el("coaching-session-form").reset();
    el("coaching-session-list").replaceChildren();
    el("coaching-session-form").querySelector("button[type=submit]").disabled = false;
    setStatus("coaching-session-status", "");
    el("coaching-habit-list").replaceChildren();
    resetHabitForm();
    setStatus("client-coaching-status", "");
    el("client-coaching-section").classList.add("hidden");
    closeModal();
  }

  document.addEventListener("ra:contact-opened", (event) => {
    resetContact();
    contact = event.detail.contact;
    const current = captureContact();
    loadCoaching(event.detail.contactId).catch((error) => {
      if (!current()) return;
      console.error("Coaching workspace load failed", error);
      setStatus("client-coaching-status", error.message || "Coaching data could not be loaded.", "error");
    });
  });
  document.addEventListener("ra:contact-closed", resetContact);
  function pauseCheckinReview() {
    permissionsRefreshing = true;
    resetDelivery();
    clearHabitCheckins();
    clearWeeklyCheckins();
    el("coaching-habit-checkin-section").classList.add("hidden");
  }
  document.addEventListener("ra:staff-access-refreshing", pauseCheckinReview);
  document.addEventListener("ra:permissions-refresh", pauseCheckinReview);
  document.addEventListener("ra:staff-access-reset", resetContact);
  document.addEventListener("ra:permissions-loaded", () => {
    permissionsRefreshing = false;
    if (el("coaching-modal").classList.contains("hidden")) return;
    if (!portal.hasPermission("coaching.view")) {
      closeModal();
      return;
    }
    showDelivery();
    el("coaching-habit-form").classList.toggle("hidden", !portal.hasPermission("coaching.manage"));
    if (!portal.hasPermission("coaching.manage")) resetHabitForm();
    renderHabits();
    loadHabitCheckins();
    if (!canReadCheckins() || !portal.hasPermission("coaching.manage") ||
        !el("coaching-review-checkin-id").value) loadWeeklyCheckins();
  });

  el("client-manage-coaching").addEventListener("click", () => openModal(false));
  el("client-schedule-session").addEventListener("click", () => openModal(true));
  document.querySelectorAll("[data-coaching-close]").forEach((node) => node.addEventListener("click", closeModal));

  el("coaching-save-coach").addEventListener("click", saveCoach);
  el("coach-ping-form").addEventListener("submit", deliver);
  el("coach-content-form").addEventListener("submit", deliver);
  el("coach-content-search").addEventListener("input", () => findContent(250));
  el("coach-content-item").addEventListener("change", () => setStatus("coach-content-status", ""));
  el("coaching-goal-form").addEventListener("submit", addGoal);
  el("coaching-habit-form").addEventListener("submit", addHabit);
  el("coaching-habit-frequency").addEventListener("change", habitScheduleLabel);
  el("coaching-cancel-habit").addEventListener("click", resetHabitForm);
  el("coaching-assignment-form").addEventListener("submit", addAssignment);
  el("coaching-checkin-review-form").addEventListener("submit", reviewCheckin);
  el("coaching-review-cancel").addEventListener("click", () => el("coaching-checkin-review-form").classList.add("hidden"));
  el("coaching-session-form").addEventListener("submit", scheduleSession);
  el("coaching-note-form").addEventListener("submit", saveNote);

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !el("coaching-modal").classList.contains("hidden")) closeModal();
  });
})();
