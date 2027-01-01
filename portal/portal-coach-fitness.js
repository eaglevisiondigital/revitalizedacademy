(() => {
  'use strict';

  const portal = window.RA_PORTAL;
  const section = document.getElementById('client-fitness-log');
  if (!section || !portal?.createAuthenticatedTaskGuard) return;
  const requests = portal.createAuthenticatedTaskGuard();
  const toggle = section.querySelector('#client-fitness-toggle');
  const panel = section.querySelector('#client-fitness-panel');
  const status = panel.querySelector('[role=status]');
  const list = panel.querySelector('ol');
  const newer = panel.querySelector('[data-newer]');
  const older = panel.querySelector('[data-older]');
  const retry = panel.querySelector('[data-retry]');
  const pageSize = 20;
  const calendar = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  let contactId, refreshing = false, offset = 0;

  // Plan management and viewing a client's own log have separate permissions.
  function allowed() {
    return contactId && !refreshing &&
      ['crm.view', 'coaching.view', 'health.private.view'].every(key => portal.hasPermission?.(key));
  }

  function close() {
    requests.cancel();
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    toggle.textContent = 'View log';
    list.replaceChildren();
    status.textContent = '';
    newer.hidden = older.hidden = retry.hidden = true;
    section.hidden = !allowed();
  }

  function text(tag, value) {
    const element = document.createElement(tag);
    element.textContent = value;
    return element;
  }

  function entry({ log_date, title, kind, duration_minutes, exercises }) {
    if (!title || !['workout', 'activity'].includes(kind)) throw Error();
    if (kind === 'activity' && !(duration_minutes > 0)) throw Error();
    const row = document.createElement('li');
    const date = text('time', calendar.format(new Date(log_date)));
    date.dateTime = log_date;
    const header = document.createElement('div');
    const label = kind === 'activity' ? 'Activity' : 'Workout';
    header.append(date, text('span', label));
    if (duration_minutes > 0) header.append(text('strong', duration_minutes + ' min'));
    row.append(header, text('h4', title));
    if (kind === 'workout') {
      if (!exercises?.length) throw Error();
      const details = document.createElement('ul');
      for (const exercise of exercises) {
        details.append(text('li', window.RVAFitness.formatExercise(exercise)));
      }
      row.append(details);
    }
    return row;
  }

  async function load(start) {
    if (!allowed() || section.hidden || panel.hidden) return;
    const request = requests.begin();
    const current = () => requests.current(request) && allowed() && !panel.hidden;
    if (!current()) return close();
    offset = start;
    list.replaceChildren();
    newer.hidden = older.hidden = retry.hidden = true;
    status.textContent = 'Loading fitness log…';
    try {
      const { data, error } = await portal.authClient.rpc('coach_get_fitness_log', {
        p_contact_id: contactId, p_offset: offset
      });
      if (!current()) return;
      if (error?.code === '42501') {
        close();
        section.hidden = true;
        return;
      }
      if (error || !Array.isArray(data?.items) || typeof data.has_more !== 'boolean') throw Error();
      list.replaceChildren(...data.items.map(entry));
      newer.hidden = !offset;
      older.hidden = !data.has_more;
      if (!data.items.length) {
        status.textContent = offset ? 'No older entries.' : 'No workouts or activities logged yet.';
      } else if (offset || data.has_more) {
        status.textContent = 'Page ' + (offset / pageSize + 1) + ' · Newest first';
      } else {
        status.textContent = data.items.length === 1 ? '1 entry' : data.items.length + ' entries · Newest first';
      }
    } catch {
      if (!current()) return;
      status.textContent = 'Could not load the fitness log.';
      retry.hidden = false;
    }
  }

  toggle.addEventListener('click', () => {
    if (section.hidden) return;
    if (!panel.hidden || !allowed()) return close();
    panel.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    toggle.textContent = 'Hide log';
    void load(0);
  });
  newer.addEventListener('click', () => load(Math.max(offset - pageSize, 0)));
  older.addEventListener('click', () => load(offset + pageSize));
  retry.addEventListener('click', () => load(offset));

  document.addEventListener('ra:contact-opened', ({ detail }) => {
    contactId = detail?.contactId;
    close();
  });
  for (const event of ['ra:contact-closed', 'ra:staff-access-reset']) {
    document.addEventListener(event, () => { contactId = null; close(); });
  }
  for (const event of ['ra:permissions-refresh', 'ra:staff-access-refreshing', 'ra:staff-access-unavailable']) {
    document.addEventListener(event, () => { refreshing = true; close(); });
  }
  document.addEventListener('ra:permissions-loaded', () => { refreshing = false; close(); });
  document.addEventListener('ra:workspace-changed', close);
  window.addEventListener('pagehide', close);
})();

// A coach can keep a private exercise list without access to client records
// or permission to publish templates.
(() => {
  'use strict';

  const portal = window.RA_PORTAL;
  const toggle = document.getElementById('coach-exercises-toggle');
  const panel = document.getElementById('coach-exercise-library');
  if (!toggle || !panel || !portal?.createAuthenticatedTaskGuard) return;
  const tasks = portal.createAuthenticatedTaskGuard();
  const tabs = panel.querySelectorAll('[data-source]');
  const manual = panel.querySelector('form');
  const filters = panel.querySelector('[data-filters]');
  const search = filters.querySelector('input');
  const category = filters.querySelector('select');
  const status = panel.querySelector('[role=status]');
  const count = panel.querySelector('[data-count]');
  const credit = panel.querySelector('a');
  const results = panel.querySelector('ul');
  const retry = panel.querySelector('[data-retry]');
  const more = panel.querySelector('[data-more]');
  const pageSize = 12;
  let session;
  const allowed = () => !toggle.hidden && portal.hasPermission?.('coaching.view');
  const current = view => view && session === view && tasks.current(view.task) && allowed();

  function close() {
    tasks.cancel();
    session = null;
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    toggle.textContent = 'Exercise library';
    search.value = count.textContent = status.textContent = '';
    category.length = 1;
    manual.reset();
    results.replaceChildren();
  }

  function render(limit = pageSize) {
    if (!current(session)) return;
    const { source, saved, picker } = session;
    const creating = source === 'create';
    manual.hidden = !creating;
    filters.hidden = creating;
    for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.source === source));
    for (const control of panel.querySelectorAll('button, form input, form select')) control.disabled = session.saving;
    results.replaceChildren();
    count.textContent = '';
    retry.hidden = more.hidden = credit.hidden = true;
    if (creating) return;
    const data = session[source];
    if (!data.rows) {
      retry.hidden = !data.failed;
      count.textContent = data.failed ? 'Could not load these exercises.' : 'Loading exercises…';
      return;
    }
    const selected = category.value;
    category.length = 1;
    for (const key of picker.categories(data.rows)) {
      category.add(new Option(key.charAt(0).toUpperCase() + key.slice(1), key));
    }
    category.value = selected;
    const matches = picker.filter(data.rows, search.value, category.value);
    count.textContent = matches.length + (matches.length === 1 ? ' exercise' : ' exercises');
    if (!matches.length) count.textContent = !data.rows.length && source === 'mine'
      ? 'Save an exercise from the library or create one of your own.' : 'No exercises match these filters.';
    more.hidden = matches.length <= limit;
    credit.hidden = !matches.some(row => row.exercise_provider === 'repdb');
    for (const row of matches.slice(0, limit)) {
      const item = document.createElement('li');
      const copy = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = row.name;
      const details = document.createElement('span');
      const metric = { weight: 'Reps and weight', reps: 'Reps only', duration: 'Time' }[picker.metric(row)];
      const group = row.category && row.category.charAt(0).toUpperCase() + row.category.slice(1);
      details.textContent = [group, ...(row.equipment || []), metric].filter(Boolean).join(' · ').replaceAll('_', ' ');
      copy.append(name, details);
      item.append(copy);
      if (source === 'all') {
        const keep = document.createElement('button');
        keep.type = 'button';
        keep.className = 'secondary-button compact';
        keep.disabled = saved.has(row.id) || session.saving;
        keep.textContent = saved.has(row.id) ? 'Saved' : 'Save';
        if (!saved.has(row.id)) keep.setAttribute('aria-label', 'Save ' + row.name + ' to My exercises');
        keep.addEventListener('click', () => save({ exercise_id: row.id }));
        item.append(keep);
      }
      results.append(item);
    }
  }

  async function load(view, source) {
    const data = view[source];
    data.failed = false;
    try {
      const rows = await (source === 'all' ? view.api.library() : view.api.savedExercises());
      if (!current(view)) return;
      if (source === 'mine') {
        for (const row of rows) if (!view.saved.has(row.id)) view.saved.set(row.id, row);
        data.rows = Array.from(view.saved.values());
      } else data.rows = rows;
    } catch {
      if (!current(view)) return;
      data.failed = true;
    }
    if (session.source !== 'create') render(results.childElementCount || pageSize);
  }

  function choose(source) {
    session.source = source;
    search.value = category.value = status.textContent = '';
    render();
  }

  async function save(item) {
    const view = session;
    if (!current(view) || view.saving) return;
    view.saving = true;
    status.textContent = 'Saving exercise…';
    const limit = results.childElementCount || pageSize;
    render(limit);
    try {
      const row = await view.api.addExercise(item);
      if (!current(view)) return;
      view.saved.delete(row.id);
      view.saved = new Map([[row.id, row], ...view.saved]);
      if (view.mine.rows) view.mine.rows = Array.from(view.saved.values());
      if (!item.exercise_id) {
        manual.reset();
        choose('mine');
        if (view.mine.failed) void load(view, 'mine');
      }
      status.textContent = row.name + ' saved to My exercises.';
    } catch {
      if (current(view)) status.textContent = 'Could not save this exercise. Try again.';
    } finally {
      if (current(view)) {
        view.saving = false;
        render(limit);
      }
    }
  }

  toggle.addEventListener('click', () => {
    if (!allowed() || session) return close();
    const view = { task: tasks.begin(), picker: window.RVAExercisePicker, all: {}, mine: {}, saved: new Map(), saving: false };
    session = view;
    if (!current(view)) return close();
    view.api = window.RVAFitness.create(portal.authClient, () => current(view));
    toggle.setAttribute('aria-expanded', 'true');
    toggle.textContent = 'Hide exercise library';
    panel.hidden = false;
    choose('all');
    void load(view, 'all');
    void load(view, 'mine');
  });
  for (const tab of tabs) tab.addEventListener('click', () => {
    if (current(session)) choose(tab.dataset.source);
  });
  search.addEventListener('input', () => render());
  category.addEventListener('change', () => render());
  more.addEventListener('click', () => render(results.childElementCount + pageSize));
  retry.addEventListener('click', () => {
    if (!current(session)) return;
    void load(session, session.source);
    render();
  });
  manual.addEventListener('submit', event => {
    event.preventDefault();
    if (!current(session) || manual.hidden || !manual.reportValidity()) return;
    const { name, category, metric } = manual.elements;
    void save({ name: name.value.trim(), category: category.value, metric: metric.value });
  });
  for (const event of ['ra:permissions-refresh', 'ra:staff-access-reset', 'ra:staff-access-refreshing', 'ra:staff-access-unavailable']) {
    document.addEventListener(event, () => { toggle.hidden = true; close(); });
  }
  document.addEventListener('ra:permissions-loaded', () => {
    close();
    toggle.hidden = !portal.hasPermission?.('coaching.view');
  });
  document.addEventListener('ra:workspace-changed', close);
  document.addEventListener('ra:contact-opened', close);
  window.addEventListener('pagehide', close);
})();
