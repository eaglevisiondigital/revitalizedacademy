(() => {
  'use strict';

  // Member search returns source names, but older USDA and personal records
  // have no category. These are word filters, never nutrition or NOVA ratings.
  const categories = [
    ['All'], ['Favorites'],
    ['Vegetables & Fruits', /\b(?:vegetables?|fruits?|produce|apples?|pears?|oranges?|bananas?|berries|(?:straw|black|blue|rasp)berr(?:y|ies)|grapes?|peach(?:es)?|pineapples?|kiwi|mango(?:es)?|melon|watermelon|lemons?|limes?|avocados?|broccoli|potato(?:es)?|carrots?|tomato(?:es)?|lettuce|cucumbers?|celery|kale|peas|spinach|zucchini|squash|cherr(?:y|ies)|cabbage|mushrooms?|onions?|peppers?|asparagus|beets?|cauliflower|pumpkin)\b/i, ['Apple','Broccoli','Carrot']],
    ['Meat & Animal Products', /\b(?:meats?|poultry|beef|chicken|pork|turkey|veal|lamb|steak|venison|duck|eggs?|dairy|cheese|milk|yogurt|yoghurt|bacon|ham|sausage|kefir)\b/i, ['Chicken','Eggs','Beef']],
    ['Fish & Seafood', /\b(?:fish|seafood|shellfish|salmon|cod|haddock|tuna|trout|sardines?|tilapia|halibut|mackerel|anchov(?:y|ies)|shrimp|prawns?|lobster|crab|clams?|oysters?|mussels?|scallops?|squid)\b/i, ['Salmon','Shrimp','Tuna']],
    ['Grains & Legumes', /\b(?:grains?|legumes?|rice|oats?|oatmeal|barley|quinoa|buckwheat|millet|wheat|flour|corn|rye|beans?|lentils?|chickpeas?|peas|tofu|pasta|soybeans?|soy|edamame|bulgur|couscous)\b/i, ['Oats','Rice','Lentils']],
    ['Nuts & Seeds', /\b(?:nuts?|seeds?|almonds?|walnuts?|peanuts?|cashews?|pecans?|pistachios?|hazelnuts?|chia|flax(?:seed)?|sesame|sunflower|hemp|macadamia)\b/i, ['Almonds','Chia','Walnuts']],
    ['Fats & Oils', /\b(?:fats?|oils?|butter|ghee|lard|tallow|shortening|margarine)\b/i, ['Olive oil','Butter','Ghee']],
    ['Herbs & Spices', /\b(?:herbs?|spices?|basil|cilantro|parsley|thyme|mint|oregano|rosemary|garlic|pepper|paprika|cinnamon|nutmeg|cumin|ginger|turmeric|cardamom|dill|cloves?)\b/i, ['Cinnamon','Basil','Ginger']],
    ['Natural Sweeteners', /\b(?:natural sweeteners?|honey|agave|molasses|stevia|monk fruit|maple syrup|date syrup|coconut sugar)\b/i, ['Honey','Maple syrup','Stevia']],
    ['Supplements', /\b(?:supplements?|vitamins?|multivitamins?|capsules?|creatine|whey|protein (?:powder|isolate)|probiotics?|collagen|fish oil|omega 3|electrolytes?)\b/i, ['Whey','Creatine','Vitamin']],
    ['Processed', /\b(?:processed|canned|smoked|salted|dried|cured|fermented|pickled|roasted|bread|jam|preserves|cheese|sauce|crackers?)\b/i, ['Canned','Smoked','Pickled']],
    ['Ultra-Processed', /\b(?:ultra processed|candy|soda|soft drinks?|cola|chips|energy drinks?|instant noodles?|cookies?|hot dogs?|nuggets?|sweetened cereal|chocolate bars?)\b/i, ['Cola','Chips','Cookies']],
  ];
  const normalize = value => value.toLowerCase().replace(/[-_]/g,' ');
  function matches(row, category) {
    if (category === 0) return true;
    if (category === 1) return row.kind === 'favorite';
    const tags = [row.food_category,row.category,...(Array.isArray(row.tags) ? row.tags : [])]
      .filter(value => typeof value === 'string').map(normalize);
    if (tags.includes(normalize(categories[category][0]))) return true;
    const explicit = categories.slice(2).find(([label]) => tags.includes(normalize(label)));
    if (explicit) return false;
    const name = normalize(row.name);
    if (categories[category][0] === 'Processed' && /\bultra processed\b/.test(name)) return false;
    return categories[category][1].test(name);
  }

  function mount({ panel, meals, available, personal, catalog, lookup, choose, displayName, foodBasis }) {
    const dialog = document.createElement('dialog');
    dialog.className = 'rvan-food-browser';
    dialog.setAttribute('aria-labelledby','food-browser-heading');
    dialog.innerHTML = `
      <div class="food-shell">
        <header><h2 id="food-browser-heading">Search foods</h2><button type="button" data-food="close">Close</button></header>
        <form role="search">
          <input type="search" aria-label="Food name or brand" placeholder="Food name or brand" maxlength="100" autocomplete="off">
          <button type="submit">Search</button>
        </form>
        <div class="food-choices" data-food="categories" role="group" aria-label="Food categories"></div>
        <small data-food="hint"></small>
        <div class="food-choices" data-food="ideas"></div>
        <label>Meal <select data-food="slot"></select></label>
        <p role="status"></p>
        <section data-food="results" aria-label="Search results"></section>
      </div>`;
    panel.append(dialog);
    const get = name => dialog.querySelector('[data-food="' + name + '"]');
    const query = dialog.querySelector('input');
    const slot = get('slot'), status = dialog.querySelector('[role=status]');
    meals.forEach(([key,label]) => slot.add(new Option(label,key)));
    let category = 0, request = 0, mode = 'log';
    function button(text, click) {
      const control = document.createElement('button');
      control.textContent = text;
      control.type = 'button';
      control.onclick = click;
      return control;
    }
    function clear() {
      request++;
      status.textContent = '';
      get('results').replaceChildren();
    }
    function close() {
      clear();
      if (dialog.open) dialog.close();
      query.value = '';
    }
    function result(row, token) {
      const item = document.createElement('article');
      if (!row.personal && !row.fdc_id && !row.measuredWater) item.dataset.catalogId = row.id;
      const name = displayName(row);
      const action = quick => {
        if (!dialog.open || !available() || request !== token) return;
        close();
        choose(row,slot.value,quick,mode);
      };
      const adjust = button(name,() => action(false));
      const basis = document.createElement('small');
      basis.textContent = foodBasis(row) + (Number.isFinite(row.nutrition?.energy_kcal) ? ' · ' + row.nutrition.energy_kcal.toLocaleString(undefined,{maximumFractionDigits:1}) + ' kcal' : '');
      adjust.append(basis);
      const quick = button(mode !== 'log' ? 'Save meal' : 'Quick add',() => action(true));
      quick.setAttribute('aria-label',quick.textContent + ' ' + name);
      item.append(adjust, quick);
      return item;
    }
    async function search() {
      clear();
      if (!available() || !dialog.open) return;
      const token = request;
      const term = query.value.trim();
      const words = normalize(term).split(/\s+/);
      const local = catalog().filter(row => words.every(word => normalize(displayName(row)).includes(word)));
      let rows = [], failed = false;
      if (category !== 1 && term.length >= 2) {
        status.textContent = 'Searching…';
        try { rows = await lookup(term); }
        catch { failed = true; }
      }
      if (token !== request || !available() || !dialog.open) return;
      if (category === 0 && /^(?:plain |drinking |tap |bottled |mineral |spring )?water$/i.test(term)) {
        rows.unshift({ id:'water', name:'Plain water', measuredWater:true, serving_size:100, serving_unit:'mL', nutrition:{water_g:100} });
      }
      const hits = new Map();
      for (const row of [...rows,...local,...(personal?.find(term) || [])]) {
        if (matches(row,category) && !hits.has(row.id)) hits.set(row.id,row);
      }
      const limited = [...hits.values()].slice(0,60);
      get('results').replaceChildren(...limited.map(row => result(row,token)));
      status.textContent = hits.size ? 'Choose a food to adjust the portion. ' +
        (mode !== 'log' ? 'Save meal keeps one serving for this meal type.' : 'Quick add logs one serving.') +
        (hits.size > 60 ? ' Showing the first 60 matches. Enter a name to narrow the results.' : '')
        : category === 1 && !personal?.loaded?.() ? 'Favorites are unavailable. Try All to search the diary catalog.'
        : category === 1 ? 'No matching favorites. You can favorite recent foods in your library.'
        : term ? 'No matching foods here. Try All or another name.' : 'Search for a food or brand to see more choices.';
      if (failed) status.textContent += ' The online search is unavailable.';
    }
    function select(index) {
      category = index;
      [...get('categories').children].forEach((el,i) => el.setAttribute('aria-pressed', String(i === index)));
      get('hint').textContent = index < 2 ? '' : 'These filters match food names and labels. Check the ingredients for processing details.';
      get('ideas').replaceChildren(...(categories[index][2] || []).map(name => button(name,() => {
        query.value = name; void search();
      })));
      void search();
    }
    categories.forEach(([name],i) => get('categories').append(button(name,() => select(i))));
    get('close').onclick = close;
    dialog.oncancel = () => { clear(); query.value = ''; };
    dialog.querySelector('form').onsubmit = event => { event.preventDefault(); void search(); };
    query.oninput = clear;
    function open(meal, action = 'log', initial = '') {
      if (!available()) return;
      mode = action;
      slot.value = meal;
      query.value = initial;
      if (!dialog.open) dialog.showModal();
      dialog.scrollTop = 0;
      select(0);
      query.focus();
    }
    return { open, close, active: () => dialog.open };
  }

  window.RVAFoodSearch = { mount };
})();
