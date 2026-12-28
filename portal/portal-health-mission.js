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

  function stage(data, day, row) {
    const group = node('fieldset');
    const target = field('Target', row?.target, 2000);
    const active = canReviseMission(data);
    const revise = active && data.can_manage === true && row?.can_revise === true && row.status !== 'elapsed';
    const title = day === 40 ? 'Day 40 end goal' : `Day ${day}`;
    group.append(node('legend', active && row?.status === 'active' ? title + ' · Current' : title), target.caption);
    const editable = revise || (data.can_manage === true && (row ? row.can_edit === true : data.milestones.length === 0));
    target.input.disabled = revise && row.can_edit !== true;
    if (row?.can_edit === false && data.can_manage === true) {
      group.append(node('small', editable ? 'The target is locked. Saved check-ins stay with each habit.' : 'This milestone is locked.'));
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

  function display(current, data) {
    if (!data || !Array.isArray(data.milestones) || (!data.milestones.length && data.can_manage !== true)) return;
    if (canReviseMission(data) && !stageDays.every(day =>
      data.milestones.find(stage => stage.day === day)?.habits?.length === 4)) throw Error('Incomplete mission');
    current.data = data;
    current.stages = stageDays.map(day => stage(data, day, data.milestones.find(row => row.day === day)));
    start.value = data.starts_on || '';
    stages.replaceChildren(...current.stages.map(row => row.group));
    save.hidden = !current.stages.some(row => row.editable) && data.can_edit_start !== true;
    setBusy(current, false);
    panel.hidden = false;
    fitAll();
  }

  function setBusy(current, busy) {
    current.saving = busy;
    start.disabled = busy || current.data.can_edit_start !== true;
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
    if (active && !Array.from(stages.querySelectorAll('textarea:enabled')).some(input => input.value !== input.defaultValue)) {
      message.textContent = 'There are no changes to save.';
      return;
    }
    setBusy(current, true);
    message.textContent = 'Saving mission…';
    try {
      const data = await rpc('set_client_health_mission', {
        p_contact_id: current.contactId, p_starts_on: start.value, p_milestones: milestones,
      });
      if (scope !== current) return;
      if (!data?.starts_on || (active && (data.id !== current.data.id || data.revision == null ||
        data.revision === current.data.revision || data.milestones?.length !== 4))) throw Error('No health mission returned');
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
