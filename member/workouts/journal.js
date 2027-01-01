(() => {
  'use strict';

  const metrics = [['weight', 'Reps and weight'], ['reps', 'Reps only'], ['duration', 'Time']];
  const dateFormat = new Intl.DateTimeFormat(undefined, {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  });

  function create({ root, node, button, icon, fitness, showCompleted }) {
    const picker = window.RVAExercisePicker;

    function field(label, control) {
      const wrapper = node('label', 'journal-field', label);
      wrapper.append(control);
      return wrapper;
    }

    function numberInput(max, step = 1) {
      const input = node('input');
      input.type = 'number';
      input.inputMode = step === 1 ? 'numeric' : 'decimal';
      input.min = input.step = String(step);
      input.max = String(max);
      input.required = true;
      return input;
    }

    function titleInput() {
      const input = node('input');
      input.required = true;
      input.maxLength = 80;
      input.pattern = '.*\\S.*';
      return input;
    }

    function choice(options) {
      const select = node('select');
      for (const [value, label] of options) select.add(new Option(label, value));
      return select;
    }

    function activityForm(fields) {
      const type = choice([['walk', 'Walking'], ['sport', 'Sports'], ['other', 'Other']]);
      const name = titleInput();
      const label = field('Sport', name);
      const minutes = numberInput(1440);
      fields.append(field('Activity', type), label, field('Minutes', minutes));
      function update() {
        label.hidden = name.disabled = type.value === 'walk';
        label.firstChild.data = type.value === 'sport' ? 'Sport' : 'Activity name';
        name.value = '';
      }
      type.addEventListener('change', update);
      update();
      return () => ({
        kind: 'activity', title: name.disabled ? 'Walking' : name.value.trim(), duration_minutes: minutes.valueAsNumber,
      });
    }

    function exerciseRow(row, remove) {
      const card = node('fieldset', 'journal-exercise');
      const label = node('legend', '', row.name);
      const discard = button('Remove', 'client-workouts-link', remove);
      discard.setAttribute('aria-label', 'Remove ' + row.name);
      const mode = choice(metrics);
      mode.value = picker.metric(row);
      const sets = numberInput(100);
      sets.value = '1';
      const reps = numberInput(1000);
      const weight = numberInput(3000, 0.01);
      const seconds = numberInput(86400);
      const controls = node('div', 'journal-row');
      controls.append(field('Track by', mode), discard);
      const values = node('div', 'journal-values');
      function update() {
        values.replaceChildren(field('Sets', sets));
        if (mode.value === 'duration') values.append(field('Seconds per set', seconds));
        else values.append(field('Reps per set', reps));
        if (mode.value === 'weight') values.append(field('Weight (lb)', weight));
      }
      mode.addEventListener('change', update);
      update();
      card.append(label, controls, values);
      return {
        card,
        read() {
          const entry = { exercise_id: row.id, sets: sets.valueAsNumber };
          if (mode.value === 'duration') entry.duration_seconds = seconds.valueAsNumber;
          else entry.reps = reps.valueAsNumber;
          if (mode.value === 'weight') entry.weight_lb = weight.valueAsNumber;
          return entry;
        },
      };
    }

    function exerciseLibrary({ choose, updateSubmit }) {
      const library = node('fieldset', 'journal-library');
      const heading = node('div', 'journal-row');
      const create = button('Create exercise', 'client-workouts-link', () => {
        exerciseName.value = search.value.trim().slice(0, exerciseName.maxLength);
        show('create');
        exerciseName.focus();
      });
      heading.append(node('h3', '', 'Exercise library'), create);
      const tabs = node('div', 'journal-sources');
      const all = button('All exercises', '', () => show('all'));
      const mine = button('My exercises', '', () => show('mine'));
      tabs.append(all, mine);

      const filters = node('div', 'journal-filters');
      const search = node('input');
      search.type = 'search';
      search.placeholder = 'Name, muscle or equipment';
      search.addEventListener('keydown', event => {
        if (event.key === 'Enter') event.preventDefault();
      });
      const category = choice([['', 'All categories']]);
      filters.append(field('Search exercises', search), field('Category', category));
      const notice = node('p', 'journal-notice');
      notice.setAttribute('role', 'status');
      const results = node('div', 'journal-results');
      const credit = node('a', 'journal-credit', 'Exercise data by RepDB (repdb.co)');
      credit.href = 'https://repdb.co';
      credit.target = '_blank';
      credit.rel = 'noopener noreferrer';

      const manual = node('fieldset', 'journal-manual');
      const exerciseName = titleInput();
      const group = choice(['Strength', 'Cardio', 'Walking', 'Mobility', 'Recovery', 'Other']
        .map(name => [name.toLowerCase(), name]));
      const mode = choice(metrics);
      const save = button('Save exercise', 'journal-outline', () => {
        if (exerciseName.reportValidity()) {
          void saveExercise({ name: exerciseName.value.trim(), category: group.value, metric: mode.value });
        }
      });
      exerciseName.addEventListener('keydown', event => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        save.click();
      });
      manual.append(field('Exercise name', exerciseName), field('Exercise category', group),
        field('Default tracking', mode), save);
      const feedback = node('p', 'journal-notice');
      feedback.setAttribute('role', 'status');
      library.append(heading, tabs, filters, manual, feedback, notice, credit, results);
      const sources = { all: {}, mine: {} };
      const saved = new Map();
      let view = 'all';

      function show(next) {
        view = next;
        search.value = '';
        category.value = '';
        all.setAttribute('aria-pressed', String(next === 'all'));
        mine.setAttribute('aria-pressed', String(next === 'mine'));
        manual.hidden = manual.disabled = next !== 'create';
        create.hidden = !manual.hidden;
        feedback.textContent = '';
        refresh();
        updateSubmit(!manual.hidden);
      }

      function refresh() {
        filters.hidden = credit.hidden = true;
        results.replaceChildren();
        notice.textContent = '';
        if (view === 'create') return;
        const { rows, failed } = sources[view];
        if (failed) {
          notice.textContent = 'These exercises could not load.';
          results.append(button('Try again', 'client-workouts-link', () => load(view)));
          return;
        }
        if (!rows) {
          notice.textContent = 'Loading exercises…';
          return;
        }
        if (!rows.length) {
          notice.textContent = view === 'mine'
            ? 'Save a movement from All exercises or create one of your own.'
            : 'No exercises are available yet.';
          return;
        }
        const selected = category.value;
        category.length = 1;
        for (const key of picker.categories(rows)) {
          const title = key.replaceAll('_', ' ');
          category.add(new Option(title[0].toUpperCase() + title.slice(1), key));
        }
        category.value = selected;
        credit.hidden = !rows.some(row => row.exercise_provider === 'repdb');
        filters.hidden = false;
        matches();
      }

      function matches(limit = 12) {
        const found = picker.filter(sources[view].rows, search.value, category.value);
        const noun = found.length === 1 ? 'exercise' : 'exercises';
        notice.textContent = found.length ? found.length + ' ' + noun : 'No matches. Try another search or create an exercise.';
        results.replaceChildren();
        for (const row of found.slice(0, limit)) {
          const item = node('div', 'journal-match');
          const use = button('', 'journal-use', () => choose(row));
          use.setAttribute('aria-label', 'Add ' + row.name);
          const copy = node('span');
          const info = [row.category, ...(row.equipment || [])].filter(Boolean).join(' · ').replaceAll('_', ' ');
          copy.append(node('strong', '', row.name), node('small', '', info));
          use.append(copy, node('span', '', '+ Add'));
          item.append(use);
          if (view === 'all') {
            const keep = button('Save', 'client-workouts-link', () => saveExercise({ exercise_id: row.id }, keep));
            keep.setAttribute('aria-label', 'Save ' + row.name + ' to My exercises');
            keep.dataset.exercise = row.id;
            if (saved.has(row.id)) markSaved(keep);
            item.append(keep);
          }
          results.append(item);
        }
        if (found.length > limit) {
          const more = button('Show more exercises', 'client-workouts-link', () => {
            matches(limit + 12);
            results.children[limit].firstChild.focus();
          });
          results.append(more);
        }
      }

      function markSaved(control) {
        control.disabled = true;
        control.removeAttribute('aria-label');
        control.textContent = 'Saved';
      }

      async function saveExercise(entry, control) {
        if (library.disabled) return;
        library.disabled = true;
        updateSubmit(true);
        feedback.textContent = 'Saving exercise…';
        try {
          const row = await fitness.addExercise(entry);
          if (!library.isConnected) return;
          saved.set(row.id, row);
          if (sources.mine.rows) sources.mine.rows = [...saved.values()];
          if (control) markSaved(control);
          else {
            show('mine');
            if (sources.mine.failed) void load('mine');
          }
          feedback.textContent = row.name + ' saved to My exercises.';
        } catch {
          feedback.textContent = 'We could not save that exercise. Try again.';
        } finally {
          library.disabled = false;
          updateSubmit(!manual.hidden);
          if (library.isConnected) feedback.scrollIntoView?.({ block: 'nearest' });
        }
      }

      async function load(key) {
        sources[key] = {};
        if (view === key) refresh();
        try {
          if (key === 'mine') {
            for (const row of await fitness.savedExercises()) saved.set(row.id, row);
            sources.mine.rows = [...saved.values()];
            for (const control of results.querySelectorAll('[data-exercise]')) {
              if (saved.has(control.dataset.exercise)) markSaved(control);
            }
          } else sources.all.rows = await fitness.library();
        } catch {
          sources[key].failed = true;
        }
        if (view === key && library.isConnected) refresh();
      }
      search.addEventListener('input', () => matches());
      category.addEventListener('change', () => matches());
      show('all');
      void load('all');
      void load('mine');
      return {
        library,
        reopen() {
          show(view);
          search.focus();
        },
      };
    }

    function workoutForm(fields, submit) {
      const name = titleInput();
      name.placeholder = 'e.g. Upper body';
      const exercises = node('div', 'journal-exercises');
      const entries = new Map();
      const { library, reopen } = exerciseLibrary({
        choose,
        updateSubmit(blocked) { submit.disabled = blocked || !entries.size; },
      });
      const add = button('Add exercise', 'journal-outline', () => {
        library.hidden = false;
        add.hidden = true;
        reopen();
      });
      add.hidden = true;
      fields.append(field('Workout name', name), exercises, add, library);

      function choose(row) {
        if (entries.size >= 30) return;
        const { card, read } = exerciseRow(row, () => {
          entries.delete(card);
          card.remove();
          if (!entries.size) submit.disabled = true;
          add.hidden = !library.hidden;
          if (!entries.size && library.hidden) add.click();
          else (library.hidden ? add : library.querySelector('button:not([hidden])')).focus();
        });
        entries.set(card, read);
        exercises.append(card);
        submit.disabled = false;
        library.hidden = true;
        add.hidden = entries.size >= 30;
        card.querySelector('input').focus();
        card.scrollIntoView?.({ block: 'nearest' });
      }
      return () => ({ kind: 'workout', title: name.value.trim(), exercises: Array.from(entries.values(), read => read()) });
    }

    function openEditor(workout) {
      const dialog = node('dialog', 'journal-editor');
      const form = node('form');
      form.autocomplete = 'off';
      const heading = node('h2', '', workout ? 'Build a workout' : 'Log activity');
      heading.id = 'journal-title';
      dialog.setAttribute('aria-labelledby', heading.id);
      const header = node('header', 'journal-row');
      const cancel = button('Cancel', 'client-workouts-link', () => dialog.close());
      header.append(heading, cancel);
      const fields = node('fieldset', 'journal-fields');
      const footer = node('footer');
      const status = node('p', 'journal-notice');
      status.setAttribute('role', 'status');
      const submit = node('button', 'client-workouts-complete', workout ? 'Save workout' : 'Save activity');
      submit.type = 'submit';
      footer.append(status, submit);
      form.append(header, fields, footer);
      dialog.append(form);
      root.append(dialog);
      const read = workout ? workoutForm(fields, submit) : activityForm(fields);
      let retry;
      dialog.addEventListener('cancel', event => {
        if (fields.disabled) event.preventDefault();
      });
      dialog.addEventListener('close', () => dialog.remove(), { once: true });
      form.addEventListener('submit', async event => {
        event.preventDefault();
        if (!dialog.open || !dialog.isConnected || submit.disabled || !form.reportValidity()) return;
        const entry = read();
        fields.disabled = cancel.disabled = submit.disabled = true;
        status.textContent = 'Saving…';
        try {
          const key = JSON.stringify(entry);
          if (key !== retry?.key) retry = { key, id: crypto.randomUUID() };
          const id = await fitness.save({ id: retry.id, ...entry });
          if (id !== retry.id) throw Error('Missing save confirmation');
        } catch {
          fields.disabled = cancel.disabled = submit.disabled = false;
          status.textContent = 'We could not confirm the save. Check the entry and try again.';
          return;
        }
        if (!dialog.isConnected) return;
        dialog.close();
        showCompleted(entry.title + ' saved.');
      });
      dialog.showModal();
    }

    function history() {
      const section = node('section', 'client-workouts-section journal-history');
      const list = node('ul');
      const status = node('p', 'journal-notice');
      status.setAttribute('role', 'status');
      const more = button('Show more entries', 'client-workouts-link', load);
      section.append(node('h2', '', 'My workout and activity log'), list, status, more);
      async function load() {
        more.hidden = true;
        status.textContent = 'Loading your log…';
        try {
          const { items, has_more } = await fitness.history(list.children.length);
          if (!section.isConnected) return;
          for (const entry of items) {
            const item = node('li');
            const date = node('time', '', dateFormat.format(new Date(entry.log_date)));
            date.dateTime = entry.log_date;
            item.append(date, node('strong', '', entry.title));
            if (entry.kind === 'activity') item.append(node('div', '', entry.duration_minutes + ' min'));
            else {
              for (const exercise of entry.exercises) item.append(node('div', '', window.RVAFitness.formatExercise(exercise)));
            }
            list.append(item);
          }
          status.textContent = list.children.length ? '' : 'Your own workouts and activities will appear here.';
          more.textContent = 'Show more entries';
          more.hidden = !has_more;
        } catch {
          status.textContent = 'Your log could not load.';
          more.hidden = false;
          more.textContent = 'Try again';
        }
      }
      void load();
      return section;
    }

    function display(panel, completed, receipt) {
      const section = node('section', 'client-workouts-section journal-actions');
      const heading = node('div', 'journal-row');
      heading.append(node('h2', '', 'My log'));
      if (!completed) heading.append(button('Ranks and medals', 'client-workouts-link', () => showCompleted()));
      const actions = node('div', 'journal-buttons');
      const build = button('Build a workout', 'client-workouts-complete', () => openEditor(true));
      const activity = button('Log activity', 'journal-outline', () => openEditor(false));
      build.prepend(icon('workout'));
      activity.prepend(icon('walk'));
      actions.append(build, activity);
      section.append(heading, actions);
      if (completed) {
        const ranks = node('div');
        panel.prepend(ranks, history());
        fitness.mountRanks(ranks);
      }
      panel.prepend(section);
      if (receipt) {
        const message = node('p', 'journal-saved', receipt);
        message.setAttribute('role', 'status');
        message.tabIndex = -1;
        section.append(message);
        message.focus();
      }
    }

    return { display };
  }

  window.RVAWorkoutJournal = Object.freeze({ create });
})();
