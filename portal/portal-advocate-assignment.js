(() => {
  "use strict";

  const portal = window.RA_PORTAL;
  const section = document.getElementById("contact-advocate-assignment");
  if (!portal || !section) return;
  const form = document.getElementById("contact-advocate-form");
  const select = document.getElementById("contact-advocate");
  const button = document.getElementById("contact-advocate-assign");
  const status = document.getElementById("contact-advocate-status");
  const guard = portal.createAuthenticatedTaskGuard();
  const pending = new Map();
  const canAssign = () => portal.currentStaffRole() === "owner" && portal.hasPermission?.("crm.manage") === true;
  let contactId = null;

  function clear() {
    guard.cancel();
    section.hidden = true;
    form.hidden = true;
    form.onsubmit = null;
    select.onchange = null;
    select.replaceChildren();
    select.disabled = button.disabled = true;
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
      if (data.owner !== null) {
        if (!data.owner?.label) throw Error();
        portal.showStatus(status, "Assigned to " + data.owner.label + ".");
        return;
      }
      const choices = new Map();
      for (const { id, label } of data.eligible_affiliates) {
        if (!id || !label || choices.has(id)) throw Error();
        choices.set(id, label);
      }
      if (!choices.size) {
        portal.showStatus(status, "No advocates are eligible for this contact.");
        return;
      }
      select.add(new Option("Choose an advocate", ""));
      for (const [value, label] of choices) select.add(new Option(label, value));
      portal.showStatus(status, "");
      select.disabled = form.hidden = false;
      select.onchange = () => { button.disabled = !choices.has(select.value); };
      form.onsubmit = event => {
        event.preventDefault();
        const target = select.value;
        if (!current(task, id) || form.hidden || pending.has(id) || !choices.has(target)) return;
        void assign(task, id, target, choices.get(target));
      };
    } catch {
      if (current(task, id)) portal.showStatus(status, "Could not check the advocate assignment. Reopen this contact to try again.", "error");
    }
  }

  async function requestAssignment(id, target) {
    try {
      const result = await portal.authClient.rpc("staff_assign_existing_affiliate_contact", {
        p_contact_id: id, p_affiliate_user_id: target
      });
      // The isolated preview cannot use the shared dispatcher. Its worker
      // accepts only the contact ID and verifies the owner again server-side.
      const { data, error } = result;
      if (!error && data?.changed === true && data.contact_id === id && data.affiliate_user_id === target &&
          window.RVA_PUBLIC_CONFIG?.advocateTestDelivery === true &&
          window.RVA_ENV?.supabaseUrl === "https://ferlxtisjxdvkjkgkqiy.supabase.co") {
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

  async function assign(task, id, target, label) {
    form.hidden = select.disabled = button.disabled = true;
    select.replaceChildren();
    portal.showStatus(status, "Assigning advocate…");
    const request = requestAssignment(id, target);
    pending.set(id, request);
    const response = await request;
    pending.delete(id);
    if (!current(task, id)) return;
    const { data, error } = response || {};
    if (error?.code === "23505") return load(); // Another owner got there first.
    if (error || data?.contact_id !== id || data.affiliate_user_id !== target || typeof data.changed !== "boolean") {
      portal.showStatus(status, "Could not confirm the assignment. Reopen this contact to check its status.", "error");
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
