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
  ].map(([name, words]) => {
    const terms = words ? words.split(",") : [];
    const variants = terms.map(word => word.endsWith("y") ? word.slice(0,-1) + "(?:y|ies)" : word + "(?:es|s)?");
    return { name, terms, match: new RegExp("\\b(?:" + variants.join("|") + ")\\b", "i") };
  });
  const normalize = value => value.toLowerCase().replace(/[-_]/g, " ");
  function matches(row, index) {
    if (index === 0) return true;
    if (index === 1) return row.kind === "favorite";
    const tags = [row.food_category, row.category, ...(Array.isArray(row.tags) ? row.tags : [])]
      .filter(value => typeof value === "string").map(normalize);
    if (tags.includes(normalize(categories[index].name))) return true;
    if (categories.slice(2).some(item => tags.includes(normalize(item.name)))) return false;
    return categories[index].match.test(normalize(row.name));
  }

  function mount({ panel, meals, date, available, personal, catalog, lookup, saved, logSaved, choose, displayName, foodBasis }) {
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
        <div class="food-choices" data-food="categories" role="group" aria-label="Food categories"></div>
        <small data-food="hint"></small>
        <label>Meal category<select data-food="slot"></select></label>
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
    function clear() {
      request++;
      offset = 0;
      status.textContent = "";
      results.replaceChildren();
      more.hidden = true;
    }
    function close() {
      clear();
      if (dialog.open) {
        dialog.close();
        document.title = title;
      }
      query.value = "";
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
      const quick = button(mode === "log" ? "Add to diary" : "Save meal", () => action(true));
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
    async function search(append = false) {
      if (!append) clear();
      const token = request;
      if (!active(token)) return;
      const term = query.value.trim();
      const templates = category === 1 && mode === "log" && personal?.missing?.() ? saved() : null;
      slot.closest("label").hidden = Boolean(templates);
      if (term.length === 1) {
        status.textContent = "Enter at least two characters.";
        return;
      }
      const words = normalize(term).split(/\s+/);
      if (templates) return savedFavorites(templates, words, token);
      const favorites = category === 1;
      const { terms } = categories[category];
      more.hidden = true;
      let page = {};
      if (!favorites && (term || terms.length)) {
        status.textContent = "Searching…";
        try { page = await lookup(term, terms, offset); }
        catch { page = { unavailable: true }; }
      }
      if (!active(token)) return;
      const hits = new Map();
      for (const row of page.reference || []) hits.set(row.id, row);
      if (!append) {
        const local = favorites ? [] : catalog().filter(row =>
          words.every(word => normalize(displayName(row)).includes(word)));
        for (const row of [...(page.rows || []), ...local, ...(personal?.find(term) || [])]) {
          if (matches(row, category) && !hits.has(row.id)) hits.set(row.id, row);
        }
        if (category === 0 && /^(?:plain |drinking |tap |bottled |mineral |spring )?water$/i.test(term)) {
          hits.set("water", { id: "water", name: "Plain water", measuredWater: true,
            serving_size: 100, serving_unit: "mL", nutrition: { water_g: 100 } });
        }
      }
      const entries = [...hits.values()].map(row => result(row, token));
      results.append(...entries);
      if (append && entries.length) entries[0].querySelector("button").focus();
      if (!page.unavailable) offset += page.reference?.length || 0;
      more.hidden = !page.more && !(append && page.unavailable);
      const count = results.childElementCount;
      status.textContent = count ? count + (count === 1 ? " result. " : " results. ") +
        "Select a name to adjust the portion. " + (mode === "log" ? "Add to diary logs one serving." : "Save meal keeps one serving for later.")
        : favorites && !personal?.loaded?.() ? "Favorites are unavailable. Refresh the diary to try again."
        : favorites ? "No matching favorites. Mark a recent food as a favorite in your library."
        : term || category ? "No matches here. Try another name or category."
        : "Enter a name or brand, or choose a category to browse.";
      if (page.unavailable) status.textContent += " The online food database is unavailable. Try again.";
    }
    function select(index) {
      category = index;
      [...get("categories").children].forEach((el,i) => el.setAttribute("aria-pressed", String(i === index)));
      get("hint").textContent = index < 2 ? "" : "Categories use food names and labels. Check the ingredients for processing details.";
      void search();
    }
    categories.forEach(({name}, i) => get("categories").append(button(name, () => select(i))));
    get("close").onclick = leave;
    dialog.oncancel = event => { event.preventDefault(); leave(); };
    dialog.querySelector("form").onsubmit = event => { event.preventDefault(); void search(); };
    query.oninput = clear;
    more.onclick = () => void search(true);
    function open(meal, action = "log", initial = "") {
      if (!available()) return;
      mode = action;
      slot.value = meal;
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
      refreshFavorites() { if (dialog.open && category === 1) void search(); },
      dispose() { close(); window.removeEventListener("popstate", route); },
    };
  }

  window.RVAFoodSearch = { mount };
})();
