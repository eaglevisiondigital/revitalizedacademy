import { createOffice, escapeHtml as e } from './app.mjs';
import { drawReferralQR } from './referral-qr.mjs';
import { icon } from './icons.mjs';
import { createLiveAffiliateOperations } from './operations-adapter.mjs';
import { DESTINATIONS, PRIORITIES, STAGES } from './live-operations.mjs';

const descriptions = {
  dashboard: 'Manage your own contacts and follow-up tasks.',
  'share-center': 'Create a personal link to one of the approved public pages.',
  referrals: 'Manage your own contact information, follow-up stage and notes.',
  'health-hope-live': 'Share Health & Hope Live using your personal link.',
  campaigns: 'Approved campaign materials will appear when available.',
  'qr-link-tools': 'Find your personal links for approved public pages.',
  'payouts-credits': 'Payouts and credits are unavailable.',
  'content-library': 'Preview and download approved graphics. Pair a graphic with your personal link from Share Center.',
  reports: 'Advocate reporting is unavailable.',
  'profile-settings': 'View your personal referral code.'
};

const contactFields = {
  first_name: ['First name', 'text', 100],
  last_name: ['Last name', 'text', 100],
  email: ['Email', 'email', 254],
  phone: ['Phone', 'tel', 32]
};
const taskStates = { open: 'Open', completed: 'Completed', cancelled: 'Cancelled' };
const panel = (title, body, symbol) => `<section class="panel"><h2>${symbol ? icon(symbol, 'affiliate-panel-icon') : ''}${e(title)}</h2>${body}</section>`;
const action = (label, name, value = '') => `<button type="button" class="button subtle" data-affiliate-action="${e(name)}" data-value="${e(value)}">${e(label)}</button>`;
const pageLink = (label, page, symbol) => `<a class="button" href="#${e(page)}" data-action="navigate" data-page="${e(page)}">${icon(symbol)}${e(label)}</a>`;
const field = (label, name, value, { type = 'text', max, required = false } = {}) =>
  `<label class="field">${e(label)}<input name="${e(name)}" type="${e(type)}" value="${e(value)}"${max ? ` maxlength="${max}"` : ''}${required ? ' required' : ''}></label>`;
const select = (label, name, values, value, prompt = '') =>
  `<label class="field">${e(label)}<select name="${e(name)}" required>${prompt ? `<option value="">${e(prompt)}</option>` : ''}${Object.entries(values).map(([key, name]) =>
    `<option value="${e(key)}"${key === value ? ' selected' : ''}>${e(name)}</option>`).join('')}</select></label>`;
const form = (name, label, fields, id = '') =>
  `<form data-affiliate-form="${e(name)}" data-id="${e(id)}" autocomplete="off"><div class="affiliate-forms">${fields}</div><button class="button primary" type="submit">${e(label)}</button></form>`;
const contactName = row => [row.first_name, row.last_name].filter(Boolean).join(' ') || 'Contact';

function localDateInput(raw) {
  if (!raw || !Number.isFinite(Date.parse(raw))) return '';
  const date = new Date(raw);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function dueInstant(value) {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || localDateInput(date.toISOString()) !== value) {
    throw Object.assign(new Error('invalid_due_time'), { code: 'invalid_due_time' });
  }
  return date.toISOString();
}

function dateLabel(raw) {
  return raw && Number.isFinite(Date.parse(raw))
    ? new Date(raw).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    : 'No due date';
}

export function connectLiveAffiliateOffice({ doc, win, host, getSession, onAccessLost, onSignOut, ownerOfficeSetup, dashboardControls, personalLinksEnabled = true, fetchImpl }) {
  const requestVersion = { contacts: 0, tasks: 0, contact: 0 };
  const filters = {
    tasks: { query: '', status: 'all', offset: 0 },
    contacts: { query: '', status: 'all', offset: 0 }
  };
  const state = {
    contacts: [], tasks: [], notes: [], contact: null, taskId: null, links: new Map(),
    nextContacts: null, contactPages: 1, nextTasks: null, nextNotes: null, page: '', status: '', busy: false
  };
  let displayName, disposed = false, office, code, stylesheet, timer, validation, setupAgreement, openingContactId;
  const api = createLiveAffiliateOperations({
    getSession, fetchImpl: fetchImpl || win.fetch.bind(win), makeKey: () => win.crypto.randomUUID(),
    onAccessLost: reason => {
      if (disposed) return;
      dispose();
      onAccessLost?.(reason);
    }
  });

  function dispose() {
    if (disposed) return;
    disposed = true;
    win.clearInterval(timer);
    doc.removeEventListener('visibilitychange', revalidate);
    host.removeEventListener('click', clicked);
    host.removeEventListener('input', filterList);
    host.removeEventListener('submit', submitted);
    if (office) office.destroy();
    else host.replaceChildren();
    stylesheet?.remove();
    state.contacts = [];
    state.tasks = [];
    state.notes = [];
    state.contact = null;
    state.taskId = null;
    state.nextContacts = null;
    state.nextTasks = null;
    state.nextNotes = null;
    state.page = '';
    state.links.clear();
    state.status = '';
    setupAgreement = null;
    code = null;
    api.dispose();
  }

  function actionRow(body) { return `<div class="affiliate-action-row">${body}</div>`; }

  function contactForm(contact) {
    const fields = Object.entries(contactFields).map(([name, [label, type, max]]) =>
      field(label, name, contact?.[name], { type, max, required: name === 'first_name' || name === 'last_name' })).join('');
    return form(contact ? 'update-contact' : 'create-contact', contact ? 'Save contact' : 'Add contact', fields, contact?.id);
  }

  function contactList() {
    return listRows('contacts');
  }

  function contactsPanel() {
    return panel('My contacts', action('Refresh', 'refresh-contacts') +
      '<span role="status" data-contacts-status></span>' + widget('contacts'), 'referrals');
  }

  function widget(kind) {
    const filter = filters[kind], task = kind === 'tasks';
    const choices = task ? { all: 'All tasks', overdue: 'Overdue', ...taskStates } : { all: 'All stages', ...STAGES };
    return `<div class="affiliate-forms" data-office-list="${kind}">
      ${field(task ? 'Search tasks' : 'Search contacts', 'query', filter.query, {type: 'search', max: 180})}
      ${select(task ? 'Task status' : 'Follow-up stage', 'status', choices, filter.status)}
      </div><div data-office-results="${kind}"${task ? '' : ' data-contact-list'}>${listRows(kind)}</div>`;
  }

  function listRows(kind) {
    const filter = filters[kind], task = kind === 'tasks';
    const names = new Map(state.contacts.map(row => [row.id, contactName(row)]));
    const query = filter.query.trim().toLowerCase();
    const rows = state[kind].filter(row => {
      const values = task ? [row.title, names.get(row.contact_id)] : [contactName(row), row.email, row.phone];
      if (!values.join(' ').toLowerCase().includes(query)) return false;
      if (filter.status === 'overdue') return row.status === 'open' && Date.parse(row.due_at) < Date.now();
      return filter.status === 'all' || filter.status === (task ? row.status : row.follow_up_status);
    });
    const size = 5;
    const more = task ? state.nextTasks : state.nextContacts;
    filter.offset = Math.min(filter.offset, Math.max(0, Math.ceil(rows.length / size) - 1) * size);
    const start = filter.offset, end = Math.min(rows.length, start + size);
    const items = rows.slice(start, end).map(row => {
      if (!task) return `<li><div><strong>${e(contactName(row))}</strong><div>${e(STAGES[row.follow_up_status] || 'Stage unavailable')}${row.next_follow_up_at ? ` · Follow up ${e(dateLabel(row.next_follow_up_at))}` : ''}</div></div>${action('Open contact', 'open-contact', row.id)}</li>`;
      const contact = row.contact_id ? action(names.get(row.contact_id) || 'Open contact', 'open-contact', row.contact_id) : '';
      const toggle = row.status === 'open' ? action('Complete', 'complete-task', row.id) :
        row.status === 'completed' ? action('Reopen', 'reopen-task', row.id) : '';
      return `<li><div><strong>${e(row.title)}</strong>
        <div>${e(taskStates[row.status] || 'Status unavailable')} · ${e(dateLabel(row.due_at))} · ${e(PRIORITIES[row.priority] || 'Normal')} priority</div>
        ${actionRow(contact + action('Edit task', 'open-task', row.id) + toggle)}</div></li>`;
    }).join('');
    const summary = items ? `${start + 1}–${end} of ${rows.length} ${kind}` : `No ${kind} to display.`;
    return `<p role="status">${summary}${more ? ' · Searching loaded records' : ''}</p>
      <ul class="affiliate-list">${items}</ul>` +
      actionRow((start ? action('Previous', 'previous-page', kind) : '') +
        (end < rows.length ? action('Next', 'next-page', kind) : more ? action('Load more ' + kind, 'more-' + kind) : ''));
  }

  function filterList(event) {
    const kind = event.target.closest?.('[data-office-list]')?.dataset.officeList;
    if (!kind || !['query', 'status'].includes(event.target.name)) return;
    filters[kind][event.target.name] = event.target.value;
    filters[kind].offset = 0;
    host.querySelector(`[data-office-results="${kind}"]`).innerHTML = listRows(kind);
  }

  function contactDetails() {
    const contact = state.contact;
    if (!contact) return '';
    const stage = form('stage-contact', 'Save follow-up stage',
      select('Follow-up stage', 'follow_up_status', STAGES, contact.follow_up_status), contact.id);
    const notes = state.notes.map(note => `<li class="affiliate-note"><p>${e(note.body)}</p><small>${e(dateLabel(note.created_at))}</small></li>`).join('');
    const noteForm = form('create-note', 'Add note',
      '<label class="field wide">Advocate follow-up note<textarea name="body" maxlength="4000" required></textarea></label>', contact.id);
    const email = contact.email ? `<a class="button" href="mailto:${e(encodeURIComponent(contact.email))}">Email</a>` : '';
    const phone = contact.phone?.replace(/[^+0-9]/g, '');
    const call = phone ? `<a class="button" href="tel:${e(phone)}">Call</a>` : '';
    return panel(contactName(contact), actionRow(action('Close contact', 'close-contact') + email + call) + contactForm(contact) + stage) +
      panel('Advocate notes', `<p>Use these notes for contact follow-up. Keep health and assessment details in their approved systems.</p>
        ${notes ? `<ul class="affiliate-list">${notes}</ul>` : '<p>No notes to display.</p>'}
        ${state.nextNotes ? action('Load more notes', 'more-notes') : ''}${noteForm}`);
  }

  function tasks() {
    const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local time';
    const task = state.tasks.find(row => row.id === state.taskId);
    const fields = field('Title', 'title', task?.title, { max: 180, required: true }) +
      field(`Due date and time (${zone})`, 'due_at', localDateInput(task?.due_at), { type: 'datetime-local' }) +
      select('Priority', 'priority', PRIORITIES, task?.priority || 'normal') +
      (task ? select('Status', 'status', taskStates, task.status) :
        select('Contact', 'contact_id', Object.fromEntries((state.contact ? merge(state.contacts, [state.contact]) : state.contacts).map(row => [row.id, contactName(row)])), state.contact?.id, 'Choose a contact'));
    return panel('Follow-up tasks',
      `<p>Times shown in ${e(zone)}.</p>${widget('tasks')}
      ${task || state.contacts.length ? form(task ? 'update-task' : 'create-task', task ? 'Save task' : 'Add task', fields, task?.id) : '<p>Add a contact before creating a task.</p>'}
      ${task ? action('Close task editor', 'close-task') : ''}`, 'calendar');
  }

  const graphics = {
    '/': '/assets/social-share/website.png',
    '/health-hope-live': '/member/share-graphics/health-hope-live-real-photo.png',
    '/consult.html': '/assets/social-share/vitality-roadmap.png'
  };
  const issuing = new Map();
  // The link endpoint guarantees a signed-in, canonical URL, not a PNG.
  // Encode that verified URL locally. No referral code goes to a third party.
  function issue(path) {
    if (issuing.has(path)) return issuing.get(path);
    const work = api.issueLink(path).then(link => {
      if (disposed) return;
      const canvas = doc.createElement('canvas');
      let png = link.qrPng;
      try {
        drawReferralQR(link.url, canvas);
        png = canvas.toDataURL('image/png');
      } catch { /* A validated server PNG can still be used without canvas. */ }
      state.links.set(path, { url: link.url, qrPng: png });
    }).finally(() => issuing.delete(path));
    issuing.set(path, work);
    return work;
  }

  function links(only, showImages = false) {
    const cards = Object.entries(DESTINATIONS).filter(([path]) => !only || path === only).map(([path, destination]) => {
      const link = state.links.get(path);
      const qr = link?.qrPng
        ? `<div class="affiliate-qr">
           <img width="210" height="210" src="${e(link.qrPng)}" alt="QR code for your ${e(destination.name)} referral link">
           ${action('Download QR code', 'download-qr', path)}</div>`
        : action('Retry QR code', 'issue-link', path);
      const graphic = showImages && link
        ? `<div class="affiliate-share-image"><img src="${graphics[path]}" alt="${e(destination.name)} share image">
             ${action('Download share image', 'download-image', path)}</div>` : '';
      const body = link
        ? `<label class="field">Personal referral link<input type="url" class="affiliate-issued-url" value="${e(link.url)}" readonly></label>
           ${actionRow(action('Copy link', 'copy-link', path))}${qr}${graphic}`
        : issuing.has(path) ? '<p>Preparing your link…</p>'
          : personalLinksEnabled ? action('Get personal link', 'issue-link', path) : '';
      const symbol = path === '/health-hope-live' ? 'heart' : path === '/' ? 'dashboard' : 'link';
      return panel(destination.name, body, symbol);
    }).join('');
    return cards;
  }

  // The approved graphics are public and independent of personal link issuance.
  function library() {
    const cards = Object.entries(DESTINATIONS).map(([path, destination]) => {
      const image = graphics[path];
      return panel(destination.name, `<div class="affiliate-share-image">
        <img src="${image}" alt="${e(destination.name)} share image">
        ${actionRow(`<a class="button subtle" href="${image}" target="_blank" rel="noopener noreferrer">Preview</a>` +
          action('Download share image', 'download-image', path))}
      </div>`, 'library');
    }).join('');
    return `<div class="content-grid affiliate-destinations">${cards}</div>` +
      actionRow(pageLink('Open Share Center', 'share-center', 'share'));
  }

  function content(pageId) {
    const status = '<p class="affiliate-status" data-affiliate-status role="status" aria-live="polite">' + e(state.status) + '</p>';
    const linkAvailability = personalLinksEnabled ? '' : '<p class="muted">Personal link creation is unavailable in this preview.</p>';
    switch (pageId) {
      case 'dashboard':
        return status + `<nav class="affiliate-action-row" aria-label="Quick actions">
          ${pageLink('Manage contacts', 'referrals', 'referrals')}
          ${pageLink('Personal links', 'share-center', 'share')}
          ${pageLink('QR tools', 'qr-link-tools', 'link')}
          <a class="button" href="/portal/health-hope-live#team-meetings">${icon('calendar')}Team meetings</a>
        </nav><div class="panel-grid wide-left affiliate-work-grid">${tasks()}${contactsPanel()}</div>` + contactDetails();
      case 'referrals':
        return status + `<div class="affiliate-contact-sections">${panel('Add Contacts', contactForm(), 'referrals')}
          ${contactsPanel()}</div>` + contactDetails();
      case 'content-library':
        return status + library();
      case 'share-center':
      case 'qr-link-tools':
        return status + linkAvailability + `<div class="content-grid affiliate-destinations">${links(null, pageId === 'share-center')}</div>`;
      case 'health-hope-live':
        return status + linkAvailability + links('/health-hope-live');
      case 'profile-settings':
        return status + (displayName ? panel('Advocate', e(displayName)) : '') + panel('Personal referral code', `<p><strong>${e(code)}</strong></p><p><a href="/portal/">Return to Portal</a></p>`);
      default:
        return panel('Unavailable', `<p>${e(descriptions[pageId] || 'This section is unavailable.')}</p>`);
    }
  }

  function redraw() {
    const node = disposed ? null : host.querySelector('#page-content');
    if (node) node.innerHTML = content(state.page);
  }

  function status(message) {
    if (disposed) return;
    state.status = message;
    const node = host.querySelector('[data-affiliate-status]');
    if (node) node.textContent = message;
  }

  function revokeContacts(ids) {
    if (disposed || !ids.size) return;
    if (ids.has(openingContactId)) {
      requestVersion.contact++;
      openingContactId = null;
    }
    if (ids.has(state.contact?.id)) {
      state.contact = null;
      state.notes = [];
      state.nextNotes = null;
      for (const form of host.querySelectorAll('[data-affiliate-form="update-contact"], [data-affiliate-form="create-note"]')) {
        form.closest('.panel')?.remove();
      }
      status('This contact is no longer available.');
    }
    // Keep unrelated drafts in place. A task can still show the old name or link.
    for (const option of host.querySelectorAll('select[name="contact_id"] option')) {
      if (ids.has(option.value)) option.remove();
    }
    if (state.tasks.some(task => ids.has(task.contact_id))) {
      requestVersion.tasks++;
      state.tasks = state.tasks.filter(task => !ids.has(task.contact_id));
      const results = host.querySelector('[data-office-results="tasks"]');
      if (results) results.innerHTML = listRows('tasks');
      if (state.taskId && !state.tasks.some(task => task.id === state.taskId)) {
        state.taskId = null;
        host.querySelector('[data-affiliate-form="update-task"]')?.remove();
        host.querySelector('[data-affiliate-action="close-task"]')?.remove();
      }
    }
  }

  function recordUnavailable(id) {
    if (disposed || !id) return;
    requestVersion.contacts++;
    state.contacts = state.contacts.filter(row => row.id !== id);
    revokeContacts(new Set([id]));
    const list = host.querySelector('[data-contact-list]');
    if (list) list.innerHTML = contactList();
  }

  async function fetchContacts(cursor, pages = 1) {
    const version = ++requestVersion.contacts;
    let next = cursor, loaded = 0;
    const items = [];
    // Follow fresh cursors through the pages already opened, then publish together.
    do {
      const result = await api.listContacts(next);
      if (disposed || requestVersion.contacts !== version) return false;
      items.push(...result.items);
      next = result.next;
      loaded++;
    } while (next && loaded < pages);
    const missing = new Set();
    if (!cursor) {
      const visible = new Set(items.map(row => row.id));
      const selected = host.querySelector('select[name="contact_id"]')?.value;
      for (const id of [state.contact?.id, openingContactId, selected]) {
        if (id && !visible.has(id)) missing.add(id);
      }
      if (next) {
        // A newer lead can push an open contact beyond the loaded pages.
        for (const id of missing) {
          try { await api.readContact(id); missing.delete(id); }
          catch { /* Close details if ownership cannot be confirmed. */ }
          if (disposed || requestVersion.contacts !== version) return false;
        }
      } else {
        for (const row of state.contacts) if (!visible.has(row.id)) missing.add(row.id);
      }
    }
    state.contacts = merge(cursor ? state.contacts : [], items);
    state.contactPages = (cursor ? state.contactPages : 0) + loaded;
    state.nextContacts = next;
    revokeContacts(missing);
    return true;
  }

  async function refreshContacts(more = false) {
    if (!host.querySelector('[data-contact-list]') || (more && !state.nextContacts)) return;
    const pending = more ? fetchContacts(state.nextContacts) : fetchContacts(undefined, state.contactPages);
    const version = requestVersion.contacts;
    try {
      if (!await pending || disposed || requestVersion.contacts !== version) return;
      const list = host.querySelector('[data-contact-list]');
      if (!list) return;
      const after = contactList();
      // Leave unsaved contact, note and task forms intact.
      if (after !== list.innerHTML) list.innerHTML = after;
      host.querySelector('[data-contacts-status]').textContent = '';
    } catch {
      const message = host.querySelector('[data-contacts-status]');
      if (!disposed && version === requestVersion.contacts && message) message.textContent = 'Could not refresh contacts. Try again.';
    }
  }

  async function fetchTasks(cursor) {
    const version = ++requestVersion.tasks;
    const result = await api.listTasks(cursor);
    if (disposed || requestVersion.tasks !== version) return;
    state.tasks = cursor ? merge(state.tasks, result.items) : result.items;
    state.nextTasks = result.next;
  }

  async function openContact(contactId, cursor) {
    const version = ++requestVersion.contact;
    openingContactId = contactId;
    try {
      const [contact, result] = await Promise.all([api.readContact(contactId), api.listNotes(contactId, cursor)]);
      if (disposed || requestVersion.contact !== version) return false;
      state.contact = contact;
      state.notes = cursor ? merge(state.notes, result.items) : result.items;
      state.nextNotes = result.next;
      return true;
    } catch (error) {
      if (disposed || requestVersion.contact !== version) return false;
      if (error.status === 404 || state.contact?.id === contactId) recordUnavailable(contactId);
      throw error;
    } finally {
      if (version === requestVersion.contact) openingContactId = null;
    }
  }

  function merge(previous, next) {
    return [...new Map([...previous, ...next].map(row => [row.id, row])).values()];
  }

  function errorMessage(error) {
    if (error.status === 404) return 'This record is no longer available.';
    if (error.code === 'invalid_due_time') return 'Choose a valid local date and time.';
    if (error.code === 'unconfirmed_write') return 'The earlier save is unconfirmed. Retry only with the same values after checking for the saved record.';
    if (error.code === 'write_conflict') return 'The server declined this change. Reopen the record before making another change.';
    if (error.code === 'request_unavailable' || error.status >= 500) return 'The server could not confirm this request. Check the record before retrying.';
    return 'The requested operation could not be completed.';
  }

  function onPage(pageId) {
    if (pageId === state.page || disposed) return;
    state.page = pageId;
    state.status = '';
    requestVersion.contact++;
    requestVersion.contacts++;
    openingContactId = null;
    state.contact = null;
    state.notes = [];
    state.taskId = null;
    if (personalLinksEnabled && ['share-center', 'qr-link-tools', 'health-hope-live'].includes(pageId)) {
      const paths = pageId === 'health-hope-live' ? ['/health-hope-live'] : Object.keys(DESTINATIONS);
      const missing = paths.filter(path => !state.links.has(path));
      if (missing.length) void Promise.allSettled(missing.map(issue)).then(results => {
        if (disposed || state.page !== pageId) return;
        if (results.some(result => result.status === 'rejected')) status('Some links could not be loaded. Retry the affected link.');
        redraw();
      });
      return;
    }
    if (!['dashboard', 'referrals'].includes(pageId)) return;
    status('Loading…');
    void Promise.all([fetchContacts(), ...(pageId === 'dashboard' ? [fetchTasks()] : [])]).then(() => {
      if (state.page === pageId && !disposed) { status(''); redraw(); }
    }).catch(error => {
      if (state.page === pageId) status(errorMessage(error));
    });
  }

  async function validateAccess() {
    try {
      const verified = await api.verifyAccess();
      if (!disposed && !code && verified) {
        code = verified;
        setupAgreement = null;
        renderWorkspace();
        host.querySelector('#page-title')?.focus();
      } else if (!disposed && verified && !doc.hidden && !state.busy) {
        await refreshContacts();
      }
    }
    catch {
      if (!disposed) {
        dispose();
        onAccessLost?.('access_unconfirmed');
      }
    } finally { validation = null; }
  }

  function revalidate() {
    if (disposed || doc.hidden) return;
    validation ??= validateAccess();
    return validation;
  }

  async function reviewSetup(button) {
    button.disabled = true;
    try {
      const agreement = await ownerOfficeSetup('view');
      if (disposed || code) return;
      if (typeof agreement?.name !== 'string' || typeof agreement.version !== 'string' ||
          typeof agreement.content_text !== 'string' || !agreement.content_text.trim() ||
          !/^[a-f0-9]{64}$/.test(agreement.content_hash)) throw new Error('SETUP_UNAVAILABLE');
      setupAgreement = agreement;
      renderWorkspace();
      host.querySelector('#advocate-setup-agreement')?.focus();
    } catch {
      status('This account could not start Office setup. Check that your profile is active and ask an owner to review your Office access.');
    } finally { button.disabled = false; }
  }

  async function signSetup(target) {
    if (!setupAgreement || state.busy) return;
    const input = new win.FormData(target);
    if (!input.has('accepted_terms')) return;
    const submit = target.querySelector('[type="submit"]');
    state.busy = true;
    submit.disabled = true;
    status('Activating Advocate Office…');
    try {
      const result = await ownerOfficeSetup('sign', {
        p_signer_name: input.get('signer_name').trim(),
        p_expected_hash: setupAgreement.content_hash,
        p_accepted_terms: true
      });
      if (disposed) return;
      if (result?.ok !== true) throw new Error('SETUP_UNCONFIRMED');
      await revalidate();
      if (!code && !disposed) await revalidate();
      if (!code) status('Office access could not be confirmed. Reload the Office to check your access.');
    } catch {
      status('Office activation could not be confirmed. Reopen the agreement to check for changes before trying again.');
    } finally {
      state.busy = false;
      submit.disabled = false;
    }
  }

  async function copyLink(path, button) {
    const url = state.links.get(path)?.url;
    if (!url) return;
    const verified = api.readProfile();
    const clipboard = win.navigator.clipboard;
    try {
      if (clipboard?.write && typeof win.ClipboardItem === 'function') {
        // WebKit requires a gesture when write starts, before a network await.
        const text = verified.then(() => {
          if (disposed) throw new Error('OFFICE_CLOSED');
          return new win.Blob([url], { type: 'text/plain' });
        });
        // Safari can reject clipboard access before it reads the promised value.
        void text.catch(() => {});
        await clipboard.write([new win.ClipboardItem({ 'text/plain': text })]);
      } else {
        await verified;
        if (disposed) return;
        if (!clipboard?.writeText) throw new Error('CLIPBOARD_UNAVAILABLE');
        await clipboard.writeText(url);
      }
      status('Personal link copied.');
    } catch {
      await verified;
      if (disposed) return;
      button.closest('.panel')?.querySelector('.affiliate-issued-url')?.select();
      status('The link is selected. Copy it using your browser’s copy command.');
    }
  }

  async function downloadAsset(path, image = false) {
    const qrPng = state.links.get(path)?.qrPng;
    if (!Object.hasOwn(DESTINATIONS, path) ||
        (image ? state.page !== 'content-library' && !(state.page === 'share-center' && state.links.has(path)) : !qrPng)) return;
    await api.readProfile();
    if (disposed) return;
    const link = doc.createElement('a');
    link.href = image ? graphics[path] : qrPng;
    link.download = 'rva-' + DESTINATIONS[path].key + (image ? '-share.png' : '-qr.png');
    link.hidden = true;
    host.append(link);
    try { link.click(); } finally { link.remove(); }
    status(image ? 'Share image ready in your downloads.' : 'QR code ready in your downloads.');
  }

  async function clicked(event) {
    const button = event.target.closest?.('[data-affiliate-action]');
    if (!button || disposed) return;
    const { affiliateAction, value } = button.dataset;
    if (affiliateAction === 'sign-out') {
      dispose();
      onSignOut?.();
      return;
    }
    if (!code && affiliateAction === 'review-setup' && ownerOfficeSetup && !state.busy && !button.disabled) {
      await reviewSetup(button);
      return;
    }
    if (!code || state.busy) return;
    state.busy = true;
    button.disabled = true;
    try {
      switch (affiliateAction) {
        case 'previous-page':
        case 'next-page':
          filters[value].offset += affiliateAction === 'next-page' ? 5 : -5;
          host.querySelector(`[data-office-results="${value}"]`).innerHTML = listRows(value);
          return;
        case 'complete-task':
        case 'reopen-task': {
          const row = state.tasks.find(task => task.id === value);
          const complete = affiliateAction === 'complete-task';
          if (row?.status !== (complete ? 'open' : 'completed')) return;
          const next = complete ? 'completed' : 'open';
          await api.updateTask(value, {status: next});
          if (disposed) return;
          row.status = next;
          status(complete ? 'Task completed.' : 'Task reopened.');
          const results = host.querySelector('[data-office-results="tasks"]');
          if (results) results.innerHTML = listRows('tasks');
          if (state.taskId === value) host.querySelector('[data-affiliate-form="update-task"] select[name="status"]').value = next;
          return;
        }
        case 'open-contact':
          if (!await openContact(value)) return;
          state.taskId = null;
          break;
        case 'close-contact': state.contact = null; state.notes = []; break;
        case 'refresh-contacts': return await refreshContacts();
        case 'more-contacts': return await refreshContacts(true);
        case 'more-tasks': if (state.nextTasks) await fetchTasks(state.nextTasks); break;
        case 'more-notes':
          if (!state.contact || !state.nextNotes || !await openContact(state.contact.id, state.nextNotes)) return;
          break;
        case 'open-task': state.taskId = value; break;
        case 'close-task': state.taskId = null; break;
        case 'issue-link': {
          if (!personalLinksEnabled) return;
          await issue(value);
          break;
        }
        case 'copy-link': await copyLink(value, button); return;
        case 'download-qr': await downloadAsset(value); return;
        case 'download-image': await downloadAsset(value, true); return;
        default: return;
      }
      status('');
      redraw();
      if (affiliateAction === 'open-contact') host.querySelector('[data-affiliate-action="close-contact"]')?.focus();
      if (affiliateAction === 'open-task') host.querySelector('[data-affiliate-form="update-task"] input')?.focus();
    } catch (error) {
      status(errorMessage(error));
    } finally {
      state.busy = false;
      button.disabled = false;
    }
  }

  function contactInput(input) {
    return Object.fromEntries(Object.keys(contactFields).map(key => [key, input.get(key).trim() || null]));
  }

  async function submitted(event) {
    const target = event.target.closest?.('[data-affiliate-form]');
    if (!target || disposed) return;
    event.preventDefault();
    if (!code && target.dataset.affiliateForm === 'sign-setup') {
      await signSetup(target);
      return;
    }
    if (!code || state.busy) return;
    const input = new win.FormData(target);
    const { affiliateForm, id } = target.dataset;
    const submit = target.querySelector('[type="submit"]');
    state.busy = true;
    if (submit) submit.disabled = true;
    let written = false;
    try {
      switch (affiliateForm) {
        case 'create-contact': await api.createContact(contactInput(input)); break;
        case 'update-contact': {
          if (state.contact?.id !== id) return;
          const fields = Object.fromEntries(Object.entries(contactInput(input)).filter(([key, value]) => state.contact[key] !== value));
          if (!Object.keys(fields).length) { status('No changes to save.'); return; }
          await api.updateContact(id, fields);
          break;
        }
        case 'stage-contact': await api.updateContact(id, { follow_up_status: input.get('follow_up_status') }); break;
        case 'create-note': await api.createNote(id, { body: input.get('body').trim() }); break;
        case 'create-task': {
          const fields = { title: input.get('title').trim(), due_at: dueInstant(input.get('due_at')), priority: input.get('priority') };
          await api.createTask({ ...fields, contact_id: input.get('contact_id') });
          break;
        }
        case 'update-task': {
          const prior = state.tasks.find(task => task.id === id);
          if (!prior) return;
          const due = input.get('due_at');
          const values = {
            title: input.get('title').trim(), priority: input.get('priority'), status: input.get('status'),
            due_at: due === localDateInput(prior.due_at) ? prior.due_at : dueInstant(due)
          };
          const changed = Object.fromEntries(Object.entries(values).filter(([name, value]) => prior[name] !== value));
          if (!Object.keys(changed).length) { status('No changes to save.'); return; }
          await api.updateTask(id, changed);
          break;
        }
        default: return;
      }
      written = true;
      if (disposed) return;
      // Clear a successful composer even if its subsequent view refresh fails.
      if (affiliateForm.startsWith('create-')) target.reset();
      if (affiliateForm.includes('task')) await fetchTasks();
      if (state.contact?.id === id && id) await openContact(id);
      await fetchContacts();
      status('Saved.');
      redraw();
    } catch (error) {
      if (!written && error.status === 404 && ['update-contact', 'stage-contact', 'create-note', 'create-task'].includes(affiliateForm)) {
        recordUnavailable(affiliateForm === 'create-task' ? input.get('contact_id') : id);
      }
      status(written ? 'Saved. Reopen the record to refresh its display.' : errorMessage(error));
    } finally {
      state.busy = false;
      if (submit) submit.disabled = false;
    }
  }

  function renderWorkspace() {
    if (!code) {
      doc.title = 'Advocate Office · ReVitalized Academy';
      const setup = setupAgreement ? `<section class="panel" aria-labelledby="advocate-setup-agreement">
        <h2 id="advocate-setup-agreement" tabindex="-1">${e(setupAgreement.name)}</h2>
        <p>Version ${e(setupAgreement.version)}</p>
        <div class="affiliate-agreement-text" tabindex="0" aria-label="Agreement text">${e(setupAgreement.content_text)}</div>
        ${form('sign-setup', 'Sign and activate Office',
          field('Type your full name', 'signer_name', '', { max: 240, required: true }) +
          '<label class="affiliate-accept wide"><input name="accepted_terms" type="checkbox" required> I have read and agree to this NDA and am signing it electronically.</label>')}
      </section>` : '';
      host.innerHTML = `${dashboardControls ? '<header class="office-topbar office-dashboard-header office-setup-header"><div class="office-heading"><strong>ReVitalized Academy</strong></div><div class="topbar-actions"><button type="button" class="dashboard-sign-out" data-affiliate-action="sign-out">Sign Out</button></div></header>' : ''}
      <main class="office-main affiliate-live">
        <section class="page-hero" aria-labelledby="page-title"><div class="hero-copy">
          <h1 id="page-title" tabindex="-1">Advocate Office</h1>
          <p>Activate Advocate Office access to manage contacts, tasks, and personal links.</p>
        </div></section>
        ${setup}
        <p class="affiliate-status" data-affiliate-status role="status" aria-live="polite"></p>
        <div class="panel actions">
          ${ownerOfficeSetup ? action(setupAgreement ? 'Reload agreement' : 'Review Advocate Office NDA', 'review-setup') : ''}
          <a class="button" href="/portal/">Return to staff dashboard</a>
          ${dashboardControls ? '' : action('Sign Out', 'sign-out')}
        </div>
      </main>`;
      if (dashboardControls) host.querySelector('.dashboard-sign-out').before(dashboardControls);
      return;
    }
    displayName = api.displayName || displayName;
    office = createOffice(doc, win, {
      root: host,
      dashboardControls,
      liveView: () => {
        if (disposed) throw new Error('OFFICE_CLOSED');
        return { profile: { displayName: displayName || 'Advocate' } };
      },
      descriptionFor: pageId => pageId === 'dashboard' && displayName
        ? `Welcome, ${displayName}. ${descriptions[pageId]}` : descriptions[pageId],
      renderPage(pageId) {
        onPage(pageId);
        return content(pageId);
      }
    });
  }

  async function accountName() {
    if (api.displayName) return api.displayName;
    const session = await getSession();
    const metadata = session?.user?.user_metadata || {};
    let staffName;
    try {
      const client = win.RA_PORTAL?.authClient;
      if (client && session) {
        const {data, error} = await client.rpc('get_my_staff_access')
          .setHeader('Authorization', 'Bearer ' + session.access_token);
        const staff = Array.isArray(data) ? data[0] : data;
        if (!error && staff?.status === 'active') staffName = staff.display_name;
      }
    } catch { /* Some advocates have no staff profile. */ }
    const fullName = [metadata.first_name, metadata.last_name].filter(value => typeof value === 'string').join(' ');
    return [staffName, metadata.full_name, metadata.display_name, metadata.name, fullName]
      .find(value => typeof value === 'string' && value.trim())?.trim().slice(0, 240);
  }

  async function initialize() {
    try {
      code = await api.verifyAccess();
      displayName = await accountName();
      if (disposed) throw new Error('OFFICE_CLOSED');
      stylesheet = doc.createElement('link');
      stylesheet.rel = 'stylesheet';
      stylesheet.href = '/portal/affiliate-office/office.css';
      doc.head.append(stylesheet);
      renderWorkspace();
      host.addEventListener('click', clicked);
      host.addEventListener('input', filterList);
      host.addEventListener('submit', submitted);
      doc.addEventListener('visibilitychange', revalidate);
      timer = win.setInterval(revalidate, 60_000);
    } catch (error) {
      dispose();
      throw error;
    }
  }

  return Object.freeze({ ready: initialize(), dispose, revalidate });
}
