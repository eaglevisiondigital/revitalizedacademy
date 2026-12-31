(() => {
  "use strict";

  const portal = window.RA_PORTAL;
  if (!portal) return;

  const el = id => document.getElementById(id);
  const form = el("contact-details-form");
  const edit = el("contact-edit");
  const fields = ["first_name", "last_name", "email", "phone", "city", "state", "country"];
  const tasks = portal.createAuthenticatedTaskGuard();
  const status = (message, type = "") => portal.showStatus(el("contact-details-status"), message, type);
  const allowed = () => portal.hasPermission?.("crm.manage") && portal.hasPermission("crm.view");
  let record = null;

  function busy(value) {
    for (const field of form.elements) field.disabled = value;
    edit.disabled = value;
  }

  function close() {
    tasks.cancel();
    form.reset();
    busy(false);
    form.classList.add("hidden");
    edit.setAttribute("aria-expanded", "false");
    status("");
  }

  function reset() {
    close();
    record = null;
    edit.classList.add("hidden");
  }

  function refreshPermission() {
    if (!allowed()) close();
    edit.classList.toggle("hidden", !allowed() || !record);
  }

  document.addEventListener("ra:contact-opened", ({ detail }) => {
    reset();
    if (detail.contact?.id !== detail.contactId) return;
    record = detail.contact;
    refreshPermission();
  });
  document.addEventListener("ra:permissions-loaded", refreshPermission);
  document.addEventListener("ra:contact-closed", reset);
  document.addEventListener("ra:staff-access-reset", reset);

  function cancel() {
    close();
    edit.focus();
  }
  el("contact-edit-cancel").addEventListener("click", cancel);
  edit.addEventListener("click", () => {
    if (!record || !allowed()) return;
    if (!form.classList.contains("hidden")) return cancel();
    for (const key of fields) form.elements[key].value = record[key] || "";
    status("");
    edit.setAttribute("aria-expanded", "true");
    form.classList.remove("hidden");
    form.elements.first_name.focus();
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!record || !allowed() || edit.disabled || form.classList.contains("hidden")) return;
    const { id, updated_at } = record;
    const values = {};
    const changes = {};
    for (const key of fields) {
      const value = form.elements[key].value.trim() || null;
      values[key] = value;
      if (value !== (record[key]?.trim() || null)) changes[key] = value;
    }
    if (!values.first_name && !values.last_name && !values.email && !values.phone) {
      return status("Enter a name, email or phone number.", "error");
    }
    if (!Object.keys(changes).length) return cancel();

    const task = tasks.begin();
    const current = () => tasks.current(task) && allowed() && !el("contact-content").classList.contains("hidden");
    if (!current() || !updated_at) return status("Reopen the contact before saving changes.", "error");
    busy(true);
    status("Saving details…");
    try {
      // The server checks the open version, scope and SMS consent, and logs only field names.
      const { data, error } = await portal.authClient.rpc("edit_contact_details", {
        p_contact: id, p_version: updated_at, p_changes: changes
      });
      if (!current()) return;
      if (error?.message === "sms_permission_review") {
        return status("Set SMS permission below to Not Recorded before changing the number. Confirm consent for the new number before texting.", "error");
      }
      if (error?.code === "PGRST202" || error?.code === "42883") {
        return status("Contact editing is unavailable. Ask an administrator to check the contact details service.", "error");
      }
      if (error?.code === "23505") return status("That email or phone already belongs to another contact.", "error");
      if (error) return status("Could not save details. Check the fields and your access.", "error");
      if (data !== id) return status("The record changed or is unavailable. Reopen the contact to review it.", "error");
      close();
      await Promise.allSettled([portal.openContact(id), portal.loadDashboard()]);
      if (record?.id === id && allowed() && form.classList.contains("hidden")) status("Contact details saved.", "success");
    } catch {
      if (current()) status("Could not confirm changes. Reopen the contact before trying again.", "error");
    } finally {
      if (tasks.current(task)) busy(false);
    }
  });
})();
