const { readFileSync } = require("node:fs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM } = require("jsdom");

const source = file => readFileSync(new URL("../" + file, "file://" + __filename), "utf8");
const run = (dom, file) => dom.window.eval(source(file));
const values = (document, section) => [...document.querySelectorAll(section + " tbody tr")]
  .map(row => [...row.cells].map(cell => cell.textContent));

test("preview combines referral statuses, retains unknown attribution and ranks distinct referrers", () => {
  const dom = new JSDOM(source("previews/staff-referrals/index.html"), { runScripts: "outside-only" });
  run(dom, "portal/portal-referral-report.js");
  run(dom, "previews/staff-referrals/fixture.js");
  const { document } = dom.window;
  assert.deepEqual(values(document, "[data-referral-sources]"), [
    ["Share Link", "5", "3", "60%"], ["Staff Manual", "4", "0", "0%"], ["Unknown source", "1", "0", "0%"]
  ]);
  assert.deepEqual(values(document, "[data-referral-statuses]"), [
    ["Pending", "5"], ["Converted", "3"], ["Qualified", "2"]
  ]);
  assert.deepEqual(values(document, "[data-referral-leaderboard]"), [
    ["Morgan Sample · FIRST", "3", "2", "67%"],
    ["Morgan Sample · SECOND", "2", "1", "50%"],
    ["Taylor Example · THIRD", "4", "0", "0%"]
  ]);
  dom.window.close();
});

function portal({ allowed, fail = false }) {
  const dom = new JSDOM(source("portal/index.html"), { runScripts: "outside-only" });
  const { window } = dom;
  const requests = [];
  const rows = Array.from({ length: 501 }, (_, index) => ({
    referral_id: String(index).padStart(4, "0"),
    source_channel: "share_link",
    status: "converted",
    referrer_contact_id: "same",
    referrer_name: "<img src=x onerror=alert(1)>"
  }));
  window.RA_PORTAL = {
    currentUserId: () => "fictional-staff",
    hasPermission: key => allowed && key === "referrals.manage",
    titleCase: value => value,
    authClient: {
      from(view) {
        requests.push(view);
        return {
          select() { return this; },
          order() { return this; },
          limit(pageSize) { this.pageSize = pageSize; return this; },
          gt(key, cursor) { this.cursor = cursor; return this; },
          maybeSingle() { return Promise.resolve({ data: {} }); },
          then(resolve) {
            const data = view === "admin_referral_pipeline"
              ? rows.filter(row => !this.cursor || row.referral_id > this.cursor).slice(0, this.pageSize)
              : [];
            resolve(fail ? { error: { message: "<img src=x onerror=alert(1)>" } } : { data });
          }
        };
      }
    }
  };
  run(dom, "portal/portal-referral-report.js");
  run(dom, "portal/portal-referrals.js");
  window.document.dispatchEvent(new window.Event("ra:permissions-loaded"));
  return { dom, requests, document: window.document };
}

test("staff route uses all visible pages and renders untrusted labels as text", async () => {
  const { dom, requests, document } = portal({ allowed: true });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests.filter(view => view === "admin_referral_pipeline").length, 2);
  assert.deepEqual(values(document, "[data-referral-leaderboard]"), [
    ["<img src=x onerror=alert(1)>", "501", "501", "100%"]
  ]);
  assert.equal(document.querySelector("[data-referral-leaderboard] img"), null);
  dom.window.close();
});

test("staff route hides referrals without permission and sanitizes load failures", async () => {
  const denied = portal({ allowed: false });
  assert.deepEqual(denied.requests, []);
  assert.equal(denied.document.getElementById("referral-admin-panel").classList.contains("hidden"), true);
  denied.dom.window.close();

  const failed = portal({ allowed: true, fail: true });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(failed.document.getElementById("referral-admin-report").classList.contains("hidden"), true);
  assert.equal(failed.document.getElementById("referral-admin-list").textContent, "Referral data could not be loaded.");
  failed.dom.window.close();
});
