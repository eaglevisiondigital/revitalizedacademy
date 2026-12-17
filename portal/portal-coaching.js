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
  let checkins = [];
  let progress = [];
  let metricCatalog = [];
  let checkinFieldMap = new Map();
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
    clearHabitCheckins();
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
      checkinsResult,
      progressResult,
      metricResult,
      fieldResult,
      sessionsResult,
      notesResult,
      capacityResult
    ] = await Promise.all([
      client.from("client_memberships").select("*").eq("id", nextAccess.membership_id).maybeSingle(),
      client.from("admin_client_coaching_summary").select("*").eq("contact_id", contactId).maybeSingle(),
      client.from("client_goals").select("*").eq("contact_id", contactId).order("priority").order("created_at", { ascending: false }),
      client.from("client_habits").select("*").eq("contact_id", contactId).order("created_at", { ascending: false }),
      client.from("client_assignments").select("*").eq("contact_id", contactId).order("created_at", { ascending: false }),
      client.from("client_checkins").select("*").eq("contact_id", contactId).order("created_at", { ascending: false }).limit(8),
      client.from("progress_entries").select("*").eq("contact_id", contactId).order("recorded_at", { ascending: false }).limit(20),
      client.from("progress_metric_catalog").select("*").eq("active", true).order("display_order"),
      client.from("checkin_template_fields").select("field_key,label,display_order").order("display_order"),
      client.from("coaching_sessions").select("*").eq("contact_id", contactId).order("scheduled_start", { ascending: false }).limit(15),
      client.from("coaching_session_notes").select("*").eq("contact_id", contactId).order("created_at", { ascending: false }).limit(20),
      client.from("admin_coach_capacity").select("*")
    ]);

    if (!current() || request !== coachingLoad) return false;
    const failed = [
      membershipResult,summaryResult,goalsResult,habitsResult,assignmentsResult,
      checkinsResult,progressResult,metricResult,fieldResult,sessionsResult,notesResult,capacityResult
    ].find((result) => result.error);

    if (failed?.error) throw failed.error;

    access = nextAccess;
    membership = membershipResult.data || null;
    summary = summaryResult.data || null;
    goals = goalsResult.data || [];
    habits = habitsResult.data || [];
    assignments = assignmentsResult.data || [];
    checkins = checkinsResult.data || [];
    progress = progressResult.data || [];
    metricCatalog = metricResult.data || [];
    checkinFieldMap = new Map((fieldResult.data || []).map((row) => [row.field_key, row.label]));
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

  function responseLabel(key) {
    return checkinFieldMap.get(key) || title(key);
  }

  function renderCheckins() {
    const list = el("coaching-checkin-list");
    list.replaceChildren();

    if (!checkins.length) {
      list.append(empty("No weekly check-ins submitted yet."));
      return;
    }

    checkins.slice(0,5).forEach((row) => {
      const item = document.createElement("div");
      item.className = "coaching-item";
      const top = document.createElement("div");
      top.className = "coaching-item-top";
      const heading = document.createElement("strong");
      heading.textContent = row.period_start
        ? "Week of " + portal.formatDate(row.period_start)
        : "Weekly check-in";
      const badge = document.createElement("span");
      badge.className = "coaching-badge" + (row.status === "reviewed" ? " completed" : " review");
      badge.textContent = title(row.status);
      top.append(heading, badge);
      item.append(top);

      Object.entries(row.responses || {}).forEach(([key, value]) => {
        if (value === "" || value === null || value === undefined) return;
        const p = document.createElement("p");
        p.textContent = responseLabel(key) + ": " + String(value);
        item.append(p);
      });

      if (row.coach_response) {
        const response = document.createElement("div");
        response.className = "coaching-response";
        response.textContent = "Coach response: " + row.coach_response;
        item.append(response);
      }

      if (row.status === "submitted") {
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

  function editSessionTime(row, actions, trigger) {
    const sameContact = captureContact();
    const canEdit = () => sameContact() && !permissionsRefreshing && contact?.id === row.contact_id &&
      portal.hasPermission("coaching.view") && portal.hasPermission("coaching.manage");
    if (!canEdit() || !actions.isConnected) return;
    const form = document.createElement("form");
    form.className = "coaching-form";
    form.setAttribute("aria-label", "Reschedule coaching session");
    form.innerHTML = `
      <small></small>
      <div class="coaching-form-grid">
        <label><span>New start</span><input name="start" type="datetime-local" required></label>
        <label><span>New end</span><input name="end" type="datetime-local"></label>
      </div>
      <div class="coaching-inline-row">
        <button type="submit" class="primary-button compact-action">Save new time</button>
        <button type="button" class="secondary-button compact-action">Discard changes</button>
      </div>
      <p class="form-status" role="status"></p>`;
    form.querySelector("small").textContent = "Times in " + Intl.DateTimeFormat().resolvedOptions().timeZone;
    const { start, end } = form.elements;
    const save = form.querySelector("[type=submit]");
    const status = form.querySelector("[role=status]");
    start.value = toDatetimeLocal(row.scheduled_start);
    end.value = toDatetimeLocal(row.scheduled_end);
    end.required = Boolean(row.scheduled_end);
    const duration = Date.parse(row.scheduled_end) - Date.parse(row.scheduled_start);
    start.addEventListener("change", () => {
      if (start.value && duration > 0) end.value = toDatetimeLocal(Date.parse(start.value) + duration);
    });
    form.querySelector("[type=button]").addEventListener("click", () => {
      form.replaceWith(actions);
      trigger.focus();
    });
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (save.disabled || !form.isConnected || !canEdit()) return;
      const from = fromDatetimeLocal(start.value);
      const to = fromDatetimeLocal(end.value);
      if (!from || toDatetimeLocal(from) !== start.value || toDatetimeLocal(to) !== end.value) {
        status.textContent = "Choose a valid local date and time.";
        return;
      }
      if ((end.required && !to) || (to && to <= from)) {
        status.textContent = "Choose an end time after the start.";
        return;
      }
      if (start.value === toDatetimeLocal(row.scheduled_start) && end.value === toDatetimeLocal(row.scheduled_end)) {
        status.textContent = "Choose a different time.";
        return;
      }
      for (const field of form.elements) field.disabled = true;
      status.textContent = "Saving new time…";
      try {
        // Compare against the row the coach opened. Never overwrite another
        // edit, revive a cancelled session or retry through the booking form.
        const result = await bookingRequest(12000, signal => {
          let update = client.from("coaching_sessions")
            .update({scheduled_start: from, scheduled_end: to, updated_at: new Date().toISOString()})
            .eq("id", row.id).eq("contact_id", row.contact_id).eq("status", "scheduled")
            .eq("coach_user_id", row.coach_user_id).eq("updated_at", row.updated_at);
          for (const key of ["scheduled_start", "scheduled_end"]) {
            update = row[key] == null ? update.is(key, null) : update.eq(key, row[key]);
          }
          return update.select("*").abortSignal(signal).maybeSingle();
        }).catch(() => null);
        if (!canEdit()) return;
        if (result?.error?.code) {
          const { error } = result;
          status.textContent = error.code === "23P01" ? "This coach already has a booking at that time."
            : error.code === "42501" ? "You do not have permission to reschedule this session."
            : error.message?.startsWith("Over capacity.") ? error.message
            : "Could not reschedule. Check the time and try again.";
          return;
        }
        let saved = result?.data;
        if (!result || result.error) {
          status.textContent = "Checking whether the new time was saved…";
          const read = await bookingRequest(3000, signal => client.from("coaching_sessions")
            .select("*").eq("id", row.id).eq("contact_id", row.contact_id)
            .abortSignal(signal).maybeSingle());
          if (!canEdit()) return;
          if (read.error) throw new Error("Session could not be read");
          saved = read.data;
        }
        if (!saved || saved.id !== row.id || saved.contact_id !== row.contact_id ||
            saved.coach_user_id !== row.coach_user_id || saved.status !== "scheduled" ||
            Date.parse(saved.scheduled_start) !== Date.parse(from) ||
            (to ? Date.parse(saved.scheduled_end) !== Date.parse(to) : saved.scheduled_end != null)) {
          status.textContent = "The session changed or is unavailable. Reload before trying again.";
          return;
        }
        sessions = sessions.map(session => session.id === saved.id ? saved : session);
        renderSessions(saved.id);
        renderNotes();
        void portal.loadDashboard().catch(() => {});
      } catch {
        if (canEdit()) status.textContent = "Could not confirm the new time. Reload to check the session.";
      } finally {
        for (const field of form.elements) field.disabled = false;
      }
    });
    actions.replaceWith(form);
    start.focus();
  }

  function renderSessions(rescheduledId) {
    const list = el("coaching-session-list");
    list.replaceChildren();
    const sessionSelect = el("coaching-note-session");
    const noteSession = sessionSelect.value;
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
    if (rescheduledId && sessions.some(session => session.id === noteSession)) sessionSelect.value = noteSession;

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

      if (row.client_agenda) {
        const p = document.createElement("p");
        p.textContent = row.client_agenda;
        item.append(p);
      }

      const actions = document.createElement("div");
      actions.className = "coaching-item-actions";

      if (row.status === "scheduled" && portal.hasPermission("coaching.manage")) {
        const edit = document.createElement("button");
        edit.type = "button";
        edit.textContent = "Reschedule";
        edit.addEventListener("click", () => editSessionTime(row, actions, edit));
        actions.append(edit);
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
      if (row.id === rescheduledId) {
        const message = document.createElement("p");
        message.className = "form-status success";
        message.setAttribute("role", "status");
        message.tabIndex = -1;
        message.textContent = "Session rescheduled.";
        item.append(message);
        message.focus();
      }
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

  function renderManager() {
    if (!membership) return;

    el("coaching-habit-form").classList.toggle("hidden", !portal.hasPermission("coaching.manage"));
    populateCoachSelect(el("coaching-primary-coach"), membership.assigned_coach_id || "");
    populateCoachSelect(el("coaching-session-coach"), membership.assigned_coach_id || portal.currentUserId() || "");
    el("coaching-session-form").classList.toggle("hidden", !portal.hasPermission("coaching.manage"));
    if (portal.hasPermission("coaching.manage")) portal.scheduling?.prepare("coaching",contact.id);
    renderGoals();
    renderHabits();
    renderAssignments();
    renderCheckins();
    renderProgress();
    renderSessions();
    renderNotes();
    el("coaching-checkin-review-form").classList.add("hidden");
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
    el("coaching-review-checkin-id").value = row.id;
    el("coaching-checkin-response").value = row.coach_response || "";
    el("coaching-checkin-review-form").classList.remove("hidden");
    el("coaching-checkin-response").focus();
  }

  async function reviewCheckin(event) {
    event.preventDefault();
    const id = el("coaching-review-checkin-id").value;
    if (!id) return;

    setStatus("coaching-checkin-status", "Saving review...");
    const now = new Date().toISOString();
    const { error } = await client.from("client_checkins").update({
      status: "reviewed",
      reviewed_at: now,
      reviewed_by: portal.currentUserId(),
      coach_response: el("coaching-checkin-response").value.trim() || null,
      updated_at: now
    }).eq("id", id);

    if (error) {
      setStatus("coaching-checkin-status", error.message, "error");
      return;
    }

    await client.from("follow_up_tasks")
      .update({ status: "completed", completed_at: now })
      .eq("contact_id", contact.id)
      .eq("title", "Review client weekly check-in")
      .eq("status", "open");

    await portal.logActivity(
      contact.id,
      "weekly_checkin_reviewed",
      "Weekly check-in reviewed",
      null,
      { checkin_id: id, reviewed_by: portal.currentUserId() }
    );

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

  async function saveSession(row, retry, current) {
    // A write may commit even if its HTTP response never arrives. Reserve the
    // last 3s of the 15s deadline for one read, never a second insert.
    const result = await bookingRequest(12000, signal =>
      client.from("coaching_sessions").insert(row).select().abortSignal(signal).single()
    ).catch(() => null);
    if (result?.data?.id === row.id && !result.error) return result;
    if (result?.error?.code && !(retry && result.error.code === "23505")) return result;
    if (!current() || !portal.hasPermission("coaching.view")) return {};

    setStatus("coaching-session-status", "Checking whether this session was saved…");
    const { data, error } = await bookingRequest(3000, signal =>
      client.from("coaching_sessions").select("*")
        .eq("id", row.id).eq("contact_id", row.contact_id).eq("created_by", row.created_by)
        .abortSignal(signal).maybeSingle()
    );
    if (error || data?.id !== row.id || data.status !== "scheduled" ||
        data.contact_id !== row.contact_id || data.created_by !== row.created_by ||
        data.coach_user_id !== row.coach_user_id ||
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

    let meeting;
    try {
      meeting = portal.scheduling.location("coaching");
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
    const key = JSON.stringify(fields);
    const retry = pendingSession?.key === key;
    if (!retry) pendingSession = { key, id: crypto.randomUUID() };
    const id = pendingSession.id;
    button.disabled = true;
    setStatus("coaching-session-status", "Scheduling session...");
    let saved = false;
    try {
      const { data, error } = await saveSession({ ...fields, id }, retry, current);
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
    checkins = [];
    progress = [];
    metricCatalog = [];
    checkinFieldMap = new Map();
    sessions = [];
    pendingSession = null;
    notes = [];
    coachCapacity = [];
    el("coaching-session-form").reset();
    el("coaching-session-form").querySelector("button[type=submit]").disabled = false;
    setStatus("coaching-session-status", "");
    el("coaching-session-list").replaceChildren();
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
  function pauseHabitReview() {
    permissionsRefreshing = true;
    clearHabitCheckins();
    el("coaching-habit-checkin-section").classList.add("hidden");
  }
  document.addEventListener("ra:staff-access-refreshing", pauseHabitReview);
  document.addEventListener("ra:permissions-refresh", pauseHabitReview);
  document.addEventListener("ra:permissions-loaded", () => {
    permissionsRefreshing = false;
    if (el("coaching-modal").classList.contains("hidden")) return;
    if (!portal.hasPermission("coaching.view")) {
      closeModal();
      return;
    }
    el("coaching-habit-form").classList.toggle("hidden", !portal.hasPermission("coaching.manage"));
    if (!portal.hasPermission("coaching.manage")) resetHabitForm();
    el("coaching-session-form").classList.toggle("hidden", !portal.hasPermission("coaching.manage"));
    if (!portal.hasPermission("coaching.manage")) renderSessions();
    renderHabits();
    loadHabitCheckins();
  });

  el("client-manage-coaching").addEventListener("click", () => openModal(false));
  el("client-schedule-session").addEventListener("click", () => openModal(true));
  document.querySelectorAll("[data-coaching-close]").forEach((node) => node.addEventListener("click", closeModal));

  el("coaching-save-coach").addEventListener("click", saveCoach);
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
