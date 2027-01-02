(() => {
  'use strict';

  const client = window.RA_PORTAL?.authClient;
  const byId = id => document.getElementById(id);
  const panel = byId('client-health-mission');
  if (!client || !panel) return;

  const form = byId('client-health-mission-form');
  const start = byId('client-health-mission-start');
  const stages = byId('client-health-mission-stages');
  const message = byId('client-health-mission-status');
  const save = form.querySelector('button[type="submit"]');
  const stageDays = [10, 20, 30, 40];
  const nativeSizing = window.CSS?.supports('field-sizing', 'content');
  const details = byId('client-health-mission-details');
  const summary = details.querySelector('summary');
  const heading = summary.textContent;
  const dateHint = node('small');
  dateHint.id = 'mission-date-hint';
  dateHint.setAttribute('aria-live', 'polite');
  start.closest('label').after(dateHint);
  start.setAttribute('aria-describedby', dateHint.id);
  start.min = '0001-01-01';
  start.max = '9999-11-22';
  let scope;

  function node(kind, text) {
    const element = document.createElement(kind);
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function clear() {
    scope = undefined;
    panel.hidden = true;
    details.open = false;
    summary.textContent = heading;
    start.value = '';
    stages.replaceChildren();
    message.textContent = '';
  }

  async function rpc(operation, args) {
    const { data, error } = await client.rpc(operation, args);
    if (error) throw error;
    return data;
  }

  // Older browsers need a new measurement when the drawer becomes visible,
  // when columns reflow and when the server returns a saved mission.
  function fit(input) {
    if (nativeSizing || !input.clientWidth) return;
    input.style.height = 'auto';
    const borders = input.offsetHeight - input.clientHeight;
    input.style.height = (input.scrollHeight + borders) + 'px';
  }

  function fitAll() {
    if (!nativeSizing && details.open) stages.querySelectorAll('textarea').forEach(fit);
  }

  if (!nativeSizing) {
    details.addEventListener('toggle', fitAll);
    // Web fonts can change line wrapping without changing the grid width.
    document.fonts?.addEventListener('loadingdone', fitAll);
    if (window.ResizeObserver) {
      let width;
      new ResizeObserver(([entry]) => {
        if (width === entry.contentRect.width) return;
        width = entry.contentRect.width;
        fitAll();
      }).observe(stages);
    } else {
      window.addEventListener('resize', fitAll);
    }
  }

  function field(label, value, limit, required = true) {
    const caption = node('label');
    const input = node('textarea');
    input.rows = 2;
    input.required = required;
    if (typeof value === 'string') input.defaultValue = value.replace(/\r\n?/g, '\n');
    input.addEventListener('input', () => {
      // Match Postgres char_length and keep oversized pastes visible for editing.
      const excess = Array.from(input.value).length - limit;
      input.setCustomValidity(excess > 0 ? `Remove ${excess} character${excess === 1 ? '' : 's'} to save.` : '');
      fit(input);
    });
    caption.append(node('span', label), input);
    return { caption, input };
  }

  function canReviseMission(data) {
    return data.state === 'active' && data.revision != null;
  }

  function previewDate() {
    const data = scope?.data;
    dateHint.hidden = !scope?.editStart || data.state !== 'active' || !start.value || start.value === data.starts_on;
    if (dateHint.hidden) return;
    const day = 1 + (Date.parse(data.today) - start.valueAsNumber) / 86400000;
    const effect = day > 40 ? 'This date will end the mission and lock further edits.'
      : day < 1 ? 'This date will move the mission back to Upcoming. Some edits may lock until Day 1.'
      : `Today will be Day ${day} of 40.`;
    dateHint.textContent = effect + ' Saved check-ins keep their original dates.';
  }
  start.addEventListener('input', previewDate);

  function stage(data, day, row) {
    const group = node('fieldset');
    const target = field('Target', row?.target, 2000);
    const active = canReviseMission(data);
    const manage = data.can_manage === true && data.state !== 'ended' && (data.state !== 'active' || active);
    const canReview = data.can_view_completion === true;
    const revise = active && manage && canReview && row?.can_revise === true &&
      (row.status === 'active' || row.status === 'upcoming');
    const editStage = manage && (row ? row.can_edit === true && row.status !== 'elapsed' &&
      (row.status !== 'active' || canReview) : !data.milestones.length);
    // Only the assigned coach gets this explicit grant. It does not
    // unlock private progress, dates, notes or elapsed habits.
    const content = active && manage && data.can_edit_content === true;
    const editHabits = revise || editStage || (content && row.status === 'active');
    // A coach can correct a past target without reopening the habits or notes.
    const editTarget = content || (active && row?.can_edit_target !== undefined
      ? manage && canReview && row.can_edit_target === true : editStage);
    const title = day === 40 ? 'Day 40 end goal' : `Day ${day}`;
    const phase = active && { elapsed: 'Past', active: 'Current', upcoming: 'Upcoming' }[row?.status];
    group.append(node('legend', phase ? title + ' · ' + phase : title), target.caption);
    const editable = editTarget || editHabits;
    target.input.disabled = !editTarget;
    if (manage && !editHabits) {
      group.append(node('small', editTarget ? 'Habits and notes are locked for this milestone.' : 'This milestone is locked.'));
    } else if ((revise || content) && row.status === 'active') {
      group.append(node('small', (editTarget ? '' : 'The target is locked. ') + 'Saved check-ins stay with each habit.'));
    }
    const notes = {};
    if (revise || (data.state !== 'upcoming' && (row?.focus_areas || row?.recommendations))) {
      for (const [key, label] of [['focus_areas', 'Focus areas'], ['recommendations', 'Recommendations']]) {
        const note = field(label, row?.[key], 2000, false);
        note.input.disabled = !revise;
        group.append(note.caption);
        notes[key] = note.input;
      }
    }
    const habits = Array.from({ length: 4 }, (_, index) => {
      const existing = row?.habits?.[index];
      const habit = field(`Non-negotiable habit ${index + 1}`, existing?.title, 1000);
      habit.input.disabled = !editHabits;
      if (data.can_view_completion === true && Number.isInteger(existing?.completed_days)) {
        habit.caption.append(node('small', `${existing.completed_days} of ${existing.target_days} days completed`));
      }
      group.append(habit.caption);
      return habit.input;
    });
    group.disabled = !editable;
    return { day, group, target: target.input, habits, editable, notes, original: row };
  }

  // The active writer compares one revision across all four milestones. A
  // textarea normalizes line endings, so keep untouched server text verbatim.
  function milestone({ day, target, habits, original, notes }, data) {
    if (!canReviseMission(data)) {
      return { day, target: target.value.trim(), habits: habits.map(habit => habit.value.trim()) };
    }
    const text = (input, previous) => !input || input.matches(':disabled') || input.value === input.defaultValue
      ? previous : input.value.trim();
    return {
      day, revision: data.revision, target: text(target, original.target),
      habits: habits.map((habit, index) => text(habit, original.habits[index].title)),
      focus_areas: text(notes.focus_areas, original.focus_areas),
      recommendations: text(notes.recommendations, original.recommendations),
    };
  }

  // A newer revision alone cannot prove that an older server kept the edits.
  // Counts may change during a save, but check-ins must keep the same habit ID.
  function savedMilestonesMatch(saved, submitted, previous) {
    return saved?.length === 4 && submitted.every(change => {
      const row = saved.find(item => item.day === change.day);
      const before = previous.find(item => item.day === change.day);
      return row?.target === change.target && row.focus_areas === change.focus_areas &&
        row.recommendations === change.recommendations && row.habits?.length === 4 &&
        row.habits.every((habit, index) =>
          habit.id === before.habits[index].id && habit.title === change.habits[index]);
    });
  }

  function display(current, data) {
    if (!data || !Array.isArray(data.milestones) || (!data.milestones.length && data.can_manage !== true)) return;
    if (canReviseMission(data) && !stageDays.every(day =>
      data.milestones.find(stage => stage.day === day)?.habits?.length === 4)) throw Error('Incomplete mission');
    current.data = data;
    current.editStart = data.can_manage === true && data.can_edit_start === true && data.state !== 'ended' &&
      (data.state !== 'active' || (canReviseMission(data) && data.can_view_completion === true));
    current.stages = stageDays.map(day => stage(data, day, data.milestones.find(row => row.day === day)));
    start.value = data.starts_on || '';
    previewDate();
    stages.replaceChildren(...current.stages.map(row => row.group));
    save.hidden = !current.stages.some(row => row.editable) && !current.editStart;
    summary.textContent = data.state === 'active' && !save.hidden ? 'Edit ' + heading : heading;
    if (data.state === 'active' && data.can_manage === true && !canReviseMission(data)) {
      form.before(message);
      message.textContent = 'This mission is read-only. The server needs an update before you can edit a mission in progress.';
    } else {
      form.after(message);
    }
    setBusy(current, false);
    panel.hidden = false;
    fitAll();
  }

  function setBusy(current, busy) {
    current.saving = busy;
    start.disabled = busy || !current.editStart;
    save.disabled = busy;
    for (const row of current.stages) row.group.disabled = busy || !row.editable;
  }

  async function open(event) {
    clear();
    const contactId = event.detail?.contactId;
    if (!contactId) return;
    const current = { contactId };
    scope = current;
    try {
      const data = await rpc('get_client_health_mission', { p_contact_id: contactId });
      if (scope === current) display(current, data);
    } catch {
      // A denied or unavailable optional panel does not change the coaching workspace.
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const current = scope;
    if (!current?.data?.can_manage || current.saving || save.hidden || !form.reportValidity()) return;
    const milestones = current.stages.map(stage => milestone(stage, current.data));
    const invalid = milestones.find(stage => !stage.target || stage.habits.some(habit => !habit) ||
      new Set(stage.habits.map(habit => habit.replace(/\s+/g, ' ').toLowerCase())).size !== 4);
    if (invalid) {
      message.textContent = `Enter a target and four different habits for Day ${invalid.day}.`;
      return;
    }
    const active = canReviseMission(current.data);
    const startsOn = current.editStart ? start.value : current.data.starts_on;
    if (active && startsOn === current.data.starts_on &&
      !Array.from(stages.querySelectorAll('textarea:enabled')).some(input => input.value !== input.defaultValue)) {
      message.textContent = 'There are no changes to save.';
      return;
    }
    setBusy(current, true);
    message.textContent = 'Saving mission…';
    try {
      const data = await rpc('set_client_health_mission', {
        p_contact_id: current.contactId, p_starts_on: startsOn, p_milestones: milestones,
      });
      if (scope !== current) return;
      if (!data?.starts_on || (active && (data.id !== current.data.id || data.revision == null ||
        data.revision === current.data.revision || data.starts_on !== startsOn ||
        !savedMilestonesMatch(data.milestones, milestones, current.data.milestones)))) {
        throw Error('No health mission returned');
      }
      display(current, data);
      message.textContent = 'Health Mission saved.';
    } catch (error) {
      if (scope === current) message.textContent = error?.code === 'PT409'
        ? 'This mission changed. Reopen the client to see the latest version before editing.'
        : 'The mission couldn’t save. Reopen the client to refresh milestone access, then try again.';
    } finally {
      if (scope === current) setBusy(current, false);
    }
  });

  document.addEventListener('ra:contact-opened', open);
  for (const event of ['ra:contact-closed', 'ra:staff-access-reset', 'ra:identity-reset', 'ra:permissions-reset']) {
    document.addEventListener(event, clear);
  }
})();
