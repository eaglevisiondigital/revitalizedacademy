(() => {
  'use strict';

  function make(tag, text, className) {
    const element = document.createElement(tag);
    if (text != null) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function localDate() {
    const now = new Date();
    return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  }

  function describePlan(root, plan) {
    root.replaceChildren(make('h4', plan?.title || 'Meal plan'));
    if (plan?.notes) root.append(make('p', plan.notes));
    if (!plan?.items?.length) {
      root.append(make('p', plan ? 'No meals scheduled for this day.' : 'No meal plan assigned.'));
      return;
    }
    const items = make('ul', null, 'coach-meal-items');
    for (const meal of plan.items) {
      const item = make('li');
      item.append(make('strong', meal.title || 'Planned meal'), make('span', ' · ' + meal.meal_slot));
      if (meal.notes) item.append(make('p', meal.notes));
      items.append(item);
    }
    root.append(items);
  }

  // Review on demand, independently of task history, counts and actions.
  // CRM access alone never permits reading client nutrition.
  function attachWorkSignals() {
    const portal = window.RA_PORTAL;
    const queue = document.getElementById('work-desk-list');
    if (!queue || !portal?.authClient || !portal.createAuthenticatedTaskGuard) return;
    const requests = portal.createAuthenticatedTaskGuard();
    const panel = make('details');
    panel.id = 'work-nutrition-signals';
    const status = make('p', '', 'panel-note');
    status.setAttribute('role', 'status');
    const list = make('div', null, 'work-desk-list');
    panel.append(make('summary', 'Nutrition signals'), status, list);
    queue.before(panel);

    let refreshing = false;
    const allowed = () => !refreshing && ['crm.view','coaching.view','health.private.view'].every(key => portal.hasPermission?.(key))
      && document.getElementById('work-tab-history')?.getAttribute('aria-selected') !== 'true';
    const current = request => panel.open && !panel.hidden && allowed() && requests.current(request);
    const grams = n => n.toLocaleString(undefined, {maximumFractionDigits:6}) + ' g';
    const names = {protein_g:'Protein', water_g:'Water'};
    const sources = {coach:'coach', program:'program', member:'member', system:'system'};

    function clear() {
      requests.cancel();
      status.textContent = '';
      list.replaceChildren();
    }
    function close() {
      panel.open = false;
      clear();
    }
    function reset() {
      close();
      panel.hidden = !allowed();
    }

    function entry(client, nutrient, request) {
      const {signals} = client;
      const item = make('article', null, 'work-item');
      const person = make('div', null, 'work-person');
      person.append(make('strong', [client.first_name, client.last_name].filter(Boolean).join(' ') || 'Client'),
        make('span', signals.start_date + ' – ' + signals.end_date));
      const task = make('div', null, 'work-task');
      task.append(make('strong', names[nutrient.nutrient_key]),
        make('span', 'Logged below the current ' + nutrient.goal_type + ' on ' + nutrient.below_days +
          ' of ' + nutrient.measured_days + (nutrient.measured_days === 1 ? ' measured day.' : ' measured days.')));
      const meta = make('div', null, 'work-meta');
      meta.append(make('span', 'Current ' + sources[nutrient.source] + ' ' + nutrient.goal_type + ' · ' + grams(nutrient.goal)),
        make('span', signals.logged_days + (signals.logged_days === 1 ? ' logged day' : ' logged days')));
      const evidence = make('details', null, 'work-due');
      evidence.append(make('summary', 'Daily totals'));
      for (const day of nutrient.days) evidence.append(make('span', day.date + ' · ' + grams(day.amount)));
      const actions = make('div', null, 'work-actions');
      const open = make('button', 'Open Contact');
      open.type = 'button';
      open.addEventListener('click', () => {
        if (!current(request)) return;
        close();
        portal.openContact(client.contact_id);
      });
      actions.append(open);
      item.append(person, task, meta, evidence, actions);
      return item;
    }

    async function load() {
      clear();
      if (!panel.open || panel.hidden || !allowed()) return;
      const request = requests.begin();
      if (!current(request)) return close();
      status.textContent = 'Checking the previous seven days…';
      try {
        const {data, error} = await portal.authClient.rpc('coach_work_nutrition_signals');
        if (!current(request)) return;
        if (error || !Array.isArray(data)) throw Error();
        const rows = [];
        for (const client of data) {
          for (const nutrient of client.signals.nutrients) {
            if (!Object.hasOwn(names, nutrient.nutrient_key) || !Object.hasOwn(sources, nutrient.source) ||
              !(nutrient.goal > 0 && nutrient.measured_days > 0 && nutrient.below_days > 0)) continue;
            if (!Number.isFinite(nutrient.goal) || !['target','minimum'].includes(nutrient.goal_type) ||
              nutrient.days.length !== nutrient.measured_days ||
              nutrient.days.some(day => !Number.isFinite(day.amount) || day.amount < 0) ||
              nutrient.days.filter(day => day.amount < nutrient.goal).length !== nutrient.below_days) throw Error();
            rows.push(entry(client, nutrient, request));
          }
        }
        list.replaceChildren(...rows);
        status.textContent = (rows.length ? '' : 'No below-goal readings to review. ') +
          'Previous seven days through yesterday (Central time). Only days with values for all relevant entries count. Logs may include estimates. Incomplete logs can understate intake.';
      } catch {
        if (current(request)) status.textContent = 'Nutrition signals could not be loaded. Reopen to retry.';
      }
    }

    panel.addEventListener('toggle', () => { if (panel.open) void load(); else clear(); });
    for (const id of ['work-tab-mine','work-tab-team','work-tab-history']) {
      document.getElementById(id)?.addEventListener('click', reset);
    }
    document.getElementById('work-refresh')?.addEventListener('click', () => { if (panel.open) void load(); });
    for (const event of ['ra:permissions-refresh','ra:staff-access-reset','ra:staff-access-refreshing','ra:staff-access-unavailable']) {
      document.addEventListener(event, () => { refreshing = true; reset(); });
    }
    document.addEventListener('ra:permissions-loaded', () => { refreshing = false; reset(); });
    document.addEventListener('ra:workspace-changed', close);
    document.addEventListener('ra:contact-opened', close);
    window.addEventListener('pagehide', close);
    reset();
  }
  attachWorkSignals();

  document.addEventListener('ra:coach-programming-open', async ({ detail }) => {
    if (detail?.action !== 'meals') return;
    const { contactId, panel, signal } = detail;
    const portal = window.RA_PORTAL;
    const client = portal?.authClient;
    if (!client || !contactId || !panel || signal.aborted) return;
    panel.innerHTML = `
      <div class="coach-meal-workspace">
        <label>Plan date <input type="date" id="coach-meal-day" required></label>
        <section aria-label="Client meal plan" data-coach-meals="plan"></section>
        <form data-coach-meals="form" class="form-grid" hidden>
          <h4 class="full-width">Program a meal</h4>
          <label>Meal <select id="coach-meal-slot">
            <option value="breakfast">Breakfast</option><option value="lunch">Lunch</option>
            <option value="dinner">Dinner</option><option value="snack">Snack</option><option value="other">Other</option>
          </select></label>
          <label>Recipe <select id="coach-meal-recipe"><option value="">Custom meal</option></select></label>
          <label class="full-width">Meal name <input type="text" id="coach-meal-name" maxlength="160" required></label>
          <label class="full-width">Notes for client <textarea id="coach-meal-notes" rows="2" maxlength="2000"></textarea></label>
          <button type="submit" id="coach-meal-save" class="primary-button compact-action">Add to meal plan</button>
        </form>
        <p role="status" data-coach-meals="status"></p>
        <section aria-label="Client nutrition diary" data-coach-meals="diary"></section>
      </div>`;
    const get = key => panel.querySelector('[data-coach-meals="' + key + '"]');
    const day = panel.querySelector('#coach-meal-day');
    const form = get('form'), status = get('status'), plan = get('plan'), diary = get('diary');
    const slot = form.querySelector('select'), recipe = form.querySelector('#coach-meal-recipe');
    const name = form.querySelector('#coach-meal-name'), notes = form.querySelector('#coach-meal-notes');
    let revision = 0, pending = false, requestKey, lastInput, dayData;
    day.value = localDate();

    let refreshing = false, trendDays = 7;
    const canReview = () => !signal.aborted && !refreshing && portal.hasPermission?.('health.private.view');
    function clear() {
      revision++;
      dayData = null;
      form.hidden = true;
      plan.replaceChildren();
      diary.replaceChildren();
      status.textContent = '';
    }
    function clearPrivate() {
      clear();
      form.reset();
      name.required = true;
      name.placeholder = '';
      requestKey = lastInput = null;
    }
    signal.addEventListener('abort', clearPrivate, { once:true });
    for (const event of ['ra:permissions-refresh','ra:staff-access-reset','ra:staff-access-refreshing','ra:staff-access-unavailable']) {
      document.addEventListener(event, () => {
        refreshing = true;
        // Preserve an unfinished meal draft during same-session renewal.
        if (event === 'ra:staff-access-refreshing') clear();
        else clearPrivate();
      }, { signal });
    }
    document.addEventListener('ra:permissions-loaded', () => {
      refreshing = false;
      if (!canReview()) clearPrivate();
      else if (!dayData && !pending) void load();
      else if (!portal.hasPermission('plan.override') && diary.querySelector('input[data-target-key]:enabled')) void load();
    }, { signal });

    async function load(message = '') {
      clear();
      if (!canReview()) {
        status.textContent = 'Private health access is required to review meals.';
        return;
      }
      const current = revision;
      const date = day.value;
      status.textContent = date ? 'Loading meals…' : 'Choose a plan date.';
      if (!date) return;
      try {
        const { data, error } = await client.rpc('coach_get_client_meals', {p_contact_id: contactId, p_day: date});
        if (!canReview() || current !== revision || date !== day.value) return;
        if (error || data?.day?.date !== date) throw error || new Error('Invalid nutrition response');
        dayData = data;
        describePlan(plan, data.plan);
        // The care-team RPC authorizes this client and date before any
        // private target or trend reads. Do not fall back on a denied read.
        diary.append(make('h4', 'Nutrition diary'));
        if (portal.mountMealReview) {
          portal.mountMealReview(diary, {
            contactId, day:data.day, trendDays,
            setRange(days) { if (current === revision) trendDays = days; },
            current:() => canReview() && current === revision && date === day.value,
            reload:load,
            selectDate(value) {
              if (pending || signal.aborted || current !== revision) return;
              day.value = value;
              void load();
            }
          });
        } else diary.append(make('p', 'Reload the portal to review nutrition.'));
        form.hidden = !data.can_program;
        status.textContent = message || (data.can_program ? '' : 'Meal programming requires an active client membership and coaching access.');
      } catch {
        if (!signal.aborted && current === revision) status.textContent = 'Client nutrition could not be loaded. Reopen Meals to try again.';
      }
    }

    recipe.addEventListener('change', () => {
      name.required = !recipe.value;
      name.placeholder = recipe.value ? 'Optional title for this recipe' : '';
    });
    day.addEventListener('change', () => { if (!pending) void load(); });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (pending || !canReview() || !dayData?.can_program || dayData.day.date !== day.value) return;
      const entry = {p_contact_id:contactId,p_day:day.value,p_slot:slot.value,p_name:name.value.trim()||null,
        p_recipe_id:recipe.value||null,p_notes:notes.value.trim()||null};
      if (!entry.p_name && !entry.p_recipe_id) { name.focus(); return; }
      const input = JSON.stringify(entry);
      if (input !== lastInput) { requestKey = crypto.randomUUID(); lastInput = input; }
      const current = revision;
      pending = true;
      day.disabled = true;
      for (const field of form.elements) field.disabled = true;
      status.textContent = 'Saving meal…';
      try {
        const { data, error } = await client.rpc('coach_add_client_meal', { ...entry, p_request_id:requestKey });
        if (!canReview() || current !== revision) return;
        if (error || data !== requestKey) throw error || new Error('Save could not be verified');
        requestKey = lastInput = null;
        form.reset(); name.required = true; name.placeholder = '';
        await load('Meal added to the client’s plan.');
      } catch {
        if (canReview() && current === revision) status.textContent = 'Meal was not confirmed. Retry to verify this entry.';
      } finally {
        pending = false;
        if (!signal.aborted) {
          day.disabled = false;
          for (const field of form.elements) field.disabled = false;
          if (canReview() && current !== revision && !dayData && !status.textContent) void load();
        }
      }
    });
    await load();
    if (signal.aborted || !dayData?.can_program) return;
    try {
      const result = await client.from('recipes').select('id,title,nutrition_methodologies!inner(status)')
        .eq('status','published').eq('nutrition_methodologies.status','published').order('title').limit(1000);
      if (!signal.aborted && !result.error) {
        for (const row of result.data || []) recipe.append(new Option(row.title, row.id));
      }
    } catch { /* A custom meal can still be programmed while the catalogue is unavailable. */ }
  });
})();
