(() => {
  "use strict";

  const portal = window.RA_PORTAL;
  if (!portal) return;

  function today() {
    const now = new Date();
    const pad = n => String(n).padStart(2, "0");
    return [now.getFullYear(), pad(now.getMonth() + 1), pad(now.getDate())].join("-");
  }

  const habitFields = `
    <label>Habit<input name="title" maxlength="220" required></label>
    <div class="coaching-form-grid">
      <label>Frequency<select name="frequency">
        <option value="daily">Daily</option><option value="weekly">Weekly</option><option value="custom">Custom</option>
      </select></label>
      <label>Target per period<input name="target" type="number" min="0.1" step="0.1" value="1" required></label>
      <label>Unit<input name="unit" maxlength="60" placeholder="e.g. minutes"></label>
      <label>Start date<input name="date" type="date" required></label>
    </div>`;
  const workoutFields = `
    <label>Published workout<select name="workout" required></select></label>
    <label>Scheduled date<input name="date" type="date" required></label>
    <label>Instructions for this client<textarea name="notes" rows="3" maxlength="3000" placeholder="Sets, repetitions or adjustments for this session"></textarea></label>`;

  async function open(detail) {
    const { action, contactId, panel, signal } = detail;
    const isHabit = action === "habits";
    if (!isHabit && action !== "workouts") return;
    if (!panel || !contactId || !signal || signal.aborted) return;
    const session = portal.captureStaffSession();
    const current = () => !signal.aborted && session && portal.isStaffSessionCurrent(session);

    const status = document.createElement("p");
    status.className = "form-status";
    status.setAttribute("role", "status");
    panel.replaceChildren(status);
    if (!current() || !portal.hasPermission("coaching.manage")) {
      status.textContent = "Coaching permission is required to assign a program.";
      return;
    }
    const client = portal.authClient;
    const args = { p_contact_id: contactId, p_area: action };
    const read = () => client.rpc("get_coach_activity_programming", args);
    status.textContent = isHabit ? "Loading habits…" : "Loading workouts…";
    let state;
    try {
      const result = await read();
      if (!current()) return;
      if (result.error) throw result.error;
      state = result.data;
      if (!state?.membership_id || !Array.isArray(state.items)) throw Error();
    } catch (error) {
      if (!current()) return;
      if (error?.code === "42501") status.textContent = "You do not have coaching access to this client.";
      else if (error?.code === "22023") status.textContent = error.message;
      else status.textContent = "Could not load this client’s program. Reopen the section to try again.";
      return;
    }

    const form = document.createElement("form");
    form.id = isHabit ? "coach-program-habit" : "coach-program-workout";
    form.className = "coaching-form";
    form.innerHTML = isHabit ? habitFields : workoutFields;
    const fields = form.elements;
    fields.date.value = today();
    if (!isHabit) {
      for (const workout of state.templates || []) {
        const option = document.createElement("option");
        option.value = workout.id;
        option.textContent = workout.title;
        fields.workout.append(option);
      }
    }
    const submit = document.createElement("button");
    submit.className = "primary-button compact-action";
    submit.type = "submit";
    submit.textContent = isHabit ? "Assign habit" : "Schedule workout";
    form.append(submit);
    const heading = document.createElement("h3");
    heading.textContent = isHabit ? "Active habits" : "Scheduled workouts";
    const list = document.createElement("ul");
    function renderItems(items) {
      list.replaceChildren();
      for (const item of items) {
        const row = document.createElement("li");
        const cadence = isHabit ? [item.frequency, item.target, item.unit].filter(Boolean).join(" · ") : item.date;
        row.textContent = item.title + (cadence ? " — " + cadence : "");
        if (item.notes) {
          const notes = document.createElement("p");
          notes.textContent = item.notes;
          row.append(notes);
        }
        list.append(row);
      }
      if (!items.length) {
        const empty = document.createElement("li");
        empty.textContent = isHabit ? "No active habits." : "No workouts scheduled.";
        list.append(empty);
      }
    }
    renderItems(state.items);
    status.textContent = "";
    panel.replaceChildren(form, status, heading, list);
    if (!isHabit && !fields.workout.options.length) {
      submit.disabled = true;
      status.textContent = "Publish a workout in the program library to schedule it here.";
      return;
    }

    let request = null;
    let saving = false;
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (!current() || saving || !portal.hasPermission("coaching.manage") || !form.reportValidity()) return;
      const input = Object.fromEntries(new FormData(form));
      if (isHabit && !input.title.trim()) {
        status.textContent = "Enter a habit name.";
        fields.title.focus();
        return;
      }
      // Keep the same operation ID when the server response is interrupted.
      const signature = JSON.stringify(input);
      if (request?.signature !== signature) request = { signature, id: crypto.randomUUID() };
      saving = true;
      submit.disabled = true;
      status.textContent = "Saving…";
      try {
        if (isHabit) {
          const habit = { id: request.id, contact_id: contactId, membership_id: state.membership_id,
            title: input.title.trim(), frequency: input.frequency, target_per_period: Number(input.target),
            unit: input.unit.trim() || null, starts_on: input.date, status: "active", created_by: portal.currentUserId() };
          const result = await client.from("client_habits").insert(habit);
          if (result.error?.code === "23505") {
            const check = await client.from("client_habits").select("id").eq("id", request.id)
              .eq("contact_id", contactId).eq("created_by", habit.created_by).maybeSingle();
            if (check.error || !check.data) throw result.error;
          } else if (result.error) throw result.error;
        } else {
          const result = await client.rpc("schedule_coach_client_workout", {
            p_contact_id: contactId, p_workout_id: input.workout, p_scheduled_date: input.date, p_assignment_id: request.id,
            p_notes: input.notes.trim() || null
          });
          if (result.error || result.data !== request.id) throw result.error || Error();
        }
        if (!current()) return;
        request = null;
        form.reset();
        fields.date.value = today();
        status.textContent = isHabit ? "Habit assigned." : "Workout scheduled.";
        document.dispatchEvent(new CustomEvent("ra:coach-programming-saved", { detail: { contactId } }));
        const refresh = await read();
        if (!current()) return;
        if (refresh.error || !Array.isArray(refresh.data?.items)) {
          status.textContent += " Reopen this section to refresh the list.";
        } else renderItems(refresh.data.items);
      } catch (error) {
        if (!current()) return;
        status.textContent = error?.code === "42501" ? "Coaching access to this client is unavailable." :
          error?.code === "22023" ? error.message : "Could not confirm the save. Try again.";
      } finally {
        saving = false;
        if (current()) submit.disabled = false;
      }
    }, { signal });
  }

  document.addEventListener("ra:coach-programming-open", event => {
    if (event.detail) void open(event.detail);
  });
})();
