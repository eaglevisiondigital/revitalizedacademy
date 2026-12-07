(() => {
  'use strict';

  const tabs = ['Programs', 'Workouts', 'My Plan'];
  const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const weekdayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' });
  const statusNames = { assigned: 'Scheduled', completed: 'Completed', skipped: 'Skipped' };
  const svgPaths = {
    calendar: 'M3 7h18v14H3zM7 3v7m10-7v7M3 12h18',
    workout: 'M3 9v6m3-8v10m12-10v10m3-8v6M6 12h12',
    upper: 'M3 16c2-2 4-2 6-1l3-4-1-2 2-4 3 1v4l4 3v5c-5 2-12 2-17 0z',
    lower: 'M8 3h5l2 8 3 6 4 2v2h-6l-5-8L8 9z',
    core: 'M7 3h10l2 5-2 4 1 5-3 4H9l-3-4 1-5-2-4zM12 6v13M8 10h8m-8 5h8',
    arrow: 'M9 5l7 7-7 7'
  };

  const regions = {
    full_body: ['full_body', 'total_body'],
    upper_body: ['upper_body', 'chest', 'back', 'upper_back', 'lats', 'shoulders', 'arms', 'biceps', 'triceps'],
    lower_body: ['lower_body', 'legs', 'glutes', 'quads', 'quadriceps', 'hamstrings', 'calves'],
    core: ['core', 'abs', 'abdominals', 'obliques']
  };

  function render(target, data, actions) {
    const document = target.ownerDocument;
    const plans = Array.isArray(data.plans) ? data.plans : [];
    const workouts = Array.isArray(data.workouts) ? data.workouts : [];
    const outcomes = new Map();
    const root = node('div', 'client-workouts');
    const header = node('header', 'client-workouts-header');
    const calendar = button('Open workout calendar', 'client-workouts-calendar', () => select(2, {}, true));
    const tabList = node('div', 'client-workouts-tabs');
    const panel = node('div', 'client-workouts-panel');
    let panelRevision = 0;

    function node(tag, className, text) {
      const element = document.createElement(tag);
      if (className) element.className = className;
      if (text) element.textContent = text;
      return element;
    }

    function icon(name) {
      const namespace = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(namespace, 'svg');
      const path = document.createElementNS(namespace, 'path');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden', 'true');
      path.setAttribute('d', svgPaths[name]);
      svg.append(path);
      return svg;
    }

    function button(label, className, callback) {
      const control = node('button', className, label);
      control.type = 'button';
      control.addEventListener('click', callback);
      return control;
    }

    function metadata(parts) {
      return node('span', 'client-workouts-meta', parts.filter(Boolean).join(' · '));
    }

    function readable(value) {
      if (typeof value !== 'string') return '';
      return value.replace(/[-_]+/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
    }

    function workoutFocus(workout) {
      const focus = node('span', 'client-workouts-focus');
      for (const [label, values] of [
        ['Muscle groups', workout.muscle_groups],
        ['Joints used / strengthened', workout.joints_used]
      ]) {
        if (!Array.isArray(values)) continue;
        const names = values.map(readable).filter(Boolean).join(', ');
        if (!names) continue;
        const item = node('span', 'client-workouts-meta');
        item.append(node('strong', '', label), document.createTextNode(' · ' + names));
        focus.append(item);
      }
      return focus;
    }

    function assignedStatus(workout) {
      return outcomes.get(workout.id) || workout.status;
    }

    function imageUrl(value) {
      try {
        const url = new URL(value, document.location.origin);
        if ((url.protocol === 'https:' || url.origin === document.location.origin)
          && !url.username && !url.password && value) return url.href;
      } catch {}
      return '';
    }

    function thumbnail(data, fallback) {
      const box = node('span', 'client-workouts-thumbnail');
      const src = imageUrl(data.image_url);
      if (src) {
        const image = node('img');
        image.src = src;
        image.alt = '';
        image.loading = 'lazy';
        box.append(image);
      } else box.append(icon(fallback));
      return box;
    }

    function card(data, subtitle, detail, callback, fallback = 'workout') {
      const row = button('', 'client-workouts-card', callback);
      const copy = node('span', 'client-workouts-card-copy');
      copy.append(node('strong', '', data.title), metadata(subtitle), workoutFocus(data));
      if (detail) copy.append(node('span', 'client-workouts-card-status', detail));
      row.append(thumbnail(data, fallback), copy, icon('arrow'));
      return row;
    }

    function workoutRows(rows, showDates, filters) {
      const list = node('ul', 'client-workouts-list');
      for (const workout of rows) {
        const item = node('li');
        const subtitle = [
          showDates ? dateFormat.format(new Date(workout.scheduled_date)) : '',
          workout.duration_minutes && `${workout.duration_minutes} min`,
          readable(workout.difficulty),
          readable(workout.category)
        ];
        const row = card(workout, subtitle, statusNames[assignedStatus(workout)],
          () => showDetail(workout, filters, showDates));
        row.dataset.workoutId = workout.id;
        item.append(row);
        list.append(item);
      }
      return list;
    }

    function empty(message) {
      return node('p', 'client-workouts-empty', message);
    }

    function programView() {
      const hero = node('section', 'client-workouts-hero');
      const goal = node('div', 'client-workouts-goal');
      const week = workouts.filter(row => row.scheduled_date >= data.week_start && row.scheduled_date <= data.week_end);
      const count = week.filter(row => assignedStatus(row) === 'completed').length;
      hero.append(node('h2', '', 'Stronger Every Day'), node('p', '', 'Workouts for every body.\nResults for life.'));
      goal.append(node('strong', '', 'Weekly goal'));
      if (week.length) {
        const progress = node('progress');
        progress.value = count;
        progress.max = week.length;
        progress.setAttribute('aria-label', 'Weekly workout goal');
        goal.append(node('p', '', `${count} of ${week.length} completed`), progress);
      } else goal.append(node('p', '', 'No workouts scheduled this week.'));
      hero.append(goal);

      const assigned = node('section', 'client-workouts-section');
      const assignedHeader = node('div', 'client-workouts-section-header');
      assignedHeader.append(node('h2', '', 'Recommended for you'));
      if (plans.length) assignedHeader.append(button('See all', 'client-workouts-link', () => select(2, {}, true)));
      assigned.append(assignedHeader);
      const planList = node('ul', 'client-workouts-list');
      for (const plan of plans.slice(0, 3)) {
        const item = node('li');
        const total = workouts.filter(workout => workout.plan_id === plan.id).length;
        item.append(card(plan, [
          plan.weeks && `${plan.weeks} ${plan.weeks === 1 ? 'week' : 'weeks'} program`,
          `${total} ${total === 1 ? 'workout' : 'workouts'}`,
          readable(plan.difficulty)
        ], '', () => select(2, { planId: plan.id }, true)));
        planList.append(item);
      }
      assigned.append(plans.length ? planList : empty('Your assigned fitness programs will appear here.'));

      const quick = node('section', 'client-workouts-section');
      const quickHeader = node('div', 'client-workouts-section-header');
      quickHeader.append(node('h2', '', 'Quick workouts'));
      if (workouts.length) quickHeader.append(button('See all', 'client-workouts-link', () => select(1, {}, true)));
      quick.append(quickHeader);
      const tiles = node('div', 'client-workouts-tiles');
      const quickScopes = [
        ['Full body', 'full_body', 'workout'], ['Upper body', 'upper_body', 'upper'],
        ['Lower body', 'lower_body', 'lower'], ['Core', 'core', 'core']
      ];
      for (const [name, category, symbol] of quickScopes) {
        const tile = button('', 'client-workouts-tile', () => select(1, { category, label: name }, true));
        const mark = node('span');
        mark.append(icon(symbol));
        tile.append(mark, node('strong', '', name));
        const next = workouts.find(row => row.duration_minutes && assignedStatus(row) === 'assigned' && matchesCategory(row, category));
        if (next) tile.append(metadata([`${next.duration_minutes} min`]));
        tiles.append(tile);
      }
      quick.append(tiles);
      panel.replaceChildren(hero, assigned, quick);
    }

    function matchesCategory(workout, category) {
      const normalize = value => String(value).toLowerCase().replace(/[ -]/g, '_');
      const muscles = Array.isArray(workout.muscle_groups) ? workout.muscle_groups : [];
      return [workout.category, ...muscles].some(value => regions[category].includes(normalize(value)));
    }

    function workoutsView(filters) {
      const section = node('section', 'client-workouts-section');
      const heading = node('div', 'client-workouts-section-header');
      heading.append(node('h2', '', filters.label || 'Assigned workouts'));
      if (filters.category) heading.append(button('Show all workouts', 'client-workouts-link', () => select(1, {}, true)));
      const rows = filters.category ? workouts.filter(row => matchesCategory(row, filters.category)) : workouts;
      section.append(heading, rows.length ? workoutRows(rows, true, filters) : empty('No workouts are assigned in this view.'));
      panel.replaceChildren(section);
    }

    function planView(filters) {
      const section = node('section', 'client-workouts-section');
      const plan = plans.find(plan => plan.id === filters.planId);
      const heading = node('div', 'client-workouts-section-header');
      heading.append(node('h2', '', plan?.title || 'Workout calendar'));
      if (plan) heading.append(button('All programs', 'client-workouts-link', () => select(2, {}, true)));
      section.append(heading);
      if (plan?.description) section.append(node('p', 'client-workouts-description', plan.description));

      const schedule = plan ? workouts.filter(row => row.plan_id === plan.id) : workouts;
      const week = node('div', 'client-workouts-week');
      const date = new Date(data.week_start);
      const activeDay = filters.day || data.today;
      for (let offset = 0; offset < 7; offset++) {
        const day = date.toISOString().slice(0, 10);
        const label = dateFormat.format(date);
        const control = button('', 'client-workouts-day', () => {
          select(2, { ...filters, day });
          panel.querySelector('[aria-pressed="true"]')?.focus();
        });
        control.append(node('span', '', weekdayFormat.format(date)), node('strong', '', String(date.getUTCDate())));
        control.setAttribute('aria-label', label);
        control.setAttribute('aria-pressed', String(activeDay === day));
        week.append(control);
        date.setUTCDate(date.getUTCDate() + 1);
      }
      const dayRows = schedule.filter(row => row.scheduled_date === activeDay);
      const calendarDate = node('h3', '', dateFormat.format(new Date(activeDay)));
      const scheduled = node('details', 'client-workouts-schedule');
      scheduled.open = Boolean(plan);
      scheduled.append(node('summary', '', 'Full schedule'));
      if (schedule.length) scheduled.append(workoutRows(schedule, true, filters));
      else scheduled.append(empty('Your workouts will appear as they are scheduled.'));
      if (!plan && plans.length) {
        const chooser = node('details', 'client-workouts-schedule');
        chooser.append(node('summary', '', 'Assigned programs'));
        const list = node('ul', 'client-workouts-list');
        for (const candidate of plans) {
          const item = node('li');
          item.append(card(candidate, [readable(candidate.difficulty)], '',
            () => select(2, { planId: candidate.id }, true)));
          list.append(item);
        }
        chooser.append(list);
        section.append(chooser);
      }
      section.append(week, calendarDate,
        dayRows.length ? workoutRows(dayRows, false, filters) : empty('No workout scheduled on this day.'), scheduled);
      panel.replaceChildren(section);
    }

    function videoId(value) {
      try {
        if (/^[\w-]{11}$/.test(value)) return value;
        const url = new URL(value);
        if (url.protocol !== 'https:' || url.username || url.password || url.port) return '';
        const host = url.hostname.replace(/^www\./, '');
        const [, page, parameter] = url.pathname.split('/');
        let id;
        if (host === 'youtu.be') id = page;
        if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
          id = page === 'watch' ? url.searchParams.get('v') : ['embed', 'shorts'].includes(page) && parameter;
        }
        return /^[\w-]{11}$/.test(id) ? id : '';
      } catch {
        return '';
      }
    }

    function renderExercises(detail, body) {
      const exercises = Array.isArray(detail.exercises) ? detail.exercises : [];
      const rows = node('ol', 'client-workouts-exercises');
      const media = node('div', 'client-workouts-video');
      const videos = exercises.filter(exercise => videoId(exercise.video_url));
      const frame = node('iframe');
      const play = exercise => {
        frame.src = `https://www.youtube-nocookie.com/embed/${videoId(exercise.video_url)}`;
        frame.title = `${exercise.name} exercise demonstration`;
      };
      if (videos.length) {
        frame.allowFullscreen = true;
        frame.referrerPolicy = 'strict-origin-when-cross-origin';
        play(videos[0]);
        media.append(frame);
        body.before(media);
        body.parentElement.classList.add('has-video');
      }
      body.append(node('h3', '', 'Exercises'));
      for (const exercise of exercises) {
        const item = node('li');
        const format = [
          exercise.sets && `${exercise.sets} sets`,
          exercise.reps && `${exercise.reps} reps`,
          exercise.duration_seconds && `${exercise.duration_seconds} sec`,
          exercise.rest_seconds && `${exercise.rest_seconds} sec rest`
        ];
        item.append(node('h4', '', exercise.name), metadata(format));
        if (exercise.instructions) item.append(node('p', '', exercise.instructions));
        if (exercise.notes) item.append(node('p', '', exercise.notes));
        if (videoId(exercise.video_url)) {
          item.append(button('Watch demonstration', 'client-workouts-link', () => play(exercise)));
        }
        rows.append(item);
      }
      body.append(exercises.length ? rows : empty('There are no exercises listed for this workout.'));
    }

    async function showDetail(workout, filters, fromSchedule) {
      const active = controls.findIndex(control => control.getAttribute('aria-selected') === 'true');
      const currentRevision = ++panelRevision;
      const current = () => root.isConnected && currentRevision === panelRevision;
      const detail = node('section', 'client-workouts-section');
      const back = button('Back to workouts', 'client-workouts-link', () => {
        select(active, filters);
        const rows = panel.querySelectorAll('[data-workout-id]');
        const previous = [...rows].filter(row => row.dataset.workoutId === workout.id);
        const row = fromSchedule ? previous.at(-1) : previous[0];
        if (row) {
          const parent = row.closest('details');
          if (parent) parent.open = true;
          row.focus();
        } else controls[active].focus();
      });
      const title = node('h2', '', workout.title);
      title.tabIndex = -1;
      const status = node('p', 'client-workouts-status', 'Loading workout…');
      status.setAttribute('role', 'status');
      detail.append(back, title, status);
      panel.replaceChildren(detail);
      title.focus();

      try {
        const response = await actions.detail(workout.id);
        if (!current()) return;
        if (!response) throw new Error('Workout unavailable');
        const layout = node('div', 'client-workouts-detail');
        const body = node('div', 'client-workouts-detail-body');
        if (response.description) body.append(node('p', 'client-workouts-description', response.description));
        if (response.plan_note) body.append(node('p', 'client-workouts-description', response.plan_note));
        body.append(metadata([workout.duration_minutes && `${workout.duration_minutes} min`, readable(response.environment),
          readable(workout.difficulty), dateFormat.format(new Date(workout.scheduled_date))]), workoutFocus(workout));
        layout.append(body);
        detail.append(layout);
        renderExercises(response, body);
        status.textContent = statusNames[assignedStatus(workout)];
        if (assignedStatus(workout) === 'assigned') {
          const complete = button('Mark complete', 'client-workouts-complete', async () => {
            complete.disabled = true;
            status.textContent = 'Saving workout completion…';
            try {
              await actions.complete(workout.id);
              outcomes.set(workout.id, 'completed');
              if (!current()) return;
              status.textContent = 'Workout completed and saved to Progress.';
              complete.remove();
              const progress = node('a', 'client-workouts-link', 'View Progress');
              progress.href = '#progress';
              body.append(progress);
              progress.focus();
            } catch {
              if (!current()) return;
              status.textContent = 'The workout could not be saved. Try again.';
              complete.disabled = false;
            }
          });
          body.append(complete);
        }
      } catch {
        if (!current()) return;
        status.textContent = 'This workout is unavailable.';
        detail.append(button('Try again', 'client-workouts-link', () => showDetail(workout, filters, fromSchedule)));
      }
    }

    function select(index, filters = {}, focus = false) {
      panelRevision++;
      controls.forEach((control, position) => {
        control.tabIndex = index === position ? 0 : -1;
        control.setAttribute('aria-selected', String(index === position));
      });
      panel.setAttribute('aria-labelledby', controls[index].id);
      if (!data.available) {
        panel.removeAttribute('role');
        panel.removeAttribute('aria-labelledby');
        panel.replaceChildren(empty('Your current access does not include Workouts.'));
      }
      else if (index === 0) programView();
      else if (index === 1) workoutsView(filters);
      else planView(filters);
      if (focus) controls[index].focus();
    }

    calendar.replaceChildren(icon('calendar'));
    calendar.setAttribute('aria-label', 'Open workout calendar');
    calendar.hidden = !data.available;
    header.append(node('h1', '', 'Workouts'), calendar);
    tabList.setAttribute('role', 'tablist');
    tabList.setAttribute('aria-label', 'Workout views');
    tabList.hidden = !data.available;
    panel.setAttribute('role', 'tabpanel');
    panel.id = 'client-workouts-panel';
    panel.tabIndex = 0;
    const controls = tabs.map((label, index) => {
      const control = button(label, '', () => select(index));
      control.id = `client-workouts-tab-${index}`;
      control.setAttribute('role', 'tab');
      control.setAttribute('aria-controls', panel.id);
      control.addEventListener('keydown', event => {
        const next = { ArrowLeft: (index + 2) % 3, ArrowRight: (index + 1) % 3, Home: 0, End: 2 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        select(next, {}, true);
      });
      tabList.append(control);
      return control;
    });
    root.append(header, tabList, panel);
    target.replaceChildren(root);
    select(0);
  }

  window.RVAClientWorkouts = Object.freeze({ render });
})();
