(() => {
  "use strict";
  const client = window.RA_MEMBER_CLIENT;
  const el = (id) => document.getElementById(`rm-nutrition-${id}`);
  if (!client || !el("diary-card")) return;

  const core = [
    ["energy_kcal", "Calories / Energy", "kcal"], ["protein_g", "Protein", "g"],
    ["carbohydrate_g", "Carbohydrates", "g"], ["fat_g", "Fat", "g"],
    ["fiber_g", "Fiber", "g"], ["water_g", "Water", "g"]
  ];
  const meals = [["breakfast", "Breakfast"], ["lunch", "Lunch"], ["dinner", "Dinner"],
    ["snack", "Snacks"], ["supplement", "Supplements"], ["water", "Water / Hydration"], ["other", "Other"]];
  const number = (v) => typeof v === "number" && Number.isFinite(v) ? v : null;
  const format = (v) => number(v) === null ? "Not logged" : v.toLocaleString(undefined, { maximumFractionDigits: 2 });
  const dateKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const validDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && dateKey(new Date(`${v}T12:00:00`)) === v;
  const node = (tag, text, className) => {
    const n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (className) n.className = className;
    return n;
  };
  const empty = (text) => node("div", text, "rm218-empty");
  let enabled = false, ready = false, writing = false, epoch = 0, request = 0;
  let selectedDate = dateKey(), sources = new Map();
  let capture = null;
  let voiceEntries = [];
  el("date").value = selectedDate;

  function status(message = "", error = false) {
    el("diary-status").textContent = message;
    el("diary-status").className = `rm112-status${error ? " error" : ""}`;
  }
  const canLog = () => enabled && ready && !writing && sources.size > 0;

  function lockControls() {
    const manualLocked = !canLog() || Boolean(capture);
    el("log-form").querySelectorAll("input,select,button").forEach((n) => { n.disabled = manualLocked; });
    el("slot").disabled = manualLocked;
    ["prev", "next", "today", "date"].forEach((id) => { el(id).disabled = writing || !enabled; });
    el("diary-list").querySelectorAll("button").forEach((n) => { n.disabled = writing || !ready || Boolean(capture); });
    el("voice-start").disabled = !canLog() || capture?.stopping === true;
    el("voice-start").textContent = capture ? (capture.recognition ? "Stop listening" : "Cancel voice capture") : "Log by voice";
    el("voice-review").querySelectorAll("input,select,button").forEach((n) => { n.disabled = !canLog() || Boolean(capture); });
  }
  function clear() {
    ready = false;
    sources = new Map();
    ["summary", "diary-list", "targets", "trends", "full-profile", "source"].forEach((id) => el(id).replaceChildren());
    el("source-state").textContent = "";
    el("retry").hidden = true;
    lockControls();
  }
  function reset() {
    epoch++;
    request++;
    enabled = false;
    writing = false;
    clearVoice();
    selectedDate = dateKey();
    el("date").value = selectedDate;
    el("log-form").reset();
    clear();
    status();
    el("diary-card").classList.add("hidden");
    el("diary-card").setAttribute("aria-busy", "false");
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
    const bar = node("div", undefined, "rm218-target-bar");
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
      const card = node("div", undefined, "rm218-summary-card");
      card.append(node("span", label), node("strong", value === null ? "Not logged" : `${format(value)} ${t?.unit || unit}`));
      card.append(node("small", t && targetDetail(t) ? targetDetail(t) : "No target configured"));
      progress(card, value, t?.target);
      return card;
    }));
    const items = Array.isArray(day.items) ? day.items : [];
    el("diary-list").replaceChildren(...meals.map(([slot, label]) => {
      const group = node("section", undefined, "rm218-meal-group");
      group.append(node("h3", label));
      const matching = items.filter((item) => (item.meal_slot || "other") === slot);
      if (!matching.length) group.append(empty("No items logged."));
      for (const item of matching) {
        const row = node("article", undefined, "rm218-diary-item"), description = node("div");
        description.append(node("strong", item.label || "Nutrition item"));
        description.append(node("span", `${format(item.quantity)} × ${format(item.serving_quantity)} ${item.serving_unit || "serving"}`));
        const known = core.filter(([key]) => number(item.nutrients?.[key]) !== null);
        description.append(node("small", known.length ? known.map(([key, name, unit]) => `${name}: ${format(item.nutrients[key])} ${unit}`).join(" · ") : "Nutrient values unavailable."));
        if (item.note) description.append(node("small", item.note));
        const remove = node("button", "Remove");
        remove.type = "button";
        remove.setAttribute("aria-label", `Remove ${item.label || "nutrition item"}`);
        remove.addEventListener("click", () => removeItem(item.id));
        row.append(description);
        if (item.can_remove !== false) row.append(remove);
        group.append(row);
      }
      return group;
    }));
    const configured = targets.filter((t) => [t.minimum, t.target, t.maximum].some((v) => number(v) !== null));
    el("targets").replaceChildren(...(configured.length ? configured.map((t) => {
      const row = node("div", undefined, "rm218-target-row"), info = node("div");
      info.append(node("strong", t.name), node("span", targetDetail(t)), node("span", `${t.source === "coach" ? "Coach override" : t.source === "program" ? "Program default" : "Configured target"}`));
      progress(info, totals[t.nutrient_key], t.target);
      const value = number(totals[t.nutrient_key]);
      row.append(info, node("b", value === null ? "Not logged" : `${format(value)} ${t.unit} logged`));
      return row;
    }) : [empty("Your program or coach has not configured daily nutrient targets yet.")]));
    const numeric = Object.entries(totals).filter(([, v]) => number(v) !== null);
    el("full-profile").replaceChildren(...(numeric.length ? numeric.map(([key, value]) => {
      const t = catalog.get(key), row = node("div", undefined, "rm218-target-row");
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
    sourceHint();
    document.dispatchEvent(new CustomEvent("ra:member-nutrition-sources-ready"));
  }
  function servingBasis(source) {
    return source.type === "recipe" ? "one recipe serving"
      : `${format(number(source.row.serving_size) ?? 1)} ${source.row.serving_unit || "serving"}${number(source.row.grams_per_serving) !== null ? ` (${format(source.row.grams_per_serving)} g)` : ""}`;
  }
  function sourceHint() {
    const source = sources.get(el("source").value);
    el("source-state").textContent = !sources.size
      ? "No published foods or recipes are available yet. Your team will add approved options here."
      : !source ? "Choose an approved food or recipe. Each quantity is a multiple of its serving below."
        : `Quantity 1 = ${servingBasis(source)}.`;
  }
  function renderTrends(rows) {
    const keys = [core[0], core[1], core[4], core[5]];
    const byDate = new Map((Array.isArray(rows) ? rows : []).map((row) => [row.date, row.totals || {}]));
    const cards = [];
    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - offset);
      const key = dateKey(d), values = byDate.get(key), card = node("article", undefined, "rm218-trend-day");
      card.append(node("strong", d.toLocaleDateString(undefined, { month: "short", day: "numeric" })));
      if (!values) card.append(node("span", "No entries"));
      else for (const [nutrient, label, unit] of keys) card.append(node("span", `${label}: ${number(values[nutrient]) === null ? "Not logged" : `${format(values[nutrient])} ${unit}`}`));
      cards.push(card);
    }
    el("trends").replaceChildren(...cards);
  }
  async function rpc(name, params) {
    const { data, error } = await client.rpc(name, params);
    if (error) throw error;
    return data;
  }
  async function refresh() {
    if (!enabled) return;
    const token = ++request, generation = epoch, date = selectedDate;
    clear();
    status("Loading nutrition diary…");
    el("diary-card").setAttribute("aria-busy", "true");
    try {
      const [day, sourceData, trends] = await Promise.all([
        rpc("get_my_nutrition_day", { p_log_date: date }), rpc("get_my_nutrition_sources"), rpc("get_my_nutrition_trends", { p_days: 7, p_end_date: dateKey() })
      ]);
      if (token !== request || generation !== epoch || !enabled) return;
      if (!day || !sourceData) throw new Error("Nutrition data is unavailable. Please try again.");
      renderDay(day); renderSources(sourceData); renderTrends(trends);
      ready = true; status();
      if (voiceEntries.length) renderVoiceReview();
    } catch (error) {
      if (token !== request || generation !== epoch || !enabled) return;
      clear(); status(error.message || "Nutrition could not be loaded. Please try again.", true);
      el("retry").hidden = false;
    } finally {
      if (token === request && generation === epoch) {
        el("diary-card").setAttribute("aria-busy", "false"); lockControls();
      }
    }
  }
  async function mutate(operations, reviewed = false) {
    if (!enabled || !ready || writing || capture) return;
    writing = true; lockControls(); status("Saving diary…");
    const generation = epoch;
    let saved = 0;
    try {
      for (const { name, params } of operations) {
        const result = await rpc(name, params);
        if (generation !== epoch || !enabled) return;
        if (result === false || result == null) throw new Error("That diary item is unavailable. Refresh and try again.");
        saved++;
      }
      el("note").value = ""; el("quantity").value = "1";
      await refresh();
      if (reviewed && generation === epoch && enabled) voiceStatus(saved === 1 ? "Entry saved." : `${saved} entries saved.`);
    } catch (error) {
      if (generation !== epoch || !enabled) return;
      if (reviewed) {
        await refresh();
        if (generation === epoch && enabled) {
          const confirmed = saved === 1 ? "1 entry saved. " : saved > 1 ? `${saved} entries saved. ` : "";
          voiceStatus(`${confirmed}The full review could not be saved. Check the diary before logging any remaining items manually.`);
        }
      } else status(error.message || "The diary could not be saved. Please refresh before retrying.", true);
    } finally {
      if (generation === epoch) { writing = false; lockControls(); }
    }
  }
  function logOperation(source, quantity, note = null) {
    return { name: "log_my_nutrition_item", params: {
      p_log_date: selectedDate, p_meal_slot: el("slot").value, p_source_type: source.type,
      p_source_id: source.id, p_quantity: quantity, p_note: note
    } };
  }
  function removeItem(id) { return mutate([{ name: "delete_my_nutrition_item", params: { p_item_id: id } }]); }
  function validQuantity(value) { return Number.isFinite(value) && value > 0 && value >= Number(el("quantity").min); }

  function voiceStatus(message = "") { el("voice-status").textContent = message; }

  function clearVoice() {
    const recognition = capture?.recognition;
    capture = null;
    recognition?.abort();
    voiceEntries = [];
    renderVoiceReview();
    voiceStatus();
  }

  function renderVoiceReview() {
    el("voice-review").hidden = voiceEntries.length === 0;
    el("voice-entries").replaceChildren(...voiceEntries.map((entry, index) => {
      const row = node("div", undefined, "rm218-voice-entry");
      const foodLabel = node("label", "Food or recipe"), quantityLabel = node("label", "Quantity");
      const food = el("source").cloneNode(true), quantity = node("input"), basis = node("small");
      food.removeAttribute("id");
      food.value = entry.key;
      quantity.type = "number";
      quantity.step = "any";
      quantity.min = el("quantity").min;
      quantity.required = true;
      quantity.value = entry.quantity;
      basis.id = `rm-nutrition-voice-basis-${index}`;
      quantity.setAttribute("aria-describedby", basis.id);
      const updateBasis = () => {
        const source = sources.get(entry.key);
        basis.textContent = source ? `Quantity 1 = ${servingBasis(source)}.` : "Choose a food or recipe.";
      };
      food.addEventListener("change", () => { entry.key = food.value; updateBasis(); });
      quantity.addEventListener("input", () => { entry.quantity = quantity.value; });
      updateBasis();
      const remove = node("button", "Remove");
      remove.type = "button";
      remove.setAttribute("aria-label", `Remove entry ${index + 1}`);
      remove.addEventListener("click", () => {
        voiceEntries.splice(index, 1);
        renderVoiceReview();
        if (!voiceEntries.length) voiceStatus("Voice review cleared.");
        el("voice-entries").querySelectorAll("button")[index]?.focus();
        if (index >= voiceEntries.length) el(voiceEntries.length ? "voice-save" : "voice-start").focus();
      });
      foodLabel.append(food);
      quantityLabel.append(quantity, basis);
      row.append(foodLabel, quantityLabel, remove);
      return row;
    }));
    lockControls();
  }

  function matchVoiceName(transcript) {
    // Match exact catalog names with the same normalization as recipe ingredient matching.
    const normalize = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const query = normalize(transcript);
    if (!query) return [];
    return [...sources].filter(([, { row }]) => {
      const name = row.name || row.title;
      return normalize(name) === query || (row.brand && normalize(`${row.brand} ${name}`) === query);
    });
  }

  function createOnDeviceNutritionTranscriber() {
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (typeof Speech?.available !== "function") return null;
    const recognition = new Speech();
    if (!("processLocally" in recognition)) return null;
    recognition.lang = document.documentElement.lang;
    recognition.processLocally = true;
    if (!recognition.processLocally) return null;
    return {
      recognition,
      available: () => Speech.available({ langs: [recognition.lang], processLocally: true })
    };
  }

  async function toggleVoice() {
    if (!canLog() || capture?.stopping) return;
    if (capture) {
      if (capture.recognition) {
        try {
          capture.stopping = true;
          capture.recognition.stop();
        } catch {
          capture = null;
          voiceStatus("Voice capture ended. You can log manually below.");
        }
      } else {
        capture = null;
        voiceStatus("Voice capture canceled.");
      }
      lockControls();
      return;
    }

    const current = { recognition: null, stopping: false };
    capture = current;
    voiceStatus("Checking on-device voice recognition…");
    lockControls();
    const finish = (message) => {
      if (capture !== current) return;
      capture = null;
      voiceStatus(message);
      lockControls();
    };
    const unavailable = "On-device voice recognition is unavailable on this browser. You can log manually below.";
    const noSpeech = "No speech was recognized. Try again or log manually below.";
    const permission = "Microphone access is blocked or unavailable. You can log manually below.";

    try {
      const permissionState = await navigator.permissions?.query({ name: "microphone" }).catch(() => null);
      if (capture !== current) return;
      if (permissionState?.state === "denied") {
        finish(permission);
        return;
      }
      const transcriber = createOnDeviceNutritionTranscriber();
      const availability = transcriber && await transcriber.available();
      if (capture !== current) return;
      if (availability !== "available") {
        finish(["downloadable", "downloading"].includes(availability)
          ? "On-device voice logging needs the browser's English (United States) language pack. You can log manually below."
          : unavailable);
        return;
      }
      const { recognition } = transcriber;
      current.recognition = recognition;
      recognition.onstart = () => {
        if (capture === current && !current.stopping) voiceStatus("Listening. Say one food or recipe name.");
      };
      recognition.onresult = (event) => {
        if (capture !== current) return;
        const transcript = Array.from(event.results).filter((result) => result.isFinal)
          .map((result) => result[0].transcript).join(" ").trim();
        if (!transcript) return;
        const matches = matchVoiceName(transcript);
        if (matches.length !== 1) {
          finish(matches.length ? "More than one catalog entry matches. Choose the food or recipe manually below."
            : "No food or recipe matched. Try the catalog name or log manually below.");
          recognition.abort();
          return;
        }
        voiceEntries.push({ key: matches[0][0], quantity: el("quantity").defaultValue });
        finish("Entry ready to review. You can add another by voice before saving.");
        recognition.abort();
        renderVoiceReview();
      };
      recognition.onnomatch = () => finish(noSpeech);
      recognition.onend = () => finish(noSpeech);
      recognition.onerror = ({ error }) => {
        if (error === "no-speech") finish(noSpeech);
        else if (["not-allowed", "service-not-allowed", "audio-capture"].includes(error)) finish(permission);
        else finish(unavailable);
      };
      voiceStatus("Waiting for microphone access…");
      recognition.start();
      lockControls();
    } catch (error) {
      finish(error.name === "NotAllowedError" || error.name === "SecurityError" ? permission : unavailable);
    }
  }

  function navigate(date) {
    if (writing || !validDate(date)) { el("date").value = selectedDate; return; }
    clearVoice();
    selectedDate = date; el("date").value = date; void refresh();
  }
  function shift(days) {
    const d = new Date(`${selectedDate}T12:00:00`); d.setDate(d.getDate() + days); navigate(dateKey(d));
  }
  el("prev").addEventListener("click", () => shift(-1));
  el("next").addEventListener("click", () => shift(1));
  el("today").addEventListener("click", () => navigate(dateKey()));
  el("date").addEventListener("change", () => navigate(el("date").value));
  el("source").addEventListener("change", sourceHint);
  el("retry").addEventListener("click", () => void refresh());
  el("voice-start").addEventListener("click", () => void toggleVoice());
  el("voice-review").addEventListener("submit", (event) => event.preventDefault());
  el("voice-save").addEventListener("click", () => {
    if (!canLog() || capture || !voiceEntries.length) return;
    const entries = voiceEntries.map(({ key, quantity }) => ({ source: sources.get(key), quantity: Number(quantity) }));
    if (entries.some(({ source, quantity }) => !source || !validQuantity(quantity))) {
      voiceStatus(`Choose a food or recipe and enter at least ${el("quantity").min} servings for each entry.`);
      return;
    }
    const operations = entries.map(({ source, quantity }) => logOperation(source, quantity));
    clearVoice();
    voiceStatus("Saving reviewed entries…");
    void mutate(operations, true);
  });
  el("log-form").addEventListener("submit", (event) => {
    event.preventDefault();
    if (!canLog() || capture) return;
    const source = sources.get(el("source").value), quantity = Number(el("quantity").value);
    if (!source || !validQuantity(quantity)) { status(`Choose a food or recipe and enter at least ${el("quantity").min} servings.`, true); return; }
    void mutate([logOperation(source, quantity, el("note").value.trim() || null)]);
  });
  document.addEventListener("ra:member-access-reset", reset);
  window.addEventListener("pagehide", clearVoice);
  function applyAccess(allowed) {
    reset(); enabled = allowed === true;
    el("diary-card").classList.toggle("hidden", !enabled);
    lockControls();
    if (enabled && document.getElementById("rm-member-content")?.dataset.activeScreen === "meal-plans") void refresh();
  }
  document.addEventListener("ra:member-dashboard-loaded", (event) => applyAccess(event.detail?.nutritionEnabled));
  document.addEventListener("ra:member-screen-changed", (event) => {
    if (["meal-plans", "nutrition"].includes(event.detail?.screen)) {
      if (enabled && !ready && el("diary-card").getAttribute("aria-busy") !== "true") void refresh();
    } else clearVoice();
  });
  // The dashboard may finish before this deferred script has loaded.
  applyAccess(window.RA_MEMBER_NUTRITION_ENABLED);
})();
