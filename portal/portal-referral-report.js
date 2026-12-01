(() => {
  "use strict";

  function count(groups, key, label, converted) {
    const row = groups.get(key) || { key, label, total: 0, converted: 0 };
    row.total += 1;
    row.converted += Number(converted);
    groups.set(key, row);
  }

  function summarize(referrals) {
    const sources = new Map();
    const statuses = new Map();
    const referrers = new Map();

    for (const referral of referrals) {
      const converted = referral.status === "converted";
      const source = referral.source_channel || "";
      const status = referral.status || "";
      count(sources, source, source || "Unknown source", converted);
      count(statuses, status, status || "Unknown status", converted);
      if (referral.referrer_contact_id) {
        const name = referral.referrer_name?.trim() || "Unnamed referrer";
        const label = referral.referral_code ? name + " · " + referral.referral_code : name;
        count(referrers, referral.referrer_contact_id, label, converted);
      }
    }

    const byTotal = (a, b) => b.total - a.total || a.label.localeCompare(b.label) || a.key.localeCompare(b.key);
    return {
      sources: [...sources.values()].sort(byTotal),
      statuses: [...statuses.values()].sort(byTotal),
      referrers: [...referrers.values()].sort((a, b) => b.converted - a.converted || byTotal(a, b))
    };
  }

  function renderTable(target, caption, headings, rows, emptyText) {
    target.replaceChildren();
    if (!rows.length) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = emptyText;
      target.append(empty);
      return;
    }

    const table = document.createElement("table");
    table.createCaption().textContent = caption;
    const heading = table.createTHead().insertRow();
    for (const label of headings) {
      const column = document.createElement("th");
      column.scope = "col";
      column.textContent = label;
      heading.append(column);
    }
    const body = table.createTBody();
    for (const values of rows) {
      const row = body.insertRow();
      const label = document.createElement("th");
      label.scope = "row";
      label.textContent = values[0];
      row.append(label);
      for (const value of values.slice(1)) row.insertCell().textContent = value;
    }
    target.append(table);
  }

  function render(root, referrals, titleCase) {
    const { sources, statuses, referrers } = summarize(referrals);
    const rate = row => Math.round(100 * row.converted / row.total) + "%";
    renderTable(root.querySelector("[data-referral-sources]"), "By source",
      ["Source", "Referrals", "Converted", "Rate"],
      sources.map(row => [row.key ? titleCase(row.label) : row.label, row.total, row.converted, rate(row)]),
      "No referral sources to display.");
    renderTable(root.querySelector("[data-referral-statuses]"), "By status",
      ["Status", "Referrals"],
      statuses.map(row => [row.key ? titleCase(row.label) : row.label, row.total]),
      "No referral statuses to display.");
    renderTable(root.querySelector("[data-referral-leaderboard]"), "Referrer leaderboard",
      ["Referrer", "Referrals", "Converted", "Rate"],
      referrers.map(row => [row.label, row.total, row.converted, rate(row)]),
      "No identified referrers to rank.");
  }

  window.RA_REFERRAL_REPORT = Object.freeze({ render, renderTable });
})();
