(() => {
  "use strict";
  const portal = window.RA_PORTAL;
  const actions = document.querySelector("#contact-content > .contact-actions");
  const views = document.querySelector(".contacts-panel .people-saved-views");
  if (!portal || !actions || !views) return;

  const client = portal.authClient;
  const record = portal.createAuthenticatedTaskGuard();
  const directory = portal.createAuthenticatedTaskGuard();
  const canManage = () => portal.hasPermission("crm.manage");
  const canSummarize = () => canManage() && ["owner", "admin"].includes(portal.currentStaffRole());
  const sending = new Set();
  let contactId = null;

  function notice(id) {
    const node = document.createElement("p");
    node.id = id;
    node.setAttribute("aria-live", "polite");
    node.hidden = true;
    return node;
  }
  const status = notice("contact-member-reset-status");
  const summary = notice("people-member-reset-summary");
  actions.after(status);
  views.before(summary);
  function show(node, message = "", type = "") {
    portal.showStatus(node, message, type);
    node.hidden = !message;
  }

  // Render only fixed, actionable explanations. Never echo a function error or payload.
  const messages = {
    pending: "A request is in progress. Reopen this record to check its status.",
    accepted: "The email service accepted the message. Delivery is unconfirmed.",
    invalid: "Check the email address on file.",
    limited: "Too many requests. Wait before trying again.",
    no_match: "No matching contact was found. Check the email address on file.",
    ineligible: "Review the client’s member access and account setup.",
    identity: "Review the linked login, confirmation status and email match.",
    lookup_failed: "The member account could not be checked. Try again later.",
    token_failed: "The reset link could not be created. Try again later.",
    send_failed: "The email service did not confirm acceptance. Check the sending log before retrying.",
    audit_failed: "The result could not be recorded. Sender acceptance is unknown. Check the sending log before retrying.",
    unavailable: "The result is unknown. Check the sending log before retrying."
  };
  function showOutcome(code, date) {
    const when = date ? " · " + portal.formatDate(date, true) : "";
    const message = Object.hasOwn(messages, code) ? messages[code] : messages.unavailable;
    show(status, "Password reset" + when + " — " + message,
      code === "accepted" ? "success" : code === "pending" ? "" : "error");
  }

  async function loadSummary() {
    directory.cancel();
    show(summary);
    if (!canSummarize()) return;
    const task = directory.begin();
    if (!directory.current(task)) return;
    try {
      const { data, error } = await client.rpc("member_recovery_summary");
      if (!directory.current(task) || !canSummarize()) return;
      if (error) throw error;
      if (data?.failures > 0) {
        show(summary, "Failed password reset requests in the last 24 hours · " + data.failures +
          (data.unmatched ? " (" + data.unmatched + " unmatched). Unmatched requests had no contact with that email address. No reset email was sent for those requests." : ""), "error");
      }
    } catch {
      if (directory.current(task) && canSummarize()) show(summary, "Password reset activity is unavailable.", "error");
    }
  }

  function clearRecord() {
    record.cancel();
    document.getElementById("contact-member-reset")?.remove();
    actions.classList.remove("contact-badges");
    show(status);
  }

  function current(task, id) {
    return record.current(task) && contactId === id && canManage();
  }

  async function send(task, id, button) {
    if (!current(task, id) || button.disabled || sending.has(id)) return;
    sending.add(id);
    button.disabled = true;
    show(status, "Requesting password reset…");
    let result = "unavailable";
    try {
      const { data, error } = await client.functions.invoke("member-password-reset", {
        body: { action: "staff_reset", contact_id: id }
      });
      if (!error && data?.ok === true && data.outcome === "accepted") result = "accepted";
      if (!error && data?.ok === false && data.outcome !== "accepted") result = data.outcome;
    } catch {
      // A transport error can happen after acceptance. Never automatically resend.
    } finally {
      sending.delete(id);
    }
    if (!portal.isStaffSessionCurrent(task.session)) return;
    if (current(task, id)) {
      showOutcome(result);
      if (result !== "accepted") status.textContent += " Reopen this record before retrying.";
    } else if (contactId === id) void loadRecord(); // Reopened during the send.
    void loadSummary();
  }

  async function loadRecord() {
    clearRecord();
    const id = contactId;
    if (!id || !canManage()) return;
    const task = record.begin();
    if (!current(task, id)) return;
    try {
      const { data, error } = await client.rpc("member_recovery_status", { p_contact_id: id });
      if (!current(task, id)) return;
      if (error) throw error;
      if (!data) return; // No authority over this record.
      if (data.outcome) showOutcome(data.outcome, data.requested_at);
      if (data.can_send !== true) return;
      const button = document.createElement("button");
      button.type = "button";
      button.id = "contact-member-reset";
      button.className = "contact-action contact-action-button";
      button.textContent = "Send password reset";
      button.disabled = sending.has(id) || data.outcome === "pending";
      button.addEventListener("click", () => send(task, id, button));
      // Reuse the drawer's wrapping row when Message and Upload also appear.
      actions.classList.add("contact-badges");
      actions.append(button);
    } catch {
      if (current(task, id)) show(status, "Password reset status is unavailable. Reopen this record to try again.", "error");
    }
  }

  document.addEventListener("ra:contact-opened", event => {
    contactId = event.detail.contactId;
    void loadRecord();
  });
  document.addEventListener("ra:contact-closed", () => {
    contactId = null;
    clearRecord();
  });
  document.addEventListener("ra:permissions-loaded", () => {
    void loadSummary();
    void loadRecord();
  });
  document.addEventListener("ra:workspace-changed", event => {
    if (event.detail.workspace === "people") void loadSummary();
  });
  for (const event of ["ra:staff-access-reset", "ra:staff-access-refreshing", "ra:staff-access-unavailable"]) {
    document.addEventListener(event, () => {
      if (event === "ra:staff-access-reset") contactId = null;
      clearRecord();
      directory.cancel();
      show(summary);
    });
  }
})();
