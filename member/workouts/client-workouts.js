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
    ['Cardio', 'cardio', 'workout'],
    ['Athletic', 'athletic', 'upper'],
    ['Range Of Motion Training (RMT)', 'range_of_motion', 'lower'],
    ['Prehab/Rehab', 'prehab_rehab', 'core'],
  ];

  function render(target, data, actions) {
    const document = target.ownerDocument;
    const plans = Array.isArray(data.plans) ? data.plans : [];
    const workouts = Array.isArray(data.workouts) ? data.workouts : [];
    const library = Array.isArray(data.library) ? data.library : [];
    const outcomes = new Map();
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

    function categoryKey(value) {
      const key = String(value ?? '').trim().toLowerCase().replace(/\s+/g, '_');
      return key === 'hiit' ? 'athletic' : key === 'mobility' ? 'range_of_motion' : key === 'stretching' ? 'prehab_rehab' : key;
    }

    function categoryLabel(value) {
      return categories.find(([, key]) => key === categoryKey(value))?.[0] || readable(value);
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

    function workoutRows(rows, showDates, filters, isLibrary = false) {
      const list = node('ul', 'client-workouts-list');
      for (const workout of rows) {
        const item = node('li');
        const subtitle = [
          showDates ? dateFormat.format(new Date(workout.scheduled_date)) : '',
          workout.duration_minutes && `${workout.duration_minutes} min`,
          readable(workout.difficulty),
          categoryLabel(workout.category)
        ];
        const row = card(workout, subtitle, statusNames[assignedStatus(workout)],
          () => showDetail(workout, filters, showDates, isLibrary));
        row.dataset.workoutId = workout.id;
        item.append(row);
        list.append(item);
      }
      return list;
    }

    function empty(message) {
      return node('p', 'client-workouts-empty', message);
    }

    function forYouView() {
      const featured = workouts.find(workout => workout.scheduled_date >= data.today && assignedStatus(workout) === 'assigned')
        || workouts.find(workout => assignedStatus(workout) === 'assigned');
      const introduction = featured ? node('section', 'client-workouts-featured')
        : node('section', 'client-workouts-section client-workouts-featured-empty');
      if (featured) {
        const copy = node('div', 'client-workouts-featured-copy');
        copy.append(node('h2', '', featured.title), metadata([
          featured.duration_minutes && `${featured.duration_minutes} min`,
          readable(featured.difficulty),
          categoryLabel(featured.category),
        ]));
        const open = button('Start Workout', 'client-workouts-complete', () => showDetail(featured, {}, false));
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
      panel.replaceChildren(introduction, catalogue);
    }

    function workoutsView(filters, completedOnly = false) {
      const section = node('section', 'client-workouts-section');
      const heading = node('div', 'client-workouts-section-header');
      heading.append(node('h2', '', completedOnly ? 'Completed workouts' : filters.label || 'Published workouts'));
      if (filters.category) heading.append(button('Show all workouts', 'client-workouts-link', () => select(1, {}, true)));
      section.append(heading);
      const listing = node('div');
      function showRows() {
        const query = (filters.query || '').trim().toLocaleLowerCase();
        const rows = (completedOnly ? workouts : library).filter(workout => {
          if (completedOnly) return assignedStatus(workout) === 'completed';
          if (filters.category && categoryKey(workout.category) !== filters.category) return false;
          return !query || [workout.title, categoryLabel(workout.category), workout.difficulty].some(value =>
            typeof value === 'string' && value.toLocaleLowerCase().includes(query));
        });
        const message = completedOnly ? 'No workouts have been completed yet.'
          : query ? 'No published workouts match your search.' : 'No published workouts are available in this view.';
        listing.replaceChildren(rows.length ? workoutRows(rows, completedOnly, filters, !completedOnly) : empty(message));
      }
      if (filters.search) {
        const label = node('label', 'client-workouts-search', 'Search published workouts');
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
      if (data.available && !completedOnly && !filters.category) {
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

    function videoLink(url, label) {
      try {
        if (new URL(url).protocol !== 'https:') return null;
      } catch {
        return null;
      }
      const link = node('a', 'client-workouts-link', label);
      link.href = url;
      link.rel = 'noopener noreferrer';
      link.target = '_blank';
      return link;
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
      const fullVideo = videoLink(detail.video_url, 'Watch workout video');
      if (fullVideo) body.append(fullVideo);
      body.append(node('h3', '', 'Exercises'));
      for (const exercise of exercises) {
        const item = node('li');
        const format = [
          exercise.sets && `${exercise.sets} sets`,
          exercise.reps && (/^\d+(?:\s*[-–]\s*\d+)?$/.test(exercise.reps) ? `${exercise.reps} reps` : exercise.reps),
          exercise.duration_seconds && `${exercise.duration_seconds} sec`,
          exercise.rest_seconds != null && `${exercise.rest_seconds} sec rest`
        ];
        item.append(node('h4', '', exercise.name), metadata(format));
        if (exercise.instructions) item.append(node('p', '', exercise.instructions));
        if (exercise.notes) item.append(node('p', '', exercise.notes));
        const muscles = exercise.muscle_groups?.length ? exercise.muscle_groups
          : [exercise.primary_muscle_group, ...(exercise.secondary_muscle_groups || [])];
        item.append(workoutFocus({ muscle_groups: muscles }));
        if (Array.isArray(exercise.equipment) && exercise.equipment.length) {
          item.append(metadata(['Equipment · ' + exercise.equipment.map(readable).join(', ')]));
        }
        if (exercise.coaching_cues) item.append(node('p', '', exercise.coaching_cues));
        if (exercise.restriction_notes) item.append(node('p', '', exercise.restriction_notes));
        if (videoId(exercise.video_url)) {
          item.append(button('Watch demonstration', 'client-workouts-link', () => play(exercise)));
        } else {
          const demonstration = videoLink(exercise.video_url, 'Watch demonstration');
          if (demonstration) item.append(demonstration);
        }
        rows.append(item);
      }
      body.append(exercises.length ? rows : empty('There are no exercises listed for this workout.'));
    }

    async function showDetail(workout, filters, fromSchedule, isLibrary = false) {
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
        const response = await (isLibrary ? actions.libraryDetail(workout.id) : actions.detail(workout.id));
        if (!current()) return;
        if (!response) throw new Error('Workout unavailable');
        const layout = node('div', 'client-workouts-detail');
        const body = node('div', 'client-workouts-detail-body');
        if (response.description) body.append(node('p', 'client-workouts-description', response.description));
        if (response.plan_note) body.append(node('p', 'client-workouts-description', response.plan_note));
        body.append(metadata([workout.duration_minutes && `${workout.duration_minutes} min`, readable(response.environment),
          readable(workout.difficulty), categoryLabel(workout.category),
          workout.scheduled_date ? dateFormat.format(new Date(workout.scheduled_date)) : '']), workoutFocus(workout));
        if (Array.isArray(response.equipment) && response.equipment.length) {
          body.append(metadata(['Equipment · ' + response.equipment.map(readable).join(', ')]));
        }
        layout.append(body);
        detail.append(layout);
        renderExercises(response, body);
        status.textContent = isLibrary ? '' : statusNames[assignedStatus(workout)];
        if (!isLibrary && assignedStatus(workout) === 'assigned') {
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
              progress.href = '/member/progress/';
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
        detail.append(button('Try again', 'client-workouts-link', () => showDetail(workout, filters, fromSchedule, isLibrary)));
      }
    }

    function select(index, filters = {}, focus = false) {
      panelRevision++;
      controls.forEach((control, position) => {
        control.tabIndex = index === position ? 0 : -1;
        control.setAttribute('aria-selected', String(index === position));
      });
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', controls[index].id);
      if (index !== 1 && !data.available) {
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

    const home = node('a', 'client-workouts-home', '‹');
    home.href = '/member/app/';
    home.setAttribute('aria-label', 'Back to Member Home');
    header.append(home, node('h1', '', 'Workouts'), finder);
    tabList.setAttribute('role', 'tablist');
    tabList.setAttribute('aria-label', 'Workout views');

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
    select(data.available && workouts.length ? 0 : 1);
  }

  window.RVAClientWorkouts = Object.freeze({ render });
})();
