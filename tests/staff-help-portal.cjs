const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { JSDOM } = require("jsdom");

const root = resolve(__dirname, "..");
const read = (file) => readFileSync(resolve(root, "portal", file), "utf8");
const html = read("index.html").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
const seeds = ["billing", "clients", "content", "operations"].flatMap((name) => JSON.parse(read("help-seeds/" + name + ".json")))
  .map((article) => ({ note: "", ...article, lastUpdated: "2026-12-09T00:00:00Z", version: "seed-version" }));

function fixture(t, canEdit) {
  const dom = new JSDOM(html, { url: "https://example.test/portal/#dashboard", runScripts: "outside-only" });
  t.after(() => dom.window.close());
  const { window } = dom;
  const { document } = window;
  const el = (id) => document.getElementById("staff-help-" + id);
  const dispatch = (type) => document.dispatchEvent(new window.CustomEvent(type));
  const requests = [];
  const user = { id: "staff-test" };
  let active = false;
  let current = [...seeds];
  const session = () => active ? { userId: user.id } : null;
  window.scrollTo = () => {};
  window.RA_PORTAL = {
    authClient: { auth: { getSession: async () => ({ data: { session: { user, access_token: "staff-token" } } }) } },
    captureStaffSession: session,
    isStaffSessionCurrent: (token) => Boolean(token && active),
    createAuthenticatedTaskGuard() {
      let sequence = 0;
      return {
        begin: () => active ? { id: ++sequence, session: session() } : null,
        current: (task) => active && task.id === sequence,
        cancel: () => { sequence++; }
      };
    },
    showStatus: (target, message) => { target.textContent = message; },
  };
  window.fetch = async (url, options) => {
    assert.equal(url, "/api/staff-help");
    assert.equal(options.headers.Authorization, "Bearer staff-token");
    assert.equal(options.cache, "no-store");
    const payload = options.body && JSON.parse(options.body);
    requests.push({ method: options.method, payload });
    if (options.method === "GET") return Response.json({ articles: current, canEdit });
    if (!canEdit) return Response.json({ error: "editor_access_required" }, { status: 403 });
    const slug = payload.slug || "new-article";
    const article = { ...payload, slug, version: "saved-version", lastUpdated: "2026-12-09T12:00:00Z" };
    current = [...current.filter((entry) => entry.slug !== slug), article];
    return Response.json({ article });
  };

  window.eval(read("portal-staff-help.js"));
  window.eval(read("portal-shell.js"));

  const waitFor = async (predicate) => {
    for (let attempt = 0; attempt < 50; attempt++) {
      if (predicate()) return;
      await new Promise((done) => window.setTimeout(done, 5));
    }
    assert.fail("Staff Help did not reach the expected state");
  };
  return {
    el, document, window, waitFor, requests,
    submit: (target) => el(target).dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true })),
    link: (slug) => el("view").querySelector('a[href="#help/' + slug + '"]'),
    open() {
      document.querySelector('button[data-workspace="help"]').click();
      active = true;
      document.getElementById("portal-view").classList.remove("hidden");
      dispatch("ra:staff-session-ready");
      return waitFor(() => !el("library").hidden);
    },
    logout() {
      active = false;
      dispatch("ra:staff-access-reset");
    }
  };
}

test("staff can search a full question, open the first result and browse all nine topics", async (t) => {
  const app = fixture(t, false);
  assert.equal(app.requests.length, 0);
  await app.open();
  assert.equal(app.el("view").querySelectorAll(".staff-help-topic").length, 9);
  assert.equal(app.el("add").hidden, true);
  app.el("search").value = "how do I void a payment";
  app.submit("search-form");
  assert.equal(app.el("view").querySelector(".staff-help-results a").getAttribute("href"), "#help/void-a-payment");
  app.link("void-a-payment").click();
  await app.waitFor(() => app.el("view").querySelector("article h3")?.textContent === "Void a payment");
  assert.ok(app.el("view").querySelector("article ol li"));
  assert.equal(app.el("view").querySelector("article button"), null);
  assert.equal(app.el("topics").hidden, false);
  app.el("topics").click();
  await app.waitFor(() => Boolean(app.link("freeze-or-pause-a-client")));
  app.link("freeze-or-pause-a-client").click();
  await app.waitFor(() => app.el("view").textContent.includes("Not available in the staff portal"));
  assert.equal(app.el("view").querySelector("article ol"), null);
  app.logout();
  assert.equal(app.el("view").textContent, "");
  assert.equal(app.el("library").hidden, true);
});

test("permitted staff can edit and add articles with literal text and the current version", async (t) => {
  const app = fixture(t, true);
  await app.open();
  app.link("void-a-payment").click();
  await app.waitFor(() => Boolean(app.el("view").querySelector("article button")));
  app.el("view").querySelector("article button").click();
  app.el("steps").value += "\nConfirm <the invoice status>.";
  app.submit("editor");
  await app.waitFor(() => app.el("view").textContent.includes("Confirm <the invoice status>."));
  assert.equal(app.requests.at(-1).payload.version, "seed-version");
  assert.equal(app.requests.at(-1).method, "PATCH");
  assert.equal(app.el("view").querySelector("the"), null);
  assert.equal(app.el("status").textContent, "Article saved.");
  app.el("add").click();
  app.el("article-title").value = "New article";
  app.el("steps").value = "Read a distinctive reconciliation instruction.";
  app.el("keywords").value = "uniquekeyword";
  app.el("note").value = "Financial access required.";
  app.submit("editor");
  assert.equal(app.el("steps").disabled, true);
  await app.waitFor(() => app.el("view").querySelector("article h3")?.textContent === "New article");
  assert.equal(app.el("steps").disabled, false);
  assert.equal(app.el("view").querySelector("article ol + .staff-help-note").textContent, "Financial access required.");
  assert.equal(app.requests.at(-1).method, "POST");
  assert.equal(app.el("status").textContent, "Article saved.");
  for (const query of ["uniquekeyword", "distinctive reconciliation instruction"]) {
    app.el("search").value = query;
    app.submit("search-form");
    await app.waitFor(() => Boolean(app.el("view").querySelector(".staff-help-results")));
    assert.equal(app.el("view").querySelector(".staff-help-results a").getAttribute("href"), "#help/new-article");
  }
});

test("Edit a course module is searchable, and only learning managers get the Courses shortcut", async t => {
  const app = fixture(t, false);
  const portal = app.window.RA_PORTAL;
  let manage = false;
  portal.hasPermission = permission => permission === "learning.manage" && manage;
  await app.open();
  app.el("search").value = "How do I edit a module?";
  app.submit("search-form");
  const result = app.el("view").querySelector(".staff-help-results a");
  assert.equal(result.hash, "#help/edit-a-course-module");
  result.click();
  await app.waitFor(() => app.el("view").querySelector("article"));
  assert.match(app.el("view").textContent, /Build Course.*Edit Module.*Save module/);
  assert.equal(app.el("view").querySelector("button"), null);
  manage = true;
  app.document.dispatchEvent(new app.window.CustomEvent("ra:workspace-changed"));
  const open = app.el("view").querySelector("button");
  assert.equal(open.textContent, "Open Courses");
  manage = false;
  open.click();
  assert.equal(app.document.body.dataset.raWorkspace, "help");
  manage = true;
  open.click();
  assert.equal(app.document.body.dataset.raWorkspace, "content-library");
  assert.equal(app.document.activeElement.dataset.programContent, "courses");
  assert.deepEqual(app.requests.map(r => r.method), ["GET"]);
});
