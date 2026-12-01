const assert = require("node:assert/strict");
const fs = require("node:fs");
const { test } = require("node:test");
const { JSDOM } = require("jsdom");

const candidate = process.cwd();
const staffPage = fs.readFileSync(candidate + "/portal/index.html", "utf8");
const requestModule = fs.readFileSync(candidate + "/portal/portal-scheduling-requests.js", "utf8");
const settle = () => new Promise(resolve => setImmediate(resolve));

test("a pending request updates an open host tab through the website poll and retains recipient scoping", async t => {
  const hostId = "synthetic-host";
  const request = {
    id: "synthetic-request",
    host_user_id: hostId,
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
  let user = hostId;
  let rows = [];
  let hidden = false;
  let interval;
  let readCount = 0;
  Object.defineProperty(document, "hidden", { get: () => hidden });
  window.setInterval = (handler, intervalMs) => {
    interval = { handler, intervalMs };
    return 1;
  };
  window.clearInterval = () => { interval = undefined; };
  window.RA_PORTAL = {
    authClient: {
      async rpc(name) {
        if (name === "rva_scheduling_access") return { data: { book: false, manage_bookers: false } };
        assert.equal(name, "rva_scheduling_list_requests");
        readCount++;
        return { data: rows };
      }
    },
    currentUserId: () => user
  };
  window.eval(requestModule);
  await settle();

  const notice = document.querySelector("#scheduling-requests-notice");
  const list = document.querySelector("[data-request-list]");
  assert.equal(notice.hidden, true);
  assert.equal(readCount, 1);
  assert.equal(interval.intervalMs, 30_000);

  rows = [request];
  hidden = true;
  interval.handler();
  await settle();
  assert.equal(readCount, 1);
  assert.equal(notice.hidden, true);

  hidden = false;
  interval.handler();
  await settle();
  assert.equal(readCount, 2);
  assert.equal(notice.hidden, false);
  assert.equal(notice.textContent, "1 booking request");
  const decisionShown = list.querySelector("button").textContent;
  assert.equal(decisionShown, "Approve booking");

  user = "synthetic-booker";
  rows = [{ ...request, can_decide: false }];
  document.dispatchEvent(new window.CustomEvent("ra:scheduling-access", {
    detail: { book: true, manage_bookers: false }
  }));
  await settle();
  assert.equal(readCount, 3);
  assert.equal(notice.hidden, true);
  assert.equal(list.querySelector("button"), null);
  assert.match(list.textContent, /Awaiting host approval/);

  user = null;
  document.dispatchEvent(new window.CustomEvent("ra:staff-access-reset"));
  assert.equal(interval, undefined);
  assert.equal(notice.hidden, true);
  assert.equal(list.childElementCount, 0);
  t.diagnostic(JSON.stringify({
    pollIntervalMs: 30_000,
    hiddenTabReads: 0,
    visibleHostPollReads: 1,
    hostNotice: "1 booking request",
    hostAction: decisionShown,
    bookerNoticeVisible: false,
    bookerApprovalAction: false,
    signedOutTimer: "cleared",
    signedOutRows: 0
  }));
});
