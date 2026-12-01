const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { existsSync, mkdtempSync, readFileSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { JSDOM } = require("jsdom");

const read = name => readFileSync(join(__dirname, "..", name), "utf8");
const event = (window, name) => new window.Event(name, { bubbles: true, cancelable: true });
const tick = () => new Promise(resolve => setImmediate(resolve));

function setup(t, { allowed = true, preview, onLeadPage } = {}) {
  const dom = new JSDOM(preview?.html || read("portal/index.html"), {
    url: preview?.url || "https://revitalizedacademy.com/portal/", runScripts: "outside-only"
  });
  t.after(() => dom.window.close());
  const { window } = dom;
  window.Date.now = () => Date.parse("2026-11-30T18:00:00Z");
  const lead = { id: "lead-a", first_name: "Office", last_name: "Lead", lifecycle_stage: "lead",
    first_source: "affiliate_office", city: "Austin", state: "TX", country: "US" };
  const client = { id: "organic-client", first_name: "Organic", last_name: "Client", lifecycle_stage: "client",
    first_source: "website", city: "Hamilton", state: "ON", country: "CA" };
  const contacts = [lead, client];
  const staff = { status: "active", display_name: "Synthetic Owner", user_id: "owner", role: "owner" };
  const session = { access_token: "fixture", user: { id: "owner" } };
  const attribution = [{ contact_id: lead.id, advocate_name: "Synthetic Advocate A" }];
  const activity = [
    ["lead-a", "Office Lead", "a", "2026-11-30T16:00:00Z", "office"],
    ["lead-d", "New Tracked", "b", "2026-11-30T14:00:00Z", "tracked_link"],
    ["lead-e", "Other Lead", "c", "2026-11-30T12:00:00Z", "tracked_link"],
    ["lead-b", "Previous Lead", "a", "2026-11-29T18:00:00Z", "tracked_link"],
    ["lead-c", "Earlier Office", "b", "2026-11-28T18:00:00Z", "office"]
  ].map(([contact_id, first_name, advocate_key, brought_in_at, intake_type]) => ({
    contact_id, first_name, advocate_key, brought_in_at, intake_type,
    advocate_name: "Synthetic Advocate " + advocate_key.toUpperCase()
  }));
  const requests = [];
  function query(table) {
    const filters = {};
    const chain = { eq(key, value) { filters[key] = value; return this; } };
    for (const method of ["select", "order", "limit", "single", "maybeSingle", "range", "not"]) {
      chain[method] = () => chain;
    }
    chain.then = resolve => {
      let data = [];
      if (table === "admin_people_directory") data = contacts.filter(row => !filters.first_source || row.first_source === filters.first_source);
      if (table === "contacts") data = contacts.find(row => row.id === filters.id);
      if (table === "staff_directory") data = [staff];
      if (table === "contact_notes") data = [{ note: "Synthetic profile note", created_at: "2026-11-30T12:00:00Z", author_user_id: "owner" }];
      resolve({ data, count: data?.length || 0 });
    };
    return chain;
  }
  const authClient = {
    from: query,
    rpc: async (name, args) => {
      requests.push([name, args]);
      if (name === "get_my_staff_access") return { data: staff };
      if (name === "staff_advocate_attribution") {
        return { data: attribution.filter(row => args.p_contact_ids.includes(row.contact_id)) };
      }
      if (name === "staff_advocate_lead_page") {
        const result = { data: activity.filter(row => row.brought_in_at.slice(0, 10) >= args.p_start &&
          row.brought_in_at.slice(0, 10) <= args.p_end) };
        if (onLeadPage) await onLeadPage(args);
        return result;
      }
      return { data: [] };
    },
    auth: {
      getSession: async () => ({ data: { session } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } })
    }
  };
  const clients = [];
  window.supabase = { createClient: (url, key) => {
    clients.push([url, key]);
    return authClient;
  } };
  if (preview?.scripts) {
    for (const script of preview.scripts) window.eval(script);
  }
  for (const name of ["portal.js", "portal-people-directory.js", "portal-referral-report.js", "portal-advocate-leads.js"]) {
    window.eval(read("portal/" + name));
  }
  if (window.RA_PORTAL) window.RA_PORTAL.hasPermission = () => allowed;
  return { window, document: window.document, lead, client, requests, clients };
}

test("People shows Office attribution independently of staff assignment and preserves the organic fallback", async t => {
  const { window, document, lead } = setup(t);
  await tick();
  const rows = () => [...document.querySelectorAll("#contacts-body tr")].map(row =>
    [row.cells[5].textContent, row.cells[6].textContent]);
  const before = rows();
  assert.deepEqual(before, [["Unassigned", "Synthetic Advocate A"], ["Unassigned", "Unassigned"]]);
  const filter = document.getElementById("people-source-filter");
  filter.value = "affiliate_office";
  filter.dispatchEvent(event(window, "change"));
  await tick();
  assert.deepEqual(rows(), [["Unassigned", "Synthetic Advocate A"]]);
  assert.equal(filter.selectedOptions[0].textContent, "Health Advocate Office");
  lead.assigned_name = "Other Staff";
  filter.dispatchEvent(event(window, "change"));
  await tick();
  assert.deepEqual(rows(), [["Other Staff", "Synthetic Advocate A"]]);
  console.log("People before reassignment:", JSON.stringify(before), "after:", JSON.stringify(rows()));
});

test("lead and client open the same existing profile with details and notes before client operations", async t => {
  const { window, document, lead, client } = setup(t);
  await tick();
  const order = [...document.querySelectorAll("#contact-content > section")].map(section => section.id);
  for (const id of ["client-coaching-access-section", "client-lifecycle-section", "payment-requests-section",
    "client-agreements-section", "client-documents-section"]) {
    assert(order.indexOf(id) > order.indexOf("contact-notes-section"));
  }
  assert.deepEqual(order.slice(0, 2), ["contact-details-section", "contact-notes-section"]);
  for (const [contact, location, advocate] of [[lead, "Austin, TX, US", "Synthetic Advocate A"],
    [client, "Hamilton, ON, CA", "Unassigned"]]) {
    await window.RA_PORTAL.openContact(contact.id);
    assert.equal(document.getElementById("contact-location").textContent, location);
    assert.equal(document.getElementById("contact-advocate-name").textContent, advocate);
    assert.match(document.getElementById("contact-notes-list").textContent, /Synthetic profile note/);
    assert(!document.getElementById("contact-content").classList.contains("hidden"));
    console.log("Profile:", contact.lifecycle_stage, location, advocate, JSON.stringify(order.slice(0, 2)));
  }
});

test("Referrals ranks ties, keeps counts on a custom range, and opens the People profile", async t => {
  const { window, document, requests } = setup(t);
  await tick();
  document.dispatchEvent(event(window, "ra:permissions-loaded"));
  await tick();
  const entries = () => [...document.querySelectorAll("#advocate-leaderboard tbody tr")].map(row =>
    [...row.cells].map(cell => cell.textContent));
  assert.deepEqual(entries(), [
    ["Synthetic Advocate A", "1", "2", "1", "1", "2"],
    ["Synthetic Advocate B", "1", "2", "1", "0", "2"],
    ["Synthetic Advocate C", "3", "1", "1", "0", "1"]
  ]);
  console.log("Leaderboard ranks / score / today / yesterday / period:", JSON.stringify(entries()));
  assert.deepEqual([...document.querySelectorAll("#advocate-leads details:first-child li button")]
    .map(button => button.textContent), ["Office Lead", "Previous Lead"]);
  document.querySelector("#advocate-leads button").click();
  await tick();
  assert.equal(document.getElementById("contact-location").textContent, "Austin, TX, US");
  document.getElementById("advocate-competition-name").value = "November Share Competition";
  document.getElementById("advocate-competition-start").value = "2026-11-28";
  document.getElementById("advocate-competition-end").value = "2026-11-29";
  document.getElementById("advocate-competition-metric").value = "tracked_link";
  document.getElementById("advocate-competition-form").dispatchEvent(event(window, "submit"));
  await tick();
  assert.equal(document.querySelector("#advocate-leaderboard caption").textContent, "November Share Competition");
  assert.deepEqual(entries(), [["Synthetic Advocate A", "1", "1", "1", "1", "1"]]);
  assert(requests.some(([name, args]) => name === "staff_advocate_lead_page" && args.p_end === "2026-11-29"));
  console.log("Competition result:", JSON.stringify(entries()));
});

test("Referrals clears stale counts and preserves competition validation after an older request resolves", async t => {
  let finishPage;
  const pendingPage = new Promise(resolve => { finishPage = resolve; });
  const { window, document } = setup(t, {
    onLeadPage: args => args.p_end === "2026-11-28" ? pendingPage : undefined
  });
  const el = id => document.getElementById(id);
  await tick();
  document.dispatchEvent(event(window, "ra:permissions-loaded"));
  await tick();
  const countRows = () => el("advocate-leaderboard").querySelectorAll("tbody tr").length;
  const countGroups = () => el("advocate-leads").children.length;
  const initial = [countRows(), countGroups()];

  el("advocate-period").value = "custom";
  el("advocate-start").value = "2026-11-28";
  el("advocate-end").value = "2026-11-28";
  el("advocate-period-form").dispatchEvent(event(window, "submit"));
  const loading = [countRows(), countGroups()];

  el("advocate-competition-name").value = " ";
  el("advocate-competition-start").value = "2026-11-28";
  el("advocate-competition-end").value = "2026-11-28";
  el("advocate-competition-form").dispatchEvent(event(window, "submit"));
  finishPage();
  await tick();
  const rejected = [countRows(), countGroups(), el("advocate-report-status").textContent];

  el("advocate-competition-name").value = "ReVitalize November";
  el("advocate-competition-form").dispatchEvent(event(window, "submit"));
  await tick();
  const corrected = [countRows(), countGroups(), el("advocate-leaderboard").querySelector("caption").textContent];
  const state = { initial, loading, rejected, corrected };
  console.log("Referrals report transition:", JSON.stringify(state));
  assert.deepEqual(state, {
    initial: [3, 3], loading: [0, 0], rejected: [0, 0, "Enter a competition name."],
    corrected: [1, 3, "ReVitalize November"]
  });
});

test("Referrals preserves competition validation through a permissions refresh during initial loading", async t => {
  let finishPage;
  const pendingPage = new Promise(resolve => { finishPage = resolve; });
  const { window, document, requests } = setup(t, { onLeadPage: () => pendingPage });
  await tick();
  document.dispatchEvent(event(window, "ra:permissions-loaded"));
  await tick();

  document.getElementById("advocate-competition-name").value = " ";
  document.getElementById("advocate-competition-form").dispatchEvent(event(window, "submit"));
  document.dispatchEvent(event(window, "ra:permissions-loaded"));
  finishPage();
  await tick();

  const reportCalls = requests.filter(([name]) => name === "staff_advocate_lead_page").length;
  const status = document.getElementById("advocate-report-status").textContent;
  assert.deepEqual({ reportCalls, status }, { reportCalls: 1, status: "Enter a competition name." });
  assert.equal(document.querySelectorAll("#advocate-leaderboard tbody tr").length, 0);
  console.log("Referrals permissions refresh:", JSON.stringify({ reportCalls, status }));
});

test("no Referrals queries or private report DOM without the existing portal permissions", async t => {
  const { window, document, requests } = setup(t, { allowed: false });
  await tick();
  document.dispatchEvent(event(window, "ra:permissions-loaded"));
  await tick();
  assert(!requests.some(([name]) => name === "staff_advocate_lead_page"));
  assert(document.getElementById("advocate-lead-activity").classList.contains("hidden"));
});

test("People CSV renders Health Advocate sources and reimports their stored source keys", async t => {
  const { window, document, client, requests } = setup(t);
  await tick();
  client.first_source = "affiliate";
  let csv;
  window.Blob = class {
    constructor(parts) { csv = parts.join(""); }
  };
  window.URL.createObjectURL = () => "blob:synthetic-people-export";
  window.URL.revokeObjectURL = () => {};
  window.HTMLAnchorElement.prototype.click = () => {};
  document.getElementById("people-export").click();
  await tick();
  assert.match(csv, /"Health Advocate Office"/);
  assert.match(csv, /"Health Advocate"/);

  document.getElementById("people-import").click();
  const input = document.getElementById("people-import-file");
  Object.defineProperty(input, "files", { value: [{
    name: "synthetic-people.csv", size: csv.length, text: async () => csv
  }] });
  input.dispatchEvent(event(window, "change"));
  await tick();

  const labels = [...document.querySelectorAll("#people-import-preview tbody tr")]
    .map(row => row.cells[5].textContent);
  assert.deepEqual(labels, ["Health Advocate Office", "Health Advocate"]);
  window.confirm = () => true;
  document.getElementById("people-import-form").dispatchEvent(event(window, "submit"));
  await tick();
  const [, importArgs] = requests.find(([name]) => name === "import_people_batch");
  const stored = Array.from(importArgs.p_rows, row => row.source);
  assert.deepEqual(stored, ["affiliate_office", "affiliate"]);
  console.log("People CSV preview labels:", JSON.stringify(labels), "stored keys:", JSON.stringify(stored));
});

test("CRM preview package accepts only its bound origin and Supabase project", async t => {
  const directory = mkdtempSync(join(tmpdir(), "rva-crm-preview-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const target = join(directory, "dist");
  const origin = "https://crm-fixture--revitalizedacademy.netlify.app";
  const previewDb = "https://ferlxtisjxdvkjkgkqiy.supabase.co";
  const key = "sb_publishable_fixture";
  const builder = join(__dirname, "..", "scripts", "build-crm-preview.cjs");
  const options = { env: { ...process.env, RVA_CRM_PREVIEW_PUBLISHABLE_KEY: key }, encoding: "utf8" };
  assert.throws(() => execFileSync(process.execPath, [builder, target, "https://revitalizedacademy.com"], {
    ...options, stdio: "pipe"
  }), /RVA Netlify preview origin/);
  assert(!existsSync(target));

  const summary = JSON.parse(execFileSync(process.execPath, [builder, target, origin], options));
  assert.deepEqual(summary, { environment: "staging", projectRef: "ferlxtisjxdvkjkgkqiy", appOrigin: origin });
  assert(!existsSync(join(target, "portal/password-reset.html")));
  const html = readFileSync(join(target, "portal/index.html"), "utf8");
  const scripts = ["runtime-config.js", "js/environment.js"].map(file => readFileSync(join(target, file), "utf8"));
  const url = origin + "/portal/";
  const bound = setup(t, { preview: { html, url, scripts } });
  await tick();
  assert.deepEqual(bound.clients, [[previewDb, key]]);
  assert(bound.document.getElementById("forgot-password").hidden);
  const policy = bound.document.querySelector('meta[http-equiv="Content-Security-Policy"]').content;
  assert.equal(policy, `connect-src ${previewDb}; form-action 'none'; base-uri 'none'`);

  const missingConfig = setup(t, { preview: { html, url } });
  assert.deepEqual(missingConfig.clients, []);
  const wrongOrigin = setup(t, { preview: { html, url: "https://other--revitalizedacademy.netlify.app/portal/",
    scripts: [`window.RVA_ENV = { environment: "staging", appOrigin: "${origin}", supabaseUrl: "${previewDb}", supabaseKey: "${key}" };`] } });
  assert.deepEqual(wrongOrigin.clients, []);
  console.log("CRM preview package:", JSON.stringify(summary),
    "bound auth clients:", bound.clients.length, "invalid bindings:", missingConfig.clients.length + wrongOrigin.clients.length);
});
