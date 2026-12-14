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
  const globalStatus = el('global-invoices-status');
  const filters = el('global-invoice-filters');
  const pageSize = 30;
  const maxInvoiceCents = 2_000_000_000;
  const labels = {
    draft: 'Draft', sending: 'Delivery pending', sent: 'Sent', awaiting_payment: 'Awaiting payment',
    payment_received: 'Payment received', payment_failed: 'Payment failed',
    payment_review: 'Payment requires review', reconciled: 'Reconciled', paid: 'Paid',
    partially_paid: 'Partially paid', overdue: 'Overdue', refunded: 'Refunded', voided: 'Void',
  };
  const errors = {
    invoice_market_unavailable: 'This invoice requires a Canadian contact with a valid billing email.',
    invoice_delivery_in_progress: 'Invoice delivery is in progress. Refresh in a moment.',
    invoice_delivery_review: 'Invoice delivery requires review before another send.',
    invoice_email_unavailable: 'Invoice delivery could not be confirmed. Retry Send invoice.',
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
    declined: 'The payment processor declined this request.',
  };
  const money = (cents, currency = 'CAD') =>
    new Intl.NumberFormat(undefined, {style: 'currency', currency, currencyDisplay: 'code'}).format(cents / 100);
  const dateOnly = value => value ? new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeZone: 'UTC'})
    .format(new Date(value + 'T00:00:00Z')) : '—';
  const dateTime = value => value ? new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short'})
    .format(new Date(value)) : '—';
  const localDay = () => new Date().toLocaleDateString('sv-SE');
  const manage = () => Boolean(portal.hasPermission?.('finance.manage'));
  const onGlobalPage = () => document.body.dataset.raWorkspace === 'invoices';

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
    if (!result.ok) throw Error(errors[data.error] || 'The invoice action is unavailable.');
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
    element.addEventListener('click', click);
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
      const selected = select.value && select.selectedOptions[0];
      select.replaceChildren(new Option(emptyLabel, ''), ...(selected ? [selected] : []));
      if (selected) select.value = selected.value;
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
    element.className = 'payment-request-dialog';
    element.setAttribute('aria-labelledby', 'invoice-dialog-title');
    element.innerHTML = '<form><h2 id="invoice-dialog-title"></h2>' + fields +
      '<p data-status class="form-status" role="status"></p><div class="payment-request-actions">' +
      '<button type="submit"></button><button type="button" data-close>Cancel</button></div></form>';
    element.querySelector('h2').textContent = title;
    const form = element.querySelector('form');
    const message = form.querySelector('[data-status]');
    const save = form.querySelector('[type=submit]');
    save.textContent = submitLabel;
    form.querySelector('[data-close]').addEventListener('click', closeDialog);
    element.addEventListener('cancel', closeDialog);
    let submitted = false;
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!manage() || submitted || dialog !== element) return;
      submitted = true;
      save.disabled = true;
      message.textContent = '';
      try {
        const success = await submit(form);
        if (dialog !== element || !manage()) return;
        closeDialog();
        refresh(scope, success);
      } catch (error) {
        if (dialog === element) message.textContent = error.message;
      } finally {
        submitted = false;
        save.disabled = false;
      }
    });
    document.body.append(element);
    element.showModal();
    return form;
  }

  function openEditor(scope, invoice) {
    const targetId = invoice?.contact_id || (scope === 'record' ? contact?.id : currentFilters.contact_id);
    if (scope === 'record' && !targetId) return;
    const nonce = crypto.randomUUID();
    const needsClient = !targetId && !invoice;
    const clientFields = needsClient
      ? '<label>Find a client<input type="search" name="client_search" maxlength="150" autocomplete="off" placeholder="Name or email"></label>' +
        '<label><span id="invoice-dialog-client">Client</span><select name="client_id" aria-labelledby="invoice-dialog-client" required><option value="">Select a client</option></select></label>' +
        '<p class="form-status" data-client-search-status role="status"></p>'
      : '';
    const form = openForm(invoice ? 'Edit invoice draft' : 'Create invoice', scope,
      clientFields + '<fieldset class="invoice-items"><legend>Line items</legend><div data-items></div>' +
      '<button type="button" data-add-item>Add line item</button></fieldset>' +
      '<p class="invoice-form-total">Total <output data-total>CAD 0.00</output></p>' +
      '<label>Due date<input type="date" name="due_date" required></label>' +
      '<label>Note to client <span class="invoice-optional">(optional)</span><textarea name="note" maxlength="1000"></textarea></label>',
      invoice ? 'Save draft' : 'Create draft', async form => {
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
        await api('staff-invoice-create', {contact_id: targetId || form.elements.client_id.value, nonce, ...details});
        return 'Invoice draft created.';
      });
    if (!form) return;
    if (needsClient) clientPicker(form, 'Select a client');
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

  function reversalNotice(entry) {
    const action = entry.purpose === 'refund' ? 'Refund' : entry.purpose === 'void' ? 'Void' : 'Reversal';
    if (entry.status === 'failed') {
      const explanation = reversalReasons[entry.reason_category] || reversalReasons.declined;
      return action + ' declined. ' + explanation + ' Contact the payments administrator if you need help.';
    }
    if (entry.status === 'review') return action + ' requires review. Contact the payments administrator if you need help.';
    if (entry.status === 'processing') return action + ' processing.';
    return action + ' recorded.';
  }

  function openReversal(scope, invoice, purpose) {
    const refund = purpose === 'refund';
    const title = refund ? 'Refund invoice payment' : 'Void invoice payment';
    openForm(title, scope,
      '<label>Reason<textarea name="reason" minlength="3" maxlength="240" required></textarea></label>',
      refund ? 'Issue full refund' : 'Void invoice payment', async form => {
        const reason = form.elements.reason.value.trim();
        if (reason.length < 3) throw Error(errors.invalid_reversal_reason);
        const result = await api('staff-nmi-reverse', {attempt_id: invoice.attempt_id, purpose, reason});
        return reversalNotice({purpose, ...result});
      });
  }

  function openExternal(scope, invoice) {
    const nonce = crypto.randomUUID();
    const balance = invoice.total_cents - Number(invoice.ledger_paid_cents || 0);
    const form = openForm('Record external payment', scope,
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
      if (!manage()) return;
      const pressed = event.currentTarget;
      const recordId = contact?.id;
      pressed.disabled = true;
      try {
        const result = await api(action, {invoice_id: invoice.id});
        if (scope === 'record' && recordId !== contact?.id) return;
        const message = action === 'staff-invoice-send' && result.status === 'sending' ? 'Invoice delivery is pending.' : success;
        refresh(scope, message);
      } catch (error) {
        if (manage() && (scope === 'global' ? onGlobalPage() : recordId === contact?.id)) {
          (scope === 'global' ? globalStatus : status).textContent = error.message;
        }
      } finally {
        pressed.disabled = false;
      }
    });
  }

  function invoiceActions(invoice, scope) {
    const actions = node('div', undefined, 'payment-request-actions invoice-actions');
    if (!manage()) return actions;
    if (invoice.can_edit) actions.append(button('Edit draft', () => openEditor(scope, invoice)));
    if (invoice.can_send ?? (!invoice.sent_at && ['draft', 'sending'].includes(invoice.status))) {
      actions.append(apiButton('Send invoice', scope, 'staff-invoice-send', invoice, 'Invoice sent.'));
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
    if (scope === 'record' && invoice.attempt_id) {
      actions.append(button('Refund', () => openReversal(scope, invoice, 'refund')));
      if (invoice.can_reverse_void) {
        actions.append(button('Void payment', () => openReversal(scope, invoice, 'void')));
      }
    }
    return actions;
  }

  function renderRecord(invoice) {
    const card = node('article', undefined, 'payment-request-summary');
    card.id = 'invoice-record-' + invoice.id;
    card.tabIndex = -1;
    const description = (invoice.provider_mode === 'sandbox' ? 'Sandbox · ' : '') + invoice.description;
    const state = invoice.status === 'sent' ? 'Sent · Awaiting payment' : labels[invoice.status] || 'Unknown status';
    card.append(node('strong', description), node('p', money(invoice.total_cents, invoice.currency) + ' · ' + state));
    if (invoice.due_date) card.append(node('p', 'Due ' + dateOnly(invoice.due_date)));
    if (invoice.sent_at) card.append(node('p', 'Sent ' + dateTime(invoice.sent_at) + (invoice.recipient ? ' to ' + invoice.recipient : '')));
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
      const history = node('ul');
      for (const payment of invoice.payments) {
        const method = payment.method === 'external' ? 'External payment' : 'Card payment';
        const when = payment.method === 'external'
          ? dateOnly(payment.received_date || payment.received_at?.slice(0, 10))
          : dateTime(payment.received_at);
        history.append(node('li', [method, money(payment.amount_cents, invoice.currency), when, payment.method_note].filter(Boolean).join(' · ')));
      }
      card.append(node('strong', 'Payments'), history);
    }
    if (invoice.reversals?.length) {
      const history = node('ul');
      for (const entry of invoice.reversals) {
        const details = [entry.issued_by_name || 'Staff', dateTime(entry.issued_at),
          money(entry.amount_cents, entry.currency || invoice.currency), entry.reason];
        history.append(node('li', reversalNotice(entry) + ' ' + details.filter(Boolean).join(' · ')));
      }
      card.append(node('strong', 'Payment reversals'), history);
    } else if (['processing', 'review', 'failed'].includes(invoice.reversal_status)) {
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
    row.append(node('td', invoice.description), person, node('td', labels[invoice.status] || 'Unknown status'),
      node('td', money(invoice.total_cents, invoice.currency)), node('td', money(invoice.ledger_paid_cents || 0, invoice.currency)),
      node('td', dateOnly(invoice.due_date)), actions);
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
      if (recordVersion === run && manage()) status.textContent = error.message;
    }
  }

  async function loadGlobal(message) {
    const run = ++globalVersion;
    if (!onGlobalPage() || !manage()) return;
    globalPanel.classList.remove('hidden');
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
        globalStatus.textContent = error.message;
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
    page = 0;
    currentFilters = {};
    if (dialogScope === 'global') closeDialog();
    globalClient.reset();
    filters.reset();
    globalPanel.classList.add('hidden');
    globalList.replaceChildren();
    globalStatus.textContent = '';
  }

  function reset() {
    resetRecord();
    resetGlobal();
    pendingRecordInvoice = null;
  }

  el('invoice-create').addEventListener('click', () => openEditor('record'));
  el('invoice-refresh').addEventListener('click', () => loadRecord());
  el('global-invoice-create').addEventListener('click', () => openEditor('global'));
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
