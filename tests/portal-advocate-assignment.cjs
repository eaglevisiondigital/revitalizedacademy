"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { JSDOM } = require("jsdom");
const read = file => readFileSync(join(__dirname, "..", file), "utf8");
const html = read("portal/index.html");
const script = "portal/portal-advocate-assignment.js";
const tick = () => new Promise(resolve => setImmediate(resolve));
const options = [{ id: "advocate", label: "Synthetic Advocate" }];
const assigned = { owner: { label: "Synthetic Advocate" }, eligible_affiliates: [] };
const receipt = { contact_id: "lead", affiliate_user_id: "advocate", source_surface: "manual", changed: true };
const currentOwner = { ...options[0], revision: 7, source_surface: "manual", can_reassign: true };
const replacement = { id: "next", label: "Second Advocate" };
const reassigned = { ...receipt, previous_affiliate_user_id: currentOwner.id, affiliate_user_id: replacement.id };

function fixture(t) {
  const { window } = new JSDOM(html, { runScripts: "outside-only" });
  t.after(() => window.close());
  const { document } = window;
  const state = {
    role: "owner", manage: true, epoch: 1, reads: [], writes: [], transfers: [],
    lookup: () => ({ data: { owner: null, eligible_affiliates: options } }),
    assign: () => ({ data: receipt }),
    reassign: () => ({ data: reassigned })
  };
  window.RA_PORTAL = {
    currentStaffRole: () => state.role,
    hasPermission: key => key === "crm.manage" && state.manage,
    authClient: {
      async rpc(name, params) {
        const body = { ...params };
        if (name === "staff_affiliate_contact_assignment") {
          state.reads.push(body);
          return state.lookup(body.p_contact_id);
        }
        if (name === "staff_assign_existing_affiliate_contact") {
          state.writes.push(body);
          return state.assign();
        }
        if (name === "staff_reassign_affiliate_contact") {
          state.transfers.push(body);
          return state.reassign();
        }
        throw Error("Unexpected RPC");
      }
    },
    createAuthenticatedTaskGuard() {
      let revision = 0;
      return {
        begin: () => ({ revision: ++revision, epoch: state.epoch }),
        current: task => task.revision === revision && task.epoch === state.epoch,
        cancel: () => { revision++; }
      };
    },
    showStatus: (node, text, type) => {
      node.textContent = text;
      node.className = "form-status " + (type || "");
    }
  };
  window.eval(read(script));
  const dispatch = (name, detail) => document.dispatchEvent(new window.CustomEvent("ra:" + name, { detail }));
  const select = document.getElementById("contact-advocate");
  return {
    state, dispatch, select, window,
    section: document.getElementById("contact-advocate-assignment"),
    form: document.getElementById("contact-advocate-form"),
    button: document.getElementById("contact-advocate-assign"),
    reassign: document.getElementById("contact-advocate-reassign"),
    review: document.getElementById("contact-advocate-review"),
    summary: document.getElementById("contact-advocate-summary"),
    confirm: document.getElementById("contact-advocate-confirm"),
    cancel: document.getElementById("contact-advocate-cancel"),
    help: document.getElementById("contact-advocate-help"),
    status: document.getElementById("contact-advocate-status"),
    async open(contactId = "lead") {
      dispatch("contact-opened", { contactId });
      await tick();
    },
    choose(id = "advocate") {
      select.value = id;
      select.dispatchEvent(new window.Event("change"));
    }
  };
}

function transferFixture(t) {
  const app = fixture(t);
  app.window.RVA_PUBLIC_CONFIG = { advocateReassignment: true, advocateTestDelivery: true };
  app.window.RVA_ENV = { supabaseUrl: "https://ferlxtisjxdvkjkgkqiy.supabase.co" };
  app.state.lookup = () => ({ data: { owner: currentOwner, eligible_affiliates: [...options, replacement] } });
  app.startTransfer = () => {
    app.reassign.click();
    app.choose(replacement.id);
  };
  app.reviewTransfer = () => {
    app.startTransfer();
    app.button.click();
  };
  return app;
}

test("TEST reassigns a manual Office lead once after confirming both advocates, without email", async t => {
  const app = transferFixture(t);
  let deliveries = 0;
  app.window.RA_PORTAL.authClient.functions = { invoke: async () => { deliveries++; } };
  await app.open();
  assert.equal(app.status.textContent, "Assigned to Synthetic Advocate.");
  assert.equal(app.reassign.textContent, "Reassign");
  assert.ok(!app.reassign.hidden && app.form.hidden && app.select.disabled);
  app.reassign.click();
  assert.equal(app.reassign.textContent, "Cancel");
  assert.equal(app.button.textContent, "Review reassignment");
  assert.match(app.help.textContent, /removes the contact from Synthetic Advocate’s Office/);
  assert.deepEqual(Array.from(app.select.options, o => o.value), ["", "next"]);
  app.select.add(new app.window.Option("Current", currentOwner.id));
  app.choose(currentOwner.id);
  assert.ok(app.button.disabled);
  app.choose(replacement.id);
  app.window.confirm = () => { throw Error("Native dialogs unavailable"); };
  app.button.click();
  app.button.click();
  assert.ok(!app.review.hidden && !app.confirm.disabled && !app.cancel.disabled);
  assert.ok(app.reassign.hidden && app.form.hidden && app.select.disabled && app.button.disabled);
  assert.equal(app.review.getAttribute("role"), "group");
  assert.equal(app.review.getAttribute("aria-labelledby"), app.summary.id);
  assert.equal(app.confirm.getAttribute("aria-describedby"), app.summary.id);
  assert.equal(app.summary.ownerDocument.activeElement, app.summary);
  assert.equal(app.confirm.textContent, "Confirm reassignment");
  assert.equal(app.cancel.textContent, "Cancel");
  assert.equal(app.summary.textContent, "Reassign this contact from Synthetic Advocate to Second Advocate?");
  assert.match(app.status.textContent, /calendar appointments stay the same/);
  assert.equal(app.state.transfers.length, 0);
  app.confirm.click();
  app.confirm.click();
  await tick();
  assert.ok(app.review.hidden && app.confirm.disabled && app.cancel.disabled && !app.summary.textContent);
  assert.deepEqual(app.state.transfers, [{
    p_contact_id: "lead", p_expected_affiliate_user_id: "advocate", p_expected_revision: 7, p_affiliate_user_id: "next"
  }]);
  assert.equal(app.state.writes.length, 0);
  assert.equal(deliveries, 0);
  assert.ok(app.form.hidden && app.reassign.hidden);
  assert.equal(app.status.textContent, "Reassigned from Synthetic Advocate to Second Advocate.");
});

test("inline Cancel discards both names and reloads the server owner without a write", async t => {
  const app = transferFixture(t);
  await app.open();
  app.reviewTransfer();
  const staleConfirm = app.confirm.onclick;
  app.cancel.click();
  await tick();
  assert.ok(app.review.hidden && !app.summary.textContent);
  assert.ok(app.form.hidden && !app.select.options.length && app.confirm.disabled && app.cancel.disabled);
  assert.equal(app.reassign.ownerDocument.activeElement, app.reassign);
  assert.equal(app.status.textContent, "Assigned to Synthetic Advocate.");
  assert.equal(app.state.reads.length, 2);
  app.reviewTransfer();
  staleConfirm();
  assert.equal(app.state.transfers.length, 0);
  assert.equal(app.state.writes.length, 0);
  assert.ok(!app.review.hidden);
});

test("inline review checks the same choice, current access, TEST and a live task before writing", async t => {
  const app = transferFixture(t);
  for (const revoke of [
    () => { app.select.value = ""; },
    () => { app.state.manage = false; },
    () => { app.window.RVA_PUBLIC_CONFIG.advocateReassignment = false; }
  ]) {
    app.state.manage = true;
    app.window.RVA_PUBLIC_CONFIG.advocateReassignment = true;
    await app.open();
    app.reviewTransfer();
    revoke();
    app.confirm.click();
    assert.ok(app.review.hidden && app.confirm.disabled && !app.summary.textContent);
    assert.ok(app.status.classList.contains("error"));
    assert.match(app.status.textContent, /Reopen this contact/);
  }
  app.window.RVA_PUBLIC_CONFIG.advocateReassignment = true;
  await app.open();
  app.reviewTransfer();
  app.dispatch("permissions-loaded");
  await tick();
  assert.ok(app.review.hidden && app.confirm.disabled && !app.summary.textContent);
  assert.match(app.status.textContent, /Staff access was refreshed/);
  app.reviewTransfer();
  app.state.epoch++;
  app.confirm.click();
  app.dispatch("staff-access-reset");
  assert.ok(app.section.hidden && app.review.hidden && app.confirm.disabled && !app.summary.textContent);
  assert.equal(app.state.transfers.length + app.state.writes.length, 0);
});

test("an unavailable replacement gives an actionable error and a new drawer has no pending decision", async t => {
  const app = transferFixture(t);
  app.state.reassign = () => ({ error: { code: "22023", message: "PRIVATE" } });
  await app.open();
  app.reviewTransfer();
  app.confirm.click();
  await tick();
  assert.ok(app.status.classList.contains("error"));
  assert.match(app.status.textContent, /choose another advocate/);
  assert.doesNotMatch(app.status.textContent, /PRIVATE/);
  await app.open();
  app.reviewTransfer();
  const staleConfirm = app.confirm.onclick;
  await app.open("second");
  staleConfirm();
  assert.ok(app.review.hidden && app.confirm.disabled && !app.summary.textContent);
  assert.equal(app.state.transfers.length, 1);
});

test("reassignment requires TEST, explicit server eligibility, a manual owner, a revision and a replacement", async t => {
  const app = transferFixture(t);
  const expectReadOnly = async () => {
    await app.open();
    assert.ok(app.form.hidden && app.reassign.hidden && app.reassign.disabled);
    app.reassign.click();
    app.button.click();
    assert.equal(app.state.transfers.length + app.state.writes.length, 0);
  };
  app.window.RVA_PUBLIC_CONFIG.advocateReassignment = false;
  await expectReadOnly();
  app.window.RVA_PUBLIC_CONFIG.advocateReassignment = true;
  const testUrl = app.window.RVA_ENV.supabaseUrl;
  app.window.RVA_ENV.supabaseUrl = "https://wrong.example.invalid";
  await expectReadOnly();
  app.window.RVA_ENV.supabaseUrl = testUrl;
  for (const fields of [{ id: "" }, { source_surface: "referral" }, { can_reassign: false },
    { can_reassign: undefined }, { revision: 0 }, { revision: 1.5 }, { revision: "7" }, { revision: undefined }]) {
    app.state.lookup = () => ({ data: { owner: { ...currentOwner, ...fields }, eligible_affiliates: [replacement] } });
    await expectReadOnly();
  }
  app.state.lookup = () => ({ data: { owner: currentOwner, eligible_affiliates: options } });
  await expectReadOnly();
  assert.match(app.status.textContent, /Assigned to Synthetic Advocate/);
  app.state.lookup = () => ({ data: { owner: currentOwner, eligible_affiliates: null } });
  await expectReadOnly();
  assert.ok(app.section.hidden);
});

test("stale ownership or revision reloads the server state without retrying either write", async t => {
  const app = transferFixture(t);
  const lookup = app.state.lookup;
  for (const code of ["23505", "40001"]) {
    app.state.lookup = lookup;
    await app.open();
    app.reviewTransfer();
    app.state.reassign = () => ({ error: { code, message: "PRIVATE" } });
    app.state.lookup = () => ({ data: { owner: { label: "Updated Advocate" }, eligible_affiliates: options } });
    app.confirm.click();
    await tick();
    assert.ok(app.status.classList.contains("error"));
    assert.match(app.status.textContent, /assignment changed.*Assigned to Updated Advocate\./);
    assert.ok(app.form.hidden && app.reassign.hidden);
  }
  assert.equal(app.state.transfers.length, 2);
  assert.equal(app.state.writes.length, 0);
  assert.equal(app.state.reads.length, 4);
});

test("reassignment rejects denied, lost, unchanged and mismatched receipts", async t => {
  const app = transferFixture(t);
  const results = [null, { error: { code: "42501", message: "PRIVATE" } },
    ...[{ changed: false }, { previous_affiliate_user_id: "wrong" }, { affiliate_user_id: "wrong" },
      { contact_id: "wrong" }].map(fields => ({ data: { ...reassigned, ...fields } }))];
  for (const result of results) {
    await app.open();
    app.reviewTransfer();
    app.state.reassign = () => { if (!result) throw Error("PRIVATE"); return result; };
    app.confirm.click();
    await tick();
    assert.ok(app.form.hidden && app.reassign.hidden && app.status.classList.contains("error"));
    assert.doesNotMatch(app.status.textContent, /PRIVATE|Reassigned/);
    assert.match(app.status.textContent, result?.error ? /permission/ : /Reopen/);
  }
  assert.equal(app.state.transfers.length, results.length);
  assert.equal(app.state.writes.length, 0);
});

test("cancel, access changes and a different contact clear the reassignment controls", async t => {
  const app = transferFixture(t);
  await app.open();
  app.startTransfer();
  app.reassign.click();
  await tick();
  assert.ok(app.form.hidden && app.button.disabled && !app.select.options.length);
  app.reviewTransfer();
  app.state.manage = false;
  app.confirm.click();
  app.dispatch("permissions-loaded");
  assert.ok(app.section.hidden && app.reassign.disabled && !app.select.options.length);
  assert.equal(app.state.transfers.length, 0);
  app.state.manage = true;
  const pending = Promise.withResolvers();
  app.state.reassign = () => pending.promise;
  await app.open();
  app.reviewTransfer();
  app.confirm.click();
  app.dispatch("contact-closed");
  app.state.lookup = () => ({ data: { owner: null, eligible_affiliates: options } });
  await app.open("second");
  pending.resolve({ data: reassigned });
  await tick();
  assert.ok(app.reassign.hidden && !app.form.hidden && !app.status.textContent);
  assert.equal(app.button.textContent, "Assign and notify");
  assert.doesNotMatch(app.help.textContent, /Synthetic Advocate/);
  assert.equal(app.state.transfers.length, 1);
  assert.equal(app.state.writes.length, 0);
});

test("People loads the assignment module and submits only the two selected IDs once", async t => {
  assert.ok(require("../config/public-files.json").includes(script));
  assert.match(html, /<script defer src="portal-advocate-assignment\.js\?v=1"/);
  const app = fixture(t);
  assert.ok(app.section.hidden);
  await app.open();
  assert.deepEqual(app.state.reads, [{ p_contact_id: "lead" }]);
  assert.ok(!app.section.hidden && !app.form.hidden && app.button.disabled);
  app.select.add(new app.select.ownerDocument.defaultView.Option("Other", "other"));
  app.choose("other");
  assert.ok(app.button.disabled);
  app.choose();
  app.button.click();
  app.button.click();
  await tick();
  assert.deepEqual(app.state.writes, [{ p_contact_id: "lead", p_affiliate_user_id: "advocate" }]);
  assert.ok(app.form.hidden && app.button.disabled);
  assert.equal(app.status.textContent, "Assigned to Synthetic Advocate.");
});

test("only CRM owners with a server-provided list can use the assignment form", async t => {
  const app = fixture(t);
  for (const role of ["coach", "admin", "support", null]) {
    app.state.role = role;
    await app.open();
    assert.ok(app.section.hidden);
  }
  app.state.role = "owner";
  app.state.manage = false;
  await app.open();
  assert.deepEqual(app.state.reads, []);
  app.state.manage = true;
  app.state.lookup = () => ({ data: { owner: null, eligible_affiliates: null } });
  await app.open();
  assert.ok(app.section.hidden && app.form.hidden);
  app.state.lookup = () => ({ data: { owner: null, eligible_affiliates: [] } });
  await app.open();
  assert.match(app.status.textContent, /No advocates/);
  app.state.lookup = () => ({ data: { owner: null, eligible_affiliates: [...options, ...options] } });
  await app.open();
  assert.ok(app.form.hidden && app.status.classList.contains("error"));
  app.state.lookup = () => ({ data: { ...assigned, eligible_affiliates: options } });
  await app.open();
  assert.ok(app.form.hidden && app.select.disabled);
  assert.match(app.status.textContent, /Assigned to Synthetic Advocate/);
  app.button.click();
  assert.equal(app.state.writes.length, 0);
});

test("an ownership conflict reloads the server assignment without a second write", async t => {
  const app = fixture(t);
  await app.open();
  app.state.assign = () => ({ error: { code: "23505", message: "PRIVATE" } });
  app.state.lookup = () => ({ data: assigned });
  app.choose();
  app.button.click();
  await tick();
  assert.equal(app.state.reads.length, 2);
  assert.equal(app.state.writes.length, 1);
  assert.ok(app.form.hidden);
  assert.equal(app.status.textContent, "Assigned to Synthetic Advocate.");
  app.state.lookup = () => ({ data: { owner: null, eligible_affiliates: options } });
  app.state.assign = () => ({ data: { ...receipt, changed: false } });
  await app.open();
  app.choose();
  app.button.click();
  await tick();
  assert.equal(app.status.textContent, "Already assigned to Synthetic Advocate.");
});

test("mismatched receipts and transport errors never claim success, retry or disclose details", async t => {
  const app = fixture(t);
  for (const response of [null, { error: { code: "42501", message: "PRIVATE" } },
    { data: { ...receipt, contact_id: "other" } }, { data: { ...receipt, affiliate_user_id: "other" } }]) {
    app.state.assign = () => { if (!response) throw Error("PRIVATE"); return response; };
    await app.open();
    app.choose();
    app.button.click();
    await tick();
    assert.ok(app.form.hidden && app.status.classList.contains("error"));
    assert.match(app.status.textContent, /Reopen this contact/);
    assert.doesNotMatch(app.status.textContent, /PRIVATE|sent|delivered|Assigned to/);
  }
  assert.equal(app.state.writes.length, 4);
});

test("a late read or write cannot alter another record or a retired session", async t => {
  const app = fixture(t);
  const read = Promise.withResolvers();
  const write = Promise.withResolvers();
  const original = app.state.lookup;
  app.state.lookup = id => id === "first" ? read.promise : original();
  await app.open("first");
  await app.open();
  read.resolve({ data: assigned });
  await tick();
  assert.ok(!app.form.hidden);
  app.state.assign = () => write.promise;
  app.choose();
  app.button.click();
  await app.open();
  assert.ok(app.form.hidden && app.button.disabled);
  await app.open("second");
  write.resolve({ data: receipt });
  await tick();
  assert.equal(app.state.writes.length, 1);
  assert.ok(!app.form.hidden && !app.status.textContent);
  app.choose();
  app.state.epoch++;
  app.button.click();
  app.dispatch("staff-access-reset");
  await tick();
  assert.ok(app.section.hidden && !app.select.options.length);
  assert.equal(app.state.writes.length, 1);
});

test("changed permissions and closed drawers clear the advocate list and assignment", async t => {
  const app = fixture(t);
  await app.open();
  app.choose();
  app.state.role = "admin";
  app.button.click();
  app.dispatch("permissions-loaded");
  assert.ok(app.section.hidden && !app.select.options.length);
  app.state.role = "owner";
  app.dispatch("permissions-loaded");
  await tick();
  assert.ok(!app.section.hidden);
  app.dispatch("contact-closed");
  assert.ok(app.section.hidden && !app.select.options.length && !app.status.textContent);
  assert.equal(app.state.writes.length, 0);
});

test("TEST dispatch follows a new assignment once and keeps delivery errors separate", async t => {
  const app = fixture(t);
  const window = app.section.ownerDocument.defaultView;
  window.RVA_PUBLIC_CONFIG = {advocateTestDelivery:true};
  window.RVA_ENV = {supabaseUrl:"https://ferlxtisjxdvkjkgkqiy.supabase.co"};
  const requests = [];
  window.RA_PORTAL.authClient.functions = {invoke:async (fn, args) => {
    requests.push([fn, {...args.body}]);
    return {error:{message:"private diagnostic"}};
  }};
  await app.open();
  app.choose();
  app.button.click();
  await tick();
  assert.deepEqual(requests, [["advocate-assignment-notify-test",{contact_id:"lead"}]]);
  assert.match(app.status.textContent,/Assigned to Synthetic Advocate\. Email unconfirmed/);
  assert.doesNotMatch(app.status.textContent,/private diagnostic/);
  app.state.assign = () => ({ data: {...receipt, changed:false} });
  await app.open();
  app.choose();
  app.button.click();
  await tick();
  assert.equal(requests.length,1);
  assert.match(app.status.textContent,/Already assigned/);
});
