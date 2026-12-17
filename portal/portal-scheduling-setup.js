(() => {
  'use strict';

  const portal = window.RA_PORTAL;
  const root = document.getElementById('staff-scheduling-setup');
  if (!portal?.authClient || !root) return;
  root.setAttribute('aria-labelledby', 'staff-scheduling-title');

  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const weekDays = [1, 2, 3, 4, 5, 6, 0];
  const roles = { advocate: 'Health Advocate', client: 'Client', host: 'Booked host' };
  const bookers = { advocate: 'Health Advocates', founder: 'Founders', admin: 'Administrators', coach: 'Coaches', client: 'Clients' };
  const purposeTemplates = {
    coaching30: { label: 'Coaching (30 minutes)', title: '30-minute coaching', duration: 30 },
    coaching60: { label: 'Coaching (60 minutes)', title: '60-minute coaching', duration: 60 },
    meetAndGreet: { label: 'Meet and Greet (15 minutes)', title: 'Meet and Greet', duration: 15 },
    healthConsultation: { label: 'Health consultation (30–45 minutes)', title: 'Health consultation', duration: 30 },
    privateMeeting: { label: 'Private meeting', title: 'Private meeting', bookableBy: ['founder'] }
  };
  const windowLimits = [
    ['max_bookings', 'Maximum bookings in this window', 1, 288, 'No additional limit'],
    ['buffer_before_minutes', 'Buffer before in minutes', 0, 480, 'Use call purpose'],
    ['buffer_after_minutes', 'Buffer after in minutes', 0, 480, 'Use call purpose'],
    ['minimum_notice_minutes', 'Minimum notice in minutes', 0, 129600, 'Use call purpose'],
    ['booking_horizon_days', 'Booking horizon in days', 1, 366, 'Use call purpose']
  ];
  const windowLimitNames = windowLimits.map(([name]) => name);
  const openingModes = new Set(['weekly', 'override', 'available']);
  const formatters = new Map();
  const client = portal.authClient;
  const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  let config;
  let loadedUser;
  let pendingUser;
  let loadSequence = 0;
  let operation;
  let currentEditor = 'availability';
  let conflict;
  let purposeId;
  let purposeKey;
  let availabilityId;
  let availabilityKind;

  root.innerHTML = `
    <header class="staff-scheduling-header">
      <h2 id="staff-scheduling-title">Scheduling setup</h2>
      <p>Live Longer. Live Better.</p>
    </header>
    <div class="staff-scheduling-content">
      <nav class="staff-scheduling-tabs" aria-label="Scheduling setup">
        <button type="button" class="secondary-button compact" data-editor="availability" aria-pressed="true" aria-controls="staff-scheduling-availability">Availability</button>
        <button type="button" class="secondary-button compact" data-editor="purposes" aria-pressed="false" aria-controls="staff-scheduling-purposes">Call purposes</button>
      </nav>
      <p class="staff-scheduling-status" id="staff-scheduling-status" role="status" aria-live="polite"></p>
      <section class="staff-scheduling-editor" id="staff-scheduling-availability" aria-label="Availability">
        <div class="staff-scheduling-toolbar">
          <label>Host <select id="staff-scheduling-host"></select></label>
          <label>Upcoming dates <select id="staff-scheduling-period"><option value="7">Next week</option><option value="31">Next month</option></select></label>
          <label>Starting date <input id="staff-scheduling-start-date" type="date" required></label>
        </div>
        <div class="staff-scheduling-grid">
          <div class="staff-scheduling-card">
            <h3>Weekly windows</h3>
            <div class="staff-scheduling-days" id="staff-scheduling-weekly"></div>
          </div>
          <div class="staff-scheduling-card">
            <h3>Date-specific changes</h3>
            <div class="staff-scheduling-days" id="staff-scheduling-dates"></div>
          </div>
        </div>
        <form id="staff-scheduling-availability-form" class="staff-scheduling-card">
          <h3 id="staff-scheduling-window-title">Add availability</h3>
          <div class="staff-scheduling-grid">
            <label>Availability type
              <select name="mode">
                <option value="weekly">Recurring weekly window</option>
                <option value="override">Replace this day's windows</option>
                <option value="available">Add an extra window</option>
                <option value="closed">Close a full day</option>
                <option value="unavailable">Block part of a day</option>
              </select>
            </label>
            <label data-window-fields="weekly">Day of week <select name="day"></select></label>
            <label data-window-fields="dated" hidden>Date <input name="date" type="date"></label>
            <label data-window-fields="dated" hidden>Through date <input name="through_date" type="date"></label>
            <label data-window-fields="timed">Start time <input name="start" type="time" required></label>
            <label data-window-fields="timed">End time <input name="end" type="time" required></label>
            <label>Time zone <input name="time_zone" list="staff-scheduling-time-zones" required></label>
            <label data-window-fields="weekly">Effective from <input name="effective_from" type="date"></label>
            <label data-window-fields="weekly">Effective through <input name="effective_until" type="date"></label>
            <label data-window-fields="dated" hidden>Reason <input name="reason" maxlength="1000" placeholder="Travel, holiday or family time"></label>
            <label class="staff-scheduling-check" data-window-fields="weekly"><input name="active" type="checkbox" checked> Window open for booking</label>
          </div>
          <div id="staff-scheduling-window-limits">
            <details>
              <summary>Booking limits and buffers</summary>
              <fieldset aria-label="Window booking settings">
                <div class="staff-scheduling-grid">
                  ${windowLimits.map(([name, label, min, max, placeholder]) =>
                    `<label>${label}<input name="${name}" type="number" min="${min}" max="${max}" placeholder="${placeholder}"></label>`).join('')}
                </div>
              </fieldset>
            </details>
          </div>
          <datalist id="staff-scheduling-time-zones"></datalist>
          <div class="staff-scheduling-actions">
            <button type="submit" class="primary-button compact">Save availability</button>
            <button type="button" class="secondary-button compact" id="staff-scheduling-new-window" hidden>Add another window</button>
            <button type="button" class="secondary-button compact" id="staff-scheduling-preview-removal" hidden>Preview removal</button>
          </div>
        </form>
        <form id="staff-scheduling-copy-form" class="staff-scheduling-card">
          <h3>Copy availability forward</h3>
          <p class="staff-scheduling-field-note">Copies the selected dates to the new dates and replaces any date-specific settings there.</p>
          <div class="staff-scheduling-grid">
            <label>Copy period <select name="days"><option value="1">One day</option><option value="7">One week</option></select></label>
            <label>Copy from <input name="source" type="date" required></label>
            <label>Copy to <input name="target" type="date" required></label>
          </div>
          <div class="staff-scheduling-actions">
            <button type="button" class="secondary-button compact" id="staff-scheduling-preview-copy">Preview copied availability</button>
            <button type="submit" class="secondary-button compact">Copy availability</button>
          </div>
        </form>
      </section>
      <section class="staff-scheduling-editor" id="staff-scheduling-purposes" aria-label="Call purposes" hidden>
        <div class="staff-scheduling-card">
          <h3>Call purposes</h3>
          <div id="staff-scheduling-purpose-list"></div>
          <div class="staff-scheduling-toolbar">
            <label>Meeting template <select id="staff-scheduling-purpose-template"><option value="">Custom call purpose</option></select></label>
            <button type="button" class="secondary-button compact" id="staff-scheduling-new-purpose">Add call purpose</button>
          </div>
        </div>
        <form id="staff-scheduling-purpose-form" class="staff-scheduling-card">
          <h3 id="staff-scheduling-purpose-title">New call purpose</h3>
          <div class="staff-scheduling-grid">
            <label>Name <input name="title" required maxlength="120"></label>
            <label>Description <textarea name="description" rows="2" maxlength="1000"></textarea></label>
            <label>Duration in minutes <input name="duration_minutes" type="number" min="5" max="720" value="30" required></label>
            <label>Location <input name="location" maxlength="500"></label>
            <label>Meeting link <input name="meeting_url" type="url" maxlength="1000"></label>
            <label>Buffer before in minutes <input name="buffer_before_minutes" type="number" min="0" max="480" value="0" required></label>
            <label>Buffer after in minutes <input name="buffer_after_minutes" type="number" min="0" max="480" value="0" required></label>
            <label>Minimum notice in minutes <input name="minimum_notice_minutes" type="number" min="0" max="129600" value="60" required></label>
            <label>Booking horizon in days <input name="booking_horizon_days" type="number" min="1" max="366" value="30" required></label>
            <label>Maximum bookings per host per day <input name="max_bookings_per_host_per_day" type="number" min="1" max="288" placeholder="No limit"></label>
          </div>
          <div class="staff-scheduling-grid">
            <fieldset id="staff-scheduling-purpose-hosts"><legend>Eligible hosts</legend></fieldset>
            <fieldset id="staff-scheduling-bookers"><legend>Who may book</legend></fieldset>
            <fieldset id="staff-scheduling-participants"><legend>Required participants</legend></fieldset>
          </div>
          <fieldset>
            <legend>Preparation questions</legend>
            <div class="staff-scheduling-repeated" data-repeat-list="preparation_questions"></div>
            <div class="staff-scheduling-actions"><button type="button" class="secondary-button compact" data-repeat="preparation_questions">Add question</button></div>
          </fieldset>
          <fieldset>
            <legend>Reminders</legend>
            <div class="staff-scheduling-repeated" data-repeat-list="reminders"></div>
            <div class="staff-scheduling-actions"><button type="button" class="secondary-button compact" data-repeat="reminders">Add reminder</button></div>
          </fieldset>
          <fieldset>
            <legend>Follow-up to-dos</legend>
            <div class="staff-scheduling-repeated" data-repeat-list="follow_up_tasks"></div>
            <div class="staff-scheduling-actions"><button type="button" class="secondary-button compact" data-repeat="follow_up_tasks">Add follow-up</button></div>
          </fieldset>
          <label class="staff-scheduling-check"><input name="active" type="checkbox"> Active for booking</label>
          <div class="staff-scheduling-actions"><button type="submit" class="primary-button compact">Save call purpose</button></div>
        </form>
      </section>
      <section class="staff-scheduling-card" aria-labelledby="staff-scheduling-preview-title">
        <h3 id="staff-scheduling-preview-title">Booking preview</h3>
        <div class="staff-scheduling-toolbar">
          <label id="staff-scheduling-preview-purpose-label">Call purpose <select id="staff-scheduling-preview-purpose"></select></label>
          <label>Dates starting <input id="staff-scheduling-preview-start" type="date" required></label>
          <button type="button" class="secondary-button compact" id="staff-scheduling-preview-button">Preview as Health Advocate</button>
        </div>
        <div id="staff-scheduling-preview" aria-live="polite" hidden></div>
      </section>
      <section class="staff-scheduling-notice" id="staff-scheduling-conflicts" aria-labelledby="staff-scheduling-conflicts-title" hidden>
        <h3 id="staff-scheduling-conflicts-title">Existing bookings are affected</h3>
        <p>Review these bookings and choose whether to keep them as scheduled and apply the change to future bookings.</p>
        <ul id="staff-scheduling-conflict-list"></ul>
        <div class="staff-scheduling-actions">
          <button type="button" class="secondary-button compact" id="staff-scheduling-keep-existing">Keep bookings and save</button>
          <button type="button" class="secondary-button compact" id="staff-scheduling-cancel-change">Cancel change</button>
        </div>
      </section>
    </div>`;

  const get = id => root.querySelector('#staff-scheduling-' + id);
  const availabilityForm = get('availability-form');
  const windowLimitPanel = get('window-limits');
  const purposeForm = get('purpose-form');
  const copyForm = get('copy-form');
  const hostSelect = get('host');
  const selectedHost = () => config?.hosts.find(host => host.user_id === hostSelect.value);
  const control = (form, name) => form.elements.namedItem(name);
  const value = (form, name) => control(form, name).value;
  const assign = (form, name, data) => { control(form, name).value = data ?? ''; };

  function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function action(text, run) {
    const button = node('button', text, 'secondary-button compact');
    button.type = 'button';
    button.addEventListener('click', run);
    return button;
  }

  function option(select, id, label) {
    const item = node('option', label);
    item.value = id;
    select.append(item);
  }

  function status(message, error = false) {
    get('status').textContent = message;
    get('status').dataset.error = String(error);
  }

  function formatter(zone) {
    if (!formatters.has(zone)) {
      formatters.set(zone, new Intl.DateTimeFormat('en-CA', {
        timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
      }));
    }
    return formatters.get(zone);
  }

  function wallTime(instant, zone) {
    const parts = Object.fromEntries(formatter(zone).formatToParts(new Date(instant)).map(part => [part.type, part.value]));
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
  }

  function addDays(day, days) {
    const result = new Date(`${day}T12:00:00Z`);
    result.setUTCDate(result.getUTCDate() + days);
    return result.toISOString().slice(0, 10);
  }

  function localInstant(day, time, zone, isEnd = false) {
    const clock = `${day}T${time.length === 5 ? time + ':00' : time}`;
    const nominal = Date.parse(clock + 'Z');
    const offsets = new Set([-36, 0, 36].map(hours => {
      const sample = nominal + hours * 3600000;
      return Date.parse(wallTime(sample, zone) + 'Z') - sample;
    }));
    const matches = [...offsets].map(offset => nominal - offset)
      .filter(instant => wallTime(instant, zone) === clock).sort((a, b) => a - b);
    if (!matches.length) throw new Error('This time falls in a clock change. Choose a different local time.');
    return new Date(isEnd ? matches.at(-1) : matches[0]).toISOString();
  }

  function today(zone) {
    return wallTime(Date.now(), zone).slice(0, 10);
  }

  function hostZone(host = selectedHost()) {
    return host?.time_zone || 'America/Chicago';
  }

  function currentWindows() {
    const host = selectedHost();
    return {
      rules: config.rules.filter(row => row.user_id === host?.user_id),
      exceptions: config.exceptions.filter(row => row.user_id === host?.user_id)
    };
  }

  function exceptionDisplay(row, zone) {
    const start = wallTime(row.starts_at, zone);
    const end = wallTime(row.ends_at, zone);
    const day = start.slice(0, 10);
    const closed = row.exception_type === 'unavailable' && start.endsWith('T00:00:00') && end.endsWith('T00:00:00');
    const through = closed ? addDays(end.slice(0, 10), -1) : end.slice(0, 10);
    return { day, through, start: start.slice(11, 16), end: end.slice(11, 16), mode: closed ? 'closed' : row.exception_type };
  }

  function appendEntry(list, label, buttons) {
    const entry = node('div', null, 'staff-scheduling-entry');
    const actions = node('div', null, 'staff-scheduling-actions');
    actions.append(...buttons);
    entry.append(node('span', label), actions);
    list.append(entry);
  }

  function renderWindows() {
    const weekly = get('weekly');
    const dated = get('dates');
    weekly.replaceChildren();
    dated.replaceChildren();
    const host = selectedHost();
    availabilityForm.hidden = !host?.can_edit;
    copyForm.hidden = !host?.can_edit;
    if (!host?.can_edit) {
      const message = host ? `${host.display_name} manages their own availability.` : 'No scheduling hosts have been configured.';
      weekly.append(node('p', message, 'staff-scheduling-empty'));
      return;
    }
    const { rules, exceptions } = currentWindows();
    if (!rules.some(rule => rule.active && (!rule.effective_until || rule.effective_until >= today(hostZone(host)))) &&
        !exceptions.some(row => row.exception_type !== 'unavailable' && Date.parse(row.ends_at) > Date.now())) {
      const message = node('p', `${host.display_name} has no open availability.`, 'staff-scheduling-empty');
      weekly.append(message);
      weekly.append(action('Add first window', () => editWindow(null, 'weekly', true)));
    }
    const zone = hostZone(host);
    const first = get('start-date').value || today(zone);
    const last = addDays(first, Number(get('period').value));
    for (const day of weekDays) {
      const section = node('section', null, 'staff-scheduling-day');
      const heading = node('h4', dayNames[day]);
      section.append(heading);
      for (const row of rules.filter(rule => rule.day_of_week === day)) {
        const dates = row.effective_from || row.effective_until
          ? ` · ${row.effective_from || 'Any start'} to ${row.effective_until || 'open-ended'}` : '';
        const state = row.active ? '' : ' · Closed';
        const controls = [action('Edit', () => editWindow(row, 'weekly', true)),
          action('Remove', () => saveAvailability({ host_user_id: host.user_id, delete_rule_ids: [row.id] }))];
        appendEntry(section, `${row.start_time.slice(0, 5)}–${row.end_time.slice(0, 5)} ${row.time_zone}${dates}${state}`, controls);
      }
      const add = action('Add window', () => {
        editWindow(null, 'weekly', true);
        assign(availabilityForm, 'day', day);
      });
      add.setAttribute('aria-label', `Add ${dayNames[day]} window`);
      section.append(add);
      weekly.append(section);
    }
    const labels = { override: 'Replacement window', available: 'Extra window', unavailable: 'Partial closure', closed: 'Closed' };
    for (const row of exceptions) {
      const local = exceptionDisplay(row, row.time_zone || zone);
      const hostDates = row.time_zone && row.time_zone !== zone ? exceptionDisplay(row, zone) : local;
      if (hostDates.through < first || hostDates.day >= last) continue;
      const dates = local.through === local.day ? local.day : `${local.day}–${local.through}`;
      const times = local.mode === 'closed' ? '' : ` · ${local.start}–${local.end}`;
      const timeZone = row.time_zone && row.time_zone !== zone ? ` · ${row.time_zone}` : '';
      const reason = row.reason ? ` · ${row.reason}` : '';
      const controls = [action('Edit', () => editWindow(row, local.mode, true)),
        action('Remove', () => saveAvailability({ host_user_id: host.user_id, delete_exception_ids: [row.id] }))];
      appendEntry(dated, `${dates} · ${labels[local.mode]}${times}${timeZone}${reason}`, controls);
    }
    if (!dated.childElementCount) dated.append(node('p', 'No date-specific changes in this period.', 'staff-scheduling-empty'));
    dated.append(action('Add a date-specific change', () => editWindow(null, 'override', true)));
  }

  function setWindowFields() {
    const mode = value(availabilityForm, 'mode');
    const weekly = mode === 'weekly';
    for (const label of availabilityForm.querySelectorAll('[data-window-fields]')) {
      const group = label.dataset.windowFields;
      label.hidden = (group === 'weekly' && !weekly) || (group === 'dated' && weekly) || (group === 'timed' && mode === 'closed');
      label.firstElementChild.disabled = label.hidden;
    }
    control(availabilityForm, 'date').required = !weekly;
    windowLimitPanel.hidden = !openingModes.has(mode);
    windowLimitPanel.querySelector('fieldset').disabled = windowLimitPanel.hidden;
  }

  function editWindow(row = null, mode = 'weekly', focus = false) {
    clearConflict();
    clearPreview();
    availabilityId = row?.id ?? null;
    availabilityKind = row && (mode === 'weekly' ? 'rule' : 'exception');
    availabilityForm.reset();
    get('window-title').textContent = row ? 'Edit availability' : 'Add availability';
    get('new-window').hidden = !row;
    get('preview-removal').hidden = !row;
    const zone = row?.time_zone || hostZone();
    const date = get('start-date').value || today(zone);
    assign(availabilityForm, 'mode', mode);
    assign(availabilityForm, 'time_zone', zone);
    assign(availabilityForm, 'date', date);
    assign(availabilityForm, 'day', new Date(`${date}T12:00:00Z`).getUTCDay());
    assign(availabilityForm, 'start', '09:00');
    assign(availabilityForm, 'end', '17:00');
    if (row && mode === 'weekly') {
      for (const field of ['start', 'end']) assign(availabilityForm, field, row[`${field}_time`]);
      for (const field of ['effective_from', 'effective_until']) assign(availabilityForm, field, row[field]);
      assign(availabilityForm, 'day', row.day_of_week);
      control(availabilityForm, 'active').checked = row.active;
    } else if (row) {
      const existing = exceptionDisplay(row, zone);
      assign(availabilityForm, 'date', existing.day);
      assign(availabilityForm, 'start', existing.start);
      assign(availabilityForm, 'end', existing.end);
      assign(availabilityForm, 'through_date', existing.through);
      assign(availabilityForm, 'reason', row.reason);
    }
    for (const name of windowLimitNames) assign(availabilityForm, name, row?.[name]);
    windowLimitPanel.querySelector('details').open = windowLimitNames.some(name => row?.[name] != null);
    setWindowFields();
    if (focus) control(availabilityForm, 'mode').focus();
  }

  function availabilityChange() {
    const owner = selectedHost();
    if (!owner?.can_edit) throw new Error('Select a host you can manage.');
    const form = availabilityForm;
    const mode = value(form, 'mode');
    const start = value(form, 'start');
    const end = value(form, 'end');
    const zone = value(form, 'time_zone').trim();
    try { formatter(zone); } catch { throw new Error('Enter a valid time zone, such as America/Chicago.'); }
    const change = { host_user_id: owner.user_id };
    const limits = openingModes.has(mode) ? Object.fromEntries(windowLimitNames.map(name => {
      const field = value(form, name);
      return [name, field === '' ? null : Number(field)];
    })) : {};
    const nextKind = mode === 'weekly' ? 'rule' : 'exception';
    const keepingId = nextKind === availabilityKind;
    if (availabilityId && !keepingId) change[`delete_${availabilityKind}_ids`] = [availabilityId];
    if (mode === 'weekly') {
      if (!start || !end || end <= start) throw new Error('Set an end time after the start time.');
      const from = value(form, 'effective_from');
      const through = value(form, 'effective_until');
      if (from && through && through < from) throw new Error('The effective end date must be on or after the start date.');
      change.rules = [{
        id: keepingId ? availabilityId : undefined,
        day_of_week: Number(value(form, 'day')),
        start_time: start,
        end_time: end,
        time_zone: zone,
        active: control(form, 'active').checked,
        effective_from: from || null,
        effective_until: through || null,
        ...limits
      }];
      return change;
    }
    const date = value(form, 'date');
    const through = value(form, 'through_date') || date;
    if (!date || through < date || date < today(zone)) throw new Error('Choose dates from today onward in chronological order.');
    const closed = mode === 'closed';
    if (!closed && (!start || !end)) throw new Error('Enter a start and end time.');
    const startsAt = localInstant(date, closed ? '00:00' : start, zone);
    const endsAt = localInstant(closed ? addDays(through, 1) : through, closed ? '00:00' : end, zone, true);
    if (endsAt <= startsAt) throw new Error('Set an end time after the start time.');
    change.exceptions = [{
      id: keepingId ? availabilityId : undefined,
      starts_at: startsAt,
      ends_at: endsAt,
      time_zone: zone,
      exception_type: closed ? 'unavailable' : mode,
      reason: value(form, 'reason').trim() || null,
      ...limits
    }];
    return change;
  }

  function intervalForDay(day, zone) {
    return {
      start: localInstant(day, '00:00', zone),
      end: localInstant(addDays(day, 1), '00:00', zone)
    };
  }

  function copiedWindow(start, end, type, source, zone) {
    const limits = openingModes.has(type) ? Object.fromEntries(windowLimitNames.map(name => [name, source[name] ?? null])) : {};
    return { starts_at: start, ends_at: end, time_zone: zone, exception_type: type, reason: source.reason ?? null, ...limits };
  }

  function copyChange() {
    const host = selectedHost();
    if (!host?.can_edit) throw new Error('Select a host you can manage.');
    const zone = hostZone(host);
    const source = value(copyForm, 'source');
    const target = value(copyForm, 'target');
    const days = Number(value(copyForm, 'days'));
    if (!source || !target || target < today(zone) || target < addDays(source, days)) {
      throw new Error('Choose a destination after the source period, starting today or later.');
    }
    const dayShift = (Date.parse(target) - Date.parse(source)) / 86400000;
    const { rules, exceptions } = currentWindows();
    const targetStart = intervalForDay(target, zone).start;
    const targetEnd = intervalForDay(addDays(target, days - 1), zone).end;
    const overlapping = (rows, start, end) => rows.filter(row =>
      Date.parse(row.starts_at) < Date.parse(end) && Date.parse(row.ends_at) > Date.parse(start));
    const replace = overlapping(exceptions, targetStart, targetEnd);
    const copied = [];
    // Preserve the portions of existing exceptions outside the destination dates.
    for (const row of replace) {
      const originalZone = row.time_zone || zone;
      if (Date.parse(row.starts_at) < Date.parse(targetStart)) copied.push(copiedWindow(row.starts_at, targetStart, row.exception_type, row, originalZone));
      if (Date.parse(row.ends_at) > Date.parse(targetEnd)) copied.push(copiedWindow(targetEnd, row.ends_at, row.exception_type, row, originalZone));
    }
    for (let offset = 0; offset < days; offset += 1) {
      const from = addDays(source, offset);
      const to = addDays(target, offset);
      const sourceDay = intervalForDay(from, zone);
      const destination = intervalForDay(to, zone);
      const sourceExceptions = overlapping(exceptions, sourceDay.start, sourceDay.end);
      const copy = (start, end, type, row) => {
        start = new Date(start).toISOString();
        end = new Date(end).toISOString();
        if (start >= sourceDay.end || end <= sourceDay.start) return;
        const windowZone = row.time_zone || zone;
        const shift = (instant, isEnd) => {
          const local = wallTime(instant, windowZone);
          return localInstant(addDays(local.slice(0, 10), dayShift), local.slice(11), windowZone, isEnd);
        };
        const shiftedStart = start < sourceDay.start ? destination.start : shift(start, false);
        const shiftedEnd = end > sourceDay.end ? destination.end : shift(end, true);
        const startsAt = shiftedStart < destination.start ? destination.start : shiftedStart;
        const endsAt = shiftedEnd > destination.end ? destination.end : shiftedEnd;
        if (startsAt < endsAt) copied.push(copiedWindow(startsAt, endsAt, type, row, windowZone));
      };
      const firstAdded = copied.length;
      if (!sourceExceptions.some(row => row.exception_type === 'override')) {
        for (const rule of rules.filter(row => row.active)) {
          const { time_zone: ruleZone } = rule;
          const ruleDates = new Set([wallTime(sourceDay.start, ruleZone).slice(0, 10),
            wallTime(Date.parse(sourceDay.end) - 1, ruleZone).slice(0, 10)]);
          for (const localDay of ruleDates) {
            if (new Date(`${localDay}T12:00:00Z`).getUTCDay() !== rule.day_of_week ||
              (rule.effective_from && localDay < rule.effective_from) || (rule.effective_until && localDay > rule.effective_until)) continue;
            copy(localInstant(localDay, rule.start_time, ruleZone), localInstant(localDay, rule.end_time, ruleZone, true), 'override', rule);
          }
        }
      }
      for (const row of sourceExceptions) copy(row.starts_at, row.ends_at, row.exception_type, row);
      if (!copied.slice(firstAdded).some(row => row.exception_type === 'override')) {
        // A source with extra openings and no underlying weekly window is reproduced with replacement windows.
        const extra = copied.slice(firstAdded).filter(row => row.exception_type === 'available');
        for (const row of extra) row.exception_type = 'override';
        if (!extra.length) copied.push(copiedWindow(destination.start, destination.end, 'unavailable', { reason: 'Copied closed day' }, zone));
      }
    }
    return { host_user_id: host.user_id, exceptions: copied, delete_exception_ids: replace.map(row => row.id) };
  }

  const purposeNumbers = ['duration_minutes', 'buffer_before_minutes', 'buffer_after_minutes',
    'minimum_notice_minutes', 'booking_horizon_days', 'max_bookings_per_host_per_day'];
  const repeatFields = {
    preparation_questions: [['label', 'Question', 'text'], ['required', 'Required answer', 'checkbox']],
    reminders: [['minutes_before', 'Minutes before booking', 'number', 1, 43200, 60]],
    follow_up_tasks: [['title', 'To-do title', 'text'], ['assignee_role', 'Assign to', { advocate: roles.advocate, host: roles.host }],
      ['due_offset_minutes', 'Minutes after booking starts', 'number', 0, 525600, 0], ['instructions', 'Instructions', 'text']]
  };
  const repeatLimits = { preparation_questions: 30, reminders: 10, follow_up_tasks: 30 };

  function check(parent, name, key, label, checked = false) {
    const wrapper = node('label', null, 'staff-scheduling-check');
    const field = node('input');
    field.type = 'checkbox';
    field.name = name;
    field.value = key;
    field.checked = checked;
    wrapper.append(field, document.createTextNode(label));
    parent.append(wrapper);
    return field;
  }

  function addRepeat(group, record = {}, focus = false) {
    const list = purposeForm.querySelector(`[data-repeat-list="${group}"]`);
    const add = purposeForm.querySelector(`[data-repeat="${group}"]`);
    if (list.childElementCount >= repeatLimits[group]) return;
    const row = node('div', null, 'staff-scheduling-repeat-row');
    if (record.key) row.dataset.key = record.key;
    for (const [key, caption, type, minimum, maximum, initial] of repeatFields[group]) {
      const wrapper = node('label');
      const field = node(typeof type === 'object' ? 'select' : 'input');
      field.dataset.field = key;
      if (typeof type === 'object') {
        for (const [code, label] of Object.entries(type)) option(field, code, label);
      } else {
        field.type = type;
        if (type === 'number') {
          field.min = minimum;
          field.max = maximum;
          field.value = initial;
        } else if (type === 'text') field.maxLength = key === 'instructions' ? 4000 : 240;
      }
      if (type === 'checkbox') {
        wrapper.className = 'staff-scheduling-check';
        field.checked = Boolean(record[key]);
        wrapper.append(field, document.createTextNode(caption));
      } else {
        if (record[key] != null) field.value = record[key];
        field.required = key !== 'instructions';
        wrapper.append(document.createTextNode(caption), field);
      }
      row.append(wrapper);
    }
    const singular = { preparation_questions: 'question', reminders: 'reminder', follow_up_tasks: 'follow-up' };
    row.append(action(`Remove ${singular[group]}`, () => { row.remove(); add.disabled = false; draftChanged(); }));
    list.append(row);
    add.disabled = list.childElementCount >= repeatLimits[group];
    if (focus) row.querySelector('input, select').focus();
  }

  function editPurpose(row = null, clone = false, focus = false, template = null) {
    clearConflict();
    clearPreview();
    purposeForm.reset();
    purposeId = clone ? null : row?.id ?? null;
    purposeKey = clone ? null : row?.purpose_key ?? null;
    get('purpose-title').textContent = clone ? 'Clone call purpose' : row ? 'Edit call purpose' : 'New call purpose';
    if (row) {
      for (const name of ['title', 'description', 'location', 'meeting_url', ...purposeNumbers]) assign(purposeForm, name, row[name]);
      assign(purposeForm, 'title', clone ? row.title.slice(0, 113) + ' (copy)' : row.title);
      control(purposeForm, 'active').checked = !clone && row.active;
    } else if (template) {
      assign(purposeForm, 'title', template.title);
      if (template.duration) assign(purposeForm, 'duration_minutes', template.duration);
    }
    for (const [id, labels, name, active] of [
      ['bookers', bookers, 'bookable_by', row?.bookable_by || template?.bookableBy || ['advocate']],
      ['participants', roles, 'required_participants', row?.required_participants || ['client', 'host']]
    ]) {
      const group = get(id);
      group.querySelectorAll('label').forEach(label => label.remove());
      for (const [key, label] of Object.entries(labels)) check(group, name, key, label, active.includes(key));
    }
    for (const name of ['client', 'host']) {
      const required = purposeForm.querySelector(`[name="required_participants"][value="${name}"]`);
      required.checked = true;
      required.disabled = true;
    }
    const group = get('purpose-hosts');
    group.querySelectorAll('label').forEach(label => label.remove());
    const hostIds = row?.eligible_host_ids || [];
    const either = check(group, 'either_founder', 'yes', 'Either founder', !hostIds.length);
    const hosts = config.hosts.map(host => check(group, 'eligible_host_ids', host.user_id,
      host.display_name, hostIds.includes(host.user_id)));
    const enableHosts = () => { for (const host of hosts) host.disabled = either.checked; };
    either.addEventListener('change', enableHosts);
    enableHosts();
    for (const key of Object.keys(repeatFields)) {
      purposeForm.querySelector(`[data-repeat-list="${key}"]`).replaceChildren();
      purposeForm.querySelector(`[data-repeat="${key}"]`).disabled = false;
      for (const entry of row?.[key] || []) addRepeat(key, entry);
    }
    if (focus) control(purposeForm, 'title').focus();
  }

  function slug(text) {
    const key = text.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    if (!key) return 'call';
    return (/^[a-z][a-z0-9_]/.test(key) ? key : `call_${key}`).slice(0, 63);
  }

  function nextKey(label, used) {
    const base = slug(label);
    let key = base;
    for (let i = 2; used.has(key); i += 1) {
      const suffix = `_${i}`;
      key = base.slice(0, 63 - suffix.length) + suffix;
    }
    used.add(key);
    return key;
  }

  function repeatedValues(name) {
    const rows = purposeForm.querySelectorAll(`[data-repeat-list="${name}"] .staff-scheduling-repeat-row`);
    const keys = new Set(Array.from(rows, row => row.dataset.key).filter(Boolean));
    return [...rows].map(row => {
      const result = Object.fromEntries([...row.querySelectorAll('[data-field]')].map(field => [field.dataset.field,
        field.type === 'checkbox' ? field.checked : field.type === 'number' ? Number(field.value) : field.value.trim()]));
      if (name === 'preparation_questions') result.key = row.dataset.key || nextKey(result.label, keys);
      if ((name === 'preparation_questions' && !result.label) || (name === 'follow_up_tasks' && !result.title)) {
        throw new Error('Enter a title for every preparation question and follow-up to-do.');
      }
      return result;
    });
  }

  function purposeChange() {
    const read = name => value(purposeForm, name).trim();
    const checked = name => [...purposeForm.querySelectorAll(`[name="${name}"]:checked`)].map(field => field.value);
    const title = read('title');
    const anyone = control(purposeForm, 'either_founder').checked;
    const hostIds = anyone ? [] : checked('eligible_host_ids');
    const audiences = checked('bookable_by');
    const meetingUrl = read('meeting_url');
    if (!title) throw new Error('Enter a name for the call purpose.');
    if (!anyone && !hostIds.length) throw new Error('Select either founder or at least one named host.');
    if (!audiences.length) throw new Error('Select who can book this purpose.');
    if (meetingUrl && !/^https:\/\/\S+$/.test(meetingUrl)) throw new Error('Enter an HTTPS meeting link.');
    return { purpose: {
      id: purposeId || undefined,
      purpose_key: purposeKey || nextKey(title, new Set(config.purposes.map(row => row.purpose_key))),
      title,
      description: read('description'),
      location: read('location') || null,
      meeting_url: meetingUrl || null,
      active: control(purposeForm, 'active').checked,
      eligible_host_ids: hostIds,
      bookable_by: audiences,
      required_participants: checked('required_participants'),
      ...Object.fromEntries(purposeNumbers.map(name => [name, read(name) ? Number(read(name)) : null])),
      ...Object.fromEntries(Object.keys(repeatFields).map(name => [name, repeatedValues(name)]))
    } };
  }

  function renderPurposes() {
    const list = get('purpose-list');
    list.replaceChildren();
    if (!config.purposes.length) list.append(node('p', 'No call purposes have been created.', 'staff-scheduling-empty'));
    for (const row of config.purposes) {
      const toggle = row.active ? 'Deactivate' : 'Reactivate';
      appendEntry(list, `${row.title} · ${row.duration_minutes} min · ${row.active ? 'Active' : 'Inactive'}`, [
        action('Edit', () => editPurpose(row, false, true)),
        action('Clone', () => editPurpose(row, true, true)),
        action(toggle, () => save({ purpose: { ...row, active: !row.active } }, 'Call purpose updated.'))
      ]);
    }
    const select = get('preview-purpose');
    const selected = select.value;
    select.replaceChildren();
    for (const row of config.purposes.filter(purpose => purpose.bookable_by?.includes('advocate'))) option(select, row.id, row.title);
    if ([...select.options].some(item => item.value === selected)) select.value = selected;
  }

  function selectHost(resetDates = false) {
    const start = today(hostZone());
    if (resetDates) {
      get('start-date').value = start;
      get('preview-start').value = start;
      assign(copyForm, 'source', start);
      assign(copyForm, 'target', addDays(start, Number(value(copyForm, 'days'))));
    }
    editWindow();
    renderWindows();
  }

  function render(next, firstLoad) {
    config = { hosts: [], purposes: [], rules: [], exceptions: [], ...next };
    const before = hostSelect.value || portal.currentUserId();
    hostSelect.replaceChildren();
    for (const host of config.hosts) option(hostSelect, host.user_id, host.display_name);
    if (config.hosts.some(host => host.user_id === before)) hostSelect.value = before;
    renderPurposes();
    if (firstLoad) {
      switchEditor('availability');
      selectHost(true);
      editPurpose();
    } else {
      renderWindows();
    }
    root.hidden = false;
  }

  function switchEditor(editor) {
    currentEditor = editor;
    for (const button of root.querySelectorAll('[data-editor]')) {
      const active = button.dataset.editor === editor;
      button.setAttribute('aria-pressed', String(active));
      document.getElementById(button.getAttribute('aria-controls')).hidden = !active;
    }
    get('preview-purpose-label').hidden = editor === 'purposes';
    clearPreview();
    clearConflict();
    status('');
  }

  async function rpc(name, args) {
    const { data, error } = await client.rpc(`rva_scheduling_${name}`, args);
    if (error) throw new Error(error.message || 'Scheduling request failed.');
    return data;
  }

  function clearConflict() {
    conflict = null;
    get('conflicts').hidden = true;
    get('conflict-list').replaceChildren();
  }

  let draftVersion = 0;
  function clearPreview() {
    draftVersion += 1;
    get('preview').replaceChildren();
    get('preview').hidden = true;
  }

  function draftChanged() {
    clearConflict();
    clearPreview();
    status('');
  }

  function beginOperation() {
    if (operation || !config) return null;
    operation = { user: loadedUser, version: draftVersion };
    root.inert = true;
    return operation;
  }

  function current(request) {
    return request === operation && request.user === portal.currentUserId();
  }

  function finishOperation(request) {
    if (operation !== request) return;
    operation = null;
    root.inert = false;
  }

  function showConflict(rows, change, success) {
    conflict = { rows, change, success };
    const formatted = rows.map(row => node('li', `${row.person_name || 'Booking'} · ${dateTime.format(new Date(row.scheduled_start))}`));
    get('conflict-list').replaceChildren(...formatted);
    get('conflicts').hidden = false;
  }

  async function save(change, success, confirmed = null) {
    const request = beginOperation();
    if (!request) return;
    clearConflict();
    clearPreview();
    status('Saving scheduling settings…');
    try {
      const result = await rpc('save_config', {
        p_change: confirmed ? { ...change, confirmed_conflict_ids: confirmed } : change,
        p_keep_existing: Boolean(confirmed)
      });
      if (!current(request)) return;
      if (result?.conflicts?.length && !result.saved) {
        showConflict(result.conflicts, change, success);
        status('Review the affected bookings before saving.');
        return;
      }
      if (!result?.saved) throw new Error('The scheduling change was not saved.');
      status(success);
      try {
        const next = await rpc('get_config');
        if (!current(request)) return;
        render(next, false);
        if (change.purpose) editPurpose(config.purposes.find(row => row.id === result.purpose_id || row.purpose_key === change.purpose.purpose_key));
        if (change.host_user_id) editWindow();
      } catch {
        if (current(request)) status(`${success} Refresh the page to see the updated settings.`, true);
      }
    } catch (error) {
      if (current(request)) status(error.message, true);
    } finally {
      finishOperation(request);
      if (conflict) get('keep-existing').focus();
    }
  }

  function saveAvailability(change) {
    return save(change, 'Availability updated.');
  }

  async function preview(readChange = null) {
    if (operation || !config) return;
    const display = window.RVA_BOOKING_PREVIEW;
    if (!display) {
      status('The booking preview could not load. Refresh the page and try again.', true);
      return;
    }
    const inPurpose = currentEditor === 'purposes';
    let change;
    let purpose;
    let from;
    let through;
    try {
      if (inPurpose) {
        if (!purposeForm.reportValidity()) return;
        change = purposeChange();
        purpose = change.purpose;
        if (!purpose.bookable_by.includes('advocate')) throw new Error('Allow Health Advocates to book this purpose to see their booking preview.');
      } else {
        const host = selectedHost();
        if (!host?.can_edit || (!readChange && !availabilityForm.reportValidity())) return;
        purpose = config.purposes.find(row => row.id === get('preview-purpose').value);
        if (!purpose) throw new Error('Create a Health Advocate call purpose to preview availability.');
        change = { ...(readChange ? readChange() : availabilityChange()), preview_purpose_id: purpose.id };
      }
      const date = get('preview-start').value;
      if (!date) throw new Error('Choose a date to start the booking preview.');
      const zone = hostZone();
      from = localInstant(date, '00:00', zone);
      through = localInstant(addDays(date, inPurpose ? 7 : Number(get('period').value)), '00:00', zone);
    } catch (error) {
      status(error.message, true);
      return;
    }
    clearPreview();
    const request = beginOperation();
    status('Checking the booking preview…');
    try {
      const result = await rpc('preview_config', { p_change: change, p_range_start: from, p_range_end: through });
      if (!current(request) || request.version !== draftVersion) return;
      const eligible = purpose.eligible_host_ids || [];
      const hosts = config.hosts.filter(host => eligible.length ? eligible.includes(host.user_id) : host.host_type === 'founder');
      const panel = get('preview');
      display.render(panel, { purpose, hosts, slots: result?.slots || [] });
      panel.hidden = false;
      const count = result?.conflicts?.length || 0;
      status(count ? `Preview ready. Saving this draft would affect ${count} existing ${count === 1 ? 'booking' : 'bookings'}.` : 'Preview ready.');
    } catch (error) {
      if (current(request)) status(error.message, true);
    } finally {
      finishOperation(request);
    }
  }

  function reset() {
    loadSequence += 1;
    config = null;
    loadedUser = null;
    pendingUser = null;
    operation = null;
    root.inert = false;
    root.hidden = true;
    clearConflict();
    clearPreview();
    hostSelect.replaceChildren();
    for (const id of ['weekly', 'dates', 'purpose-list', 'preview-purpose']) get(id).replaceChildren();
    availabilityForm.reset();
    purposeForm.reset();
    for (const id of ['purpose-hosts', 'bookers', 'participants']) get(id).querySelectorAll('label').forEach(label => label.remove());
    for (const list of purposeForm.querySelectorAll('[data-repeat-list]')) list.replaceChildren();
    copyForm.reset();
    status('');
  }

  async function load() {
    const user = portal.currentUserId?.();
    if (!user || user === loadedUser || user === pendingUser) return;
    reset();
    pendingUser = user;
    const request = loadSequence;
    try {
      const next = await rpc('get_config');
      if (request !== loadSequence || portal.currentUserId() !== user) return;
      render(next, true);
      loadedUser = user;
    } catch {
      // The role-scoped RPC denies other staff. Keep the editing surface hidden in that session.
      if (request === loadSequence) root.hidden = true;
    } finally {
      if (request === loadSequence) pendingUser = null;
    }
  }

  const day = control(availabilityForm, 'day');
  for (const weekday of weekDays) option(day, weekday, dayNames[weekday]);
  const purposeTemplate = get('purpose-template');
  for (const [key, template] of Object.entries(purposeTemplates)) option(purposeTemplate, key, template.label);
  for (const zone of Intl.supportedValuesOf?.('timeZone') || ['America/Chicago', 'America/New_York', 'America/Denver', 'America/Los_Angeles', 'UTC']) {
    option(get('time-zones'), zone, zone);
  }
  for (const button of root.querySelectorAll('[data-editor]')) button.addEventListener('click', () => switchEditor(button.dataset.editor));
  for (const button of purposeForm.querySelectorAll('[data-repeat]')) button.addEventListener('click', () => {
    addRepeat(button.dataset.repeat, {}, true);
    draftChanged();
  });
  for (const form of [availabilityForm, purposeForm, copyForm]) form.addEventListener('input', draftChanged);
  hostSelect.addEventListener('change', () => selectHost(true));
  get('period').addEventListener('change', renderWindows);
  get('start-date').addEventListener('change', renderWindows);
  get('preview-purpose').addEventListener('change', clearPreview);
  get('preview-start').addEventListener('change', clearPreview);
  control(availabilityForm, 'mode').addEventListener('change', setWindowFields);
  get('new-window').addEventListener('click', () => editWindow(null, 'weekly', true));
  get('new-purpose').addEventListener('click', () => editPurpose(null, false, true, purposeTemplates[purposeTemplate.value]));
  get('preview-button').addEventListener('click', () => preview());
  get('preview-copy').addEventListener('click', () => preview(copyChange));
  get('preview-removal').addEventListener('click', () => preview(() => ({
    host_user_id: selectedHost().user_id,
    [`delete_${availabilityKind}_ids`]: [availabilityId]
  })));
  get('keep-existing').addEventListener('click', () => {
    if (conflict) save(conflict.change, conflict.success, conflict.rows.map(row => row.id));
  });
  get('cancel-change').addEventListener('click', () => { clearConflict(); status('Change cancelled.'); });

  for (const [form, read, message] of [[availabilityForm, availabilityChange, 'Availability updated.'],
    [purposeForm, purposeChange, 'Call purpose saved.'], [copyForm, copyChange, 'Availability copied.']]) {
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (operation || !form.reportValidity()) return;
      try { save(read(), message); } catch (error) { status(error.message, true); }
    });
  }
  document.addEventListener('ra:staff-access-reset', reset);
  document.addEventListener('ra:scheduling-access', event => {
    if (event.detail?.configure === true) void load();
    else reset();
  });
})();
