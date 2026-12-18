(() => {
  'use strict';
  const portal = window.RA_PORTAL;
  const el = id => document.getElementById('gift-' + id);
  const panel = el('cards-panel');
  const preview = /^https:\/\/(?:deploy-preview-[1-9]\d*|[0-9a-f]{24})--revitalizedacademy\.netlify\.app$/.test(location.origin);
  if (!portal || !panel || window.RVA_ENV?.environment === 'production' ||
      !((preview && window.RVA_ENV?.giftCheckoutPreview === true) || ['localhost', '127.0.0.1'].includes(location.hostname))) return;

  const tasks = portal.createAuthenticatedTaskGuard();
  const money = (cents, currency) => new Intl.NumberFormat(undefined, {
    style: 'currency', currency, currencyDisplay: 'code',
  }).format(cents / 100);
  const date = value => portal.formatDate(value, true);
  const labels = {
    active: 'Active', voided: 'Voided', fully_redeemed: 'Fully redeemed',
    issue_purchase: 'Purchased', issue_manual: 'Issued by staff', redeem: 'Redeemed', adjust: 'Adjustment', void: 'Voided',
  };
  const errors = {
    invalid_amount: 'Enter an amount between $10 and $1,000 with up to two decimal places.',
    invalid_request: 'Check the fields and try again.',
    currency_not_supported: 'Select USD or CAD.',
    sandbox_recipient_not_allowed: 'Only approved TEST recipients can receive gift cards.',
    gift_card_in_use: 'A payment is in progress. Check the card again once it settles.',
    gift_card_invalid: 'This card is no longer available. Check the list for its latest status.',
    gift_card_reason_required: 'Enter a reason for the staff ledger.',
    gift_card_duplicate_issue: 'This request was already processed. Search for the recipient before issuing another card.',
    gift_card_forbidden: 'Gift cards require active staff access and billing permissions.',
    gift_email_unavailable: 'TEST email is unavailable. No changes were made.',
    invalid_session: 'Sign in again to continue.',
  };
  const search = el('search');
  const issue = el('issue');
  const voidForm = el('void');
  const status = el('status');
  const results = el('results');
  const pages = el('pages');
  const nav = node('button', 'Gift cards', 'office-nav-item');
  nav.type = 'button';
  nav.dataset.workspace = 'billing';
  nav.dataset.target = '#gift-cards-panel';

  let viewedCard = null;
  let requestId = null;
  let filters = {offset: 0};
  let pending = false;
  let denied = false;

  function node(tag, text, className) {
    const item = document.createElement(tag);
    if (text != null) item.textContent = text;
    if (className) item.className = className;
    return item;
  }
  function button(label, onClick) {
    const item = node('button', label, 'secondary-button compact');
    item.type = 'button';
    item.addEventListener('click', onClick);
    return item;
  }
  function allowed() {
    return !denied && portal.captureStaffSession() && ['owner', 'admin', 'financial'].includes(portal.currentStaffRole()) &&
      portal.hasPermission?.('finance.view') && portal.hasPermission('finance.manage');
  }
  function busy(value) {
    pending = value;
    panel.setAttribute('aria-busy', String(value));
    panel.querySelectorAll('input, button, textarea, select').forEach(control => { control.disabled = value; });
  }
  function message(text = '', problem = false) {
    status.textContent = text;
    status.classList.toggle('gift-error', problem);
  }
  function clearDetail() {
    viewedCard = null;
    el('summary').replaceChildren();
    el('ledger').replaceChildren();
    voidForm.reset();
    el('controls').hidden = true;
  }
  function reset() {
    tasks.cancel();
    panel.hidden = true;
    view('directory', 'Gift cards', false);
    busy(false);
    message();
    search.reset();
    issue.reset();
    requestId = null;
    filters = {offset: 0};
    clearDetail();
    results.replaceChildren();
    pages.replaceChildren();
  }
  function view(name, title, focus = true) {
    for (const id of ['directory', 'issue', 'detail']) el(id).hidden = name !== id;
    el('actions').hidden = name !== 'directory';
    el('back').hidden = name === 'directory';
    const heading = el('cards-title');
    heading.textContent = title;
    if (focus) heading.focus();
  }
  async function run(action, body, render) {
    if (pending || panel.hidden || !allowed()) return;
    const task = tasks.begin();
    const current = () => tasks.current(task) && allowed();
    if (!current()) return;
    busy(true);
    message('Working…');
    try {
      const {data, error} = await portal.authClient.auth.getSession();
      if (!current()) return;
      if (error || !data?.session?.access_token || data.session.user?.id !== task.session.userId) {
        throw Error('invalid_session');
      }
      const response = await fetch('/api/gift-cards/staff-' + action, {
        method: 'POST', cache: 'no-store', redirect: 'error',
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + data.session.access_token},
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!current()) return;
      if (!response.ok) throw Error(result.error);
      message();
      render(result);
    } catch (error) {
      if (!current()) return;
      if (['invalid_session', 'gift_card_forbidden', 'verified_sign_in_required'].includes(error.message)) {
        reset();
        nav.remove();
        denied = true;
        return;
      }
      if (action === 'resend' && error.message === 'gift_card_changed') {
        clearDetail();
        message('This card has changed. Refresh its ledger before resending. ', true);
        status.append(button('Refresh ledger', () => run('detail', {id: body.id}, showDetail)));
        return;
      }
      const fallback = ['list', 'detail'].includes(action) ? 'Gift cards could not be loaded. Try again.' :
        'The result is unknown. Check the card list before trying again.';
      message(Object.hasOwn(errors, error.message) ? errors[error.message] : fallback, true);
    } finally {
      if (tasks.current(task)) busy(false);
    }
  }
  function pair(label, value, detail) {
    const item = node('div', null, 'gift-field');
    item.append(node('span', label), node('strong', value || '—'));
    if (detail) item.append(node('small', detail));
    return item;
  }
  function loadList(focus = false) {
    if (pending) return;
    clearDetail();
    results.replaceChildren();
    pages.replaceChildren();
    view('directory', 'Gift cards', focus);
    run('list', filters, ({cards, total}) => {
      if (!cards.length) results.append(node('p', 'No matching gift cards.', 'empty-state'));
      for (const card of cards) {
        const row = node('article', null, 'gift-row');
        const open = button('View ledger', () => run('detail', {id: card.id}, showDetail));
        open.setAttribute('aria-label', 'View ledger for card ending in ' + card.code_last4);
        row.append(pair('Ending in', card.code_last4, labels[card.status]),
          pair('Recipient', card.recipient_name, card.recipient_email),
          pair('Buyer', card.source === 'manual' ? 'Staff issue' : card.purchaser_name, card.purchaser_email),
          pair('Balance', money(card.balance_cents, card.currency), date(card.created_at)), open);
        results.append(row);
      }
      const page = offset => { filters.offset = offset; loadList(true); };
      if (filters.offset > 0) pages.append(button('Previous', () => page(Math.max(0, filters.offset - 50))));
      if (total > 0) pages.append(node('span', (filters.offset + 1) + '–' + (filters.offset + cards.length) + ' of ' + total));
      if (filters.offset + cards.length < total) pages.append(button('Next', () => page(filters.offset + cards.length)));
    });
  }
  function showDetail({card, ledger}) {
    clearDetail();
    viewedCard = card;
    view('detail', 'Gift card ending in ' + card.code_last4);
    el('summary').append(
      pair('Balance', money(card.balance_cents, card.currency), labels[card.status]),
      pair('Original value', money(card.initial_amount_cents, card.currency), date(card.created_at)),
      pair('Recipient', card.recipient_name, card.recipient_email),
      pair('Buyer', card.source === 'manual' ? 'Staff issue' : card.purchaser_name, card.purchaser_email),
    );
    if (card.recipient_message) el('summary').append(pair('Message', card.recipient_message));
    el('controls').hidden = card.status !== 'active';
    for (const entry of ledger) {
      const row = node('li', null, 'gift-entry');
      const reference = [entry.reference_type, entry.reference_id].filter(Boolean).join(' · ');
      row.append(pair(labels[entry.entry_type], money(entry.amount_cents, card.currency), date(entry.created_at)),
        pair('Balance after', money(entry.balance_after_cents, card.currency)),
        pair('Actor', entry.actor, reference));
      if (entry.note) row.append(pair('Note', entry.note));
      el('ledger').append(row);
    }
  }
  function changed(action, result) {
    requestId = null;
    issue.reset();
    clearDetail();
    results.replaceChildren();
    pages.replaceChildren();
    view('directory', 'Gift cards');
    const {card, delivered} = result;
    const label = {issue: 'Issued', resend: 'Replaced the code for', void: 'Voided'}[action];
    let text = label + ' card ending in ' + card.code_last4 + '.';
    if (action !== 'void') text += delivered ? ' Email accepted for delivery.' :
      ' Delivery is unconfirmed. Open the ledger to resend the email.';
    message(text, action !== 'void' && !delivered);
    results.append(button('View updated ledger', () => run('detail', {id: card.id}, showDetail)),
      button('Show all cards', () => { search.reset(); filters = {offset: 0}; loadList(); }));
  }

  search.addEventListener('submit', event => {
    event.preventDefault();
    filters = {search: search.elements.search.value.trim(), status: search.elements.status.value, offset: 0};
    loadList();
  });
  el('new').addEventListener('click', () => {
    if (!allowed() || pending || panel.hidden) return;
    issue.reset();
    requestId = crypto.randomUUID();
    message();
    view('issue', 'Issue a gift card');
  });
  el('back').addEventListener('click', () => {
    issue.reset();
    requestId = null;
    loadList(true);
  });
  issue.addEventListener('submit', event => {
    event.preventDefault();
    const fields = issue.elements;
    if (!requestId || issue.hidden) return;
    const reason = fields.reason.value.trim();
    if (!reason) return message(errors.gift_card_reason_required, true);
    const [whole, fraction = ''] = fields.amount.value.split('.');
    if (!/^\d+(?:\.\d{1,2})?$/.test(fields.amount.value)) return message(errors.invalid_amount, true);
    run('issue', {
      request_id: requestId, reason, amount_cents: Number(whole) * 100 + Number(fraction.padEnd(2, '0')),
      currency: fields.currency.value, recipient_name: fields.recipient_name.value.trim(),
      recipient_email: fields.recipient_email.value.trim(), recipient_message: fields.recipient_message.value.trim(),
    }, result => changed('issue', result));
  });
  el('resend').addEventListener('click', () => {
    if (viewedCard?.status !== 'active' || pending ||
        !window.confirm('Email a new code to ' + viewedCard.recipient_email + '? The previous code will stop working.')) return;
    run('resend', {id: viewedCard.id, expected_updated_at: viewedCard.updated_at}, result => changed('resend', result));
  });
  voidForm.addEventListener('submit', event => {
    event.preventDefault();
    if (viewedCard?.status !== 'active' || pending) return;
    const reason = voidForm.elements.reason.value.trim();
    if (!reason) return message(errors.gift_card_reason_required, true);
    if (!window.confirm('Void this card and remove its remaining balance of ' +
      money(viewedCard.balance_cents, viewedCard.currency) + '? This cannot be undone.')) return;
    run('void', {id: viewedCard.id, reason}, result => changed('void', result));
  });

  function sync() {
    if (!allowed()) { nav.remove(); reset(); return; }
    if (!nav.isConnected) document.querySelector('.ra-subnav [data-target="#billing-operations-panel"]')?.after(nav);
    if (document.body.dataset.raWorkspace !== 'billing') { reset(); return; }
    if (!panel.hidden) return;
    panel.hidden = false;
    loadList();
  }
  document.addEventListener('ra:workspace-changed', sync);
  document.addEventListener('ra:permissions-loaded', sync);
  for (const event of ['ra:staff-access-reset', 'ra:staff-access-refreshing', 'ra:staff-access-unavailable']) {
    document.addEventListener(event, () => { if (event === 'ra:staff-access-reset') denied = false; nav.remove(); reset(); });
  }
  sync();
})();
