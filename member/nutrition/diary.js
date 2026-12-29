(() => {
  "use strict";

  const meals = [["breakfast", "Breakfast"], ["lunch", "Lunch"], ["dinner", "Dinner"],
    ["snack", "Snacks"], ["supplement", "Supplements"], ["water", "Water / Hydration"], ["other", "Other"]];
  const mealSlots = new Set(meals.map(([slot]) => slot));

  const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const fluidOunce = 29.5735295625;
  const waterUnits = new Map([["ml", 1], ["oz", fluidOunce], ["l", 1000], ["cup", 8 * fluidOunce]]);
  const coreFields = new Set(["energy_kcal", "protein_g", "carbohydrate_g", "fat_g"]);

  // Targets contain the active catalog, including nutrients with no goal or known intake.
  // Include historical numeric keys as well and preserve very small measured values.
  const activeTargets = day => (day.targets || []).map(t => t.source === "program_reference"
    ? { ...t, target: null, minimum: null, maximum: null } : t);
  function renderNutrients(container, day, portion = false) {
    const catalog = new Map(activeTargets(day).map(t => [t.nutrient_key, t]));
    for (const [key, value] of Object.entries(day.totals || {})) {
      if (number(value) !== null && !catalog.has(key)) catalog.set(key, { nutrient_key: key, name: key });
    }
    const disclosure = node("details", undefined, "rvan-nutrients");
    disclosure.open = !portion;
    const heading = node("summary", `All nutrients (${catalog.size})`);
    const search = node("input");
    search.type = "search";
    search.placeholder = "Find a nutrient or category";
    search.setAttribute("aria-label", "Find a nutrient or category");
    const count = node("p");
    count.setAttribute("role", "status");
    const list = node("div", undefined, "rvan-nutrient-list");
    const entries = [...catalog.values()].sort((a,b) =>
      (a.category || "").localeCompare(b.category || "") || a.name.localeCompare(b.name));
    const render = () => {
      const filter = search.value.trim().toLowerCase();
      const visible = entries.filter(t => [t.name, t.category, t.nutrient_key].join(" ").toLowerCase().includes(filter));
      const rows = [];
      let category, measured = 0;
      for (const target of visible) {
        if (category !== target.category && target.category) {
          category = target.category;
          rows.push(node("h4", category.replaceAll("_", " ")));
        }
        const value = number(day.totals?.[target.nutrient_key]);
        if (value !== null) measured++;
        const row = node("div", undefined, "rvan-nutrient");
        const amount = value === null ? "No data" :
          `${value.toLocaleString(undefined, { maximumFractionDigits: 6 })} ${target.unit || ""}`.trim();
        row.append(node("span", target.name), node(value === null ? "span" : "strong", amount));
        if (!portion && number(target.target) !== null) {
          row.append(node("span", `Target ${target.target} ${target.unit || ""}`));
        }
        rows.push(row);
      }
      count.textContent = visible.length ? `${measured} of ${visible.length} with recorded values` : "No matching nutrients.";
      list.replaceChildren(...rows);
    };
    search.addEventListener("input", render);
    render();
    disclosure.append(heading, search, count, list);
    container.replaceChildren(disclosure);
  }

  function mount({ root, client, userId, initialDate, isCurrent = () => true }) {
    root.innerHTML = `
      <section class="rvan-diary" data-nutrition="diary-card" aria-label="Nutrition diary" aria-busy="true">
        <section class="rvan-assigned-plan" aria-label="Assigned Meal Plan">
          <div class="rvan-week-tabs" aria-label="Meal plan week">
            <button type="button" data-nutrition="this-week" aria-pressed="true">This Week</button>
            <button type="button" data-nutrition="next-week" aria-pressed="false">Next Week</button>
          </div>
          <div class="rvan-plan-body">
            <div class="rvan-week-days" aria-label="Meal plan days" data-nutrition="week-days"></div>
            <section data-nutrition="highlights" hidden></section>
            <div class="rvan-hot" role="group" aria-label="Log in your diary">
              <button type="button" data-hot="water" data-nutrition="add-water" aria-controls="water-form" aria-expanded="false">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-13ZM9 15a3 3 0 0 0 3 3"/></svg>Water
              </button>
              <button type="button" data-hot="meal" aria-haspopup="dialog">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12h20c-1 5-4 8-10 8s-9-3-10-8ZM8 21h8M7 9C9 7 5 5 7 3m5 6c2-2-2-4 0-6m5 6c2-2-2-4 0-6"/></svg>Full meal
              </button>
              <button type="button" data-hot="food" aria-haspopup="dialog">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8C2 2 1 16 8 21c2 1 3-1 4-1s2 2 4 1c7-5 6-19-4-13ZM12 8c0-3-1-4-3-6m4 4c1-3 3-4 6-4-1 3-3 4-6 4Z"/></svg>Food
              </button>
              <button type="button" data-hot="supplement" aria-haspopup="dialog">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12 12 4a5.66 5.66 0 0 1 8 8l-8 8a5.66 5.66 0 0 1-8-8ZM8 8l8 8"/></svg>Supplement
              </button>
            </div>
            <div class="rvan-hydration">
              <span data-nutrition="water-total" aria-live="polite"></span>
              <form class="rvan-find-form" id="water-form" data-nutrition="water-form" hidden>
                <label>Amount<input type="number" data-nutrition="water-amount" min="0.01" max="10000" step="any"
                  inputmode="decimal" required></label>
                <label>Unit<select data-nutrition="water-unit">
                  <option value="ml">mL</option><option value="oz">US fl oz</option>
                  <option value="l">Liters (L)</option><option value="cup">US cups (8 fl oz)</option>
                </select></label>
                <button type="submit">Done</button>
              </form>
            </div>
            <section class="rvan-quick" data-nutrition="quick" aria-label="Quick add" hidden>
              <a data-nutrition="to-detox" hidden>Back to Detox</a>
              <div class="rvan-heading">
                <h3>Quick add</h3>
                <button type="button" data-nutrition="add-type" aria-expanded="false" aria-controls="rvan-type-form">Add meal type</button>
              </div>
              <form id="rvan-type-form" data-nutrition="type-form" hidden>
                <label>Meal name<input data-nutrition="type-name" required maxlength="36" placeholder="Lunch 2"></label>
                <label>Category<select data-nutrition="type-slot"></select></label>
                <button type="submit">Add</button>
                <small>Meals with this name stay together in your diary.</small>
                <p data-nutrition="type-error" role="alert"></p>
              </form>
              <div class="rvan-quick-slots" role="group" aria-label="Meal type" data-nutrition="quick-slots"></div>
              <div data-nutrition="quick-items"></div>
              <p data-nutrition="quick-feedback"></p>
              <button type="button" class="rvan-summary-cta" data-nutrition="browse">Search foods</button>
              <button type="button" class="rvan-summary-cta" data-nutrition="save-slot">Save a meal</button>
            </section>
            <dialog class="rvan-meal-picker" aria-labelledby="rvan-meal-title" data-nutrition="meal-picker">
              <div class="rvan-heading">
                <h2 id="rvan-meal-title">Log a meal</h2>
                <button type="button" data-nutrition="meal-close">Close</button>
              </div>
              <p data-nutrition="meal-date"></p>
              <label>Meal type<select data-nutrition="meal-select"></select></label>
              <button type="button" data-nutrition="build-meal" hidden>Choose multiple foods</button>
              <input data-nutrition="meal-filter" type="search" aria-label="Find a recipe or saved meal" placeholder="Find a recipe or saved meal">
              <p data-nutrition="meal-status" role="status"></p>
              <div data-nutrition="meal-options"></div>
            </dialog>
            ${window.RVABowelLogging ? '<section class="rvan-bowel" data-nutrition="bowel" aria-label="Bowel movements" hidden></section>' : ''}
            <div data-nutrition="plan"></div>
            <div class="rvan-saved">
              <div class="rvan-heading">
                <h3>My saved meals</h3>
                <button type="button" data-nutrition="create-meal">+ Save a meal</button>
              </div>
              <div data-nutrition="saved-list"></div>
            </div>
            <button type="button" class="rvan-summary-cta" data-nutrition="summary-link">View Nutrition Summary</button>
          </div>
        </section>

        <div class="rvan-status-line">
          <p data-nutrition="diary-status" role="status"></p>
          <button type="button" data-nutrition="retry" hidden>Refresh diary</button>
        </div>

        <div class="rvan-diary-layout">
          <section class="rvan-panel">
            <h3>Food Diary</h3>
            <div class="rvan-diary-list" data-nutrition="diary-list"></div>
          </section>

          <details class="rvan-panel rvan-add" data-nutrition="more-tools">
            <summary>Add Food or Recipe · More options</summary>
            <section data-nutrition="meal-capture" aria-label="Photo and voice logging"></section>
            <form class="rvan-find-form" data-nutrition="search-form" role="search" aria-label="Food database">
              <label>Search foods
                <input type="search" data-nutrition="search" placeholder="Food, supplement or brand" maxlength="100" required>
              </label>
              <button type="submit">Search</button>
            </form>
            <button type="button" class="rvan-manual" data-nutrition="supplements">Browse supplements</button>
            <div class="rvan-results" data-nutrition="results"></div>
            <form class="rvan-find-form" data-nutrition="barcode-form">
              <label>Barcode
                <input type="text" data-nutrition="barcode" inputmode="numeric" autocomplete="off" maxlength="32" placeholder="UPC or EAN" required>
              </label>
              <button type="submit">Find barcode</button>
              <button type="button" data-nutrition="scan" hidden aria-expanded="false" aria-controls="rvan-scanner">Scan barcode</button>
            </form>
            <span class="rvan-mode-chip" data-nutrition="barcode-mode">Type the UPC or EAN</span>
            <div class="rvan-scanner rvan-scanner-idle" id="rvan-scanner" data-nutrition="scanner" aria-hidden="true" inert>
              <div class="rvan-camera-frame" aria-label="Align a barcode inside the viewfinder">
                <video data-nutrition="video" aria-label="Barcode camera preview" muted playsinline></video>
              </div>
              <button type="button" data-nutrition="scan-cancel">Cancel scan</button>
            </div>
            <p class="rvan-source-state" data-nutrition="find-status" role="status"></p>
            <div class="rvan-voice-controls" data-nutrition="voice-controls" hidden>
              <button type="button" data-nutrition="voice">Search by voice</button>
              <span class="rvan-mode-chip" data-nutrition="voice-status" role="status" hidden></span>
            </div>
            <div data-nutrition="personal"></div>
            <button type="button" class="rvan-manual" data-nutrition="manual" aria-pressed="false">Enter food manually</button>
            <form class="rvan-log-form" data-nutrition="log-form">
              <label class="rvan-wide" data-nutrition="source-label">Food or Recipe
                <select data-nutrition="source" required></select>
              </label>
              <label class="rvan-wide" data-nutrition="manual-field" hidden>Food name
                <input type="text" data-nutrition="manual-label" maxlength="120">
              </label>
              <fieldset class="rvan-wide rvan-manual-nutrients" data-nutrition="manual-nutrients" hidden>
                <legend>Nutrition per serving</legend>
                <label>Calories (kcal)<input type="number" data-manual-nutrient="energy_kcal" min="0" max="10000" step="any" inputmode="decimal" required></label>
                <label>Protein (g)<input type="number" data-manual-nutrient="protein_g" min="0" max="1000" step="any" inputmode="decimal" required></label>
                <label>Carbs (g)<input type="number" data-manual-nutrient="carbohydrate_g" min="0" max="1500" step="any" inputmode="decimal" required></label>
                <label>Fat (g)<input type="number" data-manual-nutrient="fat_g" min="0" max="1000" step="any" inputmode="decimal" required></label>
                <label>Fiber (g, optional)<input type="number" data-manual-nutrient="fiber_g" min="0" max="500" step="any" inputmode="decimal"></label>
              </fieldset>
              <p class="rvan-source-state rvan-wide" id="rvan-serving-basis" data-nutrition="source-state" aria-live="polite"></p>
              <label>Meal
                <select data-nutrition="slot">${meals.map(([slot, label]) => `<option value="${slot}">${label}</option>`).join("")}</select>
              </label>
              <label>Amount
                <input type="number" data-nutrition="quantity" min="0.000001" step="any" value="1" aria-describedby="rvan-serving-basis" required>
              </label>
              <label>Unit<select data-nutrition="unit"><option value="1">Serving</option></select></label>
              <div class="rvan-wide" data-nutrition="portion"></div>
              <label class="rvan-wide">Note (optional)
                <input type="text" data-nutrition="note" maxlength="240">
              </label>
              <label class="rvan-wide">When to use it
                <select data-nutrition="mode">
                  <option value="log">Add to this day</option>
                  <option value="fixed">Save for any day</option>
                  <option value="weekly">Repeat on selected weekdays</option>
                </select>
              </label>
              <fieldset class="rvan-wide rvan-weekdays" data-nutrition="weekdays" hidden>
                <legend>Repeat every week</legend>
                ${weekdays.map((name,index) => `<label><input type="checkbox" value="${index}"><span>${name}</span></label>`).join("")}
              </fieldset>
              <p class="rvan-wide rvan-source-state" data-nutrition="repeat-hint" hidden>Save once, then choose when to log it. Saving a meal leaves your diary unchanged.</p>
              <button type="submit" disabled>Add to Diary</button>
            </form>
          </details>
        </div>
        <section class="rvan-panel rvan-daily-summary" aria-labelledby="rvan-summary-title">
          <div class="rvan-heading">
            <h2 id="rvan-summary-title" tabindex="-1" data-nutrition="summary-title">Daily Nutrition</h2>
            <div class="rvan-date-nav">
              <button type="button" data-nutrition="prev" aria-label="Previous day">‹</button>
              <input type="date" data-nutrition="date" aria-label="Diary date">
              <button type="button" data-nutrition="next" aria-label="Next day">›</button>
              <button type="button" data-nutrition="today">Today</button>
            </div>
          </div>
          <div class="rvan-summary" data-nutrition="summary"></div>
          <div data-nutrition="full-profile"></div>
        </section>

        <section class="rvan-panel">
          <h3>Daily Nutrient Targets</h3>
          <div class="rvan-target-list" data-nutrition="targets"></div>
        </section>
        <section class="rvan-panel">
          <h3>Seven-Day Diary</h3>
          <div class="rvan-trends" data-nutrition="trends"></div>
        </section>

      </section>`;
    const panel = root.firstElementChild;
    const el = (name) => panel.querySelector(`[data-nutrition="${name}"]`);

    let disposed = false, ready = false, writing = false, request = 0, findRequest = 0;
    const active = () => !disposed && isCurrent();
    let selectedDate = validDate(initialDate) ? initialDate : dateKey(), sources = new Map();
    let followToday = selectedDate === dateKey();
    let draft = false, rolloverPending = false;
    let manual = false, camera, scanner, detector, recognition, listening = false;
    let manualRequest, lookupNutrients, tracked = new Set();
    const checkedDays = () => [...el("weekdays").querySelectorAll("input:checked")].map(field => Number(field.value));
    const manualFields = [...el("manual-nutrients").querySelectorAll("input")];
    const submitButton = el("log-form").querySelector('button[type="submit"]');
    el("date").value = selectedDate;
    const captureRoot = el("meal-capture");
    const photo = window.RVAClientMealPhoto?.mount({
      root: captureRoot, client, userId, meals,
      available: () => active() && ready && !writing,
      date: () => selectedDate, tracks: key => tracked.has(key),
      beforeCapture() { findRequest++; stopVoice(); stopCamera(); },
      save: saveProposals, reload: () => refresh(),
    });
    let dayTargets = [], selectedFood;
    const personalRoot = el("personal");
    const library = window.RVAPersonalFoods?.mount({
      root: personalRoot, rpc, mutate, available: () => active() && ready && !writing,
      date: () => selectedDate, targets: () => dayTargets, search: remoteFoods, choose: chooseLookupResult, meals,
    });
    // The full-page browser asks for matching on-device foods synchronously.
    // Label rows have their own IDs and only appear in All and Supplements.
    const personal = library && {
      ...library,
      find(query) {
        const labels = window.RVASupplements?.find(query) || [];
        return [...labels.map(row => ({ ...row, tags: ["Supplements"] })), ...library.find(query)];
      },
    };
    const bowel = window.RVABowelLogging?.mount({
      root: el("bowel"), rpc, date: () => selectedDate, dateKey, navigate,
      active, available: () => active() && ready && !writing, setWriting, resumeDay,
    });

    const fromDetox = new URLSearchParams(location.search).get("slot") === "supplement";
    let quickSlot = fromDetox ? "supplement" : "breakfast", savedMeals;
    const browser = window.RVAFoodSearch?.mount({
      panel, meals, personal, displayName, foodBasis, date: () => dayLabel(selectedDate),
      available: () => active() && ready && !writing,
      catalog: () => [...sources.entries()].map(([key, {type, row}]) =>
        type === "recipe" ? { ...row, id: key, name: row.name || row.title, recipe: true } : row),
      lookup: browseFoods,
      moreTools() {
        el("more-tools").open = true;
        el("search").focus();
        el("more-tools").scrollIntoView({block:"start"});
      },
      saved: () => savedMeals?.filter(canLogSaved),
      logSaved, trackedValues,
      saveGroup({ slot, label, nutrients, note, save }) {
        if (!canAdd() || !mealSlots.has(slot)) return;
        quickSlot = slot;
        const meal = { p_meal_slot:slot, p_quantity:1, p_label:label, p_nutrients:nutrients, p_note:note };
        // One serving is the entire reviewed meal. Both writers validate the
        // full snapshot and ownership. Never write each selection separately.
        return save
          ? mutate("save_my_meal_template", { ...meal, p_source_type:"manual",
              p_source_id:null, p_weekdays:[] }, "Meal saved for later.")
          : mutate("log_my_client_nutrition_snapshot", { ...meal, p_log_date:selectedDate,
              p_request_id:crypto.randomUUID(), p_basis:"serving" }, "Meal added to your diary.");
      },
      choose(row, slot, quick, mode) {
        if (!active() || !ready || writing || !mealSlots.has(slot)) return;
        quickSlot = el("slot").value = slot;
        el("mode").value = mode;
        if (quick) el("note").value = "";
        updateMode();
        if (!quick) el("more-tools").open = true;
        chooseLookupResult(row);
        if (row.fdc_id && row.brand) el("manual-label").value = displayName(row).slice(0, 120);
        renderQuick();
        if (quick && !submitButton.disabled) {
          el("log-form").requestSubmit();
          el("diary-status").scrollIntoView({block:"center"});
        } else {
          el("more-tools").open = true;
          el("log-form").scrollIntoView({block:"center"});
        }
      },
    });
    function renderQuick() {
      if (!browser) return;
      if (fromDetox) {
        el("to-detox").href = "/member/detox/?date=" + selectedDate;
        el("to-detox").hidden = false;
      }
      el("quick-feedback").textContent = "";
      const matches = (savedMeals || []).filter(meal => meal.meal_slot === quickSlot && canLogSaved(meal));
      const label = meals.find(([key]) => key === quickSlot)[1];
      for (const button of el("quick-slots").querySelectorAll("button[value]")) button.setAttribute("aria-pressed",String(button.value === quickSlot));
      el("save-slot").textContent = "Save a meal for " + label;
      el("quick-items").replaceChildren(...matches.map(meal => {
        const add = node("button", "+ " + meal.label + " · " + format(meal.quantity) + " × serving");
        add.type = "button";
        add.onclick = () => logSaved(meal);
        return add;
      }));
      if (!matches.length) el("quick-items").append(node("p", savedMeals
        ? "Save a meal here to add it with one tap next time."
        : "Choose Search foods to add a serving to " + label + "."));
    }
    function canLogSaved(meal) {
      return meal.available && (!meal.weekdays.length || meal.weekdays.includes(midday(selectedDate).getDay()));
    }
    async function logSaved(meal) {
      const date = selectedDate;
      const saved = await mutate("log_my_meal_template", {
        p_template_id: meal.id, p_log_date: date, p_request_id: crypto.randomUUID(),
      }, "Saved meal added to your diary.");
      if (saved && active() && ready && selectedDate === date && quickSlot === meal.meal_slot) {
        el("quick-feedback").textContent = meal.label + " added for " + dayLabel(date) + ".";
      }
    }
    // A named meal still belongs to the diary's standard meal category.
    // Keep the member's name in the visible note so the same entries group
    // together after a reload, including in diaries with the original schema.
    const mealTypes = new Map(meals.map(([slot,label]) => [slot,{slot,label}]));
    const picker = el("meal-picker");
    const mealSelect = el("meal-select");
    const canAdd = () => active() && ready && !writing;
    function rememberType(slot, label) {
      const key = slot + ":" + label;
      if (!mealTypes.has(key)) {
        mealTypes.set(key, {slot,label,note:"Meal · " + label});
        addMealControl(key);
      }
      return key;
    }
    function mealGroup(item) {
      const slot = mealSlots.has(item.meal_slot) ? item.meal_slot : "other";
      const label = item.note?.match(/^Meal · ([^\r\n]{1,36})(?:\n|$)/)?.[1];
      return label && slot !== "water" ? rememberType(slot,label) : slot;
    }
    function addMealControl(key) {
      const {slot,label,note} = mealTypes.get(key);
      const group = node("div", undefined, "rvan-meal-choice");
      if (!note) {
        const button = node("button", label);
        button.type = "button";
        button.value = slot;
        button.onclick = () => { quickSlot = slot; renderQuick(); };
        group.append(button);
      }
      if (slot !== "water") {
        mealSelect.add(new Option(label,key));
        const add = node("button", note ? label + "  +" : "+");
        add.type = "button";
        add.setAttribute("aria-label", "Add to " + label);
        add.setAttribute("aria-haspopup", "dialog");
        add.dataset.mealAdd = key;
        add.onclick = () => openMealPicker(key);
        group.append(add);
      }
      el("quick-slots").append(group);
    }
    for (const [slot,label] of meals) {
      addMealControl(slot);
      if (slot !== "water") el("type-slot").add(new Option(label,slot));
    }
    function toggleMealType(show) {
      el("type-form").hidden = !show;
      el("add-type").setAttribute("aria-expanded",String(show));
      el("type-error").textContent = "";
      if (show) {
        el("type-slot").value = quickSlot === "water" ? "breakfast" : quickSlot;
        el("type-name").focus();
      }
    }
    el("add-type").onclick = () => toggleMealType(el("type-form").hidden);
    el("type-form").onsubmit = event => {
      event.preventDefault();
      if (!canAdd()) return;
      const label = el("type-name").value.trim().replace(/\s+/g, " ");
      if (!label || [...mealTypes.values()].some(type => type.label.toLowerCase() === label.toLowerCase())) {
        el("type-error").textContent = "Choose a new meal name.";
        return;
      }
      const key = rememberType(el("type-slot").value,label);
      toggleMealType(false);
      el("type-form").reset();
      el("quick-slots").lastElementChild.querySelector("button").focus();
      el("quick-feedback").textContent = "Tap + to add a recipe to " + mealTypes.get(key).label + ".";
    };
    function closeMealPicker() {
      if (picker.open) picker.close();
      el("meal-options").replaceChildren();
      el("meal-filter").value = "";
      el("meal-status").textContent = "";
      mealSelect.disabled = el("meal-filter").disabled = false;
    }
    function openMealPicker(key) {
      if (!canAdd() || !mealTypes.has(key)) return;
      mealSelect.value = key;
      el("meal-date").textContent = dayLabel(selectedDate);
      renderMealOptions();
      picker.showModal();
    }
    function renderMealOptions() {
      const target = el("meal-options");
      const selected = mealTypes.get(mealSelect.value);
      if (!selected) return;
      const {slot,label,note} = selected;
      const date = selectedDate;
      const filter = el("meal-filter").value.trim().toLowerCase();
      const valid = () => picker.open && canAdd() && date === selectedDate &&
        selected === mealTypes.get(mealSelect.value);
      target.replaceChildren();
      function option(name, detail, action, id) {
        if (!name || !name.toLowerCase().includes(filter)) return;
        const row = node("article"), title = node("div");
        title.append(node("strong", name), node("small", detail));
        const add = node("button", "+ Add");
        add.type = "button";
        if (id) add.dataset.mealRecipe = id;
        add.setAttribute("aria-label", "Add " + name + " to " + label);
        add.onclick = async () => {
          if (!valid()) return;
          closeMealPicker();
          const saved = await action();
          if (saved && canAdd() && selectedDate === date) {
            el("quick-feedback").textContent = name + " added to " + label + ".";
          }
        };
        row.append(title,add);
        target.append(row);
        return row;
      }
      for (const meal of savedMeals || []) {
        if (!note && canLogSaved(meal) && meal.meal_slot === slot) {
          option(meal.label,"Saved meal · " + format(meal.quantity) + " × serving",() => logSaved(meal));
        }
      }
      const base = {p_log_date:date,p_meal_slot:slot,p_quantity:1,p_note:note || null};
      for (const recipe of personal?.find("") || []) {
        if (recipe.kind !== "recipe") continue;
        const row = option(recipe.name,"My recipe · 1 serving",() => mutate("log_my_client_nutrition_snapshot", {
          ...base, p_request_id:crypto.randomUUID(), p_label:recipe.name, p_basis:"serving",
          p_nutrients:trackedValues(recipe.nutrition),
        }, "Meal added to your diary."),recipe.id);
        if (!row || !(recipe.yield > 0) || !recipe.ingredients?.length) continue;
        // One recipe serving, split by its saved yield. Only separately
        // measured ingredients can be logged as individual diary entries.
        const portions = recipe.ingredients.map(item => ({
          ...base, p_request_id:crypto.randomUUID(), p_label:item.name, p_basis:"serving",
          p_quantity:Number((item.quantity / recipe.yield).toPrecision(12)),
          p_nutrients:trackedValues(item.nutrition),
          p_note:[note,"Recipe · " + recipe.name,item.source].filter(Boolean).join("\n").slice(0,240),
        }));
        if (!portions.every(p => p.p_quantity >= 0.01 && p.p_quantity <= 100 && Object.keys(p.p_nutrients).length)) continue;
        const all = node("button", "Add all ingredients");
        all.type = "button";
        all.dataset.mealIngredients = recipe.id;
        all.onclick = async () => {
          if (!valid()) return;
          el("meal-status").textContent = "Adding ingredients…";
          try {
            await saveProposals(portions);
          } catch {
            if (!valid()) return;
            const message = "Some entries may have been saved. Retry to finish this meal or refresh to check your diary.";
            el("meal-status").textContent = message;
            status(message,true);
            // The pending rows retain their original request IDs on retry.
            target.replaceChildren(all);
            all.textContent = "Retry remaining ingredients";
            mealSelect.disabled = el("meal-filter").disabled = true;
          }
        };
        row.append(all);
      }
      for (const {type,row,id} of sources.values()) {
        if (type !== "recipe" || row.can_log === false) continue;
        option(row.title || row.name,"Recipe · 1 serving",() => mutate("log_my_client_nutrition_item",{
          ...base, p_source_type:"recipe",p_source_id:id,p_custom_label:null,
        }, "Meal added to your diary."),id);
      }
      el("meal-status").textContent = target.childElementCount ? "Choose a meal for " + label + "." :
        filter ? "No matches. Try another name." : "No recipes or saved meals available for " + label + ".";
    }
    function trackedValues(profile) {
      return Object.fromEntries(Object.entries(profile || {}).filter(([key,value]) =>
        tracked.has(key) && Number.isFinite(value) && value >= 0));
    }
    el("meal-close").onclick = closeMealPicker;
    picker.oncancel = event => { event.preventDefault(); if (!writing) closeMealPicker(); };
    mealSelect.onchange = renderMealOptions;
    el("meal-filter").oninput = renderMealOptions;
    const hot = name => panel.querySelector('[data-hot="' + name + '"]');
    hot("meal").onclick = () => openMealPicker(quickSlot === "water" ? "breakfast" : quickSlot);
    hot("food").onclick = () => browser?.open(["water","supplement"].includes(quickSlot) ? "breakfast" : quickSlot);
    hot("supplement").onclick = () => browser?.open("supplement");
    if (browser) {
      el("build-meal").hidden = false;
      el("build-meal").onclick = () => {
        const type = mealTypes.get(mealSelect.value);
        if (!type || !canAdd() || mealSelect.disabled) return;
        closeMealPicker();
        browser.open(type.slot, "log", "", type);
      };
      el("quick").hidden = false;
      el("browse").onclick = () => browser.open(quickSlot);
      el("save-slot").onclick = () => browser.open(quickSlot,"fixed");
    } else {
      hot("food").hidden = hot("supplement").hidden = true;
    }

    function status(message = "", error = false) {
      el("diary-status").textContent = message;
      el("diary-status").classList.toggle("rvan-error", error);
    }
    function lockControls() {
      const disabled = !active() || !ready || writing;
      panel.querySelectorAll(".rvan-add input,.rvan-add select,.rvan-add button,.rvan-hydration :is(input,select,button),.rvan-saved button,.rvan-quick :is(input,select,button),.rvan-hot button,.rvan-meal-picker :is(input,select,button)")
        .forEach((n) => { if (!personalRoot.contains(n) && !captureRoot.contains(n)) n.disabled = disabled; });
      personalRoot.inert = disabled;
      captureRoot.inert = disabled;
      if (bowel) el("bowel").inert = disabled;
      el("source").disabled = disabled || manual || !sources.size;
      el("manual-label").disabled = disabled || !manual;
      el("scan").disabled = disabled || !detector || Boolean(camera);
      el("voice").disabled = disabled;
      for (const field of manualFields) field.disabled = disabled || !manual;
      submitButton.disabled = disabled || !el("log-form").checkValidity() ||
        (el("mode").value === "weekly" && !checkedDays().length) || (manual
        ? !el("manual-label").value.trim() : !sources.has(el("source").value));
      ["prev", "next", "today", "date"].forEach((id) => { el(id).disabled = writing || !active(); });
      ["this-week", "next-week"].forEach(id => { el(id).disabled = writing || !active(); });
      el("week-days").querySelectorAll("button").forEach(button => { button.disabled = writing || !active(); });
      el("summary-link").disabled = disabled;
      el("diary-list").querySelectorAll("button").forEach((n) => { n.disabled = writing || !ready; });
    }
    function clear() {
      draft = false;
      ready = false;
      browser?.close();
      closeMealPicker();
      el("highlights").hidden = true;
      el("highlights").replaceChildren();
      el("type-form").hidden = true;
      el("add-type").setAttribute("aria-expanded", "false");
      el("type-form").reset();
      el("type-error").textContent = "";
      savedMeals = undefined;
      el("quick-items").replaceChildren();
      el("quick-feedback").textContent = "";
      photo?.clear();
      personal?.clear();
      bowel?.clear();
      dayTargets = [];
      findRequest++;
      stopCamera();
      stopVoice();
      sources = new Map();
      ["summary", "diary-list", "targets", "trends", "full-profile", "source", "plan", "results", "water-total", "saved-list"]
        .forEach(id => el(id).replaceChildren());
      el("water-form").hidden = true;
      el("add-water").setAttribute("aria-expanded", "false");
      el("water-amount").value = "";
      el("log-form").reset();
      updateMode();
      tracked.clear();
      ["search", "barcode", "manual-label"].forEach((id) => { el(id).value = ""; });
      setManual(false);
      el("source-state").textContent = "";
      el("find-status").textContent = "";
      el("retry").hidden = true;
      lockControls();
    }
    function targetDetail(t) {
      return [["Minimum", t.minimum], ["Target", t.target], ["Maximum", t.maximum]]
        .filter(([, v]) => number(v) !== null).map(([label, v]) => `${label}: ${format(v)} ${t.unit}`).join(" · ");
    }
    function progress(container, consumed, target) {
      if (number(consumed) === null || number(target) === null || target <= 0) return;
      const percentage = consumed / target * 100;
      if (!Number.isFinite(percentage)) return;
      container.append(node("small", `${format(percentage)}% of target`));
      const bar = node("div", undefined, "rvan-target-bar");
      bar.setAttribute("aria-hidden", "true");
      const fill = node("i");
      fill.style.width = `${Math.max(0, Math.min(100, percentage))}%`;
      bar.append(fill);
      container.append(bar);
    }
    function entryDetails(row, item, targets, revision) {
      const remove = row.querySelector("button");
      const editor = node("form", undefined, "rvan-entry-edit");
      const field = (name, input) => {
        const label = node("label", name);
        label.append(input);
        editor.append(label);
        return input;
      };
      const quantity = field("Servings", node("input"));
      Object.assign(quantity, {type:"number", min:"0.01", max:"100", step:"any", required:true, value:item.quantity});
      const slot = field("Meal", node("select"));
      for (const [key,label] of meals) if (key !== "water") slot.add(new Option(label,key));
      slot.value = item.meal_slot;
      const note = field("Note", node("textarea"));
      note.maxLength = 240;
      note.value = item.note || "";
      const save = node("button","Save changes");
      save.type = "submit";
      editor.append(save);
      editor.onsubmit = event => {
        event.preventDefault();
        if (!row.isConnected || !row.open || revision !== request || !canAdd() || !editor.checkValidity()) return;
        void mutate("edit_my_diary_entry", {
          p_id:item.id, p_date:selectedDate, p_previous_quantity:item.quantity,
          p_previous_slot:item.meal_slot, p_previous_note:item.note || null,
          p_quantity:quantity.valueAsNumber, p_slot:slot.value, p_note:note.value || null,
        }, "Entry updated.");
      };
      if (item.can_remove === true && item.id && item.meal_slot !== "water") row.append(editor);
      else if (item.note) row.append(node("small",item.note));
      if (remove) row.append(remove);
      const profile = node("div");
      renderNutrients(profile, {targets, totals:item.nutrients || {}}, true);
      profile.firstElementChild.open = true;
      row.append(profile);
    }
    function renderDay(day) {
      const totals = day.totals || {}, targets = activeTargets(day);
      dayTargets = targets;
      const revision = request;
      window.RVANutritionHighlights?.render(el("highlights"), day, {
        client, userId, isCurrent: () => active() && revision === request,
      });
      const catalog = new Map(targets.map((t) => [t.nutrient_key, t]));
      tracked = new Set(catalog.keys());
      const water = number(totals.water_g);
      el("water-total").textContent = water === null ? "No water logged" :
        `${format(water)} mL · ${format(water / fluidOunce)} US fl oz`;
      const goal = number(catalog.get("water_g")?.target);
      if (goal !== null && goal > 0) {
        const meter = node("progress");
        meter.max = goal;
        meter.value = Math.min(goal, water ?? 0);
        meter.setAttribute("aria-label", "Daily hydration");
        const percent = format((water ?? 0) / goal * 100);
        const label = `Goal ${format(goal)} mL · ${percent}%`;
        meter.setAttribute("aria-valuetext", label);
        el("water-total").append(node("span",label), meter);
      } else el("water-total").append(node("span","No daily water target set"));
      el("summary").replaceChildren(...core.map(([key, label, unit]) => {
        const t = catalog.get(key), value = number(totals[key]);
        const card = node("div", undefined, "rvan-summary-card");
        card.append(node("span", label), node("strong", value === null ? "Not logged" : `${format(value)} ${t?.unit || unit}`));
        if (t && targetDetail(t)) card.append(node("small", targetDetail(t)));
        progress(card, value, t?.target);
        return card;
      }));
      const entries = new Map();
      for (const item of day.items) {
        const key = mealGroup(item);
        if (!entries.has(key)) entries.set(key, []);
        entries.get(key).push(item);
      }
      const groups = [...mealTypes].flatMap(([key, {label,note}]) => {
        const matching = entries.get(key) || [];
        if (!matching.length) return [];
        const group = node("section", undefined, "rvan-meal-group");
        group.append(node("h4", label));
        for (const item of matching) {
          const row = node("details", undefined, "rvan-diary-item");
          const summary = node("summary");
          const kcal = number(item.nutrients?.energy_kcal);
          const portion = `${format(item.quantity)} × ${format(item.serving_quantity)} ${item.serving_unit || "serving"}`;
          summary.append(node("strong",item.label || "Nutrition item"),
            node("span",portion + (kcal === null ? "" : ` · ${format(kcal)} kcal`)));
          row.append(summary);
          row.addEventListener("toggle", () => {
            if (!row.open || revision !== request || !active() || row.dataset.loaded) return;
            row.dataset.loaded = "true";
            entryDetails(row,item,targets,revision);
            lockControls();
          });
          if (item.can_remove === true) {
            row.dataset.entryId = item.id;
            const remove = node("button", "Remove");
            remove.type = "button";
            remove.setAttribute("aria-label", `Remove ${item.label || "nutrition item"}`);
            remove.addEventListener("click", () => removeItem(item.id));
            row.append(remove);
          }
          group.append(row);
        }
        return [group];
      });
      el("diary-list").replaceChildren(...(groups.length ? groups : [empty("No food logged")]));
      const configured = targets.filter((t) => [t.minimum, t.target, t.maximum].some((v) => number(v) !== null));
      el("targets").replaceChildren(...(configured.length ? configured.map((t) => {
        const row = node("div", undefined, "rvan-target-row"), info = node("div");
        info.append(node("strong", t.name), node("span", targetDetail(t)), node("span", `${t.source === "coach" ? "Coach override" : t.source === "program" ? "Assigned program" : t.source === "program_reference" ? "Program reference" : "Configured target"}`));
        progress(info, totals[t.nutrient_key], t.target);
        const value = number(totals[t.nutrient_key]);
        row.append(info, node("b", value === null ? "Not logged" : `${format(value)} ${t.unit} logged`));
        return row;
      }) : [empty("Your program or coach has not configured daily nutrient targets yet.")]));
      renderNutrients(el("full-profile"), day);
    }

    function updateMode() {
      const mode = el("mode").value;
      el("weekdays").hidden = mode !== "weekly";
      el("repeat-hint").hidden = mode === "log";
      submitButton.textContent = mode === "log" ? "Add to Diary" : "Save meal";
      lockControls();
    }

    function renderSaved(templates) {
      const target = el("saved-list");
      const other = node("details");
      other.append(node("summary", "Other saved meals"));
      let count = 0;
      for (const meal of templates) {
        const matches = canLogSaved(meal);
        const row = node("article", undefined, "rvan-saved-item");
        row.dataset.templateId = meal.id;
        const name = node("strong", meal.label);
        const when = meal.weekdays.length ? meal.weekdays.map(n=>weekdays[n]).join(", ") : "Any day";
        const slot = meals.find(([key])=>key === meal.meal_slot)?.[1];
        row.append(name, node("small", `${slot} · ${format(meal.quantity)} × serving · ${when}`));
        if (meal.note) row.append(node("small", meal.note));
        if (!meal.available) row.append(node("small", "This item is no longer available."));
        if (matches) {
          count++;
          const log = node("button", "Add to diary");
          log.type = "button";
          log.addEventListener("click", () => logSaved(meal));
          row.append(log);
        }
        const remove = node("button", "Forget meal");
        remove.type = "button";
        remove.addEventListener("click", () => mutate("delete_my_meal_template", { p_template_id: meal.id }, "Saved meal removed. Your diary has not changed."));
        row.append(remove);
        (matches ? target : other).append(row);
      }
      if (!count) target.append(node("p", templates.length ? "No saved meals for this day." : "Keep favorites handy for any day or repeat them on weekdays you choose."));
      if (other.children.length>1) target.append(other);
    }

    function toggleWater(show) {
      el("water-form").hidden = !show;
      el("add-water").setAttribute("aria-expanded", String(show));
      if (show) el("water-amount").focus();
    }
    function addWater(ml) {
      return mutate("log_my_client_nutrition_snapshot", {
        p_request_id: crypto.randomUUID(), p_log_date: selectedDate, p_meal_slot: "water", p_label: "Water",
        p_quantity: 1, p_basis: "water", p_nutrients: { water_g: ml }, p_note: null,
      }, `${format(ml)} mL added to hydration.`);
    }
    function renderSources(data) {
      sources = new Map();
      const placeholder = node("option", "Choose a food or recipe");
      placeholder.value = "";
      el("source").replaceChildren(placeholder);
      for (const [type, rows, label] of [["food", data.foods, "Foods & Ingredients"], ["recipe", data.recipes, "Recipes"]]) {
        if (!Array.isArray(rows) || !rows.length) continue;
        const group = node("optgroup"); group.label = label;
        for (const row of rows) {
          const key = `${type}:${row.id}`;
          sources.set(key, { type, id: row.id, row });
          const option = node("option", displayName(row));
          option.value = key; group.append(option);
        }
        el("source").append(group);
      }
      sourceHint();
    }
    function sourceHint() {
      const source = sources.get(el("source").value);
      el("source-label").hidden = manual || !sources.size;
      let hint = "";
      if (!manual && source?.type === "recipe") hint = "Quantity 1 = one recipe serving.";
      else if (!manual && source) {
        hint = foodBasis(source.row);
        const water = number(source.row.nutrition?.water_g);
        if (water !== null) hint += ` · Water per serving: ${format(water)} g. Counts toward hydration.`;
      }
      el("source-state").textContent = hint;
      setPortions(source?.row);
    }
    function setPortions(row) {
      selectedFood = row;
      const units = el("unit");
      units.replaceChildren();
      const add = (label, servings) => {
        const option = node("option", label);
        option.value = String(servings);
        units.append(option);
      };
      add(row?.supplement ? `${row.serving_size} ${row.serving_unit}` :
        row?.fdc_id ? "Serving (100 g)" : "Serving", 1);
      const grams = number(row?.grams_per_serving) ?? (row?.fdc_id ? 100 :
        row?.serving_unit === "g" ? number(row.serving_size) : null);
      if (grams > 0) {
        add("Grams", 1 / grams);
        add("Ounces", 28.349523125 / grams);
        for (const p of row.source_portions || []) {
          if (!p.description || !(number(p.gram_weight) > 0 && number(p.amount) > 0)) continue;
          const weight = p.gram_weight / p.amount;
          add(`${p.description} (${format(weight)} g)`, weight / grams);
        }
      }
      el("quantity").value = "1";
      previewPortion();
    }
    const servings = () => Number((Number(el("quantity").value) * Number(el("unit").value)).toPrecision(12));
    function profile() {
      const nutrients = { ...lookupNutrients };
      for (const field of manualFields) {
        const key = field.dataset.manualNutrient;
        if (field.value !== "" && field.validity.valid) nutrients[key] = field.valueAsNumber;
        else delete nutrients[key];
      }
      return nutrients;
    }
    function previewPortion() {
      const container = el("portion"), quantity = servings();
      const values = manual ? profile() : selectedFood?.nutrition;
      if (!values || !Object.keys(values).length || !(quantity > 0) || !Number.isFinite(quantity)) {
        container.replaceChildren();
        return;
      }
      const totals = {};
      for (const [key, amount] of Object.entries(values)) {
        if (number(amount) !== null) totals[key] = amount * quantity;
      }
      const open = container.querySelector("details")?.open || false;
      renderNutrients(container, { targets: dayTargets, totals }, true);
      container.querySelector("details").open = open;
      container.prepend(node("p", [`${format(quantity)} serving(s)`, ...core
        .filter(([key]) => number(totals[key]) !== null)
        .map(([key, label, unit]) => `${label} ${format(totals[key])} ${unit}`)].join(" · ")));
      lockControls();
    }
    function displayName(row) {
      return `${row.brand ? `${row.brand} · ` : ""}${row.name || row.title}`;
    }
    function foodBasis(row) {
      if (row.recipe || row.kind === "recipe" || row.is_recipe) return "One recipe serving";
      const weight = number(row.grams_per_serving);
      const size = number(row.serving_size) ?? 1;
      const unit = row.serving_unit || "serving";
      if (row.supplement) return window.RVASupplements.summary(row, { includeCalories: false });
      const grams = weight !== null && (unit !== "g" || size !== weight) ? ` (${format(weight)} g)` : "";
      return `Serving: ${format(size)} ${unit}${grams}`;
    }
    function setManual(value) {
      lookupNutrients = undefined;
      for (const field of manualFields) field.required = coreFields.has(field.dataset.manualNutrient);
      if (manual !== value) manualRequest = undefined;
      manual = value;
      el("manual-nutrients").hidden = !value;
      if (!value) for (const field of manualFields) field.value = "";
      el("manual").setAttribute("aria-pressed", String(value));
      el("source").required = !value;
      el("manual-field").hidden = !value;
      el("manual-label").required = value;
      el("source").value = "";
      updateMode();
      sourceHint();
    }
    function selectFood(row) {
      setManual(false);
      const key = `food:${row.id}`;
      if (!sources.has(key)) {
        const option = node("option", displayName(row));
        option.value = key;
        el("source").append(option);
      }
      sources.set(key, { type: "food", id: row.id, row });
      el("source").value = key;
      sourceHint();
    }
    function showResults(rows) {
      el("results").replaceChildren(...rows.map(row => {
        const button = node("button");
        button.type = "button";
        button.append(node("strong", displayName(row)), node("small",
          row.supplement ? window.RVASupplements.summary(row) :
            row.measuredWater ? "100 mL per serving · counts toward hydration" : foodBasis(row)));
        if (row.fdc_id) button.append(node("small", providerBasis(row)));
        button.addEventListener("click", () => {
          chooseLookupResult(row);
        });
        return button;
      }));
    }
    function startLookup(message) {
      stopCamera();
      setManual(false);
      el("results").replaceChildren();
      el("find-status").textContent = message;
      return ++findRequest;
    }
    const currentLookup = token => token === findRequest && active() && ready && !writing;
    const usableFood = row => typeof row?.id === "string" && typeof row.name === "string";
    function providerBasis(row) {
      const calories = number(row.nutrition?.energy_kcal);
      const protein = number(row.nutrition?.protein_g);
      const fat = number(row.nutrition?.fat_g);
      const carbs = number(row.nutrition?.carbohydrate_g);
      const nutrients = [[calories, "kcal"], [protein, "g protein"], [fat, "g fat"], [carbs, "g carbs"]]
        .filter(([value]) => value !== null).map(([value, unit]) => `${format(value)} ${unit}`);
      return `USDA FoodData Central #${row.fdc_id} · ${nutrients.length ? nutrients.join(" · ") + " per 100 g" : "Nutrient values unavailable"}`;
    }
    // Preserve every measured nutrient when showing the editable macros.
    function populateSnapshot(row) {
      lookupNutrients = Object.fromEntries(Object.entries(row.nutrition || {})
        .filter(([key,value]) => tracked.has(key) && number(value) !== null && value >= 0));
      for (const field of manualFields) field.required = false;
      el("manual-label").value = (row.supplement ? displayName(row) : row.name).slice(0, el("manual-label").maxLength);
      for (const field of manualFields) field.value = number(row.nutrition?.[field.dataset.manualNutrient]) ?? "";
      manualRequest = undefined;
      setPortions(row);
    }
    function chooseLookupResult(row) {
      if (!active() || !ready || writing) return;
      if (row.supplement) {
        startLookup(displayName(row) + " · " + window.RVASupplements.summary(row));
        setManual(true);
        populateSnapshot(row);
        el("source-state").textContent = "Check the serving size on your package. Leave any missing values blank.";
        lockControls();
        el("quantity").focus();
        return;
      }
      findRequest++;
      stopCamera();
      if (row.recipe && sources.get(row.id)?.type === "recipe") {
        setManual(false);
        el("source").value = row.id;
        sourceHint();
        lockControls();
        el("find-status").textContent = `${displayName(row)} selected.`;
      } else if (row.measuredWater || row.fdc_id || row.personal) {
        setManual(true);
        populateSnapshot(row);
        if (row.personal) {
          el("find-status").textContent = `${row.name} selected. ${foodBasis(row)}.`;
          el("source-state").textContent = "Nutrition per serving.";
        } else if (row.measuredWater) {
          el("slot").value = "water";
          el("manual-nutrients").hidden = true;
          el("find-status").textContent = "Plain water selected.";
          el("source-state").textContent = "One serving is 100 mL of water. Enter 2.5 servings for a 250 mL glass.";
        } else {
          el("find-status").textContent = `${displayName(row)}. ${providerBasis(row)}. Nutrition per serving shown for 100 g.`;
          if (number(lookupNutrients.water_g) !== null) el("source-state").textContent =
            `Water per serving: ${format(lookupNutrients.water_g)} g. Counts toward hydration.`;
        }
        lockControls();
      } else {
        selectFood(row);
        lockControls();
        el("find-status").textContent = `${displayName(row)} selected.`;
      }
      el("quantity").focus();
    }
    async function providerLookup(action, query) {
      // Hosted TEST has no production lookup function. Use that same project's
      // membership-gated reference RPC, never a cross-project API fallback.
      if (window.RVA_ENV?.environment === "staging") {
        const foods = await rpc("search_my_usda_foods", { p_query: query, p_barcode: action === "barcode" });
        if (!Array.isArray(foods) || !foods.every(row => usableFood(row) && Number.isSafeInteger(row.fdc_id))) {
          throw new Error("Incomplete USDA FoodData Central results");
        }
        return foods;
      }
      const { data, error } = await client.auth.getSession();
      const token = data?.session?.access_token;
      if (error || !token) throw new Error("Sign-in required");
      const response = await fetch("/.netlify/functions/member-food-lookup", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json",
 },
        body: JSON.stringify({ action, query }),
      });
      if (!response.ok) throw new Error("USDA FoodData Central unavailable");
      const { foods } = await response.json();
      if (!Array.isArray(foods) || !foods.every(row => usableFood(row) && Number.isSafeInteger(row.fdc_id))) {
        throw new Error("Incomplete USDA FoodData Central results");
      }
      return foods;
    }
    async function rankedResults(query) {
      const [provider, catalog, labels] = await Promise.allSettled([
        providerLookup("search", query), rpc("search_my_nutrition_foods", { p_query: query }),
        window.RVASupplements?.search(query) || [],
      ]);
      const local = Array.isArray(catalog.value) ? catalog.value.filter(usableFood) : [];
      const verified = row => row.source_verified === true ||
        (row.source_verified == null && row.nutrition_available === true);
      return { provider, labels, rows: [...(labels.value || []), ...local.filter(verified),
        ...(provider.value || []), ...local.filter(row => !verified(row))] };
    }
    async function browseFoods(query, terms, offset) {
      // Reference paging and filtering never leave the authenticated diary
      // project. Preserve the existing provider for older deployments.
      const [reference, catalog] = await Promise.allSettled([
        rpc("browse_my_usda_foods", { p_query: query, p_terms: terms, p_offset: offset }),
        query && !offset ? rpc("search_my_nutrition_foods", { p_query: query }) : [],
      ]);
      const local = Array.isArray(catalog.value) ? catalog.value.filter(usableFood) : [];
      if (reference.status === "fulfilled" && Array.isArray(reference.value) &&
          reference.value.every(row => usableFood(row) && Number.isSafeInteger(row.fdc_id))) {
        return { reference: reference.value.slice(0, 24), more: reference.value.length > 24 && offset + 24 <= 10000, rows: local };
      }
      if (!offset && query && reference.reason?.code === "PGRST202") {
        try {
          return { rows: [...await providerLookup("search", query), ...local] };
        } catch { /* Keep the member's searchable diary sources available. */ }
      }
      return { rows: local, unavailable: true };
    }
    async function browseFoods(query, terms, offset) {
      // Reference paging and filtering never leave the authenticated diary
      // project. Preserve the existing provider for older deployments.
      const [reference, catalog] = await Promise.allSettled([
        rpc("browse_my_usda_foods", { p_query: query, p_terms: terms, p_offset: offset }),
        query && !offset ? rpc("search_my_nutrition_foods", { p_query: query }) : [],
      ]);
      const local = Array.isArray(catalog.value) ? catalog.value.filter(usableFood) : [];
      if (reference.status === "fulfilled" && Array.isArray(reference.value) &&
          reference.value.every(row => usableFood(row) && Number.isSafeInteger(row.fdc_id))) {
        return { reference: reference.value.slice(0, 24), more: reference.value.length > 24 && offset + 24 <= 10000, rows: local };
      }
      if (!offset && query && reference.reason?.code === "PGRST202") {
        try {
          return { rows: [...await providerLookup("search", query), ...local] };
        } catch { /* Keep the member's searchable diary sources available. */ }
      }
      return { rows: local, unavailable: true };
    }
    async function remoteFoods(query) {
      const { rows, provider } = await rankedResults(query);
      if (!rows.length && provider.status === "rejected") throw provider.reason;
      return rows;
    }
    async function searchFoods(query) {
      if (!active() || !ready || writing) return;
      const token = startLookup("Searching foods…");
      try {
        const { provider, labels, rows } = await rankedResults(query);
        if (!currentLookup(token)) return;
        rows.push(...(library?.find(query) || []));
        if (/^(?:plain |drinking |tap |bottled |mineral |spring )?water$/i.test(query)) {
          rows.unshift({ name: "Plain water", measuredWater: true, nutrition: { water_g: 100 } });
        }
        if (!rows.length && provider.status === "rejected") throw provider.reason;
        showResults(rows);
        el("find-status").textContent = rows.length ? `${rows.length} ${rows.length === 1 ? "food found" : "foods found"}. Choose a result.`
          : "No foods match. Try another search, check the barcode, or enter the food manually.";
        if (labels.status === "rejected") el("find-status").textContent += " Supplement labels are unavailable.";
        if (provider.status === "rejected") el("find-status").textContent += " USDA FoodData Central is temporarily unavailable.";
      } catch {
        if (currentLookup(token)) el("find-status").textContent = "Food search is unavailable. Try again or enter the food manually.";
      }
    }
    async function findBarcode(value) {
      if (!active() || !ready || writing) return;
      const code = value.trim().replace(/[\s-]/g, "");
      const token = startLookup("Checking barcode…");
      if (!/^(?:\d{8}|\d{12,14})$/.test(code)) {
        el("find-status").textContent = "Barcode not recognized. Enter all the digits, search by name, or enter the food manually.";
        return;
      }
      try {
        const [provider, catalog] = await Promise.allSettled([
          providerLookup("barcode", code), rpc("lookup_my_nutrition_barcode", { p_barcode: code }),
        ]);
        if (!currentLookup(token)) return;
        const remote = provider.value?.[0];
        const local = usableFood(catalog.value) ? catalog.value : null;
        const row = (local?.source_verified && local) || remote || local || personal?.byBarcode(code);
        if (!row && catalog.reason?.code === "22023") throw catalog.reason;
        if (!row && catalog.status === "rejected") throw catalog.reason;
        if (!row && provider.status === "rejected") throw provider.reason;
        if (!row) {
          el("find-status").textContent = "No matching food for this barcode. Search by name or enter the food manually.";
          if (personal) {
            const create = node("button", "Create custom food from label");
            create.type = "button";
            create.addEventListener("click", () => personal.unknownBarcode(code));
            el("results").append(create);
          }
          return;
        }
        if (!usableFood(row)) throw new Error("Incomplete barcode result");
        if (remote) showResults(local ? [row, row === remote ? local : remote] : [remote]);
        chooseLookupResult(row);
        if (local && remote) el("find-status").textContent += " Check the label before choosing between these matches.";
        if (provider.status === "rejected") el("find-status").textContent += " USDA FoodData Central is temporarily unavailable.";
      } catch (error) {
        if (currentLookup(token)) el("find-status").textContent = error?.code === "22023"
          ? "Barcode not recognized. Check the digits, search by name, or enter the food manually."
          : "Barcode lookup is unavailable. Search by name or enter the food manually.";
      }
    }
    function stopCamera() {
      camera?.abort();
      camera = undefined;
      el("scanner").classList.add("rvan-scanner-idle");
      el("scanner").setAttribute("aria-hidden", "true");
      el("scanner").inert = true;
      el("scan").setAttribute("aria-expanded", "false");
      lockControls();
    }
    async function scan() {
      if (!active() || !ready || writing || camera || !detector) return;
      const token = startLookup("Opening camera");
      const controller = new AbortController();
      camera = controller;
      lockControls();
      try {
        const code = await scanner.scanBarcode(el("video"), {
          detector, signal: controller.signal,
          onReady() {
            if (!currentLookup(token) || controller.signal.aborted) return;
            el("scanner").classList.remove("rvan-scanner-idle");
            el("scanner").removeAttribute("aria-hidden");
            el("scanner").inert = false;
            el("scan").setAttribute("aria-expanded", "true");
            el("find-status").textContent = "";
            el("scan-cancel").focus();
          },
        });
        if (!currentLookup(token) || controller.signal.aborted) return;
        el("barcode").value = code;
        void findBarcode(code);
      } catch (error) {
        if (currentLookup(token) && !controller.signal.aborted) {
          el("find-status").textContent = "";
          if (error.name !== "AbortError") {
            detector = null;
            el("scan").hidden = true;
            el("barcode-mode").hidden = false;
          }
          el("barcode").focus();
        }
      } finally {
        if (camera === controller) {
          stopCamera();
          if (currentLookup(token)) el("find-status").textContent = "";
        }
      }
    }
    function voiceStatus(message) {
      const label = el("voice-status");
      label.hidden = !message;
      label.textContent = message;
    }
    function stopVoice() {
      if (listening) {
        listening = false;
        recognition?.abort();
      }
      voiceStatus("");
      el("voice").textContent = "Search by voice";
    }
    async function prepareInputModes() {
      try {
        scanner = await import("./member-barcode-scanner.js?v=2");
        detector = await scanner.detectBarcodeCapability();
        if (active() && detector) {
          el("scan").hidden = false;
          el("barcode-mode").hidden = true;
          lockControls();
        }
      } catch { /* The typed barcode control is already visible. */ }
    }
    // Some browsers expose SpeechRecognition.available() without a working
    // device service. Avoid that probe and open local capture only on demand.
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    const localVoice = window.isSecureContext && typeof Speech === "function" &&
      Speech.prototype && "processLocally" in Speech.prototype;
    function prepareVoice() {
      if (!localVoice) return;
      try {
        const capture = new Speech();
        capture.lang = "en-US";
        capture.processLocally = true;
        if (capture.processLocally !== true) return;
        recognition = capture;
        capture.onstart = () => { if (listening) voiceStatus("Listening…"); };
        capture.onend = () => {
          if (listening) { stopVoice(); voiceStatus("Try again or type a food name"); }
        };
        capture.onerror = ({ error }) => {
          if (!listening) return;
          stopVoice();
          if (["not-allowed", "service-not-allowed", "audio-capture", "language-not-supported"].includes(error)) {
            el("voice-controls").hidden = true;
            el("search").focus();
          } else voiceStatus("Try again or type a food name");
        };
        capture.onresult = (event) => {
          if (!listening || !active()) return;
          const query = event.results[0]?.[0]?.transcript.trim().slice(0, 100);
          stopVoice();
          if (query) {
            el("search").value = query;
            void searchFoods(query);
          }
        };
        return capture;
      } catch { /* The food search form remains available. */ }
    }
    function renderTrends(rows, endDate) {
      const keys = core;
      const byDate = new Map((Array.isArray(rows) ? rows : []).map((row) => [row.date, row.totals || {}]));
      const cards = [];
      for (let offset = 6; offset >= 0; offset--) {
        const d = new Date(`${endDate}T12:00:00`); d.setDate(d.getDate() - offset);
        const key = dateKey(d), values = byDate.get(key), card = node("article", undefined, "rvan-trend-day");
        card.append(node("strong", d.toLocaleDateString(undefined, { month: "short", day: "numeric" })));
        if (!values) card.append(node("span", "No entries"));
        else for (const [nutrient, label, unit] of keys) card.append(node("span", `${label}: ${number(values[nutrient]) === null ? "Not logged" : `${format(values[nutrient])} ${unit}`}`));
        cards.push(card);
      }
      el("trends").replaceChildren(...cards);
    }
    function weekStart(date) {
      const start = new Date(`${date}T12:00:00`);
      start.setDate(start.getDate() - (start.getDay() + 6) % 7);
      return start;
    }
    function relativeWeek(offset) {
      const start = weekStart(dateKey());
      start.setDate(start.getDate() + offset * 7);
      return dateKey(start);
    }
    function renderWeek() {
      const start = weekStart(selectedDate), first = dateKey(start);
      const strip = el("week-days"), restoreFocus = strip.contains(document.activeElement);
      el("this-week").setAttribute("aria-pressed", String(first === relativeWeek(0)));
      el("next-week").setAttribute("aria-pressed", String(first === relativeWeek(1)));
      const days = Array.from({ length: 7 }, (_, index) => {
        const day = new Date(start);
        day.setDate(start.getDate() + index);
        const date = dateKey(day), button = node("button");
        button.type = "button";
        button.dataset.date = date;
        button.setAttribute("aria-label", day.toLocaleDateString(undefined, { dateStyle: "full" }));
        button.setAttribute("aria-pressed", String(date === selectedDate));
        button.append(node("span", day.toLocaleDateString(undefined, { weekday: "short" })), node("strong", String(day.getDate())));
        return button;
      });
      strip.replaceChildren(...days);
      const selected = days.find(button => button.dataset.date === selectedDate);
      strip.scrollLeft = selected.offsetLeft - (strip.clientWidth - selected.clientWidth) / 2;
      if (restoreFocus) selected.focus({ preventScroll: true });
    }
    function renderPlanEmpty(target, hasPlan) {
      const card = node("div", undefined, "rvan-plan-empty");
      const copy = node("div");
      const heading = hasPlan ? "No meals planned for this day" : "No meal plan assigned";
      const detail = hasPlan ? "Choose another day to see scheduled meals."
        : "Meals will appear here when your care team assigns a plan.";
      copy.append(node("strong", heading), node("p", detail));
      card.append(copy);
      target.append(card);
    }

    function renderPlan(plan) {
      const target = el("plan");
      if (!plan) {
        renderPlanEmpty(target, false);
        return;
      }
      const planTitle = plan.title?.trim();
      const weekLabel = panel.querySelector('.rvan-week-tabs [aria-pressed="true"]')?.textContent;
      if (planTitle && planTitle.toLowerCase() !== weekLabel?.toLowerCase()) target.append(node("h3", planTitle, "rvan-plan-title"));
      if (plan.notes) target.append(node("p", plan.notes, "rvan-plan-note"));
      const items = Array.isArray(plan.items) ? plan.items : [];
      if (!items.length) {
        renderPlanEmpty(target, true);
        return;
      }
      const list = node("ul", undefined, "rvan-plan-list");
      for (const meal of items) {
        const item = node("li"), description = node("div");
        const label = meals.find(([slot]) => slot === meal.meal_slot)?.[1];
        const title = meal.title || meal.recipe?.title || "Planned meal";
        const energy = number(meal.recipe?.nutrition?.energy_kcal);
        if (label) description.append(node("span", label, "rvan-plan-slot"));
        description.append(node("strong", title, "rvan-plan-meal"));
        if (energy !== null) description.append(node("small", `${format(energy)} kcal`));
        if (meal.notes) description.append(node("p", meal.notes, "rvan-plan-note"));
        item.append(description);
        const photo = window.RVARecipePhotography?.createImage(meal.recipe, title, "rvan-plan-photo");
        if (photo) item.append(photo);
        list.append(item);
      }
      target.append(list);
    }

    async function rpc(name, params) {
      const { data, error } = await client.rpc(name, params);
      if (error) throw error;
      return data;
    }
    async function refresh(savedMessage = "") {
      if (!active()) return;
      const token = ++request, date = selectedDate;
      clear();
      status("Loading nutrition diary…");
      panel.setAttribute("aria-busy", "true");
      try {
        const [data, templates] = await Promise.all([
          rpc("get_my_client_nutrition", { p_log_date: date, p_time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
          rpc("get_my_meal_templates").catch(() => null),
          window.RVASupplements?.search("").catch(() => null),
        ]);
        if (token !== request || !active()) return;
        if (data?.day?.date !== date || !Array.isArray(data.day.items) ||
            !Array.isArray(data.day.targets) || !Array.isArray(data.sources?.foods) ||
            !Array.isArray(data.sources.recipes) || !Array.isArray(data.trends)) {
          throw new Error("Incomplete diary response");
        }
        renderDay(data.day);
        renderSources(data.sources);
        renderTrends(data.trends, date);
        renderPlan(data.plan);
        savedMeals = Array.isArray(templates) ? templates : undefined;
        el("save-slot").hidden = el("create-meal").hidden = el("mode").closest("label").hidden = !savedMeals;
        renderQuick();
        if (savedMeals) renderSaved(savedMeals);
        else el("saved-list").textContent = "Saved meals could not be loaded. Refresh to try again.";
        ready = true;
        void personal?.refresh(data.day).then(() => {
          if (active() && token === request) {
            browser?.refreshFavorites();
            if (el("meal-picker").open && !writing) renderMealOptions();
          }
        });
        if (!writing && location.hash === "#food-search") browser?.route();
        void bowel?.refresh();
        status(savedMessage);
      } catch {
        if (token !== request || !active()) return;
        clear();
        status(savedMessage
          ? `${savedMessage} The diary could not be refreshed.`
          : "Nutrition could not be loaded.", true);
        el("retry").hidden = false;
      } finally {
        if (token === request && active()) {
          panel.setAttribute("aria-busy", "false");
          lockControls();
        }
      }
    }

    function setWriting(busy) {
      writing = busy;
      if (busy) {
        findRequest++;
        stopCamera();
        stopVoice();
      }
      if (active()) lockControls();
    }

    // Each confirmed snapshot has its own stable UUID. Retrying a lost
    // response replays only unconfirmed rows with the same payload.
    async function saveProposals(pending) {
      if (!active() || !ready || writing) return;
      let confirmed = false;
      setWriting(true);
      try {
        while (pending.length && active()) {
          const row = pending[0];
          const saved = await rpc("log_my_client_nutrition_snapshot", row);
          if (!saved) throw new Error("Unconfirmed diary entry");
          pending.shift();
        }
        if (!active()) return;
        await refresh("Meal added to your diary.");
        confirmed = true;
        if (active()) (ready ? el("diary-list") : el("diary-status")).scrollIntoView({ block: "center" });
      } finally {
        setWriting(false);
        if (confirmed && ready) resumeDay();
      }
    }

    async function mutate(name, params, savedMessage) {
      if (!active() || !ready || writing) return;
      let confirmed = false;
      setWriting(true);
      status("Saving diary…");
      try {
        const result = await rpc(name, params);
        if (!active()) return;
        if (result === false || result == null) throw new Error("Write not confirmed");
        if (name === "log_my_client_nutrition_item" || name === "log_my_client_manual_nutrition") {
          el("note").value = "";
          el("quantity").value = "1";
        }
        if (name === "save_my_meal_template") quickSlot = params.p_meal_slot;
        await refresh(typeof savedMessage === "function" ? savedMessage(result) : savedMessage);
        confirmed = true;
        if (active() && ready && name === "save_my_meal_template") {
          const target = browser && (!params.p_weekdays.length || params.p_weekdays.includes(midday(selectedDate).getDay()))
            ? el("quick-items") : el("saved-list");
          target.scrollIntoView({block:"center"});
        }
        return true;
      } catch (error) {
        if (!active()) return;
        if (name === "update_my_personal_recipe" && error?.code === "40001") {
          status("This recipe changed. Refresh your diary and reopen the recipe before you edit it again.", true);
          el("retry").hidden = false;
        } else if (name === "log_my_client_manual_nutrition" || name === "log_my_client_nutrition_snapshot") {
          status("Save could not be confirmed. Retry the same action or refresh the diary to check.", true);
        } else {
          clear();
          status("Refresh diary to confirm the change", true);
          el("retry").hidden = false;
        }
      } finally {
        setWriting(false);
        if (confirmed && ready) resumeDay();
      }
    }
    function removeItem(id) { return mutate("delete_my_client_nutrition_item", { p_item_id: id }, "Entry removed."); }
    function navigate(date, message = "") {
      if (!active() || writing || !validDate(date)) { el("date").value = selectedDate; return; }
      selectedDate = date;
      rolloverPending = false;
      followToday = date === dateKey();
      el("date").value = date;
      renderWeek();
      void refresh(message);
    }
    // A deliberately selected day stays selected. Never move a draft or a
    // pending save across a date boundary, or discard the review of a meal.
    panel.addEventListener("input", event => {
      // Bowel edits close independently of the meal and hydration forms.
      if (el("bowel")?.contains(event.target)) return;
      if (event.target !== el("date") && event.target.closest("form, [data-nutrition=personal]")) draft = true;
    });
    function rollover() {
      if (!active() || !followToday) return;
      // Preserve the open search on its original day, even before the first keystroke.
      if (browser?.active() || el("meal-picker").open) draft = true;
      rolloverPending = true;
      resumeDay();
    }
    function resumeDay(message = "") {
      if (!active() || !rolloverPending || writing) return false;
      if (draft || bowel?.editing?.() || camera || listening || captureRoot.querySelector('[data-nutrition="dismiss"]:not([hidden])')) {
        status("A new local day has started. This entry is still for " + dayLabel(selectedDate) + ". Choose Today to switch dates.");
        return false;
      }
      navigate(dateKey(), message);
      return true;
    }
    window.addEventListener("rva:local-day", rollover);
    function shift(days) {
      const d = new Date(`${selectedDate}T12:00:00`); d.setDate(d.getDate() + days); navigate(dateKey(d));
    }
    el("more-tools").addEventListener("toggle", () => {
      if (!el("more-tools").open) { stopCamera(); stopVoice(); }
    });
    el("add-water").addEventListener("click", () => toggleWater(el("water-form").hidden));
    el("water-unit").addEventListener("change", () => {
      const factor = waterUnits.get(el("water-unit").value);
      el("water-amount").min = String(0.01 / factor);
      el("water-amount").max = String(10000 / factor);
    });
    el("water-form").addEventListener("submit", event => {
      event.preventDefault();
      const amount = el("water-amount").valueAsNumber;
      const ml = Math.round(amount * waterUnits.get(el("water-unit").value) * 1e6) / 1e6;
      if (Number.isFinite(ml) && ml >= 0.01 && ml <= 10000) void addWater(ml);
    });
    el("create-meal").addEventListener("click", () => {
      if (browser) return browser.open(quickSlot, "fixed");
      el("more-tools").open = true;
      el("mode").value = "fixed";
      updateMode();
      el("search").focus();
      el("search-form").scrollIntoView({block:"start"});
    });
    el("mode").addEventListener("change", updateMode);
    el("prev").addEventListener("click", () => shift(-1));
    el("next").addEventListener("click", () => shift(1));
    el("today").addEventListener("click", () => navigate(dateKey()));
    el("date").addEventListener("change", () => navigate(el("date").value));
    el("this-week").addEventListener("click", () => navigate(dateKey()));
    el("next-week").addEventListener("click", () => navigate(relativeWeek(1)));
    el("week-days").addEventListener("click", event => {
      const day = event.target.closest("button[data-date]");
      if (day) navigate(day.dataset.date);
    });
    el("summary-link").addEventListener("click", () => {
      window.location.assign(`/member/nutrition/summary/?date=${selectedDate}`);
    });
    el("source").addEventListener("change", () => {
      findRequest++;
      stopCamera();
      el("find-status").textContent = "";
      sourceHint();
    });
    el("supplements").addEventListener("click", async () => {
      if (!active() || !ready || writing) return;
      const token = startLookup("Loading supplements…");
      el("search").value = "";
      try {
        const labels = await window.RVASupplements.search("");
        if (!currentLookup(token)) return;
        showResults(labels);
        el("find-status").textContent = "Choose a supplement or search by brand.";
      } catch {
        if (currentLookup(token)) el("find-status").textContent = "Supplement labels are unavailable. Try again.";
      }
    });
    el("search-form").addEventListener("submit", event => {
      event.preventDefault();
      const query = el("search").value.trim();
      if (browser) browser.open(el("slot").value,el("mode").value,query);
      else if (query) void searchFoods(query);
    });
    el("barcode-form").addEventListener("submit", event => {
      event.preventDefault();
      void findBarcode(el("barcode").value);
    });
    for (const field of ["search", "barcode"]) {
      el(field).addEventListener("input", () => {
        findRequest++;
        stopCamera();
        el("results").replaceChildren();
        el("find-status").textContent = "";
      });
    }
    el("voice").addEventListener("click", () => {
      if (!active() || !ready || writing) return;
      if (listening) { stopVoice(); return; }
      if (!recognition && !prepareVoice()) {
        el("voice-controls").hidden = true;
        el("search").focus();
        return;
      }
      listening = true;
      el("voice").textContent = "Cancel voice search";
      voiceStatus("Opening microphone…");
      try { recognition.start(); }
      catch { stopVoice(); el("voice-controls").hidden = true; el("search").focus(); }
    });
    el("scan").addEventListener("click", () => void scan());
    el("scan-cancel").addEventListener("click", () => {
      findRequest++;
      stopCamera();
      el("find-status").textContent = "";
      el("scan").focus();
    });
    el("manual").addEventListener("click", () => {
      findRequest++;
      stopCamera();
      setManual(!manual);
      el("results").replaceChildren();
      el("find-status").textContent = "";
      if (manual) el("manual-label").focus();
    });
    el("log-form").addEventListener("input", event => {
      if (event.target.matches('[data-manual-nutrient],[data-nutrition="quantity"],[data-nutrition="unit"]')) previewPortion();
      manualRequest = undefined;
      lockControls();
    });
    el("retry").addEventListener("click", () => void refresh());
    el("log-form").addEventListener("submit", (event) => {
      event.preventDefault();
      if (!active() || !ready || writing) return;
      const source = sources.get(el("source").value), quantity = servings();
      const label = el("manual-label").value.trim();
      if ((manual ? !label : !source) || !Number.isFinite(quantity) || quantity <= 0) {
        status("Choose or name a food and enter a quantity greater than zero.", true);
        return;
      }
      if (quantity < 0.01 || quantity > 100) {
        status("Choose an amount between 0.01 and 100 servings.", true);
        return;
      }
      const servingBased = selectedFood?.personal || selectedFood?.supplement;
      const attribution = selectedFood?.supplement ? `${selectedFood.serving_size} ${selectedFood.serving_unit} (${selectedFood.grams_per_serving} g) · ${selectedFood.id.replace(/^dsld-/, "NIH label #")}` :
        selectedFood?.fdc_id ? "USDA FDC #" + selectedFood.fdc_id :
        selectedFood?.personal ? selectedFood.note : null;
      const note = [attribution, el("note").value.trim()].filter(Boolean).join(" · ");
      if (note.length > 240) {
        status("Shorten the note to leave room for the food source.", true);
        return;
      }
      const params = { p_log_date: selectedDate, p_meal_slot: el("slot").value,
        p_source_type: manual ? "manual" : source.type, p_source_id: manual ? null : source.id,
        p_quantity: quantity, p_note: note || null };
      const nutrients = manual ? profile() : {};
      if (manual) {
        if (!Object.keys(nutrients).length) {
          status("Enter a nutrient amount or choose a food with recorded values.", true);
          return;
        }
      }
      const mode = el("mode").value;
      if (mode !== "log") {
        const days = mode === "weekly" ? checkedDays() : [];
        if (mode === "weekly" && !days.length) return;
        void mutate("save_my_meal_template", {
          p_meal_slot: params.p_meal_slot, p_source_type: lookupNutrients && !servingBased ? "lookup" : params.p_source_type,
          p_source_id: params.p_source_id, p_quantity: quantity, p_note: params.p_note,
          p_weekdays: days, p_label: manual ? label : null, p_nutrients: manual ? nutrients : null,
        }, "Meal saved. Choose it from My saved meals.");
        return;
      }
      if (manual) {
        manualRequest ??= crypto.randomUUID();
        if (lookupNutrients) {
          void mutate("log_my_client_nutrition_snapshot", {
            p_request_id: manualRequest, p_log_date: selectedDate, p_meal_slot: params.p_meal_slot,
            p_label: label, p_quantity: quantity, p_nutrients: nutrients, p_note: params.p_note,
            p_basis: servingBased ? "serving" : "100g",
          }, "Entry added to your diary.");
          return;
        }
        void mutate("log_my_client_manual_nutrition", {
          p_request_id: manualRequest, p_log_date: selectedDate, p_meal_slot: el("slot").value,
          p_label: label, p_quantity: quantity, p_nutrients: nutrients, p_note: params.p_note,
        }, "Entry added to your diary.");
        return;
      }
      void mutate("log_my_client_nutrition_item", params, "Entry added to your diary.");
    });

    renderWeek();
    void prepareInputModes();
    el("voice-controls").hidden = !localVoice;
    void refresh();
    return () => {
      if (disposed) return;
      disposed = true;
      closeMealPicker();
      el("highlights").replaceChildren();
      browser?.dispose();
      window.removeEventListener("rva:local-day", rollover);
      photo?.clear();
      personal?.clear();
      bowel?.clear();
      stopCamera();
      stopVoice();
      panel.remove();
    };
  }

  const core = [
    ["energy_kcal", "Calories / Energy", "kcal"], ["protein_g", "Protein", "g"],
    ["carbohydrate_g", "Carbohydrates", "g"], ["fat_g", "Fat", "g"],
    ["fiber_g", "Fiber", "g"], ["water_g", "Water", "g"]
  ];
  const number = (value) => typeof value === "number" && Number.isFinite(value) ? value : null;
  const format = (value) => number(value) === null ? "Not logged" : value.toLocaleString(undefined, { maximumFractionDigits: 2 });
  const dateKey = (date = new Date()) => {
    const year = String(date.getFullYear()).padStart(4, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };
  const midday = (date) => new Date(`${date}T12:00:00`);
  const validDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && dateKey(midday(value)) === value;
  const selectedDay = (value) => validDate(value) ? value : dateKey();
  const planPath = (date) => `/member/nutrition/?date=${date}`;
  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const empty = (text) => node("div", text, "rvan-empty");
  const dayLabel = (date) => midday(date).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });

  function renderSummaryPlan(container, plan) {
    container.replaceChildren();
    if (!plan) {
      const state = node("div", undefined, "rvan-summary-empty");
      state.append(node("h3", "No meal plan assigned"), node("p", "Meals will appear here when your care team assigns a plan."));
      container.append(state);
      return;
    }
    if (plan.title) container.append(node("h4", plan.title, "rvan-plan-title"));
    if (plan.notes) container.append(node("p", plan.notes, "rvan-plan-note"));
    const items = Array.isArray(plan.items) ? plan.items : [];
    if (!items.length) {
      container.append(empty("There are no meals scheduled for this day."));
      return;
    }
    const sections = new Map();
    for (const meal of items) {
      const slot = mealSlots.has(meal.meal_slot) ? meal.meal_slot : "other";
      if (sections.has(slot)) continue;
      const section = node("section", undefined, "rvan-summary-meal");
      const label = meals.find(([key]) => key === slot)?.[1];
      const list = node("ul", undefined, "rvan-plan-list");
      section.append(node("h3", label), list);
      sections.set(slot, { section, list });
    }
    for (const meal of items) {
      const slot = mealSlots.has(meal.meal_slot) ? meal.meal_slot : "other";
      const item = node("li"), description = node("div"), recipe = meal.recipe;
      const title = meal.title || meal.custom_title || recipe?.title || "Planned meal";
      description.append(node("strong", title, "rvan-plan-meal"));
      if (number(recipe?.nutrition?.energy_kcal) !== null) {
        description.append(node("small", `${format(recipe.nutrition.energy_kcal)} kcal`));
      }
      if (meal.notes) description.append(node("p", meal.notes, "rvan-plan-note"));
      item.append(description);
      const photo = window.RVARecipePhotography?.createImage(recipe, title, "rvan-plan-photo");
      if (photo) item.append(photo);
      sections.get(slot).list.append(item);
    }
    for (const [slot] of meals) if (sections.has(slot)) container.append(sections.get(slot).section);
  }

  async function fetchNutrition(client, date) {
    const { data, error } = await client.rpc("get_my_client_nutrition", { p_log_date: date, p_time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone });
    if (error) throw error;
    if (data?.day?.date !== date || !Object.hasOwn(data, "plan")) throw new Error("Incomplete nutrition response");
    return data;
  }

  function mountSummary(options) {
    let dispose = showSummary(options);
    function rollover() {
      if (options.isCurrent && !options.isCurrent()) return;
      dispose();
      const date = dateKey();
      const back = document.getElementById("nutrition-back");
      if (options.usesPageHeader && back) back.href = planPath(date);
      dispose = showSummary({ ...options, initialDate: date });
    }
    if (selectedDay(options.initialDate) === dateKey()) window.addEventListener("rva:local-day", rollover);
    return () => {
      window.removeEventListener("rva:local-day", rollover);
      dispose();
    };
  }

  function showSummary({ root, client, initialDate, usesPageHeader, isCurrent = () => true }) {
    const date = selectedDay(initialDate);
    const panel = node("section", undefined, "rvan-diary rvan-summary-page");
    const dayHeader = node("header", undefined, "rvan-summary-day");
    const time = node("time", dayLabel(date));
    time.dateTime = date;
    dayHeader.append(time);
    const status = node("p", "Loading meal plan…", "rvan-status-line");
    status.setAttribute("role", "status");
    const totals = node("div", undefined, "rvan-summary");
    const planPanel = node("section", undefined, "rvan-panel");
    planPanel.hidden = true;
    panel.setAttribute("aria-busy", "true");
    panel.setAttribute("aria-label", "Nutrition Summary");
    if (!usesPageHeader) {
      const back = node("a", "Back to Meal Plans", "rvan-back");
      back.href = planPath(date);
      panel.append(node("h1", "Nutrition Summary"), back);
    }
    const diary = node('a', 'Open Nutrition Diary', 'rvan-back');
    diary.href = `/member/nutrition/?date=${date}#rvan-summary-title`;
    const totalPanel = node("section", undefined, "rvan-panel rvan-summary-totals");
    totalPanel.hidden = true;
    totalPanel.append(node("h2", "Daily Nutrition"), totals);
    panel.append(dayHeader, status, planPanel, totalPanel, diary);
    root.replaceChildren(panel);
    let disposed = false;
    const active = () => !disposed && isCurrent();

    (async () => {
      try {
        const { plan, day } = await fetchNutrition(client, date);
        if (!active()) return;
        const goals = new Map(activeTargets(day).map(target => [target.nutrient_key, target]));
        totals.replaceChildren(...core.map(([key, label, unit]) => {
          const target = goals.get(key);
          const logged = number(day.totals?.[key]);
          const card = node("article", undefined, "rvan-summary-card");
          card.append(node("span", label), node("strong", logged === null ? "Not logged" : `${format(logged)} ${unit}`));
          const goal = number(target?.target) ?? number(target?.minimum) ?? number(target?.maximum);
          if (goal !== null) {
            const qualifier = number(target?.target) !== null ? "Target" : number(target?.minimum) !== null ? "Minimum" : "Maximum";
            card.append(node("small", `${qualifier}: ${format(goal)} ${unit}`));
            const fill = node("div", undefined, "rvan-target-bar");
            fill.setAttribute("aria-hidden", "true");
            const bar = node("i");
            bar.style.width = `${goal > 0 && logged !== null ? Math.min(100, logged / goal * 100) : 0}%`;
            fill.append(bar);
            card.append(fill);
          }
          return card;
        }));
        const profile = node("div");
        renderNutrients(profile, day);
        totalPanel.append(profile);
        totalPanel.hidden = false;
        status.hidden = true;
        renderSummaryPlan(planPanel, plan);
        planPanel.hidden = false;
      } catch {
        if (!active()) return;
        status.textContent = "Nutrition summary could not be loaded. Reload the page to try again.";
        status.classList.add("rvan-error");
      } finally {
        if (active()) panel.setAttribute("aria-busy", "false");
      }
    })();
    return () => { disposed = true; panel.remove(); };
  }

  window.RVAClientNutrition = { mount, mountSummary };
})();
