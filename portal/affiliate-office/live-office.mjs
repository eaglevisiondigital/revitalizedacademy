import { createOffice, escapeHtml as e } from './app.mjs';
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
  'content-library': 'Approved share materials will appear when available.',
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
const recordLabel = value => String(value || '')
  .replaceAll('_', ' ').replace(/\baffiliate\b/gi, 'Health Advocate')
  .replace(/Health Advocate office\b/i, 'Health Advocate Office').replace(/^\w/, letter => letter.toUpperCase());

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
  const state = {
    contacts: [], tasks: [], notes: [], contact: null, taskId: null, links: new Map(),
    nextContacts: null, nextTasks: null, nextNotes: null, page: '', status: '', busy: false
  };
  let disposed = false, office, code, stylesheet, timer, validation, setupAgreement;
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
    const rows = state.contacts.map(row => `<li><div><strong>${e(contactName(row))}</strong><div>${e(STAGES[row.follow_up_status] || 'Stage unavailable')}${row.next_follow_up_at ? ` · Follow up ${e(dateLabel(row.next_follow_up_at))}` : ''}</div></div>${action('Open contact', 'open-contact', row.id)}</li>`).join('');
    return rows ? `<ul class="affiliate-list">${rows}</ul>` : '<p>No contacts to display.</p>';
  }

  function contactDetails() {
    const contact = state.contact;
    if (!contact) return '';
    const readout = [
      ['Email', contact.email], ['Phone', contact.phone],
      ['Lifecycle', recordLabel(contact.lifecycle_stage)],
      ['Follow-up stage', STAGES[contact.follow_up_status]],
      ['Next follow-up', contact.next_follow_up_at && dateLabel(contact.next_follow_up_at)],
      ['Source', recordLabel(contact.first_source || contact.last_source || contact.source_surface)],
      ['Created', contact.created_at && dateLabel(contact.created_at)],
      ['Last updated', contact.updated_at && dateLabel(contact.updated_at)],
      ['Assigned Health Advocate', contact.advocate?.display_name || 'Unassigned'],
      ['Assigned Coach', contact.coach?.display_name || 'Unassigned']
    ].map(([label, value]) => `<div><dt>${e(label)}</dt><dd>${e(value || 'Not recorded')}</dd></div>`).join('');
    const stage = form('stage-contact', 'Save follow-up stage',
      select('Follow-up stage', 'follow_up_status', STAGES, contact.follow_up_status), contact.id);
    const notes = state.notes.map(note => `<li class="affiliate-note"><p>${e(note.body)}</p><small>${e(dateLabel(note.created_at))}</small></li>`).join('');
    const noteForm = form('create-note', 'Add note',
      '<label class="field wide">Follow-up note<textarea name="body" maxlength="4000" required></textarea></label>', contact.id);
    return panel(contactName(contact), actionRow(action('Close contact', 'close-contact')) + `<dl class="affiliate-contact-record">${readout}</dl>`) +
      panel('Follow-up history', `<p>Use these notes for contact follow-up. Keep health and assessment details in their approved systems.</p>
        ${notes ? `<ul class="affiliate-list">${notes}</ul>` : '<p>No notes to display.</p>'}
        ${state.nextNotes ? action('Load more notes', 'more-notes') : ''}${contact.legacy_access ? noteForm : ''}`) +
      (contact.legacy_access ? panel('Edit contact', contactForm(contact) + stage) : '');
  }

  function tasks() {
    const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local time';
    const rows = state.tasks.map(row => `<li><div><strong>${e(row.title)}</strong><div>${e(taskStates[row.status] || 'Status unavailable')} · ${e(dateLabel(row.due_at))}</div></div>${action('Edit task', 'open-task', row.id)}</li>`).join('');
    const task = state.tasks.find(row => row.id === state.taskId);
    const taskContacts = state.contacts.filter(row => row.legacy_access);
    const fields = field('Title', 'title', task?.title, { max: 180, required: true }) +
      field(`Due date and time (${zone})`, 'due_at', localDateInput(task?.due_at), { type: 'datetime-local' }) +
      select('Priority', 'priority', PRIORITIES, task?.priority || 'normal') +
      (task ? select('Status', 'status', taskStates, task.status) :
        select('Contact', 'contact_id', Object.fromEntries(taskContacts.map(row => [row.id, contactName(row)])), undefined, 'Choose a contact'));
    return panel('Follow-up tasks',
      `<p>Times shown in ${e(zone)}.</p>${rows ? `<ul class="affiliate-list">${rows}</ul>` : '<p>No tasks to display.</p>'}
      ${state.nextTasks ? action('Load more tasks', 'more-tasks') : ''}
      ${task || taskContacts.length ? form(task ? 'update-task' : 'create-task', task ? 'Save task' : 'Add task', fields, task?.id) : ''}
      ${task ? action('Close task editor', 'close-task') : ''}`, 'calendar');
  }

  function links(only) {
    const cards = Object.entries(DESTINATIONS).filter(([path]) => !only || path === only).map(([path, destination]) => {
      const link = state.links.get(path);
      const qr = link?.qrPng
        ? `<details class="affiliate-qr"><summary>Show QR code</summary>
           <img width="240" height="240" src="${e(link.qrPng)}" alt="QR code for your ${e(destination.name)} referral link">
           ${action('Download QR code', 'download-qr', path)}</details>`
        : '<p>QR code unavailable.</p>';
      const body = link
        ? `<label class="field">Personal referral link<input type="url" class="affiliate-issued-url" value="${e(link.url)}" readonly></label>
           ${actionRow(action('Copy link', 'copy-link', path))}${qr}`
        : personalLinksEnabled ? action('Get personal link', 'issue-link', path) : '';
      const symbol = path === '/health-hope-live' ? 'heart' : path === '/' ? 'dashboard' : 'link';
      return panel(destination.name, body, symbol);
    }).join('');
    return cards;
  }

  function content(pageId) {
    const status = '<p class="affiliate-status" data-affiliate-status role="status" aria-live="polite">' + e(state.status) + '</p>';
    const linkAvailability = personalLinksEnabled ? '' : '<p class="muted">Personal link creation is unavailable in this preview.</p>';
    const contacts = contactList() + action('Refresh contacts', 'refresh-contacts') +
      (state.nextContacts ? action('Load more contacts', 'more-contacts') : '');
    switch (pageId) {
      case 'dashboard':
        return status + `<nav class="affiliate-action-row" aria-label="Quick actions">
          ${pageLink('Manage contacts', 'referrals', 'referrals')}
          ${pageLink('Personal links', 'share-center', 'share')}
          ${pageLink('QR tools', 'qr-link-tools', 'link')}
        </nav>` + contactDetails() + `<div class="panel-grid wide-left affiliate-work-grid">${tasks()}${panel('My contacts', contacts, 'referrals')}</div>`;
      case 'referrals':
        return status + contactDetails() + `<div class="panel-grid wide-left affiliate-work-grid">${panel('My contacts', contacts, 'referrals')}
          ${panel('Add a contact', contactForm())}</div>`;
      case 'share-center':
      case 'qr-link-tools':
        return status + linkAvailability + `<div class="content-grid affiliate-destinations">${links()}</div>`;
      case 'health-hope-live':
        return status + linkAvailability + links('/health-hope-live');
      case 'profile-settings':
        return status + panel('Personal referral code', `<p><strong>${e(code)}</strong></p><p><a href="/portal/">Return to Portal</a></p>`);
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

  async function fetchContacts(cursor) {
    const version = ++requestVersion.contacts;
    const result = await api.listContacts(cursor);
    if (disposed || requestVersion.contacts !== version) return;
    state.contacts = merge(cursor ? state.contacts : [], result.items);
    state.nextContacts = result.next;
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
    const [contact, result] = await Promise.all([api.readContact(contactId), api.listNotes(contactId, cursor)]);
    if (disposed || requestVersion.contact !== version) return;
    state.contact = contact;
    state.notes = cursor ? merge(state.notes, result.items) : result.items;
    state.nextNotes = result.next;
  }

  function closeContact() {
    requestVersion.contact++;
    state.contact = null;
    state.notes = [];
    state.nextNotes = null;
  }

  async function refreshContacts() {
    closeContact();
    state.contacts = [];
    state.nextContacts = null;
    redraw();
    await fetchContacts();
  }

  function merge(previous, next) {
    return [...new Map([...previous, ...next].map(row => [row.id, row])).values()];
  }

  function errorMessage(error) {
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
    closeContact();
    requestVersion.contacts++;
    requestVersion.tasks++;
    state.contacts = [];
    state.nextContacts = null;
    state.tasks = [];
    state.nextTasks = null;
    state.taskId = null;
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
      } else if (verified && !disposed && state.contact && !state.busy) {
        const { id } = state.contact;
        const version = requestVersion.contact;
        try { await api.readContact(id); }
        catch (error) {
          if (!disposed && requestVersion.contact === version && error.status === 404) {
            state.contacts = state.contacts.filter(row => row.id !== id);
            closeContact();
            status('This contact is no longer assigned to you.');
            redraw();
          }
        }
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

  async function downloadQr(path) {
    const qrPng = state.links.get(path)?.qrPng;
    if (!qrPng || !Object.hasOwn(DESTINATIONS, path)) return;
    await api.readProfile();
    if (disposed) return;
    const link = doc.createElement('a');
    link.href = qrPng;
    link.download = 'rva-' + DESTINATIONS[path].key + '-qr.png';
    link.hidden = true;
    host.append(link);
    try { link.click(); } finally { link.remove(); }
    status('QR code ready in your downloads.');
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
        case 'open-contact': await openContact(value); break;
        case 'close-contact': closeContact(); break;
        case 'refresh-contacts': await refreshContacts(); break;
        case 'more-contacts': if (state.nextContacts) await fetchContacts(state.nextContacts); break;
        case 'more-tasks': if (state.nextTasks) await fetchTasks(state.nextTasks); break;
        case 'more-notes': if (state.contact && state.nextNotes) await openContact(state.contact.id, state.nextNotes); break;
        case 'open-task': state.taskId = value; break;
        case 'close-task': state.taskId = null; break;
        case 'issue-link': {
          if (!personalLinksEnabled) return;
          const link = await api.issueLink(value);
          if (disposed) return;
          state.links.set(value, link);
          break;
        }
        case 'copy-link': await copyLink(value, button); return;
        case 'download-qr': await downloadQr(value); return;
        default: return;
      }
      status('');
      redraw();
      if (affiliateAction === 'open-contact' && state.contact) {
        const heading = host.querySelector('.affiliate-contact-record')?.closest('.panel')?.querySelector('h2');
        if (heading) {
          heading.tabIndex = -1;
          heading.focus();
        }
      }
    } catch (error) {
      if (affiliateAction === 'open-contact' || affiliateAction === 'more-notes') {
        if (error.status === 404) {
          const removed = affiliateAction === 'open-contact' ? value : state.contact?.id;
          state.contacts = state.contacts.filter(row => row.id !== removed);
        }
        closeContact();
        redraw();
      }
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
    office = createOffice(doc, win, {
      root: host,
      dashboardControls,
      liveView: () => {
        if (disposed) throw new Error('OFFICE_CLOSED');
        return { profile: { displayName: 'Advocate' } };
      },
      descriptionFor: pageId => descriptions[pageId],
      renderPage(pageId) {
        onPage(pageId);
        return content(pageId);
      }
    });
  }

  async function initialize() {
    try {
      code = await api.verifyAccess();
      if (disposed) throw new Error('OFFICE_CLOSED');
      stylesheet = doc.createElement('link');
      stylesheet.rel = 'stylesheet';
      stylesheet.href = '/portal/affiliate-office/office.css';
      doc.head.append(stylesheet);
      renderWorkspace();
      host.addEventListener('click', clicked);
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
