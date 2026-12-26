(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const staff = /^\/portal\/membership-billing\/?$/.test(location.pathname);
  if (!staff && !/^\/member\/billing\/?$/.test(location.pathname)) return;
  const role = staff ? 'staff' : 'member';
  const audience = staff ? 'Staff portal' : 'Member portal';
  byId('audience').textContent = audience;
  byId('description').textContent = staff
    ? 'Review payment attempts and help your assigned member resolve a missed payment.'
    : 'Manage your saved card, check upcoming payments and print receipts.';
  byId('sign-in').disabled = false;

  const dialog = byId('dialog');
  const states = {current: 'Current', grace: 'Grace period', past_due: 'Past due', review: 'Under review'};
  const results = {success: 'Paid', declined: 'Declined', processing: 'Processing', unknown: 'Under review'};
  const kinds = {auto: 'Scheduled', manual: 'Staff retry', recover: 'Member payment'};
  const notices = {failure: 'Payment declined', past_due: 'Past due', success: 'Payment confirmed',
    resend: 'Sign-in link', expiry: 'Card expiry'};
  const delivery = {queued: 'Queued', sending: 'Sending', sent: 'Sent', failed: 'Failed',
    unknown: 'Under review', cancelled: 'Cancelled'};
  const utc = new Intl.DateTimeFormat('en-CA', {timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short'});
  const date = value => Number.isFinite(Date.parse(value)) ? utc.format(new Date(value)) + ' UTC' : 'Unavailable';
  const money = cents => Number.isSafeInteger(cents) && cents > 0 ? 'CA$' + (cents / 100).toFixed(2) : 'Unavailable';
  const validId = value => typeof value === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value);
  const masked = digits => typeof digits === 'string' && /^\d{4}$/.test(digits) ? '•••• ' + digits : '';
  const label = (map, key) => Object.hasOwn(map, key) ? map[key] : 'Under review';

  function element(tag, text, className) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (className) el.className = className;
    return el;
  }

  function button(id, text, action, className) {
    const el = element('button', text, className);
    el.type = 'button';
    if (id) el.id = id;
    el.addEventListener('click', action);
    return el;
  }

  function detail(list, name, value) {
    list.append(element('dt', name), element('dd', value));
  }

  function message(text, error = false) {
    byId('message').textContent = text;
    byId('message').classList.toggle('error', error);
  }

  // Credentials live only in this document. A logout also retires pending
  // replies and token callbacks, even if a different account signs in next.
  let bearer = '', generation = 0, busy = false, fieldGeneration = 0, unmount;

  async function post(action, body = {}) {
    const session = generation;
    const headers = {'Content-Type': 'application/json'};
    if (bearer) headers.Authorization = 'Bearer ' + bearer;
    const response = await fetch('/api/recovery/' + action, {
      method: 'POST', headers, body: JSON.stringify(body), credentials: 'omit',
      cache: 'no-store', redirect: 'error', referrerPolicy: 'same-origin',
      signal: AbortSignal.timeout(30000),
    });
    if (session !== generation) throw new Error('Session changed');
    if (!response.ok) throw Object.assign(new Error('Unavailable'), {status: response.status});
    const result = await response.json();
    if (session !== generation) throw new Error('Session changed');
    return result;
  }

  function clearFields() {
    fieldGeneration++;
    unmount?.();
    unmount = null;
  }

  function dismiss() {
    clearFields();
    if (dialog.open) dialog.close();
    dialog.replaceChildren();
    dialog.className = '';
  }

  function signOut(reason = '') {
    if (bearer) post('logout').catch(() => {});
    generation++;
    bearer = '';
    busy = false;
    dismiss();
    message('');
    byId('identity').textContent = '';
    byId('details').replaceChildren();
    byId('workspace').hidden = byId('sign-out').hidden = true;
    byId('login').hidden = false;
    byId('credentials').reset();
    byId('sign-in').disabled = false;
    byId('login-error').textContent = reason;
    byId('email').focus();
  }

  async function run(task, change = false) {
    if (busy) return;
    busy = true;
    const session = generation;
    byId('sign-in').disabled = byId('refresh').disabled = true;
    byId('details').inert = true;
    byId('login-error').textContent = '';
    message('');
    try {
      await task();
    } catch (error) {
      if (session !== generation) return;
      if (!bearer) {
        byId('login-error').textContent = 'Unable to sign in. Check your TEST credentials and try again.';
      } else if (error.status === 401 || error.status === 403) {
        signOut('Sign in again with an authorized ' + role + ' account.');
      } else {
        dismiss();
        byId('details').replaceChildren();
        message(change ? 'Result unconfirmed. Refresh status and check the history before taking any further action.'
          : 'Billing is unavailable. Refresh status to try again.', true);
        byId('message').focus();
      }
    } finally {
      if (session === generation) {
        busy = false;
        byId('sign-in').disabled = byId('refresh').disabled = false;
        byId('details').inert = false;
      }
    }
  }

  async function refresh() {
    const data = await post('status');
    if (data.role !== role) return signOut('Please sign in with a ' + role + ' account.');
    if (!Object.hasOwn(states, data.state) || data.currency !== 'CAD' || data.amount_cents !== 9900 ||
        typeof data.paid_access !== 'boolean' || !Array.isArray(data.history)) throw new Error('Invalid summary');
    render(data);
    return data;
  }

  // A successful command alone cannot establish a posting or restore access.
  function submit(action, body) {
    return run(async () => {
      dismiss();
      byId('details').replaceChildren();
      message(action === 'replace' ? 'Saving card…' : 'Checking account status…');
      if ((await post(action, body)).ok !== true) throw new Error('Unconfirmed');
      const data = await refresh();
      if (!data) return;
      if (action === 'replace') {
        message('Card saved. This update did not make a payment.');
      } else if (action === 'resend') {
        message('Sign-in link requested. Check the notification history for its status.');
      } else if (data.state === 'current' && data.history.some(row =>
        row.invoice_id === body.invoice_id && row.status === 'success' && validId(row.receipt_id))) {
        message('Payment confirmed. Your receipt is in Payment history.');
      } else {
        message('Payment is not confirmed. Review the latest attempt below.', true);
      }
      byId('message').focus();
    }, true);
  }

  function openDialog(title, ...content) {
    const heading = element('h2', title);
    heading.id = 'dialog-title';
    dialog.replaceChildren(heading, ...content);
    dialog.showModal();
  }

  function ask(data, action) {
    const send = action === 'resend';
    const amount = money(data.amount_cents);
    const card = masked(data.card?.last4);
    const title = send ? 'Resend sign-in link?' : (staff ? 'Retry ' : 'Pay ') + amount + '?';
    const body = send ? {prior_decline: data.prior_decline}
      : {prior_decline: data.prior_decline, invoice_id: data.invoice_id, confirm: true};
    const copy = send
      ? 'Send a billing sign-in link to the assigned TEST inbox. This will not charge the card.'
      : 'Authorize one TEST payment of ' + amount + ' on ' + card + ' for the balance due ' + date(data.due_at) + '.';
    const buttons = element('div', '', 'actions');
    buttons.append(button('cancel', 'Cancel', dismiss, 'secondary'),
      button('confirm', send ? 'Resend link' : 'Confirm ' + amount, () => submit(action, body)));
    openDialog(title, element('p', copy), buttons);
  }

  function editCard(data) {
    const consent = element('input');
    consent.type = 'checkbox';
    consent.id = 'consent';
    const approval = element('label', '', 'approval');
    approval.append(consent, element('span', 'I authorize secure storage and use of this card for my existing ' +
      money(data.amount_cents) + ' monthly membership payments, including scheduled retries.'));
    const fields = element('div');
    const notice = element('p');
    notice.setAttribute('role', 'status');
    consent.addEventListener('change', async () => {
      clearFields();
      fields.replaceChildren();
      notice.textContent = '';
      if (!consent.checked) return;
      const request = fieldGeneration;
      const active = () => request === fieldGeneration && dialog.open && consent.checked;
      notice.textContent = 'Preparing secure fields…';
      try {
        const config = await post('fields');
        if (!active()) return;
        if (config.gateway !== 'nmi' || config.mode !== 'sandbox') throw new Error('Unavailable');
        notice.textContent = '';
        const close = await window.RVANmiCard.mount(fields, config, {
          buttonLabel: 'Save card',
          onToken: token => {
            if (!active() || typeof token !== 'string' || !token) return;
            return submit('replace', {token, consent: true, version: data.card?.version ?? 0});
          },
        });
        if (active()) unmount = close;
        else close();
      } catch (error) {
        if (!active()) return;
        if (error.status === 401 || error.status === 403) return signOut('Please sign in again.');
        consent.checked = false;
        notice.textContent = 'Secure card fields are unavailable. Try again later.';
      }
    });
    openDialog(data.card ? 'Replace card' : 'Add card',
      element('p', 'Use an NMI test card only. Saving a card does not pay an outstanding balance.'),
      approval, notice, fields, button('cancel', 'Cancel', dismiss, 'secondary'));
  }

  function accessCheck(action) {
    return run(async () => {
      byId('member-resource').replaceChildren();
      try {
        const {allowed,resource} = await post(action);
        if (allowed !== true || !resource?.title || !Array.isArray(resource.prompts)) throw new Error('Unavailable');
        const panel = element('section');
        panel.append(element('h3', resource.title));
        for (const prompt of resource.prompts) panel.append(element('p', prompt));
        byId('member-resource').replaceChildren(panel);
        byId('access').textContent = 'Available';
        message('Paid member access confirmed.');
      } catch (error) {
        byId('member-resource').replaceChildren();
        if (error.status !== 403) throw error;
        byId('access').textContent = 'Restricted';
        message('Paid access is restricted. You can still manage billing here.', true);
      }
    });
  }

  function receipt(row) {
    const entries = element('dl');
    detail(entries, 'Amount paid', money(row.amount_cents));
    detail(entries, 'Paid on', date(row.at));
    detail(entries, 'Due date', date(row.due_at));
    if (masked(row.last4)) detail(entries, 'Card', masked(row.last4));
    detail(entries, 'Receipt ID', row.receipt_id);
    detail(entries, 'Invoice ID', row.invoice_id);
    const buttons = element('div', '', 'actions');
    buttons.append(button('print', 'Print receipt', () => window.print()),
      button('close', 'Close', dismiss, 'secondary'));
    dialog.className = 'receipt';
    openDialog('TEST payment receipt', document.querySelector('header img').cloneNode(),
      element('p', 'Monthly membership · Synthetic payment in CAD'), entries, buttons);
  }

  function table(container, title, headings, rows) {
    if (!rows.length) return container.append(element('p', 'No records yet.'));
    const list = element('table');
    list.setAttribute('aria-label', title);
    const header = list.createTHead().insertRow();
    for (const name of headings) {
      const th = element('th', name);
      th.scope = 'col';
      header.append(th);
    }
    const body = list.createTBody();
    for (const cells of rows) {
      const row = body.insertRow();
      cells.forEach((value, index) => {
        const cell = row.insertCell();
        cell.dataset.label = headings[index];
        if (value) cell.append(value);
      });
    }
    container.append(list);
  }

  function history(data) {
    const rows = data.history.map(row => {
      const valid = row.currency === 'CAD' && money(row.amount_cents) !== 'Unavailable';
      const paid = valid && row.status === 'success' && validId(row.receipt_id) && validId(row.invoice_id);
      const status = element('span', label(results, row.status), row.status === 'success' ? 'badge' : 'badge warn');
      return [date(row.at), label(kinds, row.kind), masked(row.last4) || '—',
        valid ? money(row.amount_cents) : 'Unavailable', status,
        paid ? button('', 'View receipt', () => receipt(row), 'link') : null];
    });
    const container = byId('history');
    const resultsTable = element('div');
    const count = element('p');
    count.setAttribute('role', 'status');
    const filter = element('input');
    filter.type = 'search';
    filter.id = 'filter';
    filter.maxLength = 80;
    filter.autocomplete = 'off';
    filter.placeholder = 'Date, result, last four digits or invoice ID';
    const caption = element('label', 'Filter payment history');
    caption.htmlFor = filter.id;
    const update = () => {
      const term = filter.value.trim().toLowerCase();
      const selected = rows.filter((cells,i) => {
        const row = data.history[i];
        return [cells[0],cells[1],cells[2],cells[3],cells[4].textContent,
          validId(row.invoice_id) ? row.invoice_id : '',validId(row.receipt_id) ? row.receipt_id : '']
          .some(text => text.toLowerCase().includes(term));
      });
      resultsTable.replaceChildren();
      count.textContent = selected.length + ' of ' + rows.length + ' recent attempts';
      if (term && !selected.length) resultsTable.append(element('p','No matching payments.'));
      else table(resultsTable, 'Payment history', ['Date', 'Attempt', 'Card', 'Amount', 'Result', 'Receipt'], selected);
    };
    if (rows.length) container.append(caption, filter, count);
    container.append(resultsTable);
    filter.addEventListener('input',update);
    update();
    if (staff) {
      const section = element('section', '', 'panel records');
      section.append(element('h2', 'Notification history'));
      table(section, 'Notification history', ['Date', 'Message', 'Status'],
        (data.notices || []).map(item => [date(item.at), label(notices, item.kind), label(delivery, item.status)]));
      byId('details').append(section);
    }
  }

  function render(data) {
    byId('details').replaceChildren(byId('summary').content.cloneNode(true));
    byId('identity').textContent = (staff ? audience + ' · Assigned member' : audience) +
      (data.accelerated === true ? ' · Accelerated TEST · 1 minute per day' : '');
    const failed = data.state === 'grace' || data.state === 'past_due';
    const current = data.state === 'current';
    const card = masked(data.card?.last4);
    const amount = money(data.amount_cents);
    byId('state').textContent = states[data.state];
    byId('state').classList.toggle('warn', !current);
    byId('amount').textContent = amount;
    detail(byId('schedule'), current ? 'Next payment' : 'Due date', date(data.due_at));
    if (!current) {
      detail(byId('schedule'), 'Next retry', failed && data.next_retry_at ? date(data.next_retry_at) : 'None scheduled');
      byId('guidance').classList.add('warn');
    }
    if (current) {
      byId('guidance').textContent = 'No outstanding balance.';
    } else if (data.state === 'grace') {
      byId('guidance').textContent = 'Payment declined. ' + (data.next_retry_at
        ? 'Eligible payments retry 3 and 7 days after the due date. Paid access pauses if the final attempt fails.'
        : data.can_recover && !staff
          ? 'Pay the balance with your updated card to keep paid access.'
          : 'No automatic retry is scheduled. The outstanding balance still needs payment.');
    } else if (data.state === 'past_due') {
      byId('guidance').textContent = 'The final scheduled payment failed. ' +
        (data.can_recover && !staff ? 'Pay the balance with the updated card to resolve the billing hold.'
          : 'A replacement card and successful payment are required to clear the billing hold.');
    } else {
      byId('guidance').textContent = 'Payment needs review. Wait for confirmation before making another payment.';
    }
    if (failed && validId(data.prior_decline)) {
      const allowed = staff ? data.state === 'grace' && data.can_retry === true : data.can_recover === true;
      if (allowed && card && validId(data.invoice_id) && Number.isFinite(Date.parse(data.due_at))) {
        const action = staff ? 'retry' : 'recover';
        byId('collection').append(button(action, (staff ? 'Retry payment · ' : 'Pay balance · ') + amount,
          () => ask(data, action)));
      }
      if (staff && data.can_resend === true) {
        byId('collection').append(button('resend', 'Resend sign-in link', () => ask(data, 'resend'), 'secondary'));
      }
    }
    byId('card').textContent = card || 'No card on file';
    const expiry = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(data.card?.expiry);
    if (card) byId('expiry').textContent = expiry ? 'Expires ' + expiry[2] + ' / ' + expiry[1] : 'Expiry unavailable';
    byId('access').textContent = data.paid_access ? 'Available' : 'Restricted';
    if (!staff) {
      if (data.state !== 'review') {
        byId('method-actions').append(button('replace', card ? 'Replace card' : 'Add card', () => editCard(data)));
      }
      const content = element('div');
      content.id = 'member-resource';
      content.setAttribute('aria-live', 'polite');
      const links = element('div', '', 'actions');
      for (const [id, label] of [
        ['paid', 'Weekly reflection'], ['programs', 'Program library'], ['workouts', 'Workouts'],
        ['habits', 'Habits'], ['nutrition', 'Nutrition'], ['progress', 'Progress']
      ]) links.append(button(id, label, () => accessCheck(id), 'link'));
      byId('access-check').append(links, content);
    }
    history(data);
  }

  byId('credentials').addEventListener('submit', event => {
    event.preventDefault();
    if (bearer) return;
    run(async () => {
      const credentials = {email: byId('email').value.trim(), password: byId('password').value};
      byId('password').value = '';
      const {token} = await post('login', credentials);
      if (!token || typeof token !== 'string') throw new Error('Sign-in failed');
      bearer = token;
      byId('credentials').reset();
      byId('login').hidden = true;
      byId('workspace').hidden = byId('sign-out').hidden = false;
      byId('billing-title').focus();
      message('Loading billing…');
      await refresh();
      message('');
    });
  });
  byId('refresh').addEventListener('click', () => run(refresh));
  byId('sign-out').addEventListener('click', () => signOut());
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    dismiss();
  });
  window.addEventListener('pagehide', () => signOut());
})();
