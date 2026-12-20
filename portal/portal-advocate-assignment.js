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
  const guard = portal.createAuthenticatedTaskGuard();
  const pending = new Map();
  const canAssign = () => portal.currentStaffRole() === "owner" && portal.hasPermission?.("crm.manage") === true;
  const onTest = () => window.RVA_ENV?.supabaseUrl === "https://ferlxtisjxdvkjkgkqiy.supabase.co";
  const reassignmentEnabled = () => onTest() && window.RVA_PUBLIC_CONFIG?.advocateReassignment === true;
  const canReassign = owner => reassignmentEnabled() && owner.can_reassign === true &&
    owner.source_surface === "manual" && typeof owner.id === "string" && owner.id.trim() &&
    Number.isSafeInteger(owner.revision) && owner.revision > 0;
  let contactId = null;

  function clear() {
    guard.cancel();
    section.hidden = true;
    form.hidden = true;
    form.onsubmit = null;
    select.onchange = null;
    select.replaceChildren();
    select.disabled = button.disabled = true;
    button.textContent = initialAction;
    help.textContent = initialHelp;
    reassign.hidden = reassign.disabled = true;
    reassign.onclick = null;
    portal.showStatus(status, "");
  }

  function current(task, id) {
    return guard.current(task) && id === contactId && canAssign();
  }

  async function load() {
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
        portal.showStatus(status, "Assigned to " + owner.label + ".");
        if (!canReassign(owner)) return;
      }
      const choices = new Map();
      for (const { id, label } of data.eligible_affiliates) {
        if (owner && id === owner.id) continue;
        if (typeof id !== "string" || !id.trim() || typeof label !== "string" || !label.trim() || choices.has(id)) throw Error();
        choices.set(id, label);
      }
      if (!choices.size) {
        if (!owner) portal.showStatus(status, "No advocates are eligible for this contact.");
        return;
      }
      if (owner) {
        reassign.textContent = "Reassign";
        reassign.hidden = reassign.disabled = false;
        reassign.onclick = () => {
          if (!current(task, id) || !canReassign(owner) || pending.has(id)) return;
          if (!form.hidden) return void load();
          reassign.textContent = "Cancel";
          button.textContent = "Reassign contact";
          help.textContent = "This removes the contact from " + owner.label + "’s Office and adds it to the new advocate’s Office. Staff assignments and calendar appointments stay the same.";
          showChoices(task, id, choices, owner);
          select.focus();
        };
      } else {
        if (reassignmentEnabled()) help.textContent = "This adds the contact to the advocate’s Office and queues an email notification.";
        portal.showStatus(status, "");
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
      if (!current(task, id) || form.hidden || pending.has(id) || !choices.has(target)) return;
      const label = choices.get(target);
      if (owner) {
        if (!canReassign(owner) || target === owner.id) return;
        if (!window.confirm("Reassign this contact from " + owner.label + " to " + label + "?")) return;
        if (!current(task, id) || !canReassign(owner) || select.value !== target || pending.has(id)) return;
      }
      void assign(task, id, target, label, owner);
    };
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
    form.hidden = select.disabled = button.disabled = true;
    reassign.hidden = reassign.disabled = true;
    select.replaceChildren();
    portal.showStatus(status, owner ? "Reassigning contact…" : "Assigning advocate…");
    const request = requestAssignment(id, target, owner);
    pending.set(id, request);
    const response = await request;
    pending.delete(id);
    if (!current(task, id)) return;
    const { data, error } = response || {};
    if (error?.code === "23505" || error?.code === "40001") return load();
    if (owner && error?.code === "42501") {
      portal.showStatus(status, "You do not have permission to reassign this contact.", "error");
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
  document.addEventListener("ra:permissions-loaded", load);
  for (const event of ["ra:contact-closed", "ra:staff-access-reset", "ra:staff-access-refreshing", "ra:staff-access-unavailable"]) {
    document.addEventListener(event, () => {
      if (event === "ra:contact-closed" || event === "ra:staff-access-reset") contactId = null;
      clear();
    });
  }
})();
