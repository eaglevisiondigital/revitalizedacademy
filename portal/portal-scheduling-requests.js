(() => {
  "use strict";

  const portal = window.RA_PORTAL;
  const panel = document.getElementById("scheduling-requests-panel");
  const notice = document.getElementById("scheduling-requests-notice");
  if (!portal?.authClient || !panel || !notice) return;

  const advocateWorkspace = portal.schedulingWorkspace === "advocate";
  const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
  const requestStates = {
    requested: "Awaiting host approval",
    scheduled: "Approved and booked",
    completed: "Approved booking completed",
    no_show: "Approved booking marked no show",
    cancelled: "Approved booking cancelled",
    declined: "Declined",
    auto_declined: "Expired without approval"
  };
  let session;
  let staffAccess;

  panel.innerHTML = `
    <div class="panel-heading">
      <h2 id="scheduling-requests-title" tabindex="-1">Booking requests</h2>
      <button type="button" class="secondary-button compact" data-request-refresh>Refresh requests</button>
    </div>
    <p class="form-status" role="status" data-request-status></p>
    <p class="panel-note" data-request-empty>No booking requests yet.</p>
    <ul class="scheduling-request-list" data-request-list></ul>
    <section aria-labelledby="scheduling-bookers-title" data-bookers hidden>
      <h3 id="scheduling-bookers-title">Who can book you</h3>
      <p class="form-status" role="status" data-booker-status></p>
      <ul class="scheduling-booker-list" data-booker-list></ul>
    </section>`;

  const heading = panel.querySelector("h2");
  const requestList = panel.querySelector("[data-request-list]");
  const requestStatus = panel.querySelector("[data-request-status]");
  const requestEmpty = panel.querySelector("[data-request-empty]");
  const bookers = panel.querySelector("[data-bookers]");
  const bookerList = panel.querySelector("[data-booker-list]");
  const bookerStatus = panel.querySelector("[data-booker-status]");

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function action(label, handler, primary = false) {
    const button = element("button", label, `${primary ? "primary" : "secondary"}-button compact`);
    button.type = "button";
    button.addEventListener("click", handler);
    return button;
  }

  async function rpc(name, args) {
    const { data, error } = await portal.authClient.rpc(`rva_scheduling_${name}`, args);
    if (error) throw error;
    return data;
  }

  function current(next) {
    return next === session && next.user === portal.currentUserId();
  }

  function announce(status, message = "", error = false) {
    status.textContent = message;
    status.classList.toggle("error", error);
  }

  function booked(id) {
    document.dispatchEvent(new CustomEvent("ra:scheduling-booked", { detail: { bookingId: id } }));
  }

  function renderRequests(next, rows) {
    const awaiting = rows.filter(row => row.host_user_id === next.user && row.can_decide && row.status === "requested");
    const awaitingIds = new Set(awaiting.map(row => row.id));
    notice.textContent = awaiting.length === 1 ? "1 booking request" : `${awaiting.length} booking requests`;
    notice.hidden = !awaiting.length;
    panel.classList.toggle("hidden", !next.canBook && !next.manageBookers && !rows.length);
    requestEmpty.hidden = Boolean(rows.length);

    const items = [];
    for (const row of [...awaiting, ...rows.filter(row => !awaitingIds.has(row.id))]) {
      const asHost = row.host_user_id === next.user;
      const item = element("li", "", "scheduling-request");
      if (row.status === "requested") item.setAttribute("data-pending", "");
      const otherPerson = asHost ? row.requester_display_name : row.host_display_name;
      item.append(element("strong", [row.purpose_title, otherPerson].filter(Boolean).join(" · ")));
      item.append(element("p", dateTime.format(new Date(row.starts_at))));
      let description = requestStates[row.status] || "Request status unavailable";
      if (row.status === "requested" && row.request_expires_at) {
        description += ` until ${dateTime.format(new Date(row.request_expires_at))}`;
      }
      if (!asHost && row.status === "auto_declined") description += ". Choose an open block to book instantly.";
      item.append(element("p", description, "panel-note"));

      const actions = element("div", "", "scheduling-request-actions");
      if (asHost && row.can_decide && row.status === "requested") {
        const decline = action("Decline request", () => void decide(next, row, false, actions));
        decline.disabled = next.deciding.has(row.id);
        if (row.needs_advocate_selection) {
          appendAdvocateApproval(next, row, actions);
        } else {
          const approve = action("Approve booking", () => void decide(next, row, true, actions), true);
          approve.disabled = next.deciding.has(row.id);
          actions.append(approve);
        }
        actions.append(decline);
      } else if (!asHost && next.canBook && (row.status === "declined" || row.status === "auto_declined")) {
        actions.append(action("Choose an open block", () => document.dispatchEvent(new CustomEvent("ra:scheduling-open-times", {
          detail: { purposeId: row.purpose_id, hostId: row.host_user_id }
        }))));
      }
      if (actions.childElementCount) item.append(actions);
      items.push(item);
    }
    requestList.replaceChildren(...items);
  }

  function appendAdvocateApproval(next, row, actions) {
    const label = element("label", "Health Advocate", "scheduling-request-advocate");
    const chooser = element("select");
    chooser.disabled = true;
    label.hidden = true;
    label.append(chooser);
    const open = action("Choose Health Advocate", async () => {
      if (!current(next) || open.disabled) return;
      open.disabled = true;
      announce(requestStatus, "Loading eligible Health Advocates…");
      try {
        const advocates = await rpc("request_advocates", { p_request_id: row.id });
        if (!current(next) || !label.isConnected) return;
        if (!advocates.length) {
          announce(requestStatus, "No eligible Health Advocates are available for this request.");
          return;
        }
        chooser.replaceChildren(new Option("Choose a Health Advocate", ""), ...advocates.map(advocate =>
          new Option(advocate.display_name, advocate.user_id)));
        chooser.disabled = false;
        label.hidden = false;
        approve.hidden = false;
        open.hidden = true;
        chooser.focus();
        announce(requestStatus);
      } catch {
        if (current(next)) announce(requestStatus, "Eligible Health Advocates could not be loaded. Try again.", true);
      } finally {
        if (current(next)) open.disabled = false;
      }
    }, true);
    const approve = action("Approve booking", () => {
      if (chooser.value) void decide(next, row, true, actions, chooser.value);
    }, true);
    open.disabled = next.deciding.has(row.id);
    approve.hidden = true;
    approve.disabled = true;
    chooser.addEventListener("change", () => { approve.disabled = !chooser.value; });
    actions.append(open, label, approve);
  }

  async function refreshRequests(next) {
    if (!next || !current(next)) return;
    const sequence = ++next.requestSequence;
    try {
      const rows = await rpc("list_requests");
      if (!current(next) || sequence !== next.requestSequence) return;
      const snapshot = JSON.stringify(rows);
      if (snapshot !== next.snapshot) {
        for (const row of rows) {
          if (row.status !== next.states.get(row.id)) {
            document.dispatchEvent(new CustomEvent("ra:scheduling-request-status", { detail: { id: row.id, status: row.status } }));
          }
          if (row.host_user_id !== next.user && row.status === "scheduled" && next.states.get(row.id) === "requested") {
            booked(row.booking_id || row.id);
          }
        }
        next.states = new Map(rows.map(row => [row.id, row.status]));
        next.snapshot = snapshot;
        renderRequests(next, rows);
      }
      if (next.loadFailed) announce(requestStatus);
      next.loadFailed = false;
    } catch {
      if (!current(next) || sequence !== next.requestSequence) return;
      next.loadFailed = true;
      announce(requestStatus, "Booking requests could not be refreshed. Try again.", true);
    }
  }

  async function decide(next, row, approve, actions, advocateId) {
    if (!current(next) || next.deciding.has(row.id)) return;
    next.deciding.add(row.id);
    const enabled = actions.querySelectorAll("button:not(:disabled), select:not(:disabled)");
    for (const control of enabled) control.disabled = true;
    announce(requestStatus, approve ? "Approving booking…" : "Declining request…");
    try {
      const result = advocateId
        ? await rpc("decide_request_with_advocate", { p_request_id: row.id, p_advocate_user_id: advocateId })
        : await rpc("decide_request", { p_request_id: row.id, p_approve: approve });
      if (!current(next)) return;
      if (result.status === "scheduled") {
        announce(requestStatus, "Booking approved and added to Calendar.");
        booked(result.booking_id || result.id);
      } else if (result.status === "auto_declined") {
        announce(requestStatus, "The request expired before it could be approved.");
      } else if (result.status === "declined") {
        announce(requestStatus, "Booking request declined.");
      } else {
        announce(requestStatus, "This booking request is no longer pending.");
      }
    } catch {
      if (current(next)) announce(requestStatus, "This request could not be updated. Check its current status before trying again.", true);
    } finally {
      next.deciding.delete(row.id);
      await refreshRequests(next);
      if (current(next)) for (const control of enabled) control.disabled = false;
    }
  }

  async function loadBookers(next) {
    try {
      const rows = await rpc("list_bookers");
      if (!current(next)) return;
      for (const row of rows) {
        const item = element("li");
        const label = element("label", "", "scheduling-booker");
        const toggle = element("input");
        toggle.type = "checkbox";
        toggle.checked = row.enabled;
        toggle.addEventListener("change", async () => {
          if (!current(next) || toggle.disabled) return;
          const enabled = toggle.checked;
          toggle.disabled = true;
          announce(bookerStatus, "Saving booking access…");
          try {
            await rpc("set_booker", { p_booker_user_id: row.user_id, p_enabled: enabled });
            if (current(next)) announce(bookerStatus, "Booking access updated.");
          } catch {
            if (!current(next)) return;
            toggle.checked = !enabled;
            announce(bookerStatus, "Booking access could not be changed. Try again.", true);
          } finally {
            if (current(next)) toggle.disabled = false;
          }
        });
        label.append(toggle, row.display_name);
        item.append(label);
        bookerList.append(item);
      }
      if (!rows.length) announce(bookerStatus, "No bookers in your team structure.");
    } catch {
      if (current(next)) announce(bookerStatus, "Booking access could not be loaded. Reload the page to try again.", true);
    }
  }

  function stop() {
    window.clearInterval(session?.timer);
    session = null;
    panel.classList.add("hidden");
    notice.hidden = true;
    notice.textContent = "";
    requestList.replaceChildren();
    bookerList.replaceChildren();
    requestEmpty.hidden = true;
    bookers.hidden = true;
    announce(requestStatus);
    announce(bookerStatus);
  }

  function start(access) {
    const user = portal.currentUserId();
    const manageBookers = access?.manage_bookers === true;
    if (!user || (advocateWorkspace && (access?.member || (!access?.advocate && !access?.book && !manageBookers)))) return stop();
    if (session?.user === user) return;
    stop();
    const canBook = Boolean(access?.book ?? access?.advocate);
    const next = { user, canBook, manageBookers, requestSequence: 0, states: new Map(), deciding: new Set() };
    session = next;
    bookers.hidden = !manageBookers;
    if (manageBookers) void loadBookers(next);
    if (canBook || manageBookers) panel.classList.remove("hidden");
    void refreshRequests(next);
    next.timer = window.setInterval(refreshVisible, 30_000);
  }

  async function loadStaffAccess() {
    if (advocateWorkspace) return;
    const user = portal.currentUserId();
    if (!user || staffAccess?.user === user) return;
    const check = { user };
    staffAccess = check;
    try {
      const access = await rpc("access");
      if (staffAccess === check && portal.currentUserId() === user) {
        document.dispatchEvent(new CustomEvent("ra:scheduling-access", { detail: access }));
      }
    } catch {
      if (staffAccess === check) staffAccess = null;
    }
  }

  function refreshVisible() {
    if (!document.hidden) void refreshRequests(session);
  }

  notice.addEventListener("click", () => {
    if (!advocateWorkspace) document.querySelector('.ra-nav-item[data-workspace="calendar"]')?.click();
    heading.focus({ preventScroll: true });
    panel.scrollIntoView?.({ block: "start" });
    void refreshRequests(session);
  });
  panel.querySelector("[data-request-refresh]").addEventListener("click", () => void refreshRequests(session));
  document.addEventListener("ra:scheduling-requested", () => void refreshRequests(session));
  document.addEventListener("ra:scheduling-access", event => start(event.detail));
  document.addEventListener("ra:permissions-loaded", loadStaffAccess);
  document.addEventListener("ra:staff-access-reset", () => { staffAccess = null; stop(); });
  document.addEventListener("visibilitychange", refreshVisible);
  window.addEventListener("focus", refreshVisible);
  if (advocateWorkspace) start(portal.schedulingAccess());
  else void loadStaffAccess();
})();
