(() => {
  'use strict';

  const tabs = ['For You', 'Library', 'Completed'];
  const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const weekdayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' });
  const statusNames = { assigned: 'Scheduled', completed: 'Completed', skipped: 'Skipped' };
  const svgPaths = {
    search: 'M20 20l-4-4m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0z',
    back: 'M19 12H5m7-7-7 7 7 7',
    play: 'M9 5l11 7-11 7z',
    workout: 'M3 9v6m3-8v10m12-10v10m3-8v6M6 12h12',
    hiit: 'M13 2 4 14h7l-1 8 10-12h-7z',
    mobility: 'M12 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM4 9l5 3 3-3 3 3 5-3M12 9v6m0 0-4 6m4-6 4 6',
    stretching: 'M14 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM4 7l7 3 5-2 4 3m-9-1-3 5h5l5 6m-10-6-4 6',
    arrow: 'M9 5l7 7-7 7'
  };

  const categories = [
    { label: 'Strength', icon: 'workout', types: ['strength', 'strength_training', 'resistance', 'resistance_training'] },
    { label: 'HIIT', icon: 'hiit', types: ['hiit', 'high_intensity_interval_training'] },
    { label: 'Mobility', icon: 'mobility', types: ['mobility', 'joint_mobility'] },
    { label: 'Stretching', icon: 'stretching', types: ['stretching', 'stretch', 'flexibility'] }
  ];

  function localDate() {
    const now = new Date();
    return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
      .map(part => String(part).padStart(2, '0')).join('-');
  }

  function mount({ root, client, isCurrent }) {
    let disposed = false;
    const current = () => !disposed && isCurrent();
    async function read(name, params) {
      if (!current()) throw new Error('Workout view changed');
      const { data, error } = await client.rpc(name, params);
      if (error) throw error;
      return data;
    }

    async function load() {
      const status = root.ownerDocument.createElement('p');
      status.setAttribute('role', 'status');
      status.textContent = 'Loading workouts…';
      root.replaceChildren(status);
      try {
        const snapshot = await read('get_my_client_workouts', { p_date: localDate() });
        if (!current()) return;
        if (typeof snapshot?.available !== 'boolean') throw new Error('Workout snapshot unavailable');
        render(root, snapshot, {
          detail: id => read('get_my_client_workout_detail', { p_assignment_id: id }),
          programDetail: (programId, sessionId) => read('get_my_client_program_workout_detail', {
            p_program_id: programId, p_session_id: sessionId
          }),
          async complete(id) {
            if (await read('complete_my_client_workout', { p_assignment_id: id }) !== true) {
              throw new Error('Workout completion unavailable');
            }
          }
        });
      } catch {
        if (!current()) return;
        status.textContent = 'Workouts could not be loaded.';
        const retry = root.ownerDocument.createElement('button');
        retry.type = 'button';
        retry.textContent = 'Try again';
        retry.addEventListener('click', load, { once: true });
        root.append(retry);
      }
    }

    void load();
    return () => { disposed = true; };
  }

  function render(target, data, actions) {
    const document = target.ownerDocument;
    const plans = Array.isArray(data.plans) ? data.plans : [];
    const workouts = Array.isArray(data.workouts) ? data.workouts : [];
    const programs = Array.isArray(data.programs) ? data.programs : [];
    const outcomes = new Map();
    const root = node('div', 'client-workouts');
    const heading = node('div', 'client-workouts-heading');
    const header = node('header', 'client-workouts-header');
    const back = node('a', 'client-workouts-header-control');
    const search = button('', 'client-workouts-header-control', () => {
      select(1);
      panel.querySelector('input[type="search"]').focus();
    });
    const tabList = node('div', 'client-workouts-tabs');
    const panel = node('div', 'client-workouts-panel');
    let panelRevision = 0;
    let activeView = 0;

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
      if (value.toLowerCase() === 'hiit') return 'HIIT';
      return value.replace(/[-_]+/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
    }

    function equipment(workout) {
      const values = Array.isArray(workout.equipment) ? workout.equipment : [];
      return values.map(value => value === 'none' ? 'No Equipment' : readable(value)).filter(Boolean).join(', ');
    }

    function workoutFocus(workout, showEmpty = false) {
      const focus = node('span', 'client-workouts-focus');
      for (const [label, values] of [
        ['Muscle groups', workout.muscle_groups],
        ['Joints used / strengthened', workout.joints_used]
      ]) {
        const names = Array.isArray(values) ? values.map(readable).filter(Boolean).join(', ') : '';
        if (!names && !showEmpty) continue;
        const item = node('span', 'client-workouts-meta');
        item.append(node('strong', '', label), node('span', '', names || '—'));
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

    function workoutRows(rows, showDates, filters, program) {
      const list = node('ul', 'client-workouts-list');
      for (const workout of rows) {
        const item = node('li');
        const subtitle = [
          showDates && workout.scheduled_date ? dateFormat.format(new Date(workout.scheduled_date)) : '',
          program && workout.week_number && `Week ${workout.week_number}`,
          program && workout.day_number && `Day ${workout.day_number}`,
          workout.duration_minutes && `${workout.duration_minutes} min`,
          readable(workout.difficulty),
          readable(workout.category)
        ];
        const row = card(workout, subtitle, program ? '' : statusNames[assignedStatus(workout)],
          () => showDetail(workout, filters, program));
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
      const upcoming = workouts.filter(workout => assignedStatus(workout) === 'assigned');
      const featured = upcoming.find(workout => workout.scheduled_date >= data.today) || upcoming[0];
      const hero = node('section', 'client-workouts-hero');
      const poster = node('div', 'client-workouts-poster');
      const image = node('img', 'client-workouts-poster-image');
      image.alt = '';
      image.src = imageUrl(featured?.image_url) || '/assets/images/client-workouts-hero.webp';
      image.addEventListener('error', () => {
        if (image.getAttribute('src') !== '/assets/images/client-workouts-hero.webp') {
          image.src = '/assets/images/client-workouts-hero.webp';
        }
      }, { once: true });
      poster.append(image);

      if (featured) {
        const play = button('', 'client-workouts-play', () => showDetail(featured, {}));
        play.setAttribute('aria-label', `Open ${featured.title}`);
        play.append(icon('play'));
        poster.append(play);
      }
      const copy = node('div', 'client-workouts-hero-copy');
      copy.append(node('h2', '', featured?.title || 'No workouts scheduled'));
      if (featured) {
        copy.append(metadata([featured.duration_minutes && `${featured.duration_minutes} min`, readable(featured.difficulty),
          equipment(featured) || readable(featured.environment) || readable(featured.category)]));
      }
      poster.append(copy);
      const action = node('div', 'client-workouts-hero-action');
      const start = featured
        ? button('Start Workout', 'client-workouts-complete', () => showDetail(featured, {}))
        : button('Browse Library', 'client-workouts-complete', () => select(1, {}, true));
      action.append(start);
      hero.append(poster, action);

      const quick = node('section', 'client-workouts-section client-workouts-categories');
      quick.append(node('h2', '', 'Categories'));
      const tiles = node('div', 'client-workouts-tiles');
      for (const category of categories) {
        const tile = button('', 'client-workouts-tile', () => select(1, { category }, true));
        tile.append(icon(category.icon), node('span', '', category.label));
        tiles.append(tile);
      }
      quick.append(tiles);
      const calendar = button('Workout calendar', 'client-workouts-link client-workouts-calendar-link', () => select('calendar', {}, true));
      panel.replaceChildren(hero, quick, calendar);
    }

    function matchesWorkout(workout, { category, search }) {
      const normalize = value => String(value).toLowerCase().replace(/[ -]/g, '_');
      if (category && ![workout.category, workout.workout_type].some(value => category.types.includes(normalize(value)))) return false;
      return !search || [workout.title, workout.category].some(value => String(value || '').toLowerCase().includes(search));
    }

    function libraryView(filters) {
      const catalog = node('section', 'client-workouts-section');
      const top = node('div', 'client-workouts-section-header');
      top.append(node('h2', '', filters.category?.label || 'Workout Library'));
      if (filters.category) top.append(button('Clear category', 'client-workouts-link', () => select(1, {}, true)));
      const searchBox = node('input', 'client-workouts-search');
      searchBox.type = 'search';
      searchBox.setAttribute('aria-label', 'Search workouts and programs');
      searchBox.placeholder = 'Search workouts and programs';
      searchBox.value = filters.search || '';
      const results = node('div', 'client-workouts-results');

      function searchLibrary() {
        const activeFilters = { ...filters, search: searchBox.value.trim().toLowerCase() };
        const assigned = workouts.filter(workout => matchesWorkout(workout, activeFilters));
        const listed = programs.filter(program => matchesWorkout(program, activeFilters) ||
          program.workouts?.some(workout => matchesWorkout(workout, activeFilters)));
        results.replaceChildren();
        if (listed.length) {
          const list = node('ul', 'client-workouts-list');
          for (const program of listed) {
            const item = node('li');
            item.append(card(program, [program.weeks && `${program.weeks} ${program.weeks === 1 ? 'week' : 'weeks'}`], '',
              () => select(1, { ...activeFilters, programId: program.id })));
            list.append(item);
          }
          results.append(node('h3', '', 'Programs'), list);
        }
        if (assigned.length) results.append(node('h3', '', 'Assigned workouts'), workoutRows(assigned, true, activeFilters));
        if (!listed.length && !assigned.length) results.append(empty('No workouts or programs are available in this view.'));
      }

      searchBox.addEventListener('input', searchLibrary);
      catalog.append(top, searchBox, results);
      searchLibrary();
      panel.replaceChildren(catalog);
    }

    function libraryProgramView(program, filters) {
      const section = node('section', 'client-workouts-section');
      const heading = node('h2', '', program.title);
      heading.tabIndex = -1;
      section.append(button('Back to Library', 'client-workouts-link', () => select(1, { ...filters, programId: null }, true)), heading);
      if (program.description) section.append(node('p', 'client-workouts-description', program.description));
      const schedule = Array.isArray(program.workouts) ? program.workouts : [];
      section.append(schedule.length ? workoutRows(schedule, false, filters, program) : empty('No workouts are listed for this program.'));
      panel.replaceChildren(section);
      heading.focus();
    }

    function completedView(filters) {
      const section = node('section', 'client-workouts-section');
      section.dataset.workoutView = 'completed';
      const rows = workouts.filter(workout => assignedStatus(workout) === 'completed').reverse();
      section.append(node('h2', '', 'Completed Workouts'),
        rows.length ? workoutRows(rows, true, filters) : empty('Your completed workouts will appear here.'));
      panel.replaceChildren(section);
    }

    function planView(filters) {
      const section = node('section', 'client-workouts-section');
      const plan = plans.find(plan => plan.id === filters.planId);
      const heading = node('div', 'client-workouts-section-header');
      const title = node('h2', '', plan?.title || 'Workout Calendar');
      title.tabIndex = -1;
      heading.append(title);
      if (plan) heading.append(button('All assigned programs', 'client-workouts-link', () => select('calendar', {}, true)));
      section.append(button('Back to For You', 'client-workouts-link', () => select(0, {}, true)), heading);
      if (plan?.description) section.append(node('p', 'client-workouts-description', plan.description));

      const schedule = plan ? workouts.filter(row => row.plan_id === plan.id) : workouts;
      const week = node('div', 'client-workouts-week');
      const date = new Date(data.week_start);
      const activeDay = filters.day || data.today;
      for (let offset = 0; offset < 7; offset++) {
        const day = date.toISOString().slice(0, 10);
        const label = dateFormat.format(date);
        const control = button('', 'client-workouts-day', () => {
          select('calendar', { ...filters, day });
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
            () => select('calendar', { planId: candidate.id }, true)));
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

    async function showDetail(workout, filters, program) {
      const active = activeView;
      const currentRevision = ++panelRevision;
      const current = () => root.isConnected && currentRevision === panelRevision;
      const detail = node('section', 'client-workouts-section');
      const back = button(program ? `Back to ${program.title}` : 'Back to workouts', 'client-workouts-link', () => {
        select(active, filters);
        const rows = panel.querySelectorAll('[data-workout-id]');
        const row = [...rows].find(row => row.dataset.workoutId === workout.id);
        if (row) {
          const parent = row.closest('details');
          if (parent) parent.open = true;
          row.focus();
        } else (panel.querySelector('.client-workouts-hero-action button') || controls[active])?.focus();
      });
      const title = node('h2', '', workout.title);
      title.tabIndex = -1;
      const status = node('p', 'client-workouts-status', 'Loading workout…');
      status.setAttribute('role', 'status');
      detail.append(back, title, status);
      panel.replaceChildren(detail);
      title.focus();

      try {
        const response = await (program ? actions.programDetail(program.id, workout.id) : actions.detail(workout.id));
        if (!current()) return;
        if (!response) throw new Error('Workout unavailable');
        const layout = node('div', 'client-workouts-detail');
        const body = node('div', 'client-workouts-detail-body');
        if (response.description) body.append(node('p', 'client-workouts-description', response.description));
        if (response.plan_note) body.append(node('p', 'client-workouts-description', response.plan_note));
        body.append(metadata([
          workout.duration_minutes && `${workout.duration_minutes} min`,
          readable(workout.difficulty), equipment(workout) || readable(response.environment),
          workout.scheduled_date && dateFormat.format(new Date(workout.scheduled_date)),
          program && workout.week_number && `Week ${workout.week_number}`,
          program && workout.day_number && `Day ${workout.day_number}`
        ]), workoutFocus(workout, true));
        layout.append(body);
        detail.append(layout);
        renderExercises(response, body);
        status.textContent = program ? '' : statusNames[assignedStatus(workout)] || '';
        if (!program && assignedStatus(workout) === 'assigned') {
          const showCompleted = button('View Completed', 'client-workouts-link', () => select(2, {}, true));
          const complete = button('Mark complete', 'client-workouts-complete', async () => {
            complete.disabled = true;
            status.textContent = 'Saving workout completion…';
            try {
              await actions.complete(workout.id);
              outcomes.set(workout.id, 'completed');
              if (!current()) {
                if (root.isConnected && activeView === 2 && panel.querySelector('[data-workout-view="completed"]')) select(2);
                return;
              }
              status.textContent = 'Workout completion saved.';
              complete.remove();
              body.append(showCompleted);
              showCompleted.focus();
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
        detail.append(button('Try again', 'client-workouts-link', () => showDetail(workout, filters, program)));
      }
    }

    function select(index, filters = {}, focus = false) {
      panelRevision++;
      activeView = index;
      const tabStop = index === 'calendar' ? 0 : index;
      controls.forEach((control, position) => {
        control.tabIndex = tabStop === position ? 0 : -1;
        control.setAttribute('aria-selected', String(index === position));
      });
      if (!data.available) {
        panel.removeAttribute('role');
        panel.removeAttribute('aria-labelledby');
        panel.replaceChildren(empty('Your current access does not include Workouts.'));
        return;
      }
      if (index === 'calendar') {
        panel.setAttribute('role', 'region');
        panel.removeAttribute('aria-labelledby');
        panel.setAttribute('aria-label', 'Workout calendar');
        planView(filters);
        if (focus) panel.querySelector('h2').focus();
        return;
      }
      panel.setAttribute('role', 'tabpanel');
      panel.removeAttribute('aria-label');
      panel.setAttribute('aria-labelledby', controls[index].id);
      if (index === 0) forYouView();
      else if (index === 1) {
        const program = programs.find(program => program.id === filters.programId);
        if (program) libraryProgramView(program, filters);
        else libraryView(filters);
      } else completedView(filters);
      if (focus) controls[index].focus();
    }

    back.href = '#home';
    back.setAttribute('aria-label', 'Back to Home');
    back.append(icon('back'));
    search.append(icon('search'));
    search.setAttribute('aria-label', 'Search workouts');
    search.hidden = !data.available;
    header.append(back, node('h1', '', 'Workouts'), search);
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
    heading.append(header, tabList);
    root.append(heading, panel);
    target.replaceChildren(root);
    select(0);
  }

  window.RVAClientWorkouts = Object.freeze({ mount });
})();
