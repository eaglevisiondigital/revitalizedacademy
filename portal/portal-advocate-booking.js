(() => {
  "use strict";

  const timeFormat = new Intl.DateTimeFormat(undefined, {
    weekday: "short", month: "short", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit", timeZoneName: "short"
  });
  const clockFormat = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", timeZoneName: "short" });
  const participantLabels = { advocate: "Health Advocate", client: "Client", host: "Host" };
  const bookingErrors = {
    SLOT_TAKEN: "Someone just booked that time. Choose another available time.",
    FOUNDER_UNAVAILABLE: "The selected host is unavailable for that time. Choose another available time.",
    BOOKER_INELIGIBLE: "This host’s booking access has changed. Choose another host.",
    MINIMUM_NOTICE: "That time no longer meets the minimum notice for this call. Choose a later time.",
    PURPOSE_UNAVAILABLE: "That call purpose is no longer available. Choose another call purpose.",
    INVALID_DETAILS: "Check the client details and required preparation answers, then try again."
  };

  function dateInputValue(date) {
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${date.getFullYear()}-${month}-${day}`;
  }

  function rangeForDate(date) {
    const [year, month, day] = date.split("-").map(Number);
    const start = new Date(year, month - 1, day);
    const end = new Date(year, month - 1, day + 7);
    if (Number.isNaN(start.getTime()) || dateInputValue(start) !== date) return null;
    return { p_range_start: start.toISOString(), p_range_end: end.toISOString() };
  }

  function fillOptions(select, placeholder, options) {
    const option = new Option(placeholder, "");
    select.replaceChildren(option, ...options.map(({ label, value }) => new Option(label, value)));
  }

  function purposeSummary(purpose) {
    const participants = (purpose.required_participants || []).map(role => participantLabels[role]).filter(Boolean);
    const parts = [`${purpose.duration_minutes} minutes`, purpose.location];
    if (participants.length) parts.push(`Participants: ${participants.join(", ")}`);
    return parts.filter(Boolean).join(" · ");
  }

  function slotTime(slot) {
    return `${timeFormat.format(new Date(slot.starts_at))} – ${clockFormat.format(new Date(slot.ends_at))}`;
  }

  function renderSlots(container, slots, prefix, onChoose) {
    container.replaceChildren();
    slots.forEach((slot, index) => {
      const row = document.createElement("label");
      row.className = "advocate-booking-slot";
      const input = document.createElement("input");
      input.type = "radio";
      input.name = `${prefix}-slot`;
      input.id = `${prefix}-slot-${index}`;
      input.dataset.startsAt = slot.starts_at;
      input.dataset.hostUserId = slot.host_user_id;
      const isRequest = slot.booking_mode === "request";
      input.dataset.bookingMode = isRequest ? "request" : "instant";
      input.addEventListener("change", () => onChoose(slot));
      const description = document.createElement("span");
      const mode = document.createElement("small");
      mode.className = "advocate-booking-mode";
      mode.textContent = isRequest ? "Host approval required" : "Instant booking";
      description.append(`${slotTime(slot)} · ${slot.host_name}`, mode);
      row.append(input, description);
      container.append(row);
    });
  }

  function renderPreparation(container, purpose) {
    container.replaceChildren();
    for (const question of purpose.preparation_questions || []) {
      const label = document.createElement("label");
      const answer = document.createElement("textarea");
      answer.rows = 2;
      answer.maxLength = 2000;
      answer.required = Boolean(question.required);
      answer.dataset.questionKey = question.key;
      label.append(question.label, answer);
      container.append(label);
    }
  }

  function formDetails(prefix) {
    return `
      <label for="${prefix}-client-name">Client name</label>
      <input id="${prefix}-client-name" data-client-name required maxlength="160" autocomplete="off">
      <label for="${prefix}-client-email">Client email</label>
      <input id="${prefix}-client-email" data-client-email type="email" required maxlength="254" autocomplete="off">
      <label for="${prefix}-notes">Booking notes <span class="advocate-booking-optional">(optional)</span></label>
      <textarea id="${prefix}-notes" data-booking-notes rows="3" maxlength="4000"></textarea>
      <div class="advocate-booking-preparation" data-preparation></div>`;
  }

  window.RVA_BOOKING_PREVIEW = {
    render(container, { purpose, hosts = purpose.hosts || [], slots = [] }) {
      container.innerHTML = `
        <div class="advocate-booking-fields">
          <label>Call purpose <select data-preview-purpose disabled></select></label>
          <p class="advocate-booking-description" data-preview-description></p>
          <p class="advocate-booking-description" data-preview-summary></p>
          <label>Host preference <select data-preview-host></select></label>
          <fieldset class="advocate-booking-slots"><legend>Available times</legend><div data-preview-slots></div></fieldset>
          <p class="panel-note" data-preview-empty>No available times in this preview.</p>
          <fieldset class="advocate-booking-details" data-preview-details hidden>
            <legend>Booking details</legend>
            ${formDetails("advocate-booking-preview")}
          </fieldset>
          <button class="primary-button" type="button" data-preview-action disabled>Confirm booking</button>
        </div>`;
      fillOptions(container.querySelector("[data-preview-purpose]"), purpose.title, []);
      container.querySelector("[data-preview-description]").textContent = purpose.description || "";
      container.querySelector("[data-preview-summary]").textContent = purposeSummary(purpose);
      const hostPreference = container.querySelector("[data-preview-host]");
      const details = container.querySelector("[data-preview-details]");
      const action = container.querySelector("[data-preview-action]");
      fillOptions(hostPreference, "First available", hosts.map(host => ({ value: host.user_id, label: host.display_name })));
      renderPreparation(container.querySelector("[data-preparation]"), purpose);
      function showTimes() {
        const matching = slots.filter(slot => !hostPreference.value || slot.host_user_id === hostPreference.value);
        details.hidden = true;
        action.textContent = "Confirm booking";
        container.querySelector("[data-preview-empty]").hidden = matching.length > 0;
        renderSlots(container.querySelector("[data-preview-slots]"), matching, "advocate-booking-preview", slot => {
          action.textContent = slot.booking_mode === "request" ? "Request booking" : "Confirm booking";
          details.hidden = false;
        });
      }
      hostPreference.addEventListener("change", showTimes);
      showTimes();
    }
  };

  const panel = document.getElementById("advocate-booking-panel");
  const portal = window.RA_PORTAL;
  if (!panel || !portal?.authClient) return;

  let active = false;
  let generation = 0;
  let openTimes;
  let showRequestOutcome;

  async function rpc(name, args) {
    const { data, error } = await portal.authClient.rpc(name, args);
    if (error) throw error;
    return data;
  }

  function reset() {
    active = false;
    generation += 1;
    openTimes = null;
    showRequestOutcome = null;
    panel.classList.add("hidden");
    panel.replaceChildren();
  }

  async function start() {
    if (active) return;
    active = true;
    const session = ++generation;
    const current = () => session === generation;
    panel.classList.remove("hidden");
    panel.innerHTML = `
      <div class="panel-heading"><h2 id="advocate-booking-title">Book a call</h2></div>
      <form class="advocate-booking-fields" autocomplete="off">
        <fieldset data-search disabled>
          <legend>Find a time</legend>
          <label for="advocate-booking-purpose">Call purpose</label>
          <select id="advocate-booking-purpose" required><option value="">Choose a call purpose</option></select>
          <p class="advocate-booking-description" data-description hidden></p>
          <p class="advocate-booking-description" data-summary hidden></p>
          <label for="advocate-booking-host">Host preference</label>
          <select id="advocate-booking-host" disabled><option value="">First available</option></select>
          <label for="advocate-booking-start-date">Starting date</label>
          <input id="advocate-booking-start-date" type="date" required disabled>
        </fieldset>
        <fieldset class="advocate-booking-slots" data-time-picker hidden>
          <legend>Available times</legend>
          <label class="advocate-booking-filter"><input type="checkbox" data-open-only> Show open blocks only</label>
          <p class="panel-note" data-slot-status role="status"></p>
          <div data-slots></div>
        </fieldset>
        <fieldset class="advocate-booking-details" data-details hidden disabled>
          <legend>Booking details</legend>
          ${formDetails("advocate-booking")}
          <button id="advocate-booking-confirm" class="primary-button" type="submit">Confirm booking</button>
        </fieldset>
      </form>
      <p id="advocate-booking-status" class="form-status" role="status" aria-live="polite"></p>
      <button class="secondary-button" data-reload type="button" hidden>Try again</button>
      <div id="advocate-booking-receipt" class="advocate-booking-receipt" hidden></div>`;

    const form = panel.querySelector("form");
    const search = panel.querySelector("[data-search]");
    const purposeChoice = panel.querySelector("#advocate-booking-purpose");
    const hostChoice = panel.querySelector("#advocate-booking-host");
    const startDate = panel.querySelector("#advocate-booking-start-date");
    const details = panel.querySelector("[data-details]");
    const clientName = details.querySelector("[data-client-name]");
    const clientEmail = details.querySelector("[data-client-email]");
    const notes = details.querySelector("[data-booking-notes]");
    const preparation = details.querySelector("[data-preparation]");
    const timePicker = panel.querySelector("[data-time-picker]");
    const slotStatus = panel.querySelector("[data-slot-status]");
    const slotList = panel.querySelector("[data-slots]");
    const openOnly = panel.querySelector("[data-open-only]");
    const confirm = panel.querySelector("#advocate-booking-confirm");
    const status = panel.querySelector("#advocate-booking-status");
    const reload = panel.querySelector("[data-reload]");
    const receipt = panel.querySelector("#advocate-booking-receipt");
    const purposeDescription = panel.querySelector("[data-description]");
    const purposeFacts = panel.querySelector("[data-summary]");
    const query = new URLSearchParams(window.location.search);
    const recovery = query.get("open") === "1" ? { purposeId: query.get("purpose"), hostId: query.get("host") } : null;
    openOnly.checked = Boolean(recovery);
    const today = dateInputValue(new Date());
    startDate.min = today;
    startDate.value = today;

    let purposes = [];
    let slotGeneration = 0;
    let choice = null;
    let booking = false;
    let recoveryOpened = false;

    function selectedPurpose() {
      return purposes.find(purpose => purpose.id === purposeChoice.value);
    }

    function setStatus(message = "", type = "") {
      status.textContent = message;
      status.className = `form-status ${type}`;
    }

    async function loadPurposes(message = "") {
      reload.hidden = true;
      setStatus("Loading call purposes…");
      try {
        const result = await rpc("rva_scheduling_list_purposes");
        if (!current()) return;
        purposes = result;
        fillOptions(purposeChoice, "Choose a call purpose", purposes.map(purpose => ({ value: purpose.id, label: purpose.title })));
        search.disabled = purposes.length === 0;
        setStatus(message || (purposes.length ? "" : "There are no call purposes available to book right now."), message ? "error" : "");
        if (recovery && !recoveryOpened && purposes.length) {
          recoveryOpened = true;
          openTimes(recovery);
        }
      } catch {
        if (!current()) return;
        setStatus("Call purposes could not be loaded. Try again.", "error");
        reload.hidden = false;
      }
    }

    async function loadSlots() {
      const request = ++slotGeneration;
      const purpose = selectedPurpose();
      const range = rangeForDate(startDate.value);
      choice = null;
      details.hidden = true;
      details.disabled = true;
      slotList.replaceChildren();
      timePicker.hidden = !purpose;
      if (!purpose) return;
      if (!range || !startDate.validity.valid) {
        slotStatus.textContent = "Choose a valid starting date to see available times.";
        return;
      }
      slotStatus.textContent = "Checking available times…";
      try {
        const slots = await rpc("rva_scheduling_list_slots", {
          p_purpose_id: purpose.id,
          p_host_user_id: hostChoice.value || null,
          ...range
        });
        if (!current() || request !== slotGeneration) return;
        const visible = openOnly.checked ? slots.filter(slot => slot.booking_mode !== "request") : slots;
        slotStatus.textContent = visible.length ? "" : openOnly.checked
          ? "No open blocks are available this week. Try another date or host."
          : "No times are available in this week. Try another date or host.";
        renderSlots(slotList, visible, "advocate-booking", slot => {
          clearReceipt();
          setStatus();
          choice = slot;
          confirm.textContent = slot.booking_mode === "request" ? "Request booking" : "Confirm booking";
          details.hidden = false;
          details.disabled = false;
        });
      } catch {
        if (!current() || request !== slotGeneration) return;
        slotStatus.textContent = "Available times could not be loaded. ";
        const retry = document.createElement("button");
        retry.type = "button";
        retry.className = "text-button";
        retry.textContent = "Try again";
        retry.addEventListener("click", loadSlots);
        slotStatus.append(retry);
      }
    }

    function clearReceipt() {
      receipt.hidden = true;
      receipt.replaceChildren();
      delete receipt.dataset.requestId;
    }

    function revealReceipt(confirmation, purpose) {
      const summary = document.createElement("strong");
      summary.textContent = `${purpose.title} with ${confirmation.host_name}`;
      const time = document.createElement("p");
      time.textContent = slotTime(confirmation);
      receipt.replaceChildren(summary, time);
      if (confirmation.status === "requested") {
        receipt.dataset.requestId = confirmation.id;
        const pending = document.createElement("p");
        pending.textContent = confirmation.request_expires_at
          ? `Awaiting host approval until ${timeFormat.format(new Date(confirmation.request_expires_at))}.`
          : "Awaiting host approval.";
        receipt.append(pending);
        receipt.hidden = false;
        return;
      }
      if (confirmation.location) {
        const location = document.createElement("p");
        location.textContent = confirmation.location;
        receipt.append(location);
      }
      if (/^https:\/\//i.test(confirmation.meeting_url || "")) {
        const meeting = document.createElement("a");
        meeting.textContent = "Join meeting";
        meeting.href = confirmation.meeting_url;
        meeting.target = "_blank";
        meeting.rel = "noopener noreferrer";
        receipt.append(meeting);
      }
      receipt.hidden = false;
    }

    function updatePurpose(hostId = "") {
      const purpose = selectedPurpose();
      clearReceipt();
      setStatus();
      fillOptions(hostChoice, "First available", (purpose?.hosts || []).map(host => ({ value: host.user_id, label: host.display_name })));
      if ([...hostChoice.options].some(option => option.value === hostId)) hostChoice.value = hostId;
      hostChoice.disabled = !purpose;
      startDate.disabled = !purpose;
      purposeDescription.textContent = purpose?.description || "";
      purposeDescription.hidden = !purposeDescription.textContent;
      purposeFacts.textContent = purpose ? purposeSummary(purpose) : "";
      purposeFacts.hidden = !purposeFacts.textContent;
      renderPreparation(preparation, purpose || {});
      loadSlots();
    }

    function updateTimes() {
      clearReceipt();
      setStatus();
      loadSlots();
    }

    purposeChoice.addEventListener("change", () => updatePurpose());
    hostChoice.addEventListener("change", updateTimes);
    startDate.addEventListener("change", updateTimes);
    openOnly.addEventListener("change", updateTimes);
    reload.addEventListener("click", () => void loadPurposes());

    openTimes = ({ purposeId, hostId }) => {
      if (!current() || booking) return;
      openOnly.checked = true;
      const purpose = purposes.find(item => item.id === purposeId);
      if (purpose?.hosts?.some(host => host.user_id === hostId)) {
        purposeChoice.value = purposeId;
        updatePurpose(hostId);
      } else {
        purposeChoice.value = "";
        updatePurpose();
        setStatus("Choose a call purpose to find an open block.");
      }
      purposeChoice.focus({ preventScroll: true });
      panel.scrollIntoView?.({ block: "start" });
    };

    showRequestOutcome = ({ id, status }) => {
      if (id !== receipt.dataset.requestId) return;
      const messages = {
        scheduled: "Booking approved and added to Calendar.",
        declined: "Booking request declined. Choose an open block to book instantly.",
        auto_declined: "Booking request expired. Choose an open block to book instantly."
      };
      if (!Object.hasOwn(messages, status)) return;
      clearReceipt();
      setStatus(messages[status], status === "scheduled" ? "success" : "");
    };

    form.addEventListener("submit", async event => {
      event.preventDefault();
      const purpose = selectedPurpose();
      if (booking || !choice || !purpose || !form.reportValidity()) return;

      const answers = Object.fromEntries([...preparation.querySelectorAll("[data-question-key]")].map(answer => [
        answer.dataset.questionKey, answer.value.trim()
      ]));
      const payload = { client_name: clientName.value.trim(), client_email: clientEmail.value.trim(), notes: notes.value.trim(), answers };
      if (!payload.client_name || [...preparation.querySelectorAll("textarea:required")].some(answer => !answer.value.trim())) {
        setStatus(bookingErrors.INVALID_DETAILS, "error");
        return;
      }

      booking = true;
      search.disabled = true;
      timePicker.disabled = true;
      details.disabled = true;
      setStatus(choice.booking_mode === "request" ? "Sending your request…" : "Confirming your booking…");
      try {
        const confirmation = await rpc("rva_scheduling_book", {
          p_purpose_id: purpose.id,
          p_host_user_id: choice.host_user_id,
          p_starts_at: choice.starts_at,
          p_details: payload
        });
        if (!current()) return;
        const pending = confirmation.status === "requested";
        revealReceipt(confirmation, purpose);
        setStatus(pending ? "Booking request sent. Awaiting host approval." : "Booking confirmed.", "success");
        clientName.value = "";
        clientEmail.value = "";
        notes.value = "";
        renderPreparation(preparation, purpose);
        const eventName = pending ? "ra:scheduling-requested" : "ra:scheduling-booked";
        document.dispatchEvent(new CustomEvent(eventName, { detail: { bookingId: confirmation.id } }));
        await loadSlots();
      } catch (error) {
        if (!current()) return;
        const code = error?.message;
        if (code === "PURPOSE_UNAVAILABLE") {
          purposeChoice.value = "";
          updatePurpose();
          await loadPurposes(bookingErrors[code]);
        } else if (Object.hasOwn(bookingErrors, code)) {
          setStatus(bookingErrors[code], "error");
          if (code !== "INVALID_DETAILS") await loadSlots();
        } else {
          setStatus("We couldn’t confirm the result. Check Calendar and Booking requests before trying again.", "error");
          await loadSlots();
        }
      } finally {
        if (current()) {
          booking = false;
          search.disabled = !purposes.length;
          timePicker.disabled = false;
          details.disabled = !choice;
        }
      }
    });

    await loadPurposes();
  }

  function onAccess(access) {
    if (!access?.member && (access?.book ?? access?.advocate)) start();
    else reset();
  }

  document.addEventListener("ra:scheduling-access", event => onAccess(event.detail));
  document.addEventListener("ra:staff-access-reset", reset);
  document.addEventListener("ra:scheduling-open-times", event => openTimes?.(event.detail));
  document.addEventListener("ra:scheduling-request-status", event => showRequestOutcome?.(event.detail));
  onAccess(portal.schedulingAccess?.());
})();
