(() => {
  'use strict';

  const portal = window.RA_PORTAL;
  const view = window.RVAClientDashboardView;
  if (!portal || !view) return;

  const el = id => document.getElementById(id);
  const shortcuts = el('coach-record-actions');
  const panel = el('coach-programming-panel');
  const modal = el('coaching-modal');
  const home = document.createElement('div');
  home.id = 'coach-client-home';
  const shadow = home.attachShadow({ mode: 'open' });
  let scope = null;
  let selection = null;
  let activeAction;
  let opener = null;
  let templatePromise;

  // Clone only passive, public member-home markup. All client data comes from
  // the coach-scoped RPC. The member shell, sessions and edit forms never run here.
  async function loadTemplate() {
    if (!templatePromise) {
      templatePromise = fetch('/member/app/index.html', { credentials: 'omit' })
        .then(async response => {
          if (!response.ok) throw Error('Member layout unavailable');
          const source = new DOMParser().parseFromString(await response.text(), 'text/html');
          const dashboard = source.querySelector('main.dashboard');
          if (!dashboard?.querySelector('#dashboard-journey')) throw Error('Member layout unavailable');
          const fragment = document.createDocumentFragment();
          for (const path of ['client-home.css', 'health-mission.css', 'member-intake.css']) {
            const link = source.querySelector('link[href^="/member/app/' + path + '"]');
            if (link) fragment.append(document.importNode(link, true));
          }
          const style = document.createElement('link');
          style.rel = 'stylesheet';
          style.href = '/portal/portal-coach-workspace.css?v=1';
          fragment.append(style);
          const body = document.createElement('article');
          body.className = 'dashboard';
          body.setAttribute('aria-label', 'Member dashboard');
          for (const id of ['dashboard-greeting', 'member-intake', 'dashboard-overview', 'health-mission', 'dashboard-journey']) {
            let section = dashboard.querySelector('#' + id);
            if (id === 'dashboard-greeting') section = section?.closest('.greeting');
            if (section) body.append(document.importNode(section, true));
          }
          body.querySelectorAll('script,button,input,textarea,select,form').forEach(node => node.remove());
          fragment.append(body);
          return fragment;
        }).catch(error => {
          templatePromise = null;
          throw error;
        });
    }
    return templatePromise;
  }

  function current(record) {
    return record && record === scope && !record.controller.signal.aborted &&
      !el('contact-content').classList.contains('hidden') && portal.isStaffSessionCurrent(record.session);
  }

  function canUse(action) {
    if (!portal.hasPermission) return false;
    switch (action) {
      case 'message': return portal.hasPermission('messaging.manage');
      case 'meals': return portal.hasPermission('coaching.manage') || portal.hasPermission('health.progress.manage');
      case 'upload':
      case 'habits':
      case 'workouts': return portal.hasPermission('coaching.manage');
      default: return false;
    }
  }

  function refreshShortcuts(record) {
    if (!current(record)) return;
    const buttons = [...document.querySelectorAll('[data-coach-action]')];
    for (const button of buttons) button.disabled = !canUse(button.dataset.coachAction);
    shortcuts.hidden = !buttons.some(button => !button.disabled);
    shortcuts.dataset.contactId = record.id;
    el('contact-content').classList.toggle('coach-record-active', !shortcuts.hidden || record.authorized);
    if (activeAction && !canUse(record.action)) stopAction();
  }

  function stopAction() {
    if (activeAction) activeAction.abort();
    activeAction = null;
    panel.replaceChildren();
  }

  function status(message, inModal = !modal.classList.contains('hidden')) {
    el(inModal ? 'coach-modal-action-status' : 'coach-record-action-status').textContent = message;
  }

  function selectProgram(action) {
    const record = scope;
    if (!current(record) || !canUse(action)) return;
    record.action = action;
    stopAction();
    activeAction = new AbortController();
    document.querySelectorAll('.coach-programming [aria-pressed]').forEach(button =>
      button.setAttribute('aria-pressed', String(button.dataset.coachAction === action)));
    status('', true);
    document.dispatchEvent(new CustomEvent('ra:coach-programming-open', { detail: {
      action, contactId: record.id, contact: record.contact, panel, signal: activeAction.signal
    } }));
  }

  function openProgrammingOnly(record, action) {
    // The independent legacy goals/session queries can be unavailable even when
    // this coach is authorized to program for the client.
    el('coach-other-tools').hidden = true;
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden', 'false');
    document.dispatchEvent(new CustomEvent('ra:coaching-opened', { detail: { contactId: record.id, action } }));
  }

  async function activate(button) {
    const record = scope;
    if (!current(record)) return;
    const action = button.dataset.coachAction;
    if (!canUse(action)) return;
    const inModal = Boolean(button.closest('#coaching-modal'));
    status('', inModal);
    if (action === 'upload' || action === 'message') {
      const message = action === 'upload' ? 'Uploads are unavailable for this client.' : 'A coaching conversation is unavailable for this client.';
      try {
        const opened = action === 'upload'
          ? portal.openCoachingUpload?.(record.id) : await portal.openCoachingMessage?.(record.id);
        if (!opened && current(record)) status(message, inModal);
      } catch {
        if (current(record)) status(message, inModal);
      }
      return;
    }
    if (!['habits', 'meals', 'workouts'].includes(action)) return;
    if (inModal) selectProgram(action);
    else {
      opener = button;
      if (!portal.openCoachingManager(record.id, action)) openProgrammingOnly(record, action);
    }
  }

  function renderIntake(intake) {
    const labels = { age: 'Age', height: 'Height', weight: 'Weight', blood_pressure: 'Blood pressure', resting_pulse: 'Resting pulse', wearable: 'Wearable device', progress_before: 'Before progress photo', progress_after: 'After progress photo', goals: 'Goals' };
    const statuses = { pending: 'Pending', skipped: 'Skipped', completed: 'Saved' };
    const list = shadow.getElementById('member-intake-items');
    const entries = Object.keys(labels).filter(key => statuses[intake?.[key]]).map(key => [key, intake[key]]);
    list.replaceChildren(...entries.map(([key, value]) => {
      const row = document.createElement('li');
      const name = document.createElement('strong');
      name.textContent = labels[key];
      const state = document.createElement('span');
      state.textContent = statuses[value];
      row.append(name, state);
      return row;
    }));
    shadow.getElementById('member-intake').hidden = !entries.length;
    shadow.getElementById('member-intake-details').hidden = !entries.length;
  }

  async function loadDashboard(record) {
    const revision = ++record.revision;
    const valid = () => current(record) && revision === record.revision;
    let result;
    try {
      result = await portal.authClient.rpc('get_coach_client_dashboard', { p_contact_id: record.id, p_date: view.localDate() });
    } catch {
      result = { error: true };
    }
    if (!valid()) return;
    if (result.error || !result.data) {
      record.authorized = false;
      refreshShortcuts(record);
      home.remove();
      shadow.replaceChildren();
      el('coach-record-home').hidden = true;
      if (!modal.classList.contains('hidden')) el('coach-modal-home').textContent = 'Member dashboard unavailable.';
      return;
    }
    record.authorized = true;
    if (!el('client-coaching-section').classList.contains('hidden')) el('coach-other-tools').hidden = false;
    refreshShortcuts(record);
    el('coach-record-home').hidden = false;
    (modal.classList.contains('hidden') ? el('coach-record-home') : el('coach-modal-home')).replaceChildren(home);
    try {
      const template = await loadTemplate();
      if (!valid()) return;
      if (!shadow.querySelector('.dashboard')) shadow.replaceChildren(template.cloneNode(true));
      view.render(shadow, result.data);
      renderIntake(result.data.intake);
      const mission = window.RVAHealthMission.connect(null, {root: shadow, readOnly: true});
      mission.show(result.data.health_mission ?? null);
    } catch {
      if (valid()) shadow.replaceChildren(document.createTextNode('Member dashboard could not be loaded.'));
    }
    if (valid() && !activeAction && !modal.classList.contains('hidden')) selectProgram(record.action || 'habits');
  }

  function reset() {
    scope?.controller.abort();
    scope = null;
    opener = null;
    stopAction();
    shortcuts.hidden = true;
    delete shortcuts.dataset.contactId;
    home.remove();
    shadow.replaceChildren();
    el('contact-content').classList.remove('coach-record-active');
    el('coach-record-home').hidden = true;
    el('coach-record-action-status').textContent = '';
    el('coach-modal-action-status').textContent = '';
  }

  function bind(detail) {
    reset();
    if (!detail?.contactId || detail.contact?.id !== detail.contactId) return;
    const session = portal.captureStaffSession();
    if (!portal.isStaffSessionCurrent(session)) return;
    scope = { id: detail.contactId, contact: detail.contact, session, controller: new AbortController(), revision: 0, authorized: false };
    refreshShortcuts(scope);
    void loadDashboard(scope);
  }

  for (const button of document.querySelectorAll('[data-coach-action]')) {
    if (button.closest('#coaching-modal') && ['habits','meals','workouts'].includes(button.dataset.coachAction)) button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => void activate(button));
  }
  function leaveContact() {
    selection = null;
    reset();
    if (!modal.classList.contains('hidden')) {
      modal.classList.add('hidden');
      modal.setAttribute('aria-hidden', 'true');
      document.dispatchEvent(new Event('ra:coaching-closed'));
    }
  }
  document.addEventListener('ra:contact-opened', event => {
    selection = event.detail;
    bind(selection);
  });
  document.addEventListener('ra:permissions-loaded', () => refreshShortcuts(scope));
  document.addEventListener('ra:contact-closed', leaveContact);
  document.addEventListener('ra:staff-access-reset', leaveContact);
  document.addEventListener('ra:staff-access-refreshing', reset);
  document.addEventListener('ra:staff-access-unavailable', reset);
  document.addEventListener('ra:staff-access-refreshed', () => {
    if (selection && !el('contact-content').classList.contains('hidden')) bind(selection);
  });
  new MutationObserver(() => {
    if (scope && el('contact-content').classList.contains('hidden')) leaveContact();
  }).observe(el('contact-content'), { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('ra:coaching-opened', event => {
    if (!current(scope) || scope.id !== event.detail.contactId) return;
    el('coaching-title').textContent = portal.personName(scope.contact);
    if (!opener && document.activeElement && !modal.contains(document.activeElement)) opener = document.activeElement;
    scope.action = event.detail.action || 'habits';
    if (scope.authorized) el('coach-modal-home').replaceChildren(home);
    else el('coach-modal-home').textContent = 'Member dashboard unavailable.';
    selectProgram(scope.action);
    const selected = modal.querySelector('[data-coach-action="' + scope.action + '"]:not(:disabled)');
    (selected || modal.querySelector('.coaching-close')).focus();
  });
  document.addEventListener('ra:coaching-closed', () => {
    stopAction();
    if (current(scope) && scope.authorized) el('coach-record-home').append(home);
    el('coach-other-tools').open = false;
    el('coach-other-tools').hidden = false;
    if (current(scope) && opener?.isConnected) opener.focus();
    opener = null;
  });
  modal.addEventListener('keydown', event => {
    if (event.key !== 'Tab' || modal.classList.contains('hidden')) return;
    const focusable = [...modal.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary,a[href]')]
      .filter(node => node.getClientRects().length && !node.closest('[hidden],.hidden'));
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (first && event.shiftKey && document.activeElement === first) {
      event.preventDefault(); last.focus();
    } else if (last && !event.shiftKey && document.activeElement === last) {
      event.preventDefault(); first.focus();
    }
  });
  document.addEventListener('ra:coaching-data-ready', event => {
    if (current(scope) && scope.id === event.detail.contactId) el('coach-other-tools').hidden = false;
  });
  document.addEventListener('ra:coach-programming-saved', event => {
    if (current(scope) && scope.id === event.detail.contactId) void loadDashboard(scope);
  });
})();
