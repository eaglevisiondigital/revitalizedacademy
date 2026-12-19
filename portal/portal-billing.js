(() => {
  "use strict";

  const portal = window.RA_PORTAL;
  if (!portal) return;
  const client = portal.authClient;
  const tasks = portal.createAuthenticatedTaskGuard();
  const memberTasks = portal.createAuthenticatedTaskGuard();
  const el = (id) => document.getElementById(id);
  const canManage = () => portal.hasPermission?.("finance.manage");

  const roster = el("billing-members");
  const planFilter = el("billing-members-plan");
  const stateFilter = el("billing-members-state");
  const memberList = el("billing-members-list");
  const memberStatus = el("billing-members-status");
  const showMore = el("billing-members-more");
  const pageSize = 25;
  let members = [];
  let shown = 0;
  let plans = [];
  let programs = [];
  let editing = null;
  let modalVersion = 0;

  function stat(label, value, warn = false) {
    const card = document.createElement("div");
    card.className = "billing-operations-stat" + (warn ? " warn" : "");
    const span = document.createElement("span");
    span.textContent = label;
    const strong = document.createElement("strong");
    strong.textContent = String(value);
    card.append(span, strong);
    return card;
  }

  function empty(message) {
    const node = document.createElement("div");
    node.className = "empty-state";
    node.textContent = message;
    return node;
  }

  function details(title, note = "") {
    const cell = document.createElement("div");
    cell.className = "billing-subscription-plan";
    const strong = document.createElement("strong");
    strong.textContent = title;
    const span = document.createElement("span");
    span.textContent = note;
    cell.append(strong, span);
    return cell;
  }

  function cadence(interval, count = 1) {
    if (interval === "monthly" || interval === "custom") {
      return Number(count) > 1 ? "Every " + count + " months" : "Monthly";
    }
    return portal.titleCase(interval);
  }

  function terms(row) {
    if (row?.amount_cents == null || !row.billing_interval) return "Billing terms unavailable";
    const amount = new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: row.currency || "CAD",
      currencyDisplay: "code",
    }).format(row.amount_cents / 100);
    return amount + " · " + cadence(row.billing_interval, row.interval_count);
  }

  function failure(row) {
    if (row?.status !== "past_due" || !row.last_failure_at) return "";
    const reasons = {
      card_declined: "Card declined",
      declined: "Card declined",
      payment_declined: "Card declined",
      gateway_declined: "Payment declined",
      insufficient_funds: "Insufficient funds",
      expired_card: "Card expired",
      payment_method_missing: "Payment method needed",
      payment_method_unavailable: "Payment method unavailable",
      payment_failed: "Payment failed",
      payment_method_pending_verification: "Payment method needs confirmation",
      payment_under_review: "Payment needs review",
      billing_details_changed: "Billing details changed",
      gateway_unavailable: "Payment service unavailable",
      gateway_error: "Payment service unavailable",
      manual_review: "Payment needs review",
      review: "Payment needs review",
    };
    return (reasons[row.failure_category] || "Payment failed") + " · " + portal.formatDate(row.last_failure_at, true);
  }

  portal.billingPresentation = { terms, failure };

  // Check the contact, session and server/database agreement without creating
  // a payment request. Never cache a result across links or payment actions.
  portal.staffCheckoutIsTest = async (id, current) => {
    const staff = portal.captureStaffSession();
    const valid = () => current() && canManage() && portal.isStaffSessionCurrent(staff);
    try {
      const session = (await client.auth.getSession()).data.session;
      if (!id || !staff || !valid() || session?.user?.id !== staff.userId) return false;
      const response = await fetch("/api/payments/staff-checkout-safety", {
        method: "POST", cache: "no-store", redirect: "error",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
        body: JSON.stringify({contact_id:id, currency:"CAD"}),
      });
      return response.ok && (await response.json()).checkout === "test" && valid();
    } catch {
      return false;
    }
  };

  portal.confirmTestPayment = async (id, action, current) => {
    const staff = portal.captureStaffSession();
    const valid = () => current() && canManage() && portal.isStaffSessionCurrent(staff);
    return !!staff && await portal.staffCheckoutIsTest(id, valid) && valid() &&
      window.confirm("TEST · No live funds. " + action + " for this test record?") && valid();
  };

  function closeModal() {
    modalVersion++;
    editing = null;
    el("billing-plan-modal").classList.add("hidden");
    el("billing-plan-modal").setAttribute("aria-hidden", "true");
    portal.showStatus(el("billing-plan-status"), "");
  }

  function openClientButton(row) {
    const open = document.createElement("button");
    open.type = "button";
    open.textContent = "Open Client";
    open.setAttribute("aria-label", "Open client " + (row.client_name || row.email || "record"));
    open.addEventListener("click", () => {
      if (canManage() && portal.captureStaffSession()) portal.openContact(row.contact_id);
    });
    return open;
  }

  const memberFilters = [
    ["Programs", "program_code", "program_name"],
    ["Enrollment plans", "enrollment_plan_code", "enrollment_plan_name"],
    ["Billing plans", "billing_plan_id", "billing_plan_name"],
  ];
  const billingDetail = {
    refunded: "Payment refunded", voided: "Payment voided", paused: "Subscription paused",
    processing: "Payment in progress or under review", awaiting_payment: "Awaiting payment",
    external: "External payment", external_schedule: "External installments",
    subscription: "Subscription", enrollment: "Enrollment", cancelled: "Automatic payments stopped",
  };

  function updatePlanFilter() {
    const selected = planFilter.value;
    planFilter.replaceChildren(new Option("All programs and plans", ""));
    for (const [label, key, name] of memberFilters) {
      const choices = new Map();
      for (const row of members) {
        if (row[key]) choices.set(key + ":" + row[key], row[name] || portal.titleCase(row[key]));
      }
      if (!choices.size) continue;
      const group = document.createElement("optgroup");
      group.label = label;
      for (const [id, title] of [...choices].sort((a, b) => a[1].localeCompare(b[1]))) {
        group.append(new Option(title, id));
      }
      planFilter.append(group);
    }
    planFilter.value = selected;
    if (planFilter.selectedIndex < 0) planFilter.selectedIndex = 0;
  }

  function renderMembers(append = false) {
    if (!canManage() || !roster.open) return;
    if (!append) {
      shown = 0;
      memberList.replaceChildren();
    }
    const matches = members.filter(row =>
      (!planFilter.value || memberFilters.some(([, key]) => planFilter.value === key + ":" + row[key])) &&
      (!stateFilter.value || stateFilter.value === row.billing_state)
    );
    for (const row of matches.slice(shown, shown + pageSize)) {
      const item = document.createElement("article");
      item.className = "billing-member";
      const status = details(portal.titleCase(row.billing_state), billingDetail[row.billing_detail]);
      status.classList.toggle("past-due", row.billing_state === "past_due");
      const plan = row.billing_plan_name || row.enrollment_plan_name;
      const program = [row.program_name || row.program_code, row.billing_plan_name && row.enrollment_plan_name]
        .filter(Boolean).join(" · ");
      const open = openClientButton(row);
      open.className = "secondary-button compact";
      item.append(details(row.client_name || "Client", row.email), details(plan || "No plan assigned", program), status, open);
      memberList.append(item);
      shown++;
    }
    showMore.hidden = shown >= matches.length;
    memberStatus.textContent = matches.length ? "Showing " + shown + " of " + matches.length + " memberships."
      : members.length ? "No memberships match these filters." : "No memberships to show.";
  }

  function clearMembers() {
    memberTasks.cancel();
    members = [];
    memberList.replaceChildren();
    memberStatus.textContent = "";
    showMore.hidden = true;
    updatePlanFilter();
    stateFilter.value = "";
  }

  async function loadMembers() {
    if (!roster.open || !canManage()) return clearMembers();
    const task = memberTasks.begin();
    if (!task) return;
    memberList.replaceChildren();
    members = [];
    showMore.hidden = true;
    memberStatus.textContent = "Loading memberships…";
    try {
      const {data, error} = await client.rpc("staff_billing_members_by_plan");
      if (!memberTasks.current(task) || !roster.open || !canManage()) return;
      if (error || !Array.isArray(data)) throw Error();
      members = data;
      updatePlanFilter();
      renderMembers();
    } catch {
      if (!memberTasks.current(task) || !canManage()) return;
      clearMembers();
      memberStatus.textContent = "Memberships could not be loaded. Refresh to try again.";
    }
  }

  function renderSubscriptions(subscriptions) {
    const now = Date.now();
    const nextWeek = now + 7 * 86400000;
    const active = subscriptions.filter(row => row.status === "active").length;
    const pastDue = subscriptions.filter(row => row.status === "past_due").length;
    const paused = subscriptions.filter(row => row.status === "paused").length;
    const upcoming = subscriptions.filter(row => {
      const next = Date.parse(row.next_charge_at);
      return next >= now && next <= nextWeek;
    }).length;
    const failed = subscriptions.reduce((sum, row) => sum + Number(row.failed_payment_count || 0), 0);
    el("billing-operations-metrics").replaceChildren(
      stat("Active", active),
      stat("Past Due", pastDue, pastDue > 0),
      stat("Paused", paused),
      stat("Charges in 7 days", upcoming),
      stat("Failed Payments", failed, failed > 0)
    );
    const list = el("billing-operations-list");
    if (!subscriptions.length) {
      list.replaceChildren(empty("No recurring membership subscriptions yet."));
      return;
    }

    const cards = subscriptions.map(row => {
      const item = document.createElement("article");
      item.className = "billing-subscription-item";
      item.classList.toggle("past-due", row.status === "past_due");
      const person = details(row.client_name || row.email || "Client", row.email || row.program_name);
      const plan = details(row.billing_plan_name || row.program_name || "Membership", terms(row));
      const state = document.createElement("div");
      state.className = "billing-subscription-state";
      state.classList.toggle("warn", row.status === "past_due");
      state.textContent = portal.titleCase(row.status);
      const charge = details(
        row.next_charge_at ? portal.formatDate(row.next_charge_at, true) : "No next charge",
        failure(row)
      );
      const actions = document.createElement("div");
      actions.className = "billing-subscription-actions";
      actions.append(openClientButton(row));
      item.append(person, plan, state, charge, actions);
      return item;
    });
    list.replaceChildren(...cards);
  }

  function renderPlans() {
    const list = el("billing-plan-list");
    if (!plans.length) {
      list.replaceChildren(empty("No billing plans yet."));
      return;
    }

    const cards = plans.map(plan => {
      const row = document.createElement("article");
      row.className = "billing-plan-item";
      const program = programs.find(item => item.program_code === plan.program_code);
      const description = details(plan.name, program?.name || plan.program_code || "Any program");
      const pricing = details(terms(plan), plan.commitment_months ? plan.commitment_months + " month commitment" : "");
      const active = document.createElement("span");
      active.className = "billing-subscription-state";
      active.textContent = plan.active ? "Active" : "Inactive";
      const actions = document.createElement("div");
      actions.className = "billing-subscription-actions";
      const edit = document.createElement("button");
      edit.type = "button";
      edit.textContent = "Edit plan";
      edit.setAttribute("aria-label", "Edit billing plan " + plan.name);
      edit.addEventListener("click", () => openPlanModal(plan));
      actions.append(edit);
      row.append(description, pricing, active, actions);
      return row;
    });
    list.replaceChildren(...cards);
  }

  function clear() {
    tasks.cancel();
    roster.open = false;
    clearMembers();
    plans = [];
    programs = [];
    closeModal();
    el("billing-plan-form").reset();
    el("billing-operations-panel").classList.add("hidden");
    el("billing-operations-metrics").replaceChildren();
    el("billing-operations-list").replaceChildren();
    el("billing-plan-list").replaceChildren();
  }

  async function load() {
    if (!canManage()) {
      clear();
      return;
    }
    const task = tasks.begin();
    if (!task) return;
    el("billing-operations-panel").classList.remove("hidden");
    if (roster.open) loadMembers();

    const [subsResult, plansResult, programsResult] = await Promise.all([
      client.rpc("staff_billing_subscription_list"),
      client.from("billing_plans")
        .select("id,program_code,name,description,billing_interval,interval_count,amount_cents,currency,commitment_months,grace_days,active")
        .order("name"),
      client.from("program_catalog").select("program_code,name,active").order("name"),
    ]);
    if (!tasks.current(task) || !canManage()) return;

    if (subsResult.error) {
      el("billing-operations-metrics").replaceChildren();
      el("billing-operations-list").replaceChildren(empty("Subscriptions could not be loaded."));
    } else {
      renderSubscriptions(subsResult.data || []);
    }
    plans = plansResult.data || [];
    programs = programsResult.data || [];
    if (plansResult.error) {
      el("billing-plan-list").replaceChildren(empty("Billing plans could not be loaded."));
    } else {
      renderPlans();
    }
  }

  function toggleInterval() {
    const interval = el("billing-plan-interval");
    const custom = !interval.disabled && interval.value === "custom";
    el("billing-plan-interval-field").hidden = !custom;
    el("billing-plan-interval-count").required = custom;
  }

  function openPlanModal(plan = null) {
    if (!canManage() || !portal.captureStaffSession()) return;
    modalVersion++;
    editing = plan;
    el("billing-plan-form").reset();
    el("billing-plan-modal-title").textContent = plan ? "Edit membership billing plan" : "Create membership billing plan";
    el("billing-plan-submit").textContent = plan ? "Save Billing Plan" : "Create Billing Plan";
    const historical = plan && !configurable(plan);
    const note = el("billing-plan-edit-note");
    note.hidden = !plan;
    note.textContent = historical
      ? terms(plan) + ". Create a CAD plan to offer new subscriptions."
      : "Price and interval changes apply to future subscriptions. Current subscriptions keep their enrolled terms.";
    el("billing-plan-interval").disabled = Boolean(historical);
    el("billing-plan-interval-count").disabled = Boolean(historical);
    el("billing-plan-amount").disabled = Boolean(historical);
    el("billing-plan-cadence-field").hidden = Boolean(historical);
    el("billing-plan-amount-field").hidden = Boolean(historical);
    portal.showStatus(el("billing-plan-status"), "");

    const select = el("billing-plan-program");
    select.replaceChildren(new Option("Any program", ""));
    const selectable = programs.filter(row => row.active || row.program_code === plan?.program_code);
    for (const row of selectable) select.append(new Option(row.name, row.program_code));
    if (plan?.program_code && !selectable.some(row => row.program_code === plan.program_code)) {
      select.append(new Option(plan.program_code, plan.program_code));
    }

    if (plan) {
      select.value = plan.program_code || "";
      el("billing-plan-name").value = plan.name;
      el("billing-plan-description").value = plan.description || "";
      const isCustom = ["monthly", "custom"].includes(plan.billing_interval) && Number(plan.interval_count) > 1;
      el("billing-plan-interval").value = isCustom ? "custom" : "monthly";
      el("billing-plan-interval-count").value = isCustom ? plan.interval_count : 2;
      el("billing-plan-amount").value = (plan.amount_cents / 100).toFixed(2);
      el("billing-plan-grace").value = plan.grace_days;
      el("billing-plan-active").value = plan.active ? "active" : "inactive";
    }
    toggleInterval();
    el("billing-plan-modal").classList.remove("hidden");
    el("billing-plan-modal").setAttribute("aria-hidden", "false");
    el("billing-plan-name").focus();
  }

  function configurable(plan) {
    return plan.currency === "CAD" && plan.amount_cents > 0 && plan.amount_cents <= 2000000000 &&
      ((plan.billing_interval === "monthly" && plan.interval_count === 1) ||
        (plan.billing_interval === "custom" && plan.interval_count >= 2 && plan.interval_count <= 120));
  }

  async function savePlan(event) {
    event.preventDefault();
    const session = portal.captureStaffSession();
    const submit = el("billing-plan-submit");
    if (!session || !canManage() || submit.disabled) return;
    const status = el("billing-plan-status");
    const plan = editing;
    const at = modalVersion;
    const historical = plan && !configurable(plan);
    const amount = Math.round(Number(el("billing-plan-amount").value) * 100);
    const name = el("billing-plan-name").value.trim();
    if (!name || (!historical && (!Number.isSafeInteger(amount) || amount <= 0))) {
      portal.showStatus(status, "Enter a name and a positive CAD amount.", "error");
      return;
    }

    const interval = el("billing-plan-interval").value;
    const updates = {
      name,
      program_code: el("billing-plan-program").value || null,
      description: el("billing-plan-description").value.trim() || null,
      ...(!historical && {
        billing_interval: interval,
        interval_count: interval === "custom" ? Number(el("billing-plan-interval-count").value) : 1,
        amount_cents: amount,
        currency: "CAD",
      }),
      grace_days: Number(el("billing-plan-grace").value),
      active: el("billing-plan-active").value === "active",
    };

    submit.disabled = true;
    portal.showStatus(status, "Saving billing plan…");
    try {
      const result = plan
        ? await client.from("billing_plans").update(updates).eq("id", plan.id).select("id").single()
        : await client.from("billing_plans").insert({
          ...updates, plan_key: "billing-" + crypto.randomUUID(), created_by: session.userId,
        }).select("id").single();
      if (!portal.isStaffSessionCurrent(session) || !canManage()) return;
      if (result.error || !result.data) {
        if (at === modalVersion) {
          portal.showStatus(status, "The billing plan could not be saved. Check the values and try again.", "error");
        }
        return;
      }
      if (at === modalVersion) closeModal();
      document.dispatchEvent(new CustomEvent("ra:billing-plan-saved"));
      await load();
    } catch {
      if (portal.isStaffSessionCurrent(session) && canManage() && at === modalVersion) {
        portal.showStatus(status, "The billing plan could not be saved. Try again.", "error");
      }
    } finally {
      submit.disabled = false;
    }
  }

  el("billing-new-plan").addEventListener("click", () => openPlanModal());
  roster.addEventListener("toggle", loadMembers);
  for (const filter of [planFilter, stateFilter]) filter.addEventListener("change", () => renderMembers());
  showMore.addEventListener("click", () => renderMembers(true));
  el("billing-members-refresh").addEventListener("click", loadMembers);
  document.addEventListener("ra:workspace-changed", event => {
    if (event.detail?.workspace === "billing" && roster.open) loadMembers();
  });
  el("billing-plan-interval").addEventListener("change", toggleInterval);
  el("billing-plan-form").addEventListener("submit", savePlan);
  document.querySelectorAll("[data-billing-plan-close]").forEach(node => node.addEventListener("click", closeModal));
  document.addEventListener("ra:permissions-loaded", load);
  document.addEventListener("ra:billing-subscription-saved", load);
  for (const event of ["ra:staff-access-reset", "ra:permissions-reset", "ra:identity-reset"]) {
    document.addEventListener(event, clear);
  }
})();
