(() => {
  "use strict";

  const portal = window.RA_PORTAL;
  if (!portal) return;
  const client = portal.authClient;
  const tasks = portal.createAuthenticatedTaskGuard();
  const el = (id) => document.getElementById(id);
  const canManage = () => portal.hasPermission?.("finance.manage") && portal.hasPermission?.("finance.view");
  const needsTest = () => window.RVA_PUBLIC_CONFIG?.managedBillingOnly ||
    window.RVA_PUBLIC_CONFIG?.paymentMode === "synthetic" || window.RVA_ENV?.paymentMode === "synthetic";
  const unverified = "The subscription could not be verified. Reopen the contact and check the saved plan before retrying.";
  const { terms, failure } = portal.billingPresentation;

  let contactId = null;
  let membership = null;
  let subscription = null;
  let plans = [];
  let dialogVersion = 0;
  let pendingAction = false;
  let checkoutOpened = false;
  const membershipSelector = document.createElement("select");
  membershipSelector.setAttribute("aria-label", "Membership to bill");

  const refundLabels = {
    processing: "Processing",
    review: "Needs review",
    failed: "Attempt failed in this ledger. Confirm the outcome with Finance before retrying.",
    succeeded: "Refunded",
  };

  function date(value, missing = "Not scheduled") {
    return value ? portal.formatDate(value, true) : missing;
  }

  function status(message, type) {
    portal.showStatus(el("client-billing-form-status"), message, type);
  }

  function closeRefundForm() {
    el("client-billing-refund-form")?.remove();
  }

  function closeModal() {
    dialogVersion++;
    checkoutOpened = false;
    el("client-billing-modal").classList.add("hidden");
    el("client-billing-modal").setAttribute("aria-hidden", "true");
    el("client-billing-plan").removeAttribute("aria-busy");
    el("client-billing-plan").dispatchEvent(new CustomEvent("ra:billing-closed"));
    el("client-billing-actions").replaceChildren();
    closeRefundForm();
    const external = el("client-billing-external-form");
    external.hidden = true;
    external.reset();
    status("");
  }

  function clear() {
    tasks.cancel();
    closeModal();
    membership = null;
    membershipSelector.remove();
    membershipSelector.replaceChildren();
    membershipSelector.onchange = null;
    subscription = null;
    plans = [];
    el("client-billing-section").classList.add("hidden");
    el("client-billing-chip").textContent = "Not Set";
    el("client-billing-summary").replaceChildren();
    el("client-billing-failure").textContent = "";
    el("client-billing-status").textContent = "";
    el("client-billing-plan").replaceChildren();
    el("client-billing-subscription-status").textContent = "Not assigned";
    el("client-billing-start").textContent = "Not scheduled";
    el("client-billing-next-charge").textContent = "Not scheduled";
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

  function unavailable(message) {
    clear();
    el("client-billing-section").classList.remove("hidden");
    el("client-billing-manage").disabled = true;
    portal.showStatus(el("client-billing-status"), message, "error");
  }

  function activeCatalog() {
    return client.from("billing_plans")
      .select("id,plan_key,program_code,name,billing_interval,interval_count,amount_cents,currency")
      .eq("active", true).eq("currency", "CAD").in("billing_interval", ["monthly", "custom"]).order("name");
  }

  function forMembership(catalog) {
    return catalog.filter(plan => !plan.program_code || plan.program_code === membership.program_code);
  }

  async function load(id, onError) {
    if (!canManage()) {
      clear();
      return;
    }
    const task = tasks.begin();
    if (!id || !task) return;
    let memberships, plansResult, subscriptions;
    try {
      [memberships, plansResult, subscriptions] = await Promise.all([
        client.from("client_memberships").select("id,program_code,status,created_at,commitment_ends_at")
          .eq("primary_contact_id", id).order("created_at", { ascending: false }),
        activeCatalog(),
        client.rpc("staff_billing_subscription_list", { p_contact: id }),
      ]);
      if (![memberships, plansResult, subscriptions].every(result => !result.error && Array.isArray(result.data))) {
        throw Error();
      }
    } catch {
      if (!tasks.current(task) || !canManage() || id !== contactId) return;
      return unavailable(onError || "Client billing could not be loaded. Reopen the contact to retry.");
    }
    if (!tasks.current(task) || !canManage() || id !== contactId) return;

    // Staff can assign billing before a client account has been linked. Only
    // primary memberships may be billed from this contact's record.
    const byMembership = new Map((subscriptions.data || []).filter(row => row.contact_id === id)
      .map(row => [row.membership_id, row]));
    const choices = (memberships.data || []).filter(row =>
      !["completed", "cancelled"].includes(row.status) || byMembership.has(row.id));
    if (onError && !choices.some(row => row.id === membership?.id)) return unavailable(onError);
    if (!choices.length) return clear();
    const selectMembership = row => {
      membership = row;
      plans = forMembership(plansResult.data);
      subscription = byMembership.get(row.id) || null;
      render();
      portal.showStatus(el("client-billing-status"), !plans.length && !subscription
        ? "No active billing plans. Open Manage Billing for setup instructions." : "");
    };
    const selected = choices.find(row => row.id === membership?.id) ||
      choices.find(row => !["completed", "cancelled"].includes(row.status)) || choices[0];
    membershipSelector.remove();
    membershipSelector.replaceChildren();
    membershipSelector.onchange = null;
    if (choices.length > 1) {
      for (const row of choices) {
        const name = [portal.titleCase(row.program_code.replaceAll("-", " ")), portal.titleCase(row.status),
          date(row.created_at), byMembership.get(row.id)?.billing_plan_name].filter(Boolean).join(" · ");
        membershipSelector.append(new Option(name, row.id));
      }
      membershipSelector.value = selected.id;
      membershipSelector.onchange = () => {
        if (id !== contactId || !tasks.current(task) || !canManage()) return;
        const choice = choices.find(row => row.id === membershipSelector.value);
        if (!choice) return;
        closeModal();
        selectMembership(choice);
      };
      el("client-billing-summary").before(membershipSelector);
    }
    selectMembership(selected);
    return true;
  }

  async function sessionToken(session) {
    const { data } = await client.auth.getSession();
    if (!portal.isStaffSessionCurrent(session) || data?.session?.user?.id !== session.userId) {
      throw Error("Please sign in again.");
    }
    return data.session.access_token;
  }

  function actionButton(label, action) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "secondary-button compact";
    button.textContent = label;
    button.addEventListener("click", () => {
      if (button.isConnected && !pendingAction && canManage()) action();
    });
    return button;
  }

  function paymentAmount(cents) {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: subscription.currency,
      currencyDisplay: "code",
    }).format(cents / 100);
  }

  function canRefundPayment(payment) {
    return payment.method !== "simulation" && payment.can_refund &&
      !payment.refunds?.some(refund => refund.status !== "failed");
  }

  function openRefundForm(payment, trigger) {
    if (pendingAction || !canManage() || !contactId || !subscription?.payments?.includes(payment) || !canRefundPayment(payment)) return;
    closeRefundForm();
    status("");

    const form = document.createElement("form");
    form.id = "client-billing-refund-form";
    form.className = "people-form client-billing-external";
    const heading = document.createElement("h3");
    heading.textContent = "Refund " + paymentAmount(payment.amount_cents);
    const label = document.createElement("label");
    label.textContent = "Refund reason";
    const reason = document.createElement("textarea");
    reason.required = true;
    reason.minLength = 3;
    reason.maxLength = 240;
    label.append(reason);
    const controls = document.createElement("div");
    controls.className = "people-form-actions";
    const cancel = actionButton("Cancel refund", () => {
      closeRefundForm();
      trigger.focus();
    });
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.className = "primary-button";
    submit.textContent = "Issue full refund";
    controls.append(cancel, submit);
    form.append(heading, label, controls);
    el("client-billing-external-form").before(form);
    reason.focus();
    form.addEventListener("submit", event => {
      event.preventDefault();
      const value = reason.value.trim();
      if (value.length < 3 || value.length > 240) {
        status("Enter a refund reason between 3 and 240 characters.", "error");
        reason.focus();
        return;
      }
      if (pendingAction || el(form.id) !== form || !subscription?.payments?.includes(payment) || !canRefundPayment(payment)) return;
      submit.disabled = true;
      void act("refund", { contact_id: contactId, attempt_id: payment.attempt_id, reason: value })
        .finally(() => { submit.disabled = false; });
    });
  }

  function renderPaymentHistory(actions) {
    const payments = subscription?.payments || [];
    if (!payments.length) return;
    const history = document.createElement("section");
    history.className = "client-billing-history";
    const heading = document.createElement("h3");
    heading.textContent = "Payment history";
    const charges = document.createElement("ul");
    for (const payment of payments) {
      const charge = document.createElement("li");
      const summary = document.createElement("strong");
      const label = payment.method === "simulation" ? "TEST simulation" :
        payment.method === "external" ? "External payment" : "Charge";
      summary.textContent = [label,
        paymentAmount(payment.amount_cents), date(payment.occurred_at, "Date unavailable"),
        payment.method === "external" ? payment.method_note : null].filter(Boolean).join(" · ");
      charge.append(summary);
      if (canRefundPayment(payment)) {
        const refund = actionButton("Refund", () => openRefundForm(payment, refund));
        refund.setAttribute("aria-label", "Refund charge of " + paymentAmount(payment.amount_cents) +
          " from " + date(payment.occurred_at, "an unavailable date"));
        charge.append(refund);
      }
      if (payment.refunds?.length) {
        const refunds = document.createElement("ul");
        for (const refund of payment.refunds) {
          const item = document.createElement("li");
          const details = [
            "Refund",
            refundLabels[refund.status] || "Status unavailable",
            paymentAmount(refund.amount_cents),
            date(refund.issued_at, "Date unavailable"),
            refund.issued_by_name,
          ];
          item.textContent = details.filter(Boolean).join(" · ");
          if (refund.reason) {
            const note = document.createElement("p");
            note.textContent = "Reason: " + refund.reason;
            item.append(note);
          }
          refunds.append(item);
        }
        charge.append(refunds);
      }
      charges.append(charge);
    }
    history.append(heading, charges);
    actions.append(history);
  }

  async function verifySetupButton(button) {
    const id = contactId;
    const current = () => button.isConnected && id === contactId && canManage();
    button.disabled = true;
    button.textContent = "Checking TEST mode…";
    const verified = await portal.staffCheckoutIsTest?.(id, current);
    if (!current()) return false;
    button.textContent = verified ? "TEST · Get payment setup link" : "Setup link unavailable · TEST mode unverified";
    button.disabled = !verified;
    return verified;
  }

  function changeTarget() {
    if (!window.RVA_PUBLIC_CONFIG?.managedBillingOnly || subscription?.can_change_plan !== true ||
        subscription.status !== "active" || subscription.currency !== "CAD" || subscription.plan_change?.status === "scheduled") return;
    const monthly = subscription.amount_cents === 9900 && subscription.interval_count === 1;
    if (!monthly && !(subscription.amount_cents === 26700 && subscription.interval_count === 3)) return;
    return plans.find(plan => plan.currency === "CAD" && (monthly
      ? plan.plan_key === "rva_3_month" && plan.amount_cents === 26700 && plan.interval_count === 3
      : plan.plan_key === "rva_coaching_monthly" && plan.amount_cents === 9900 && plan.interval_count === 1));
  }

  function renderPlanChange(actions) {
    if (!window.RVA_PUBLIC_CONFIG?.managedBillingOnly) return;
    const change = subscription.plan_change;
    if (change) {
      const note = document.createElement("p");
      const label = change.status === "scheduled" ? "Scheduled" : "Awaiting payer approval";
      note.textContent = label + " · " + paymentAmount(change.amount_cents) +
        (change.interval_count === 1 ? " monthly" : " every three months") + " from " + date(change.effective_at) + ".";
      actions.append(note);
      if (change.status === "proposed") {
        actions.append(actionButton("Withdraw proposal", () => {
          if (window.confirm("Withdraw this proposal and disable its approval link?")) {
            void act("cancel-change", { change_id: change.change_id });
          }
        }));
      }
    }
    const target = changeTarget();
    if (target) {
      const label = change ? "Replace approval link" : "Propose " + terms(target);
      actions.append(actionButton("TEST · " + label, () => {
        if (window.confirm("Request payer approval for " + terms(target) + " starting " + date(subscription.next_charge_at) +
            "? No payment will be taken today." + (change ? " The earlier approval link will stop working." : ""))) {
          void act("change-plan", { billing_plan_id: target.id });
        }
      }));
    }
  }

  function renderActions() {
    const actions = el("client-billing-actions");
    actions.replaceChildren();
    if (!subscription?.managed) {
      renderPaymentHistory(actions);
      return;
    }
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

    let setupCheck;
    renderPlanChange(actions);
    const scheduled = subscription.plan_change?.status === "scheduled" ? subscription.plan_change : null;
    if (subscription.can_link) {
      const button = actionButton("Get payment setup link", () => act("link"));
      actions.append(button);
      if (needsTest()) setupCheck = verifySetupButton(button);
    }
    if (subscription.status === "active" && subscription.can_pause && subscription.can_external &&
        Date.parse(subscription.next_charge_at) <= Date.now()) {
      const amount = paymentAmount(scheduled?.amount_cents ?? subscription.amount_cents);
      actions.append(actionButton("Charge " + amount + " now", () => {
        if (window.confirm("Charge the saved card " + amount + " for this billing period?")) {
          void act("charge-due", scheduled ? {
            expected_amount_cents: scheduled.amount_cents, expected_change_id: scheduled.change_id,
          } : {});
        }
      }));
    }
    if (subscription.can_pause) actions.append(actionButton("Pause", () => act("pause")));
    if (subscription.can_resume) actions.append(actionButton("Resume", () => act("resume")));
    if (subscription.can_retry) {
      actions.append(actionButton("Retry charge", () => {
        if (window.confirm("Retry this subscription’s outstanding payment?")) void act("retry");
      }));
    }
    if (subscription.can_external && !scheduled) {
      actions.append(actionButton("Record external payment", recordExternal));
    }
    if (subscription.can_cancel) {
      actions.append(actionButton("Cancel subscription", () => {
        if (window.confirm("Cancel future charges and keep the subscription history?")) void act("cancel");
      }));
    }
    renderPaymentHistory(actions);
    return setupCheck;
  }

  function fillModal(loadingPlans = false) {
    const select = el("client-billing-plan");
    const assignable = !["completed", "cancelled"].includes(membership.status) && (!subscription || subscription.can_assign);
    const available = assignable && plans.length > 0;
    select.replaceChildren(new Option(loadingPlans ? "Loading billing plans…" :
      plans.length ? "Select approved billing plan" : "No active billing plans", ""));
    for (const plan of plans) {
      const option = new Option(plan.name + " · " + terms(plan), plan.id);
      // Only the exact approved catalog entry can be preselected for coaching.
      if (plan.plan_key === "rva_coaching_monthly" && plan.currency === "CAD" && plan.amount_cents === 9900 &&
          plan.billing_interval === "monthly" && plan.interval_count === 1) option.dataset.planCode = plan.plan_key;
      select.append(option);
    }
    if (subscription?.billing_plan_id && !plans.some(plan => plan.id === subscription.billing_plan_id)) {
      select.append(new Option(subscription.billing_plan_name || "Current plan", subscription.billing_plan_id));
    }
    select.value = subscription?.billing_plan_id || "";
    select.disabled = !available;
    select.required = available;
    el("client-billing-submit").hidden = !assignable;
    el("client-billing-submit").disabled = !available;
    el("client-billing-subscription-status").textContent = subscription
      ? (subscription.managed && subscription.status === "pending" ? "Pending payment setup" : portal.titleCase(subscription.status))
      : "Not assigned";
    el("client-billing-start").textContent = date(subscription?.started_at);
    el("client-billing-next-charge").textContent = date(subscription?.next_charge_at);
    const setupCheck = renderActions();
    if (assignable && !plans.length && !loadingPlans) {
      const add = el("billing-new-plan");
      if (add && !add.disabled) {
        el("client-billing-actions").append(actionButton("New Billing Plan", () => {
          if (add.disabled || !membership || plans.length) return;
          closeModal();
          add.click();
        }));
      }
    }
    return setupCheck;
  }

  async function openModal() {
    const session = portal.captureStaffSession();
    if (!membership || pendingAction || !canManage() || !session) return;

    const at = ++dialogVersion;
    // A catalog seeded or activated by another session does not fire this
    // page's billing-plan-saved event. Recheck before presenting an empty list.
    const refresh = !plans.length && (!subscription || subscription.can_assign) &&
      !["completed", "cancelled"].includes(membership.status);
    fillModal(refresh);
    el("client-billing-modal").classList.remove("hidden");
    el("client-billing-modal").setAttribute("aria-hidden", "false");
    el("client-billing-modal-title").setAttribute("tabindex", "-1");
    el("client-billing-modal-title").focus();
    const select = el("client-billing-plan");
    if (refresh) {
      const member = membership;
      const current = () => at === dialogVersion && membership === member &&
        portal.isStaffSessionCurrent(session) && canManage();
      select.setAttribute("aria-busy", "true");
      status("Checking active billing plans…");
      try {
        const {data, error} = await activeCatalog();
        if (!current()) return;
        if (error || !Array.isArray(data)) throw Error();
        plans = forMembership(data);
        if (plans.length) portal.showStatus(el("client-billing-status"), "");
        fillModal();
      } catch {
        if (!current()) return;
        select.replaceChildren(new Option("Billing plans unavailable", ""));
        status("Could not load billing plans. Close and reopen Manage Billing to retry.", "error");
        return;
      } finally {
        if (at === dialogVersion) select.removeAttribute("aria-busy");
      }
    }
    status(!plans.length && !subscription
      ? "No active billing plans are available for this program. Finance can add an approved plan under Membership Subscriptions."
      : !el("client-billing-submit").hidden ? "Assigning a plan does not charge a card. The payer must approve automatic payments at checkout." : "");
    if (refresh) select.dispatchEvent(new CustomEvent("ra:billing-plans-refreshed"));
  }

  function showSetupLink(value, verifiedTest, change = false) {
    if (needsTest() && !verifiedTest) return;
    let link;
    try {
      link = new URL(value, window.location.origin);
    } catch {
      return;
    }
    const pattern = change ? /^#change-[A-Za-z0-9_-]{43}$/ : /^#[A-Za-z0-9_-]{43}$/;
    if (link.origin !== window.location.origin || link.username || link.password || link.search ||
        link.pathname !== "/pay/subscription/" || !pattern.test(link.hash)) return;
    const actions = el("client-billing-actions");
    const existing = actions.querySelector(".client-billing-setup-link");
    if (existing) existing.remove();
    const group = document.createElement("div");
    group.className = "client-billing-setup-link";
    const label = document.createElement("label");
    label.textContent = change ? "TEST · Private plan approval link" :
      verifiedTest ? "TEST · No live funds. Secure payment setup link" : "Secure payment setup link";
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
    const checkout = document.createElement("a");
    checkout.href = link.href;
    checkout.target = "_blank";
    checkout.rel = "noopener noreferrer";
    checkout.className = "primary-button compact";
    checkout.textContent = verifiedTest ? "TEST · Open checkout" : "Open checkout";
    checkout.addEventListener("click", () => { checkoutOpened = true; });
    group.append(label, copy);
    if (!change) group.append(checkout);
    actions.append(group);
    return true;
  }

  window.addEventListener("focus", async () => {
    if (!checkoutOpened || pendingAction || !contactId || !canManage()) return;
    checkoutOpened = false;
    const at = dialogVersion;
    const refreshed = await load(contactId).catch(() => false);
    if (!refreshed || at !== dialogVersion || !canManage()) return;
    if (!subscription?.can_link) {
      fillModal();
      status(subscription?.status === "active" ? "Payment received. The paid invoice is on the client record."
        : "Check the subscription and payment history for the latest status.");
    }
    document.dispatchEvent(new CustomEvent("ra:billing-subscription-saved"));
  });

  async function act(action, fields = {}) {
    const session = portal.captureStaffSession();
    if (!session || !canManage() || !membership || pendingAction || el("client-billing-modal").classList.contains("hidden")) return;
    const at = dialogVersion;
    const id = contactId;
    const memberId = membership.id;
    const assigning = action === "assign";
    const proposing = action === "change-plan";
    const target = proposing && changeTarget();
    if (proposing && (!target || fields.billing_plan_id !== target.id)) return;
    const selected = assigning && plans.find(plan => plan.id === fields.billing_plan_id);
    if (assigning && !selected) return;
    const charge = action === "retry" || action === "charge-due";
    const unconfirmed = "Charge status could not be confirmed. Check payment history before taking further action.";
    const current = () => at === dialogVersion && portal.isStaffSessionCurrent(session) && id === contactId &&
      membership?.id === memberId && canManage();
    const refreshRefund = async (blockRetry) => {
      if (!current()) return false;
      closeRefundForm();
      const refreshed = await load(id).catch(() => false);
      if (!current()) return false;
      if (refreshed) {
        if (blockRetry && subscription?.payments) {
          subscription = { ...subscription, payments: subscription.payments.map(payment =>
            payment.attempt_id === fields.attempt_id ? { ...payment, can_refund: false } : payment) };
        }
        fillModal();
      } else {
        el("client-billing-actions").replaceChildren();
      }
      document.dispatchEvent(new CustomEvent("ra:billing-subscription-saved"));
      return true;
    };
    const body = action === "assign" ? { membership_id: membership.id, ...fields }
      : { subscription_id: subscription?.subscription_id, ...fields };
    pendingAction = true;
    const form = el("client-billing-form");
    form.setAttribute("aria-busy", "true");
    const controls = form.querySelectorAll("select:enabled, button:enabled:not([data-client-billing-close])");
    for (const control of controls) control.disabled = true;
    if (assigning || proposing || action === "link" || action === "cancel-change") form.querySelector(".client-billing-setup-link")?.remove();
    const progress = { link: "Creating a secure payment setup link…", refund: "Issuing full refund…" };
    status(progress[action] || "Updating subscription…");
    try {
      const testLink = needsTest() && (assigning || proposing || action === "link");
      if (testLink && !(await portal.staffCheckoutIsTest?.(id, current))) {
        if (current()) {
          status("TEST mode could not be verified. No payment setup link was created.", "error");
          if (action === "link") renderActions();
        }
        return;
      }
      if (needsTest() && (charge || action === "refund")) {
        const prompt = charge ? "Charge the saved test card" : "Refund the full payment";
        if (!(await portal.confirmTestPayment?.(id, prompt, current))) {
          if (current()) status("Stopped. A confirmed TEST checkout is required. No request was submitted.", "error");
          return;
        }
      }
      const token = await sessionToken(session);
      if (!current()) return;
      const response = await fetch("/api/billing-subscriptions/staff-" + action, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify(body),
        cache: "no-store",
      });
      const result = await response.json();
      if (!current()) return;
      if (action === "refund") {
        if (!(await refreshRefund(response.status === 503 || result.status === "review"))) return;
        if (response.ok) {
          const outcomes = {
            succeeded: "Full refund recorded.",
            failed: "The refund attempt failed in this ledger. Confirm the outcome with Finance before retrying.",
            review: "The refund needs review. Check payment history before taking further action.",
          };
          status(outcomes[result.status] || "Check payment history for the refund outcome.",
            result.status === "succeeded" ? "success" : "error");
          return;
        }
      }
      if (!response.ok) {
        const errors = {
          payments_unavailable: "Billing is unavailable in this environment.",
          billing_plan_unavailable: "Choose an eligible plan matching the program, price, currency and saved enrollment terms.",
          billing_subscription_unavailable: "This subscription cannot be changed with its current payment or enrollment state.",
          billing_enrollment_autopay_exists: "This enrollment already has an automatic payment schedule.",
          billing_external_amount_invalid: "Enter the full amount due, a date already reached, and the payment method.",
          billing_subscription_not_due: "There is no charge due for this period.",
          consent_required: "The renewal terms could not be confirmed. Reopen the subscription to review the current plan.",
          payment_processing: "This payment needs review before the subscription can be changed.",
          sandbox_recipient_not_allowed: "This contact is outside the test recipient list.",
          payment_declined: "The charge was declined.",
          subscription_pending: "Complete payment setup before changing this subscription.",
        };
        const fallback = charge ? unconfirmed : action === "refund" ? "Refund status could not be confirmed. Check payment history before taking further action."
          : "The subscription action could not be completed. Refresh and try again.";
        if (at === dialogVersion) status(errors[result.error] || fallback, "error");
        return;
      }

      if (action !== "link") {
        const loaded = await load(id, assigning ? unverified : undefined);
        if (!loaded || !current()) return;
        const setupCheck = fillModal();
        if (assigning) {
          // Confirm the persisted snapshot before disclosing a private setup link.
          if (!subscription?.managed || !subscription.can_link || subscription.status !== "pending" ||
              !subscription.subscription_id || subscription.subscription_id !== result.subscription?.subscription_id ||
              subscription.billing_plan_id !== selected.id || subscription.amount_cents !== selected.amount_cents ||
              subscription.currency !== selected.currency || subscription.billing_interval !== selected.billing_interval ||
              subscription.interval_count !== selected.interval_count) {
            return unavailable(unverified);
          }
          portal.showStatus(el("client-billing-status"), "Subscription saved. No payment was taken.", "success");
        }
        document.dispatchEvent(new CustomEvent("ra:billing-subscription-saved"));
        if (testLink && !proposing && !(await setupCheck)) {
          if (current()) status("Subscription saved. TEST mode could not be verified. Checkout is disabled.", "error");
          return;
        }
      }
      if (!current()) return;
      if (action === "external") {
        const external = el("client-billing-external-form");
        external.reset();
        external.hidden = true;
      }
      if (proposing) {
        const saved = subscription?.plan_change;
        if (!saved || saved.status !== "proposed" || saved.change_id !== result.change?.change_id ||
            saved.effective_at !== result.change.effective_at || saved.currency !== "CAD" ||
            saved.amount_cents !== target.amount_cents || saved.interval_count !== target.interval_count ||
            !showSetupLink(result.url, testLink, true)) {
          status("Approval link unavailable. Reopen the record and check the proposed change.", "error");
          return;
        }
        status("Share this private link only with the payer. The current plan continues until they approve the change.", "success");
      } else if (action === "cancel-change") {
        status("Proposal withdrawn. The current plan continues.", "success");
      } else if (assigning || action === "link") {
        if (!subscription?.can_link || !subscription.subscription_id ||
            subscription.subscription_id !== result.subscription?.subscription_id || !showSetupLink(result.url, testLink)) {
          status("Payment setup link unavailable. Reopen the record and verify the subscription.", "error");
          return;
        }
        status((assigning ? "Subscription saved. No payment was taken. " : "") +
          "Share this link only with the payer. The payer must approve automatic payments.", "success");
      } else if (charge) {
        if (result.status === "succeeded") status("Payment received. The paid invoice is on the client record.", "success");
        else status(failure(subscription) || "Check payment history before trying another charge.", "error");
      } else {
        status(action === "external" ? "External payment recorded." : "Subscription updated.", "success");
      }
    } catch {
      if (action === "refund") {
        if (await refreshRefund(true)) {
          status("Refund status could not be confirmed. Check payment history before taking further action.", "error");
        }
      } else if (current()) {
        if (assigning) return unavailable(unverified);
        status(charge ? unconfirmed : "The subscription action could not be completed. Refresh and try again.", "error");
      }
    } finally {
      pendingAction = false;
      form.removeAttribute("aria-busy");
      if (current()) {
        for (const control of controls) control.disabled = false;
        const available = !el("client-billing-submit").hidden && plans.length > 0;
        el("client-billing-plan").disabled = el("client-billing-submit").disabled = !available;
      }
    }
  }

  document.addEventListener("ra:contact-opened", event => {
    clear();
    contactId = event.detail.contactId ?? event.detail.contact?.id;
    void load(contactId);
  });
  function reset() {
    contactId = null;
    clear();
  }
  for (const event of ["ra:contact-closed", "ra:staff-access-reset", "ra:permissions-reset", "ra:identity-reset"]) {
    document.addEventListener(event, reset);
  }
  client.auth?.onAuthStateChange?.(event => {
    if (["SIGNED_OUT", "USER_UPDATED"].includes(event)) reset();
  });
  for (const event of ["ra:permissions-loaded", "ra:billing-plan-saved"]) {
    document.addEventListener(event, () => {
      if (!contactId) return;
      clear();
      void load(contactId);
    });
  }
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
