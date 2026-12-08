(() => {
  "use strict";

  const allowedImages = new Set(["image/jpeg", "image/png", "image/webp"]);
  const nutritionFields = [
    ["energy_kcal", "Calories", "kcal"], ["protein_g", "Protein", "g"],
    ["carbohydrate_g", "Carbohydrates", "g"], ["fat_g", "Fat", "g"], ["fiber_g", "Fiber", "g"],
  ];

  async function jpegUpload(file) {
    if (!allowedImages.has(file.type) || file.size > 20 * 1024 * 1024) throw Error("invalid_photo");
    const bitmap = await createImageBitmap(file);
    try {
      const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d", { alpha: false });
      context.fillStyle = "white";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const jpeg = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.82));
      if (!jpeg || jpeg.size > 2 * 1024 * 1024) throw Error("invalid_photo");
      return jpeg;
    } finally {
      bitmap.close();
    }
  }

  function mount({ root, client, environment, canUse, onSave, meals }) {
    root.innerHTML = `
      <h3>Log a meal photo</h3>
      <figure class="rvan-photo-preview" data-photo="preview" hidden>
        <img data-photo="image" alt="Your selected meal">
      </figure>
      <form class="rvan-photo-upload" data-photo="upload">
        <div class="rvan-photo-actions">
          <button type="button" data-photo="take" aria-describedby="rvan-photo-privacy">Take photo</button>
          <button type="button" data-photo="choose" aria-describedby="rvan-photo-privacy">Choose photo</button>
        </div>
        <input type="file" data-photo="camera" accept="image/jpeg,image/png,image/webp" capture="environment" hidden>
        <input type="file" data-photo="file" accept="image/jpeg,image/png,image/webp" hidden>
        <p class="rvan-source-state" id="rvan-photo-privacy">Your photo is sent for analysis. Only the meal details you confirm are saved to your diary.</p>
        <fieldset class="rvan-photo-context" data-photo="context" hidden>
          <legend>Meal details <span>(optional)</span></legend>
          <label>Short description
            <textarea data-photo="description" rows="2" maxlength="240" placeholder="What did you eat, and how much?"></textarea>
          </label>
          <div class="rvan-photo-questions">
            <label>Was it cooked at a restaurant?
              <select data-photo="preparation">
                <option value="">Choose an answer</option>
                <option value="restaurant">Yes, restaurant-cooked</option>
                <option value="home">No, home-cooked</option>
                <option value="unsure">Not sure</option>
              </select>
            </label>
            <label>What oil or fat was used?
              <input type="text" data-photo="cooking-oil" maxlength="100" placeholder="e.g. olive oil, butter, none">
            </label>
          </div>
        </fieldset>
        <div class="rvan-photo-actions" data-photo="analysis-actions" hidden>
          <button type="submit" class="rvan-photo-primary" data-photo="analyze" disabled>Analyze photo</button>
          <button type="button" data-photo="cancel">Cancel</button>
        </div>
      </form>
      <p data-photo="status" class="rvan-source-state" role="status" aria-live="polite"></p>
      <form class="rvan-photo-review" data-photo="review" hidden>
        <div class="rvan-photo-questions">
          <label>Meal name <input data-photo="label" type="text" maxlength="120" required></label>
          <label>Meal <select data-photo="slot">${meals.map(([slot, label]) => `<option value="${slot}">${label}</option>`).join("")}</select></label>
        </div>
        <dl class="rvan-photo-estimate" data-photo="nutrients"></dl>
        <p data-photo="basis" class="rvan-source-state"></p>
        <div class="rvan-photo-actions">
          <button type="submit" class="rvan-photo-primary" data-photo="save">Save meal to diary</button>
          <button type="button" data-photo="edit">Edit details</button>
          <button type="button" data-photo="discard">Discard photo</button>
        </div>
      </form>`;
    const field = (name) => root.querySelector(`[data-photo="${name}"]`);
    let upload;
    let review;
    let selectedPhoto;
    let previewUrl;

    function lock() {
      const allowed = canUse();
      const busy = Boolean(upload);
      for (const control of ["take", "choose", "file", "camera", "context"]) {
        field(control).disabled = !allowed || busy;
      }
      field("analyze").disabled = !allowed || busy || !selectedPhoto;
      field("cancel").disabled = !allowed;
      field("review").querySelectorAll("input,select,button").forEach(control => { control.disabled = !allowed; });
    }
    function renderPhoto(file) {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      selectedPhoto = file;
      previewUrl = file ? URL.createObjectURL(file) : undefined;
      if (previewUrl) field("image").src = previewUrl;
      else field("image").removeAttribute("src");
      for (const section of ["preview", "context", "analysis-actions"]) field(section).hidden = !file;
    }
    function resetReview() {
      review = undefined;
      field("review").reset();
      field("review").hidden = true;
      field("upload").hidden = false;
      field("nutrients").replaceChildren();
      field("basis").textContent = "";
    }
    function clear() {
      upload?.abort();
      upload = undefined;
      field("upload").reset();
      renderPhoto();
      resetReview();
      field("status").textContent = "";
      lock();
    }
    function showReview(label, nutrients, basis) {
      review = { requestId: crypto.randomUUID(), nutrients };
      field("label").value = label;
      field("basis").textContent = basis;
      field("nutrients").replaceChildren(...nutritionFields.flatMap(([key, name, unit]) => {
        if (!Number.isFinite(nutrients[key])) return [];
        const term = document.createElement("dt"), description = document.createElement("dd");
        term.textContent = name;
        description.textContent = `${nutrients[key].toLocaleString()} ${unit}`;
        const tile = document.createElement("div");
        tile.append(term, description);
        return [tile];
      }));
      field("upload").hidden = true;
      field("review").hidden = false;
      field("label").focus();
    }
    async function analyze(event) {
      event.preventDefault();
      const file = selectedPhoto;
      if (!canUse() || !file || upload) return;
      const context = {
        description: field("description").value.trim(),
        preparation: field("preparation").value,
        cookingOil: field("cooking-oil").value.trim(),
      };
      const controller = new AbortController();
      upload = controller;
      const current = () => canUse() && upload === controller;
      field("status").textContent = "Preparing your photo…";
      lock();

      try {
        const photo = await jpegUpload(file).catch(() => null);
        if (!current()) return;
        if (!photo) {
          field("status").textContent = "Choose a readable JPEG, PNG or WebP photo of up to 20 MB.";
          return;
        }
        field("status").textContent = "Analyzing your meal…";
        const session = await client.auth.getSession();
        if (!current()) return;
        const token = session.data?.session?.access_token;
        if (session.error || !token) throw Error("sign_in_required");
        const headers = { Authorization: `Bearer ${token}`, apikey: environment.supabaseKey, "Content-Type": "image/jpeg" };
        if (Object.values(context).some(Boolean)) headers["X-RVA-Meal-Context"] = encodeURIComponent(JSON.stringify(context));
        const response = await fetch(`${environment.edgeBaseUrl}/meal-photo-analysis`, {
          method: "POST", body: photo, signal: controller.signal, headers,
        });
        const data = await response.json();
        if (!current()) return;
        if (!response.ok && data?.error === "provider_not_configured") {
          field("status").textContent = "The photo was accepted. Meal-photo analysis is unavailable here.";
          showReview("", {}, "Enter the meal name to save an entry without nutrient values.");
        } else if (!response.ok && data?.error === "meal_not_identified") {
          field("status").textContent = "We could not identify a meal. Add a description or choose another photo.";
        } else if (!response.ok || typeof data?.label !== "string" || !data.nutrients || typeof data.nutrients !== "object" || Array.isArray(data.nutrients)) {
          throw Error("analysis_unavailable");
        } else {
          const hasEstimate = nutritionFields.some(([key]) => Number.isFinite(data.nutrients[key]));
          field("status").textContent = hasEstimate ? "Your meal estimate is ready to review." : "Review the identified meal.";
          showReview(data.label, data.nutrients, hasEstimate
            ? "Estimated values for the portion shown."
            : "No nutrient values could be estimated. Edit the meal details or save the meal as shown.");
        }
      } catch {
        if (current()) field("status").textContent = "The photo could not be analyzed. Try again or log the food manually.";
      } finally {
        if (upload === controller) {
          upload = undefined;
          lock();
        }
      }
    }

    for (const [button, input] of [["take", "camera"], ["choose", "file"]]) {
      field(button).addEventListener("click", () => field(input).click());
      field(input).addEventListener("change", () => {
        const file = field(input).files[0];
        field(input).value = "";
        if (!canUse() || upload || !file) return;
        if (!allowedImages.has(file.type) || file.size > 20 * 1024 * 1024) {
          field("status").textContent = "Choose a readable JPEG, PNG or WebP photo of up to 20 MB.";
          return;
        }
        renderPhoto(file);
        field("status").textContent = "";
        lock();
      });
    }
    field("upload").addEventListener("submit", analyze);
    for (const control of ["cancel", "discard"]) {
      field(control).addEventListener("click", () => { clear(); field("take").focus(); });
    }
    field("edit").addEventListener("click", () => {
      resetReview();
      field("status").textContent = "";
      lock();
      field("description").focus();
    });
    field("review").addEventListener("submit", (event) => {
      event.preventDefault();
      const label = field("label").value.trim();
      if (!canUse() || upload || !review || !label) return;
      onSave({ p_request_id: review.requestId, p_label: label, p_estimate: review.nutrients,
        p_meal_slot: field("slot").value });
    });
    lock();
    return { clear, lock };
  }
  window.RVAClientMealPhoto = { mount };
})();
