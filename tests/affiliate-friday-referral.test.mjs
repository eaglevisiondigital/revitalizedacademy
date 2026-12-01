import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import referral from "../netlify/functions/affiliate-friday-referral.mjs";
import { sha256, touchCookie } from "../netlify/functions/_shared/affiliate-referral-cookie.mjs";

const origin = "https://revitalizedacademy.com";
const click = `${origin}/r/RVA-0123456789?to=vitality-roadmap`;
const start = `${origin}/api/affiliate-referral/vitality`;
const secret = "a synthetic proxy key for unit tests";
const context = {
  site: { id: "ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06" },
  deploy: { context: "production" },
  params: { code: "RVA-0123456789" },
};

function configure(t) {
  const previous = globalThis.Netlify;
  const values = {
    RVA_AFFILIATE_ORIGIN: origin,
    RVA_AFFILIATE_REFERRALS_ENABLED: "true",
    RVA_AFFILIATE_FORM_PROXY_SECRET: secret,
    RVA_HHL_SUPABASE_SERVICE_ROLE_KEY: "synthetic-server-key",
  };
  globalThis.Netlify = { env: { get: (key) => values[key] } };
  t.after(() => { globalThis.Netlify = previous; });
}

test("records the destination and only stores a hash of the issued cookie", async (t) => {
  configure(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({
    state: "issued", expires_at: "2030-11-20T12:00:00Z",
  }));
  const response = await referral(new Request(click), context);
  const cookie = response.headers.get("Set-Cookie");
  const token = cookie.split(";")[0].slice(touchCookie.length + 1);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("Location"), "/consult.html");
  assert.equal(response.headers.get("Referrer-Policy"), "no-referrer");
  assert.match(cookie, /Path=\/; Secure; HttpOnly; SameSite=Lax/);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.match(url, /\/rest\/v1\/rpc\/affiliate_referral_touch$/);
  assert.deepEqual(JSON.parse(options.body), { p_data: {
    code: context.params.code,
    destination_key: "vitality-roadmap",
    prior_hash: null,
    next_hash: sha256(token),
  } });
  assert.ok(!options.body.includes(token));
});

test("keeps a valid first touch without renewing or replacing its cookie", async (t) => {
  configure(t);
  const token = "a".repeat(64);
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    assert.equal(JSON.parse(options.body).p_data.prior_hash, sha256(token));
    return Response.json({ state: "retained" });
  });
  const response = await referral(new Request(click, { headers: { Cookie: `${touchCookie}=${token}` } }), context);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("Set-Cookie"), null);
});

test("authenticates the Vitality start proxy using the deployed Edge signature format", async (t) => {
  configure(t);
  const raw = JSON.stringify({ action: "start" });
  const token = "a".repeat(64);
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.match(url, /\/functions\/v1\/vitality-resume$/);
    const stamp = options.headers["X-RVA-Affiliate-Timestamp"];
    const hash = options.headers["X-RVA-Affiliate-Touch"];
    assert.equal(hash, sha256(token));
    assert.equal(options.headers["X-RVA-Affiliate-Signature"],
      createHmac("sha256", secret).update(`${stamp}\n${hash}\n${sha256(raw)}`).digest("hex"));
    assert.equal(options.body, raw);
    return Response.json({ ok: true });
  });
  const response = await referral(new Request(start, {
    method: "POST", body: raw, headers: {
      Origin: origin,
      "Content-Type": "application/json",
      Cookie: `${touchCookie}=${token}`,
      "X-RVA-Affiliate-Touch": "untrusted",
    },
  }), context);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
});

test("holds referral writes outside production and rejects off-site start and redirect inputs", async (t) => {
  configure(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({}));
  assert.equal((await referral(new Request(click), { ...context, deploy: { context: "deploy-preview" } })).status, 404);
  assert.equal((await referral(new Request(click.replace("vitality-roadmap", "https://example.com")), context)).status, 404);
  assert.equal((await referral(new Request(start, { method: "POST", headers: { Origin: "https://example.com" } }), context)).status, 403);
  assert.equal(fetch.mock.callCount(), 0);
});
