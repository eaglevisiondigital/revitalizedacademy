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
  const record = document.createElement('button');
  record.id = 'invoice-record-signing-receipt';
  record.type = 'button';
  record.className = 'secondary-button';
  record.textContent = 'Record signing receipt';
  record.hidden = true;
  enrollment.after(record);
  const receiptSummary = document.createElement('div');
  list.before(receiptSummary);
  const labels = {
    draft: 'Draft', sending: 'Delivery pending', sent: 'Sent · Awaiting payment',
    payment_received: 'Payment received', payment_failed: 'Payment failed',
    payment_review: 'Payment requires review', reconciled: 'Reconciled', paid: 'Paid',
    refunded: 'Refunded', voided: 'Voided', expired: 'Expired',
  };
  const errors = {
    database_not_configured: 'The invoice service is missing its database configuration.',
    invalid_invoice: 'Check the invoice details and try again.',
    plan_not_available: 'Review the saved enrollment and its signed agreement before invoicing.',
    invoice_fx_expired: 'The Toronto invoice date has passed. Reopen the enrollment to review today’s rate.',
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
  const toronto = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit',
  });
  function torontoDay() {
    const date = Object.fromEntries(toronto.formatToParts(new Date()).map(p => [p.type, p.value]));
    return [date.year, date.month, date.day].join('-');
  }
  const manage = () => portal.hasPermission?.('finance.manage');
  const receiptStaff = () => manage() && portal.hasPermission('finance.view') &&
    ['owner', 'admin'].includes(portal.currentStaffRole?.()) && portal.currentUserId?.();
  let contact = null;
  let generation = 0;
  let dialog = null;

  async function api(action, body, stillActive, fxDate) {
    const session = (await portal.authClient.auth.getSession()).data.session;
    if (!session) throw Error('Sign in again to continue.');
    if (stillActive && !stillActive()) return;
    if (fxDate && fxDate !== torontoDay()) throw Error(errors.invoice_fx_expired);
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

  function close() {
    dialog?.remove();
    dialog = null;
  }

  function reset() {
    generation++;
    contact = null;
    close();
    clearReceipt();
    list.replaceChildren();
    status.textContent = '';
    section.classList.add('hidden');
  }

  function actionButton(label, action, body, success, confirmation, fxDate) {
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
        const result = await api(action, body, () => generation === current && manage(), fxDate);
        if (generation === current && manage()) {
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

  function renderSigningDetails(card, invoice) {
    const note = text => {
      const line = document.createElement('p');
      line.textContent = text;
      card.append(line);
    };
    if (!validSigningAmount(invoice)) {
      note(errors.invoice_review_required);
      return false;
    }
    const currency = invoice.obligation_currency;
    note('Due at signing ' + money(invoice.obligation_cents, currency) +
      ' · 1 ' + currency + ' = ' + invoice.fx_rate + ' CAD · ' + invoice.fx_source);
    const current = invoice.fx_date === torontoDay();
    note('Invoice rate ' + (current ? 'expires' : 'expired') + ' at the end of ' + invoice.fx_date + ' in Toronto.');
    if (Number.isSafeInteger(invoice.credited_cents) && Number.isSafeInteger(invoice.balance_cents)) {
      note('Credited ' + money(invoice.credited_cents, currency) +
        ' · Remaining balance ' + money(invoice.balance_cents, currency));
    }
    return current && ['draft', 'sending'].includes(invoice.status);
  }

  function render(invoice) {
    const card = document.createElement('article');
    card.className = 'payment-request-summary';
    const title = document.createElement('strong');
    title.textContent = (invoice.provider_mode === 'sandbox' ? 'Sandbox · ' : '') + invoice.description;
    const summary = document.createElement('p');
    summary.textContent = money(invoice.total_cents, invoice.currency) + ' · ' + labels[invoice.status];
    card.append(title, summary);
    const signing = invoice.obligation_currency != null || invoice.kind === 'intensive_signing';
    const canSend = !signing || renderSigningDetails(card, invoice);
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
      if (canSend) actions.append(actionButton('Send invoice', 'staff-invoice-send', input, 'Invoice sent.',
        null, signing ? invoice.fx_date : null));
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
    const current = ++generation;
    const id = contact?.id;
    clearReceipt();
    if (!id || !portal.hasPermission?.('finance.view')) {
      section.classList.add('hidden');
      list.replaceChildren();
      return;
    }
    section.classList.remove('hidden');
    create.disabled = enrollment.disabled = !manage();
    status.textContent = 'Loading invoices…';
    const user = receiptStaff();
    const state = user && enrollmentState(id).catch(() => null);
    let rows = [];
    try {
      rows = await api('staff-invoice-list', {contact_id: id});
      if (generation !== current) return;
      list.replaceChildren(...rows.map(render));
      status.textContent = message || (rows.length ? '' : 'No invoices yet.');
    } catch (error) {
      if (generation !== current) return;
      rows = [];
      list.replaceChildren();
      status.textContent = error.message;
    }
    // Terminal receipts use the scoped enrollment RPC even when the online
    // invoice service is unavailable. The RPC rechecks conflicting requests.
    if (user) {
      const saved = await state;
      if (generation === current && receiptStaff() === user) renderReceipt(saved, rows, user);
    }
  }

  function amountCents(amount) {
    if (!/^(0|[1-9]\d{0,7})(\.\d{1,2})?$/.test(amount)) return null;
    const [whole, fraction = ''] = amount.split('.');
    return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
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
      const cents = amountCents(form.elements.total.value.trim());
      if (cents === null) {
        info.textContent = 'Enter an amount with no more than two decimal places.';
        return;
      }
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

  // The signing payment is 1,000,000 cents. Each millionth of the CAD rate
  // therefore represents exactly one CAD cent. Keep the submitted rate as text.
  const signingCents = 1_000_000;
  function signingTotal(rate) {
    const match = /^(0|[1-9]\d{0,3})(?:\.(\d{1,6}))?$/.exec(rate);
    if (!match) return null;
    const cents = Number(match[1]) * signingCents + Number((match[2] || '').padEnd(6, '0'));
    return cents > 0 && cents <= 2_000_000_000 ? cents : null;
  }

  async function enrollmentState(id) {
    const {data, error} = await portal.authClient.rpc('production_client_enrollment_state', {p_contact_id: id});
    if (error) throw error;
    return data;
  }

  function clearReceipt() {
    record.hidden = true;
    record.onclick = null;
    receiptSummary.replaceChildren();
    if (dialog?.hasAttribute('data-receipt')) close();
  }
  function eligibleForReceipt(s) {
    return s?.activation_id && s.program_code === 'total-wellness-12' && s.currency === 'USD' &&
      s.market_code === 'US' && s.billing_choice === 'one_time' && s.amount_cents === 3_000_000 &&
      s.commitment_months === 12 && s.agreement_mapping_ready === true && s.agreement_status === 'signed' &&
      !s.external_payment && !s.supersession && !s.payment_satisfied && s.payment_status === 'pending' &&
      s.signing_credit_cents === 0 && !s.terminal_receipt &&
      ((s.activation_status === 'pending' && s.membership_status === 'pending' && ['onboarding', 'invited'].includes(s.member_access)) ||
        (s.early_access === true && s.activation_status === 'active' && s.membership_status === 'active' &&
          s.member_access === 'active' && portal.canCollectEarlyInstallment?.(s) === true)) &&
      ((!s.plan_code && !s.plan_price_id && s.enrollment_plan?.catalog_only === true) ||
        (s.plan_code === 'total_wellness_12_annual' && s.plan_price_id && s.billing_cadence === 'annual'));
  }
  function credited(s) {
    return s?.currency === 'USD' && s.signing_credit_cents === signingCents &&
      s.signing_payment_state === 'partially_paid' && s.balance_cents === 2_000_000;
  }
  function renderReceipt(state, rows, user) {
    if (state?.program_code !== 'total-wellness-12' || state.currency !== 'USD') return;
    const receipt = state.terminal_receipt;
    if (receipt && credited(state)) {
      const card = document.createElement('article');
      card.className = 'payment-request-summary';
      const title = document.createElement('strong');
      title.textContent = 'Signing receipt · 12-Month Intensive';
      const paid = document.createElement('p');
      paid.textContent = [receipt.provider, receipt.reference, receipt.collected_on,
        money(receipt.cad_cents, 'CAD') + ' collected', '1 USD = ' + receipt.fx_rate + ' CAD'].join(' · ');
      const balance = document.createElement('p');
      balance.textContent = 'Partially paid · Credited ' + money(state.signing_credit_cents, 'USD') +
        ' · Remaining balance ' + money(state.balance_cents, 'USD');
      card.append(title, paid, balance);
      receiptSummary.replaceChildren(card);
    } else if (eligibleForReceipt(state) && !rows.some(row => row.activation_id === state.activation_id &&
      row.kind === 'intensive_signing' && row.fx_date >= torontoDay())) {
      record.hidden = false;
      record.onclick = () => openReceipt(state, user);
    }
  }

  // The provider reference identifies money already collected. Never send a
  // second write after a lost response. Reconcile with the saved enrollment.
  function matchesReceipt(state, input) {
    const receipt = state?.terminal_receipt;
    return credited(state) && state.program_code === 'total-wellness-12' &&
      state.payment_status === 'partially_paid' && state.activation_id === input.p_activation &&
      receipt?.provider?.toLowerCase() === input.p_provider.toLowerCase() &&
      receipt.reference?.toLowerCase() === input.p_reference.toLowerCase() &&
      receipt.collected_on === input.p_collected_on && receipt.cad_cents === input.p_cad_cents &&
      Number(receipt.fx_rate) === input.p_fx_rate;
  }
  function openReceipt(state, user) {
    if (dialog || record.hidden || !contact || receiptStaff() !== user) return;
    const id = contact.id;
    const box = document.createElement('dialog');
    dialog = box;
    const active = () => {
      if (dialog !== box) return false;
      if (contact?.id === id && receiptStaff() === user) return true;
      clearReceipt();
      return false;
    };
    box.className = 'payment-request-dialog';
    box.dataset.receipt = '';
    box.setAttribute('aria-labelledby', 'invoice-dialog-title');
    box.innerHTML = '<form autocomplete="off"><h2 id="invoice-dialog-title">Record signing receipt</h2>' +
      '<p data-terms></p><p>Use a completed terminal payment only. This records a credit without charging the client. ' +
      'Never enter card details.</p>' +
      '<div class="payment-request-row"><label>Payment provider<input name="provider" maxlength="80" required></label>' +
      '<label>Transaction reference<input name="reference" maxlength="120" required></label></div>' +
      '<label>Collection date in Toronto<input type="date" name="collected_on" required></label>' +
      '<div class="payment-request-row"><label>CAD collected<input name="cad_amount" inputmode="decimal" required></label>' +
      '<label>CAD per 1 USD<input name="fx_rate" inputmode="decimal" required></label></div>' +
      '<strong data-amount aria-live="polite"></strong>' +
      '<label style="grid-template-columns:auto 1fr;align-items:center;gap:10px">' +
      '<input style="width:auto" name="receipt_confirm" type="checkbox" required>' +
      '<span>I verified the payment, reference and exchange rate against the terminal receipt.</span></label>' +
      '<p data-status role="status" aria-live="polite"></p>' +
      '<div class="payment-request-actions"><button type="submit" disabled>Record signing receipt</button>' +
      '<button type="button" data-close>Cancel</button></div></form>';
    const form = box.querySelector('form');
    for (const line of form.querySelectorAll('h2, p')) line.style.margin = '0';
    const info = form.querySelector('[data-status]');
    const submit = form.querySelector('[type=submit]');
    const cancel = form.querySelector('[data-close]');
    const {provider, reference, collected_on: date, cad_amount: cad, fx_rate: rate, receipt_confirm: confirm} = form.elements;
    date.max = torontoDay();
    if (state.agreement_signed_on) date.min = state.agreement_signed_on;
    form.querySelector('[data-terms]').textContent = '12-Month Intensive · ' + money(signingCents, 'USD') +
      ' signing credit · ' + money(state.amount_cents - signingCents, 'USD') + ' remaining';
    let confirmed, locked = false;
    function preview(event) {
      if (locked) return;
      const input = {
        p_contact: id, p_activation: state.activation_id, p_provider: provider.value.trim(),
        p_reference: reference.value.trim(), p_collected_on: date.value,
        p_cad_cents: amountCents(cad.value.trim()), p_fx_rate: Number(rate.value.trim()),
      };
      const expected = signingTotal(rate.value.trim());
      form.querySelector('[data-amount]').textContent = expected ? 'Expected payment ' + money(expected, 'CAD') : '';
      date.max = torontoDay();
      const issue = !input.p_provider || input.p_provider.length > 80 || !input.p_reference ||
          input.p_reference.length > 120 || /[\u0000-\u001f\u007f]/.test(input.p_provider + input.p_reference)
        ? 'Enter the provider and transaction reference from the receipt.' :
        !date.value || !date.validity.valid ? 'Use the collection date from signing through today in Toronto.' :
        !expected ? 'Enter a positive exchange rate up to 2,000 with at most six decimal places.' :
        input.p_cad_cents !== expected ? 'The CAD amount must match the signing credit at this rate.' : '';
      info.textContent = issue;
      confirm.disabled = !!issue;
      const key = JSON.stringify(input);
      if (event?.target === confirm && confirm.checked && !issue) confirmed = key;
      if (issue || confirmed !== key) confirm.checked = false;
      submit.disabled = !confirm.checked;
      if (!submit.disabled) return input;
    }
    form.addEventListener('input', preview);
    cancel.onclick = close;
    box.addEventListener('cancel', event => {
      if (cancel.disabled) event.preventDefault();
      else close();
    });
    form.onsubmit = async event => {
      event.preventDefault();
      if (!active() || locked || submit.disabled) return;
      const input = preview();
      if (!input) return;
      locked = true;
      for (const field of form.elements) field.disabled = true;
      info.textContent = 'Checking the enrollment…';
      let saved, error;
      try {
        const fresh = await enrollmentState(id);
        if (!active()) return;
        if (eligibleForReceipt(fresh) && fresh.activation_id === input.p_activation) {
          info.textContent = 'Recording the receipt…';
          const response = await portal.authClient.rpc('record_intensive_terminal_receipt', input);
          if (!active()) return;
          error = response.error?.message;
          const r = response.data;
          saved = !error && credited(r) && r.receipt_id && r.agreement_id && r.activation_id === input.p_activation &&
            r.cad_cents === input.p_cad_cents && Number(r.fx_rate) === input.p_fx_rate;
        } else {
          saved = matchesReceipt(fresh, input);
          error = 'plan_not_available';
        }
      } catch { /* The server may already have committed this receipt. */ }
      if (!active()) return;
      if (!saved) {
        const fresh = await enrollmentState(id).catch(() => null);
        if (!active()) return;
        if (!matchesReceipt(fresh, input)) {
          const reasons = {
            terminal_reference_already_recorded: 'That provider and reference are already recorded. Review the existing receipt.',
            invalid_terminal_receipt: 'Check the receipt date, CAD amount and exchange rate. Payment must be on or after signing.',
            finance_permission_required: 'You need finance permission for this contact.',
            plan_not_available: 'This enrollment is no longer eligible. Refresh and review the signed agreement and payments.',
            enrollment_payment_request_exists: errors.enrollment_payment_request_exists,
          };
          info.textContent = reasons[error] || 'Receipt unconfirmed. Refresh and check the saved balance before retrying.';
          cancel.disabled = false;
          cancel.textContent = 'Close';
          return;
        }
      }
      close();
      clearReceipt();
      const current = generation;
      const message = 'Signing receipt recorded. Remaining balance ' + money(state.amount_cents - signingCents, 'USD') + '.';
      status.textContent = message;
      try { await portal.openContact(id); } catch { /* Refresh this section if the contact drawer failed. */ }
      if (generation === current && contact?.id === id && receiptStaff() === user) await load(message);
    };
    preview();
    document.body.append(box);
    box.showModal();
  }
  function validSigningAmount(invoice) {
    return invoice?.currency === 'CAD' && invoice.obligation_cents === signingCents &&
      (invoice.obligation_currency === 'USD' || (invoice.obligation_currency === 'CAD' && Number(invoice.fx_rate) === 1)) &&
      invoice.total_cents > 0 && invoice.total_cents === signingTotal(invoice.fx_rate) &&
      invoice.fx_date && invoice.fx_source;
  }
  function signingQuote(form, state) {
    const date = torontoDay();
    const usd = state.currency === 'USD';
    const info = form.querySelector('[data-status]');
    const submit = form.querySelector('[type=submit]');
    for (const line of form.querySelectorAll('h2, p')) line.style.margin = '0';
    form.querySelector('h2').textContent = 'Create signing invoice';
    form.querySelector('[data-terms]').textContent = '12-Month Total Wellness Intensive · ' +
      money(state.amount_cents, state.currency) + ' total · ' + money(signingCents, state.currency) + ' due at signing';
    info.insertAdjacentHTML('beforebegin',
      (usd ? '<div class="payment-request-row" style="margin:0">' +
        '<label>CAD per 1 USD<input name="fx_rate" inputmode="decimal" autocomplete="off" required></label>' +
        '<label>Rate source or reference<input name="fx_source" maxlength="160" autocomplete="off" required></label></div>' :
        '<span>CAD at par · Rate 1</span>') +
      '<strong data-amount aria-live="polite" style="font-size:1.125rem"></strong>' +
      '<span data-expiry></span>' +
      '<label style="grid-template-columns:auto 1fr;align-items:center;gap:10px">' +
      '<input style="width:auto" name="fx_confirm" type="checkbox" required>' +
      '<span>I confirm today’s rate and the CAD invoice amount.</span></label>');
    form.querySelector('[data-expiry]').textContent =
      'This rate applies only to this invoice. The rate and link expire at the end of ' + date + ' in Toronto.';
    const amount = form.querySelector('[data-amount]');
    const {fx_rate: rate, fx_source: source, fx_confirm: confirm} = form.elements;
    let confirmed;
    function preview(event) {
      const fx_rate = usd ? rate.value.trim() : '1';
      const fx_source = usd ? source.value.trim() : 'CAD at par';
      const hasSource = fx_source && fx_source.length <= 160 && !/[\u0000-\u001f\u007f]/.test(fx_source);
      const cents = signingTotal(fx_rate);
      amount.textContent = cents ? 'Invoice total ' + money(cents, 'CAD') : '';
      const expired = date !== torontoDay();
      confirm.disabled = expired || !cents || !hasSource;
      if (event?.target === confirm && confirm.checked) confirmed = {fx_rate, fx_source};
      if (confirmed?.fx_rate !== fx_rate || confirmed?.fx_source !== fx_source) confirm.checked = false;
      submit.disabled = confirm.disabled || !confirm.checked;
      info.textContent = expired ? errors.invoice_fx_expired :
        !cents ? 'Enter a positive rate with up to six decimal places.' :
        !hasSource ? 'Enter today’s rate source in one line of up to 160 characters.' :
        'You can review the draft before sending. No charge will be made.';
      if (!submit.disabled) return {kind: 'intensive_signing', fx_rate, fx_date: date, fx_source};
    }
    form.addEventListener('input', preview);
    preview();
    return preview;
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
      state = await enrollmentState(id);
      if (!active()) return;
    } catch {
      if (active()) info.textContent = 'Unable to read the saved enrollment. Check your access and try again.';
      return;
    }
    if (!state?.activation_id || (expectedActivation && expectedActivation !== state.activation_id) ||
        state.agreement_mapping_ready !== true || state.agreement_status !== 'signed' ||
        state.external_payment || state.supersession || state.payment_satisfied || state.payment_status !== 'pending' ||
        ['inactive', 'suspended'].includes(state.member_access)) {
      info.textContent = errors.plan_not_available;
      return;
    }
    const form = box.querySelector('form');
    let quote;
    if (state.program_code === 'total-wellness-12') {
      if (state.billing_choice !== 'one_time' || state.amount_cents !== 3_000_000 ||
          !['CAD', 'USD'].includes(state.currency) || state.market_code !== (state.currency === 'CAD' ? 'CA' : 'US') ||
          !(state.enrollment_plan?.catalog_only === true || (state.plan_code && state.billing_cadence === 'annual'))) {
        info.textContent = errors.plan_not_available;
        return;
      }
      quote = signingQuote(form, state);
    } else {
      const tier = window.RVAFoundationsPricing?.tier(state);
      if (state.program_code !== 'holistic-foundations' || state.currency !== 'CAD' || state.market_code !== 'CA' ||
          state.billing_cadence !== 'monthly' || !tier || tier.savedTerm || periods.get(state.plan_code) !== tier.months ||
          state.billing_interval_months !== tier.months || state.enrollment_plan?.catalog_only ||
          (state.commitment_months ?? state.minimum_commitment_months) !== Math.max(3, tier.months)) {
        info.textContent = errors.plan_not_available;
        return;
      }
      box.querySelector('[data-terms]').textContent = 'Holistic Foundations · ' + tier.label;
      info.textContent = 'Creating a draft does not send the invoice or charge the client.';
      submit.disabled = false;
    }
    form.onsubmit = async event => {
      event.preventDefault();
      if (!active() || submit.disabled) return;
      const terms = quote ? quote() : {plan_code: state.plan_code};
      if (!terms) return;
      const body = {contact_id: id, activation_id: state.activation_id, nonce, ...terms};
      submit.disabled = true;
      for (const input of form.querySelectorAll('input')) input.disabled = true;
      info.textContent = 'Creating draft…';
      try {
        const draft = await api('staff-invoice-create', body, active, terms.fx_date);
        if (!active()) return;
        if (quote && (!validSigningAmount(draft) || draft.id !== nonce || draft.status !== 'draft' ||
            draft.activation_id !== state.activation_id ||
            draft.obligation_currency !== state.currency || draft.total_cents !== signingTotal(terms.fx_rate) ||
            draft.fx_date !== terms.fx_date || draft.fx_source !== terms.fx_source)) {
          throw Error(errors.invoice_review_required);
        }
        close();
        await load(quote ? 'Signing invoice draft created. Review the amount before sending.' : 'Enrollment invoice draft created.');
      } catch (error) {
        if (active()) {
          info.textContent = error.message;
          submit.disabled = [errors.invoice_review_required, errors.invoice_fx_expired].includes(error.message);
          if (!submit.disabled) for (const input of form.querySelectorAll('input')) input.disabled = false;
        }
      }
    };
  }

  enrollment.addEventListener('click', () => openEnrollment());
  document.addEventListener('ra:lifecycle-invoice-requested', ({detail}) => {
    if (detail?.contactId === contact?.id && detail?.activationId) openEnrollment(detail.activationId);
  });
  document.addEventListener('ra:lifecycle-enrollment-saved', () => {
    if (dialog?.hasAttribute('data-enrollment')) close();
    if (contact && receiptStaff()) load();
  });
  document.addEventListener('ra:lifecycle-agreement-updated', () => { if (contact && receiptStaff()) load(); });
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
