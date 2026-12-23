// TEST enrollment only. The authenticated RPCs check the staff session, contact
// scope, parent identities and plan terms, and own all family document state.
(() => {
  "use strict";
  const portal = window.RA_PORTAL;
  const actions = document.querySelector("#contact-content > .contact-actions");
  const project = "ferlxtisjxdvkjkgkqiy";
  const isolated = () => ["local", "staging"].includes(window.RVA_ENV?.environment) &&
    window.RVA_ENV.paymentMode === "synthetic" && window.RVA_ENV.projectRef === project &&
    window.RVA_ENV.supabaseUrl === "https://" + project + ".supabase.co";
  if (!isolated() || !actions || !portal) return;

  const tasks = portal.createAuthenticatedTaskGuard();
  const authorized = () => isolated() && ["owner", "admin"].includes(portal.currentStaffRole()) &&
    portal.hasPermission("finance.view") && portal.hasPermission("finance.manage");
  const synthetic = email => /^rva-guardian-[\w.+-]+@example\.com$/i.test(email);
  const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
  let contact = null;

  function node(tag, text = "", className = "") {
    const element = document.createElement(tag);
    element.textContent = text;
    element.className = className;
    return element;
  }
  function button(label, action) {
    const control = node("button", label, "secondary-button compact");
    control.type = "button";
    control.addEventListener("click", action);
    return control;
  }
  function field(form, label, id, type, value = "") {
    const wrapper = node("label", "", "contact-form-wide");
    const input = node("input");
    Object.assign(input, {id, type, required: true, value: value || ""});
    wrapper.append(node("span", label), input);
    form.append(wrapper);
    return input;
  }
  function submit(form, label, save) {
    const control = node("button", label, "primary-button compact contact-form-wide");
    control.type = "submit";
    form.autocomplete = "off";
    form.append(control);
    form.addEventListener("submit", event => {
      event.preventDefault();
      save();
    });
  }
  function clear() {
    tasks.cancel();
    document.getElementById("contact-family-test")?.remove();
  }

  async function load() {
    clear();
    if (!contact || !authorized()) return;
    const {id, email} = contact;
    const task = tasks.begin();
    const current = () => tasks.current(task) && authorized() && contact?.id === id;
    if (!current()) return;
    const section = node("section", "", "contact-section");
    section.id = "contact-family-test";
    const heading = node("div", "", "contact-section-heading");
    const title = node("div");
    title.append(node("p", "TEST ENROLLMENT", "section-kicker"), node("h3", "Family Hub"));
    const refresh = button("Refresh family", load);
    heading.append(title, refresh);
    const status = node("p", "Checking family…", "form-status");
    status.setAttribute("role", "status");
    section.append(heading, status);
    actions.after(section);

    let busy = false;
    async function save(name, args) {
      if (busy || !current()) return;
      busy = true;
      section.querySelectorAll("input, button").forEach(control => control.disabled = true);
      status.textContent = "Updating the TEST family…";
      try {
        const {data, error} = await portal.authClient.rpc(name, args);
        if (!current()) return;
        if (error || !data) throw Error();
        await load();
      } catch {
        if (!current()) return;
        // Do not resubmit an operation with an unknown outcome.
        refresh.disabled = false;
        status.textContent = "Update unconfirmed. Check the parent, date of birth and pending plan. Refresh before trying again.";
      }
    }

    try {
      const [guardian, family] = await Promise.all(["staff_guardian_state", "staff_family_state"]
        .map(name => portal.authClient.rpc(name, {p_contact_id: id})));
      if (!current()) return;
      if (guardian.error || family.error || !guardian.data || !family.data) throw Error();
      const g = guardian.data;
      const {family_id, parents, members, documents} = family.data;
      status.textContent = g.participant_name + (family_id ? " · Family Hub created" : " · No family linked");
      if (!g.linked && !g.in_family_hub && !parents?.length) {
        const form = node("form", "", "contact-form-grid");
        const dob = field(form, "Participant date of birth", "family-dob", "date", g.date_of_birth);
        const name = field(form, "Parent or guardian full name", "family-parent-name", "text", g.guardian_name);
        const address = field(form, "Separate parent login email", "family-parent-email", "email", g.guardian_email);
        name.maxLength = 150;
        address.maxLength = 254;
        submit(form, "Save guardian", () => {
          const parent = address.value.trim().toLowerCase();
          if (!synthetic(parent) || parent === email || !/^\S+\s+\S+/.test(name.value.trim())) {
            status.textContent = "Use a full name and a separate rva-guardian-…@example.com parent login.";
            return;
          }
          save("staff_set_enrollment_guardian", {
            p_contact_id: id, p_date_of_birth: dob.value, p_guardian_name: name.value.trim(), p_guardian_email: parent
          });
        });
        section.append(node("p", "For ages 17 and under, saving a parent sets up the Family Hub automatically."), form);
      }
      if (!family_id) return;
      const verified = parents.length > 0 && parents.every(parent => parent.verified);
      for (const parent of parents) {
        section.append(node("p", parent.name + (parent.verified ? " · Verified parent" : " · Verification pending")));
      }
      const issue = member => save("staff_issue_family_document", {
        p_family_id: family_id, p_kind: member ? "addition" : "family",
        p_contact_id: member?.contact_id ?? null, p_activation_id: null
      });
      const open = documents.some(doc => doc.status === "sent");
      const signed = documents.some(doc => doc.kind === "family" && doc.status === "signed");
      const list = node("ul");
      for (const member of members) {
        const row = node("li", [member.name, member.signed_change || member.program_name || "Plan required",
          member.covered ? "Covered" : "Awaiting agreement"].join(" · "));
        if (verified && signed && !open && !member.covered && member.activation_id) {
          row.append(node("br"), button("Issue addendum for " + member.name, () => issue(member)));
        }
        list.append(row);
      }
      section.append(list);
      for (const doc of documents) {
        const detail = node("details");
        const text = node("p", doc.content_text);
        text.style.whiteSpace = "pre-wrap";
        text.style.overflowWrap = "anywhere";
        detail.append(node("summary", doc.name + " · " + doc.status + " · Signatures " +
          doc.signatures + "/" + doc.required), text);
        section.append(detail);
      }
      if (!verified) {
        section.append(node("p", "The parent must have a verified TEST login before an agreement can be issued."));
        return;
      }
      if (open || (documents.length && !signed)) return;
      if (!documents.length && members.length && members.every(member => member.activation_id && !member.covered)) {
        section.append(button("Issue family agreement", () => issue(null)));
      }
      const add = node("form", "", "contact-form-grid");
      const target = field(add, "New participant contact ID", "family-new-contact", "text");
      const date = field(add, "New participant date of birth", "family-new-dob", "date");
      submit(add, "Add participant", () => {
        const other = target.value.trim().toLowerCase();
        if (!uuid.test(other) || members.some(member => member.contact_id === other)) {
          status.textContent = "Enter a separate TEST contact ID with a pending plan.";
          return;
        }
        save("staff_add_family_member", {p_family_id: family_id, p_contact_id: other, p_date_of_birth: date.value});
      });
      section.append(node("h4", "Add a participant with a pending TEST plan"), add);
    } catch {
      if (!current()) return;
      section.replaceChildren(heading, status);
      status.textContent = "Family details unavailable. Check access and refresh.";
    }
  }

  document.addEventListener("ra:contact-opened", ({detail}) => {
    const id = detail.contactId;
    const email = detail.contact?.email?.trim().toLowerCase();
    contact = uuid.test(id) && detail.contact?.id === id && synthetic(email) ? {id, email} : null;
    void load();
  });
  document.addEventListener("ra:permissions-loaded", load);
  for (const event of ["ra:staff-access-reset", "ra:staff-access-refreshing", "ra:staff-access-unavailable", "ra:contact-closed"]) {
    document.addEventListener(event, () => {
      if (event === "ra:contact-closed" || event === "ra:staff-access-reset") contact = null;
      clear();
    });
  }
})();
