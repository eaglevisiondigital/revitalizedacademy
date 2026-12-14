(() => {
  "use strict";

  const portal = window.RA_PORTAL;
  if (!portal) return;
  const client = portal.authClient;
  const tasks = portal.createAuthenticatedTaskGuard();
  const el = (id) => document.getElementById(id);
  const canManage = () => portal.hasPermission?.("finance.manage");
  const { terms, failure } = portal.billingPresentation;

  let contactId = null;
  let membership = null;
  let subscription = null;
  let plans = [];
  let dialogVersion = 0;
  let pendingAction = false;

  function date(value, missing = "Not scheduled") {
    return value ? portal.formatDate(value, true) : missing;
  }

  function status(message, type) {
    portal.showStatus(el("client-billing-form-status"), message, type);
  }

  function closeModal() {
    dialogVersion++;
    el("client-billing-modal").classList.add("hidden");
    el("client-billing-modal").setAttribute("aria-hidden", "true");
    el("client-billing-actions").replaceChildren();
    el("client-billing-connection")?.remove();
    const external = el("client-billing-external-form");
    external.hidden = true;
    external.reset();
    status("");
  }

  function clear() {
    tasks.cancel();
    closeModal();
    membership = null;
    subscription = null;
    plans = [];
    el("client-billing-section").classList.add("hidden");
    el("client-billing-chip").textContent = "Not Set";
    el("client-billing-summary").replaceChildren();
    el("client-billing-failure").textContent = "";
    el("client-billing-status").textContent = "";
    el("client-billing-plan").replaceChildren();
  }

  function render() {
    if (!canManage() || !membership) return;
    el("client-billing-section").classList.remove("hidden");
    el("client-billing-manage").disabled = false;
    el("client-billing-chip").textContent = subscription ? portal.titleCase(subscription.status) : "Not Set";
    el("client-billing-failure").textContent = failure(subscription);

    const rows = [
      ["Plan", subscription?.billing_plan_name || "Not assigned"],
      ["Billing", subscription?.billing_plan_id ? terms(subscription) : "No billing plan"],
      ["Next Charge", date(subscription?.next_charge_at)],
      ["Commitment End", date(subscription?.commitment_ends_at || membership.commitment_ends_at, "Not set")],
    ];
    el("client-billing-summary").replaceChildren(...rows.map(([label, value]) => {
      const item = document.createElement("div");
      const title = document.createElement("span");
      title.textContent = label;
      const detail = document.createElement("strong");
      detail.textContent = value;
      item.append(title, detail);
      return item;
    }));
  }

  async function load(id) {
    if (!canManage()) {
      clear();
      return;
    }
    const task = tasks.begin();
    if (!id || !task) return;
    const [accessResult, plansResult, subscriptions] = await Promise.all([
      client.from("client_access").select("membership_id").eq("contact_id", id).maybeSingle(),
      client.from("billing_plans")
        .select("id,program_code,name,billing_interval,interval_count,amount_cents,currency")
        .eq("active", true).eq("currency", "CAD").in("billing_interval", ["monthly", "custom"]).order("name"),
      client.rpc("staff_billing_subscription_list", { p_contact: id }),
    ]);
    if (!tasks.current(task) || !canManage() || id !== contactId) return;
    if (accessResult.error || plansResult.error || subscriptions.error) {
      el("client-billing-section").classList.remove("hidden");
      el("client-billing-manage").disabled = true;
      portal.showStatus(el("client-billing-status"), "Client billing could not be loaded.", "error");
      return;
    }

    const membershipId = accessResult.data?.membership_id;
    if (!membershipId) return;
    const result = await client.from("client_memberships").select("id,program_code,commitment_ends_at")
      .eq("id", membershipId).maybeSingle();
    if (!tasks.current(task) || !canManage() || id !== contactId) return;
    if (result.error || !result.data) return;

    membership = result.data;
    plans = (plansResult.data || []).filter(plan => !plan.program_code || plan.program_code === membership.program_code);
    subscription = (subscriptions.data || []).find(row => row.membership_id === membershipId) || null;
    portal.showStatus(el("client-billing-status"), "");
    render();
  }

  async function sessionToken(session) {
    const { data } = await client.auth.getSession();
    if (!portal.isStaffSessionCurrent(session) || data?.session?.user?.id !== session.userId) {
      throw Error("Please sign in again.");
    }
    return data.session.access_token;
  }

  async function showConnection(session, at) {
    const labels = {
      test: "Connected — test mode",
      live: "Connected — live",
      not_connected: "Not connected",
      error: "Connection error",
    };
    try {
      const token = await sessionToken(session);
      const response = await fetch("/.netlify/functions/portal-billing-provider-status", {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
        cache: "no-store",
      });
      if (!response.ok) return;
      const result = await response.json();
      if (at !== dialogVersion || !portal.isStaffSessionCurrent(session) || !canManage() ||
          !Object.hasOwn(labels, result.status)) return;
      const connection = document.createElement("p");
      connection.id = "client-billing-connection";
      connection.className = "client-billing-connection";
      connection.textContent = "NMI · " + labels[result.status];
      el("client-billing-actions").before(connection);
    } catch {
      // Keep the connection surface absent when the server has not authorized it.
    }
  }

  function actionButton(label, action) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "secondary-button compact";
    button.textContent = label;
    button.addEventListener("click", action);
    return button;
  }

  function renderActions() {
    const actions = el("client-billing-actions");
    actions.replaceChildren();
    if (!subscription?.managed) return;
    const recordExternal = () => {
      const form = el("client-billing-external-form");
      form.hidden = !form.hidden;
      if (form.hidden) return;
      const today = new Date();
      const local = new Date(today.getTime() - today.getTimezoneOffset() * 60000);
      form.elements.date.max = local.toISOString().slice(0, 10);
      form.elements.date.value = form.elements.date.max;
      form.elements.amount.value = (subscription.amount_cents / 100).toFixed(2);
      form.elements.amount.focus();
    };

    if (subscription.can_link) actions.append(actionButton("Get payment setup link", () => act("link")));
    if (subscription.can_pause) actions.append(actionButton("Pause", () => act("pause")));
    if (subscription.can_resume) actions.append(actionButton("Resume", () => act("resume")));
    if (subscription.can_retry) {
      actions.append(actionButton("Retry charge", () => {
        if (window.confirm("Retry this subscription’s outstanding payment?")) void act("retry");
      }));
    }
    if (subscription.can_external) {
      actions.append(actionButton("Record external payment", recordExternal));
    }
    if (subscription.can_cancel) {
      actions.append(actionButton("Cancel subscription", () => {
        if (window.confirm("Cancel future charges and keep the subscription history?")) void act("cancel");
      }));
    }
  }

  function fillModal() {
    const select = el("client-billing-plan");
    const assignable = !subscription || subscription.can_assign;
    select.replaceChildren(new Option("Select approved billing plan", ""));
    for (const plan of plans) select.append(new Option(plan.name + " · " + terms(plan), plan.id));
    if (subscription?.billing_plan_id && !plans.some(plan => plan.id === subscription.billing_plan_id)) {
      select.append(new Option(subscription.billing_plan_name || "Current plan", subscription.billing_plan_id));
    }
    select.value = subscription?.billing_plan_id || "";
    select.disabled = !assignable;
    select.required = assignable;
    el("client-billing-submit").hidden = !assignable || !plans.length;
    el("client-billing-subscription-status").textContent = subscription
      ? (subscription.managed && subscription.status === "pending" ? "Pending payment setup" : portal.titleCase(subscription.status))
      : "Not assigned";
    el("client-billing-start").textContent = date(subscription?.started_at);
    el("client-billing-next-charge").textContent = date(subscription?.next_charge_at);
    renderActions();
  }

  function openModal() {
    const session = portal.captureStaffSession();
    if (!membership || !canManage() || !session) return;

    const at = ++dialogVersion;
    fillModal();
    el("client-billing-connection")?.remove();
    status(!plans.length && !subscription ? "No active billing plans are available for this program." : "");
    el("client-billing-modal").classList.remove("hidden");
    el("client-billing-modal").setAttribute("aria-hidden", "false");
    el("client-billing-modal-title").setAttribute("tabindex", "-1");
    el("client-billing-modal-title").focus();
    void showConnection(session, at);
  }

  function showSetupLink(value) {
    let link;
    try {
      link = new URL(value, window.location.origin);
    } catch {
      return;
    }
    if (link.origin !== window.location.origin || link.pathname !== "/pay/subscription/" || !/^#[A-Za-z0-9_-]+$/.test(link.hash)) return;
    const actions = el("client-billing-actions");
    const existing = actions.querySelector(".client-billing-setup-link");
    if (existing) existing.remove();
    const group = document.createElement("div");
    group.className = "client-billing-setup-link";
    const label = document.createElement("label");
    label.textContent = "Secure payment setup link";
    const input = document.createElement("input");
    input.type = "url";
    input.value = link.href;
    input.readOnly = true;
    input.addEventListener("focus", () => input.select());
    label.append(input);
    const copy = actionButton("Copy link", async () => {
      try {
        await navigator.clipboard.writeText(input.value);
        copy.textContent = "Link copied";
      } catch {
        input.focus();
      }
    });
    group.append(label, copy);
    actions.append(group);
  }

  async function act(action, fields = {}) {
    const session = portal.captureStaffSession();
    if (!session || !canManage() || !membership || pendingAction) return;
    const at = dialogVersion;
    const id = contactId;
    const body = action === "assign" ? { membership_id: membership.id, ...fields }
      : { subscription_id: subscription?.subscription_id, ...fields };
    pendingAction = true;
    el("client-billing-form").setAttribute("aria-busy", "true");
    status(action === "link" ? "Creating a secure payment setup link…" : "Updating subscription…");
    try {
      const token = await sessionToken(session);
      const response = await fetch("/api/billing-subscriptions/staff-" + action, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify(body),
        cache: "no-store",
      });
      const result = await response.json();
      if (!portal.isStaffSessionCurrent(session) || !canManage() || id !== contactId) return;
      if (!response.ok) {
        const errors = {
          payments_unavailable: "Billing is unavailable in this environment.",
          billing_plan_unavailable: "Choose an active billing plan for this program.",
          billing_subscription_unavailable: "This subscription cannot be changed with its current payment or enrollment state.",
          billing_enrollment_autopay_exists: "This enrollment already has an automatic payment schedule.",
          billing_external_amount_invalid: "Enter the full amount due, a date already reached, and the payment method.",
          billing_subscription_not_due: "There is no charge due for this period.",
          payment_processing: "This payment needs review before the subscription can be changed.",
          sandbox_recipient_not_allowed: "This contact is outside the test recipient list.",
          payment_declined: "The charge was declined.",
          subscription_pending: "Complete payment setup before changing this subscription.",
        };
        if (at === dialogVersion) status(errors[result.error] || "The subscription action could not be completed. Refresh and try again.", "error");
        return;
      }

      if (action !== "link") {
        await load(id);
        document.dispatchEvent(new CustomEvent("ra:billing-subscription-saved"));
      }
      if (at !== dialogVersion || !portal.isStaffSessionCurrent(session) || id !== contactId || !canManage()) return;
      if (action !== "link") fillModal();
      if (action === "external") {
        const external = el("client-billing-external-form");
        external.reset();
        external.hidden = true;
      }
      if (result.url) {
        showSetupLink(result.url);
        status("Share the secure setup link so the client can approve automatic payments.", "success");
      } else if (action === "retry" && subscription?.status === "past_due") {
        status(failure(subscription) || "The automatic charge is still past due.", "error");
      } else {
        status(action === "external" ? "External payment recorded." : "Subscription updated.", "success");
      }
    } catch {
      if (at === dialogVersion && portal.isStaffSessionCurrent(session) && canManage()) {
        status("The subscription action could not be completed. Refresh and try again.", "error");
      }
    } finally {
      pendingAction = false;
      el("client-billing-form").removeAttribute("aria-busy");
    }
  }

  document.addEventListener("ra:contact-opened", event => {
    clear();
    contactId = event.detail.contactId;
    void load(contactId);
  });
  document.addEventListener("ra:contact-closed", () => {
    contactId = null;
    clear();
  });
  document.addEventListener("ra:staff-access-reset", () => {
    contactId = null;
    clear();
  });
  document.addEventListener("ra:permissions-loaded", () => void load(contactId));
  document.addEventListener("ra:billing-plan-saved", () => void load(contactId));
  el("client-billing-manage").addEventListener("click", openModal);
  el("client-billing-form").addEventListener("submit", event => {
    event.preventDefault();
    const select = el("client-billing-plan");
    if (!select.disabled && plans.some(plan => plan.id === select.value)) {
      void act("assign", { billing_plan_id: select.value });
    }
  });
  el("client-billing-external-form").addEventListener("submit", event => {
    event.preventDefault();
    const { amount, date: received, note } = event.currentTarget.elements;
    const amountCents = Math.round(Number(amount.value) * 100);
    const timestamp = new Date(received.value + "T00:00:00");
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || Number.isNaN(timestamp.getTime()) || note.value.trim().length < 2) {
      status("Enter the amount, date, and payment method.", "error");
      return;
    }
    void act("external", { amount_cents: amountCents, received_at: timestamp.toISOString(), method_note: note.value.trim() });
  });
  document.querySelectorAll("[data-client-billing-close]").forEach(node => node.addEventListener("click", closeModal));
})();
