(() => {
  'use strict';

  const portal = window.RA_PORTAL;
  const section = document.getElementById('coaching-membership-section');
  if (!portal || !section) return;
  const list = document.getElementById('coaching-membership-list');
  const status = document.getElementById('coaching-membership-status');
  const create = document.getElementById('coaching-membership-create');
  const linkBox = document.getElementById('coaching-membership-link');
  const states = {
    pending: 'Awaiting first payment',
    processing: 'Payment processing',
    active: 'Active',
    retry_scheduled: 'Retry scheduled',
    payment_method_required: 'New card required',
    review: 'Payment review required',
    cancelled: 'Cancelled',
  };
  const errors = {
    coaching_market_unavailable: 'Coaching membership is available to U.S. and Canadian clients.',
    coaching_quebec_unavailable: 'Coaching membership is unavailable in Québec.',
    coaching_province_required: 'Add the client’s billing province to the contact record.',
    coaching_email_required: 'Add the client’s billing email to the contact record.',
    coaching_membership_exists: 'This contact already has an open coaching membership.',
    payments_unavailable: 'New coaching memberships are unavailable in this environment.',
    payment_processing: 'Wait for payment reconciliation before changing this membership.',
    invalid_reversal_reason: 'Enter a reason between 3 and 240 characters.',
    reversal_not_available: 'You cannot reverse this payment. Contact the payments administrator for help.',
    sandbox_reversal_unavailable: 'Payment reversals are unavailable in this test environment. Contact the payments administrator for help.',
  };
  const reversalReasons = {
    already_voided: 'The original payment was already voided.',
    already_refunded: 'The original payment was already refunded.',
    not_settled: 'The payment has not settled yet.',
    settled: 'The payment has settled. Use Refund instead.',
  };
  let contact = null;
  let generation = 0;
  let requestNumber = 0;
  let busy = false;
  const provinces = new Map([
    ['AB', 'Alberta'], ['BC', 'British Columbia'], ['MB', 'Manitoba'], ['NB', 'New Brunswick'],
    ['NL', 'Newfoundland and Labrador'], ['NS', 'Nova Scotia'], ['NT', 'Northwest Territories'],
    ['NU', 'Nunavut'], ['ON', 'Ontario'], ['PE', 'Prince Edward Island'], ['QC', 'Québec'],
    ['SK', 'Saskatchewan'], ['YT', 'Yukon'],
  ]);
  const normalize = value => String(value ?? '').normalize('NFD').toUpperCase().replace(/[^A-Z]/g, '');
  const canadian = row => ['CA', 'CANADA'].includes(normalize(row?.country));
  const missingProvince = row => canadian(row) && !row?.state?.trim();
  const isQuebec = row => canadian(row) &&
    ['QC', 'CAQC', 'PQ', 'QUEBEC'].includes(normalize(row?.state));
  const canSaveProvince = () => portal.hasPermission?.('crm.manage') && portal.hasPermission?.('finance.manage');
  const provinceEditor = document.createElement('div');
  const manageButton = document.getElementById('client-billing-manage');
  const planHint = 'Select Monthly Coaching Membership at CAD $99 per month in Manage Billing. Confirm the membership and price before assigning the plan.';
  const canAssign = () => portal.hasPermission?.('finance.view') && portal.hasPermission?.('finance.manage');
  // Only the isolated managed billing build omits the legacy coaching service.
  // A failed list request elsewhere never proves the absence of a subscription.
  const environment = window.RVA_ENV;
  const managedOnly = window.RVA_PUBLIC_CONFIG?.managedBillingOnly === true &&
    environment?.environment === 'staging' && environment.paymentMode === 'synthetic' &&
    Array.isArray(environment.allowedOrigins) && environment.allowedOrigins.includes(location.origin);
  create.textContent = 'Open Manage Billing';
  create.setAttribute('aria-describedby', status.id);
  status.after(provinceEditor);

  function offerProvinceCorrection() {
    status.textContent = 'A Canadian billing province or territory is required before checkout. ' +
      (canSaveProvince() ? 'Save the verified billing address below. Québec is unavailable for checkout.' : 'Ask a staff member with contact and billing permissions to add it.');
    if (!canSaveProvince()) return;
    const row = contact;
    const version = generation;
    const user = portal.currentUserId?.();
    const label = document.createElement('label');
    label.textContent = 'Billing province or territory';
    const select = document.createElement('select');
    select.add(new Option('Choose the verified province or territory', ''));
    for (const [code, name] of provinces) select.add(new Option(name, code));
    label.append(select);
    const save = control('Save province', async () => {
      const region = select.value;
      const current = () => generation === version && contact === row && save.isConnected &&
        user && portal.currentUserId?.() === user && canSaveProvince();
      if (busy || !current() || !missingProvince(row) || !provinces.has(region)) return;
      busy = select.disabled = save.disabled = true;
      status.textContent = 'Saving billing province…';
      try {
        // RLS enforces CRM scope. Never replace another editor's address or assign a default.
        const query = portal.authClient.from('contacts').update({state: region}).eq('id', row.id).eq('country', row.country);
        const unchanged = row.state == null ? query.is('state', null) : query.eq('state', row.state);
        const {data, error} = await unchanged.select('id,state').maybeSingle();
        if (!current()) return;
        if (error || data?.id !== row.id || data?.state !== region) throw Error();
        status.textContent = 'Province saved. Reopening the record for review.';
        await portal.openContact(row.id);
      } catch {
        if (current()) status.textContent = 'Could not verify the province. Reopen the contact and check the saved address before trying again.';
      } finally {
        if (current()) busy = select.disabled = save.disabled = false;
      }
    });
    save.disabled = true;
    select.onchange = () => {
      save.disabled = !provinces.has(select.value);
      status.textContent = select.value === 'QC' ? errors.coaching_quebec_unavailable :
        'Saving updates the contact address only. Checkout is a separate action.';
    };
    provinceEditor.replaceChildren(label, save);
  }

  async function api(action, data) {
    const {data: {session}} = await portal.authClient.auth.getSession();
    if (!session) throw new Error('Sign in again to manage coaching billing.');
    const path = action === 'staff-nmi-reverse' ? action : 'coaching/' + action;
    const response = await fetch('/api/payments/' + path, {
      method: 'POST', cache: 'no-store',
      headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token},
      body: JSON.stringify(data),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(errors[result.error] || 'Coaching billing is unavailable. Check the contact and payment status.');
    return result;
  }

  function clear() {
    generation++;
    contact = null;
    busy = false;
    provinceEditor.replaceChildren();
    section.classList.add('hidden');
    list.replaceChildren();
    linkBox.replaceChildren();
    linkBox.hidden = true;
    status.textContent = '';
  }

  function control(label, onClick) {
    const button = document.createElement('button');
    button.className = 'secondary-button compact-action';
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', () => {
      if (button.isConnected && !busy && portal.hasPermission?.('finance.manage')) onClick();
    });
    return button;
  }

  function render(rows) {
    const manage = portal.hasPermission('finance.manage');
    create.hidden = !canAssign() || rows.some(row => row.status !== 'cancelled');
    list.replaceChildren();
    for (const row of rows) {
      const card = document.createElement('article');
      card.className = 'payment-request-summary';
      const title = document.createElement('strong');
      const currency = new Intl.NumberFormat(undefined, {
        style: 'currency', currency: row.currency, currencyDisplay: 'code',
      });
      title.textContent = (row.provider_mode === 'sandbox' ? 'Sandbox · ' : '') +
        currency.format(row.amount_cents / 100) + ' per month · ' + states[row.status];
      const activity = document.createElement('p');
      const nextDate = row.next_retry_at || (row.status === 'active' ? row.next_charge_at : null);
      const notes = [];
      if (nextDate) notes.push((row.next_retry_at ? 'Next retry ' : 'Next charge ') + portal.formatDate(nextDate, true));
      if (row.failed_payment_count) {
        notes.push(row.failed_payment_count + (row.failed_payment_count === 1 ? ' failed payment' : ' failed payments'));
      }
      activity.textContent = notes.join(' · ');
      const actions = document.createElement('div');
      actions.className = 'payment-request-actions';
      if (manage && !['cancelled', 'processing'].includes(row.status)) {
        actions.append(control('Create replacement link', () => {
          if (window.confirm('Create a new private link? The previous link will expire.')) {
            mutate('staff-link', {membership_id: row.id});
          }
        }));
        actions.append(control('Cancel membership', () => {
          if (window.confirm('Cancel this membership and stop future charges?')) {
            mutate('staff-cancel', {membership_id: row.id});
          }
        }));
      }
      if (manage && row.reversible_attempt_id) {
        for (const purpose of ['refund', 'void']) {
          const label = purpose === 'refund' ? 'Refund latest payment' : 'Void latest payment';
          actions.append(control(label, () => {
            const reason = window.prompt(label + ' for this membership? Enter a reason to continue.');
            if (reason === null) return;
            const length = [...reason.trim()].length;
            if (length < 3 || length > 240) {
              status.textContent = errors.invalid_reversal_reason;
              return;
            }
            mutate('staff-nmi-reverse', {attempt_id: row.reversible_attempt_id, purpose, reason: reason.trim()});
          }));
        }
      }
      card.append(title, activity, actions);
      list.append(card);
    }
  }

  async function load() {
    provinceEditor.replaceChildren();
    const id = contact?.id;
    const version = generation;
    const request = ++requestNumber;
    list.replaceChildren();
    create.disabled = true;
    if (!id || !portal.hasPermission?.('finance.manage')) {
      section.classList.add('hidden');
      linkBox.replaceChildren();
      linkBox.hidden = true;
      return;
    }
    section.classList.remove('hidden');
    status.textContent = 'Loading coaching membership…';
    try {
      if (managedOnly) {
        create.hidden = !canAssign();
      } else {
        const rows = await api('staff-list', {contact_id: id});
        if (version !== generation || request !== requestNumber || !portal.hasPermission?.('finance.manage')) return;
        if (!Array.isArray(rows)) throw Error('Coaching billing could not be verified.');
        render(rows);
      }
      status.textContent = '';
      if (create.hidden) return;
      if (!canadian(contact)) {
        status.textContent = 'New monthly coaching plans require an eligible Canadian membership billed in CAD.';
      } else if (missingProvince(contact)) {
        offerProvinceCorrection();
      } else if (isQuebec(contact)) {
        status.textContent = errors.coaching_quebec_unavailable;
      } else {
        create.disabled = false;
        status.textContent = planHint;
      }
    } catch (error) {
      if (version === generation && request === requestNumber) status.textContent = error.message;
    }
  }

  async function mutate(action, data) {
    if (busy || !contact || !portal.hasPermission?.('finance.manage')) return;
    busy = true;
    const version = generation;
    create.disabled = true;
    status.textContent = 'Updating coaching billing…';
    try {
      const reply = await api(action, {contact_id: contact.id, ...data});
      if (version !== generation) return;
      await load();
      if (version !== generation || !portal.hasPermission?.('finance.manage')) return;
      linkBox.replaceChildren();
      linkBox.hidden = true;
      if (action === 'staff-link' && reply.url) {
        const url = new URL(reply.url, location.origin);
        if (url.origin !== location.origin || url.username || url.password || url.search || url.pathname !== '/pay/coaching/index.html' ||
            !/^#[A-Za-z0-9_-]{43}$/.test(url.hash)) throw new Error('The private membership link is unavailable.');
        const link = document.createElement('a');
        link.href = link.textContent = url.href;
        const caption = document.createElement('p');
        caption.textContent = 'Share this private link with the intended payer.';
        linkBox.append(caption, link);
        linkBox.hidden = false;
      }
      if (action === 'staff-nmi-reverse') {
        status.textContent = reply.status === 'succeeded' ? 'Payment reversal recorded.' :
          (reply.status === 'failed' ? 'The reversal attempt failed in this ledger. ' : 'Payment reversal requires review. ') +
          (reversalReasons[reply.reason_category] ? reversalReasons[reply.reason_category] + ' ' : '') +
          'Confirm the outcome with Finance before retrying.';
      }
    } catch (error) {
      if (version === generation) status.textContent = error.message;
    } finally {
      if (version === generation) busy = false;
    }
  }

  create.addEventListener('click', () => {
    if (busy || create.hidden || create.disabled || !canAssign() || !canadian(contact) ||
        missingProvince(contact) || isQuebec(contact)) return;
    if (!manageButton || manageButton.disabled || document.getElementById('client-billing-section')?.classList.contains('hidden')) {
      status.textContent = 'Verify the primary membership under Subscription & commitment before assigning a plan.';
      return;
    }
    manageButton.click();
    // Let Finance choose from the actual active plans. Never infer a plan from a
    // formatted option label or overwrite the current subscription selection.
    const modal = document.getElementById('client-billing-modal');
    const select = document.getElementById('client-billing-plan');
    if (modal?.getAttribute('aria-hidden') === 'false' && select && !select.disabled && !select.value) {
      document.getElementById('client-billing-form-status').textContent =
        planHint + ' The payer must approve automatic payments at checkout.';
    }
  });
  document.addEventListener('ra:contact-opened', event => {
    clear();
    contact = event.detail.contact;
    load();
  });
  document.addEventListener('ra:permissions-loaded', () => { if (contact) load(); });
  for (const event of ['ra:contact-closed', 'ra:staff-access-reset', 'ra:identity-reset', 'ra:permissions-reset']) {
    document.addEventListener(event, clear);
  }
  portal.authClient.auth.onAuthStateChange?.(event => {
    if (['SIGNED_OUT', 'USER_UPDATED'].includes(event)) clear();
  });
})();
