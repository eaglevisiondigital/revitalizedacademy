(() => {
  "use strict";

  const portal = window.RA_PORTAL;
  const el = id => document.getElementById(id);
  const panel = el("advocate-lead-activity");
  if (!portal || !panel) return;

  const periodForm = el("advocate-period-form");
  const competitionForm = el("advocate-competition-form");
  const status = el("advocate-report-status");
  const board = el("advocate-leaderboard");
  const groups = el("advocate-leads");
  const zone = "America/Chicago";
  const calendar = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit"
  });
  const leadDate = new Intl.DateTimeFormat("en-US", {
    timeZone: zone, month: "short", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit"
  });
  const source = { tracked_link: "Tracked link", office: "Health Advocate Office" };
  const metricLabels = {
    all: "All new leads",
    tracked_link: "Tracked-link leads",
    office: "Office-created leads"
  };
  let generation = 0;
  let selectedPeriod = null;
  let reportRequested = false;

  function dayKey(value) {
    const parts = Object.fromEntries(calendar.formatToParts(new Date(value)).map(part => [part.type, part.value]));
    return parts.year + "-" + parts.month + "-" + parts.day;
  }

  function shiftDay(day, offset) {
    const date = new Date(day + "T00:00:00Z");
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
  }

  function dates(mode) {
    const end = dayKey(Date.now());
    if (mode === "custom") return { start: el("advocate-start").value, end: el("advocate-end").value };
    if (mode === "month") return { start: end.slice(0, 8) + "01", end };
    if (mode === "week") {
      const weekday = new Date(end + "T00:00:00Z").getUTCDay();
      return { start: shiftDay(end, -((weekday + 6) % 7)), end };
    }
    return { start: end, end };
  }

  async function getRows(range, isCurrent) {
    const result = [];
    let previous;
    while (isCurrent()) {
      const { data, error } = await portal.authClient.rpc("staff_advocate_lead_page", {
        p_start: range.start,
        p_end: range.end,
        p_before_at: previous?.brought_in_at || null,
        p_before_id: previous?.contact_id || null
      });
      if (error) throw error;
      result.push(...data);
      if (data.length < 250) break;
      previous = data.at(-1);
    }
    return result;
  }

  function render(periodRows, recentRows, today, yesterday, period) {
    const advocates = new Map();
    const get = lead => {
      if (!advocates.has(lead.advocate_key)) {
        advocates.set(lead.advocate_key, {
          key: lead.advocate_key, name: lead.advocate_name, today: 0, yesterday: 0,
          leads: [], score: 0
        });
      }
      return advocates.get(lead.advocate_key);
    };
    for (const lead of recentRows) {
      const advocate = get(lead);
      const day = dayKey(lead.brought_in_at);
      if (day === today) advocate.today++;
      if (day === yesterday) advocate.yesterday++;
    }
    for (const lead of periodRows) {
      const advocate = get(lead);
      advocate.leads.push(lead);
      if (period.metric === "all" || lead.intake_type === period.metric) advocate.score++;
    }

    const alphabetical = (a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key);
    let rank = 0;
    let previousScore = null;
    const ranked = [...advocates.values()].filter(advocate => advocate.score > 0)
      .sort((a, b) => b.score - a.score || alphabetical(a, b))
      .map((advocate, index) => {
        if (advocate.score !== previousScore) rank = index + 1;
        previousScore = advocate.score;
        return [advocate.name, rank, advocate.score, advocate.today, advocate.yesterday, advocate.leads.length];
      });
    window.RA_REFERRAL_REPORT.renderTable(
      board, period.name || "Health Advocate leaderboard",
      ["Health Advocate", "Rank", metricLabels[period.metric], "Today", "Yesterday", "Period total"],
      ranked, "No Health Advocate leads matched the selected ranking metric."
    );

    groups.replaceChildren();
    for (const advocate of [...advocates.values()].sort(alphabetical)) {
      const group = document.createElement("details");
      group.className = "advocate-lead-group";
      const heading = document.createElement("summary");
      heading.textContent = advocate.name + " · " + advocate.today + " today · " +
        advocate.yesterday + " yesterday · " + advocate.leads.length + " in this period";
      group.append(heading);
      if (!advocate.leads.length) {
        const empty = document.createElement("p");
        empty.textContent = "No leads in this period.";
        group.append(empty);
      } else {
        const list = document.createElement("ul");
        for (const lead of advocate.leads) {
          const item = document.createElement("li");
          const button = document.createElement("button");
          button.type = "button";
          button.className = "secondary-button compact";
          button.textContent = portal.personName(lead);
          button.addEventListener("click", () => portal.openContact(lead.contact_id));
          const details = document.createElement("span");
          details.textContent = leadDate.format(new Date(lead.brought_in_at)) + " · " + source[lead.intake_type];
          item.append(button, details);
          list.append(item);
        }
        group.append(list);
      }
      groups.append(group);
    }
  }

  function canView() {
    return portal.hasPermission?.("referrals.manage") && portal.hasPermission?.("crm.view");
  }

  function clearResults(message) {
    board.replaceChildren();
    groups.replaceChildren();
    status.textContent = message;
  }

  async function load(period = selectedPeriod || { ...dates(el("advocate-period").value), metric: "all" }) {
    const user = portal.currentUserId();
    const request = ++generation;
    const isCurrent = () => request === generation && user === portal.currentUserId() && canView();
    const allowed = Boolean(user && canView());
    panel.classList.toggle("hidden", !allowed);
    if (!allowed) return;

    reportRequested = true;
    if (period.name === "") {
      clearResults("Enter a competition name.");
      return;
    }
    if (!period.start || !period.end || period.start > period.end) {
      clearResults("Choose a valid start and end date.");
      return;
    }
    selectedPeriod = period;
    clearResults("Loading Health Advocate leads…");
    const today = dayKey(Date.now());
    const yesterday = shiftDay(today, -1);
    try {
      const recent = { start: yesterday, end: today };
      const coversRecent = period.start <= yesterday && period.end >= today;
      const periodRequest = getRows(period, isCurrent);
      const [periodRows, recentRows] = await Promise.all([
        periodRequest,
        coversRecent ? periodRequest : getRows(recent, isCurrent)
      ]);
      if (!isCurrent()) return;
      render(periodRows, recentRows, today, yesterday, period);
      status.textContent = period.start + " to " + period.end + " · Central time";
    } catch {
      if (!isCurrent()) return;
      reportRequested = false;
      clearResults("Health Advocate activity could not be loaded.");
    }
  }

  el("advocate-period").addEventListener("change", event => {
    const custom = event.target.value === "custom";
    periodForm.querySelectorAll("[data-advocate-date]").forEach(label => { label.hidden = !custom; });
  });
  periodForm.addEventListener("submit", event => {
    event.preventDefault();
    void load({ ...dates(el("advocate-period").value), metric: "all" });
  });
  competitionForm.addEventListener("submit", event => {
    event.preventDefault();
    void load({
      name: el("advocate-competition-name").value.trim(),
      start: el("advocate-competition-start").value, end: el("advocate-competition-end").value,
      metric: el("advocate-competition-metric").value
    });
  });

  function reset() {
    generation++;
    reportRequested = false;
    selectedPeriod = null;
    periodForm.reset();
    competitionForm.reset();
    periodForm.querySelectorAll("[data-advocate-date]").forEach(label => { label.hidden = true; });
    clearResults("");
    panel.classList.add("hidden");
  }

  document.addEventListener("ra:permissions-loaded", () => {
    if (!canView()) reset();
    else if (!reportRequested) void load();
  });
  document.addEventListener("ra:staff-access-reset", reset);
})();
