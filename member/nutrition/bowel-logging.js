(() => {
  "use strict";

  const types = [
    "Separate hard lumps", "Lumpy sausage", "Sausage with cracks",
    "Smooth, soft sausage", "Soft, clear-cut blobs", "Mushy, ragged pieces",
    "Watery, no solids",
  ];

  function mount({ root, rpc, date, dateKey, navigate, active, available, setWriting, resumeDay }) {
    root.innerHTML = `
      <div class="rvan-heading">
        <strong>Bowel movements</strong>
        <div data-bowel="actions" hidden>
          <button type="button" data-bowel="now">+ Log now</button>
          <button type="button" data-bowel="details" aria-controls="bowel-form">Add details</button>
        </div>
      </div>
      <small data-bowel="counts"></small>
      <form class="rvan-log-form" id="bowel-form" autocomplete="off" hidden>
        <label>Date<input data-bowel="date" type="date" max="9999-12-31" required></label>
        <label>Time<input data-bowel="time" type="time" required></label>
        <label class="rvan-wide">Bristol stool type (optional)
          <select data-bowel="type"><option value="">No type selected</option></select>
        </label>
        <label class="rvan-wide">Note (optional)
          <textarea data-bowel="note" rows="2" maxlength="1000"></textarea>
        </label>
        <div class="rvan-wide">
          <button type="submit" data-bowel="save">Save entry</button>
          <button type="button" data-bowel="cancel">Cancel</button>
        </div>
      </form>
      <p data-bowel="status" role="status"></p>
      <button type="button" data-bowel="retry" hidden>Refresh entries</button>
      <div data-bowel="list"></div>
      <small>Your assigned coach can see these entries.</small>`;
    const el = key => root.querySelector(`[data-bowel="${key}"]`);
    const form = root.querySelector("form");
    types.forEach((label, index) => {
      el("type").add(new Option(`${index + 1} · ${label}`, String(index + 1)));
    });
    let request = 0, ready = false, editingId = null;

    function closeForm() {
      editingId = null;
      form.reset();
      form.hidden = true;
      el("actions").hidden = !ready;
      el("list").hidden = false;
    }
    function clear() {
      request++;
      ready = false;
      root.hidden = true;
      closeForm();
      el("list").replaceChildren();
      el("counts").textContent = "";
      el("status").textContent = "";
      el("retry").hidden = true;
    }
    function unavailable(message) {
      clear();
      root.hidden = false;
      el("status").textContent = message;
      el("retry").hidden = false;
    }
    function openForm(item) {
      if (!available() || !ready) return;
      editingId = item?.id ?? null;
      el("status").textContent = "";
      el("actions").hidden = true;
      el("list").hidden = true;
      el("date").value = date();
      el("time").value = (item?.log_time ?? new Date().toTimeString()).slice(0, 5);
      el("type").value = item?.bristol_type ?? "";
      el("note").value = item?.note ?? "";
      el("save").textContent = item ? "Save changes" : "Save entry";
      form.hidden = false;
      el("date").focus();
    }

    function askToDelete(actions, button, item, time, token) {
      const controls = [...actions.children];
      const prompt = document.createElement("span");
      prompt.textContent = `Delete the bowel movement at ${time} on ${item.log_date}?`;
      prompt.setAttribute("role", "alert");
      const cancel = document.createElement("button");
      const remove = document.createElement("button");
      cancel.type = remove.type = "button";
      cancel.dataset.bowel = "keep";
      remove.dataset.bowel = "remove";
      cancel.textContent = "Cancel";
      remove.textContent = "Delete entry";
      function dismiss() {
        actions.replaceChildren(...controls);
        button.focus();
      }
      cancel.addEventListener("click", dismiss);
      for (const control of [cancel, remove]) {
        control.addEventListener("keydown", event => {
          if (event.key === "Escape") {
            event.preventDefault();
            dismiss();
          }
        });
      }
      remove.addEventListener("click", () => {
        if (!remove.isConnected || token !== request || !available() ||
            !form.hidden || item.log_date !== date()) return;
        remove.disabled = cancel.disabled = true;
        void write("delete_my_bowel_entry", { p_id: item.id }, "Entry deleted.");
      });
      actions.replaceChildren(prompt, cancel, remove);
      cancel.focus();
    }

    function entry(item, token) {
      const row = document.createElement("article");
      row.className = "rvan-diary-item";
      const details = document.createElement("div");
      const title = document.createElement("strong");
      const time = item.log_time.slice(0, 5);
      title.textContent = item.bristol_type == null ? time : `${time} · Bristol type ${item.bristol_type}`;
      details.append(title);
      if (item.note) {
        const note = document.createElement("span");
        note.textContent = item.note;
        details.append(note);
      }
      const actions = document.createElement("div");
      for (const label of ["Edit", "Delete"]) {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.bowel = label.toLowerCase();
        button.textContent = label;
        button.setAttribute("aria-label", `${label} bowel movement at ${time}`);
        button.addEventListener("click", () => {
          if (token !== request || !available() || !form.hidden) return;
          if (label === "Edit") openForm(item);
          else askToDelete(actions, button, item, time, token);
        });
        actions.append(button);
      }
      row.append(details, actions);
      return row;
    }

    async function refresh(message = "") {
      clear();
      root.hidden = false;
      el("status").textContent = message || "Loading entries…";
      const token = request, day = date();
      try {
        const data = await rpc("get_my_bowel_day", { p_date: day });
        if (token !== request || !active()) return;
        if (!Array.isArray(data?.items) || !Number.isInteger(data.count_7) || !Number.isInteger(data.count_30) ||
            data.items.some(item => !item.id || item.log_date !== day || !item.log_time)) throw Error();
        const label = new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });
        const count = data.items.length;
        const separator = document.createElement("span");
        separator.className = "rvan-separator";
        separator.textContent = " · ";
        const totals = document.createElement("span");
        totals.textContent = `${data.count_7} in 7 days · ${data.count_30} in 30 days`;
        el("counts").replaceChildren(`${label} · ${count} ${count === 1 ? "entry" : "entries"}`, separator, totals);
        el("list").replaceChildren(...data.items.map(item => entry(item, token)));
        el("status").textContent = message;
        el("actions").hidden = false;
        ready = true;
      } catch {
        if (token === request && active()) unavailable(`${message} Entries could not be loaded.`.trim());
      }
    }

    async function write(name, params, message) {
      if (!ready || !available()) return;
      setWriting(true);
      el("status").textContent = "Saving…";
      try {
        if (!await rpc(name, params)) throw Error();
      } catch {
        // A lost response can follow a committed insert. Read back before allowing another.
        if (active()) unavailable("Change unconfirmed. Refresh entries to check before trying again.");
        return;
      } finally {
        setWriting(false);
      }
      if (!active()) return;
      if (params.p_date && params.p_date !== date()) navigate(params.p_date, message);
      else {
        closeForm();
        if (!resumeDay?.(message)) void refresh(message);
      }
    }

    el("now").addEventListener("click", () => {
      const now = new Date();
      void write("save_my_bowel_entry", {
        p_id: null, p_date: dateKey(now), p_time: now.toTimeString().slice(0, 5), p_bristol_type: null, p_note: null,
      }, "Entry saved.");
    });
    el("details").addEventListener("click", () => openForm());
    el("cancel").addEventListener("click", () => {
      closeForm();
      if (!resumeDay?.()) el("details").focus();
    });
    el("retry").addEventListener("click", () => { if (available()) void refresh(); });
    form.addEventListener("submit", event => {
      event.preventDefault();
      if (form.hidden || !form.checkValidity()) return;
      void write("save_my_bowel_entry", {
        p_id: editingId, p_date: el("date").value, p_time: el("time").value,
        p_bristol_type: Number(el("type").value) || null, p_note: el("note").value.trim() || null,
      }, editingId ? "Entry updated." : "Entry saved.");
    });
    return { clear, refresh, editing: () => !form.hidden };
  }

  window.RVABowelLogging = { mount };
})();
