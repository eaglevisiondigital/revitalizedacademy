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
      <h4>Log a meal photo</h4>
      <form class="rvan-photo-upload" data-photo="upload">
        <label>Meal photo
          <input type="file" data-photo="file" accept="image/jpeg,image/png,image/webp" aria-describedby="rvan-photo-privacy" required>
        </label>
        <p class="rvan-source-state" id="rvan-photo-privacy">Choose a photo of your meal. The image is sent for analysis and the diary keeps only the details you save.</p>
        <button type="submit" data-photo="analyze" disabled>Analyze photo</button>
        <button type="button" data-photo="cancel" hidden>Cancel</button>
      </form>
      <p data-photo="status" class="rvan-source-state" role="status" aria-live="polite"></p>
      <form class="rvan-photo-review" data-photo="review" hidden>
        <p data-photo="basis" class="rvan-source-state"></p>
        <label>Meal name <input data-photo="label" type="text" maxlength="120" required></label>
        <label>Meal <select data-photo="slot">${meals.map(([slot, label]) => `<option value="${slot}">${label}</option>`).join("")}</select></label>
        <dl class="rvan-photo-estimate" data-photo="nutrients"></dl>
        <button type="submit" data-photo="save">Save meal to diary</button>
        <button type="button" data-photo="discard">Discard photo</button>
      </form>`;
    const field = (name) => root.querySelector(`[data-photo="${name}"]`);
    let upload;
    let review;

    function lock() {
      const allowed = canUse();
      field("file").disabled = !allowed || Boolean(upload);
      field("analyze").disabled = !allowed || Boolean(upload) || !field("file").files.length;
      field("cancel").hidden = !upload;
      field("cancel").disabled = !allowed;
      field("review").querySelectorAll("input,select,button").forEach(control => { control.disabled = !allowed; });
    }
    function clear() {
      upload?.abort();
      upload = undefined;
      review = undefined;
      field("file").value = "";
      field("review").reset();
      field("review").hidden = true;
      field("nutrients").replaceChildren();
      field("basis").textContent = "";
      field("status").textContent = "";
      lock();
    }
    function showReview(label, nutrients, analyzed) {
      review = { requestId: crypto.randomUUID(), nutrients };
      field("label").value = label;
      field("basis").textContent = analyzed
        ? "Review this estimate for the entire meal pictured. Values the photo could not establish are left out."
        : "Enter the meal name to save an entry without nutrient values.";
      field("nutrients").replaceChildren(...nutritionFields.flatMap(([key, name, unit]) => {
        if (typeof nutrients[key] !== "number") return [];
        const term = document.createElement("dt"), description = document.createElement("dd");
        term.textContent = name;
        description.textContent = `${nutrients[key].toLocaleString()} ${unit}`;
        return [term, description];
      }));
      field("review").hidden = false;
      field("label").focus();
    }
    async function analyze(event) {
      event.preventDefault();
      const file = field("file").files[0];
      if (!canUse() || !file || upload) return;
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
        const response = await fetch(`${environment.edgeBaseUrl}/meal-photo-analysis`, {
          method: "POST", body: photo, signal: controller.signal,
          headers: { Authorization: `Bearer ${token}`, apikey: environment.supabaseKey, "Content-Type": "image/jpeg" },
        });
        const data = await response.json();
        if (!current()) return;
        if (!response.ok && data?.error === "provider_not_configured") {
          field("status").textContent = "The photo was accepted. Meal-photo analysis is unavailable here.";
          field("file").value = "";
          showReview("", {}, false);
        } else if (!response.ok && data?.error === "meal_not_identified") {
          field("status").textContent = "No meal could be identified. Choose another photo or log the food manually.";
        } else if (!response.ok || typeof data?.label !== "string" || !data.nutrients || typeof data.nutrients !== "object") {
          throw Error("analysis_unavailable");
        } else {
          field("status").textContent = "Your meal estimate is ready to review.";
          field("file").value = "";
          showReview(data.label, data.nutrients, true);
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

    field("file").addEventListener("change", () => {
      review = undefined;
      field("review").reset();
      field("review").hidden = true;
      field("nutrients").replaceChildren();
      field("basis").textContent = "";
      field("status").textContent = "";
      lock();
    });
    field("upload").addEventListener("submit", analyze);
    for (const control of ["cancel", "discard"]) {
      field(control).addEventListener("click", () => { clear(); field("file").focus(); });
    }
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
