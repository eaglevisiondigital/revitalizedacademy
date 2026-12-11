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

  document.addEventListener('ra:coach-programming-open', async ({ detail }) => {
    if (detail?.action !== 'meals') return;
    const { contactId, panel, signal } = detail;
    const client = window.RA_PORTAL?.authClient;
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
    const submit = form.querySelector('button[type="submit"]');
    let revision = 0, pending = false, requestKey, lastInput, dayData;
    day.value = localDate();

    function renderDiary(data) {
      diary.replaceChildren(make('h4', 'Nutrition diary'));
      if (!data?.items?.length) {
        diary.append(make('p', 'No foods logged for this day.'));
        return;
      }
      const totals = data.totals || {};
      const summary = [['energy_kcal','kcal'],['protein_g','g protein'],['carbohydrate_g','g carbohydrate'],['fat_g','g fat']]
        .filter(([key]) => Number.isFinite(totals[key]))
        .map(([key, unit]) => Math.round(totals[key]) + ' ' + unit).join(' · ');
      if (summary) diary.append(make('p', summary));
      const list = make('ul');
      for (const item of data.items) list.append(make('li', item.label + ' · ' + item.meal_slot));
      diary.append(list);
    }

    async function load(message = '') {
      const current = ++revision;
      const date = day.value;
      dayData = null;
      form.hidden = true;
      plan.replaceChildren();
      diary.replaceChildren();
      status.textContent = date ? 'Loading meals…' : 'Choose a plan date.';
      if (!date) return;
      try {
        const { data, error } = await client.rpc('coach_get_client_meals', {p_contact_id: contactId, p_day: date});
        if (signal.aborted || current !== revision) return;
        if (error || data?.day?.date !== date) throw error || new Error('Invalid nutrition response');
        dayData = data;
        describePlan(plan, data.plan);
        renderDiary(data.day);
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
      if (pending || signal.aborted || !dayData?.can_program || dayData.day.date !== day.value) return;
      const entry = {p_contact_id:contactId,p_day:day.value,p_slot:slot.value,p_name:name.value.trim()||null,
        p_recipe_id:recipe.value||null,p_notes:notes.value.trim()||null};
      if (!entry.p_name && !entry.p_recipe_id) { name.focus(); return; }
      const input = JSON.stringify(entry);
      if (input !== lastInput) { requestKey = crypto.randomUUID(); lastInput = input; }
      pending = true;
      day.disabled = true;
      for (const field of form.elements) field.disabled = true;
      status.textContent = 'Saving meal…';
      try {
        const { data, error } = await client.rpc('coach_add_client_meal', { ...entry, p_request_id:requestKey });
        if (signal.aborted) return;
        if (error || data !== requestKey) throw error || new Error('Save could not be verified');
        requestKey = lastInput = null;
        form.reset(); name.required = true; name.placeholder = '';
        await load('Meal added to the client’s plan.');
      } catch {
        if (!signal.aborted) status.textContent = 'Meal was not confirmed. Retry to verify this entry.';
      } finally {
        pending = false;
        if (!signal.aborted) {
          day.disabled = false;
          for (const field of form.elements) field.disabled = false;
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
