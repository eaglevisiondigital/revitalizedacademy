(() => {
  "use strict";

  const byId = id => document.getElementById(id);
  const views = byId("nutrition-views");
  if (views && document.body.dataset.nutritionView !== "recipes") return;

  // Nutrition and existing recipe links use the same library and detail dialog.
  const library = byId("rm-recipes-card");
  if (library) {
    library.innerHTML = `
      <div class="rm-recipes-toolbar">
        <div class="rm-recipes-searchbox">
          <input id="rm-recipes-search" type="search" placeholder="Search recipes…" aria-label="Search recipes">
        </div>
        <div id="rm-recipes-filter" class="rm-recipes-filters" role="group" aria-label="Filter recipes by meal type">
          <button type="button" aria-pressed="true" data-meal-type="all">All</button>
          <button type="button" aria-pressed="false" data-meal-type="breakfast">Breakfast</button>
          <button type="button" aria-pressed="false" data-meal-type="lunch">Lunch</button>
          <button type="button" aria-pressed="false" data-meal-type="dinner">Dinner</button>
        </div>
      </div>
      <p id="rm-recipes-status" class="rm-recipes-status" role="status"></p>
      <div id="rm-recipes-list" class="rm-recipes-list"></div>
      <button id="rm-recipes-refresh" class="rm-recipes-refresh" type="button" hidden>Refresh recipes</button>`;
    library.insertAdjacentHTML("afterend", `
    <div id="rm-recipe-detail-shade" class="rm-recipe-detail-shade" aria-hidden="true" hidden></div>
    <dialog id="rm-recipe-detail-modal" class="rm-recipe-detail-dialog" aria-labelledby="rm-recipe-detail-title">
      <div class="rm-recipe-detail-head">
        <h2 id="rm-recipe-detail-title" tabindex="-1">Recipe</h2>
        <button type="button" class="rm-recipe-detail-close" data-recipe-detail-close aria-label="Close recipe" autofocus>×</button>
      </div>
      <p id="rm-recipe-detail-status" class="rm-recipes-status" role="status"></p>
      <div id="rm-recipe-detail-content" class="rm-recipe-detail-content"></div>
    </dialog>`);
  }
  const header = document.querySelector(views ? ".rvan-masthead" : ".rva-client-header");
  const dock = byId("nutrition-dock");
  const list = byId("rm-recipes-list");
  const listStatus = byId("rm-recipes-status");
  const search = byId("rm-recipes-search");
  const searchAction = byId(views ? "nutrition-open-search" : "recipes-search-action");
  const filter = byId("rm-recipes-filter");
  const filters = [...document.querySelectorAll("#rm-recipes-filter button[data-meal-type]")];
  const refresh = byId("rm-recipes-refresh");
  const dialog = byId("rm-recipe-detail-modal");
  const detailPage = byId("recipe-detail-page");
  const shade = byId("rm-recipe-detail-shade");
  const title = byId("rm-recipe-detail-title");
  const detailStatus = byId("rm-recipe-detail-status");
  const detailContent = byId("rm-recipe-detail-content");
  const closeButton = dialog?.querySelector("[data-recipe-detail-close]");
  const prefix = views ? "nutrition-" : "recipes-";
  const accessStatus = byId(prefix + "access-status");
  const signIn = byId(prefix + "sign-in");
  const signOut = byId(prefix + "sign-out");
  const retryAccess = byId(prefix + "access-retry");
  const env = window.RVA_ENV;
  if (!env || !window.supabase) {
    accessStatus.textContent = "Recipes are unavailable. Please try again later.";
    return;
  }

  const client = window.supabase.createClient(env.supabaseUrl, env.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const macros = [
    ["energy_kcal", "Calories", "kcal"],
    ["protein_g", "Protein", "g"],
    ["carbohydrate_g", "Carbohydrates", "g"],
    ["fat_g", "Fat", "g"],
  ];
  const format = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 15 });
  let recipes = [];
  let mealType = "all";
  let member;
  let verifyingUser;
  let opener;
  let accessRun = 0;
  let listRun = 0;
  let detailRun = 0;

  function node(tag, content, className) {
    const element = document.createElement(tag);
    if (content !== undefined) element.textContent = content;
    if (className) element.className = className;
    return element;
  }

  const text = value => typeof value === "string" ? value.trim() : "";
  const numeric = value => typeof value === "number" && Number.isFinite(value);
  const label = key => key.replaceAll("_", " ").replace(/^./, letter => letter.toUpperCase());
  const recipeId = () => new URLSearchParams(location.search).get("recipe");

  function imageFor(recipe, className) {
    return window.RVARecipePhotography?.createImage(recipe, recipe.title, className);
  }

  function metadata(recipe) {
    return [
      ["Servings", recipe.servings, ""],
      ["Prep", recipe.prep_minutes, " min"],
      ["Cook", recipe.cook_minutes, " min"],
    ].filter(([, value]) => numeric(value))
      .map(([name, value, unit]) => [name, format.format(value) + unit])
      .concat((Array.isArray(recipe.tags) ? recipe.tags : []).flatMap(tag => {
        const difficulty = /^difficulty:(easy|intermediate|advanced)$/i.exec(text(tag));
        return difficulty ? [["Difficulty", label(difficulty[1].toLowerCase())]] : [];
      }).slice(0, 1));
  }

  function routeFor(id) {
    const url = new URL(location.href);
    if (id === null) url.searchParams.delete("recipe");
    else url.searchParams.set("recipe", id);
    return url.pathname + url.search + url.hash;
  }

  function summaryFor(recipe) {
    const minutes = [recipe.prep_minutes, recipe.cook_minutes];
    const details = metadata(recipe);
    const time = minutes.every(numeric) ? `${format.format(minutes[0] + minutes[1])} min`
      : details.find(([name]) => name === "Prep" || name === "Cook")?.join(" ");
    const difficulty = details.find(([name]) => name === "Difficulty")?.[1];
    const proteinTag = Array.isArray(recipe.tags) && recipe.tags.some(tag => /^high[ _-]protein$/i.test(text(tag)));
    return [
      [time, "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-14v5l3 2"],
      [difficulty, "m12 3 8 7-8 11-8-11z"],
      [proteinTag && "High Protein", "M4 5h8l8 8-7 7-9-9zM8 8h.01"],
    ].filter(([value]) => value);
  }

  function summaryItem(value, iconPath) {
    const item = node("li", value);
    const namespace = "http://www.w3.org/2000/svg";
    const icon = document.createElementNS(namespace, "svg");
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(namespace, "path");
    path.setAttribute("d", iconPath);
    icon.append(path);
    item.prepend(icon);
    return item;
  }

  function applyFilter(value) {
    mealType = value;
    for (const pill of filters) pill.setAttribute("aria-pressed", String(pill.dataset.mealType === value));
  }

  function renderList() {
    const query = search.value.trim().toLowerCase();
    const rows = recipes.filter(recipe => {
      const tags = Array.isArray(recipe.tags) ? recipe.tags : [];
      return (mealType === "all" || recipe.meal_type === mealType) &&
        [recipe.title, recipe.meal_type, ...tags].join(" ").toLowerCase().includes(query);
    });
    list.replaceChildren();
    if (!rows.length) {
      list.append(node("p", recipes.length ? "No recipes match those filters." :
        "No published recipes are available yet.", "rm-recipes-empty"));
      return;
    }

    for (const recipe of rows) {
      const card = node("article", undefined, "rm-recipes-item");
      const image = imageFor(recipe);
      if (image) card.append(image);
      const body = node("div", undefined, "rm-recipes-copy");
      const heading = node("h2");
      const link = node("a", recipe.title, "rm-recipe-title-link");
      link.href = views ? routeFor(recipe.id) : "/member/recipes/detail/?" + new URLSearchParams({ recipe: recipe.id });
      link.setAttribute("aria-label", `View recipe: ${recipe.title}`);
      link.addEventListener("click", event => {
        if (event.button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        opener = link;
        history.pushState({ recipeFromList: true }, "", routeFor(recipe.id));
        void loadDetail();
      });
      heading.append(link);
      body.append(heading);
      const summary = summaryFor(recipe);
      if (summary.length) {
        const metadata = node("ul", undefined, "rm-recipes-summary");
        metadata.append(...summary.map(([value, icon]) => summaryItem(value, icon)));
        body.append(metadata);
      }
      card.append(body);
      list.append(card);
    }
  }

  async function readRecipes() {
    const { data, error } = await client.rpc("get_my_client_recipes");
    if (error || (data !== null && !Array.isArray(data))) throw error || new Error("Invalid recipe library");
    return data;
  }

  async function loadList() {
    if (!member) return;
    const run = ++listRun;
    refresh.disabled = true;
    refresh.hidden = true;
    listStatus.textContent = "Loading recipes…";
    try {
      const data = await readRecipes();
      if (run !== listRun) return;
      if (data === null) {
        showAccessDenied();
        return;
      }
      recipes = data;
      renderList();
      listStatus.textContent = "";
    } catch {
      if (run === listRun) {
        listStatus.textContent = "Recipes could not be loaded. Try refreshing the library.";
        refresh.hidden = false;
      }
    } finally {
      if (run === listRun) refresh.disabled = false;
    }
  }

  function section(heading, content) {
    const element = node("section", undefined, "rm-recipe-detail-section");
    element.append(node("h3", heading), content);
    return element;
  }

  function definitionList(pairs, className) {
    const list = node("dl", undefined, className);
    for (const [name, value] of pairs) {
      const item = node("div");
      item.append(node("dt", name), node("dd", value));
      list.append(item);
    }
    return list;
  }

  function nutritionFor(recipe) {
    const catalog = new Map((recipe.nutrient_catalog || []).map(row => [row.nutrient_key, row]));
    const macroMeta = new Map(macros.map(([key, name, unit]) => [key, { name, unit }]));
    const pairs = Object.entries(recipe.nutrition || {}).filter(([, amount]) => numeric(amount));
    pairs.sort(([a], [b]) => (catalog.get(a)?.sort_order ?? 1000) - (catalog.get(b)?.sort_order ?? 1000));
    return pairs.map(([key, amount]) => {
      const unitSuffix = key.match(/_(kcal|kj|mg|ug|mcg|g|iu|ml)$/i);
      const info = macroMeta.get(key) || catalog.get(key);
      const name = info?.name || label(unitSuffix ? key.slice(0, unitSuffix.index) : key);
      const unit = info?.unit || unitSuffix?.[1] || "";
      return [name, [format.format(amount), unit === "ug" ? "µg" : unit].filter(Boolean).join(" ")];
    });
  }

  function renderDetail(recipe) {
    title.textContent = recipe.title;
    if (document.activeElement === closeButton) title.focus();
    detailStatus.textContent = "";
    const image = imageFor(recipe, "rm-recipe-detail-image");
    if (image) detailContent.append(image);

    const meta = metadata(recipe);
    if (meta.length) detailContent.append(definitionList(meta, "rm-recipe-detail-meta"));

    const grid = node("div", undefined, "rm-recipe-detail-grid");
    const ingredients = (recipe.recipe_ingredients || []).filter(item => text(item.ingredient));
    if (ingredients.length) {
      const list = node("ul");
      for (const item of ingredients) {
        const amount = [numeric(item.quantity) ? format.format(item.quantity) : "", text(item.unit)]
          .filter(Boolean).join(" ");
        const entry = node("li");
        const check = node("input");
        check.type = "checkbox";
        const line = node("label");
        line.append(check, node("span", [amount, text(item.ingredient)].filter(Boolean).join(" ")));
        if (text(item.note)) line.append(node("small", item.note));
        entry.append(line);
        list.append(entry);
      }
      grid.append(section("Ingredients", list));
    }

    const instructions = text(recipe.instructions);
    if (instructions) {
      const steps = instructions.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
      const numbering = /^(?:step\s+)?\d+[.)]\s+/i;
      let method;
      if (steps.every(step => numbering.test(step))) {
        method = node("ol");
        method.append(...steps.map(step => node("li", step.replace(numbering, ""))));
      } else {
        method = node("p", instructions, "rm-recipe-detail-description");
      }
      const directions = section("Instructions", method);
      grid.append(directions);
      // In the one-column layout a long ingredient checklist can fill the whole screen.
      if (ingredients.length) {
        const jump = node("button", "Jump to instructions", "rm-recipe-instructions-jump");
        jump.type = "button";
        const heading = directions.querySelector("h3");
        heading.tabIndex = -1;
        jump.addEventListener("click", () => {
          heading.focus({ preventScroll: true });
          directions.scrollIntoView({ block: "start" });
        });
        detailContent.prepend(jump);
      }
    }
    if (grid.childElementCount) detailContent.append(grid);

    const nutrition = nutritionFor(recipe);
    if (nutrition.length) {
      detailContent.append(section("Nutrition", definitionList(nutrition, "rm-recipe-detail-nutrients")));
    }
  }

  function resetDialog() {
    ++detailRun;
    detailContent.replaceChildren();
    detailStatus.textContent = "";
    title.textContent = "Recipe details";
    if (detailPage) {
      detailPage.hidden = true;
      return;
    }
    if (dialog.open) dialog.close();
    shade.hidden = true;
    library.inert = false;
    header.inert = false;
    if (views) views.inert = false;
    signOut.inert = false;
  }

  function closeDetail() {
    resetDialog();
    if (history.state?.recipeFromList) history.back();
    else history.replaceState(null, "", routeFor(null));
    (opener?.isConnected ? opener : search).focus();
    opener = undefined;
  }

  async function loadDetail() {
    if (!member) return;
    const id = recipeId();
    if (detailPage) {
      detailPage.hidden = false;
      if (id === null) {
        ++detailRun;
        title.textContent = "Recipe details";
        detailContent.replaceChildren();
        detailStatus.textContent = recipes.length ? "Choose a recipe from the library to see its details."
          : "No published recipes are available yet.";
        return;
      }
    }
    if (id === null) {
      const wasOpen = dialog.open;
      resetDialog();
      if (wasOpen) (opener?.isConnected ? opener : search).focus();
      opener = undefined;
      return;
    }
    const run = ++detailRun;
    title.textContent = "Recipe details";
    detailContent.replaceChildren();
    detailStatus.textContent = "Loading recipe…";
    if (dialog && !dialog.open) {
      dialog.show();
      shade.hidden = false;
      library.inert = true;
      header.inert = true;
      if (views) views.inert = true;
      signOut.inert = true;
      closeButton.focus();
    }
    if (!uuid.test(id)) {
      detailStatus.textContent = detailPage ? "This recipe is unavailable." : "Recipe not found.";
      return;
    }

    try {
      const { data, error } = await client.rpc("get_my_client_recipe", { p_recipe_id: id });
      if (run !== detailRun) return;
      if (error) throw error;
      if (!data) {
        detailStatus.textContent = detailPage ? "This recipe is unavailable." : "Recipe not found.";
        return;
      }
      renderDetail(data);
    } catch {
      if (run === detailRun) detailStatus.textContent = "Recipe details could not be loaded. Try reopening the recipe.";
    }
  }

  function clearAccess(message) {
    if (sections?.open) sections.close();
    if (views) views.hidden = dock.hidden = true;
    member = undefined;
    ++listRun;
    resetDialog();
    recipes = [];
    opener = undefined;
    if (library) {
      search.value = "";
      applyFilter("all");
      list.replaceChildren();
      listStatus.textContent = "";
      library.hidden = true;
      searchAction.hidden = true;
    }
    accessStatus.hidden = false;
    accessStatus.textContent = message;
    signIn.hidden = true;
    signOut.hidden = true;
    retryAccess.hidden = true;
  }

  function showAccessDenied() {
    clearAccess("Recipes are unavailable for this account.");
    if (views) views.hidden = false;
    signOut.hidden = false;
  }

  async function authorize() {
    const run = ++accessRun;
    retryAccess.hidden = true;
    try {
      const { data, error } = await client.auth.getUser();
      if (run !== accessRun) return;
      const userId = data?.user?.id;
      if (!userId) {
        if (error && ![400, 401, 403].includes(error.status) && error.name !== "AuthSessionMissingError") throw error;
        verifyingUser = undefined;
        clearAccess(detailPage ? "Sign in to open recipe details." : "Sign in to open the recipe library.");
        signIn.hidden = false;
        return;
      }
      if (member && member !== userId) clearAccess("Checking your account access…");
      verifyingUser = userId;
      const recipesForMember = await readRecipes();
      if (run !== accessRun) return;
      if (recipesForMember === null) {
        showAccessDenied();
        return;
      }
      if (member === userId) return;
      member = userId;
      recipes = recipesForMember;
      accessStatus.hidden = true;
      if (views) views.hidden = dock.hidden = false;
      signOut.hidden = false;
      if (library) {
        renderList();
        refresh.disabled = false;
        refresh.hidden = true;
        library.hidden = false;
        searchAction.hidden = false;
      }
      void loadDetail();
    } catch {
      if (run !== accessRun) return;
      clearAccess("Your recipe access could not be checked.");
      retryAccess.hidden = false;
    }
  }

  const sections = byId("recipe-sections");
  const sectionsOpen = byId("recipe-sections-open");
  if (sections && sectionsOpen) {
    sectionsOpen.addEventListener("click", () => {
      sections.showModal();
      sectionsOpen.setAttribute("aria-expanded", "true");
    });
    sections.addEventListener("close", () => sectionsOpen.setAttribute("aria-expanded", "false"));
  }
  searchAction?.addEventListener("click", () => search.focus());
  search?.addEventListener("input", renderList);
  filter?.addEventListener("click", event => {
    const pill = event.target.closest("button[data-meal-type]");
    if (!pill || pill.dataset.mealType === mealType) return;
    applyFilter(pill.dataset.mealType);
    renderList();
  });
  refresh?.addEventListener("click", loadList);
  closeButton?.addEventListener("click", closeDetail);
  dialog?.addEventListener("cancel", event => {
    event.preventDefault();
    closeDetail();
  });
  shade?.addEventListener("click", closeDetail);
  if (dialog) {
    document.addEventListener("keydown", event => {
      if (event.key !== "Escape" || event.defaultPrevented || !dialog.open) return;
      event.preventDefault();
      closeDetail();
    });
  }
  window.addEventListener("popstate", loadDetail);
  retryAccess.addEventListener("click", authorize);
  signOut.addEventListener("click", async () => {
    ++accessRun;
    verifyingUser = undefined;
    clearAccess("Signing out…");
    try {
      const { error } = await client.auth.signOut({ scope: "local" });
      if (error) throw error;
    } catch {
      clearAccess("Sign-out could not be completed.");
      signOut.hidden = false;
    }
  });

  client.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
      ++accessRun;
      verifyingUser = undefined;
      clearAccess("Signed out.");
      signIn.hidden = false;
    } else if (session?.user?.id && verifyingUser && session.user.id !== verifyingUser) {
      ++accessRun;
      verifyingUser = undefined;
      clearAccess("Checking your account access…");
      setTimeout(authorize, 0);
    }
  });

  window.addEventListener("pagehide", () => {
    ++accessRun;
    clearAccess("Checking your account access…");
  });
  window.addEventListener("pageshow", event => { if (event.persisted) void authorize(); });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void authorize();
  });
  void authorize();
})();
