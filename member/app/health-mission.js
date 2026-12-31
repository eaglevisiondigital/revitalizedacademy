(() => {
  'use strict';

  const timeline = [10, 20, 30, 40];
  const milestoneStatus = { upcoming: 'Upcoming', active: 'Current', elapsed: 'Past' };
  const dateLabel = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const startLabel = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });

  function element(kind, text, className) {
    const node = document.createElement(kind);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function button(label, handler, className) {
    const node = element('button', label, className);
    node.type = 'button';
    node.addEventListener('click', handler);
    return node;
  }

  function verifyMission(data) {
    if (data === null) return null;
    if (!['upcoming', 'active', 'ended'].includes(data?.state) || !Number.isInteger(data.current_day) ||
      data.current_day < 0 || data.current_day > 40 || data.milestones?.length !== timeline.length) {
      throw Error('Invalid health mission');
    }
    for (const [index, milestone] of data.milestones.entries()) {
      if (milestone.day !== timeline[index] || !milestoneStatus[milestone.status] ||
        typeof milestone.target !== 'string' || milestone.habits?.length !== 4) throw Error('Invalid health mission milestone');
    }
    return data;
  }

  function connect(client, { root = document, readOnly = false, onSaved } = {}) {
    const card = root.getElementById('health-mission');
    const content = root.getElementById('health-mission-content');
    const status = root.getElementById('health-mission-status');
    let scope;

    async function rpc(operation, args) {
      const { data, error } = await client.rpc(operation, args);
      if (error) throw error;
      return verifyMission(data);
    }

    function reset() {
      scope = undefined;
      card.hidden = true;
      content.replaceChildren();
      status.textContent = '';
    }

    async function load(userId) {
      if (!window.RVALocalDay) {
        reset();
        card.hidden = false;
        status.textContent = 'Mission details couldn’t load. Refresh the page to try again.';
        return;
      }
      // Invalidate yesterday's controls and replies even if the day changes
      // during a write. A completion belongs to the day the user saw.
      const { date, zone } = window.RVALocalDay.current();
      if (scope?.userId !== userId || scope.date !== date || scope.zone !== zone) {
        reset();
        scope = { userId, date, zone, revision: 0 };
      }
      const current = scope;
      if (current.saving) return;
      const revision = ++current.revision;
      try {
        const data = await rpc('get_my_health_mission', { p_time_zone: zone });
        if (data && data.today !== date) throw Error('Mission date changed');
        if (scope !== current || revision !== current.revision || JSON.stringify(data) === JSON.stringify(current.data)) return;
        const moved = data?.today !== current.data?.today || data?.state !== current.data?.state ||
          data?.starts_on !== current.data?.starts_on;
        current.data = data;
        if (moved) current.selected = undefined;
        render(current);
      } catch {
        if (scope !== current || revision !== current.revision || current.data !== undefined) return;
        card.hidden = false;
        content.replaceChildren(element('p', 'Mission details couldn’t load.'),
          button('Try again', () => void load(userId), 'mission-retry'));
      }
    }

    function position(data) {
      const row = element('div', undefined, 'health-mission-position');
      const starts = Date.parse(`${data.starts_on}T00:00:00Z`);
      if (data.state === 'upcoming') {
        row.append(element('strong', 'Mission begins on Day 1'));
        if (Number.isFinite(starts)) row.append(element('small', 'Starts ' + dateLabel.format(starts)));
      } else {
        row.append(element('strong', `Day ${data.current_day} of 40`), element('small', data.state === 'ended' ? 'Mission ended' : 'Today'));
        if (Number.isFinite(starts)) {
          const start = element('time', startLabel.format(starts));
          start.dateTime = data.starts_on;
          start.dataset.missionStart = '';
          row.lastChild.append(' · Started ', start);
        }
      }
      return row;
    }

    function choose(current, milestone, focus) {
      if (scope !== current || current.saving) return;
      current.selected = milestone.day;
      render(current);
      focus?.();
    }

    function milestoneControls(current, selected) {
      const list = element('ol');
      list.setAttribute('aria-label', 'Mission milestones');
      for (const milestone of current.data.milestones) {
        const li = element('li');
        const control = button(`Day ${milestone.day}`, () => choose(current, milestone, () =>
          content.querySelector(`[data-mission-day="${milestone.day}"]`)?.focus()), 'mission-milestone');
        control.dataset.missionDay = milestone.day;
        control.append(element('small', milestoneStatus[milestone.status]));
        control.setAttribute('aria-pressed', String(selected.day === milestone.day));
        if (milestone.status === 'active') control.setAttribute('aria-current', 'step');
        li.append(control);
        list.append(li);
      }
      return list;
    }

    function disable(card, disabled) {
      for (const control of card.querySelectorAll('button')) control.disabled = disabled;
    }

    async function checkIn(current, habit) {
      if (scope !== current || current.saving) return;
      const { date, zone } = window.RVALocalDay.current();
      if (current.data?.today !== date || zone !== current.zone) return load(current.userId);
      current.saving = true;
      const revision = ++current.revision;
      disable(card, true);
      status.textContent = 'Saving check-in…';
      try {
        const updated = await rpc('set_my_health_mission_habit', {
          p_habit_id: habit.id, p_completed: habit.done_today !== true, p_day: date, p_time_zone: zone,
        });
        if (scope !== current || revision !== current.revision) return;
        if (!updated || updated.today !== date) throw Error('Mission unavailable');
        current.data = updated;
        render(current);
        onSaved?.();
        const replacement = Array.from(content.querySelectorAll('[data-mission-habit]'))
          .find(control => control.dataset.missionHabit === habit.id);
        replacement?.focus();
        status.textContent = habit.done_today === true ? 'Check-in undone.' : 'Check-in saved.';
      } catch (error) {
        if (scope !== current || revision !== current.revision) return;
        status.textContent = error?.code === 'PT409'
          ? 'The mission day changed. Refresh the page before checking in again.'
          : 'Check-in couldn’t save. Refresh your mission and try again.';
      } finally {
        if (scope === current && revision === current.revision) {
          current.saving = false;
          disable(card, false);
        }
      }
    }

    function habitList(current, milestone) {
      const list = element('ul', undefined, 'mission-habits');
      const active = current.data.state === 'active' && milestone.status === 'active';
      for (const habit of milestone.habits) {
        const li = element('li');
        const control = active && !readOnly
          ? button(undefined, () => void checkIn(current, habit), 'mission-habit')
          : element('div', undefined, 'mission-habit');
        const mark = element('span', active && habit.done_today === true ? '✓' : '', 'mission-habit-mark');
        mark.setAttribute('aria-hidden', 'true');
        if (active && !readOnly) {
          control.dataset.missionHabit = habit.id;
          control.setAttribute('aria-label', habit.title);
          control.setAttribute('aria-pressed', String(habit.done_today === true));
        }
        const metric = element('small', undefined, 'mission-metric');
        if (active) metric.append(element('span', habit.done_today === true ? 'Done today' : readOnly ? 'Due today' : 'Check in'), element('br'));
        if (Number.isInteger(habit.completed_days) && Number.isInteger(habit.target_days)) {
          metric.append(document.createTextNode(`${habit.completed_days} of ${habit.target_days} days`));
        }
        control.append(mark, element('span', habit.title), metric);
        li.append(control);
        list.append(li);
      }
      return list;
    }

    function render(current) {
      const data = current.data;
      card.hidden = false;
      status.textContent = '';
      if (data === null) {
        content.replaceChildren(element('p', 'Your coach will set your mission and habits.'));
        return;
      }
      const selected = data.milestones.find(milestone => milestone.day === current.selected)
        || data.milestones.find(milestone => milestone.status === 'active')
        || data.milestones[data.state === 'ended' ? timeline.length - 1 : 0];
      const { copy } = window.RVARoadmapCopy;
      const visible = selected.habits.filter(habit => copy(habit.title));
      const progress = element('progress');
      progress.max = 40;
      progress.value = data.current_day;
      progress.setAttribute('aria-label', 'Mission timeline');
      const target = element('div', undefined, 'mission-target');
      const currentMilestone = selected.status === 'active';
      const count = visible.filter(habit => habit.done_today === true).length;
      for (const [label, value] of [
        [selected.day === 40 ? 'Day 40 end goal' : `Day ${selected.day} target`, selected.target],
        ['Focus areas', selected.focus_areas],
        ['Recommendations', selected.recommendations],
      ]) {
        const text = copy(value);
        if (text) target.append(element('h3', label), element('p', text));
      }
      if (visible.length) target.append(
        element('small', currentMilestone ? `Non-negotiable habits · ${count} of ${visible.length} done today` : 'Non-negotiable habits'),
        habitList(current, { ...selected, habits: visible.map(habit => ({ ...habit, title: copy(habit.title) })) }));
      content.replaceChildren(position(data), progress, milestoneControls(current, selected), target);
    }

    if (readOnly) {
      return { show(data) {
        scope = { data: verifyMission(data), revision: 0 };
        render(scope);
      } };
    }
    return { load, reset };
  }

  window.RVAHealthMission = Object.freeze({ connect });
})();
