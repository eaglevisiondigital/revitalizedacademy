(() => {
  'use strict';
  const portal = window.RA_PORTAL;
  const record = document.getElementById('contact-content');
  // The released portal adds coaching shortcuts above the contact actions.
  const shortcuts = record?.querySelector('#coach-record-actions .coach-shortcuts');
  const actions = shortcuts || record?.querySelector(':scope > .contact-actions');
  if (!actions || !portal?.authClient || !portal.createAuthenticatedTaskGuard) return;

  const tasks = portal.createAuthenticatedTaskGuard();
  const kinds = { workout: 'Workout plan', nutrition: 'Nutrition plan' };
  const nutrients = { energy_kcal: 'Calories (kcal)', protein_g: 'Protein (g)', carbohydrate_g: 'Carbs (g)', fat_g: 'Fat (g)' };
  const slots = ['breakfast', 'lunch', 'dinner', 'snack', 'other'];
  const dateFormat = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  const maxItems = 180;
  let contactId, refreshing = false;

  function make(tag, text, className) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function button(label, style = 'secondary-button compact-action') {
    return Object.assign(make('button', label, style), { type: 'button' });
  }
  function today() {
    const now = new Date();
    return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  }
  function dateFor(start, day) {
    const date = new Date(start + 'T12:00:00');
    date.setDate(date.getDate() + day - 1);
    return Number.isFinite(date.valueOf()) ? dateFormat.format(date) : '';
  }

  const toggle = button('Personalized plans', shortcuts ? '' : 'contact-action contact-action-button');
  toggle.id = 'client-plans-open';
  toggle.hidden = true;
  actions.append(toggle);
  const panel = make('section', null, 'contact-section');
  panel.id = 'client-plans';
  panel.setAttribute('aria-label', 'Personalized plans');
  toggle.setAttribute('aria-controls', panel.id);
  (shortcuts?.parentElement || actions).after(panel);

  function close() {
    tasks.cancel();
    panel.hidden = true;
    panel.replaceChildren();
    toggle.setAttribute('aria-expanded', 'false');
  }
  function allowed() {
    return Boolean(contactId && !refreshing && !record.classList.contains('hidden') && portal.hasPermission?.('health.private.view'));
  }
  function update() {
    toggle.hidden = !allowed();
    if (toggle.hidden) close();
  }
  function leave() {
    contactId = null;
    update();
  }
  close();
  document.addEventListener('ra:contact-opened', ({ detail }) => {
    close();
    contactId = detail?.contactId === detail?.contact?.id ? detail?.contactId : null;
    update();
  });
  for (const event of ['ra:permissions-refresh', 'ra:staff-access-refreshing', 'ra:staff-access-unavailable']) {
    document.addEventListener(event, () => { refreshing = true; update(); });
  }
  document.addEventListener('ra:permissions-loaded', () => { refreshing = false; update(); });
  document.addEventListener('ra:contact-closed', leave);
  document.addEventListener('ra:staff-access-reset', leave);
  window.addEventListener('pagehide', close);
  new MutationObserver(() => {
    if (record.classList.contains('hidden')) leave();
  }).observe(record, { attributes: true, attributeFilter: ['class'] });

  toggle.addEventListener('click', async () => {
    if (!panel.hidden || !allowed()) return close();
    const task = tasks.begin();
    const id = contactId;
    const current = () => tasks.current(task) && allowed() && id === contactId && !panel.hidden;
    const status = make('p', 'Loading plans…', 'form-status');
    status.setAttribute('role', 'status');
    panel.append(status);
    panel.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');

    function unavailable(code) {
      if (!current()) return;
      tasks.cancel();
      panel.replaceChildren(status);
      status.className = 'form-status error';
      status.textContent = code === '42501'
        ? 'Plan access is unavailable. Check the client’s membership and your coaching assignment.'
        : 'Plans could not be loaded. Close and reopen Personalized plans to try again.';
    }
    if (!current()) return close();
    try {
      const { data, error } = await portal.authClient.rpc('coach_get_personalized_plans', { p_contact_id: id });
      if (!current()) return;
      if (error || !data) return unavailable(error?.code);
      const options = Object.keys(kinds).filter(kind => data['can_' + kind] === true);
      if (!options.length) return unavailable('42501');
      const heading = make('div', null, 'plan-heading');
      const title = make('div');
      title.append(make('p', 'PERSONALIZED PLANS', 'section-kicker'), make('h3', data.client_name || 'Client'));
      const choices = make('div', null, 'plan-choices');
      choices.setAttribute('role', 'group');
      choices.setAttribute('aria-label', 'Choose a plan');
      heading.append(title, choices);
      panel.replaceChildren(heading);
      for (const kind of options) {
        const select = button(kinds[kind]);
        select.dataset.planKind = kind;
        choices.append(select);
        const pane = make('div', null, 'plan-pane');
        pane.id = 'client-plans-' + kind;
        select.setAttribute('aria-controls', pane.id);
        panel.append(pane);
        select.addEventListener('click', () => {
          for (const other of choices.children) {
            other.setAttribute('aria-pressed', String(other === select));
            document.getElementById(other.getAttribute('aria-controls')).hidden = other !== select;
          }
        });
        editor({ kind, data, pane, id, current, unavailable });
      }
      choices.firstChild.click();
    } catch {
      unavailable();
    }
  });

  function editor({ kind, data, pane, id, current, unavailable }) {
    const meal = kind === 'nutrition';
    const plan = data[kind + '_plan'];
    const library = meal ? data.recipes : data.workouts;
    const key = meal ? 'recipe_id' : 'workout_id';
    const itemName = meal ? 'meal' : 'workout';
    const status = make('p', '', 'form-status');
    status.setAttribute('role', 'status');
    const form = make('form');
    form.id = 'client-plan-' + kind;
    form.autocomplete = 'off';
    form.innerHTML = `
      <div class="plan-details">
        <label>Plan name<input name="title" maxlength="160" required></label>
        <label>Start date<input name="starts_on" type="date" required></label>
        <label>${meal ? 'Meal structure and guidance' : 'Plan notes (optional)'}
          <textarea name="notes" rows="3" maxlength="2000" ${meal ? 'required' : ''}></textarea>
        </label>
      </div>
      <div class="plan-schedule">
        <h4>${meal ? 'Meals' : 'Workout sessions'}</h4>
        <p>Week 1, day 1 is the start date. Items on the same day follow the order below.</p>
        <div class="plan-items"></div>
      </div>
      <div class="plan-actions"></div>`;
    const fields = form.elements;
    fields.title.value = plan?.title || '';
    fields.starts_on.value = plan?.starts_on || today();
    fields.notes.value = plan?.notes || '';
    const details = form.querySelector('.plan-details');
    const items = form.querySelector('.plan-items');
    const footer = form.querySelector('.plan-actions');
    const add = button('Add ' + itemName);
    items.after(add);
    if (meal) {
      const goals = make('fieldset', null, 'plan-goals');
      goals.append(make('legend', 'Daily targets'));
      for (const [name, label] of Object.entries(nutrients)) {
        const wrap = make('label', label);
        const input = Object.assign(make('input'), { type: 'number', name, min: '0', step: 'any', required: true });
        input.value = data.targets?.[name] ?? '';
        wrap.append(input);
        goals.append(wrap);
      }
      details.append(goals, make('p', 'Saving sets these daily goals in the member’s diary immediately.'));
    }

    function offset(row) {
      return (row.elements.week.valueAsNumber - 1) * 7 + row.elements.day.valueAsNumber;
    }
    function dates() {
      add.disabled = items.childElementCount >= maxItems;
      let index = 0;
      for (const row of items.children) {
        const date = dateFor(fields.starts_on.value, offset(row));
        row.querySelector('legend').textContent = (meal ? 'Meal ' : 'Session ') + (++index) + (date ? ' · ' + date : '');
        row.querySelector('button').disabled = items.childElementCount === 1;
      }
    }
    function append(item) {
      const row = make('fieldset', null, 'plan-item');
      const day = item.day_number - 1;
      row.innerHTML = `
        <legend></legend>
        <div class="plan-day">
          <label>Week<input name="week" type="number" min="1" max="52" required></label>
          <label>Day<input name="day" type="number" min="1" max="7" required></label>
        </div>
        <label>${meal ? 'Recipe' : 'Workout'}<select name="${key}" required></select></label>
        <label class="plan-note">Notes for this ${itemName} (optional)<textarea name="item_notes" rows="2" maxlength="2000"></textarea></label>`;
      const inputs = row.elements;
      inputs.week.value = Math.floor(day / 7) + 1;
      inputs.day.value = day % 7 + 1;
      inputs.item_notes.value = item.notes || '';
      const picker = inputs[key];
      picker.append(new Option(meal ? 'Choose a recipe' : 'Choose a workout', ''));
      for (const entry of library) {
        const duration = !meal && entry.duration_minutes ? ' · ' + entry.duration_minutes + ' min' : '';
        picker.append(new Option(entry.title + duration, entry.id));
      }
      if (meal) {
        picker.append(new Option('Custom meal', 'custom'));
        const slot = make('label', 'Meal');
        const select = Object.assign(make('select'), { name: 'meal_slot', required: true });
        for (const name of slots) select.append(new Option(name[0].toUpperCase() + name.slice(1), name));
        select.value = item.meal_slot ?? 'breakfast';
        slot.append(select);
        row.querySelector('.plan-day').append(slot);
        const custom = make('label', 'Meal name');
        const input = Object.assign(make('input'), { name: 'custom_title', maxLength: 160, value: item.custom_title || '' });
        custom.append(input);
        picker.parentElement.after(custom);
        function updateTitle() {
          custom.hidden = picker.value !== 'custom' && !input.value;
          input.required = picker.value === 'custom';
        }
        picker.value = item.recipe_id || (item.custom_title ? 'custom' : '');
        picker.addEventListener('change', () => { input.value = ''; updateTitle(); });
        updateTitle();
      } else picker.value = item.workout_id || '';
      const remove = button('Remove ' + itemName, 'text-button');
      remove.addEventListener('click', () => {
        if (items.childElementCount === 1) return;
        row.remove();
        dates();
        add.focus();
      });
      row.append(remove);
      items.append(row);
      return row;
    }
    add.addEventListener('click', () => {
      if (items.childElementCount >= maxItems) return;
      const last = items.lastElementChild;
      const day = offset(last) || 1;
      const row = append({ day_number: meal ? day : Math.min(day + 1, 364) });
      dates();
      row.elements.week.focus();
    });
    form.addEventListener('input', event => {
      event.target.setCustomValidity('');
      if (['week', 'day', 'starts_on'].includes(event.target.name)) dates();
    });

    if (plan) {
      const completed = plan.items.filter(item => item.status === 'completed').length;
      const summary = make('div', null, 'plan-existing');
      const count = plan.items.length;
      const noun = meal ? 'planned meal' : 'session';
      const detail = meal ? 'See Review Nutrition for logged intake' : completed + ' complete';
      summary.append(make('strong', plan.title),
        make('span', count + ' ' + noun + (count === 1 ? '' : 's') + ' · ' + detail));
      pane.append(summary);
      const confirm = make('label', null, 'plan-confirm');
      confirm.append(Object.assign(make('input'), { type: 'checkbox', required: true }),
        make('span', 'Replace the active ' + (meal ? 'meal' : 'personalized workout') +
          ' plan now. Completed items stay in history and are excluded below.'));
      details.prepend(confirm);
    }
    const entries = plan?.items.filter(item => item.status !== 'completed') || [];
    for (const item of entries) append(item);
    if (!entries.length) append({ day_number: 1 });
    dates();
    const submit = button('Save ' + kind + ' plan', 'primary-button compact-action');
    submit.type = 'submit';
    footer.append(submit, status);
    pane.append(form);
    if (!meal && !library.length) {
      submit.disabled = true;
      status.textContent = 'Publish a workout in the library before assigning a plan.';
    }

    function invalid(input, message) {
      input.setCustomValidity(message);
      input.reportValidity();
    }
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!current() || pane.hidden || !form.isConnected || submit.disabled || !form.reportValidity()) return;
      if (!fields.title.value.trim()) return invalid(fields.title, 'Enter a plan name.');
      if (meal && !fields.notes.value.trim()) return invalid(fields.notes, 'Describe the meal structure.');
      if (meal && !fields.energy_kcal.valueAsNumber) return invalid(fields.energy_kcal, 'Enter a calorie goal above zero.');
      const schedule = [];
      for (const row of items.children) {
        const input = row.elements;
        const entry = { day_number: offset(row), [key]: input[key].value, notes: input.item_notes.value.trim() || null };
        if (meal) {
          entry.meal_slot = input.meal_slot.value;
          entry.custom_title = input.custom_title.value.trim() || null;
          if (entry.recipe_id === 'custom') {
            entry.recipe_id = null;
            if (!entry.custom_title) return invalid(input.custom_title, 'Enter a meal name.');
          }
        }
        schedule.push(entry);
      }
      const payload = {
        p_contact_id: id, p_kind: kind, p_previous_id: plan?.id || null,
        p_title: fields.title.value.trim(), p_notes: fields.notes.value.trim() || null, p_starts_on: fields.starts_on.value,
        p_items: schedule.sort((a, b) => a.day_number - b.day_number),
        p_targets: meal ? Object.fromEntries(Object.keys(nutrients).map(key => [key, fields[key].valueAsNumber])) : {}
      };
      const controls = Array.from(fields).filter(field => !field.disabled);
      for (const field of controls) field.disabled = true;
      status.textContent = 'Saving…';
      try {
        const result = await portal.authClient.rpc('coach_save_personalized_plan', payload);
        if (!current()) return;
        if (result.error || !result.data) throw result.error || Error();
        document.dispatchEvent(new CustomEvent('ra:coach-programming-saved', { detail: { contactId: id } }));
        const saved = make('div', null, 'plan-existing');
        const message = make('strong', kinds[kind] + ' saved.', 'form-status success');
        message.setAttribute('role', 'status');
        saved.append(message, make('span', payload.p_title + ' · ' + dateFor(payload.p_starts_on, 1)),
          make('p', 'Reopen Personalized plans to review or replace this plan.'));
        pane.replaceChildren(saved);
      } catch (error) {
        if (!current()) return;
        if (error.code === '42501') return unavailable(error.code);
        status.className = 'form-status error';
        if (error.code === '22023') {
          status.textContent = 'Check the dates, entries and published library choices before saving.';
          for (const field of controls) field.disabled = false;
        } else {
          status.textContent = error.code === '40001' ? 'The plan changed. Reopen Personalized plans to review it.'
            : 'Save unconfirmed. Reopen Personalized plans to check before trying again.';
        }
      }
    });
  }
})();
