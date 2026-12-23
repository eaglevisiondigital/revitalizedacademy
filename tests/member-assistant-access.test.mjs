import assert from "node:assert/strict";
import { test } from "node:test";
import { memberAssistantAccess } from "../netlify/lib/member-assistant-access.mjs";

const project = {
  supabaseUrl: "https://ferlxtisjxdvkjkgkqiy.supabase.co",
  supabaseKey: "sb_publishable_preview_fixture",
};
const user = {
  id: "d5ed8895-05dd-4157-9fb7-b1d4d922c74d",
  email_confirmed_at: "2026-12-01T00:00:00Z",
  is_anonymous: false,
};
const advisor = { available: false, status: "generation_unavailable", history: [] };
const token = "Bearer signed-in-fixture";

async function access({ authorization = token, binding = project, responses = [] } = {}) {
  const calls = [];
  const request = new Request("https://preview.example.invalid/api/member-assistant?contact_id=other", {
    method: "POST", headers: { ...(authorization && { Authorization: authorization }), "X-Role": "owner" },
    body: JSON.stringify({ question: "Private question", membership_id: "other" }),
  });
  const status = await memberAssistantAccess(request, binding, async (url, init) => {
    const result = responses[calls.length];
    calls.push({ url, ...init });
    if (result instanceof Error) throw result;
    return result instanceof Response ? result : Response.json(result);
  });
  return { status, calls };
}

test("a paid member needs the Advisor entitlement on each question, with no identity override", async () => {
  for (const state of [advisor, { ...advisor, status: "knowledge_unavailable" }]) {
    const { status, calls } = await access({ responses: [user, true, state] });
    assert.equal(status, 200);
    assert.deepEqual(calls.map(c => c.url), [
      "/auth/v1/user", "/rest/v1/rpc/member_paid_access_allowed", "/rest/v1/rpc/get_my_ai_coach_chat",
    ].map(path => project.supabaseUrl + path));
    for (const [index, call] of calls.entries()) {
      assert.deepEqual(call.headers, {
        apikey: project.supabaseKey, Authorization: token, ...(index && { "Content-Type": "application/json" }),
      });
      assert.equal(call.method ?? "GET", index ? "POST" : "GET");
      assert.equal(call.body, index ? "{}" : undefined);
      assert.equal(call.redirect, "error");
      assert.equal(call.cache, "no-store");
      assert.ok(call.signal instanceof AbortSignal);
    }
  }
  const revoked = await access({ responses: [user, true, new Response(null, { status: 403 })] });
  assert.equal(revoked.status, 403);
  assert.equal(revoked.calls.length, 3);
});

test("invalid credentials and non-TEST or privileged bindings are never forwarded", async () => {
  for (const authorization of [null, "Basic secret", "Bearer a, Bearer b", "Bearer " + "a".repeat(8193)]) {
    assert.deepEqual(await access({ authorization }), { status: 401, calls: [] });
  }
  for (const binding of [null, {}, { ...project, supabaseKey: "sb_secret_fixture" },
    { ...project, supabaseUrl: project.supabaseUrl + ".example.invalid" }]) {
    assert.deepEqual(await access({ binding }), { status: 503, calls: [] });
  }
});

test("anonymous, unconfirmed and invalid identities cannot reach membership checks", async () => {
  for (const identity of [null, {}, { ...user, is_anonymous: true }, { ...user, email_confirmed_at: null },
    { ...user, id: "invalid" }, new Response(null, { status: 401 })]) {
    const result = await access({ responses: [identity] });
    assert.equal(result.status, 401);
    assert.equal(result.calls.length, 1);
  }
});

test("a lead, suspended member or staff session without paid access is denied before Advisor", async () => {
  for (const paid of [false, null, "true", [true], { allowed: true }, new Response(null, { status: 403 })]) {
    const result = await access({ responses: [user, paid] });
    assert.equal(result.status, 403);
    assert.equal(result.calls.length, 2);
  }
});

test("an outage or an unexpected Advisor contract cannot grant access", async () => {
  for (const responses of [
    [new Error("offline")], [user, new Response("not JSON")], [user, true, new Response(null, { status: 404 })],
    [user, true, null], [user, true, { ...advisor, available: true }], [user, true, { ...advisor, status: "denied" }],
  ]) {
    const result = await access({ responses });
    assert.equal(result.status, 503);
    assert.equal(result.calls.length, responses.length);
  }
});
