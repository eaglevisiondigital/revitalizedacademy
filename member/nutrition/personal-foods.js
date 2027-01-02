(() => {
  "use strict";

  function node(tag, text, className) {
    const value = document.createElement(tag);
    if (text !== undefined) value.textContent = text;
    if (className) value.className = className;
    return value;
  }

  function button(label, action) {
    const control = node("button", label);
    control.type = "button";
    control.addEventListener("click", action);
    return control;
  }

  function gtin(code) {
    if (!/^(?:\d{8}|\d{12,14})$/.test(code) || !/[1-9]/.test(code)) return null;
    const padded = code.padStart(14, "0");
    const sum = [...padded].reduce((n, digit, i) => n + Number(digit) * (i % 2 ? 1 : 3), 0);
    return sum % 10 === 0 ? padded : null;
  }

  function previousDay(day) {
    const d = new Date(day + "T12:00:00");
    d.setDate(d.getDate() - 1);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  }

  const format = value => value.toLocaleString(undefined, { maximumFractionDigits: 6 });
  const servings = quantity => format(quantity) + (quantity === 1 ? " serving" : " servings");
  const nutrientLimits = { energy_kcal: 10000, protein_g: 1000, carbohydrate_g: 1500,
    fat_g: 1000, fiber_g: 500, water_g: 10000 };
  const types = { food: "Custom food", recipe: "Custom recipe", favorite: "Favorite", recent: "Recent food" };

  function mount({ root, rpc, mutate, available, date, targets, search, choose, meals }) {
    root.innerHTML = `
      <p class="rvan-source-state" data-personal="status" role="status"></p>
      <details class="rvan-saved" data-personal="library" hidden>
        <summary>Recent foods, favorites &amp; my recipes</summary>
        <div class="rvan-find-form">
          <label>Quick-add meal<select data-personal="slot"></select></label>
        </div>
        <p>Quick add logs one serving. Choose a food to adjust its portion.</p>
        <div data-personal="lists"></div>
      </details>
      <div class="rvan-voice-controls" data-personal="actions" hidden>
        <button type="button" data-personal="new-food">Create custom food</button>
        <button type="button" data-personal="new-recipe">Create recipe</button>
        <button type="button" data-personal="copy">Copy meal or day</button>
      </div>
      <div class="rvan-nutrients" data-personal="editor" hidden></div>`;
    const field = key => root.querySelector(`[data-personal="${key}"]`);
    const editor = field("editor"), library = field("library"), slot = field("slot");
    const status = message => { field("status").textContent = message; };
    for (const [value, label] of meals) slot.add(new Option(label, value));
    let foods = [], recent = [], request = 0, ingredientSearch = 0, missingLibrary = false;
    const tracked = nutrition => Object.fromEntries(targets().flatMap(({ nutrient_key: key }) => {
      const value = nutrition?.[key];
      return Number.isFinite(value) && value >= 0 ? [[key, value]] : [];
    }));
    const personal = food => ({
      ...food, id: "personal:" + food.id, personal: true,
      serving_size: 1, serving_unit: "serving",
    });

    function find(query) {
      const words = query.trim().toLowerCase().split(/\s+/);
      return foods.filter(food => words.every(word => food.name.toLowerCase().includes(word))).map(personal);
    }
    function byBarcode(code) {
      const key = gtin(code);
      const item = key && foods.find(row => gtin(row.barcode) === key);
      return item ? personal(item) : undefined;
    }

    function closeEditor() {
      ingredientSearch++;
      editor.hidden = true;
      editor.replaceChildren();
    }
    function openEditor(markup) {
      closeEditor();
      editor.innerHTML = markup;
      editor.append(button("Cancel", closeEditor));
      editor.hidden = false;
      editor.querySelector("input").focus();
    }
    function save(data) {
      if (!available()) return;
      return mutate("save_my_personal_food", {
        p_request_id: crypto.randomUUID(), p_food: data,
      }, types[data.kind] + " saved. Choose it in your library to log it.");
    }
    function quickAdd(food, id) {
      if (!available()) return;
      return mutate("log_my_client_nutrition_snapshot", {
        p_request_id: id, p_log_date: date(), p_meal_slot: slot.value,
        p_label: food.name, p_quantity: 1, p_basis: "serving",
        p_nutrients: tracked(food.nutrition), p_note: (food.note || types[food.kind]).slice(0, 240),
      }, "One serving added to your diary.");
    }

    function renderItem(food) {
      const item = node("article", undefined, "rvan-saved-item");
      item.append(node("strong", food.name));
      const grams = food.grams_per_serving;
      const kcal = food.nutrition.energy_kcal;
      item.append(node("small", [types[food.kind], grams && format(grams) + " g",
        Number.isFinite(kcal) && format(kcal) + " kcal"].filter(Boolean).join(" · ")));
      if (food.note) item.append(node("small", food.note));
      if (food.kind === "recipe") {
        const macros = [["protein_g", "protein"], ["carbohydrate_g", "carbs"], ["fat_g", "fat"]]
          .filter(([key]) => Number.isFinite(food.nutrition[key]))
          .map(([key, label]) => format(food.nutrition[key]) + " g " + label);
        if (macros.length) item.append(node("small", "Per serving · " + macros.join(" · ")));
        const details = node("details");
        details.append(node("summary", "Ingredients for " + servings(food.yield)));
        for (const ingredient of food.ingredients) {
          details.append(node("p", ingredient.name + " · " + servings(ingredient.quantity)));
          if (ingredient.source) details.append(node("small", ingredient.source));
        }
        item.append(details, button("Edit recipe", () => recipe(food)));
      }
      // A lost response can leave a saved snapshot in the diary. Retry the same
      // item and meal with its original request ID until the library refreshes.
      const requests = new Map();
      item.append(button("Quick add", () => {
        if (!requests.has(slot.value)) requests.set(slot.value, crypto.randomUUID());
        return quickAdd(food, requests.get(slot.value));
      }),
        button("Adjust portion", () => choose(personal(food))));
      if (food.kind !== "favorite" && !foods.some(f => f.kind === "favorite" && f.name === food.name)) {
        item.append(button("Favorite", () => save({
          kind: "favorite", name: food.name, nutrition: tracked(food.nutrition),
          grams_per_serving: grams ?? null, note: food.note || types[food.kind],
        })));
      }
      if (food.kind !== "recent") {
        const forget = button(food.kind === "favorite" ? "Unfavorite" : "Remove", () => {
          if (!available()) return;
          if (food.kind !== "favorite" && !window.confirm("Remove " + food.name + " from your library? Existing diary entries will stay.")) return;
          void mutate("delete_my_personal_food", { p_id: food.id }, "Removed from your library.");
        });
        item.append(forget);
      }
      return item;
    }

    function clear() {
      request++;
      closeEditor();
      field("new-food").hidden = field("copy").hidden = false;
      foods = [];
      recent = [];
      missingLibrary = false;
      slot.selectedIndex = 0;
      library.open = false;
      library.hidden = field("actions").hidden = true;
      field("lists").replaceChildren();
      status("");
    }
    async function refresh() {
      await loadLibrary();
      // Only a missing library allows a serving snapshot without a recipe record.
      if (missingLibrary) {
        field("new-food").hidden = field("copy").hidden = true;
        field("actions").hidden = false;
      }
    }

    async function loadLibrary() {
      const token = ++request;
      try {
        const data = await rpc("get_my_nutrition_library", {});
        if (token !== request) return;
        if (!Array.isArray(data?.foods) || !Array.isArray(data.recent)) throw new Error();
        missingLibrary = false;
        field("new-food").hidden = field("copy").hidden = false;
        foods = data.foods;
        recent = data.recent.map(row => ({ ...row, kind: "recent" }));
        const groups = [
          ["My foods and recipes", foods.filter(row => row.kind !== "favorite")],
          ["Favorites", foods.filter(row => row.kind === "favorite")], ["Recent", recent],
        ];
        field("lists").replaceChildren(...groups.map(([label, rows]) => {
          const list = node("details");
          list.append(node("summary", label + " (" + rows.length + ")"),
            ...rows.map(renderItem));
          if (!rows.length) list.append(node("p", "No entries yet."));
          return list;
        }));
        library.hidden = field("actions").hidden = false;
      } catch (error) {
        if (token !== request) return;
        clear();
        missingLibrary = error?.code === "PGRST202";
        if (!missingLibrary) status("Your personal food library could not be loaded. Search and manual entry are still available.");
      }
    }

    function customFood(code = "") {
      if (!available()) return;
      if (missingLibrary || field("actions").hidden) {
        status("Your food library is unavailable. Refresh the diary or enter the food manually.");
        return;
      }
      openEditor(`
        <h4>Create custom food</h4>
        <p>Enter amounts for one label serving. Leave missing nutrients blank and enter zero only when the label says zero.</p>
        <form class="rvan-log-form" data-personal="label-form">
          <label class="rvan-wide">Food name<input name="label" required maxlength="120"></label>
          <label class="rvan-wide">Barcode (optional)<input name="barcode" inputmode="numeric" maxlength="32"></label>
          <label>Serving description<input name="description" placeholder="e.g. 1 cup" maxlength="180"></label>
          <label>Grams per serving<input name="grams" type="number" min="0.01" max="10000" step="any" inputmode="decimal"></label>
          <label class="rvan-wide">Find a nutrient<input name="filter" type="search" placeholder="Name or category"></label>
          <div class="rvan-wide rvan-results" data-personal="amounts"></div>
          <p class="rvan-wide" data-personal="label-status" role="status"></p>
          <button type="submit">Save custom food</button>
        </form>`);
      const form = field("label-form"), input = name => form.elements.namedItem(name);
      input("barcode").value = code;
      const amounts = field("amounts");
      const inputs = targets().map(({ name, nutrient_key: key, unit, category }) => {
        const label = node("label", name + (unit ? " (" + unit + ")" : ""));
        const amount = node("input");
        Object.assign(amount, { type: "number", min: "0", step: "any", inputMode: "decimal", name: key });
        amount.max = String(nutrientLimits[key] ?? 1000000000);
        amount.addEventListener("invalid", () => { label.hidden = false; });
        label.append(amount);
        amounts.append(label);
        return { label, key, amount, terms: [name, category, key].join(" ").toLowerCase() };
      });
      input("filter").addEventListener("keydown", event => {
        if (event.key === "Enter") event.preventDefault();
      });
      input("filter").addEventListener("input", () => {
        const query = input("filter").value.toLowerCase().trim();
        for (const item of inputs) item.label.hidden = !item.terms.includes(query);
      });
      form.addEventListener("submit", event => {
        event.preventDefault();
        const barcode = input("barcode").value.replace(/[\s-]/g, "");
        const name = input("label").value.trim();
        const nutrition = Object.fromEntries(inputs.filter(row => row.amount.value !== "")
          .map(row => [row.key, row.amount.valueAsNumber]));
        const error = field("label-status");
        if (!name) return error.textContent = "Enter a food name.";
        if (barcode && !gtin(barcode)) return error.textContent = "Check the UPC or EAN, or leave the barcode blank.";
        if (barcode && byBarcode(barcode)) return error.textContent = "This barcode is already in your library.";
        if (!Object.keys(nutrition).length) return error.textContent = "Enter at least one nutrient from the label.";
        void save({ kind: "food", name, nutrition, barcode: barcode || null,
          grams_per_serving: input("grams").valueAsNumber || null,
          note: "Custom food · " + (input("description").value.trim() || "Label serving") });
      });
    }

    function copy() {
      if (!available()) return;
      openEditor(`
        <h4>Copy meal or day</h4>
        <p>Copy your entries to ${date()}. Entries already there will stay.</p>
        <form class="rvan-log-form" data-personal="copy-form">
          <label class="rvan-wide">From date<input type="date" name="from" required></label>
          <label class="rvan-wide">Copy<select name="slot"><option value="">Whole day</option></select></label>
          <button type="submit">Copy to this day</button>
        </form>`);
      const form = field("copy-form"), source = form.elements.namedItem("from");
      const meal = form.elements.namedItem("slot");
      for (const [value, label] of meals) meal.add(new Option(label, value));
      source.max = source.value = previousDay(date());
      form.addEventListener("submit", event => {
        event.preventDefault();
        if (!available()) return;
        void mutate("copy_my_nutrition_day", {
          p_request_id: crypto.randomUUID(), p_from: source.value, p_to: date(), p_meal_slot: meal.value || null,
        }, count => count ? count + (count === 1 ? " entry copied." : " entries copied.") : "No matching entries to copy.");
      });
    }

    function recipe(saved) {
      if (!available() || (saved && !foods.includes(saved))) return;
      openEditor(`
        <h4>${saved ? "Edit recipe" : "Create recipe"}</h4>
        ${saved ? "<p>Changes apply the next time you use this recipe. Your past diary entries will stay the same.</p>" : ""}
        ${missingLibrary ? "<p>Build a meal or smoothie, then choose where to log it. You can save a serving to use again.</p>" : ""}
        <p>Choose foods with recorded nutrients. Only nutrients reported for every ingredient count toward the recipe.</p>
        <form class="rvan-find-form" data-personal="ingredient-search">
          <label>Find an ingredient<input type="search" name="query" placeholder="Food, supplement or brand" required minlength="2" maxlength="100"></label>
          <button type="submit">Search</button>
        </form>
        <p data-personal="search-status" role="status"></p>
        <div class="rvan-results" data-personal="matches"></div>
        <form class="rvan-log-form" data-personal="recipe-form">
          <label class="rvan-wide">Recipe name<input name="title" maxlength="120" required></label>
          <label>Servings made<input type="number" name="yield" min="0.01" max="1000" value="1" step="any" inputmode="decimal" required></label>
          <div class="rvan-wide" data-personal="ingredients"></div>
          <p class="rvan-wide" data-personal="summary" role="status"></p>
          <details class="rvan-wide"><summary>Whole recipe and per serving</summary>
            <div data-personal="panel"></div>
          </details>
          <button type="submit">${saved ? "Save changes" : missingLibrary ? "Use this recipe" : "Save recipe"}</button>
        </form>`);
      const form = field("recipe-form"), yieldField = form.elements.namedItem("yield");
      const matches = field("matches"), rows = field("ingredients"), message = field("search-status");
      const submit = form.querySelector('button[type="submit"]');
      const ingredients = [];
      const proportions = () => ingredients.map(ingredient => ingredient.value());

      // Preview the same complete-profile rule the server applies on save.
      let perServing;
      function calculate() {
        perServing = {};
        const parts = proportions(), servings = yieldField.valueAsNumber;
        const lines = [], summary = [];
        submit.disabled = true;
        field("panel").replaceChildren();
        if (!parts.length) return field("summary").textContent = "Add an ingredient to start.";
        if (!yieldField.validity.valid || !parts.every(part => part.quantity >= 0.01 && part.quantity <= 100)) {
          field("summary").textContent = "Check servings made and each amount. Use 0.01 to 100 servings per ingredient.";
          return;
        }
        let complete = 0, tooLarge = false;
        for (const { nutrient_key: key, name, unit } of targets()) {
          const known = parts.filter(item => Number.isFinite(item.nutrition[key]));
          let detail = known.length ? "Incomplete (" + known.length + "/" + parts.length + ")" : "No data";
          if (known.length === parts.length) {
            const total = parts.reduce((sum, item) => sum + item.nutrition[key] * item.quantity, 0);
            if (total / servings > (nutrientLimits[key] ?? 1000000000)) tooLarge = true;
            perServing[key] = Number((total / servings).toFixed(6));
            const value = format(total / servings) + " " + (unit || "");
            detail = format(total) + " " + (unit || "") + " / " + value;
            if (["energy_kcal", "protein_g", "carbohydrate_g", "fat_g"].includes(key)) summary.push(name + " " + value);
            complete++;
          }
          const line = node("div", undefined, "rvan-nutrient");
          line.append(node("span", name || key), node("span", detail));
          lines.push(line);
        }
        field("panel").replaceChildren(...lines);
        field("summary").textContent = complete ?
          "Per serving · " + (summary.join(" · ") || complete + " nutrients recorded") :
          "No nutrient is available for every ingredient. Choose foods with overlapping nutrition data.";
        if (tooLarge) field("summary").textContent = "A nutrient exceeds the per-serving limit. Check amounts and servings made.";
        submit.disabled = !complete || tooLarge;
      }

      function add(food, restoring = false) {
        if (ingredients.length >= 100) return message.textContent = "Use up to 100 ingredients.";
        const grams = food.grams_per_serving || (food.serving_unit === "g" && food.serving_size);
        const name = (food.supplement ? food.brand + " · " + food.name : food.name).slice(0, 120);
        const source = restoring ? food.source : (food.supplement ? `${food.serving_size} ${food.serving_unit} · ${food.id.replace(/^dsld-/, "NIH label #")}` :
          food.fdc_id ? "USDA FoodData Central #" + food.fdc_id :
          food.personal ? food.note || types[food.kind] : "RVA food catalog").slice(0, 240);
        // Reopen the original label snapshot, even if the catalog has since changed.
        const nutrition = restoring ? food.nutrition : tracked(food.nutrition);
        const row = node("fieldset", undefined, "rvan-manual-nutrients");
        row.innerHTML = `<legend></legend><small class="rvan-wide"></small>
          <label>Amount<input type="number" step="any" min="0.000001" inputmode="decimal" value="1" required></label>
          <label>Unit<select></select></label>`;
        row.querySelector("legend").textContent = name;
        row.querySelector("small").textContent = [source, grams && format(grams) + " g per serving"].filter(Boolean).join(" · ");
        const amount = row.querySelector("input"), unit = row.querySelector("select");
        if (restoring) amount.value = food.quantity;
        const savedUnit = restoring && source?.match(/^(.+?) · NIH label #\d+$/)?.[1];
        unit.add(new Option(food.supplement ? `${food.serving_size} ${food.serving_unit}` : savedUnit || "Serving", "1"));
        if (grams > 0) {
          unit.add(new Option("Grams", String(1 / grams)));
          unit.add(new Option("Ounces", String(28.349523125 / grams)));
          for (const portion of food.source_portions || []) {
            if (portion.amount > 0 && portion.gram_weight > 0 && portion.description) {
              const weight = portion.gram_weight / portion.amount;
              unit.add(new Option(portion.description + " (" + format(weight) + " g)", String(weight / grams)));
            }
          }
        }
        const item = { value: () => ({
          name, source, nutrition, grams_per_serving: grams || null, quantity: Number((amount.valueAsNumber * Number(unit.value)).toPrecision(12)),
        }) };
        ingredients.push(item);
        row.append(button("Remove ingredient", () => {
          ingredients.splice(ingredients.indexOf(item), 1);
          row.remove();
          calculate();
        }));
        rows.append(row);
        if (restoring) return;
        matches.replaceChildren();
        message.textContent = "";
        calculate();
        amount.focus();
      }

      const searchForm = field("ingredient-search");
      searchForm.addEventListener("input", () => {
        ingredientSearch++;
        matches.replaceChildren();
        message.textContent = "";
      });
      searchForm.addEventListener("submit", async event => {
        event.preventDefault();
        if (!available()) return;
        const query = searchForm.elements.namedItem("query").value.trim();
        if (query.length < 2) return;
        const token = ++ingredientSearch;
        matches.replaceChildren();
        message.textContent = "Searching…";
        let results = [], failed = false;
        try { results = await search(query); } catch { failed = true; }
        if (token !== ingredientSearch || !available()) return;
        const entries = [...results, ...find(query)].filter(food => Object.keys(tracked(food.nutrition)).length);
        message.textContent = (failed ? "Food search is unavailable. " : "") +
          (entries.length ? "Choose an ingredient." : "No foods with nutrition data found.");
        for (const food of entries) {
          const label = (food.brand ? food.brand + " · " : "") + food.name;
          const source = food.supplement ? window.RVASupplements.summary(food) :
            food.fdc_id ? "USDA #" + food.fdc_id : food.personal ? types[food.kind] : "RVA";
          matches.append(button(label + " · " + source, () => add(food)));
        }
      });
      form.addEventListener("input", calculate);
      form.addEventListener("submit", event => {
        event.preventDefault();
        const name = form.elements.namedItem("title").value.trim();
        if (!name) return field("summary").textContent = "Enter a recipe name.";
        calculate();
        if (submit.disabled || !available()) return;
        const parts = proportions();
        if (missingLibrary) {
          const names = parts.map(part => format(part.quantity) + " × " + part.name);
          const note = `Makes ${yieldField.value} ${yieldField.valueAsNumber === 1 ? "serving" : "servings"} · ${names.join(" + ")}`;
          // The diary stores one serving and scales it by the chosen amount.
          choose({ personal: true, kind: "recipe", name, nutrition: perServing,
            note: note.length > 220 ? note.slice(0, 219) + "…" : note });
          closeEditor();
          return;
        }
        const data = { kind: "recipe", name, yield: yieldField.valueAsNumber, ingredients: parts };
        if (!saved) return void save(data);
        void mutate("update_my_personal_recipe", {
          p_id: saved.id, p_food: data,
          p_expected: { name: saved.name, ingredients: saved.ingredients, yield: saved.yield },
        }, "Recipe updated.");
      });
      if (saved) {
        const title = form.elements.namedItem("title");
        title.value = saved.name;
        yieldField.value = saved.yield;
        for (const part of saved.ingredients) add(part, true);
        title.focus();
      }
      calculate();
    }

    field("new-food").addEventListener("click", () => customFood());
    field("new-recipe").addEventListener("click", () => recipe());
    field("copy").addEventListener("click", copy);
    return { clear, refresh, find, byBarcode, history: () => recent.map(personal), loaded: () => !library.hidden,
      missing: () => missingLibrary, unknownBarcode: customFood };
  }

  window.RVAPersonalFoods = { mount };
})();
