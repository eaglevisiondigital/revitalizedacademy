(() => {
  "use strict";

  const meals = [["breakfast", "Breakfast"], ["lunch", "Lunch"], ["dinner", "Dinner"],
    ["snack", "Snacks"], ["supplement", "Supplements"], ["water", "Water / Hydration"], ["other", "Other"]];
  const mealSlots = new Set(meals.map(([slot]) => slot));
  const boardMealPhotos = new Map([
    ["protein smoothie", "protein-smoothie"],
    ["grilled chicken bowl", "grilled-chicken-bowl"],
    ["salmon with veggies", "salmon-with-veggies"],
    ["greek yogurt & berries", "greek-yogurt-and-berries"],
    ["greek yogurt and berries", "greek-yogurt-and-berries"],
  ]);

  function mount({ root, client, isCurrent = () => true }) {
    root.innerHTML = `
      <section class="rvan-diary" data-nutrition="diary-card" aria-label="Nutrition diary" aria-busy="true">
        <section class="rvan-assigned-plan" aria-label="Assigned Meal Plan">
          <div class="rvan-week-tabs" aria-label="Meal plan week">
            <button type="button" data-nutrition="this-week" aria-pressed="true">This Week</button>
            <button type="button" data-nutrition="next-week" aria-pressed="false">Next Week</button>
          </div>
          <div class="rvan-plan-body">
            <div class="rvan-week-days" aria-label="Meal plan days" data-nutrition="week-days"></div>
            <div data-nutrition="plan"></div>
            <button type="button" class="rvan-summary-cta" data-nutrition="summary-link">View Nutrition Summary</button>
          </div>
        </section>

        <div class="rvan-status-line">
          <p data-nutrition="diary-status" role="status"></p>
          <button type="button" data-nutrition="retry" hidden>Refresh diary</button>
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
        </section>

        <div class="rvan-diary-layout">
          <section class="rvan-panel">
            <h3>Food Diary</h3>
            <div class="rvan-diary-list" data-nutrition="diary-list"></div>
          </section>

          <section class="rvan-panel rvan-add">
            <h3>Add Food or Recipe</h3>
            <form class="rvan-find-form" data-nutrition="search-form" role="search" aria-label="Food database">
              <label>Search foods
                <input type="search" data-nutrition="search" placeholder="Food name or brand" maxlength="100" required>
              </label>
              <button type="submit">Search</button>
            </form>
            <div class="rvan-results" data-nutrition="results"></div>
            <form class="rvan-find-form" data-nutrition="barcode-form">
              <label>Barcode
                <input type="text" data-nutrition="barcode" inputmode="numeric" autocomplete="off" maxlength="32" placeholder="UPC or EAN" required>
              </label>
              <button type="submit">Find barcode</button>
              <button type="button" data-nutrition="scan" aria-expanded="false" aria-controls="rvan-scanner">Scan barcode</button>
            </form>
            <div class="rvan-scanner" id="rvan-scanner" data-nutrition="scanner" hidden>
              <div class="rvan-camera-frame">
                <video data-nutrition="video" aria-label="Barcode camera preview" muted playsinline></video>
              </div>
              <button type="button" data-nutrition="scan-cancel">Close camera</button>
            </div>
            <p class="rvan-source-state" data-nutrition="find-status" role="status"></p>
            <button type="button" class="rvan-manual" data-nutrition="manual" aria-pressed="false">Enter food manually</button>
            <form class="rvan-log-form" data-nutrition="log-form">
              <label class="rvan-wide" data-nutrition="source-label">Food or Recipe
                <select data-nutrition="source" required></select>
              </label>
              <label class="rvan-wide" data-nutrition="manual-field" hidden>Food name
                <input type="text" data-nutrition="manual-label" maxlength="120">
              </label>
              <p class="rvan-source-state rvan-wide" id="rvan-serving-basis" data-nutrition="source-state" aria-live="polite"></p>
              <label>Meal
                <select data-nutrition="slot">${meals.map(([slot, label]) => `<option value="${slot}">${label}</option>`).join("")}</select>
              </label>
              <label>Servings
                <input type="number" data-nutrition="quantity" min="0.01" step="0.01" value="1" aria-describedby="rvan-serving-basis" required>
              </label>
              <label class="rvan-wide">Note (optional)
                <input type="text" data-nutrition="note" maxlength="240">
              </label>
              <button type="submit" disabled>Add to Diary</button>
            </form>
          </section>
        </div>

        <section class="rvan-panel">
          <h3>Daily Nutrient Targets</h3>
          <div class="rvan-target-list" data-nutrition="targets"></div>
        </section>
        <section class="rvan-panel">
          <h3>Seven-Day Diary</h3>
          <div class="rvan-trends" data-nutrition="trends"></div>
        </section>
        <details class="rvan-panel">
          <summary>Full Daily Nutrient Profile</summary>
          <div class="rvan-target-list" data-nutrition="full-profile"></div>
        </details>
      </section>`;
    const panel = root.firstElementChild;
    const el = (name) => panel.querySelector(`[data-nutrition="${name}"]`);

    const core = [
      ["energy_kcal", "Calories / Energy", "kcal"], ["protein_g", "Protein", "g"],
      ["carbohydrate_g", "Carbohydrates", "g"], ["fat_g", "Fat", "g"],
      ["fiber_g", "Fiber", "g"], ["water_g", "Water", "g"]
    ];
    const number = (v) => typeof v === "number" && Number.isFinite(v) ? v : null;
    const format = (v) => number(v) === null ? "Not logged" : v.toLocaleString(undefined, { maximumFractionDigits: 2 });
    const dateKey = (d = new Date()) => {
      const year = String(d.getFullYear()).padStart(4, "0");
      const month = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${year}-${month}-${day}`;
    };
    const validDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && dateKey(new Date(`${v}T12:00:00`)) === v;
    const node = (tag, text, className) => {
      const n = document.createElement(tag);
      if (text !== undefined) n.textContent = text;
      if (className) n.className = className;
      return n;
    };
    const empty = (text) => node("div", text, "rvan-empty");
    let disposed = false, ready = false, writing = false, request = 0, findRequest = 0;
    const active = () => !disposed && isCurrent();
    let selectedDate = dateKey(), sources = new Map();
    let manual = false, camera;
    el("date").value = selectedDate;

    function status(message = "", error = false) {
      el("diary-status").textContent = message;
      el("diary-status").classList.toggle("rvan-error", error);
    }
    function lockControls() {
      const disabled = !active() || !ready || writing;
      panel.querySelectorAll(".rvan-add input,.rvan-add select,.rvan-add button").forEach((n) => { n.disabled = disabled; });
      el("source").disabled = disabled || manual || !sources.size;
      el("manual-label").disabled = disabled || !manual;
      el("scan").disabled = disabled || Boolean(camera);
      el("log-form").querySelector("button").disabled = disabled || (manual
        ? !el("manual-label").value.trim() : !sources.has(el("source").value));
      ["prev", "next", "today", "date"].forEach((id) => { el(id).disabled = writing || !active(); });
      ["this-week", "next-week"].forEach(id => { el(id).disabled = writing || !active(); });
      el("week-days").querySelectorAll("button").forEach(button => { button.disabled = writing || !active(); });
      el("summary-link").disabled = disabled;
      el("diary-list").querySelectorAll("button").forEach((n) => { n.disabled = writing || !ready; });
    }
    function clear() {
      ready = false;
      findRequest++;
      stopCamera();
      sources = new Map();
      ["summary", "diary-list", "targets", "trends", "full-profile", "source", "plan", "results"].forEach((id) => el(id).replaceChildren());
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
    function renderDay(day) {
      const totals = day.totals || {}, targets = Array.isArray(day.targets) ? day.targets : [];
      const catalog = new Map(targets.map((t) => [t.nutrient_key, t]));
      el("summary").replaceChildren(...core.map(([key, label, unit]) => {
        const t = catalog.get(key), value = number(totals[key]);
        const card = node("div", undefined, "rvan-summary-card");
        card.append(node("span", label), node("strong", value === null ? "Not logged" : `${format(value)} ${t?.unit || unit}`));
        card.append(node("small", t && targetDetail(t) ? targetDetail(t) : "No target configured"));
        progress(card, value, t?.target);
        return card;
      }));
      const groups = meals.flatMap(([slot, label]) => {
        const matching = day.items.filter((item) => {
          const meal = mealSlots.has(item.meal_slot) ? item.meal_slot : "other";
          return meal === slot;
        });
        if (!matching.length) return [];
        const group = node("section", undefined, "rvan-meal-group");
        group.append(node("h4", label));
        for (const item of matching) {
          const row = node("article", undefined, "rvan-diary-item"), description = node("div");
          description.append(node("strong", item.label || "Nutrition item"));
          description.append(node("span", `${format(item.quantity)} × ${format(item.serving_quantity)} ${item.serving_unit || "serving"}`));
          const known = core.filter(([key]) => number(item.nutrients?.[key]) !== null);
          description.append(node("small", known.length ? known.map(([key, name, unit]) => `${name}: ${format(item.nutrients[key])} ${unit}`).join(" · ") : "Nutrient values unavailable."));
          if (item.note) description.append(node("small", item.note));
          row.append(description);
          if (item.can_remove === true) {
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
      el("diary-list").replaceChildren(...(groups.length ? groups : [empty("No items logged for this day.")]));
      const configured = targets.filter((t) => [t.minimum, t.target, t.maximum].some((v) => number(v) !== null));
      el("targets").replaceChildren(...(configured.length ? configured.map((t) => {
        const row = node("div", undefined, "rvan-target-row"), info = node("div");
        info.append(node("strong", t.name), node("span", targetDetail(t)), node("span", `${t.source === "coach" ? "Coach override" : t.source === "program" ? "Program default" : "Configured target"}`));
        progress(info, totals[t.nutrient_key], t.target);
        const value = number(totals[t.nutrient_key]);
        row.append(info, node("b", value === null ? "Not logged" : `${format(value)} ${t.unit} logged`));
        return row;
      }) : [empty("Your program or coach has not configured daily nutrient targets yet.")]));
      const numeric = Object.entries(totals).filter(([, v]) => number(v) !== null);
      el("full-profile").replaceChildren(...(numeric.length ? numeric.map(([key, value]) => {
        const t = catalog.get(key), row = node("div", undefined, "rvan-target-row");
        row.append(node("strong", t?.name || key), node("b", `${format(value)}${t?.unit ? ` ${t.unit}` : ""}`));
        return row;
      }) : [empty("No nutrient values have been logged for this day.")]));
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
      if (manual) hint = "Enter the number of servings. Nutrient values are unavailable for manual entries.";
      else if (!sources.size) hint = "No published foods or recipes are listed. You can still search or enter food manually.";
      else if (source?.type === "recipe") hint = "Quantity 1 = one recipe serving.";
      else if (source) hint = foodBasis(source.row);
      el("source-state").textContent = hint;
      lockControls();
    }
    function displayName(row) {
      return `${row.brand ? `${row.brand} · ` : ""}${row.name || row.title}`;
    }
    function foodBasis(row) {
      const weight = number(row.grams_per_serving);
      const size = number(row.serving_size) ?? 1;
      const unit = row.serving_unit || "serving";
      const grams = weight !== null && (unit !== "g" || size !== weight) ? ` (${format(weight)} g)` : "";
      const missing = row.nutrition_available === true || Object.values(row.nutrition || {}).some(value => number(value) !== null)
        ? "" : " Nutrient values unavailable.";
      return `Quantity 1 = ${format(size)} ${unit}${grams}.${missing}`;
    }
    function setManual(value) {
      manual = value;
      el("manual").setAttribute("aria-pressed", String(value));
      el("source").required = !value;
      el("manual-field").hidden = !value;
      el("manual-label").required = value;
      el("source").value = "";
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
        button.append(node("strong", displayName(row)), node("small", foodBasis(row)));
        button.addEventListener("click", () => {
          selectFood(row);
          el("find-status").textContent = `${displayName(row)} selected.`;
          el("quantity").focus();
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
    async function searchFoods(query) {
      if (!active() || !ready || writing) return;
      const token = startLookup("Searching foods…");
      try {
        const rows = await rpc("search_my_nutrition_foods", { p_query: query });
        if (!currentLookup(token)) return;
        if (!Array.isArray(rows) || !rows.every(usableFood)) throw new Error("Incomplete food search");
        showResults(rows);
        el("find-status").textContent = rows.length ? `${rows.length} ${rows.length === 1 ? "food found" : "foods found"}. Choose a result.`
          : "No foods match. Try another search, check the barcode, or enter the food manually.";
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
        const row = await rpc("lookup_my_nutrition_barcode", { p_barcode: code });
        if (!currentLookup(token)) return;
        if (row === null) {
          el("find-status").textContent = "No matching food for this barcode. Search by name or enter the food manually.";
          return;
        }
        if (!usableFood(row)) throw new Error("Incomplete barcode result");
        selectFood(row);
        el("find-status").textContent = `${displayName(row)} selected.`;
        el("quantity").focus();
      } catch (error) {
        if (currentLookup(token)) el("find-status").textContent = error?.code === "22023"
          ? "Barcode not recognized. Check the digits, search by name, or enter the food manually."
          : "Barcode lookup is unavailable. Search by name or enter the food manually.";
      }
    }
    function stopCamera() {
      camera?.abort();
      camera = undefined;
      el("scanner").hidden = true;
      el("scan").setAttribute("aria-expanded", "false");
      lockControls();
    }
    async function scan() {
      if (!active() || !ready || writing || camera) return;
      const token = startLookup("Point the camera at the barcode.");
      const controller = new AbortController();
      camera = controller;
      el("scanner").hidden = false;
      el("scan").setAttribute("aria-expanded", "true");
      lockControls();
      el("scan-cancel").focus();
      try {
        const { scanBarcode } = await import("./member-barcode-scanner.js?v=1");
        if (!currentLookup(token) || controller.signal.aborted) return;
        const code = await scanBarcode(el("video"), { signal: controller.signal });
        if (!currentLookup(token) || controller.signal.aborted) return;
        el("barcode").value = code;
        void findBarcode(code);
      } catch (error) {
        if (currentLookup(token) && !controller.signal.aborted) {
          el("find-status").textContent = error?.name === "AbortError" ? "Camera closed. Enter the barcode or search by name."
            : `${error?.name === "TypeError" ? "Camera scanning is unavailable. Enter the barcode instead." : error.message} You can also search by name or enter the food manually.`;
          el("barcode").focus();
        }
      } finally {
        if (camera === controller) stopCamera();
      }
    }
    function renderTrends(rows, endDate) {
      const keys = [core[0], core[1], core[4], core[5]];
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
    function boardPhoto(title) {
      const key = boardMealPhotos.get(title.trim().toLowerCase());
      if (!key) return null;
      const photo = node("span", undefined, "rvan-plan-photo rvan-board-meal-photo");
      photo.dataset.boardPhoto = key;
      photo.setAttribute("aria-hidden", "true");
      return photo;
    }
    function mealPhoto(recipe, title) {
      const fallback = boardPhoto(title);
      if (!recipe?.image_url) return fallback;
      let source;
      try { source = new URL(recipe.image_url, document.baseURI); } catch { return fallback; }
      const localHttp = source.protocol === "http:" && source.origin === location.origin;
      if (source.username || source.password || (source.protocol !== "https:" && !localHttp)) return fallback;
      const photo = node("img", undefined, "rvan-plan-photo");
      photo.src = source.href;
      photo.alt = typeof recipe.image_alt === "string" ? recipe.image_alt : "";
      photo.referrerPolicy = "no-referrer";
      photo.addEventListener("error", () => {
        if (fallback) photo.replaceWith(fallback);
        else photo.remove();
      }, { once: true });
      return photo;
    }
    function renderPlan(plan) {
      const target = el("plan");
      if (!plan) {
        target.replaceChildren(empty("Your care team has not assigned a meal plan."));
        return;
      }
      const planTitle = plan.title?.trim();
      const weekLabel = panel.querySelector('.rvan-week-tabs [aria-pressed="true"]')?.textContent;
      if (planTitle && planTitle.toLowerCase() !== weekLabel?.toLowerCase()) target.append(node("h3", planTitle, "rvan-plan-title"));
      if (plan.notes) target.append(node("p", plan.notes, "rvan-plan-note"));
      const items = Array.isArray(plan.items) ? plan.items : [];
      if (!items.length) {
        target.append(empty("There are no meals scheduled for this day."));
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
        const photo = mealPhoto(meal.recipe, title);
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
        const data = await rpc("get_my_client_nutrition", { p_log_date: date });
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
        ready = true;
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

    async function mutate(name, params, savedMessage) {
      if (!active() || !ready || writing) return;
      writing = true;
      findRequest++;
      stopCamera();
      lockControls();
      status("Saving diary…");
      try {
        const result = await rpc(name, params);
        if (!active()) return;
        if (result === false || result == null) throw new Error("Write not confirmed");
        if (name === "log_my_client_nutrition_item") {
          el("note").value = "";
          el("quantity").value = "1";
        }
        await refresh(savedMessage);
      } catch {
        if (!active()) return;
        clear();
        status("The change could not be confirmed. Refresh the diary before trying again.", true);
        el("retry").hidden = false;
      } finally {
        if (active()) {
          writing = false;
          lockControls();
        }
      }
    }
    function removeItem(id) { return mutate("delete_my_client_nutrition_item", { p_item_id: id }, "Entry removed."); }
    function navigate(date) {
      if (!active() || writing || !validDate(date)) { el("date").value = selectedDate; return; }
      selectedDate = date;
      el("date").value = date;
      renderWeek();
      void refresh();
    }
    function shift(days) {
      const d = new Date(`${selectedDate}T12:00:00`); d.setDate(d.getDate() + days); navigate(dateKey(d));
    }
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
      const title = el("summary-title");
      title.focus({ preventScroll: true });
      title.scrollIntoView({ block: "start" });
    });
    el("source").addEventListener("change", () => {
      findRequest++;
      stopCamera();
      el("find-status").textContent = "";
      sourceHint();
    });
    el("search-form").addEventListener("submit", event => {
      event.preventDefault();
      const query = el("search").value.trim();
      if (query) void searchFoods(query);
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
    el("scan").addEventListener("click", () => void scan());
    el("scan-cancel").addEventListener("click", () => {
      findRequest++;
      stopCamera();
      el("find-status").textContent = "Camera closed. Enter the barcode or search by name.";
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
    el("manual-label").addEventListener("input", lockControls);
    el("retry").addEventListener("click", () => void refresh());
    el("log-form").addEventListener("submit", (event) => {
      event.preventDefault();
      if (!active() || !ready || writing) return;
      const source = sources.get(el("source").value), quantity = Number(el("quantity").value);
      const label = el("manual-label").value.trim();
      if ((manual ? !label : !source) || !Number.isFinite(quantity) || quantity <= 0) {
        status("Choose or name a food and enter a quantity greater than zero.", true);
        return;
      }
      const params = { p_log_date: selectedDate, p_meal_slot: el("slot").value,
        p_source_type: manual ? "manual" : source.type, p_source_id: manual ? null : source.id,
        p_quantity: quantity, p_note: el("note").value.trim() || null };
      if (manual) params.p_custom_label = label;
      void mutate("log_my_client_nutrition_item", params, "Entry added to your diary.");
    });

    renderWeek();
    void refresh();
    return () => {
      if (disposed) return;
      disposed = true;
      stopCamera();
      panel.remove();
    };
  }

  window.RVAClientNutrition = { mount };
})();
