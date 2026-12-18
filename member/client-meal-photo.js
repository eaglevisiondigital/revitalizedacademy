(() => {
  "use strict";

  const endpoint = "/.netlify/functions/meal-photo-analysis";
  const mediaLimit = 3 * 1024 * 1024;
  const messages = {
    invalid_meal_photo: "Choose a readable JPEG, PNG or WebP photo up to 20 MB.",
    meal_photo_food_unmatched: "Some foods could not be matched. Try a clearer photo or add preparation details.",
    not_configured: "Photo and voice logging are not configured yet. Search foods or enter a food manually.",
    lookup_unavailable: "The food database could not confirm all matches. Try again or search for a food.",
    nutrition_access_required: "Please check your nutrition access and sign in again.",
    media_too_large: "Choose a smaller photo or a shorter recording.",
    unsupported_media: "Try another photo or recording. You can also search for a food.",
    analysis_rate_limited: "Please wait a minute before trying again, or search for a food.",
    meal_not_recognized: "We couldn’t identify a meal. Try a clearer photo or describe your foods and amounts again.",
  };
  const fields = [
    ["energy_kcal", "Calories (kcal)", 10000], ["protein_g", "Protein (g)", 1000],
    ["carbohydrate_g", "Carbs (g)", 1500], ["fat_g", "Fat (g)", 1000], ["fiber_g", "Fiber (g)", 500],
  ];

  async function preparePhoto(file) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file?.type) || !file.size || file.size > 20 * 1024 * 1024) {
      throw new Error("invalid_meal_photo");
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
      for (const quality of [0.8, 0.65, 0.5]) {
        const image = canvas.toDataURL("image/jpeg", quality).split(",")[1];
        if (image && image.length <= 1400000) return image;
      }
      throw new Error("media_too_large");
    } finally {
      bitmap.close();
    }
  }

  function mount({ root, client, userId, meals, available, date, tracks, beforeCapture, save, reload }) {
    root.hidden = false;
    root.innerHTML = `
      <div class="rvan-voice-controls">
        <button type="button" data-nutrition="photo">Log by photo</button>
        <button type="button" data-nutrition="record-meal">Log by voice</button>
      </div>
      <div data-nutrition="media" hidden>
        <p class="rvan-source-state">Analyze sends your photo and answers or recording to OpenAI. Include only your meal. Only confirmed entries are saved to the diary.</p>
        <div class="rvan-voice-controls" data-nutrition="photo-options" hidden>
          <button type="button" data-nutrition="choose">Choose photo</button>
          <input type="file" data-nutrition="photo-file" accept="image/jpeg,image/png,image/webp" hidden>
          <button type="button" data-nutrition="take">Take photo</button>
          <input type="file" data-nutrition="camera-file" accept="image/*" capture="environment" hidden>
        </div>
        <div class="rvan-log-form" data-nutrition="preparation-details" hidden>
          <label class="rvan-wide">Where was it prepared?
            <select data-photo="origin"><option value="unknown">Unsure</option>
              <option value="home">At home</option><option value="restaurant">At a restaurant</option></select>
          </label>
          <label class="rvan-wide">How was it cooked? Include any oil used.
            <input data-photo="preparation" maxlength="80" placeholder="Baked, grilled, fried, oil used…">
          </label>
          <label class="rvan-wide">Other notes (optional)<input data-photo="note" maxlength="100"></label>
        </div>
        <div class="rvan-voice-controls" data-nutrition="voice-options" hidden>
          <button type="button" data-nutrition="mic">Start recording</button>
          <button type="button" data-nutrition="upload-audio">Choose recording</button>
          <input type="file" data-nutrition="audio-file" accept="audio/webm,audio/mp4,audio/ogg,audio/wav,audio/mpeg,.m4a" hidden>
        </div>
        <button type="button" data-nutrition="analyze" disabled>Analyze meal</button>
      </div>
      <p class="rvan-source-state" data-nutrition="capture-status" role="status"></p>
      <form class="rvan-log-form" data-nutrition="meal-review" hidden>
        <h4 class="rvan-wide">Review the estimate</h4>
        <label class="rvan-wide">Meal name (saved with each food)<input data-photo="label" maxlength="120" required></label>
        <label class="rvan-wide">Meal<select name="slot" data-photo="slot"></select></label>
        <div class="rvan-wide" data-nutrition="proposals"></div>
        <h5 class="rvan-wide">Meal totals</h5>
        <dl data-photo="totals" class="rvan-wide rvan-photo-estimate" aria-live="polite"></dl>
        <button type="submit">Add meal to diary</button>
      </form>
      <div class="rvan-voice-controls" data-nutrition="dismiss" hidden>
        <button type="button" data-nutrition="cancel-capture">Cancel</button>
      </div>`;
    const el = key => root.querySelector(`[data-nutrition="${key}"]`);
    const photo = key => root.querySelector(`[data-photo="${key}"]`);
    const review = el("meal-review"), confirm = review.querySelector('[type="submit"]');
    const slot = review.elements.namedItem("slot");
    meals.forEach(([value, label]) => slot.add(new Option(label, value)));
    const status = message => { el("capture-status").textContent = message; };
    const showError = error => status(messages[error.message] || "Meal analysis is unavailable. Try again or search for a food.");
    let session, method, media, recorder, timer, pending, mealNote, originalLabel;
    let recordingId = 0;
    const current = token => token === session && !token.signal.aborted && available();

    function stopRecording() {
      clearTimeout(timer);
      if (recorder) {
        if (recorder.state !== "inactive") recorder.stop();
        recorder.stream.getTracks().forEach(track => track.stop());
        recorder = null;
      }
      el("mic").textContent = "Start recording";
      el("mic").disabled = el("upload-audio").disabled = false;
    }

    function clear() {
      session?.abort();
      session = undefined;
      recordingId++;
      stopRecording();
      media = pending = null;
      review.reset();
      photo("totals").replaceChildren();
      photo("label").disabled = false;
      photo("label").setCustomValidity("");
      photo("origin").value = "unknown";
      photo("preparation").value = photo("note").value = mealNote = originalLabel = "";
      el("choose").disabled = el("take").disabled = false;
      el("media").hidden = el("dismiss").hidden = review.hidden = true;
      el("proposals").replaceChildren();
      root.querySelectorAll('input[type="file"]').forEach(input => { input.value = ""; });
      el("photo").disabled = el("record-meal").disabled = slot.disabled = confirm.disabled = false;
      el("analyze").disabled = true;
      confirm.textContent = "Add meal to diary";
      slot.selectedIndex = 0;
      status("");
    }

    async function send(token, body) {
      const { data, error } = await client.auth.getSession();
      const auth = data?.session;
      if (error || !auth?.access_token || (userId && auth.user?.id !== userId)) throw new Error("nutrition_access_required");
      if (!current(token)) throw new Error("Cancelled");
      const audio = body instanceof Blob;
      const timeout = setTimeout(() => {
        if (current(token)) {
          clear();
          status("Analysis timed out. Try again or search for a food.");
        }
      }, 30000);
      try {
        const response = await fetch(endpoint, {
          method: "POST", headers: { Authorization: "Bearer " + auth.access_token,
            "Content-Type": audio ? body.type : "application/json" },
          body: audio ? body : JSON.stringify(body), signal: token.signal, cache: "no-store", redirect: "error",
        });
        const result = await response.json();
        if (!response.ok) {
          const code = { 401: "nutrition_access_required", 403: "nutrition_access_required",
            413: "media_too_large", 415: "unsupported_media", 422: "meal_not_recognized", 429: "analysis_rate_limited" };
          throw new Error(Object.hasOwn(messages, result.error) ? result.error : code[response.status]);
        }
        return result;
      } finally { clearTimeout(timeout); }
    }

    async function open(kind) {
      if (!available()) return;
      clear();
      beforeCapture();
      method = kind;
      const token = session = new AbortController();
      el("dismiss").hidden = false;
      el("photo").disabled = el("record-meal").disabled = true;
      status("Checking meal analysis…");
      try {
        if (!(await send(token, { action: "availability" })).available) throw new Error("not_configured");
        if (!current(token)) return;
        el("photo-options").hidden = el("preparation-details").hidden = kind !== "Photo";
        el("voice-options").hidden = kind !== "Voice";
        el("media").hidden = false;
        el("mic").hidden = !(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
        status(kind === "Photo" ? "Take a photo or choose one from your device." :
          el("mic").hidden ? "Microphone unavailable. Choose a recording or search for a food." :
          "Describe the foods and amounts in up to 60 seconds.");
        el(kind === "Photo" ? "choose" : el("mic").hidden ? "upload-audio" : "mic").focus();
      } catch (error) {
        if (current(token)) { clear(); showError(error); }
      }
    }

    function selectMedia(blob) {
      media = null;
      el("analyze").disabled = true;
      if (!blob?.size) return status(messages.unsupported_media);
      if (blob.size > mediaLimit) return status(messages.media_too_large);
      media = blob;
      el("analyze").disabled = false;
      status(method === "Photo" ? "Photo ready to analyze." : "Recording ready to analyze.");
    }
    for (const [button, file] of [["choose", "photo-file"], ["take", "camera-file"], ["upload-audio", "audio-file"]]) {
      el(button).addEventListener("click", () => el(file).click());
      el(file).addEventListener("change", async event => {
        const input = event.target, selected = input.files[0], token = session;
        input.value = "";
        if (!token || !current(token)) return;
        media = null;
        el("analyze").disabled = true;
        el("choose").disabled = el("take").disabled = true;
        status("Preparing meal…");
        try {
          if (method === "Photo") {
            const image = await preparePhoto(selected);
            if (current(token)) {
              media = image;
              el("analyze").disabled = false;
              status("Photo ready to analyze.");
            }
            return;
          }
          if (!selected) throw new Error("unsupported_media");
          recordingId++;
          const alias = { "audio/x-m4a": "audio/mp4", "audio/x-wav": "audio/wav" };
          selectMedia(selected.slice(0, selected.size, alias[selected.type] || selected.type));
        } catch (error) {
          if (current(token)) status(messages[error.message] ||
            (method === "Photo" ? messages.invalid_meal_photo : messages.unsupported_media));
        } finally {
          if (current(token)) el("choose").disabled = el("take").disabled = false;
        }
      });
    }

    el("mic").addEventListener("click", async () => {
      if (recorder) { stopRecording(); return; }
      const token = session;
      if (!token || !current(token)) return;
      const id = ++recordingId;
      let stream;
      media = null;
      el("mic").disabled = el("upload-audio").disabled = el("analyze").disabled = true;
      status("Opening microphone…");
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!current(token) || id !== recordingId) { stream.getTracks().forEach(track => track.stop()); return; }
        const mimeType = ["audio/webm", "audio/mp4", "audio/ogg"].find(type => MediaRecorder.isTypeSupported(type));
        if (!mimeType) throw new Error("unsupported_media");
        const recording = recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 64000 });
        const chunks = [];
        recording.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
        recording.onstop = () => {
          if (recorder === recording) stopRecording();
          if (!current(token) || id !== recordingId) return;
          selectMedia(new Blob(chunks, { type: mimeType }));
        };
        recording.onerror = () => {
          recording.onstop = null;
          if (recorder === recording) stopRecording();
          if (current(token) && id === recordingId) status(messages.unsupported_media);
        };
        recording.start();
        el("mic").disabled = false;
        el("mic").textContent = "Stop recording";
        timer = setTimeout(stopRecording, 60000);
        status("Recording… Stop when you’re finished.");
      } catch {
        stream?.getTracks().forEach(track => track.stop());
        if (current(token)) {
          stopRecording();
          status("Microphone unavailable. Check your permissions, choose a recording or search for a food.");
        }
      }
    });

    el("photo").addEventListener("click", () => open("Photo"));
    el("record-meal").addEventListener("click", () => open("Voice"));
    el("cancel-capture").addEventListener("click", () => {
      const retrying = Boolean(pending);
      const trigger = el(method === "Photo" ? "photo" : "record-meal");
      clear();
      if (retrying) void reload();
      else trigger.focus();
    });
    el("analyze").addEventListener("click", async () => {
      const token = session;
      if (!token || !current(token) || !media || el("media").hidden) return;
      el("media").hidden = true;
      status("Analyzing your meal…");
      try {
        const result = await send(token, method === "Photo" ? {
          image: media, origin: photo("origin").value,
          preparation: photo("preparation").value, note: photo("note").value,
        } : media);
        if (!current(token)) return;
        const { foods } = result;
        if (!foods?.length) throw new Error("meal_not_recognized");
        // The snapshot already carries the method and the source for each food.
        mealNote = (result.note || "").replace(/^(?:Photo estimate · |Voice$)/, "");
        photo("label").value = originalLabel = result.label || foods[0].name;
        el("proposals").replaceChildren(...foods.map(proposal));
        media = null;
        review.hidden = false;
        totals();
        const warning = foods.some(food => food.incomplete) ? "Food lookup unavailable for some items. " :
          foods.every(food => food.source === "estimate") ? "No matching foods found. These are Photo estimates. " : "";
        status(warning + `Review estimated portions for ${date()}. Edit foods and values before saving.`);
        slot.focus();
      } catch (error) {
        if (current(token)) { el("media").hidden = false; showError(error); }
      }
    });

    function totals() {
      photo("label").setCustomValidity(photo("label").value.trim() ? "" : "Enter a meal name.");
      const rows = [...el("proposals").children].map(row => row.portion());
      const parts = [];
      for (const [key, label] of fields) {
        if (!tracks(key)) continue;
        const title = document.createElement("dt"), amount = document.createElement("dd");
        title.textContent = label.split(" (")[0];
        const values = rows.map(row => row[key]).filter(Number.isFinite);
        const total = values.reduce((sum, n) => sum + n, 0);
        const unit = key === "energy_kcal" ? " kcal" : " g";
        amount.textContent = values.length === rows.length ?
          total.toLocaleString(undefined, { maximumFractionDigits: 2 }) + unit :
          values.length ? "Incomplete" : "No data";
        parts.push(title, amount);
      }
      photo("totals").replaceChildren(...parts);
    }
    review.addEventListener("input", totals);

    function proposal(food, index) {
      const row = document.createElement("fieldset");
      row.className = "rvan-manual-nutrients";
      row.innerHTML = `
        <legend>Food ${index + 1}</legend>
        <label class="rvan-wide">Food name<input name="name" maxlength="120" required></label>
        <label>Amount (g)<input name="grams" type="number" min="1" max="10000" step="1" inputmode="numeric" required></label>
        <small class="rvan-wide"></small>
        <strong class="rvan-wide">Nutrition per 100 g</strong>
        ${fields.filter(([key]) => tracks(key)).map(([key, label, max]) => `
          <label>${label}<input name="${key}" type="number" inputmode="decimal" min="0" max="${max}" step="any"></label>`).join("")}
        <output class="rvan-wide"></output>
        <button type="button">Remove food</button>`;
      const input = key => row.elements.namedItem(key);
      const source = food.source === "usda" ? "USDA FoodData Central #" + food.fdc_id :
        food.source === "rva" ? "RVA food catalog" : food.incomplete ? "Photo estimate (lookup unavailable)" : "Photo estimate";
      row.querySelector("small").textContent = source;
      input("name").value = food.name;
      input("grams").value = food.grams;
      const profile = Object.fromEntries(Object.entries(food.nutrition)
        .filter(([key, n]) => tracks(key) && Number.isFinite(n) && n >= 0));
      for (const [key] of fields) {
        if (input(key)) input(key).value = profile[key] ?? "";
      }

      function values() {
        const nutrients = { ...profile };
        for (const [key] of fields) {
          const field = input(key);
          if (field?.value) nutrients[key] = field.valueAsNumber;
          else delete nutrients[key];
        }
        return nutrients;
      }
      function summarize() {
        const nutrition = values();
        input("name").setCustomValidity(input("name").value.trim() ? "" : "Enter a food name.");
        input("grams").setCustomValidity(Object.keys(nutrition).length ? "" : "Enter at least one nutrient.");
        const parts = fields.filter(([key]) => Number.isFinite(nutrition[key])).map(([key, label]) =>
          label + " " + (nutrition[key] * input("grams").valueAsNumber / 100).toLocaleString(undefined, { maximumFractionDigits: 2 }));
        row.querySelector("output").textContent = input("grams").validity.valid ?
          "For this portion · " + parts.join(" · ") : "Check the amount and nutrition.";
      }
      row.portion = () => {
        const scale = input("grams").valueAsNumber / 100;
        return Object.fromEntries(Object.entries(values()).map(([key, n]) => [key, n * scale]));
      };
      row.addEventListener("input", summarize);
      summarize();
      row.querySelector("button").addEventListener("click", () => {
        row.remove();
        if (!el("proposals").childElementCount) clear();
        else totals();
      });
      row.snapshot = () => {
        const nutrients = values();
        const label = photo("label").value.trim();
        const edited = input("name").value.trim() !== food.name || input("grams").valueAsNumber !== food.grams ||
          label !== originalLabel ||
          fields.some(([key]) => nutrients[key] !== profile[key]);
        return {
          p_request_id: crypto.randomUUID(), p_log_date: date(), p_meal_slot: slot.value,
          p_label: input("name").value.trim(), p_basis: "100g", p_quantity: input("grams").valueAsNumber / 100,
          p_nutrients: nutrients, p_note: [method, source, edited && "edited", label, mealNote]
            .filter(Boolean).join(" · ").slice(0, 240),
        };
      };
      return row;
    }

    review.addEventListener("submit", async event => {
      event.preventDefault();
      if (review.hidden || confirm.disabled || !available() || !review.checkValidity()) return;
      const token = session;
      if (!pending) {
        pending = [...el("proposals").children].map(row => row.snapshot());
        photo("label").disabled = slot.disabled = true;
        for (const row of el("proposals").children) row.disabled = true;
      }
      confirm.disabled = true;
      status("Saving meal…");
      try {
        await save(pending);
      } catch {
        if (!current(token)) return;
        status("Some entries may have saved. Retry to confirm the remaining foods, or cancel to refresh your diary.");
        confirm.disabled = false;
        confirm.textContent = "Retry save";
      }
    });

    return { clear };
  }

  window.RVAClientMealPhoto = { mount };
})();
