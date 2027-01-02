(() => {
  'use strict';
  const portal = window.RA_PORTAL;
  const section = document.getElementById('invoices-section');
  if (!portal || !section) return;

  const list = document.getElementById('invoices-list');
  const status = document.getElementById('invoices-status');
  const create = document.getElementById('invoice-create');
  const enrollment = document.createElement('button');
  enrollment.id = 'invoice-enrollment-create';
  enrollment.type = 'button';
  enrollment.className = 'secondary-button';
  enrollment.textContent = 'Create enrollment invoice';
  create.after(enrollment);
  const labels = {
    draft: 'Draft', sending: 'Delivery pending', sent: 'Sent · Awaiting payment',
    payment_received: 'Payment received', payment_failed: 'Payment failed',
    payment_review: 'Payment requires review', reconciled: 'Reconciled', paid: 'Paid',
    refunded: 'Refunded', voided: 'Voided',
  };
  const errors = {
    database_not_configured: 'The invoice service is missing its database configuration.',
    plan_not_available: 'Review the saved Canadian plan and its signed agreement before invoicing.',
    invoice_review_required: 'Refresh the invoice list and review the draft before continuing.',
    enrollment_payment_request_exists: 'This enrollment already has a payment request.',
    enrollment_region_unavailable: 'Save an eligible Canadian province or territory first. Québec is unavailable.',
    invoice_market_unavailable: 'This invoice requires a supported contact country and payment gateway.',
    invoice_delivery_in_progress: 'Invoice delivery is in progress. Refresh in a moment.',
    invoice_delivery_review: 'Invoice delivery requires review before another send.',
    invoice_email_unavailable: 'Invoice delivery could not be confirmed. Retry Send invoice.',
    invoice_ledger_unmatched: 'The ledger does not contain a matching payment for this invoice.',
    invoice_reconcile_required: 'Reconcile this invoice against the ledger before marking it paid.',
    invoice_not_sent: 'Send this invoice before reconciling it.',
    payments_unavailable: 'Payment processing is currently unavailable.',
    provider_not_configured: 'The payment gateway is unavailable for this invoice.',
    sandbox_recipient_not_allowed: 'This contact is outside the sandbox recipient list.',
  };
  const money = (cents, currency) =>
    new Intl.NumberFormat(undefined, {style: 'currency', currency, currencyDisplay: 'code'}).format(cents / 100);
  const manage = () => portal.hasPermission?.('finance.manage');
  let contact = null;
  let generation = 0;
  let dialog = null;

  async function api(action, body, stillActive) {
    const session = (await portal.authClient.auth.getSession()).data.session;
    if (!session) throw Error('Sign in again to continue.');
    if (stillActive && !stillActive()) return;
    const result = await fetch('/api/payments/' + action, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token},
      body: JSON.stringify(body),
      cache: 'no-store',
    });
    const data = await result.json();
    if (!result.ok) throw Error(errors[data.error] || 'The invoice action is unavailable.');
    return data;
  }

  // A ledger match proves receipt on an invoice only. A missing enrollment
  // identifier in the snapshot is never evidence of an enrollment credit.
  function showInvoicePayments(viewer, rows) {
    const id = contact?.id;
    const payments = new Set(rows.filter(row => row.sent_at &&
      ['payment_received', 'reconciled', 'paid'].includes(row.status) &&
      ['paid', 'settled'].includes(row.provider_status) &&
      (!row.reversal_status || row.reversal_status === 'failed') &&
      Number.isSafeInteger(row.total_cents) && row.total_cents > 0 && row.ledger_paid_cents === row.total_cents
    ).map(row => row.activation_id || null));
    portal.hasInvoicePayment = (contactId, activationId) => Boolean(viewer && viewer === portal.currentUserId?.() &&
      id && id === contactId && id === contact?.id && portal.hasPermission?.('finance.view') &&
      (payments.has(null) || payments.has(activationId)));
    document.dispatchEvent(new Event('ra:invoice-payments-changed'));
  }

  function close() {
    dialog?.remove();
    dialog = null;
  }

  function reset() {
    generation++;
    contact = null;
    showInvoicePayments(null, []);
    close();
    list.replaceChildren();
    status.textContent = '';
    section.classList.add('hidden');
  }

  function actionButton(label, action, body, success, confirmation) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary-button';
    button.textContent = label;
    button.onclick = async () => {
      if (!manage() || (confirmation && !window.confirm(confirmation))) return;
      const current = generation;
      button.disabled = true;
      status.textContent = '';
      try {
        const result = await api(action, body);
        if (generation === current) {
          const message = action === 'staff-nmi-reverse' && result.status === 'failed'
            ? 'The gateway declined the reversal.'
            : action === 'staff-nmi-reverse' && result.status === 'review'
              ? 'The reversal requires review.'
              : success;
          await load(message);
        }
      } catch (error) {
        if (generation === current) status.textContent = error.message;
      } finally {
        button.disabled = false;
      }
    };
    return button;
  }

  function render(invoice) {
    const card = document.createElement('article');
    card.className = 'payment-request-summary';
    const title = document.createElement('strong');
    title.textContent = (invoice.provider_mode === 'sandbox' ? 'Sandbox · ' : '') + invoice.description;
    const summary = document.createElement('p');
    summary.textContent = money(invoice.total_cents, invoice.currency) + ' · ' + labels[invoice.status];
    card.append(title, summary);
    if (invoice.sent_at) {
      const ledger = document.createElement('p');
      ledger.textContent = 'Ledger balance ' + money(invoice.ledger_paid_cents, invoice.currency);
      card.append(ledger);
    }
    if (['processing', 'review', 'failed'].includes(invoice.reversal_status)) {
      const reversal = document.createElement('p');
      reversal.textContent = {
        processing: 'Reversal processing',
        review: 'Reversal requires review',
        failed: 'Reversal declined',
      }[invoice.reversal_status];
      card.append(reversal);
    }
    if (!manage()) return card;

    const actions = document.createElement('div');
    actions.className = 'payment-request-actions';
    const input = {invoice_id: invoice.id};
    if (!invoice.sent_at) {
      actions.append(actionButton('Send invoice', 'staff-invoice-send', input, 'Invoice sent.'));
    } else if (['sent', 'payment_received', 'payment_failed', 'payment_review'].includes(invoice.status)) {
      actions.append(actionButton('Reconcile', 'staff-invoice-reconcile', input, 'Invoice reconciled against the ledger.'));
    }
    if (invoice.status === 'reconciled') {
      actions.append(actionButton('Mark paid', 'staff-invoice-mark-paid', input, 'Invoice marked paid.'));
    }
    if (invoice.attempt_id) {
      actions.append(actionButton('Refund', 'staff-nmi-reverse', {attempt_id: invoice.attempt_id, purpose: 'refund'},
        'Refund outcome recorded.', 'Issue a full refund for this invoice?'));
      if (invoice.provider_status !== 'settled') {
        actions.append(actionButton('Void', 'staff-nmi-reverse', {attempt_id: invoice.attempt_id, purpose: 'void'},
          'Void outcome recorded.', 'Void the invoice payment?'));
      }
    }
    if (actions.childElementCount) card.append(actions);
    return card;
  }

  async function load(message) {
    const viewer = portal.currentUserId?.();
    const current = ++generation;
    const id = contact?.id;
    if (!id || !portal.hasPermission?.('finance.view')) {
      section.classList.add('hidden');
      list.replaceChildren();
      showInvoicePayments(null, []);
      return;
    }
    section.classList.remove('hidden');
    create.disabled = enrollment.disabled = !manage();
    status.textContent = 'Loading invoices…';
    try {
      const rows = await api('staff-invoice-list', {contact_id: id});
      if (generation !== current) return;
      list.replaceChildren(...rows.map(render));
      showInvoicePayments(viewer, rows);
      status.textContent = message || (rows.length ? '' : 'No invoices yet.');
    } catch (error) {
      if (generation === current) status.textContent = error.message;
    }
  }

  function open() {
    if (!contact || !manage() || dialog) return;
    const id = contact.id;
    const nonce = crypto.randomUUID();
    dialog = document.createElement('dialog');
    dialog.className = 'payment-request-dialog';
    dialog.setAttribute('aria-labelledby', 'invoice-dialog-title');
    dialog.innerHTML = '<form><h2 id="invoice-dialog-title">Create invoice</h2>' +
      '<label>Description<input name="description" maxlength="500" required></label>' +
      '<label>Amount in the contact’s currency<input name="total" type="text" inputmode="decimal" required></label>' +
      '<p data-status role="status" aria-live="polite"></p>' +
      '<div class="payment-request-actions"><button type="submit">Create draft</button>' +
      '<button type="button" data-close>Cancel</button></div></form>';
    const activeDialog = dialog;
    const form = dialog.querySelector('form');
    const info = form.querySelector('[data-status]');
    const submit = form.querySelector('[type=submit]');
    form.querySelector('[data-close]').onclick = close;
    dialog.addEventListener('cancel', close);
    form.onsubmit = async event => {
      event.preventDefault();
      if (contact?.id !== id || submit.disabled || !manage()) return;
      const amount = form.elements.total.value.trim();
      if (!/^(0|[1-9]\d{0,7})(\.\d{1,2})?$/.test(amount)) {
        info.textContent = 'Enter an amount with no more than two decimal places.';
        return;
      }
      const [whole, fraction = ''] = amount.split('.');
      const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
      if (cents < 1 || cents > 2_000_000_000) {
        info.textContent = 'Enter a positive invoice amount within the supported range.';
        return;
      }
      submit.disabled = true;
      try {
        await api('staff-invoice-create', {contact_id: id, nonce, description: form.elements.description.value, total_cents: cents});
        if (dialog !== activeDialog) return;
        close();
        await load('Invoice draft created.');
      } catch (error) {
        if (dialog === activeDialog) info.textContent = error.message;
      } finally {
        submit.disabled = false;
      }
    };
    document.body.append(dialog);
    dialog.showModal();
  }

  // Every recurring enrollment uses the storage cadence "monthly". The
  // saved catalog tier determines the actual amount and billing interval.
  const periods = new Map([
    ['holistic_foundations_monthly_99', 1], ['holistic_foundations_3_month', 3],
    ['holistic_foundations_6_month', 6], ['holistic_foundations_annual', 12],
  ]);
  async function openEnrollment(expectedActivation) {
    if (!contact || !manage() || !portal.hasPermission('finance.view') || dialog) return;
    const id = contact.id;
    const nonce = crypto.randomUUID();
    const box = document.createElement('dialog');
    dialog = box;
    box.className = 'payment-request-dialog';
    box.dataset.enrollment = '';
    box.setAttribute('aria-labelledby', 'invoice-dialog-title');
    box.innerHTML = '<form><h2 id="invoice-dialog-title">Create enrollment invoice</h2>' +
      '<p data-terms></p><p data-status role="status" aria-live="polite">Checking the saved enrollment…</p>' +
      '<div class="payment-request-actions"><button type="submit" disabled>Create draft</button>' +
      '<button type="button" data-close>Cancel</button></div></form>';
    const info = box.querySelector('[data-status]');
    const submit = box.querySelector('[type=submit]');
    const active = () => dialog === box && contact?.id === id && manage() && portal.hasPermission('finance.view');
    box.querySelector('[data-close]').onclick = close;
    box.addEventListener('cancel', close);
    document.body.append(box);
    box.showModal();
    let state;
    try {
      const result = await portal.authClient.rpc('production_client_enrollment_state', {p_contact_id: id});
      if (!active()) return;
      if (result.error) throw result.error;
      state = result.data;
    } catch {
      if (active()) info.textContent = 'Unable to read the saved enrollment. Check your access and try again.';
      return;
    }
    const tier = window.RVAFoundationsPricing?.tier(state);
    if (!state?.activation_id || (expectedActivation && expectedActivation !== state.activation_id) ||
        state.program_code !== 'holistic-foundations' || state.currency !== 'CAD' || state.market_code !== 'CA' ||
        state.billing_cadence !== 'monthly' || !tier || tier.savedTerm || periods.get(state.plan_code) !== tier.months ||
        state.billing_interval_months !== tier.months ||
        (state.commitment_months ?? state.minimum_commitment_months) !== Math.max(3, tier.months) ||
        state.agreement_mapping_ready !== true || state.agreement_status !== 'signed' ||
        state.external_payment || state.supersession || state.payment_satisfied || state.payment_status !== 'pending' ||
        state.enrollment_plan?.catalog_only || ['inactive', 'suspended'].includes(state.member_access)) {
      info.textContent = errors.plan_not_available;
      return;
    }
    box.querySelector('[data-terms]').textContent = 'Holistic Foundations · ' + tier.label;
    info.textContent = 'Creating a draft does not send the invoice or charge the client.';
    const body = {contact_id: id, activation_id: state.activation_id, plan_code: state.plan_code, nonce};
    box.querySelector('form').onsubmit = async event => {
      event.preventDefault();
      if (!active() || submit.disabled) return;
      submit.disabled = true;
      info.textContent = 'Creating draft…';
      try {
        await api('staff-invoice-create', body, active);
        if (!active()) return;
        close();
        await load('Enrollment invoice draft created.');
      } catch (error) {
        if (active()) {
          info.textContent = error.message;
          submit.disabled = error.message === errors.invoice_review_required;
        }
      }
    };
    submit.disabled = false;
  }

  enrollment.addEventListener('click', () => openEnrollment());
  document.addEventListener('ra:lifecycle-invoice-requested', ({detail}) => {
    if (detail?.contactId === contact?.id && detail?.activationId) openEnrollment(detail.activationId);
  });
  document.addEventListener('ra:lifecycle-enrollment-saved', () => { if (dialog?.hasAttribute('data-enrollment')) close(); });
  create.addEventListener('click', open);
  document.getElementById('invoice-refresh').addEventListener('click', () => load());
  document.addEventListener('ra:contact-opened', event => {
    reset();
    contact = event.detail.contact;
    if (contact) load();
  });
  document.addEventListener('ra:permissions-loaded', () => {
    if (contact) {
      if (!manage() || !portal.hasPermission('finance.view')) close();
      load();
    }
  });
  for (const event of ['ra:contact-closed', 'ra:staff-access-reset', 'ra:identity-reset', 'ra:permissions-reset']) {
    document.addEventListener(event, reset);
  }
  portal.authClient.auth.onAuthStateChange?.(event => {
    if (['SIGNED_OUT', 'USER_UPDATED'].includes(event)) reset();
  });
})();
