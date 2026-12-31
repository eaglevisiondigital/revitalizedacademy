(() => {
  'use strict';
  const defaults = new Map([
    ['energy_kcal','Calories'], ['protein_g','Protein'], ['fat_g','Fat'], ['carbohydrate_g','Carbs'],
    ['potassium_mg','Potassium'], ['calcium_mg','Calcium'], ['vitamin_c_mg','Vitamin C'],
    ['vitamin_b12_ug','Vitamin B12']
  ]);
  const format = new Intl.NumberFormat('en-US', {maximumSignificantDigits: 5});
  const jobs = new WeakMap();
  function create(tag, text) {
    const item = document.createElement(tag);
    if (text !== undefined) item.textContent = text;
    return item;
  }
  function paint(container, day, keys, unavailable) {
    const catalog = new Map((day.targets || []).map(row => [row.nutrient_key,row]));
    const selected = [...new Set(keys)].filter(key => catalog.has(key));
    const list = create('dl');
    for (const key of selected.length ? selected : defaults.keys()) {
      const field = catalog.get(key);
      const amount = day.totals?.[key];
      const unit = field?.unit || key.slice(key.lastIndexOf('_') + 1);
      const value = Number.isFinite(amount);
      const row = create('div');
      row.dataset.nutrient = key;
      const label = create('dt',defaults.get(key) || field.name);
      const quantity = create('dd',value ? format.format(amount) + ' ' + unit : 'Not logged');
      if (value && day.items?.some(item => item.meal_slot !== 'water' && !Number.isFinite(item.nutrients?.[key]))) {
        quantity.append(create('small','Partial'));
      }
      if (field?.source !== 'program_reference' && Number.isFinite(field?.target)) {
        quantity.append(create('small','Goal ' + format.format(field.target) + ' ' + unit));
      }
      row.append(label,quantity);
      list.append(row);
    }
    container.replaceChildren(create('h3','Daily highlights'),list);
    if (unavailable) container.append(create('p','Showing the defaults. Your coach’s selection couldn’t load.'));
    container.hidden=false;
  }
  async function render(container,day,{client,isCurrent}) {
    const job = {};
    jobs.set(container,job);
    container.hidden = true;
    container.replaceChildren();
    let selected = [], unavailable = false;
    try {
      const name = 'get_my_diary_highlights';
      const result = await (window.RVADiaryPreferences?.rpc(client,name) ?? client.rpc(name));
      if (result.error || !Array.isArray(result.data)) unavailable=true;
      else selected=result.data;
    } catch { unavailable=true; }
    if (jobs.get(container) === job && isCurrent()) paint(container,day,selected,unavailable);
  }
  window.RVANutritionHighlights = {render};
})();
