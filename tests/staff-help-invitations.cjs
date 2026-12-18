const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { JSDOM } = require("jsdom");

const read = path => readFileSync(resolve(__dirname, "..", path), "utf8");

async function fixture(t, canManage = true) {
  const dom = new JSDOM(read("portal/index.html"), { runScripts: "outside-only" });
  const { window } = dom;
  t.after(() => window.close());
  const doc = window.document;
  const get = name => doc.getElementById("staff-" + name);
  const calls = [];
  const permissions = ["staff.view", "referrals.manage", ...(canManage ? ["staff.manage"] : [])];
  window.RVA_PUBLIC_CONFIG = { affiliateOfficeEnabled: true };
  window.RA_PORTAL = {
    currentStaffRole: () => "owner",
    captureStaffSession: () => ({ userId: "fixture" }),
    isStaffSessionCurrent: () => true,
    authClient: {
      from(name) {
        return {
          select() { return this; }, order() { return this; }, limit() { return this; },
          data: name === "my_staff_permissions_view"
            ? permissions.map(permission_key => ({ permission_key, allowed: true })) : []
        };
      },
      functions: {
        async invoke(name, { body }) {
          calls.push({ name, ...body });
          return { data: { ok: true } };
        }
      },
      async rpc(name) {
        assert.equal(name, "set_staff_phone_by_email");
        return { error: null };
      }
    }
  };
  window.eval(read("portal/portal-staff-access.js"));
  doc.dispatchEvent(new window.CustomEvent("ra:permissions-loaded"));
  await new Promise(resolve => setImmediate(resolve));
  const submit = async () => {
    get("invite-name").value = "Fictional Teammate";
    get("invite-email").value = "fixture@example.invalid";
    get("invite-phone").value = "2125550100";
    get("invite-form").requestSubmit();
    await new Promise(resolve => setImmediate(resolve));
  };
  return { get, submit, calls };
}

test("Invite Staff sends exactly the displayed scope, including a restricted administrator", async t => {
  const { get, submit, calls } = await fixture(t);
  for (const [role, scope] of [
    ["coach", "assigned"], ["coach", "none"], ["coach", "all"], ["admin", "none"],
    ["financial", "none"], ["financial", "all"], ["support", "all"]
  ]) {
    get("invite-button").click();
    assert.equal(get("invite-contact-scope").value, "assigned");
    get("invite-role").value = role;
    get("invite-contact-scope").value = scope;
    const previous = calls.length;
    await submit();
    assert.equal(calls.length, previous + 1);
    assert.equal(calls.at(-1).name, "staff-management");
    assert.equal(calls.at(-1).action, "invite");
    assert.equal(calls.at(-1).role, role);
    assert.equal(calls.at(-1).contact_scope, scope);
    get("invite-modal").querySelector("[data-staff-invite-close]").click();
  }
});

test("a missing staff scope cannot silently use the server default", async t => {
  const { get, submit, calls } = await fixture(t);
  get("invite-button").click();
  get("invite-role").value = "admin";
  get("invite-contact-scope").selectedIndex = -1;
  await submit();
  assert.deepEqual(calls, []);
  assert.match(get("invite-status").textContent, /scope/i);
  assert.equal(get("invite-form").querySelector('[type="submit"]').disabled, false);
});

test("the separate Advocate invitation never submits a staff scope", async t => {
  const { get, submit, calls } = await fixture(t);
  get("advocate-invite-button").click();
  assert.ok(get("invite-contact-scope").closest("label").classList.contains("hidden"));
  await submit();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, "staff-advocate-onboarding");
  assert.equal(Object.hasOwn(calls[0], "contact_scope"), false);
});

test("staff without management permission cannot open or submit an invitation", async t => {
  const { get, submit, calls } = await fixture(t, false);
  get("invite-button").click();
  assert.equal(get("invite-modal").getAttribute("aria-hidden"), "true");
  await submit();
  assert.deepEqual(calls, []);
});
