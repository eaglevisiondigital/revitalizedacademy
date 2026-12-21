(() => {
  'use strict';
  const portal = window.RA_PORTAL;
  const el = id => document.getElementById(id);
  const section = el('invoices-section');
  const globalPanel = el('global-invoices-panel');
  if (!portal || !section || !globalPanel) return;

  const list = el('invoices-list');
  const status = el('invoices-status');
  const globalList = el('global-invoices-list');
  const columns = [...globalPanel.querySelectorAll('thead th')].map(column => column.textContent);
  const globalStatus = el('global-invoices-status');
  const filters = el('global-invoice-filters');
  const pageSize = 30;
  const maxInvoiceCents = 2_000_000_000;
  const labels = {
    draft: 'Draft', sending: 'Delivery pending', sent: 'Sent', awaiting_payment: 'Awaiting payment',
    payment_received: 'Payment received', payment_failed: 'Payment failed',
    payment_review: 'Payment requires review', reconciled: 'Reconciled', paid: 'Paid',
    partially_paid: 'Partially paid', partially_refunded: 'Partially refunded', overdue: 'Overdue', refunded: 'Refunded', voided: 'Voided',
  };
  const errors = {
    invoice_payer_unavailable: 'Check the payer details. If the email is already on file, select the existing client.',
    invoice_not_available: 'Check your access to this client and their billing email.',
    invalid_invoice: 'Check the payment details and try again.',
    invoice_market_unavailable: 'This invoice requires a Canadian contact with a valid billing email.',
    invoice_delivery_in_progress: 'Invoice delivery is in progress. Refresh in a moment.',
    invoice_delivery_review: 'Invoice delivery requires review before another send.',
    invoice_email_unavailable: 'Invoice delivery could not be confirmed. Retry delivery on this invoice.',
    invoice_ledger_unmatched: 'The ledger does not contain a matching payment for this invoice.',
    invoice_reconcile_required: 'Reconcile this invoice against the ledger before marking it paid.',
    invoice_not_sent: 'Send this invoice before reconciling it.',
    invoice_not_editable: 'This invoice has already been sent or closed. Refresh the list.',
    invoice_locked: 'This invoice changed or is no longer eligible for this action. Refresh the list.',
    invoice_amount_changed: 'The amount due changed. Refresh the invoice before recording a payment.',
    invoice_payment_pending: 'A payment is processing. Refresh the invoice before trying again.',
    invoice_overpayment: 'Enter an amount no greater than the invoice balance.',
    payments_unavailable: 'Payment processing is currently unavailable.',
    payment_processing: 'The payment is processing. Refresh the invoice before trying again.',
    provider_not_configured: 'Online payments are currently unavailable.',
    provider_response_uncertain: 'The payment outcome is being checked. Contact the payments administrator if you need help.',
    sandbox_recipient_not_allowed: 'This address is outside the preview test recipient list.',
    reversal_not_available: 'This payment is no longer eligible for this action. Refresh the invoice.',
    sandbox_reversal_unavailable: 'Payment reversals are unavailable in this test environment. Contact the payments administrator for help.',
    invalid_reversal_reason: 'Enter a reason between 3 and 240 characters.',
  };
  const reversalReasons = {
    already_voided: 'The original payment has already been voided.',
    already_refunded: 'The payment has already been refunded.',
    not_settled: 'The payment has not settled yet. Try again after settlement or void it if still eligible.',
    settled: 'The payment has settled and can no longer be voided. Use Refund instead.',
  };
  const money = (cents, currency = 'CAD') =>
    new Intl.NumberFormat(undefined, {style: 'currency', currency, currencyDisplay: 'code'}).format(cents / 100);
  const dateOnly = value => value ? new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeZone: 'UTC'})
    .format(new Date(value + 'T00:00:00Z')) : '—';
  const dateTime = value => value ? new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short'})
    .format(new Date(value)) : '—';
  const localDay = () => new Date().toLocaleDateString('sv-SE');
  const manage = () => Boolean(portal.hasPermission?.('finance.manage'));
  const canCreatePayer = () => manage() && portal.hasPermission?.('crm.manage');
  const onGlobalPage = () => document.body.dataset.raWorkspace === 'invoices';
  const needsTest = () => window.RVA_PUBLIC_CONFIG?.managedBillingOnly ||
    window.RVA_PUBLIC_CONFIG?.paymentMode === 'synthetic' || window.RVA_ENV?.paymentMode === 'synthetic';

  const seriesEnabled = () => window.RVA_PUBLIC_CONFIG?.managedBillingOnly === true &&
    window.RVA_ENV?.paymentMode === 'synthetic';
  const cadence = {1: 'Monthly', 3: 'Quarterly', 6: 'Every six months', 12: 'Annually'};
  const collectionLabel = label => needsTest() ? 'TEST · ' + label : label;

  let contact = null;
  let recordVersion = 0;
  let globalVersion = 0;
  let page = 0;
  let currentFilters = {};
  let dialog = null;
  let dialogScope = null;
  let pendingRecordInvoice = null;

  function staffSession() {
    return portal.captureStaffSession ? portal.captureStaffSession() : undefined;
  }

  function sessionCurrent(session) {
    return manage() && (session === undefined || portal.isStaffSessionCurrent(session));
  }

  async function api(action, body) {
    const staff = staffSession();
    const session = (await portal.authClient.auth.getSession()).data.session;
    if (!session || !sessionCurrent(staff) || (staff && session.user?.id !== staff.userId)) {
      throw Error('Sign in again to continue.');
    }
    const result = await fetch('/api/payments/' + action, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token},
      body: JSON.stringify(body),
      cache: 'no-store',
    });
    const data = await result.json();
    if (!sessionCurrent(staff)) throw Error('Sign in again to continue.');
    if (!result.ok) throw Object.assign(Error(errors[data.error] || 'The invoice action is unavailable.'), {code: data.error});
    return data;
  }

  function node(tag, value, className) {
    const element = document.createElement(tag);
    if (value !== undefined) element.textContent = value;
    if (className) element.className = className;
    return element;
  }

  function button(label, click) {
    const element = node('button', label, 'secondary-button compact');
    element.type = 'button';
    element.addEventListener('click', event => {
      if (element.isConnected && !element.disabled && manage() && !dialog) click(event);
    });
    return element;
  }

  function inputAmount(value) {
    const match = /^(0|[1-9]\d{0,7})(?:[.,](\d{1,2}))?$/.exec(value.trim());
    if (!match) return 0;
    const cents = Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
    return cents >= 1 && cents <= maxInvoiceCents ? cents : 0;
  }

  function personName(row) {
    return [row.first_name, row.last_name].filter(Boolean).join(' ') || row.email || 'Client';
  }

  function clientPicker(container, emptyLabel) {
    const search = container.querySelector('[name="client_search"]');
    const select = container.querySelector('[name="client_id"]');
    const message = container.querySelector('[data-client-search-status]');
    let request = 0;
    let timer;
    function reset() {
      request++;
      clearTimeout(timer);
      search.value = '';
      select.replaceChildren(new Option(emptyLabel, ''));
      message.textContent = '';
    }
    search.addEventListener('input', () => {
      // A new search must not leave the old payer silently selected.
      select.replaceChildren(new Option(emptyLabel, ''));
      message.textContent = '';
      clearTimeout(timer);
      const run = ++request;
      const term = search.value.trim();
      if (term.length < 2) return;
      timer = setTimeout(async () => {
        if (!manage() || !container.isConnected || run !== request) return;
        const session = staffSession();
        if (!sessionCurrent(session)) return;
        const pattern = value => JSON.stringify('%' + value.replace(/[\\%_*]/g, '\\$&') + '%');
        const terms = term.split(/\s+/).filter(Boolean).map(value => {
          const match = pattern(value);
          return 'or(first_name.ilike.' + match + ',last_name.ilike.' + match + ')';
        });
        const names = terms.length === 1 ? terms[0] : 'and(' + terms.join(',') + ')';
        message.textContent = 'Finding clients…';
        try {
          const {data, error} = await portal.authClient.from('admin_people_directory')
            .select('id,first_name,last_name,email').or(names + ',email.ilike.' + pattern(term))
            .order('last_name').order('first_name').limit(25);
          if (!sessionCurrent(session) || run !== request || !container.isConnected) return;
          if (error) throw error;
          const rows = data || [];
          for (const row of rows) {
            if (row.id !== select.value) {
              const email = row.email && row.email !== personName(row) ? ' · ' + row.email : '';
              select.add(new Option(personName(row) + email, row.id));
            }
          }
          message.textContent = rows.length ? 'Choose a client from the results.' : 'No matching clients.';
        } catch {
          if (run === request && container.isConnected && sessionCurrent(session)) {
            message.textContent = 'Client search is unavailable.';
          }
        }
      }, 220);
    });
    return {reset};
  }

  const globalClient = clientPicker(filters, 'All clients');

  const clientFields =
    '<label>Find a client<input type="search" name="client_search" maxlength="150" autocomplete="off" placeholder="Name or email"></label>' +
    '<label><span id="invoice-dialog-client">Client</span><select name="client_id" aria-labelledby="invoice-dialog-client" required><option value="">Select a client</option></select></label>' +
    '<p class="form-status invoice-search-status" data-client-search-status role="status"></p>';

  function bindClient(form, invoice) {
    if (!form.elements.client_id) {
      const name = invoice?.client_name || personName(contact || {});
      form.querySelector('[data-client]').textContent = 'Client · ' + name;
      return;
    }
    clientPicker(form, 'Select a client');
    const selected = filters.elements.client_id.selectedOptions[0];
    if (selected?.value && selected.value === currentFilters.contact_id) {
      form.elements.client_id.add(new Option(selected.text, selected.value, true, true));
    }
  }

  function clearFilters() {
    page = 0;
    currentFilters = {};
    globalClient.reset();
    filters.reset();
  }

  function closeDialog() {
    if (dialog?.open) dialog.close();
    dialog?.remove();
    dialog = null;
    dialogScope = null;
  }

  function openForm(title, scope, fields, submitLabel, submit) {
    if (!manage() || dialog) return null;
    const element = document.createElement('dialog');
    dialog = element;
    dialogScope = scope;
    element.className = 'payment-request-dialog invoice-dialog';
    element.setAttribute('aria-labelledby', 'invoice-dialog-title');
    element.innerHTML = '<form><h2 id="invoice-dialog-title"></h2>' + fields +
      '<p data-status class="form-status" role="status"></p><div class="payment-request-actions">' +
      '<button type="submit"></button><button type="button" data-close>Cancel</button></div></form>';
    element.querySelector('h2').textContent = title;
    const form = element.querySelector('form');
    const message = form.querySelector('[data-status]');
    const save = form.querySelector('[type=submit]');
    save.textContent = submitLabel;
    let submitted = false;
    const cancel = form.querySelector('[data-close]');
    cancel.addEventListener('click', () => { if (!submitted) closeDialog(); });
    element.addEventListener('cancel', event => {
      if (submitted) event.preventDefault();
      else closeDialog();
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!manage() || submitted || dialog !== element) return;
      submitted = true;
      save.disabled = cancel.disabled = true;
      message.textContent = '';
      try {
        const success = await submit(form);
        if (dialog !== element || !manage()) return;
        closeDialog();
        if (success?.checkout) showCheckout(scope, success);
        else refresh(scope, success);
      } catch (error) {
        if (dialog === element) message.textContent = error.message;
      } finally {
        submitted = false;
        save.disabled = cancel.disabled = false;
      }
    });
    document.body.append(element);
    element.showModal();
    return form;
  }

  function openEditor(scope, invoice, recurring = false) {
    if (recurring && (!seriesEnabled() || invoice)) return;
    const targetId = invoice?.contact_id || (scope === 'record' ? contact?.id : null);
    if (scope === 'record' && !targetId) return;
    const nonce = crypto.randomUUID();
    const title = recurring ? 'TEST · New recurring series' : invoice ? 'Edit invoice draft' : 'Create invoice';
    const submitLabel = recurring ? 'Create series and first draft' : invoice ? 'Save draft' : 'Create draft';
    const schedule = recurring ?
      '<label>Repeat<select name="interval_months" required>' +
        Object.entries(cadence).map(([value, label]) => '<option value="' + value + '">' + label + '</option>').join('') +
      '</select></label>' +
      '<p>Review the amount and dates before saving. Each invoice uses the same terms. Generate later drafts ' +
      'from the latest invoice on or after its due date. Each email requires a separate send. No automatic charges.</p>' : '';
    const form = openForm(title, scope,
      (targetId ? '<strong data-client></strong>' : clientFields) +
      '<fieldset class="invoice-items"><legend>Line items</legend><div data-items></div>' +
      '<button type="button" data-add-item>Add line item</button></fieldset>' +
      '<p class="invoice-form-total">Total <output data-total>CAD 0.00</output></p>' +
      schedule + '<label>' + (recurring ? 'First due date' : 'Due date') +
      '<input type="date" name="due_date" required></label>' +
      '<label>Note to client <span class="invoice-optional">(optional)</span><textarea name="note" maxlength="1000"></textarea></label>',
      submitLabel, async form => {
        const lineItems = Array.from(form.querySelectorAll('.invoice-line-item'), line => ({
          description: line.querySelector('[name="description"]').value.trim(),
          amount_cents: inputAmount(line.querySelector('[name="line_amount"]').value),
        }));
        const total = lineItems.reduce((sum, item) => sum + item.amount_cents, 0);
        if (!lineItems.length || lineItems.some(item => !item.description || !item.amount_cents) || total > maxInvoiceCents) {
          throw Error('Enter a description and a valid CAD amount with up to two decimal places for each line item.');
        }
        const details = {line_items: lineItems, due_date: form.elements.due_date.value, note: form.elements.note.value.trim()};
        if (invoice) {
          await api('staff-invoice-edit', {invoice_id: invoice.id, ...details});
          return 'Invoice draft saved.';
        }
        const request = {contact_id: targetId || form.elements.client_id.value, nonce, ...details};
        if (recurring) {
          if (!seriesEnabled()) throw Error('TEST mode required.');
          request.interval_months = Number(form.elements.interval_months.value);
          await api('staff-invoice-series-create', request);
        } else await api('staff-invoice-create', request);
        if (scope === 'global' && form.isConnected) clearFilters();
        return recurring ? 'TEST series saved. Review the first draft before sending.' : 'Invoice draft created.';
      });
    if (!form) return;
    bindClient(form, invoice);
    const items = form.querySelector('[data-items]');
    const total = form.querySelector('[data-total]');
    const add = form.querySelector('[data-add-item]');
    function update() {
      const amounts = [...items.querySelectorAll('[name="line_amount"]')];
      total.value = money(amounts.reduce((sum, amount) => sum + inputAmount(amount.value), 0));
      add.disabled = amounts.length >= 30;
      for (const remove of items.querySelectorAll('[data-remove]')) remove.disabled = amounts.length <= 1;
    }
    function addItem(item, focus = false) {
      const line = node('div', undefined, 'invoice-line-item');
      line.innerHTML = '<label>Description<input name="description" maxlength="500" required></label>' +
        '<label>Amount (CAD)<input name="line_amount" type="text" maxlength="12" inputmode="decimal" required></label>' +
        '<button type="button" data-remove aria-label="Remove line item">Remove</button>';
      line.querySelector('[name="description"]').value = item?.description || '';
      const amount = line.querySelector('[name="line_amount"]');
      amount.value = item?.amount_cents ? (item.amount_cents / 100).toFixed(2) : '';
      amount.addEventListener('input', update);
      line.querySelector('[data-remove]').addEventListener('click', () => {
        const next = line.nextElementSibling || line.previousElementSibling;
        line.remove();
        update();
        next?.querySelector('input')?.focus();
      });
      items.append(line);
      update();
      if (focus) line.querySelector('input').focus();
    }
    add.addEventListener('click', () => addItem(null, true));
    const previous = invoice?.line_items?.length ? invoice.line_items :
      invoice ? [{description: invoice.description, amount_cents: invoice.total_cents}] : [null];
    for (const item of previous) addItem(item);
    form.elements.due_date.value = invoice?.due_date || '';
    form.elements.note.value = invoice?.note || '';
  }

  async function issueLink(action, invoice, current) {
    const staff = staffSession();
    const valid = () => current() && sessionCurrent(staff);
    if (needsTest() && !(await portal.staffCheckoutIsTest?.(invoice.contact_id, valid))) {
      throw Error('TEST mode could not be verified. No link was issued.');
    }
    if (!valid()) throw Error('Sign in again to continue.');
    return api(action, {invoice_id: invoice.id});
  }

  function checkoutDetails(invoice, result) {
    // This staff entry point is available only on the isolated preview.
    if (result.checkout !== 'test') throw Error('TEST mode could not be verified. Checkout unavailable.');
    // Only the platform's own staff checkout may receive the payer's card.
    const url = new URL(result.url, window.location.origin);
    if (url.origin !== window.location.origin || url.username || url.password || url.hash ||
        !/^\/pay\/[A-Za-z0-9_-]{43}$/.test(url.pathname) || url.search !== '?staff_checkout=1') {
      throw Error(errors.payments_unavailable);
    }
    return {invoice, checkout: url.href};
  }

  function showCheckout(scope, {invoice, checkout}) {
    const form = openForm('Card checkout', scope,
      '<strong data-summary></strong><p>Confirm the payer and amount. With the payer’s authorization, enter a test card in the secure checkout.</p>' +
      '<a class="invoice-checkout" target="_blank" rel="noopener noreferrer">TEST · Open secure checkout</a>' +
      '<p>Checkout opens in a new tab. Return here to refresh the payment status.</p>',
      'Refresh status', async () => '');
    if (!form) return;
    const due = invoice.total_cents - Number(invoice.ledger_paid_cents || 0);
    form.querySelector('[data-summary]').textContent =
      [invoice.client_name, invoice.description, money(due, invoice.currency)].filter(Boolean).join(' · ');
    form.querySelector('a').href = checkout;
    form.querySelector('[data-close]').textContent = 'Close';
    refresh(scope);
  }

  function deliveryMessage(invoice, result) {
    if (result.delivery_method === 'checkout') return 'Checkout is ready. No email sent.';
    if (result.status === 'sending') return 'Delivery is pending.';
    return invoice.kind === 'one_off' ? 'Payment link sent.' : 'Invoice sent.';
  }

  function openOneOff(scope) {
    const recordId = scope === 'record' ? contact?.id : null;
    if (!manage() || (scope === 'record' && !recordId)) return;
    const nonce = crypto.randomUUID();
    const choosePayer = !recordId && canCreatePayer();
    const payerFields = choosePayer
      ? '<label>Payer<select name="payer_type"><option value="client">Existing client</option><option value="new">New payer</option></select></label>' +
        '<fieldset class="invoice-payer" data-new-payer hidden disabled><legend>New Canadian client</legend>' +
        '<div class="payment-request-row"><label>First name<input name="first_name" maxlength="100" required></label>' +
        '<label>Last name<input name="last_name" maxlength="100" required></label></div>' +
        '<label>Email address<input name="email" type="email" maxlength="254" required></label>' +
        '<p>Creates a client record without enrollment.</p></fieldset>'
      : '';
    const form = openForm('New one-off payment', scope,
      payerFields + (recordId ? '<strong data-client></strong>' :
        '<fieldset class="invoice-payer" data-existing-payer><legend>Existing client</legend>' + clientFields + '</fieldset>') +
      '<label>Description<input name="description" maxlength="500" required></label>' +
      '<div class="payment-request-row"><label>Amount (CAD)<input name="amount" type="text" inputmode="decimal" maxlength="12" required></label>' +
      '<label>Collect payment<select name="collection"><option value="email">' + collectionLabel('Email a payment link') + '</option>' +
      '<option value="checkout">' + collectionLabel('Enter card at checkout') + '</option></select></label></div>' +
      '<p>Canada only. Saves a one-off invoice for payment at checkout.</p>',
      collectionLabel('Send payment link'), async form => {
        const fields = form.elements;
        const description = fields.description.value.trim();
        const amount = inputAmount(fields.amount.value);
        if (!description || !amount) throw Error('Enter a description and a positive CAD amount with up to two decimal places.');
        const request = {nonce, description, amount_cents: amount};
        if (fields.payer_type?.value === 'new') {
          if (!canCreatePayer()) throw Error(errors.invoice_not_available);
          request.payer = {
            first_name: fields.first_name.value.trim(), last_name: fields.last_name.value.trim(), email: fields.email.value.trim(),
          };
          if (!request.payer.first_name || !request.payer.last_name || !fields.email.checkValidity()) {
            throw Error('Enter the payer’s name and email.');
          }
        } else {
          request.contact_id = recordId || fields.client_id.value;
          if (!request.contact_id) throw Error('Choose a client.');
        }
        const card = fields.collection.value === 'checkout';
        const invoice = await api('staff-invoice-one-off', request);
        if (!form.isConnected) return;
        if (scope === 'global') clearFilters();
        // The draft is durable. If delivery fails, retry collection on this same invoice.
        const current = () => form.isConnected && (scope === 'global' ? onGlobalPage() : contact?.id === recordId);
        try {
          if (card) return checkoutDetails(invoice, await issueLink('staff-invoice-checkout', invoice, current));
          return deliveryMessage(invoice, await issueLink('staff-invoice-send', invoice, current));
        } catch (error) {
          return 'One-off invoice saved. ' + error.message + ' Check the invoice before retrying.';
        }
      });
    if (!form) return;
    bindClient(form);
    if (choosePayer) {
      form.elements.payer_type.addEventListener('change', () => {
        const create = form.elements.payer_type.value === 'new';
        const existing = form.querySelector('[data-existing-payer]');
        const payer = form.querySelector('[data-new-payer]');
        existing.hidden = existing.disabled = create;
        payer.hidden = payer.disabled = !create;
      });
    }
    form.elements.collection.addEventListener('change', () => {
      form.querySelector('[type=submit]').textContent =
        collectionLabel(form.elements.collection.value === 'checkout' ? 'Prepare checkout' : 'Send payment link');
    });
  }

  function reversalNotice(entry) {
    const action = entry.purpose === 'refund' ? 'Refund' : entry.purpose === 'void' ? 'Void' : 'Reversal';
    if (entry.status === 'failed') {
      const explanation = reversalReasons[entry.reason_category];
      return action + ' attempt failed in this ledger. ' + (explanation ? explanation + ' ' : '') +
        'Contact the payments administrator to confirm the outcome before retrying.';
    }
    if (entry.status === 'review') return action + ' requires review. Contact the payments administrator if you need help.';
    if (entry.status === 'processing') return action + ' processing.';
    if (entry.status === 'succeeded') return action + ' recorded.';
    return action + ' status is unknown. Check the invoice before trying again.';
  }

  function openReversal(scope, invoice, purpose) {
    const refund = purpose === 'refund';
    const title = refund ? 'Refund invoice payment' : 'Void invoice payment';
    const form = openForm(title, scope,
      '<strong data-summary></strong><label>Reason<textarea name="reason" minlength="3" maxlength="240" required></textarea></label>',
      refund ? 'Issue full refund' : 'Void invoice payment', async form => {
        const reason = form.elements.reason.value.trim();
        if (reason.length < 3) throw Error(errors.invalid_reversal_reason);
        const current = () => dialog?.contains(form) && manage() && contact?.id === invoice.contact_id;
        if (needsTest() &&
            !(await portal.confirmTestPayment?.(invoice.contact_id, title, current))) {
          throw Error('Stopped. A confirmed TEST checkout is required. No reversal was submitted.');
        }
        try {
          const result = await api('staff-nmi-reverse', {attempt_id: invoice.attempt_id, purpose, reason});
          return reversalNotice({purpose, ...result});
        } catch (error) {
          const uncertain = ['provider_response_uncertain', 'database_unavailable', 'request_unavailable'].includes(error.code);
          if (!uncertain && !(error instanceof TypeError || error instanceof SyntaxError)) throw error;
          // The card transaction may already have been reversed. Reload its audit trail before allowing another action.
          return reversalNotice({purpose, status: 'review'});
        }
      });
    if (!form) return;
    const cards = invoice.payments?.filter(payment => payment.method === 'card');
    const amount = cards?.length === 1 ? money(cards[0].amount_cents, invoice.currency) : '';
    form.querySelector('[data-summary]').textContent =
      [invoice.client_name, invoice.description, amount].filter(Boolean).join(' · ');
  }

  function openExternal(scope, invoice) {
    const nonce = crypto.randomUUID();
    const balance = invoice.total_cents - Number(invoice.ledger_paid_cents || 0);
    const form = openForm('Record external payment', scope,
      '<p>Record money already received outside the platform. This does not charge a card.</p>' +
      '<p data-balance></p><label>Amount (CAD)<input name="amount" type="text" inputmode="decimal" maxlength="12" required></label>' +
      '<label>Date received<input name="received" type="date" required></label>' +
      '<label>Method note<input name="method" maxlength="250" required placeholder="e.g. e-transfer"></label>',
      'Save payment', async form => {
        const amount = inputAmount(form.elements.amount.value);
        const method = form.elements.method.value.trim();
        if (!amount || amount > balance) throw Error('Enter a positive amount no greater than the invoice balance.');
        if (!method) throw Error('Enter the payment method.');
        await api('staff-invoice-external', {
          invoice_id: invoice.id, amount_cents: amount, received_date: form.elements.received.value, method_note: method, nonce,
        });
        return 'External payment recorded.';
      });
    if (!form) return;
    form.querySelector('[data-balance]').textContent = 'Outstanding balance ' + money(balance, invoice.currency);
    form.elements.received.value = localDay();
    form.elements.received.max = localDay();
  }

  function openVoid(scope, invoice) {
    openForm('Void invoice', scope,
      '<label>Reason<textarea name="reason" maxlength="1000" required></textarea></label>',
      'Void invoice', async form => {
        const reason = form.elements.reason.value.trim();
        if (!reason) throw Error('Enter a reason for voiding this invoice.');
        await api('staff-invoice-void', {invoice_id: invoice.id, reason});
        return 'Invoice voided.';
      });
  }

  function refresh(scope, message) {
    if (scope === 'global') {
      if (onGlobalPage()) void loadGlobal(message);
      if (contact) void loadRecord();
    } else {
      if (contact) void loadRecord(message);
      if (onGlobalPage()) void loadGlobal();
    }
  }

  function apiButton(label, scope, action, invoice, success) {
    return button(label, async event => {
      const pressed = event.currentTarget;
      if (!manage() || !pressed.isConnected || pressed.disabled) return;
      const recordId = contact?.id;
      const controls = pressed.parentElement.querySelectorAll('button:enabled');
      for (const control of controls) control.disabled = true;
      try {
        const current = () => pressed.isConnected && (scope === 'record' ? recordId === contact?.id : onGlobalPage());
        const result = ['staff-invoice-checkout', 'staff-invoice-send'].includes(action)
          ? await issueLink(action, invoice, current)
          : await api(action, {invoice_id: invoice.id});
        if (!current()) return;
        if (action === 'staff-invoice-checkout') return showCheckout(scope, checkoutDetails(invoice, result));
        const message = action === 'staff-invoice-send' ? deliveryMessage(invoice, result) : success;
        refresh(scope, message);
      } catch (error) {
        if (manage() && (scope === 'global' ? onGlobalPage() : recordId === contact?.id)) {
          (scope === 'global' ? globalStatus : status).textContent = error.message;
        }
      } finally {
        for (const control of controls) control.disabled = false;
      }
    });
  }

  function seriesLabel(series) {
    const parts = ['TEST series', cadence[series.interval_months], 'Invoice ' + series.cycle];
    if (!series.active) parts.push('Stopped');
    else if (series.next_due_date) parts.push('Next due ' + dateOnly(series.next_due_date));
    return parts.join(' · ');
  }

  function stopSeries(scope, invoice) {
    const form = openForm('Stop this TEST series?', scope,
      '<strong data-summary></strong><p>This permanently stops future drafts. Existing invoices and their links remain unchanged.</p>',
      'Stop series', async () => {
        if (!seriesEnabled()) throw Error('TEST mode required.');
        await api('staff-invoice-series-stop', {invoice_id: invoice.id});
        return 'TEST series stopped. Existing invoices remain available.';
      });
    if (form) form.querySelector('[data-summary]').textContent = [
      invoice.client_name, invoice.description, money(invoice.total_cents, invoice.currency), seriesLabel(invoice.series),
    ].join(' · ');
  }

  function isSimulatedInvoice(invoice) {
    return invoice.payments?.some(payment => payment.method === 'simulation');
  }

  function invoiceActions(invoice, scope) {
    const actions = node('div', undefined, 'payment-request-actions invoice-actions');
    if (!manage() || isSimulatedInvoice(invoice)) return actions;
    if (invoice.can_edit) actions.append(button('Edit draft', () => openEditor(scope, invoice)));
    if (invoice.can_send ?? (!invoice.sent_at && ['draft', 'sending'].includes(invoice.status))) {
      actions.append(apiButton(collectionLabel(invoice.kind === 'one_off' ? 'Send payment link' : 'Send invoice'), scope, 'staff-invoice-send', invoice));
    }
    if (invoice.can_checkout) {
      actions.append(apiButton(collectionLabel('Prepare checkout'), scope, 'staff-invoice-checkout', invoice));
    }
    if (seriesEnabled() && invoice.series?.active && invoice.series.latest) {
      if (invoice.series.can_generate) {
        actions.append(apiButton('TEST · Generate next draft', scope, 'staff-invoice-series-generate', invoice,
          'Next TEST draft generated. Review the invoice before sending.'));
      }
      actions.append(button('Stop series', () => stopSeries(scope, invoice)));
    }
    if (invoice.can_external) actions.append(button('Record external payment', () => openExternal(scope, invoice)));
    if (invoice.can_void) actions.append(button('Void invoice', () => openVoid(scope, invoice)));
    if (scope === 'record' && !invoice.kind && invoice.sent_at &&
        ['sent', 'payment_received', 'payment_failed', 'payment_review'].includes(invoice.status)) {
      actions.append(apiButton('Reconcile', scope, 'staff-invoice-reconcile', invoice, 'Invoice reconciled against the ledger.'));
    }
    if (scope === 'record' && invoice.status === 'reconciled') {
      actions.append(apiButton('Mark paid', scope, 'staff-invoice-mark-paid', invoice, 'Invoice marked paid.'));
    }
    if (scope === 'record' && invoice.attempt_id && !['voided', 'refunded'].includes(invoice.status) &&
        (!invoice.reversal_status || invoice.reversal_status === 'failed') &&
        !invoice.reversals?.some(entry => entry.status !== 'failed')) {
      actions.append(button('Refund', () => openReversal(scope, invoice, 'refund')));
      if (invoice.can_reverse_void) {
        actions.append(button('Void payment', () => openReversal(scope, invoice, 'void')));
      }
    }
    return actions;
  }

  function invoiceState(invoice) {
    if (invoice.delivery_method === 'checkout' && invoice.status === 'sent') return 'Awaiting payment';
    return labels[invoice.status] || 'Unknown status';
  }

  function paymentLabel(payment) {
    if (payment.method === 'simulation') return 'TEST simulation';
    if (payment.method === 'external') return 'External payment';
    return payment.method === 'card' ? 'Card payment' : 'Payment';
  }

  function paymentHistory(invoice) {
    const history = node('ul');
    for (const payment of invoice.payments) {
      const when = payment.method === 'external'
        ? dateOnly(payment.received_date || payment.received_at?.slice(0, 10))
        : dateTime(payment.received_at);
      history.append(node('li', [paymentLabel(payment), money(payment.amount_cents, invoice.currency), when, payment.method === 'external' ? payment.method_note : null]
        .filter(Boolean).join(' · ')));
    }
    return history;
  }

  function renewalHistory(invoice) {
    const details = node('details', undefined, 'invoice-payment-methods');
    details.append(node('summary', 'Renewal invoices (' + invoice.renewal_invoices.length + ')'));
    const history = node('ul');
    for (const row of invoice.renewal_invoices) {
      history.append(node('li', ['Cycle ' + row.cycle, dateTime(row.paid_at), money(row.total_cents, row.currency),
        invoiceState(row), 'Net paid ' + money(row.ledger_paid_cents, row.currency)].join(' · ')));
    }
    details.append(history);
    return details;
  }

  function renderRecord(invoice) {
    const card = node('article', undefined, 'payment-request-summary');
    card.id = 'invoice-record-' + invoice.id;
    card.tabIndex = -1;
    const description = (invoice.kind === 'one_off' ? 'One-off payment · ' : '') + invoice.description;
    const emailed = invoice.sent_at && invoice.delivery_method !== 'checkout';
    const state = emailed && invoice.status === 'sent' ? 'Sent · Awaiting payment' : invoiceState(invoice);
    card.append(node('strong', description), node('p', money(invoice.total_cents, invoice.currency) + ' · ' + state));
    if (invoice.series) card.append(node('p', seriesLabel(invoice.series)));
    if (invoice.due_date) card.append(node('p', 'Due ' + dateOnly(invoice.due_date)));
    if (emailed) card.append(node('p', 'Sent ' + dateTime(invoice.sent_at) + (invoice.recipient ? ' to ' + invoice.recipient : '')));
    if (invoice.sent_at || invoice.ledger_paid_cents) {
      card.append(node('p', 'Ledger balance ' + money(invoice.ledger_paid_cents || 0, invoice.currency)));
    }
    if (invoice.line_items?.length) {
      const items = node('ul');
      for (const item of invoice.line_items) {
        items.append(node('li', item.description + ' · ' + money(item.amount_cents, invoice.currency)));
      }
      card.append(items);
    }
    if (invoice.note) card.append(node('p', 'Note to client · ' + invoice.note));
    if (invoice.voided_at && invoice.void_reason) {
      const actor = invoice.voided_by_name ? ' by ' + invoice.voided_by_name : '';
      card.append(node('p', 'Voided ' + dateTime(invoice.voided_at) + actor + ' · ' + invoice.void_reason));
    }
    if (invoice.payments?.length) {
      card.append(node('strong', 'Payments'), paymentHistory(invoice));
      if (invoice.kind === 'subscription' && invoice.status === 'paid' && invoice.can_refund !== false &&
          !isSimulatedInvoice(invoice) && invoice.payments.some(p => p.method === 'card')) {
        card.append(node('p', 'To refund a plan charge, open Manage Billing on this client record.'));
      }
    }
    if (invoice.renewal_invoices?.length) card.append(renewalHistory(invoice));
    if (invoice.reversals?.length) {
      const history = node('ul');
      for (const entry of invoice.reversals) {
        const details = [entry.issued_by_name || 'Staff', dateTime(entry.issued_at),
          money(entry.amount_cents, entry.currency || invoice.currency), entry.reason];
        history.append(node('li', reversalNotice(entry) + ' ' + details.filter(Boolean).join(' · ')));
      }
      card.append(node('strong', 'Payment reversals'), history);
    } else if (!['voided', 'refunded'].includes(invoice.status) && ['processing', 'review', 'failed'].includes(invoice.reversal_status)) {
      card.append(node('p', reversalNotice({status: invoice.reversal_status, reason_category: invoice.reversal_reason_category})));
    }
    const actions = invoiceActions(invoice, 'record');
    if (actions.childElementCount) card.append(actions);
    return card;
  }

  function renderGlobal(invoice) {
    const row = node('tr');
    const client = node('a', invoice.client_name || 'Open client record');
    const recordUrl = new URL(window.location.href);
    recordUrl.search = '';
    recordUrl.searchParams.set('contact', invoice.contact_id);
    recordUrl.hash = 'invoices';
    client.href = recordUrl.pathname + recordUrl.search + recordUrl.hash;
    client.addEventListener('click', async event => {
      if (event.button || event.ctrlKey || event.shiftKey || event.metaKey || event.altKey || !manage() || !portal.openContact) return;
      event.preventDefault();
      pendingRecordInvoice = {contactId: invoice.contact_id, invoiceId: invoice.id};
      try {
        await portal.openContact(invoice.contact_id);
      } catch {
        pendingRecordInvoice = null;
        globalStatus.textContent = 'The client record could not be opened.';
      }
    });
    const person = node('td');
    person.append(client);
    const actions = node('td');
    actions.append(invoiceActions(invoice, 'global'));
    const description = node('td', invoice.description);
    if (invoice.series) description.append(node('small', seriesLabel(invoice.series), 'invoice-payment-methods'));
    if (invoice.kind === 'one_off') description.append(node('small', 'One-off payment', 'invoice-payment-methods'));
    if (invoice.payments?.length) {
      const details = node('details', undefined, 'invoice-payment-methods');
      const methods = [...new Set(invoice.payments.map(paymentLabel))];
      details.append(node('summary', methods.join(' · ')), paymentHistory(invoice));
      description.append(details);
    }
    if (invoice.renewal_invoices?.length) description.append(renewalHistory(invoice));
    row.append(description, person, node('td', invoiceState(invoice)),
      node('td', money(invoice.total_cents, invoice.currency)), node('td', money(invoice.ledger_paid_cents || 0, invoice.currency)),
      node('td', dateOnly(invoice.due_date)), actions);
    columns.forEach((label, index) => { row.cells[index].dataset.label = label; });
    return row;
  }

  async function loadRecord(message) {
    const run = ++recordVersion;
    const id = contact?.id;
    if (!id || !manage()) {
      section.classList.add('hidden');
      list.replaceChildren();
      status.textContent = '';
      return;
    }
    section.classList.remove('hidden');
    list.replaceChildren();
    status.textContent = 'Loading invoices…';
    try {
      const rows = await api('staff-invoice-list', {contact_id: id});
      if (recordVersion !== run || !manage()) return;
      list.replaceChildren(...rows.map(renderRecord));
      status.textContent = message || (rows.length ? '' : 'No invoices yet.');
      if (pendingRecordInvoice?.contactId === id) {
        el('invoice-record-' + pendingRecordInvoice.invoiceId)?.focus();
        pendingRecordInvoice = null;
      }
    } catch (error) {
      if (recordVersion === run && manage()) {
        list.replaceChildren();
        status.textContent = [message, error.message].filter(Boolean).join(' ');
      }
    }
  }

  async function loadGlobal(message) {
    const run = ++globalVersion;
    if (!onGlobalPage() || !manage()) return;
    globalPanel.classList.remove('hidden');
    if (message) globalList.replaceChildren();
    el('global-invoice-prev').disabled = true;
    el('global-invoice-next').disabled = true;
    globalStatus.textContent = 'Loading invoices…';
    try {
      const result = await api('staff-invoice-global-list', {...currentFilters, offset: page * pageSize, limit: pageSize});
      if (globalVersion !== run || !manage() || !onGlobalPage()) return;
      const rows = result.invoices;
      globalList.replaceChildren(...rows.map(renderGlobal));
      globalStatus.textContent = message || (rows.length ? 'Page ' + (page + 1) : 'No invoices match these filters.');
      el('global-invoice-prev').disabled = page === 0;
      el('global-invoice-next').disabled = !result.has_more;
    } catch (error) {
      if (globalVersion === run && manage() && onGlobalPage()) {
        globalList.replaceChildren();
        globalStatus.textContent = [message, error.message].filter(Boolean).join(' ');
        el('global-invoice-prev').disabled = page === 0;
      }
    }
  }

  function resetRecord() {
    recordVersion++;
    contact = null;
    if (dialogScope === 'record') closeDialog();
    section.classList.add('hidden');
    list.replaceChildren();
    status.textContent = '';
  }

  function resetGlobal() {
    globalVersion++;
    clearFilters();
    if (dialogScope === 'global') closeDialog();
    globalPanel.classList.add('hidden');
    globalList.replaceChildren();
    globalStatus.textContent = '';
  }

  function reset() {
    resetRecord();
    resetGlobal();
    pendingRecordInvoice = null;
  }

  if (seriesEnabled()) {
    for (const [scope, id] of [['record', 'invoice-create'], ['global', 'global-invoice-create']]) {
      el(id).after(button('TEST · New recurring series', () => openEditor(scope, null, true)));
    }
  }
  el('invoice-create').addEventListener('click', () => openEditor('record'));
  el('invoice-one-off').addEventListener('click', () => openOneOff('record'));
  el('invoice-refresh').addEventListener('click', () => loadRecord());
  el('global-invoice-create').addEventListener('click', () => openEditor('global'));
  el('global-invoice-one-off').addEventListener('click', () => openOneOff('global'));
  el('global-invoice-prev').addEventListener('click', () => { if (page > 0) { page--; void loadGlobal(); } });
  el('global-invoice-next').addEventListener('click', () => { page++; void loadGlobal(); });
  filters.addEventListener('submit', event => {
    event.preventDefault();
    page = 0;
    const {status, client_id} = filters.elements;
    currentFilters = {status: status.value || undefined, contact_id: client_id.value || undefined};
    globalList.replaceChildren();
    void loadGlobal();
  });
  document.addEventListener('ra:workspace-changed', () => {
    if (onGlobalPage()) void loadGlobal();
    else if (dialogScope === 'global') closeDialog();
  });
  document.addEventListener('ra:contact-opened', event => {
    resetRecord();
    contact = event.detail.contact;
    if (contact?.id !== pendingRecordInvoice?.contactId) pendingRecordInvoice = null;
    if (contact) void loadRecord();
  });
  document.addEventListener('ra:contact-closed', resetRecord);
  document.addEventListener('ra:billing-subscription-saved', () => {
    if (contact) void loadRecord();
    if (onGlobalPage()) void loadGlobal();
  });
  document.addEventListener('ra:permissions-loaded', () => {
    if (!manage()) {
      closeDialog();
      resetGlobal();
    } else if (onGlobalPage()) {
      void loadGlobal();
    }
    if (contact) void loadRecord();
  });
  for (const event of ['ra:staff-access-reset', 'ra:identity-reset', 'ra:permissions-reset']) {
    document.addEventListener(event, reset);
  }
  portal.authClient.auth.onAuthStateChange?.(event => {
    if (['SIGNED_OUT', 'USER_UPDATED'].includes(event)) reset();
  });
})();
