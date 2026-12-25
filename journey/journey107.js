(() => {
  "use strict";

  const FUNCTION_URL = (window.RVA_ENV.edgeBaseUrl + "/journey-link");
  const API_KEY = window.RVA_ENV.supabaseKey;
  const token = new URLSearchParams(window.location.search).get("token") || "";

  const loading = document.getElementById("cj-loading");
  const content = document.getElementById("cj-content");
  const errorPanel = document.getElementById("cj-error");
  const errorCopy = document.getElementById("cj-error-copy");
  let loadId = 0;

  // The Journey response contains only the reviewed Driver choices. A missing
  // field or a different response shape must never open a legacy document.
  const reportSection = document.getElementById("cj-report-section");
  const drivers = reportSection?.querySelector("#drivers");
  const toggle = reportSection?.querySelector("#toggle-all");
  const printButton = reportSection?.querySelector("#print");
  const names = [
    "Cellular Hydration", "Systemic Detoxification", "Electrobiology Regulation",
    "The Living Diet", "Functional Training", "Holistic Recovery", "G.I. Renovation",
    "Hormonal Balancing", "Neural Repatterning", "Momentum Regimens",
    "Mentality Realignment", "Wise Budgeting"
  ];

  function validStep(step) {
    if (typeof step !== "string" || !step || step !== step.trim() || step.length > 600) return false;
    const text = step.normalize("NFKC");
    if (/[<>\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(text) || /(?:https?:\/\/|www\.|data:|javascript:|\]\()/i.test(text)) return false;
    if (/(?:^|\s)(?:\(?\d{1,2}[.)]|[-*•])\s/.test(text)) return false;
    return !/\b(?:days?[\s\u2010-\u2015-]*\d+|(?:40|forty)[\s\u2010-\u2015-]*days?|build the base|continue and review|daily tracker|revitalization plan|founder.only review notes|source answers)\b/i.test(text.replace(/\s+/g, " "));
  }

  function validDriver(row, index) {
    if (!row || row.driver !== names[index] || Object.keys(row).length !== 2) return false;
    const steps = row.steps;
    if (!Array.isArray(steps) || steps.length < 1 || steps.length > 3 || !steps.every(validStep)) return false;
    const choices = steps.map(step => step.normalize("NFKC").toLowerCase().replace(/\s+/g, " "));
    return new Set(choices).size === steps.length;
  }

  const icons = [
    ['water','M12 2C10 6 4.5 11.4 4.5 15a7.5 7.5 0 0 0 15 0C19.5 11.4 14 6 12 2ZM8 15a4 4 0 0 0 3.6 4'],
    ['leaf','M5 18C0 9 10 5 21 3c-1 9-2 19-13 17M3 22 16 9M10 15l-.3-5M12 13l5 .4'],
    ['light','M7.5 12a4.5 4.5 0 1 0 9 0 4.5 4.5 0 1 0-9 0M12 1v3m0 16v3M1 12h3m16 0h3M4.2 4.2l2.2 2.2m11.2 11.2 2.2 2.2M4.2 19.8l2.2-2.2M17.6 6.4l2.2-2.2'],
    ['body','M12 8c-10-6-12 7-5 13 1.7 1.4 3.4.2 5 .2s3.3 1.2 5-.2c7-6 5-19-5-13ZM12 8c0-3-1.4-5-3-6M13 6q0-4 6-4-1 4-6 4'],
    ['leaf','M12.5 4a2 2 0 1 1 4 0 2 2 0 1 1-4 0M4 11l4-3h5l3 4h5M13 8l-3 6 5 3v5M10 14l-3 5H2'],
    ['rest','M20 16A9 9 0 0 1 8 3a9.5 9.5 0 1 0 12 13ZM17 2l1 3 3 1-3 1-1 3-1-3-3-1 3-1Z'],
    ['body','M10 2v6c0 1.5 2 2 3 1 9-9 13 12 1 12-5 0-6-3-9 1M7 2v7c0 4-3 4-4 6-1 2-1 4-1 6M18 12q1 5-4 5'],
    ['water','M12 3v18M6 21h12M2 7l10-2 10 2M5 7 1 15q4 5 8 0ZM19 7l-4 8q4 5 8 0ZM1 15h8m6 0h8'],
    ['rest','M12 5C10 0 4 3 5 7c-4 0-4 6-1 7-2 4 2 6 4 5 0 4 4 3 4 0V5c2-5 8-2 7 2 4 0 4 6 1 7 2 4-2 6-4 5 0 4-4 3-4 0M5 7l2 2M19 7l-2 2M12 13l-4-1M12 16l4-2'],
    ['light','M3 10a9 9 0 0 1 16-4l2 3M21 4v5h-5M21 14a9 9 0 0 1-16 4l-2-3M3 20v-5h5M9 12l2 2 4-4'],
    ['leaf','M3 18h18M6 21h12M6 15a6 6 0 0 1 12 0M12 3v3M3 7l2 2M21 7l-2 2M1 14h2M21 14h2'],
    ['light','M4 7l14-4v4M4 7h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2ZM21 11h-5a2.5 2.5 0 0 0 0 5h5M16 13.5h.2']
  ];

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }

  function symbol(path) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const shape = document.createElementNS(svg.namespaceURI, 'path');
    shape.setAttribute('d', path);
    svg.append(shape);
    return svg;
  }

  function expand(button, open) {
    button.setAttribute('aria-expanded', String(open));
    document.getElementById(button.getAttribute('aria-controls')).hidden = !open;
  }

  function allOpen() {
    return !drivers.querySelector('[aria-expanded="false"]');
  }

  function syncToggle() {
    const open = allOpen();
    toggle.querySelector('span').textContent = open ? 'Collapse all' : 'Expand all';
    toggle.querySelector('path').setAttribute('d', open ? 'M6 3l6 6 6-6M6 21l6-6 6 6' : 'M6 9l6-6 6 6M6 15l6 6 6-6');
  }

  function createCard({driver, steps}, index) {
    const article = el('article', 'driver');
    const [tone, path] = icons[index];
    article.dataset.tone = tone;
    const title = el('h3');
    const button = el('button');
    button.type = 'button';
    const list = el('ol');
    list.id = 'steps-' + (index + 1);
    list.setAttribute('role', 'list');
    for (const step of steps) list.append(el('li', '', step));
    button.setAttribute('aria-controls', list.id);
    button.setAttribute('aria-expanded', 'true');
    const emblem = el('span', 'emblem');
    emblem.append(symbol(path));
    const name = el('span', 'name');
    name.append(el('span','number','Driver ' + String(index + 1).padStart(2,'0')), el('span','driver-name',driver));
    const chevron = el('span','chevron');
    chevron.append(symbol('M6 9l6 6 6-6'));
    button.append(emblem,name,chevron);
    title.append(button);
    article.append(title,list);
    button.addEventListener('click', () => {
      expand(button, list.hidden);
      syncToggle();
    });
    return article;
  }

  function clearReport() {
    reportSection?.classList.add("hidden");
    drivers?.replaceChildren();
  }

  function renderReport(report) {
    clearReport();
    if (!drivers || !toggle || !printButton || report?.available !== true ||
        Object.keys(report).length !== 2 || !Array.isArray(report.drivers) ||
        report.drivers.length !== names.length || !report.drivers.every(validDriver)) return;
    drivers.replaceChildren(...report.drivers.map(createCard));
    syncToggle();
    reportSection.classList.remove("hidden");
  }

  toggle?.addEventListener("click", () => {
    const open = !allOpen();
    drivers.querySelectorAll("h3 button").forEach(button => expand(button, open));
    syncToggle();
  });
  printButton?.addEventListener("click", () => window.print());

  function showError(message) {
    clearReport();
    loading.classList.add("hidden");
    content.classList.add("hidden");
    errorPanel.classList.remove("hidden");
    errorCopy.textContent = message || "The link may have expired. Please contact ReVitalized Academy for a new one.";
  }

  function actionLink(url, label, primary = true) {
    const a = document.createElement("a");
    a.href = url;
    a.className = "cj107-action" + (primary ? " primary" : "");
    a.textContent = label;
    return a;
  }

  function renderSteps(steps, currentKey) {
    const list = document.getElementById("cj-steps");
    list.replaceChildren();

    steps.forEach((step) => {
      const row = document.createElement("div");
      const current = step.status === "in_progress";
      row.className = "cj107-step " + step.status + (current ? " current" : "");

      const number = document.createElement("b");
      number.textContent = step.status === "completed" ? "✓" : String(step.step_order).padStart(2, "0");
      const name = document.createElement("strong");
      name.textContent = step.name;
      const status = document.createElement("span");
      status.textContent = current ? "Current" : step.status.replaceAll("_", " ");

      row.append(number, name, status);
      list.append(row);
    });
  }

  function renderAction(data) {
    const area = document.getElementById("cj-action-area");
    const note = document.getElementById("cj-action-note");
    area.replaceChildren();

    const action = data.action || {};
    note.textContent = action.note || "This is the current next step in your ReVitalized journey.";

    if (action.type === "link" && action.url) {
      area.append(actionLink(action.url, action.label || "Continue"));
      return;
    }

    if (action.type === "schedule_request") {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "cj107-action primary";
      button.textContent = action.label || "Request Appointment";
      button.addEventListener("click", () => {
        document.getElementById("cj-schedule-section").classList.remove("hidden");
        document.getElementById("cj-schedule-title").textContent = action.label || "Request your preferred times.";
        document.getElementById("cj-schedule-section").scrollIntoView({ behavior: "smooth", block: "start" });
      });
      area.append(button);
      return;
    }

    if (action.type === "scheduled" && data.appointment) {
      const box = document.createElement("div");
      box.className = "cj107-scheduled";
      const when = data.appointment.scheduled_start
        ? new Date(data.appointment.scheduled_start).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })
        : "Time being confirmed";
      box.textContent = (action.label || "Appointment scheduled") + " · " + when;
      area.append(box);

      if (data.appointment.location_url) {
        area.append(actionLink(data.appointment.location_url, "Open Appointment Link", false));
      }
      return;
    }

    if (action.type === "enrollment") {
      if (action.agreement_url && action.agreement_status !== "signed") {
        area.append(actionLink(action.agreement_url, "Review & Sign Agreement", true));
      }
      const checkout = window.RVA_PAYMENT_URL(action.payment_url);
      if (checkout && action.payment_status !== "paid") {
        area.append(actionLink(checkout, "Complete Payment", true));
      }
      return;
    }

    const waiting = document.createElement("div");
    waiting.className = "cj107-scheduled";
    waiting.textContent = action.label || "ReVitalized is preparing your next step.";
    area.append(waiting);
  }

  function render(data) {
    document.getElementById("cj-name").textContent = data.first_name || "there";
    document.getElementById("cj-journey-name").textContent = data.journey_name || "ReVitalized Journey";
    document.getElementById("cj-percent").textContent = Number(data.progress_percent || 0) + "%";
    document.getElementById("cj-bar").style.width = Math.max(0, Math.min(100, Number(data.progress_percent || 0))) + "%";
    document.getElementById("cj-step-name").textContent = data.current_step_name || "Journey complete";

    renderAction(data);
    renderSteps(data.steps || [], data.current_step_key);

    const memberSection = document.getElementById("cj-member-section");
    const memberAction = document.getElementById("cj-member-action");
    if (data.member_access?.activation_url) {
      memberSection.classList.remove("hidden");
      document.getElementById("cj-member-title").textContent = "Your ReVitalized member account is ready.";
      document.getElementById("cj-member-copy").textContent = "Create your secure login to access your Member Dashboard and continue from one place.";
      memberAction.textContent = "Activate Your Member Account";
      memberAction.href = data.member_access.activation_url;
    } else if (data.member_access?.dashboard_url) {
      memberSection.classList.remove("hidden");
      document.getElementById("cj-member-title").textContent = "Your Member Dashboard is active.";
      document.getElementById("cj-member-copy").textContent = "Your ReVitalized membership, journey and program access are now connected to your member login.";
      memberAction.textContent = "Open Member Dashboard";
      memberAction.href = data.member_access.dashboard_url;
    } else {
      memberSection.classList.add("hidden");
    }

    renderReport(data.report);

    loading.classList.add("hidden");
    errorPanel.classList.add("hidden");
    content.classList.remove("hidden");
  }

  async function load() {
    const current = ++loadId;
    clearReport();
    if (!/^[a-f0-9]{64}$/i.test(token)) {
      showError("This journey link is incomplete or invalid.");
      return;
    }

    try {
      const response = await fetch(FUNCTION_URL + "?token=" + encodeURIComponent(token), {
        headers: { apikey: API_KEY },
        cache: "no-store",
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer"
      });
      const data = await response.json();
      if (current !== loadId) return;
      if (!response.ok || data?.ok === false) {
        showError();
        return;
      }
      render(data);
    } catch {
      if (current === loadId) showError("We could not open your journey right now. Please try again in a moment.");
    }
  }

  document.getElementById("cj-schedule-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const status = document.getElementById("cj-schedule-status");
    const timeZone = document.getElementById("cj-time-zone").value;
    const times = document.getElementById("cj-times").value.trim();
    const notes = document.getElementById("cj-notes").value.trim();

    status.textContent = "Sending your request...";
    status.className = "cj107-status";

    try {
      const response = await fetch(FUNCTION_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: API_KEY
        },
        body: JSON.stringify({
          action: "request_appointment",
          token,
          time_zone: timeZone,
          preferred_times: times ? [times] : [],
          notes
        })
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to send scheduling request.");

      status.textContent = "Your request was sent. The ReVitalized team will confirm the appointment with you.";
      status.className = "cj107-status success";
      event.target.querySelector("button[type=submit]").disabled = true;
    } catch (error) {
      status.textContent = error.message;
      status.className = "cj107-status error";
    }
  });

  window.addEventListener("pagehide", () => {
    ++loadId;
    clearReport();
    content.classList.add("hidden");
    loading.classList.remove("hidden");
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) load();
  });
  load();
})();