import assert from "node:assert/strict";
import test from "node:test";
import office, { config } from "../netlify/functions/affiliate-friday-office.mjs";

const origin = "https://revitalizedacademy.com";
const context = { deploy: { context: "production" } };
const authorization = "Bearer test-session";
const actor = "11111111-1111-4111-8111-111111111111";
const verifiedUser = { id: actor, email_confirmed_at: "2026-11-30T00:00:00.000Z" };
const session = {
  access: "limited",
  profile: { referral_code: "RVA-0123456789" },
  capabilities: ["contacts", "tasks", "personal_links"],
};

function configure(t) {
  const values = {
    RVA_AFFILIATE_OFFICE_ENABLED: "true",
    RVA_AFFILIATE_OFFICE_SUPABASE_URL: "https://test.supabase.co",
    RVA_AFFILIATE_OFFICE_SUPABASE_PUBLIC_KEY: "test-publishable-key",
  };
  const previous = globalThis.Netlify;
  globalThis.Netlify = { env: { get: (key) => values[key] } };
  t.after(() => { globalThis.Netlify = previous; });
}

test("passes a signed-in advocate's session to the production RPC", async (t) => {
  configure(t);
  const rpc = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.headers.Authorization, authorization);
    if (url.pathname === "/auth/v1/user") return Response.json(verifiedUser);
    assert.equal(url.pathname, "/rest/v1/rpc/affiliate_friday_operation");
    assert.deepEqual(JSON.parse(options.body), {
      p_action: "session",
      p_input: {},
      p_idempotency_key: null,
    });
    return Response.json(session);
  });
  const response = await office(new Request(origin + config.path[0], {
    headers: { Authorization: authorization },
  }), { ...context, requestId: "provider-request-123" });
  assert.equal(rpc.mock.callCount(), 2);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await response.json(), {
    schema_version: 1, subject_user_id: actor, request_id: "provider-request-123", data: session,
  });
});

test("keeps database authorization failures distinct from upstream failures", async (t) => {
  configure(t);
  t.mock.method(globalThis, "fetch", async url => url.pathname === "/auth/v1/user"
    ? Response.json(verifiedUser) : Response.json({ code: "42501" }, { status: 403 }));
  const request = new Request(origin + config.path[0], { headers: { Authorization: authorization } });
  assert.equal((await office(request, context)).status, 403);
  globalThis.fetch.mock.mockImplementation(async url => url.pathname === "/auth/v1/user"
    ? Response.json(verifiedUser) : Response.json({ code: "unexpected" }, { status: 500 }));
  assert.equal((await office(request, context)).status, 503);
});

test("does not send anonymous or unconfigured preview requests upstream", async (t) => {
  const rpc = t.mock.method(globalThis, "fetch", async () => Response.json(session));
  assert.equal((await office(new Request(origin + config.path[0]), context)).status, 401);
  const authenticated = new Request(origin + config.path[0], { headers: { Authorization: authorization } });
  assert.equal((await office(authenticated, { deploy: { context: "deploy-preview" } })).status, 503);
  assert.equal(rpc.mock.callCount(), 0);
});

test("uses the URL contact ID and forwards the write idempotency key", async (t) => {
  configure(t);
  const contactId = "01234567-89ab-cdef-0123-456789abcdef";
  const rpc = t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url.pathname === "/auth/v1/user") return Response.json(verifiedUser);
    assert.deepEqual(JSON.parse(options.body), {
      p_action: "contacts.update",
      p_input: { contact_id: contactId, follow_up_status: "contacted" },
      p_idempotency_key: "request-0123",
    });
    return Response.json({ id: contactId });
  });
  const response = await office(new Request(origin + "/api/affiliate-office/contacts/" + contactId, {
    method: "PATCH",
    headers: { Authorization: authorization, "Idempotency-Key": "request-0123" },
    body: JSON.stringify({ contact_id: "body-id", follow_up_status: "contacted" }),
  }), { ...context, params: { contactId } });
  assert.equal(rpc.mock.callCount(), 2);
  assert.equal(response.status, 200);
});

const previewProject = "https://ferlxtisjxdvkjkgkqiy.supabase.co";
const activeMembership = { state: "active", status: 200 };
const unavailableMemberships = ["pending", "suspended", "revoked"].map((state) => ({ state, status: 403 }));

for (const membership of [activeMembership, ...unavailableMemberships]) {
  test(`session route forwards the preview fixture and returns HTTP ${membership.status} for the mocked ${membership.state} decision`, async (t) => {
    const previous = globalThis.Netlify;
    const values = {
      RVA_AFFILIATE_OFFICE_ENABLED: "true",
      RVA_AFFILIATE_OFFICE_SUPABASE_URL: previewProject,
      RVA_AFFILIATE_OFFICE_SUPABASE_PUBLIC_KEY: "test-publishable-key",
    };
    globalThis.Netlify = { env: { get: (key) => values[key] } };
    t.after(() => { globalThis.Netlify = previous; });

    const fixture = `Bearer local-${membership.state}-fixture`;
    const rpc = t.mock.method(globalThis, "fetch", async (url, options) => {
      assert.equal(url.origin, previewProject);
      assert.equal(options.headers.Authorization, fixture);
      if (url.pathname === "/auth/v1/user") return Response.json(verifiedUser);
      if (url.pathname === "/rest/v1/rpc/get_my_staff_access") return Response.json([]);
      assert.equal(url.pathname, "/rest/v1/rpc/affiliate_friday_operation");
      assert.deepEqual(JSON.parse(options.body), {
        p_action: "session",
        p_input: {},
        p_idempotency_key: null,
      });
      return membership === activeMembership
        ? Response.json(session)
        : Response.json({ code: "42501" }, { status: 403 });
    });

    const request = new Request(`https://preview.example.invalid${config.path[0]}`, {
      headers: { Authorization: fixture },
    });
    const response = await office(request, { deploy: { context: "deploy-preview" } });
    assert.equal(rpc.mock.callCount(), membership === activeMembership ? 2 : 3);
    assert.equal(response.status, membership.status);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    const body = await response.json();
    if (membership === activeMembership) {
      assert.equal(body.schema_version, 1);
      assert.equal(body.subject_user_id, actor);
      assert.deepEqual(body.data, session);
    } else assert.deepEqual(body, { error: "affiliate_access_unavailable" });
  });
}
