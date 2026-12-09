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
  const summaryPath = "/member/app/nutrition-summary/";
  const planPath = (date) => `/member/app/?date=${date}#nutrition`;
  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const empty = (text) => node("div", text, "rvan-empty");
  const dayLabel = (date) => midday(date).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });

  function boardMealPhoto(title) {
    const boardPhoto = boardMealPhotos.get(title.trim().toLowerCase());
    if (!boardPhoto) return null;
    const photo = node("span", undefined, "rvan-plan-photo rvan-board-meal-photo");
    photo.dataset.boardPhoto = boardPhoto;
    photo.setAttribute("aria-hidden", "true");
    return photo;
  }

  function planPhoto(recipe, title) {
    if (recipe?.image_url) {
      try {
        const url = new URL(recipe.image_url, document.baseURI);
        const sameOriginHttp = url.protocol === "http:" && url.origin === window.location.origin;
        if (!url.username && !url.password && (url.protocol === "https:" || sameOriginHttp)) {
          const image = node("img", undefined, "rvan-plan-photo");
          image.alt = recipe.image_alt || "";
          image.src = url.href;
          image.loading = "lazy";
          image.addEventListener("error", () => {
            const fallback = boardMealPhoto(title);
            if (fallback) image.replaceWith(fallback);
            else image.remove();
          }, { once: true });
          return image;
        }
      } catch { /* Unusable recipe image. */ }
    }

    return boardMealPhoto(title);
  }

  function renderPlan(container, plan) {
    container.replaceChildren();
    if (!plan) {
      container.append(empty("Your care team has not assigned a meal plan."));
      return;
    }
    if (plan.title) container.append(node("h4", plan.title, "rvan-plan-title"));
    if (plan.notes) container.append(node("p", plan.notes, "rvan-plan-note"));
    const items = Array.isArray(plan.items) ? plan.items : [];
    if (!items.length) {
      container.append(empty("There are no meals scheduled for this day."));
      return;
    }
    const list = node("ul", undefined, "rvan-plan-list");
    for (const meal of items) {
      const item = node("li"), description = node("div"), recipe = meal.recipe;
      const label = meals.find(([slot]) => slot === meal.meal_slot)?.[1];
      const title = meal.title || meal.custom_title || recipe?.title || "Planned meal";
      if (label) description.append(node("span", label, "rvan-plan-slot"));
      description.append(node("strong", title, "rvan-plan-meal"));
      if (number(recipe?.nutrition?.energy_kcal) !== null) {
        description.append(node("small", `${format(recipe.nutrition.energy_kcal)} kcal`));
      }
      if (meal.notes) description.append(node("p", meal.notes, "rvan-plan-note"));
      item.append(description);
      const photo = planPhoto(recipe, title);
      if (photo) item.append(photo);
      list.append(item);
    }
    container.append(list);
  }

  async function fetchNutrition(client, date) {
    const { data, error } = await client.rpc("get_my_client_nutrition", { p_log_date: date });
    if (error) throw error;
    if (data?.day?.date !== date || !Object.hasOwn(data, "plan")) throw new Error("Incomplete nutrition response");
    return data;
  }

  function mountSummary({ root, client, initialDate, usesPageHeader, isCurrent = () => true }) {
    const date = selectedDay(initialDate);
    const panel = node("section", undefined, "rvan-diary rvan-summary-page");
    const back = node("a", "Back to Meal Plans", "rvan-back");
    back.href = planPath(date);
    const time = node("time", dayLabel(date));
    time.dateTime = date;
    const status = node("p", "Loading meal plan…", "rvan-status-line");
    status.setAttribute("role", "status");
    const totals = node("div", undefined, "rvan-summary");
    const planPanel = node("section", undefined, "rvan-panel");
    planPanel.hidden = true;
    panel.setAttribute("aria-busy", "true");
    panel.setAttribute("aria-label", "Nutrition Summary");
    if (!usesPageHeader) panel.append(node("h1", "Nutrition Summary"));
    const diary = node('a', 'Open Nutrition Diary', 'rvan-back');
    diary.href = `/member/app/?date=${date}#diary`;
    panel.append(back, time, status, totals, planPanel, diary);
    root.replaceChildren(panel);
    let disposed = false;
    const active = () => !disposed && isCurrent();

    (async () => {
      try {
        const { plan } = await fetchNutrition(client, date);
        if (!active()) return;
        const items = plan?.items ?? [];
        if (items.length) {
          status.textContent = "Planned nutrition · one serving per recipe";
          for (const [key, label, unit] of core) {
            const values = items.map(item => number(item.recipe?.nutrition?.[key])).filter(value => value !== null);
            const total = values.reduce((sum, value) => sum + value, 0);
            const card = node("article", undefined, "rvan-summary-card");
            card.append(node("span", label), node("strong", values.length ? `${format(total)} ${unit}` : "Unavailable"));
            if (values.length < items.length) card.append(node("small", `${values.length} of ${items.length} planned meals have values`));
            totals.append(card);
          }
        } else status.hidden = true;
        renderPlan(planPanel, plan);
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

  function mount({ root, client, initialDate, initialRecipe, usesPageHeader, sectionMode, isCurrent = () => true }) {
    root.innerHTML = `
      <section class="rvan-diary" data-nutrition="diary-card" aria-label="${sectionMode === "plan" ? "Meal Plans" : "Nutrition diary"}" aria-busy="true">
        <section class="rvan-panel rvan-assigned-plan" aria-label="Meal Plans" ${sectionMode === "diary" ? "hidden" : ""}>
          ${usesPageHeader ? "" : "<h2>Meal Plans</h2>"}
          <div class="rvan-week-tabs" aria-label="Meal plan week">
            <button type="button" data-nutrition="this-week" aria-pressed="true">This Week</button>
            <button type="button" data-nutrition="next-week" aria-pressed="false">Next Week</button>
          </div>
          <div class="rvan-week-days" aria-label="Meal plan days" data-nutrition="week-days"></div>
          <div data-nutrition="plan"></div>
          <a class="rvan-summary-cta" data-nutrition="summary-link" hidden>View Nutrition Summary</a>
        </section>
        <div class="rvan-status-line">
          <p data-nutrition="diary-status" role="status"></p>
          <button type="button" data-nutrition="retry" hidden>Refresh diary</button>
        </div>
        <div class="rvan-diary-content" ${sectionMode === "plan" ? "hidden" : ""}>
        <div class="rvan-heading">
          <h2>Daily Nutrition</h2>
          <div class="rvan-date-nav">
            <button type="button" data-nutrition="prev" aria-label="Previous day">‹</button>
            <input type="date" data-nutrition="date" aria-label="Diary date">
            <button type="button" data-nutrition="next" aria-label="Next day">›</button>
            <button type="button" data-nutrition="today">Today</button>
          </div>
        </div>

        <div class="rvan-summary" data-nutrition="summary"></div>

        <div class="rvan-diary-layout">
          <section class="rvan-panel">
            <h3>Food Diary</h3>
            <div class="rvan-diary-list" data-nutrition="diary-list"></div>
          </section>

          <section class="rvan-panel rvan-add">
            <h3>Add Food or Recipe</h3>
            <form class="rvan-food-search" data-nutrition="food-search" role="search" aria-label="Food database">
              <label for="rvan-food-query">Search food database</label>
              <input type="search" id="rvan-food-query" data-nutrition="food-query" placeholder="Food name or brand" maxlength="100" required>
              <button type="submit">Search</button>
            </form>
            <p class="rvan-food-status" data-nutrition="food-status" role="status"></p>
            <ul class="rvan-food-results" data-nutrition="food-results"></ul>
            <form class="rvan-log-form" data-nutrition="log-form">
              <label class="rvan-wide">Food or Recipe
                <select data-nutrition="source" required></select>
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
        </div>
      </section>`;
    const panel = root.firstElementChild;
    const el = (name) => panel.querySelector(`[data-nutrition="${name}"]`);

    let disposed = false, ready = false, writing = false, request = 0, searchRequest = 0;
    const active = () => !disposed && isCurrent();
    let selectedDate = selectedDay(initialDate), sources = new Map(), pendingRecipe = initialRecipe;
    el("date").value = selectedDate;

    function status(message = "", error = false) {
      el("diary-status").textContent = message;
      el("diary-status").classList.toggle("rvan-error", error);
    }
    function lockControls() {
      el("food-search").querySelectorAll("input,button").forEach(control => {
        control.disabled = !active() || !ready || writing;
      });
      el("food-results").querySelectorAll("button").forEach(control => {
        control.disabled = !active() || !ready || writing;
      });
      el("log-form").querySelectorAll("input,select,button").forEach((n) => { n.disabled = !active() || !ready || writing || sources.size === 0; });
      ["prev", "next", "today", "date", "this-week", "next-week"].forEach((id) => { el(id).disabled = writing || !active(); });
      el("week-days").querySelectorAll("button").forEach((n) => { n.disabled = writing || !active(); });
      el("diary-list").querySelectorAll("button").forEach((n) => { n.disabled = writing || !ready; });
    }
    function clear() {
      ready = false;
      searchRequest++;
      el("food-status").textContent = "";
      el("food-results").replaceChildren();
      sources = new Map();
      ["summary", "diary-list", "targets", "trends", "full-profile", "source", "plan"].forEach((id) => el(id).replaceChildren());
      el("source-state").textContent = "";
      el("retry").hidden = true;
      el("summary-link").hidden = true;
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
        if (t) progress(card, value, t.target);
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
          const option = node("option", `${row.brand ? `${row.brand} · ` : ""}${row.name || row.title}`);
          option.value = key; group.append(option);
        }
        el("source").append(group);
      }
      if (pendingRecipe && sources.has(`recipe:${pendingRecipe}`)) {
        el("source").value = `recipe:${pendingRecipe}`;
        el("source").scrollIntoView?.({ block: 'center' });
      }
      pendingRecipe = null;
      sourceHint();
    }
    function sourceHint() {
      const source = sources.get(el("source").value);
      el("source-state").textContent = !sources.size
        ? "No published foods or recipes are available yet. Your team will add approved options here."
        : !source ? ""
          : source.type === "recipe" ? "Quantity 1 = one recipe serving."
            : `Quantity 1 = ${format(number(source.row.serving_size) ?? 1)} ${source.row.serving_unit || "serving"}${number(source.row.grams_per_serving) !== null ? ` (${format(source.row.grams_per_serving)} g)` : ""}.`;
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
      const start = midday(date);
      start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
      return start;
    }
    function relativeWeek(offset) {
      const start = weekStart(dateKey());
      start.setDate(start.getDate() + offset * 7);
      return dateKey(start);
    }
    function renderWeek() {
      const start = weekStart(selectedDate), first = dateKey(start);
      const dayStrip = el("week-days"), restoreFocus = dayStrip.contains(document.activeElement);
      el("this-week").setAttribute("aria-pressed", String(first === relativeWeek(0)));
      el("next-week").setAttribute("aria-pressed", String(first === relativeWeek(1)));
      const days = Array.from({ length: 7 }, (_, index) => {
        const day = new Date(start);
        day.setDate(start.getDate() + index);
        const key = dateKey(day), button = node("button");
        button.type = "button";
        button.dataset.date = key;
        button.setAttribute("aria-label", dayLabel(key));
        button.setAttribute("aria-pressed", String(key === selectedDate));
        button.append(node("span", day.toLocaleDateString(undefined, { weekday: "short" })), node("strong", String(day.getDate())));
        return button;
      });
      dayStrip.replaceChildren(...days);
      const selected = days.find(button => button.dataset.date === selectedDate);
      if (selected) {
        dayStrip.scrollLeft = selected.offsetLeft - dayStrip.clientWidth / 2 + selected.clientWidth / 2;
        if (restoreFocus) selected.focus({ preventScroll: true });
      }
    }

    async function rpc(name, params) {
      const { data, error } = await client.rpc(name, params);
      if (error) throw error;
      return data;
    }
    function foodName(row) {
      return [row.name, row.brand].filter(Boolean).join(" · ");
    }

    function chooseFood(row) {
      if (!active() || !ready || writing) return;
      const key = `food:${row.id}`;
      if (!sources.has(key)) {
        const option = node("option", foodName(row));
        option.value = key;
        el("source").append(option);
        sources.set(key, { type: "food", id: row.id, row });
      }
      el("source").value = key;
      sourceHint();
      el("food-status").textContent = `${foodName(row)} selected.`;
      lockControls();
      el("quantity").focus();
    }

    async function searchFoods(query) {
      if (!active() || !ready || writing || !query) return;
      const token = ++searchRequest;
      const results = el("food-results"), notice = el("food-status");
      const current = () => active() && ready && !writing && searchRequest === token;
      results.replaceChildren();
      notice.textContent = "Searching foods…";
      try {
        const rows = await rpc("search_my_nutrition_foods", { p_query: query });
        if (!current()) return;
        if (!Array.isArray(rows) || !rows.every(row => typeof row?.id === "string" && typeof row.name === "string")) {
          throw new Error("Incomplete food search response");
        }
        results.replaceChildren(...rows.map(row => {
          const item = node("li");
          const button = node("button", foodName(row));
          button.type = "button";
          button.addEventListener("click", () => chooseFood(row));
          item.append(button);
          return item;
        }));
        notice.textContent = rows.length ? "Choose a food to log." : "No foods match that search.";
      } catch {
        if (current()) notice.textContent = "Food search is unavailable. Try again.";
      }
    }

    async function refresh(savedMessage = "") {
      if (!active()) return;
      const token = ++request, date = selectedDate;
      clear();
      renderWeek();
      status("Loading nutrition diary…");
      panel.setAttribute("aria-busy", "true");
      try {
        const data = await fetchNutrition(client, date);
        if (token !== request || !active()) return;
        if (!Array.isArray(data.day.items) ||
            !Array.isArray(data.day.targets) || !Array.isArray(data.sources?.foods) ||
            !Array.isArray(data.sources.recipes) || !Array.isArray(data.trends)) {
          throw new Error("Incomplete diary response");
        }
        renderDay(data.day);
        renderSources(data.sources);
        renderTrends(data.trends, date);
        renderPlan(el("plan"), data.plan);
        el("summary-link").href = `${summaryPath}?date=${date}`;
        el("summary-link").hidden = !data.plan;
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
      selectedDate = date; el("date").value = date; void refresh();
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
      const button = event.target.closest("button[data-date]");
      if (button) navigate(button.dataset.date);
    });
    el("source").addEventListener("change", sourceHint);
    el("food-query").addEventListener("input", () => {
      searchRequest++;
      el("food-status").textContent = "";
      el("food-results").replaceChildren();
    });
    el("food-search").addEventListener("submit", event => {
      event.preventDefault();
      void searchFoods(el("food-query").value.trim());
    });
    el("retry").addEventListener("click", () => void refresh());
    el("log-form").addEventListener("submit", (event) => {
      event.preventDefault();
      if (!active() || !ready || writing) return;
      const source = sources.get(el("source").value), quantity = Number(el("quantity").value);
      if (!source || !Number.isFinite(quantity) || quantity <= 0) { status("Choose a food or recipe and enter a quantity greater than zero.", true); return; }
      void mutate("log_my_client_nutrition_item", { p_log_date: selectedDate, p_meal_slot: el("slot").value,
        p_source_type: source.type, p_source_id: source.id, p_quantity: quantity, p_note: el("note").value.trim() || null }, "Entry added to your diary.");
    });

    void refresh();
    return () => {
      if (disposed) return;
      disposed = true;
      panel.remove();
    };
  }

  window.RVAClientNutrition = { mount, mountSummary };
})();
