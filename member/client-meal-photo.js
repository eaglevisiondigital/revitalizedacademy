(() => {
  "use strict";

  const endpoint = "/.netlify/functions/meal-photo-analysis";
  const nutrients = [
    ["energy_kcal", "Calories", "kcal"], ["protein_g", "Protein", "g"],
    ["carbohydrate_g", "Carbohydrates", "g"], ["fat_g", "Fat", "g"], ["fiber_g", "Fiber", "g"],
  ];

  async function preparePhoto(file) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file?.type) || !file.size || file.size > 20 * 1024 * 1024) {
      throw new Error("Choose a JPEG, PNG or WebP photo up to 20 MB.");
    }
    const bitmap = await createImageBitmap(file);
    try {
      const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext("2d", { alpha: false });
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/jpeg", 0.8).split(",")[1];
    } finally {
      bitmap.close();
    }
  }

  function mount({ root, client, canUse, onSave, meals }) {
    root.hidden = false;
    root.innerHTML = `
      <h4>Log a meal from a photo</h4>
      <form data-photo="estimate" class="rvan-log-form" hidden>
        <label class="rvan-wide">Meal photo <input data-photo="file" type="file" accept="image/jpeg,image/png,image/webp" required></label>
        <label>Where was it prepared?
          <select data-photo="origin" required><option value="">Choose</option><option value="home">At home</option>
          <option value="restaurant">At a restaurant</option><option value="unknown">Unsure</option></select>
        </label>
        <label>How was it cooked?
          <input data-photo="preparation" type="text" maxlength="80" placeholder="Baked, grilled, fried, oil used…">
        </label>
        <label class="rvan-wide">Other notes (optional) <input data-photo="note" type="text" maxlength="100"></label>
        <p class="rvan-wide rvan-source-state">Your photo and answers go to OpenAI to identify foods and portions. Only the confirmed meal details are saved to your diary.</p>
        <button type="submit">Estimate nutrition</button>
      </form>
      <p data-photo="status" role="status" class="rvan-source-state"></p>
      <form data-photo="review" class="rvan-log-form" hidden>
        <h5 class="rvan-wide">Review the estimate</h5>
        <label class="rvan-wide">Meal name <input data-photo="label" type="text" maxlength="120" required></label>
        <ul data-photo="foods" class="rvan-wide"></ul>
        <dl data-photo="totals" class="rvan-wide rvan-photo-estimate"></dl>
        <label class="rvan-wide">Meal <select data-photo="slot">${meals.map(([slot, label]) => `<option value="${slot}">${label}</option>`).join("")}</select></label>
        <button type="submit">Save estimated meal</button>
      </form>`;
    const field = name => root.querySelector(`[data-photo="${name}"]`);
    const form = field("estimate");
    const review = field("review");
    let generation = 0, busy = false, estimate, requestId, disposed = false;

    function lock() {
      for (const control of [...form.elements, ...review.elements]) control.disabled = busy || !canUse();
    }
    function clearReview() {
      estimate = undefined;
      requestId = undefined;
      review.reset();
      review.hidden = true;
      field("foods").replaceChildren();
      field("totals").replaceChildren();
    }
    function clear() {
      generation++;
      busy = false;
      form.reset();
      clearReview();
      field("status").textContent = availability;
      lock();
    }
    function line(parent, tag, label) {
      const node = document.createElement(tag);
      node.textContent = label;
      parent.append(node);
    }
    async function request(value, run) {
      const { data, error } = await client.auth.getSession();
      const token = data?.session?.access_token;
      if (disposed || (run !== undefined && (run !== generation || !canUse()))) return;
      if (error || !token) throw new Error("Sign in again to estimate the meal.");
      const response = await fetch(endpoint, {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(value), signal: AbortSignal.timeout(26000),
      });
      if (response.status === 422) throw new Error("Some foods could not be matched. Try a clearer photo or add preparation details.");
      if (response.status === 429) throw new Error("Meal estimates are busy. Try again shortly.");
      if (!response.ok) throw new Error("The meal estimate is temporarily unavailable.");
      return response.json();
    }
    form.addEventListener("input", clearReview);
    review.addEventListener("input", () => { requestId = undefined; });
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (form.hidden || busy || !canUse()) return;
      const run = ++generation;
      clearReview();
      busy = true;
      lock();
      field("status").textContent = "Estimating meal nutrition…";
      try {
        const image = await preparePhoto(field("file").files[0]).catch(() => null);
        if (run !== generation || !canUse()) return;
        if (!image) {
          field("status").textContent = "Choose a readable JPEG, PNG or WebP photo up to 20 MB.";
          return;
        }
        const result = await request({ image, origin: field("origin").value,
          preparation: field("preparation").value, note: field("note").value }, run);
        if (run !== generation || !canUse() || !result) return;
        estimate = result;
        field("label").value = result.label;
        for (const food of result.foods) line(field("foods"), "li", `${food.name} · ${food.grams} g · USDA #${food.fdcId}`);
        for (const [key, label, unit] of nutrients) {
          if (!Number.isFinite(result.nutrients[key])) continue;
          line(field("totals"), "dt", label);
          line(field("totals"), "dd", `${result.nutrients[key]} ${unit}`);
        }
        field("status").textContent = "Check the matched foods and portions before saving.";
        review.hidden = false;
      } catch (error) {
        if (run === generation) field("status").textContent = error.message;
      } finally {
        if (run === generation) { busy = false; lock(); }
      }
    });
    review.addEventListener("submit", async event => {
      event.preventDefault();
      const label = field("label").value.trim();
      if (busy || !canUse() || !estimate || !label) return;
      const run = generation;
      requestId ??= crypto.randomUUID();
      busy = true;
      lock();
      try {
        const saved = await onSave({
          p_request_id: requestId, p_label: label, p_meal_slot: field("slot").value,
          p_quantity: 1, p_nutrients: estimate.nutrients, p_note: estimate.note,
        });
        if (run !== generation) return;
        if (saved) clear();
        else field("status").textContent = "Save could not be confirmed. Try saving again.";
      } finally {
        if (run === generation) { busy = false; lock(); }
      }
    });
    let availability = "Checking photo logging…";
    field("status").textContent = availability;
    void request({ action: "availability" }).then(result => {
      if (disposed) return;
      availability = result.available ? "" : "Photo logging is not configured yet. Search foods or enter a food manually.";
      form.hidden = !result.available;
      field("status").textContent = availability;
      lock();
    }).catch(() => {
      availability = "Photo logging is unavailable. Search foods or enter a food manually.";
      if (!disposed) field("status").textContent = availability;
    });
    lock();
    return { clear, lock, dispose() { disposed = true; clear(); } };
  }
  window.RVAClientMealPhoto = { mount };
})();
