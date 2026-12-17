(() => {
  'use strict';

  const tabs = ['For You', 'Library', 'Completed'];
  const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const weekdayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' });
  const statusNames = { assigned: 'Scheduled', completed: 'Completed', skipped: 'Skipped' };
  const svgPaths = {
    search: 'M21 21l-4.6-4.6M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0z',
    workout: 'M3 9v6m3-8v10m12-10v10m3-8v6M6 12h12',
    upper: 'M3 16c2-2 4-2 6-1l3-4-1-2 2-4 3 1v4l4 3v5c-5 2-12 2-17 0z',
    lower: 'M8 3h5l2 8 3 6 4 2v2h-6l-5-8L8 9z',
    core: 'M7 3h10l2 5-2 4 1 5-3 4H9l-3-4 1-5-2-4zM12 6v13M8 10h8m-8 5h8',
    arrow: 'M9 5l7 7-7 7'
  };

  const categories = [
    ['Strength', 'strength', 'workout'],
    ['HIIT', 'hiit', 'upper'],
    ['Mobility', 'mobility', 'lower'],
    ['Stretching', 'stretching', 'core'],
  ];

  function render(target, data, actions) {
    const document = target.ownerDocument;
    const available = data.available === true;
    const plans = available && Array.isArray(data.plans) ? data.plans : [];
    const workouts = available && Array.isArray(data.workouts) ? data.workouts : [];
    const outcomes = new Map();
    const personal = new Map();
    for (const plan of plans) {
      if (plan.personalized !== true || !plan.id) continue;
      const schedule = workouts.filter(row => row.plan_id === plan.id && row.status !== 'cancelled')
        .sort((a, b) => a.day_number - b.day_number || a.position - b.position);
      personal.set(plan.id, { ...plan, schedule });
    }
    const root = node('div', 'client-workouts');
    const header = node('header', 'client-workouts-header');
    const finder = button('Search workouts', 'client-workouts-calendar', () => {
      select(1, { search: true });
      panel.querySelector('input[type="search"]')?.focus();
    });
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

    function card(data, subtitle, detail, callback) {
      const row = button('', 'client-workouts-card', callback);
      const copy = node('span', 'client-workouts-card-copy');
      copy.append(node('strong', '', data.title), metadata(subtitle), workoutFocus(data));
      if (detail) copy.append(node('span', 'client-workouts-card-status', detail));
      row.append(copy, icon('arrow'));
      return row;
    }

    function weekOf(row) {
      return Math.ceil(row.day_number / 7);
    }

    function dayOf(row) {
      return 'Day ' + ((row.day_number - 1) % 7 + 1);
    }

    function workoutRows(rows, showDates, filters) {
      const list = node('ul', 'client-workouts-list');
      for (const workout of rows) {
        const item = node('li');
        const plan = personal.get(workout.plan_id);
        const subtitle = [
          plan && !filters.personalized && plan.title,
          plan && !filters.personalized && 'Week ' + weekOf(workout),
          plan && dayOf(workout),
          showDates ? dateFormat.format(new Date(workout.scheduled_date)) : '',
          workout.duration_minutes && `${workout.duration_minutes} min`,
          readable(workout.difficulty),
          readable(workout.category)
        ];
        const row = card(workout, subtitle, statusNames[assignedStatus(workout)],
          () => showDetail(workout, filters, showDates));
        if (filters.personalized && workout.notes) {
          row.querySelector('.client-workouts-card-copy').append(node('span', 'client-workouts-note', workout.notes));
        }
        row.dataset.workoutId = workout.id;
        item.append(row);
        list.append(item);
      }
      return list;
    }

    function empty(message) {
      return node('p', 'client-workouts-empty', message);
    }

    function nextWorkout(rows) {
      return rows.find(row => row.scheduled_date >= data.today && assignedStatus(row) === 'assigned')
        || rows.find(row => assignedStatus(row) === 'assigned');
    }

    function completedCount(rows) {
      return rows.filter(row => assignedStatus(row) === 'completed').length;
    }

    function progressLabel(rows) {
      return completedCount(rows) + ' of ' + rows.length + ' complete';
    }

    function personalPlan(plan) {
      const section = node('section', 'client-workouts-section client-workouts-plan');
      const starts = node('time', '', new Date(plan.starts_on).toLocaleDateString(undefined, {
        month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
      }));
      starts.dateTime = plan.starts_on;
      const label = node('div', 'client-workouts-plan-label', 'My workout plan');
      label.append(starts);
      starts.prepend('Start date · ');
      section.append(label, node('h2', '', plan.title));
      if (plan.notes) section.append(node('p', 'client-workouts-description', plan.notes));
      const { schedule } = plan;
      if (!schedule.length) {
        section.append(empty('No workouts are available in your plan.'));
        return section;
      }
      const progress = node('progress');
      progress.max = schedule.length;
      progress.value = completedCount(schedule);
      progress.setAttribute('aria-label', plan.title + ' progress');
      progress.setAttribute('aria-valuetext', progressLabel(schedule));
      const summary = node('div', 'client-workouts-plan-progress');
      summary.append(progress, node('span', '', progressLabel(schedule)));
      section.append(summary);

      const next = nextWorkout(schedule);
      if (next) {
        const upNext = node('div', 'client-workouts-next');
        const start = button('Start Workout', 'client-workouts-complete', () => showDetail(next, {}, false));
        start.dataset.workoutId = next.id;
        upNext.append(metadata(['Up next', 'Week ' + weekOf(next), dayOf(next),
          dateFormat.format(new Date(next.scheduled_date)), next.duration_minutes && next.duration_minutes + ' min']),
          node('h3', '', next.title));
        if (next.notes) upNext.append(node('p', 'client-workouts-note', next.notes));
        upNext.append(start);
        section.append(upNext);
      }

      const weeks = new Map();
      for (const row of schedule) {
        const number = weekOf(row);
        if (!weeks.has(number)) weeks.set(number, []);
        weeks.get(number).push(row);
      }
      for (const [number, rows] of weeks) {
        const week = node('details', 'client-workouts-plan-week');
        const heading = node('summary', '', 'Week ' + number);
        heading.append(metadata([progressLabel(rows)]));
        week.append(heading, workoutRows(rows, true, { personalized: true }));
        section.append(week);
      }
      return section;
    }

    function forYouView() {
      const featured = nextWorkout(workouts.filter(row => !personal.has(row.plan_id)));
      const introduction = featured ? node('section', 'client-workouts-featured')
        : node('section', 'client-workouts-section client-workouts-featured-empty');
      if (featured) {
        const copy = node('div', 'client-workouts-featured-copy');
        copy.append(node('h2', '', featured.title), metadata([
          featured.duration_minutes && `${featured.duration_minutes} min`,
          readable(featured.difficulty),
          readable(featured.category),
        ]));
        const open = button(personal.size ? 'Open workout' : 'Start Workout', 'client-workouts-complete',
          () => showDetail(featured, {}, false));
        open.dataset.workoutId = featured.id;
        copy.append(open);
        introduction.append(copy);
      } else {
        introduction.append(node('h2', '', 'Assigned workouts'), empty('No upcoming workouts are assigned to your account.'));
      }

      const catalogue = node('section', 'client-workouts-section');
      catalogue.append(node('h2', '', 'Categories'));
      const tiles = node('div', 'client-workouts-categories');
      for (const [name, category, symbol] of categories) {
        const tile = button('', 'client-workouts-category', () => select(1, { category, label: name }, true));
        tile.append(icon(symbol), node('span', '', name));
        tiles.append(tile);
      }
      catalogue.append(tiles);
      panel.replaceChildren(...Array.from(personal.values(), personalPlan));
      if (featured || !personal.size) panel.append(introduction);
      panel.append(catalogue);
    }

    function workoutsView(filters, completedOnly = false) {
      const section = node('section', 'client-workouts-section');
      const heading = node('div', 'client-workouts-section-header');
      heading.append(node('h2', '', completedOnly ? 'Completed workouts' : filters.label || 'Assigned workouts'));
      if (filters.category) heading.append(button('Show all workouts', 'client-workouts-link', () => select(1, {}, true)));
      section.append(heading);
      const listing = node('div');
      function showRows() {
        const query = (filters.query || '').trim().toLocaleLowerCase();
        const rows = workouts.filter(workout => {
          if (completedOnly) return assignedStatus(workout) === 'completed';
          if (filters.category && String(workout.category).toLowerCase() !== filters.category) return false;
          return !query || [workout.title, workout.category, workout.difficulty, personal.get(workout.plan_id)?.title].some(value =>
            typeof value === 'string' && value.toLocaleLowerCase().includes(query));
        });
        const message = completedOnly ? 'No workouts have been completed yet.'
          : query ? 'No assigned workouts match your search.' : 'No workouts are assigned in this view.';
        listing.replaceChildren(rows.length ? workoutRows(rows, true, filters) : empty(message));
      }
      if (filters.search) {
        const label = node('label', 'client-workouts-search', 'Search assigned workouts');
        const field = node('input');
        field.type = 'search';
        field.value = filters.query || '';
        field.addEventListener('input', () => {
          filters.query = field.value;
          showRows();
        });
        label.append(field);
        section.append(label);
      }
      showRows();
      section.append(listing);
      if (!completedOnly && !filters.category) {
        section.append(button('My Plan', 'client-workouts-link', () => select(1, { calendar: true }, true)));
      }
      panel.replaceChildren(section);
    }

    function planView(filters) {
      const section = node('section', 'client-workouts-section');
      const plan = plans.find(plan => plan.id === filters.planId);
      const heading = node('div', 'client-workouts-section-header');
      heading.append(node('h2', '', plan?.title || 'Workout calendar'));
      if (plan) heading.append(button('All programs', 'client-workouts-link', () => select(1, { calendar: true }, true)));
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
          select(1, { ...filters, day });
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
            () => select(1, { calendar: true, planId: candidate.id }, true)));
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
      const plan = personal.get(workout.plan_id);
      detail.append(back);
      if (plan) detail.append(metadata([plan.title, 'Week ' + weekOf(workout), dayOf(workout)]));
      detail.append(title, status);
      panel.replaceChildren(detail);
      title.focus();

      try {
        const response = await actions.detail(workout.id);
        if (!current()) return;
        if (!response) throw new Error('Workout unavailable');
        const layout = node('div', 'client-workouts-detail');
        const body = node('div', 'client-workouts-detail-body');
        if (response.description) body.append(node('p', 'client-workouts-description', response.description));
        if (response.plan_note) body.append(node('p', 'client-workouts-description client-workouts-instructions', response.plan_note));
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
              if (!current()) {
                // A quick return to For You can beat the completion response.
                if (root.isConnected && panel.querySelector('.client-workouts-plan')) forYouView();
                return;
              }
              status.textContent = 'Workout completed and saved to Progress.';
              complete.remove();
              if (plan) {
                status.append(' ' + progressLabel(plan.schedule) + ' in your plan.');
                const returnToPlan = button('View my plan', 'client-workouts-complete', () => select(0, {}, true));
                body.append(returnToPlan);
                returnToPlan.focus();
              }
              const progress = node('a', 'client-workouts-link', 'View Progress');
              progress.href = '/member/progress/';
              body.append(progress);
              if (!plan) progress.focus();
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
      if (!available) {
        panel.removeAttribute('role');
        panel.removeAttribute('aria-labelledby');
        panel.replaceChildren(empty('Your current access does not include Workouts.'));
      }
      else if (index === 0) forYouView();
      else if (index === 1 && filters.calendar) planView(filters);
      else workoutsView(filters, index === 2);
      if (focus) controls[index].focus();
    }

    finder.replaceChildren(icon('search'));
    finder.setAttribute('aria-label', 'Search workouts');
    finder.hidden = !available;
    const home = node('a', 'client-workouts-home', '‹');
    home.href = '/member/app/';
    home.setAttribute('aria-label', 'Back to Member Home');
    header.append(home, node('h1', '', 'Workouts'), finder);
    tabList.setAttribute('role', 'tablist');
    tabList.setAttribute('aria-label', 'Workout views');
    tabList.hidden = !available;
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
