const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { JSDOM } = require("jsdom");

const candidate = path.resolve(__dirname, "../../../..");
const staffPage = fs.readFileSync(path.join(candidate, "portal/index.html"), "utf8");
const requestModule = fs.readFileSync(path.join(candidate, "portal/portal-scheduling-requests.js"), "utf8");
const settle = () => new Promise(resolve => setImmediate(resolve));

test("website requests ignore older replies and clear pending host data across a session change", async t => {
  const host = "synthetic-host";
  const booker = "synthetic-booker";
  const request = {
    id: "synthetic-request",
    host_user_id: host,
    requester_display_name: "Synthetic Health Advocate",
    purpose_title: "Synthetic coaching request",
    starts_at: "2026-12-03T18:30:00-06:00",
    status: "requested",
    can_decide: true
  };
  const dom = new JSDOM(staffPage, {
    runScripts: "outside-only",
    url: "https://example.invalid/portal/"
  });
  const { window } = dom;
  const { document } = window;
  t.after(() => window.close());

  let user = host;
  const reads = [];
  Object.defineProperty(document, "hidden", { value: false });
  window.RA_PORTAL = {
    authClient: {
      rpc(name) {
        if (name === "rva_scheduling_access") return Promise.resolve({ data: { book: false } });
        assert.equal(name, "rva_scheduling_list_requests");
        return new Promise(resolve => reads.push({ actor: user, resolve }));
      }
    },
    currentUserId: () => user
  };
  window.eval(requestModule);
  await settle();

  const notice = document.querySelector("#scheduling-requests-notice");
  const list = document.querySelector("[data-request-list]");
  const [initial] = reads;
  assert.equal(initial.actor, host);
  initial.resolve({ data: [request] });
  await settle();
  assert.equal(notice.textContent, "1 booking request");
  assert.equal(notice.hidden, false);

  window.dispatchEvent(new window.Event("focus"));
  window.dispatchEvent(new window.Event("focus"));
  const [, olderHostRead, latestHostRead] = reads;
  assert.equal(olderHostRead.actor, host);
  assert.equal(latestHostRead.actor, host);

  latestHostRead.resolve({ data: [{ ...request, status: "scheduled" }] });
  await settle();
  assert.equal(notice.hidden, true);
  assert.match(list.textContent, /Approved and booked/);
  olderHostRead.resolve({ data: [request] });
  await settle();
  assert.equal(notice.hidden, true);
  assert.match(list.textContent, /Approved and booked/);

  window.dispatchEvent(new window.Event("focus"));
  const lateHostRead = reads[3];
  assert.equal(lateHostRead.actor, host);

  user = null;
  document.dispatchEvent(new window.CustomEvent("ra:staff-access-reset"));
  assert.equal(list.childElementCount, 0);
  user = booker;
  document.dispatchEvent(new window.CustomEvent("ra:scheduling-access", { detail: { book: true } }));
  const bookerRead = reads[4];
  assert.equal(bookerRead.actor, booker);
  bookerRead.resolve({ data: [] });
  await settle();
  lateHostRead.resolve({ data: [request] });
  await settle();

  assert.equal(notice.hidden, true);
  assert.equal(list.childElementCount, 0);
  assert.equal(reads.length, 5);
  t.diagnostic(JSON.stringify({
    hostPositiveControl: "1 booking request",
    latestHostState: "Approved and booked",
    supersededHostReply: "ignored",
    previousSessionReply: "ignored",
    bookerNoticeVisible: !notice.hidden,
    bookerRequestRows: list.childElementCount,
    fixtureReads: reads.length
  }));
});
