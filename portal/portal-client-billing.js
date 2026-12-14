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
  let checkoutOpened = false;
  const membershipSelector = document.createElement("select");
  membershipSelector.setAttribute("aria-label", "Membership to bill");

  const refundLabels = {
    processing: "Processing",
    review: "Needs review",
    failed: "Declined",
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

  async function load(id) {
    if (!canManage()) {
      clear();
      return;
    }
    const task = tasks.begin();
    if (!id || !task) return;
    const [memberships, plansResult, subscriptions] = await Promise.all([
      client.from("client_memberships").select("id,program_code,status,created_at,commitment_ends_at")
        .eq("primary_contact_id", id).order("created_at", { ascending: false }),
      client.from("billing_plans")
        .select("id,program_code,name,billing_interval,interval_count,amount_cents,currency")
        .eq("active", true).eq("currency", "CAD").in("billing_interval", ["monthly", "custom"]).order("name"),
      client.rpc("staff_billing_subscription_list", { p_contact: id }),
    ]);
    if (!tasks.current(task) || !canManage() || id !== contactId) return;
    if (memberships.error || plansResult.error || subscriptions.error) {
      clear();
      el("client-billing-section").classList.remove("hidden");
      el("client-billing-manage").disabled = true;
      portal.showStatus(el("client-billing-status"), "Client billing could not be loaded.", "error");
      return;
    }

    // Staff can assign billing before a client account has been linked. Only
    // primary memberships may be billed from this contact's record.
    const byMembership = new Map((subscriptions.data || []).filter(row => row.contact_id === id)
      .map(row => [row.membership_id, row]));
    const choices = (memberships.data || []).filter(row =>
      !["completed", "cancelled"].includes(row.status) || byMembership.has(row.id));
    if (!choices.length) {
      clear();
      return;
    }
    const selectMembership = row => {
      membership = row;
      plans = (plansResult.data || []).filter(plan => !plan.program_code || plan.program_code === membership.program_code);
      subscription = byMembership.get(row.id) || null;
      render();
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
    portal.showStatus(el("client-billing-status"), "");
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
    button.addEventListener("click", action);
    return button;
  }

  function paymentAmount(cents) {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: subscription.currency,
      currencyDisplay: "code",
    }).format(cents / 100);
  }

  function openRefundForm(payment, trigger) {
    if (pendingAction || !canManage() || !contactId || !subscription?.payments?.includes(payment) || !payment.can_refund) return;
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
      if (pendingAction || el(form.id) !== form || !subscription?.payments?.includes(payment)) return;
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
      summary.textContent = [payment.method === "external" ? "External payment" : "Charge",
        paymentAmount(payment.amount_cents), date(payment.occurred_at, "Date unavailable"),
        payment.method_note].filter(Boolean).join(" · ");
      charge.append(summary);
      if (payment.can_refund) {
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

    if (subscription.can_link) actions.append(actionButton("Get payment setup link", () => act("link")));
    if (subscription.status === "active" && subscription.can_pause && subscription.can_external &&
        Date.parse(subscription.next_charge_at) <= Date.now()) {
      const amount = paymentAmount(subscription.amount_cents);
      actions.append(actionButton("Charge " + amount + " now", () => {
        if (window.confirm("Charge the saved card " + amount + " for this billing period?")) void act("charge-due");
      }));
    }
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
    renderPaymentHistory(actions);
  }

  function fillModal() {
    const select = el("client-billing-plan");
    const assignable = !["completed", "cancelled"].includes(membership.status) && (!subscription || subscription.can_assign);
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

    dialogVersion++;
    fillModal();
    status(!plans.length && !subscription ? "No active billing plans are available for this program." : "");
    el("client-billing-modal").classList.remove("hidden");
    el("client-billing-modal").setAttribute("aria-hidden", "false");
    el("client-billing-modal-title").setAttribute("tabindex", "-1");
    el("client-billing-modal-title").focus();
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
    const checkout = document.createElement("a");
    checkout.href = link.href;
    checkout.target = "_blank";
    checkout.rel = "noopener noreferrer";
    checkout.className = "primary-button compact";
    checkout.textContent = "Open checkout";
    checkout.addEventListener("click", () => { checkoutOpened = true; });
    group.append(label, copy, checkout);
    actions.append(group);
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
    if (!session || !canManage() || !membership || pendingAction) return;
    const at = dialogVersion;
    const id = contactId;
    const charge = action === "retry" || action === "charge-due";
    const unconfirmed = "Charge status could not be confirmed. Check payment history before taking further action.";
    const current = () => at === dialogVersion && portal.isStaffSessionCurrent(session) && id === contactId && canManage();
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
    el("client-billing-form").setAttribute("aria-busy", "true");
    const progress = { link: "Creating a secure payment setup link…", refund: "Issuing full refund…" };
    status(progress[action] || "Updating subscription…");
    try {
      const token = await sessionToken(session);
      if (!current()) return;
      const response = await fetch("/api/billing-subscriptions/staff-" + action, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify(body),
        cache: "no-store",
      });
      const result = await response.json();
      if (!portal.isStaffSessionCurrent(session) || !canManage() || id !== contactId) return;
      if (action === "refund") {
        if (!(await refreshRefund(response.status === 503 || result.status === "review"))) return;
        if (response.ok) {
          const outcomes = {
            succeeded: "Full refund recorded.",
            failed: "The refund was declined. Check payment history for the outcome.",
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
        const fallback = charge ? unconfirmed : action === "refund" ? "Refund status could not be confirmed. Check payment history before taking further action."
          : "The subscription action could not be completed. Refresh and try again.";
        if (at === dialogVersion) status(errors[result.error] || fallback, "error");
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
        status("Open checkout with the client or share the link. The client must approve automatic payments.", "success");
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
        status(charge ? unconfirmed : "The subscription action could not be completed. Refresh and try again.", "error");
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
