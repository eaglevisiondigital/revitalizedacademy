(() => {
  "use strict";

  const portal = window.RA_PORTAL;
  const section = document.getElementById("contact-advocate-assignment");
  if (!portal || !section) return;
  const form = document.getElementById("contact-advocate-form");
  const select = document.getElementById("contact-advocate");
  const button = document.getElementById("contact-advocate-assign");
  const status = document.getElementById("contact-advocate-status");
  const help = document.getElementById("contact-advocate-help");
  const initialHelp = help.textContent;
  const initialAction = button.textContent;
  const reassign = document.createElement("button");
  reassign.id = "contact-advocate-reassign";
  reassign.type = "button";
  reassign.className = "secondary-button compact-action";
  reassign.hidden = reassign.disabled = true;
  reassign.setAttribute("aria-controls", form.id);
  status.after(reassign);
  // Keep the decision inside the drawer. Browser dialogs can be suppressed in previews.
  const review = document.createElement("div");
  review.id = "contact-advocate-review";
  review.hidden = true;
  review.setAttribute("role", "group");
  const summary = document.createElement("p");
  summary.id = "contact-advocate-summary";
  summary.tabIndex = -1;
  review.setAttribute("aria-labelledby", summary.id);
  const actions = document.createElement("div");
  actions.className = "contact-form-actions";
  const confirm = document.createElement("button");
  confirm.id = "contact-advocate-confirm";
  confirm.type = "button";
  confirm.className = "primary-button compact-action";
  confirm.textContent = "Confirm reassignment";
  confirm.setAttribute("aria-describedby", summary.id);
  const cancel = document.createElement("button");
  cancel.id = "contact-advocate-cancel";
  cancel.type = "button";
  cancel.className = "secondary-button compact-action";
  cancel.textContent = "Cancel";
  confirm.disabled = cancel.disabled = true;
  actions.append(confirm, cancel);
  review.append(summary, actions);
  form.after(review);
  const guard = portal.createAuthenticatedTaskGuard();
  const pending = new Map();
  const canAssign = () => portal.currentStaffRole() === "owner" && portal.hasPermission?.("crm.manage") === true;
  const onTest = () => window.RVA_ENV?.supabaseUrl === "https://ferlxtisjxdvkjkgkqiy.supabase.co";
  const reassignmentEnabled = () => onTest() && window.RVA_PUBLIC_CONFIG?.advocateReassignment === true;
  const canReassign = owner => reassignmentEnabled() && owner.can_reassign === true &&
    owner.source_surface === "manual" && typeof owner.id === "string" && owner.id.trim() &&
    Number.isSafeInteger(owner.revision) && owner.revision > 0;
  let contactId = null;

  function resetControls() {
    form.hidden = true;
    form.onsubmit = null;
    select.onchange = null;
    select.replaceChildren();
    select.disabled = button.disabled = true;
    button.textContent = initialAction;
    help.textContent = initialHelp;
    reassign.hidden = reassign.disabled = true;
    reassign.onclick = null;
    review.hidden = true;
    summary.textContent = "";
    confirm.disabled = cancel.disabled = true;
    confirm.onclick = cancel.onclick = null;
  }

  function clear() {
    guard.cancel();
    section.hidden = true;
    resetControls();
    portal.showStatus(status, "");
  }

  function current(task, id) {
    return guard.current(task) && id === contactId && canAssign();
  }

  function stopReassignment(message) {
    resetControls();
    portal.showStatus(status, message, "error");
  }

  async function load(notice = "") {
    clear();
    const id = contactId;
    if (!id || !canAssign()) return;
    const task = guard.begin();
    if (!current(task, id)) return;
    section.hidden = false;
    if (pending.has(id)) {
      portal.showStatus(status, "Assigning advocate…");
      await pending.get(id);
      if (!current(task, id)) return;
    }
    portal.showStatus(status, "Checking advocate assignment…");
    try {
      const { data, error } = await portal.authClient.rpc("staff_affiliate_contact_assignment", { p_contact_id: id });
      if (!current(task, id)) return;
      if (error) throw error;
      if (!Array.isArray(data?.eligible_affiliates)) return clear();
      const owner = data.owner;
      if (owner !== null) {
        if (typeof owner?.label !== "string" || !owner.label.trim()) throw Error();
        portal.showStatus(status, notice + "Assigned to " + owner.label + ".", notice ? "error" : "");
        if (!canReassign(owner)) return;
      }
      const choices = new Map();
      for (const { id, label } of data.eligible_affiliates) {
        if (owner && id === owner.id) continue;
        if (typeof id !== "string" || !id.trim() || typeof label !== "string" || !label.trim() || choices.has(id)) throw Error();
        choices.set(id, label);
      }
      if (!choices.size) {
        portal.showStatus(status, owner ? notice + "Assigned to " + owner.label + ". No other advocates are eligible." :
          "No advocates are eligible for this contact.");
        return;
      }
      if (owner) {
        reassign.textContent = "Reassign";
        reassign.hidden = reassign.disabled = false;
        reassign.onclick = () => {
          if (!current(task, id) || pending.has(id)) return;
          if (!canReassign(owner)) return stopReassignment("Reassignment is unavailable. Reopen this contact to check its status.");
          if (!form.hidden) return void load();
          reassign.textContent = "Cancel";
          button.textContent = "Review reassignment";
          help.textContent = "This removes the contact from " + owner.label + "’s Office and adds it to the new advocate’s Office. Staff assignments and calendar appointments stay the same.";
          showChoices(task, id, choices, owner);
          select.focus();
        };
      } else {
        if (reassignmentEnabled()) help.textContent = "This adds the contact to the advocate’s Office and queues an email notification.";
        portal.showStatus(status, notice, notice ? "error" : "");
        showChoices(task, id, choices, null);
      }
    } catch {
      if (current(task, id)) portal.showStatus(status, "Could not check the advocate assignment. Reopen this contact to try again.", "error");
    }
  }

  function showChoices(task, id, choices, owner) {
    select.add(new Option("Choose an advocate", ""));
    for (const [value, label] of choices) select.add(new Option(label, value));
    select.disabled = form.hidden = false;
    select.onchange = () => { button.disabled = !choices.has(select.value); };
    form.onsubmit = event => {
      event.preventDefault();
      const target = select.value;
      if (!current(task, id) || form.hidden || pending.has(id)) return;
      if (!choices.has(target)) {
        portal.showStatus(status, "Choose an eligible advocate.", "error");
        return;
      }
      const label = choices.get(target);
      if (owner) {
        if (!canReassign(owner) || target === owner.id) {
          return stopReassignment("Reassignment is unavailable. Reopen this contact to check its status.");
        }
        showReview(task, id, target, label, owner);
        return;
      }
      void assign(task, id, target, label, owner);
    };
  }

  function showReview(task, id, target, label, owner) {
    form.hidden = select.disabled = button.disabled = true;
    reassign.hidden = reassign.disabled = true;
    summary.textContent = "Reassign this contact from " + owner.label + " to " + label + "?";
    portal.showStatus(status, "Only Advocate Office access changes. Staff assignments and calendar appointments stay the same.");
    review.hidden = confirm.disabled = cancel.disabled = false;
    cancel.onclick = async () => {
      if (!current(task, id) || review.hidden || pending.has(id)) return;
      await load();
      if (id === contactId && !reassign.hidden) reassign.focus();
    };
    confirm.onclick = () => {
      if (review.hidden || confirm.disabled || pending.has(id) || !guard.current(task) || id !== contactId) return;
      if (!canAssign() || !canReassign(owner)) {
        return stopReassignment("Reassignment is unavailable. Reopen this contact to check your access.");
      }
      if (select.value !== target || target === owner.id) {
        return stopReassignment("The selection changed. Reopen this contact and choose an advocate again.");
      }
      void assign(task, id, target, label, owner);
    };
    // Focus the question, so a second Enter cannot submit the transfer.
    summary.focus();
  }

  async function requestAssignment(id, target, owner) {
    try {
      if (owner) {
        return await portal.authClient.rpc("staff_reassign_affiliate_contact", {
          p_contact_id: id, p_expected_affiliate_user_id: owner.id,
          p_expected_revision: owner.revision, p_affiliate_user_id: target
        });
      }
      const result = await portal.authClient.rpc("staff_assign_existing_affiliate_contact", {
        p_contact_id: id, p_affiliate_user_id: target
      });
      // The isolated preview cannot use the shared dispatcher. Its worker
      // accepts only the contact ID and verifies the owner again server-side.
      const { data, error } = result;
      if (!error && data?.changed === true && data.contact_id === id && data.affiliate_user_id === target &&
          window.RVA_PUBLIC_CONFIG?.advocateTestDelivery === true && onTest()) {
        let accepted = false;
        try {
          const delivery = await portal.authClient.functions.invoke("advocate-assignment-notify-test", {
            body: { contact_id: id }
          });
          accepted = !delivery.error && delivery.data?.state === "sent";
        } catch { /* The assignment already committed. Keep its outcome separate. */ }
        return { data, accepted };
      }
      return result;
    } catch {
      // A lost response may follow a successful assignment. Never repeat the write.
      return null;
    }
  }

  async function assign(task, id, target, label, owner) {
    resetControls();
    portal.showStatus(status, owner ? "Reassigning contact…" : "Assigning advocate…");
    const request = requestAssignment(id, target, owner);
    pending.set(id, request);
    const response = await request;
    pending.delete(id);
    if (!current(task, id)) return;
    const { data, error } = response || {};
    if (error?.code === "23505" || error?.code === "40001") {
      return load(owner ? "The assignment changed. Review the current assignment before trying again. " : "");
    }
    if (owner && error?.code === "42501") {
      portal.showStatus(status, "You do not have permission to reassign this contact.", "error");
      return;
    }
    if (owner && error?.code === "22023") {
      portal.showStatus(status, "That advocate is unavailable. Reopen this contact and choose another advocate.", "error");
      return;
    }
    if (error || data?.contact_id !== id || data.affiliate_user_id !== target || typeof data.changed !== "boolean" ||
        (owner && (data.changed !== true || data.previous_affiliate_user_id !== owner.id))) {
      portal.showStatus(status, "Could not confirm the assignment. Reopen this contact to check its status.", "error");
      return;
    }
    if (owner) {
      portal.showStatus(status, "Reassigned from " + owner.label + " to " + label + ".", "success");
      return;
    }
    const notice = response.accepted === false ? " Email unconfirmed. Check the TEST sending log." :
      response.accepted === true ? " Email accepted by the provider." : "";
    portal.showStatus(status, (data.changed ? "Assigned to " : "Already assigned to ") + label + "." + notice, "success");
  }

  document.addEventListener("ra:contact-opened", event => {
    contactId = event.detail.contactId;
    void load();
  });
  document.addEventListener("ra:permissions-loaded", () => {
    const reviewing = !review.hidden || (!form.hidden && !reassign.hidden);
    void load(reviewing ? "Staff access was refreshed. Review the assignment again. " : "");
  });
  for (const event of ["ra:contact-closed", "ra:staff-access-reset", "ra:staff-access-refreshing", "ra:staff-access-unavailable"]) {
    document.addEventListener(event, () => {
      if (event === "ra:contact-closed" || event === "ra:staff-access-reset") contactId = null;
      clear();
    });
  }
})();
