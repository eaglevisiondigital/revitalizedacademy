(() => {
  'use strict';
  const portal = window.RA_PORTAL;
  const section = document.getElementById('invoices-section');
  if (!portal || !section) return;

  const list = document.getElementById('invoices-list');
  const status = document.getElementById('invoices-status');
  const create = document.getElementById('invoice-create');
  const labels = {
    draft: 'Draft', sending: 'Delivery pending', sent: 'Sent · Awaiting payment',
    payment_received: 'Payment received', payment_failed: 'Payment failed',
    payment_review: 'Payment requires review', reconciled: 'Reconciled', paid: 'Paid',
    refunded: 'Refunded', voided: 'Voided',
  };
  const errors = {
    database_not_configured: 'The invoice service is missing its database configuration.',
    enrollment_region_unavailable: 'Save an eligible Canadian province or territory on the contact record before creating an enrollment invoice. Québec is unavailable.',
    enrollment_payment_request_exists: 'This enrollment already has a payment request. Review the existing invoice or payment link.',
    plan_not_available: 'The enrollment invoice requires an eligible saved CAD plan and a signed or waived agreement.',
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
  const failedReversal = 'The latest reversal attempt failed in this ledger. Confirm the final payment status with Finance before retrying.';
  const uncertainReversal = 'Reversal outcome unconfirmed. Check the ledger with Finance before retrying.';
  let contact = null;
  let generation = 0;
  let dialog = null;

  async function api(action, body) {
    const session = (await portal.authClient.auth.getSession()).data.session;
    if (!session) throw Error('Sign in again to continue.');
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
    list.replaceChildren();
    status.textContent = '';
    section.classList.add('hidden');
  }

  function actionButton(label, action, body, success, confirmation) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary-button';
    button.textContent = label;
    const current = generation;
    const reverse = action === 'staff-nmi-reverse';
    button.onclick = async () => {
      if (current !== generation || button.disabled || !button.isConnected || !manage() ||
          (confirmation && !window.confirm(confirmation))) return;
      // Lock competing actions until a fresh ledger replaces this card.
      const controls = button.parentElement.querySelectorAll('button');
      for (const control of controls) control.disabled = true;
      status.textContent = '';
      try {
        const result = await api(action, body);
        if (generation === current) {
          const message = !reverse || result?.status === 'succeeded' ? success
            : result?.status === 'failed' ? failedReversal : uncertainReversal;
          await load(message);
        }
      } catch (error) {
        if (generation !== current) return;
        if (reverse) await load(uncertainReversal);
        else {
          status.textContent = error.message;
          for (const control of controls) control.disabled = false;
        }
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
    const reversed = ['voided', 'refunded'].includes(invoice.status);
    if (!reversed && ['processing', 'review', 'failed'].includes(invoice.reversal_status)) {
      const reversal = document.createElement('p');
      reversal.textContent = {
        processing: 'Reversal processing',
        review: 'Reversal requires review',
        failed: failedReversal,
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
    if (invoice.attempt_id && !reversed && (!invoice.reversal_status || invoice.reversal_status === 'failed')) {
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
    if (!id || !portal.hasPermission?.('finance.view')) {
      section.classList.add('hidden');
      list.replaceChildren();
      return;
    }
    section.classList.remove('hidden');
    create.disabled = !manage();
    list.replaceChildren();
    status.textContent = 'Loading invoices…';
    try {
      const rows = await api('staff-invoice-list', {contact_id: id});
      if (generation !== current) return;
      list.replaceChildren(...rows.map(render));
      status.textContent = message || (rows.length ? '' : 'No invoices yet.');
    } catch (error) {
      if (generation === current) status.textContent = [message, error.message].filter(Boolean).join(' ');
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

  document.addEventListener('ra:lifecycle-invoice-requested', ({detail}) => {
    if (!contact || !manage() || detail.contactId !== contact.id || dialog) return;
    const nonce = crypto.randomUUID();
    const current = generation;
    dialog = document.createElement('dialog');
    dialog.className = 'payment-request-dialog';
    dialog.setAttribute('aria-labelledby', 'enrollment-invoice-title');
    dialog.innerHTML = '<form><h2 id="enrollment-invoice-title">Create enrollment invoice</h2>' +
      '<p>CAD $89 at signup, then CAD $89 monthly. Send the invoice from the Invoices section.</p>' +
      '<p data-status role="status" aria-live="polite"></p>' +
      '<div class="payment-request-actions"><button type="submit">Create draft</button>' +
      '<button type="button" data-close>Cancel</button></div></form>';
    const activeDialog = dialog;
    const form = dialog.querySelector('form');
    const submit = form.querySelector('[type=submit]');
    form.querySelector('[data-close]').onclick = close;
    dialog.addEventListener('cancel', close);
    form.onsubmit = async event => {
      event.preventDefault();
      if (generation !== current || submit.disabled || !manage()) return;
      submit.disabled = true;
      try {
        await api('staff-invoice-create', {contact_id: detail.contactId, activation_id: detail.activationId, nonce});
        if (dialog !== activeDialog) return;
        close();
        await load('Enrollment invoice draft created.');
      } catch (error) {
        if (dialog === activeDialog) form.querySelector('[data-status]').textContent = error.message;
      } finally {
        submit.disabled = false;
      }
    };
    document.body.append(dialog);
    dialog.showModal();
  });

  create.addEventListener('click', open);
  document.getElementById('invoice-refresh').addEventListener('click', () => load());
  document.addEventListener('ra:contact-opened', event => {
    reset();
    contact = event.detail.contact;
    if (contact) load();
  });
  document.addEventListener('ra:permissions-loaded', () => { if (contact) load(); });
  for (const event of ['ra:contact-closed', 'ra:staff-access-reset', 'ra:identity-reset', 'ra:permissions-reset']) {
    document.addEventListener(event, reset);
  }
  portal.authClient.auth.onAuthStateChange?.(event => {
    if (['SIGNED_OUT', 'USER_UPDATED'].includes(event)) reset();
  });
})();
