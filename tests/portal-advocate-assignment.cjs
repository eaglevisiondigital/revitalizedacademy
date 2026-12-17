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

function fixture(t) {
  const { window } = new JSDOM(html, { runScripts: "outside-only" });
  t.after(() => window.close());
  const { document } = window;
  const state = {
    role: "owner", manage: true, epoch: 1, reads: [], writes: [],
    lookup: () => ({ data: { owner: null, eligible_affiliates: options } }),
    assign: () => ({ data: receipt })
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
    state, dispatch, select,
    section: document.getElementById("contact-advocate-assignment"),
    form: document.getElementById("contact-advocate-form"),
    button: document.getElementById("contact-advocate-assign"),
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
