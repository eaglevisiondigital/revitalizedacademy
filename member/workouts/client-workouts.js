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

  // Original silent examples for exact movement names without a coach video.
  // Never infer a variant from a partial match or replace a supplied URL.
  const examples = new Map([
    ['Bodyweight Squat', 'squat'],
    ['Pull-Up', 'pull-up'],
    ['Hollow Body Hold', 'hollow-hold'],
    ['Push-Up', 'push-up'],
    ['Bodyweight Calf Raise', 'calf-raise'],
  ]);

  function render(target, data, actions) {
    const document = target.ownerDocument;
    const available = data.available === true;
    const plans = available && Array.isArray(data.plans) ? data.plans : [];
    const workouts = available && Array.isArray(data.workouts) ? data.workouts : [];
    const outcomes = new Map();
    let library;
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

    function weekOf(row) {
      return Math.ceil(row.day_number / 7);
    }

    function dayOf(row) {
      return 'Day ' + ((row.day_number - 1) % 7 + 1);
    }

    function workoutRows(rows, showDates, filters, published = false) {
      const list = node('ul', 'client-workouts-list');
      for (const workout of rows) {
        const item = node('li');
        const plan = !published && personal.get(workout.plan_id);
        const subtitle = [
          plan && !filters.personalized && plan.title,
          plan && !filters.personalized && 'Week ' + weekOf(workout),
          plan && dayOf(workout),
          showDates ? dateFormat.format(new Date(workout.scheduled_date)) : '',
          workout.duration_minutes && `${workout.duration_minutes} min`,
          readable(workout.difficulty),
          categoryLabel(workout.category)
        ];
        const row = card(workout, subtitle, published ? 'Start Workout' : statusNames[assignedStatus(workout)],
          () => showDetail(workout, filters, showDates, published));
        if (filters.personalized && workout.notes) {
          row.querySelector('.client-workouts-card-copy').append(node('span', 'client-workouts-note', workout.notes));
        }
        row.dataset.workoutId = workout.id;
        if (published) row.dataset.published = 'true';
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
          categoryLabel(featured.category),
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
      heading.append(node('h2', '', completedOnly ? 'Completed workouts' : filters.label || 'Workout library'));
      if (filters.category) heading.append(button('Show all workouts', 'client-workouts-link', () => select(1, {}, true)));
      else if (!completedOnly && available) heading.append(button('My Plan', 'client-workouts-link',
        () => select(1, { calendar: true }, true)));
      section.append(heading);
      const listing = node('div');
      const published = node('div');
      function showRows() {
        const query = (filters.query || '').trim().toLocaleLowerCase();
        function matches(workout) {
          if (filters.category && categoryKey(workout.category) !== filters.category) return false;
          return !query || [workout.title, categoryLabel(workout.category), workout.difficulty, personal.get(workout.plan_id)?.title]
            .some(value => typeof value === 'string' && value.toLocaleLowerCase().includes(query));
        }
        const rows = workouts.filter(workout => completedOnly ? assignedStatus(workout) === 'completed' : matches(workout));
        if (completedOnly) {
          listing.replaceChildren(rows.length ? workoutRows(rows, true, filters) : empty('No workouts have been completed yet.'));
          return;
        }
        listing.replaceChildren();
        if (rows.length) listing.append(node('h3', '', 'Assigned workouts'), workoutRows(rows, true, filters));
        if (library) {
          const templates = library.filter(matches);
          published.replaceChildren();
          if (templates.length) published.append(node('h3', '', 'Published workouts'), workoutRows(templates, false, filters, true));
          else if (!rows.length) published.append(empty(query ? 'No workouts match your search.' : 'No workouts in this view.'));
        }
      }
      async function loadLibrary() {
        const revision = panelRevision;
        const loading = node('p', 'client-workouts-status', 'Loading workouts…');
        loading.setAttribute('role', 'status');
        published.replaceChildren(loading);
        try {
          const rows = await actions.library();
          if (revision !== panelRevision || !root.isConnected) return;
          library = rows;
          showRows();
        } catch {
          if (revision !== panelRevision || !root.isConnected) return;
          published.replaceChildren(empty('Published workouts could not be loaded.'),
            button('Try again', 'client-workouts-link', loadLibrary));
        }
      }
      if (filters.search) {
        const label = node('label', 'client-workouts-search', 'Search workouts');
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
      section.append(listing, published);
      panel.replaceChildren(section);
      if (!completedOnly && !library) void loadLibrary();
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

    // Only known embed URLs may become frames. Direct files use native controls.
    function demonstration(value, name) {
      const missing = node('p', 'client-workouts-no-video', 'No demonstration is available for this exercise.');
      const example = examples.get(name);
      if (value != null && typeof value !== 'string') return missing;
      const source = value?.trim() || (example && '/member/workouts/demos/' + example + '.mp4');
      if (!source) return missing;
      const youtube = videoId(source);
      const title = name + ' demonstration';
      let embed;
      if (youtube) {
        embed = 'https://www.youtube-nocookie.com/embed/' + youtube;
      } else {
        let url;
        try {
          url = new URL(source, document.baseURI);
        } catch {
          return missing;
        }
        const local = /^\/[^/\\]/.test(source) && url.origin === document.location.origin;
        if (!local && (!/^https:\/\//i.test(source) || url.protocol !== 'https:' || url.port || url.username || url.password)) return missing;
        if (/\.(?:mp4|m4v|webm)$/i.test(url.pathname)) {
          const video = node('video', 'client-workouts-video');
          video.controls = true;
          video.playsInline = true;
          video.preload = local ? 'auto' : 'metadata';
          video.setAttribute('aria-label', title);
          video.addEventListener('error', () => {
            missing.textContent = 'The demonstration could not load. You can continue with the workout.';
            video.replaceWith(missing);
          }, { once: true });
          video.src = url.href;
          return video;
        }
        const vimeo = /^(?:www\.|player\.)?vimeo\.com$/.test(url.hostname)
          && url.pathname.match(/^\/(?:video\/)?(\d+)\/?$/);
        if (vimeo) {
          embed = 'https://player.vimeo.com/video/' + vimeo[1] + '?dnt=1';
        } else if (url.hostname === 'iframe.mediadelivery.net'
          && /^\/embed\/\d+\/[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(url.pathname)) {
          url.searchParams.set('autoplay', 'false');
          embed = url.href;
        } else return missing;
      }
      const frame = node('iframe', 'client-workouts-video');
      frame.title = title;
      frame.allowFullscreen = true;
      frame.allow = 'fullscreen; picture-in-picture';
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      frame.src = embed;
      return frame;
    }

    function prescription(exercise) {
      const { sets, duration_seconds: duration, rest_seconds: rest } = exercise;
      const reps = String(exercise.reps ?? '').trim();
      // The reps field can contain an effort cue such as "RPE 6-7".
      const count = reps.match(/^(\d+(?:\s*[-–]\s*\d+)?)(?:\s+reps?)?$/i)?.[1];
      const repLabel = count && count + (count === '1' ? ' rep' : ' reps');
      const setLabel = sets && sets + (sets === 1 ? ' set' : ' sets');
      const targets = [
        [setLabel, repLabel].filter(Boolean).join(' of '),
        !duration && (!reps || /^RPE\b/i.test(reps)) && 'Reps not specified',
        !count && reps,
        duration && duration + ' sec',
        rest != null && rest + ' sec rest'
      ].filter(Boolean);

      let instructions = String(exercise.instructions ?? '').trim();
      if (count) {
        const cue = 'Do ' + repLabel + (sets > 1 ? ' per set.' : '.');
        instructions = instructions
          .replace(/\brepeat for the desired number of reps\b[.!]?/gi, cue)
          .replace(/(^|[.!?]\s+|\n\s*)repeat(?:[.!]|$)/gi, '$1' + cue);
        if (!instructions.includes(cue)) instructions = [instructions, cue].filter(Boolean).join('\n');
      }
      return { targets, instructions };
    }

    function renderExercises(detail, body) {
      const exercises = Array.isArray(detail.exercises) ? detail.exercises : [];
      if (!exercises.length) {
        body.append(empty('There are no exercises listed for this workout.'));
        return;
      }
      const player = node('div', 'client-workouts-player');
      const stage = node('section', 'client-workouts-stage');
      const list = node('ol', 'client-workouts-exercises');
      list.setAttribute('aria-label', 'Exercises');
      const prescriptions = exercises.map(prescription);
      const choices = exercises.map((exercise, index) => {
        const item = node('li');
        const choice = button('', 'client-workouts-choice', () => show(index));
        const number = node('span', 'client-workouts-number', String(index + 1));
        const copy = node('span');
        copy.append(node('strong', '', exercise.name), metadata(prescriptions[index].targets));
        choice.append(number, copy);
        item.append(choice);
        list.append(item);
        return choice;
      });
      player.append(stage);
      if (choices.length > 1) player.append(list);
      body.append(player);

      function show(index, moveFocus = true) {
        const exercise = exercises[index];
        const { targets: labels, instructions } = prescriptions[index];
        const heading = node('h3', 'client-workouts-exercise-name', exercise.name);
        heading.tabIndex = -1;
        const position = node('span', 'client-workouts-position', 'Exercise ' + (index + 1) + ' of ' + exercises.length);
        position.id = 'workout-position';
        heading.setAttribute('aria-describedby', position.id);
        const targets = node('div', 'client-workouts-targets');
        for (const value of labels) targets.append(node('span', '', value));
        // Remove the previous player, even when the next exercise has no video.
        stage.replaceChildren(position, heading, targets, demonstration(exercise.video_url, exercise.name));
        for (const text of [instructions, exercise.coaching_cues, exercise.notes, exercise.restriction_notes]) {
          if (text) stage.append(node('p', 'client-workouts-cue', text));
        }
        const equipment = exercise.equipment?.length ? exercise.equipment : detail.equipment;
        if (Array.isArray(equipment) && equipment.length) stage.append(metadata(['Equipment', equipment.map(readable).join(', ')]));
        const muscles = exercise.muscle_groups?.length ? exercise.muscle_groups
          : [exercise.primary_muscle_group, ...(exercise.secondary_muscle_groups || [])].filter(Boolean);
        if (muscles.length) stage.append(metadata(['Muscles', muscles.map(readable).join(', ')]));
        if (choices.length > 1) {
          choices.forEach((choice, i) => {
            if (i === index) choice.setAttribute('aria-current', 'step');
            else choice.removeAttribute('aria-current');
          });
          const navigation = node('div', 'client-workouts-controls');
          const previous = button('Previous', 'client-workouts-previous', () => show(index - 1));
          const next = button('Next exercise', 'client-workouts-next-exercise', () => show(index + 1));
          previous.disabled = index === 0;
          next.disabled = index === choices.length - 1;
          navigation.append(previous, next);
          stage.append(navigation);
        }
        if (moveFocus) {
          if (list.scrollHeight > list.clientHeight) {
            const choice = choices[index];
            const offset = choice.getBoundingClientRect().top - list.getBoundingClientRect().top;
            if (offset < 0 || offset + choice.offsetHeight > list.clientHeight) list.scrollTop += offset;
          }
          heading.focus({ preventScroll: true });
          stage.scrollIntoView?.({ block: 'nearest' });
        }
      }
      show(0, false);
    }

    async function showDetail(workout, filters, fromSchedule, published = false) {
      const active = controls.findIndex(control => control.getAttribute('aria-selected') === 'true');
      const currentRevision = ++panelRevision;
      const current = () => root.isConnected && currentRevision === panelRevision;
      const detail = node('section', 'client-workouts-section client-workouts-session');
      const back = button('Back to workouts', 'client-workouts-link', () => {
        select(active, filters);
        const rows = panel.querySelectorAll('[data-workout-id]');
        const previous = [...rows].filter(row => row.dataset.workoutId === workout.id
          && Boolean(row.dataset.published) === published);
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
      const plan = !published && personal.get(workout.plan_id);
      const toolbar = node('div', 'client-workouts-section-header');
      toolbar.append(back, status);
      detail.append(toolbar);
      if (plan) detail.append(metadata([plan.title, 'Week ' + weekOf(workout), dayOf(workout)]));
      detail.append(title);
      panel.replaceChildren(detail);
      title.focus();

      try {
        const response = await (published ? actions.libraryDetail(workout.id) : actions.detail(workout.id));
        if (!current()) return;
        if (!response) throw new Error('Workout unavailable');
        const body = node('div', 'client-workouts-detail-body');
        body.append(metadata([workout.duration_minutes && workout.duration_minutes + ' min', readable(response.environment),
          readable(workout.difficulty), workout.scheduled_date && dateFormat.format(new Date(workout.scheduled_date))]));
        if (response.description) body.append(node('p', 'client-workouts-description', response.description));
        if (response.plan_note) body.append(node('p', 'client-workouts-description client-workouts-instructions', response.plan_note));
        detail.append(body);
        renderExercises(response, body);
        status.textContent = published ? '' : statusNames[assignedStatus(workout)];
        if (!published && assignedStatus(workout) === 'assigned') {
          const complete = button('Mark complete', 'client-workouts-complete', async () => {
            if (!current() || assignedStatus(workout) !== 'assigned') return;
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
              body.append(status);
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
              complete.before(status);
              status.textContent = 'The workout could not be saved. Try again.';
              complete.disabled = false;
            }
          });
          body.append(complete);
        }
      } catch {
        if (!current()) return;
        status.textContent = 'This workout is unavailable.';
        detail.append(button('Try again', 'client-workouts-link', () => showDetail(workout, filters, fromSchedule, published)));
      }
    }

    function select(index, filters = {}, focus = false) {
      panelRevision++;
      controls.forEach((control, position) => {
        control.tabIndex = index === position ? 0 : -1;
        control.setAttribute('aria-selected', String(index === position));
      });
      panel.setAttribute('aria-labelledby', controls[index].id);
      if (!available && index !== 1) {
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
    select(available && (workouts.length || personal.size) ? 0 : 1);
  }

  window.RVAClientWorkouts = Object.freeze({ render });
})();
