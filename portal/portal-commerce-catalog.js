(() => {
  'use strict';

  const portal = window.RA_PORTAL;
  const get = name => document.getElementById(`commerce-catalog-${name}`);
  const panel = get('panel');
  const nav = document.querySelector('[data-workspace="plans-items"]')?.closest('.ra-nav-group');
  if (!portal || !panel || !nav || window.RVA_PUBLIC_CONFIG?.commerceCatalogEnabled !== true) return;

  const form = get('editor');
  const fields = get('fields');
  const lists = {plan: get('plans'), item: get('items')};
  const create = [...panel.querySelectorAll('[data-commerce-create]')];
  const retry = get('retry');
  let catalog = null;
  let editing = null;
  let pending = false;
  let request = 0;

  function authorizedSession() {
    const session = portal.captureStaffSession();
    return portal.isStaffSessionCurrent(session) && ['owner', 'admin'].includes(portal.currentStaffRole())
      ? session : null;
  }

  function current(run, session) {
    return run === request && portal.isStaffSessionCurrent(session);
  }

  async function rpc(name, args) {
    const { data, error } = await portal.authClient.rpc(name, args);
    if (error) throw error;
    return data;
  }

  function text(tag, value, className) {
    const node = document.createElement(tag);
    node.textContent = value;
    if (className) node.className = className;
    return node;
  }

  function status(message = '', state = '') {
    const node = get('status');
    node.textContent = message;
    node.className = `form-status ${state}`.trim();
  }

  function price(record) {
    return new Intl.NumberFormat(undefined, {
      style: 'currency', currency: record.currency, currencyDisplay: 'code'
    }).format(record.amount_cents / 100);
  }

  function describe(kind, record) {
    if (kind === 'item') return price(record);
    const money = record.billing_type === 'monthly'
      ? `${price(record)}/month` : `${price(record)} prepaid`;
    const term = record.minimum_term_months;
    return `${money} · ${term} ${term === 1 ? 'month' : 'months'} minimum`;
  }

  function action(label, record, name, handler) {
    const button = text('button', label, 'secondary-button compact');
    button.type = 'button';
    button.setAttribute('aria-label', `${label} ${record.title}`);
    button.dataset.commerceAction = name;
    button.addEventListener('click', () => handler(button));
    return button;
  }

  function render(focusId, focusAction = 'edit') {
    let nextFocus;
    for (const kind of ['plan', 'item']) {
      const list = lists[kind];
      list.replaceChildren();
      if (!catalog) continue;

      const records = catalog[`${kind}s`];
      if (!records.length) list.append(text('li', `No ${kind}s yet.`, 'empty-state'));
      for (const record of records) {
        const row = document.createElement('li');
        row.className = 'commerce-catalog-record';
        row.dataset.recordId = record.id;
        const details = document.createElement('div');
        details.className = 'commerce-catalog-details';
        details.append(
          text('h3', record.title),
          text('p', `${describe(kind, record)} · ${record.active ? 'Active' : 'Inactive'}`),
          text('p', record.description, 'commerce-catalog-description')
        );

        const actions = document.createElement('div');
        actions.className = 'commerce-catalog-actions';
        const edit = action('Edit', record, 'edit', button => openEditor(kind, record, button));
        const toggle = action(record.active ? 'Deactivate' : 'Activate', record, 'toggle', () => {
          void save(kind, { ...record, active: !record.active }, 'toggle');
        });
        actions.append(edit, toggle);
        row.append(details, actions);
        list.append(row);
        if (record.id === focusId) nextFocus = focusAction === 'toggle' ? toggle : edit;
      }
    }
    updateControls();
    nextFocus?.focus();
  }

  function updateControls() {
    const mayChange = Boolean(catalog && !pending && !editing);
    for (const button of [...create, ...panel.querySelectorAll('[data-commerce-action]')]) {
      button.disabled = !mayChange;
    }
    fields.disabled = pending;
    retry.disabled = pending;
  }

  function closeEditor(restoreFocus = false) {
    const previous = editing;
    editing = null;
    form.hidden = true;
    form.reset();
    updateControls();
    if (restoreFocus) previous?.opener.focus();
  }

  function openEditor(kind, record, opener) {
    if (!authorizedSession() || !catalog || pending || editing) return;
    editing = { kind, record, opener };
    form.reset();
    for (const field of form.querySelectorAll('[data-commerce-plan-field]')) field.hidden = kind !== 'plan';
    get('term').required = kind === 'plan';
    get('editor-title').textContent = `${record ? 'Edit' : 'New'} ${kind}`;
    get('save').textContent = record ? 'Save changes' : `Create ${kind}`;
    if (record) {
      get('title').value = record.title;
      get('description').value = record.description;
      get('price').value = (record.amount_cents / 100).toFixed(2);
      get('currency').value = record.currency;
      if (kind === 'plan') {
        get('billing').value = record.billing_type;
        get('term').value = record.minimum_term_months;
      }
    }
    status();
    form.hidden = false;
    updateControls();
    get('title').focus();
  }

  async function load(message = '') {
    const session = authorizedSession();
    if (!session || pending || editing) return;
    const run = ++request;
    pending = true;
    retry.hidden = true;
    status('Loading catalog…');
    updateControls();
    try {
      const data = await rpc('selfserve_catalog_admin');
      if (!current(run, session)) return;
      catalog = data;
      status(message, message ? 'error' : '');
    } catch {
      if (!current(run, session)) return;
      catalog = null;
      retry.hidden = false;
      status('The catalog could not be loaded. Try again.', 'error');
    } finally {
      if (current(run, session)) {
        pending = false;
        render();
      }
    }
  }

  function rpcPayload(kind, record) {
    const common = {
      p_id: record.id,
      p_title: record.title,
      p_description: record.description,
      p_amount_cents: record.amount_cents,
      p_currency: record.currency,
      p_active: record.active,
      p_revision: record.revision
    };
    return kind === 'plan' ? {
      ...common,
      p_billing_type: record.billing_type,
      p_minimum_term_months: record.minimum_term_months
    } : common;
  }

  async function save(kind, record, triggeredBy) {
    const session = authorizedSession();
    if (!session || !catalog || pending) return;
    const run = ++request;
    pending = true;
    status('Saving…');
    updateControls();
    try {
      const saved = await rpc(`save_selfserve_catalog_${kind}`, rpcPayload(kind, record));
      if (!current(run, session)) return;
      const records = catalog[`${kind}s`];
      const index = records.findIndex(value => value.id === saved.id);
      if (index < 0) records.push(saved);
      else records[index] = saved;
      pending = false;
      closeEditor();
      const outcome = triggeredBy === 'toggle' ? (saved.active ? 'Activated' : 'Deactivated') : 'Saved';
      status(`${outcome} ${saved.title}.`, 'success');
      render(saved.id, triggeredBy);
      document.dispatchEvent(new CustomEvent('ra:commerce-catalog-saved', {detail: {kind}}));
    } catch (error) {
      if (!current(run, session)) return;
      const conflict = error?.code === '40001';
      const createUnconfirmed = !record.id && (!error?.code || error.code.startsWith('PGRST'));
      if (conflict || createUnconfirmed) {
        closeEditor();
        pending = false;
        void load(conflict
          ? 'Another administrator updated this record. Review the latest values and try again.'
          : `The save result is unconfirmed. Check whether ${record.title} already appears before creating it again.`);
        return;
      }
      status(error?.code === '22023' ? error.message : `The ${kind} could not be saved. Try again.`, 'error');
    } finally {
      if (current(run, session)) {
        pending = false;
        updateControls();
      }
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!editing || !form.reportValidity()) return;
    const { kind, record } = editing;
    const title = get('title').value.trim();
    const description = get('description').value.trim();
    const enteredPrice = get('price').value.trim();
    const [dollars, fraction = ''] = enteredPrice.split('.');
    const amount = Number(dollars) * 100 + Number(fraction.padEnd(2, '0'));
    if (!title || !description) {
      status('Enter a title and description.', 'error');
      (title ? get('description') : get('title')).focus();
      return;
    }
    if (!/^(?:\d{1,6}(?:\.\d{1,2})?|\.\d{1,2})$/.test(enteredPrice) || amount < 1 || amount > 10000000) {
      status('Enter a price between 0.01 and 100,000.00, with up to two decimal places.', 'error');
      get('price').focus();
      return;
    }
    void save(kind, {
      id: record?.id ?? null,
      revision: record?.revision ?? null,
      active: record?.active ?? true,
      title,
      description,
      amount_cents: amount,
      currency: get('currency').value,
      billing_type: get('billing').value,
      minimum_term_months: get('term').valueAsNumber
    }, 'edit');
  });

  function cancelEditor() {
    if (pending) return;
    status();
    closeEditor(true);
  }

  get('cancel').addEventListener('click', cancelEditor);
  form.addEventListener('keydown', event => {
    if (event.key === 'Escape') cancelEditor();
  });
  for (const button of create) {
    button.addEventListener('click', () => openEditor(button.dataset.commerceCreate, null, button));
  }
  retry.addEventListener('click', () => void load());

  function clear() {
    request++;
    pending = false;
    catalog = null;
    closeEditor();
    render();
    status();
    retry.hidden = true;
    panel.hidden = true;
    panel.classList.add('permission-hidden');
    nav.classList.add('permission-hidden');
  }

  function activate() {
    if (!authorizedSession()) {
      clear();
      if (portal.captureStaffSession() && document.body.dataset.raWorkspace === 'plans-items') {
        document.querySelector('[data-workspace="dashboard"]')?.click();
      }
      return;
    }
    panel.hidden = false;
    panel.classList.remove('permission-hidden');
    nav.classList.remove('permission-hidden');
    if (document.body.dataset.raWorkspace === 'plans-items') void load();
  }

  document.addEventListener('ra:workspace-changed', event => {
    if (event.detail.workspace === 'plans-items') activate();
  });
  document.addEventListener('ra:staff-session-ready', activate);
  document.addEventListener('ra:staff-access-refreshed', activate);
  document.addEventListener('ra:staff-access-reset', clear);
  document.addEventListener('ra:staff-access-refreshing', clear);
  document.addEventListener('ra:staff-access-unavailable', clear);
  activate();
})();
