(() => {
  "use strict";

  // Some food sources have no taxonomy. Use the same vocabulary locally and
  // in the reference database. These are name filters, not NOVA ratings.
  const categories = [
    ["All"], ["Favorites"],
    ["Vegetables & Fruits", "vegetable,fruit,produce,apple,pear,orange,tangerine,banana,berry,strawberry,blackberry,blueberry,raspberry,cranberry,grape,peach,pineapple,kiwi,mango,melon,watermelon,lemon,lime,avocado,broccoli,potato,carrot,tomato,lettuce,cucumber,celery,kale,pea,spinach,zucchini,squash,cherry,cabbage,mushroom,onion,bell pepper,asparagus,beet,cauliflower,pumpkin,plum,apricot,grapefruit,papaya,fig,eggplant,artichoke,radish,turnip,chard,collard,cantaloupe,leek,okra,parsnip,pomegranate,nectarine"],
    ["Meat & Animal Products", "meat,poultry,beef,chicken,pork,turkey,veal,lamb,steak,venison,duck,egg,dairy,cheese,milk,yogurt,yoghurt,bacon,ham,sausage,kefir,goat,cream,bison"],
    ["Fish & Seafood", "fish,seafood,shellfish,salmon,cod,haddock,tuna,trout,sardine,tilapia,halibut,mackerel,anchovy,shrimp,prawn,lobster,crab,clam,mollusk,crustacean,mussel,scallop,squid,octopus,flounder,herring"],
    ["Grains & Legumes", "grain,legume,rice,oat,oatmeal,barley,quinoa,buckwheat,millet,wheat,flour,corn,rye,bean,lentil,chickpea,pea,tofu,pasta,soybean,soy,edamame,bulgur,couscous,garbanzo,spelt,hummus,amaranth"],
    ["Nuts & Seeds", "nut,seed,almond,walnut,peanut,cashew,pecan,pistachio,hazelnut,chia,flax,flaxseed,sesame,sunflower,hemp,macadamia,tahini"],
    ["Fats & Oils", "oil,butter,ghee,lard,tallow,shortening,margarine"],
    ["Herbs & Spices", "herb,spice,basil,cilantro,parsley,thyme,mint,oregano,rosemary,garlic,pepper,paprika,cinnamon,nutmeg,cumin,ginger,turmeric,cardamom,dill,clove,coriander,chive,sage"],
    ["Natural Sweeteners", "natural sweetener,honey,agave,molasses,stevia,monk fruit,maple syrup,date syrup,coconut sugar"],
    ["Supplements", "supplement,multivitamin,capsule,creatine,whey protein,protein powder,protein isolate,probiotic,collagen,fish oil,omega 3,electrolyte"],
    ["Processed", "canned,smoked,salted,cured,fermented,pickled,roasted,bread,jam,preserves,cheese,sauce,cracker,processed meat"],
    ["Ultra-Processed", "ultra processed,candy,soda,soft drink,cola,chips,energy drink,instant noodles,cookie,hot dog,nugget,sweetened cereal,chocolate bar"],
    ["Recipes"],
    ["Whole foods", "raw,fresh,whole,apple,banana,berries,spinach,carrot,broccoli,chicken,egg,fish,oats,rice,beans,almond"],
    ["Processed foods", "processed,canned,smoked,salted,cured,fermented,pickled,roasted,bread,jam,cheese,sauce,cracker,sausage"],
    ["Packaged foods", "packaged,boxed,bagged,bottled,wrapped,cereal,bar,crackers,chips,cookies,canned,frozen"],
    ["Drinks", "drink,beverage,juice,water,soda,tea,coffee,milk,shake,smoothie,kombucha,lemonade"],
  ].map(([name, words]) => {
    const terms = words ? words.split(",") : [];
    const variants = terms.map(word => word.endsWith("y") ? word.slice(0,-1) + "(?:y|ies)" : word + "(?:es|s)?");
    return { name, terms, match: new RegExp("\\b(?:" + variants.join("|") + ")\\b", "i") };
  });
  const normalize = value => value.toLowerCase().replace(/[-_]/g, " ");
  // Full text search drops "of" and can match unrelated words across name
  // and brand. Keep joined names together and check every result source.
  const tokens = text => normalize(text).match(/[\p{L}\p{N}]+/gu) || [];
  function foodQuery(term) {
    const words = tokens(term);
    // Relax only "organic". Never silently drop dietary or allergy terms.
    const base = words.filter(word => word !== "organic");
    const descriptor = words.length > base.length && !/\b(?:non|not) organic\b/.test(words.join(" ")) &&
      base.some(word => word.length > 1 && word !== "of");
    const required = descriptor ? base : words;
    const phrases = [];
    required.forEach((word,i) => {
      if (word === "of" && i && i+1 < required.length) phrases.push(required.slice(i-1,i+2).join(" "));
    });
    return {
      fallback: descriptor ? base.join(" ") : "",
      accepts(row, relaxed) {
        if (words.length < 2) return true;
        const name = tokens(row.name || row.title || "");
        if (descriptor && !relaxed && (!name.includes("organic") ||
            /\b(?:non|not) organic\b/.test(name.join(" ")))) return false;
        if (!phrases.every(phrase => (" " + name.join(" ") + " ").includes(" " + phrase + " "))) return false;
        const labels = [...name, ...tokens(row.brand || "")];
        if (row.supplement) labels.push(...tokens([row.category, ...(row.aliases || []), "supplements"].join(" ")));
        return required.every(word => labels.some(label => label.includes(word)));
      },
    };
  }

  function matches(row, index) {
    if (index === 0) return true;
    if (index === 1) return row.kind === "favorite";
    const name = categories[index].name;
    if (row.supplement) return name === "Supplements";
    if (name === "Recipes") return row.recipe === true || row.kind === "recipe";
    if (row.recipe || row.kind === "recipe") return false;
    if (name === "Packaged foods" && (row.barcode || row.source_data_type === "Branded")) return true;
    const tags = [row.food_category, row.category, ...(Array.isArray(row.tags) ? row.tags : [])]
      .filter(value => typeof value === "string").map(normalize);
    if (tags.includes(normalize(categories[index].name))) return true;
    if (name === "Processed foods" && tags.some(t => ["processed","ultra processed"].includes(t))) return true;
    if (["Whole foods","Processed foods","Packaged foods","Drinks"].includes(name)) {
      return categories[index].match.test(normalize(row.name));
    }
    if (categories.slice(2).some(item => tags.includes(normalize(item.name)))) return false;
    return categories[index].match.test(normalize(row.name));
  }

  function mount({ panel, meals, date, available, personal, supplements, catalog, lookup, saved, logSaved, trackedValues, saveGroup, moreTools, choose, displayName, foodBasis }) {
    // Keep the member's active diary and date in memory. The route contains
    // no search terms or private food names. Native modal semantics keep
    // keyboard and screen reader navigation inside the full-page view.
    const dialog = document.createElement("dialog");
    dialog.className = "rvan-food-browser";
    dialog.setAttribute("aria-labelledby", "food-browser-heading");
    dialog.innerHTML = `
      <div class="food-shell">
        <header>
          <div><small data-food="day"></small><h2 id="food-browser-heading">Search foods</h2></div>
          <button type="button" data-food="close">Back to diary</button>
        </header>
        <form role="search">
          <input type="search" aria-label="Food name or brand" placeholder="Food name or brand" maxlength="100" autocomplete="off" enterkeyhint="search">
          <button type="submit">Search</button>
        </form>
        <div class="food-filters">
          <label>Browse<select data-food="group">
            <option value="All">All</option><option>Foods</option><option>Supplements</option>
            <option>Recipes</option><option>Favorites</option>
          </select></label>
          <label>Category<select data-food="filter"></select></label>
          <label hidden>Supplement brand<select data-food="brand"><option value="">All brands</option></select></label>
        </div>
        <details><summary>Browse categories</summary>
          <div class="food-choices" data-food="categories" role="group" aria-label="Food categories"></div>
        </details>
        <button type="button" data-food="options">More options · Barcode, photo, voice or manual entry</button>
        <small data-food="hint"></small>
        <label>Meal category<select data-food="slot"></select></label>
        <button type="button" data-food="build">Choose multiple foods</button>
        <section data-food="review" aria-label="Review meal" hidden>
          <strong data-food="count"></strong>
          <div data-food="lines"></div>
          <label>Meal name<input data-food="name" maxlength="120" placeholder="Optional"></label>
          <p data-food="total" aria-live="polite"></p>
          <button type="button" data-food="commit"></button>
        </section>
        <p role="status"></p>
        <section data-food="results" aria-label="Search results"></section>
        <button type="button" data-food="more" hidden>More results</button>
      </div>`;
    panel.append(dialog);
    const get = name => dialog.querySelector('[data-food="' + name + '"]');
    const query = dialog.querySelector("input");
    const slot = get("slot"), status = dialog.querySelector("[role=status]");
    const results = get("results"), more = get("more");
    meals.forEach(([key,label]) => slot.add(new Option(label, key)));
    const group = get("group"), filter = get("filter"), brand = get("brand");
    const brands = ["Avena Originals","BiOptimizers","Silverceuticals","Z!nt","Terrasole","Lifewise.biz","Genuine Health","Purdyme"];
    const indexOf = name => categories.findIndex(c => c.name === name);
    for (const {name} of categories) filter.add(new Option(name,name));
    function resetBrands() {
      brand.replaceChildren(new Option("All brands",""));
      for (const name of brands) brand.add(new Option(name,name));
    }
    resetBrands();
    const title = document.title;
    let category = 0, request = 0, mode = "log", offset = 0;
    const active = token => dialog.open && available() && token === request;
    function button(text, click) {
      const control = document.createElement("button");
      control.textContent = text;
      control.type = "button";
      control.onclick = click;
      return control;
    }
    let building = false, mealType, selected = [];
    const review = get("review"), lines = get("lines"), commit = get("commit");
    function resetMeal() {
      building = false;
      mealType = undefined;
      selected = [];
      lines.replaceChildren();
      get("name").value = "";
      get("count").textContent = get("total").textContent = "";
      review.hidden = true;
      slot.disabled = false;
    }
    function startMeal(type) {
      building = true;
      mealType = type;
      slot.disabled = !!type;
      get("build").hidden = get("options").hidden = true;
      review.hidden = false;
      renderMeal();
    }
    function summarize() {
      const nutrients = {};
      for (const item of selected) {
        for (const [key, amount] of Object.entries(item.profile)) {
          nutrients[key] = (nutrients[key] ?? 0) + amount * item.quantity;
        }
      }
      for (const key in nutrients) nutrients[key] = +nutrients[key].toFixed(6);
      const reported = Object.keys(nutrients).length;
      const partial = selected.some(item => Object.keys(item.profile).length < reported);
      const names = selected.map(item => item.name);
      const label = get("name").value.trim() || names.join(" + ").slice(0,120);
      // Keep the named meal prefix used to group diary entries on reload.
      const prefix = [mealType?.note, partial && "Partial nutrient data"].filter(Boolean).join("\n");
      // Notes have a 240-character database limit. Abbreviate only the
      // description, never the set of foods contributing to the snapshot.
      const limit = 240 - prefix.length - 1;
      const parts = selected.map(({name, quantity, row}) => {
        const amount = row.fdc_id ? +(quantity * 100).toFixed(4) + " g " : quantity + " × ";
        return amount + name;
      });
      let description = parts.join(" · ");
      if (description.length > limit) {
        const suffix = "… (" + parts.length + " foods)";
        description = description.slice(0,limit - suffix.length) + suffix;
      }
      return { label, nutrients, partial, note:[prefix, description].filter(Boolean).join("\n") };
    }
    function updateTotal() {
      const count = selected.length;
      const categoryName = mealType?.label || slot.selectedOptions[0]?.textContent;
      get("count").textContent = categoryName + " · " + count + (count === 1 ? " food" : " foods");
      const invalid = selected.some(item => !(item.quantity >= .01 && item.quantity <= 100));
      commit.disabled = !count || invalid;
      commit.textContent = mode === "fixed" ? "Save meal for later" : "Log meal";
      if (!count || invalid) {
        get("total").textContent = invalid ? "Enter 0.01 to 100 servings per food." : "Add foods below. Search again to keep adding.";
        return;
      }
      const {nutrients, partial} = summarize();
      const values = [["energy_kcal","kcal"],["protein_g","g protein"],["carbohydrate_g","g carbs"],["fat_g","g fat"]]
        .filter(([key]) => key in nutrients)
        .map(([key,unit]) => +nutrients[key].toFixed(2) + " " + unit);
      get("total").textContent = values.join(" · ") + (partial ? " · Partial totals from available values" : "");
    }
    function renderMeal() {
      lines.replaceChildren();
      for (const item of selected) {
        const row = document.createElement("div");
        const label = document.createElement("label");
        label.textContent = item.name + " · " + foodBasis(item.row);
        const input = document.createElement("input");
        input.type = "number";
        input.min = "0.01"; input.max = "100"; input.step = "any";
        input.value = Number.isFinite(item.quantity) ? item.quantity : "";
        input.setAttribute("aria-label","Servings of " + item.name);
        input.oninput = () => { item.quantity = input.valueAsNumber; updateTotal(); };
        label.append(input);
        const remove = button("Remove", () => {
          selected = selected.filter(entry => entry !== item);
          renderMeal();
        });
        remove.setAttribute("aria-label","Remove " + item.name);
        row.append(label,remove);
        lines.append(row);
      }
      updateTotal();
    }
    function addFood(row, name) {
      const profile = trackedValues(row.nutrition);
      if (!Object.keys(profile).length) {
        status.textContent = "No recorded nutrients for this food.";
        return;
      }
      selected.push({ row, name, profile, quantity:1 });
      renderMeal();
      review.scrollIntoView({block:"nearest"});
    }
    slot.onchange = () => { if (building) updateTotal(); };
    get("build").onclick = () => { startMeal(); void search(); };
    commit.onclick = () => {
      if (!building || !available() || commit.disabled || !selected.length) return;
      commit.disabled = true;
      const [single] = selected;
      const direct = selected.length === 1 && single.quantity === 1 && !mealType?.note && !get("name").value.trim();
      const meal = { ...summarize(), slot:slot.value, save:mode === "fixed" };
      leave();
      if (direct) choose(single.row, meal.slot, true, mode);
      else void saveGroup(meal);
    };
    function clear() {
      request++;
      offset = 0;
      status.textContent = "";
      results.replaceChildren();
      more.hidden = true;
    }
    function close() {
      resetMeal();
      clear();
      if (dialog.open) {
        dialog.close();
        document.title = title;
      }
      query.value = "";
      resetBrands();
    }
    function leave() {
      close();
      if (location.hash === "#food-search") {
        if (history.state?.foodSearch) history.back();
        else history.replaceState(null, "", location.pathname + location.search);
      }
    }
    function result(row, token) {
      const item = document.createElement("article");
      if (row.fdc_id) item.dataset.fdcId = row.fdc_id;
      else if (!row.personal && !row.measuredWater) item.dataset.catalogId = row.id;
      const name = displayName(row);
      const action = quick => {
        if (!active(token)) return;
        if (building) return addFood(row,name);
        leave();
        choose(row, slot.value, quick, mode);
      };
      const adjust = button(name, () => action(false));
      const basis = document.createElement("small");
      const kcal = row.nutrition?.energy_kcal;
      basis.textContent = [foodBasis(row),
        Number.isFinite(kcal) && kcal.toLocaleString(undefined, { maximumFractionDigits: 1 }) + " kcal",
        row.fdc_id ? "USDA #" + row.fdc_id : row.personal && "My library",
      ].filter(Boolean).join(" · ");
      adjust.append(basis);
      const quick = button(building ? "+ Add" : mode === "log" ? "Add to diary" : "Save meal", () => action(true));
      quick.setAttribute("aria-label", quick.textContent + " " + name);
      item.append(adjust, quick);
      return item;
    }

    // Older diaries have private saved meals but no personal food library.
    // Show the original portion and category. Never substitute a second source
    // for an access denial or other library error.
    function savedFavorites(templates, words, token) {
      const rows = templates.filter(meal => words.every(word => normalize(meal.label).includes(word)));
      for (const meal of rows) {
        const item = document.createElement("article");
        const name = document.createElement("strong");
        name.textContent = meal.label;
        const label = meals.find(([key]) => key === meal.meal_slot)?.[1];
        const portion = document.createElement("small");
        portion.textContent = label + " · " + meal.quantity + " × serving";
        name.append(portion);
        const add = button("Add to diary", () => {
          if (!active(token)) return;
          leave();
          void logSaved(meal);
        });
        add.setAttribute("aria-label", "Add to diary " + meal.label);
        item.append(name, add);
        results.append(item);
      }
      status.textContent = rows.length ? "Your saved meals keep their original portion and category."
        : "No matching favorites. Save a meal to a category to see it here.";
    }
    let showingBase = false;
    async function search(append = false, relaxed = false) {
      if (!append) clear();
      const token = request;
      if (!active(token)) return;
      const original = query.value.trim();
      const match = foodQuery(original);
      const term = relaxed ? match.fallback : original;
      showingBase = relaxed;
      const selectedBrand = categories[category].name === "Supplements" ? brand.value : "";
      const templates = !building && category === 1 && mode === "log" && personal?.missing?.() ? saved() : null;
      slot.closest("label").hidden = Boolean(templates);
      if (term.length === 1) {
        status.textContent = "Enter at least two characters.";
        return;
      }
      const words = normalize(term).split(/\s+/);
      if (templates) return savedFavorites(templates, words, token);
      if (!category && !term && group.value === "All" && mode === "log") {
        const recent = personal?.history?.() || [];
        results.replaceChildren(...recent.map(row => result(row, token)));
        status.textContent = recent.length ? "Recently logged foods and recipes · newest first"
          : personal?.loaded?.() ? "No recent foods or recipes. Search or choose a category."
          : "Recent foods and recipes unavailable. Search or choose a category.";
        return;
      }
      const favorites = category === 1;
      const recipes = categories[category].name === "Recipes";
      const terms = !term && group.value === "Foods" && category === 0
        ? [...new Set(["Whole foods","Processed foods","Packaged foods","Drinks"]
          .flatMap(name => categories[indexOf(name)].terms))]
        : categories[category].terms;
      more.hidden = true;
      let page = {};
      if (!favorites && !recipes && (term || terms.length)) {
        status.textContent = "Searching…";
        try { page = await lookup([selectedBrand,term].filter(Boolean).join(" "), selectedBrand ? [] : terms, offset); }
        catch { page = { unavailable: true }; }
      }
      if (!active(token)) return;
      const hits = new Map();
      function include(row) {
        if (row.can_log === false || hits.has(row.id) || !match.accepts(row, relaxed)) return;
        const supplement = matches(row,indexOf("Supplements")) ||
          brands.some(name => normalize(row.brand || "") === normalize(name));
        if (group.value === "Foods" && (supplement || row.kind === "recipe" || row.recipe)) return;
        if (group.value === "Supplements") {
          if (!supplement) return;
          if (row.brand && !Array.from(brand.options).some(o => normalize(o.value) === normalize(row.brand))) {
            brand.add(new Option(row.brand,row.brand));
          }
          if (selectedBrand && normalize(row.brand || "") !== normalize(selectedBrand)) return;
        } else if (!matches(row,category)) return;
        hits.set(row.id,row);
      }
      for (const row of page.reference || []) include(row);
      if (!append) {
        const local = favorites ? [] : catalog().filter(row =>
          words.every(word => normalize(displayName(row)).includes(word)));
        for (const row of [...(supplements?.find(term) || []), ...(page.rows || []), ...local, ...(personal?.find(term) || [])]) {
          include(row);
        }
        if (category === 0 && /^(?:plain |drinking |tap |bottled |mineral |spring )?water$/i.test(term)) {
          hits.set("water", { id: "water", name: "Plain water", measuredWater: true,
            serving_size: 100, serving_unit: "mL", nutrition: { water_g: 100 } });
        }
      }
      // Retry once with the same category, brand and permissions, only after
      // a successful lookup. More results must continue the same query.
      if (!append && !relaxed && !hits.size && match.fallback && !page.unavailable && !page.more) {
        return search(false, true);
      }
      const entries = [...hits.values()].map(row => result(row, token));
      results.append(...entries);
      if (append && entries.length) entries[0].querySelector("button").focus();
      if (!page.unavailable) offset += page.reference?.length || 0;
      more.hidden = !page.more && !(append && page.unavailable);
      const count = results.childElementCount;
      status.textContent = count ? count + (count === 1 ? " result. " : " results. ") +
        (building ? "Add foods and review the servings above." : "Select a name to adjust the portion. " + (mode === "log" ? "Add to diary logs one serving." : "Save meal keeps one serving for later."))
        : favorites && !personal?.loaded?.() ? "Favorites are unavailable. Refresh the diary to try again."
        : favorites ? "No matching favorites. Mark a recent food as a favorite in your library."
        : term || category ? "No matches here. Try another name or category."
        : "Enter a name or brand, or choose a category to browse.";
      if (relaxed && count) status.textContent = "Organic status not confirmed. Showing matches for “" + term + "”. " + status.textContent;
      if (page.unavailable) status.textContent += " The online food database is unavailable. Try again.";
    }
    function select(index, keepFoods = false) {
      category = index;
      const selected = categories[index].name;
      filter.value = selected;
      group.value = index === 0 && keepFoods ? "Foods" :
        ["All","Recipes","Supplements","Favorites"].includes(selected) ? selected : "Foods";
      brand.closest("label").hidden = selected !== "Supplements";
      if (selected !== "Supplements") brand.value = "";
      [...get("categories").children].forEach((el,i) => el.setAttribute("aria-pressed", String(i === index)));
      get("hint").textContent = index < 2 ? "" : "Categories use food names and labels. Check the ingredients for processing details.";
      void search();
    }
    categories.forEach(({name}, i) => get("categories").append(button(name, () => select(i))));
    group.onchange = () => group.value === "Foods" ? select(0,true) : select(indexOf(group.value));
    filter.onchange = () => select(indexOf(filter.value));
    brand.onchange = () => void search();
    get("options").hidden = !moreTools;
    get("options").onclick = () => { leave(); moreTools?.(); };
    get("close").onclick = leave;
    dialog.oncancel = event => { event.preventDefault(); leave(); };
    dialog.querySelector("form").onsubmit = event => { event.preventDefault(); void search(); };
    query.oninput = clear;
    more.onclick = () => void search(true, showingBase);
    function open(meal, action = "log", initial = "", type) {
      if (!available()) return;
      resetMeal();
      mode = action;
      slot.value = meal;
      get("options").hidden = !moreTools;
      get("build").hidden = !saveGroup || mode !== "log" || !!type;
      if (saveGroup && (type || mode === "fixed")) startMeal(type);
      query.value = initial;
      if (location.hash !== "#food-search") history.pushState({ foodSearch: true }, "", "#food-search");
      get("day").textContent = date();
      const heading = mode === "log" ? "Search foods" : "Save a meal";
      dialog.querySelector("h2").textContent = heading;
      document.title = heading + " | ReVitalized Academy";
      if (!dialog.open) dialog.showModal();
      dialog.scrollTop = 0;
      select(meal === "supplement" ? categories.findIndex(item => item.name === "Supplements") : 0);
      query.focus();
    }
    function route() {
      if (location.hash !== "#food-search") return close();
      const supplement = new URLSearchParams(location.search).get("slot") === "supplement";
      open(supplement ? "supplement" : slot.value || meals[0][0]);
    }
    window.addEventListener("popstate", route);
    return {
      open, close, route, active: () => dialog.open,
      refreshFavorites() { if (dialog.open && (category === 1 || (!category && !query.value) || categories[category].name === "Recipes")) void search(); },
      dispose() { close(); window.removeEventListener("popstate", route); },
    };
  }

  window.RVAFoodSearch = { mount };
})();
