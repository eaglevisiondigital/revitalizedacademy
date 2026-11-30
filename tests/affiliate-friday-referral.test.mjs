import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import referral, { config } from "../netlify/functions/affiliate-friday-referral.mjs";
import { sha256, touchCookie } from "../netlify/functions/_shared/affiliate-referral-cookie.mjs";

const origin = "https://revitalizedacademy.com";
const click = `${origin}/r/RVA-0123456789?to=vitality-roadmap`;
const start = `${origin}/api/affiliate-referral/vitality`;
const secret = "a synthetic proxy key for unit tests";
const context = {
  requestId: "synthetic-netlify-request-id",
  site: { id: "ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06" },
  deploy: { context: "production" },
  params: { code: "RVA-0123456789" },
};

function configure(t, overrides = {}) {
  const previous = globalThis.Netlify;
  const values = {
    RVA_AFFILIATE_ORIGIN: origin,
    RVA_AFFILIATE_REFERRALS_ENABLED: "true",
    RVA_AFFILIATE_FORM_PROXY_SECRET: secret,
    RVA_HHL_SUPABASE_SERVICE_ROLE_KEY: "synthetic-server-key",
    ...overrides,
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

test("records an eligible code for each supported destination without forwarding social tracking parameters", async (t) => {
  configure(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ state: "retained" }));
  const destinations = [
    ["website", "/"],
    ["health-hope-live", "/health-hope-live"],
    ["vitality-roadmap", "/consult.html"],
  ];
  for (const [index, [destination, location]] of destinations.entries()) {
    const code = `RVA-000000000${index}`;
    const url = new URL(`/r/${code}`, origin);
    url.searchParams.set("fbclid", "synthetic-social-tracking-value");
    if (destination !== "website") url.searchParams.set("to", destination);
    const response = await referral(new Request(url), { ...context, params: { code } });
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("Location"), location);
    const [, options] = fetch.mock.calls[index].arguments;
    const { p_data: data } = JSON.parse(options.body);
    assert.deepEqual(Object.keys(data).sort(), ["code", "destination_key", "next_hash", "prior_hash"]);
    assert.equal(data.code, code);
    assert.equal(data.destination_key, destination);
    assert.match(data.next_hash, /^[a-f0-9]{64}$/);
  }
  assert.equal(fetch.mock.callCount(), destinations.length);
});

test("preserves attribution for both social query patterns observed in the referral incident", async (t) => {
  configure(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({
    state: "issued", expires_at: "2030-11-20T12:00:00Z",
  }));
  for (const decoration of [
    "&fbclid=synthetic",
    "&fbclid=synthetic&utm_source=facebook&utm_medium=social&utm_campaign=synthetic",
    ...["dclid", "gbraid", "wbraid", "twclid", "li_fat_id", "igshid"].map(key => `&${key}=synthetic`),
  ]) {
    const response = await referral(new Request(click + decoration), context);
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("Location"), "/consult.html");
    assert.ok(response.headers.get("Set-Cookie")?.startsWith(touchCookie + "="));
    const [, options] = fetch.mock.calls.at(-1).arguments;
    const { p_data } = JSON.parse(options.body);
    assert.deepEqual(Object.keys(p_data).sort(), ["code", "destination_key", "next_hash", "prior_hash"]);
    assert.equal(p_data.destination_key, "vitality-roadmap");
    assert.match(p_data.next_hash, /^[a-f0-9]{64}$/);
  }
  assert.equal(fetch.mock.callCount(), 8);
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

test("preserves the site, deploy and origin gates and rejects off-site Vitality starts", async (t) => {
  configure(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({}));
  for (const [url, netlifyContext] of [
    [click, { ...context, deploy: { context: "deploy-preview" } }],
    [click, { ...context, site: { id: "other-site" } }],
    [click.replace(origin, "https://example.invalid"), context],
  ]) {
    await assertUnattributedRedirect(await referral(new Request(url), netlifyContext), "/consult.html");
  }
  assert.equal((await referral(new Request(start, { method: "POST", headers: { Origin: "https://example.com" } }), context)).status, 403);
  const response = await referral(new Request(start), context);
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "referral_unavailable" });
  assert.equal(fetch.mock.callCount(), 0);
});

test("only a configured first-party deploy preview uses the separate preview RPC credential", async (t) => {
  const previewOrigin = "https://100000000000000000000000--revitalizedacademy.netlify.app";
  const previewClick = click.replace(origin, previewOrigin);
  const previewContext = { ...context, deploy: { context: "deploy-preview" } };
  configure(t, {
    RVA_AFFILIATE_PREVIEW_ORIGIN: previewOrigin,
    RVA_AFFILIATE_PREVIEW_SERVICE_ROLE_KEY: "synthetic-preview-key",
  });
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({
    state: "issued", expires_at: "2030-11-20T12:00:00Z",
  }));
  await assertUnattributedRedirect(await referral(new Request(previewClick), context), "/consult.html");
  await assertUnattributedRedirect(await referral(new Request(
    previewClick.replace("100000000000000000000000", "200000000000000000000000"),
  ), previewContext), "/consult.html");
  const offSiteStart = new Request(start.replace(origin, previewOrigin), { method: "POST" });
  assert.equal((await referral(offSiteStart, previewContext)).status, 404);
  assert.equal(fetch.mock.callCount(), 0);

  const response = await referral(new Request(previewClick), previewContext);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("Location"), "/consult.html");
  assert.equal(response.headers.get("Set-Cookie")?.split("=")[0], touchCookie);
  assert.equal(fetch.mock.callCount(), 1);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, "https://ferlxtisjxdvkjkgkqiy.supabase.co/rest/v1/rpc/affiliate_referral_touch");
  assert.equal(options.headers.Authorization, "Bearer synthetic-preview-key");
});

async function assertUnattributedRedirect(response, location) {
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("Location"), location);
  assert.equal(response.headers.get("Set-Cookie"), null);
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  assert.equal(response.headers.get("Referrer-Policy"), "no-referrer");
  assert.equal(await response.text(), "");
}

test("sends malformed and unsupported links to allowlisted pages without touching the RPC", async (t) => {
  configure(t);
  const warn = t.mock.method(console, "warn", () => {});
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw new Error("unexpected RPC"); });
  const invalidCode = "synthetic-malformed-code";
  const badContext = { ...context, params: { code: invalidCode } };
  const badCode = await referral(new Request(click.replace(context.params.code, invalidCode)), badContext);
  await assertUnattributedRedirect(badCode, "/consult.html");
  for (const input of ["https://example.invalid", "//example.invalid", "__proto__", ""]) {
    const response = await referral(new Request(click.replace("vitality-roadmap", encodeURIComponent(input))), context);
    await assertUnattributedRedirect(response, "/");
  }
  assert.equal(fetch.mock.callCount(), 0);
  assert.deepEqual(warn.mock.calls.map(({ arguments: args }) => [args[0], args[1].reason, args[1].destination]), [
    ["affiliate_referral_click_rejected", "invalid_code_format", "vitality-roadmap"],
    ...Array.from({ length: 4 }, () => ["affiliate_referral_click_rejected", "unsupported_destination", "website"]),
  ]);
  const logged = JSON.stringify(warn.mock.calls.map(call => call.arguments));
  assert.ok(!logged.includes(invalidCode) && !logged.includes("example.invalid"));
});

test("sends malformed attribution parameters and click POSTs to an empty 303 before contacting the RPC", async (t) => {
  configure(t);
  const warn = t.mock.method(console, "warn", () => {});
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw new Error("unexpected RPC"); });
  const cases = [
    ["&next_hash=bad", "unexpected_referral_hash"],
    ["&extra=private", "unsupported_referral_parameter"],
    ["&to=website", "ambiguous_referral_parameters"],
    ["&item=website", "unsupported_share_item"],
    ["&item=not-in-catalog", "unsupported_share_item"],
  ];
  for (const [query, reason] of cases) {
    await assertUnattributedRedirect(await referral(new Request(click + query), context), "/consult.html");
    assert.equal(warn.mock.calls.at(-1).arguments[1].reason, reason);
  }
  await assertUnattributedRedirect(await referral(new Request(click, { method: "POST" }), context), "/consult.html");
  assert.equal(warn.mock.calls.at(-1).arguments[1].reason, "unsupported_referral_method");
  assert.equal(fetch.mock.callCount(), 0);
});

test("matches missing and multi-segment referral paths and accepts HEAD without attribution", async (t) => {
  configure(t);
  t.mock.method(console, "warn", () => {});
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw new Error("unexpected RPC"); });
  const routes = config.path.map(pathname => new URLPattern({ pathname }));
  for (const pathname of ["/r", "/r/", "/r/RVA-0123456789/extra", "/r/%C0"]) {
    assert.ok(routes.some(route => route.test({ pathname })), pathname);
    await assertUnattributedRedirect(await referral(new Request(origin + pathname + "?to=health-hope-live"), context),
      "/health-hope-live");
  }
  assert.ok(config.method.includes("HEAD"));
  await assertUnattributedRedirect(await referral(new Request(click, { method: "HEAD" }), context), "/consult.html");
  assert.equal(fetch.mock.callCount(), 0);
});

test("serves item-specific previews to social crawlers and submits browser visits to authority", async (t) => {
  configure(t);
  t.mock.method(console, "warn", () => {});
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({
    state: "issued", expires_at: "2030-11-20T12:00:00Z",
  }));
  const item = `${origin}/r/RVA-0123456789?to=website&item=holistic-foundations`;
  for (const userAgent of ["facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)", "Twitterbot/1.0"]) {
    const headers = { "User-Agent": userAgent };
    for (const method of ["GET", "HEAD"]) {
      await assertUnattributedRedirect(await referral(new Request(item + "&utm_source=social", { method, headers }), context),
        "/share/holistic-foundations?ref=RVA-0123456789");
    }
    await assertUnattributedRedirect(await referral(new Request(item + "&item=programs", { headers }), context),
      "/plans.html#holistic-foundations");
  }
  assert.equal(fetch.mock.callCount(), 0);

  const visitor = await referral(new Request(item, { headers: { "User-Agent": "Mozilla/5.0" } }), context);
  assert.equal(visitor.status, 303);
  assert.equal(visitor.headers.get("Location"), "/plans.html#holistic-foundations");
  assert.match(visitor.headers.get("Set-Cookie"), new RegExp(`^${touchCookie}=`));
  assert.equal(fetch.mock.callCount(), 1);
  const [, options] = fetch.mock.calls[0].arguments;
  assert.equal(JSON.parse(options.body).p_data.destination_key, "website");
});

test("serves destination cards without touches for legacy referral crawler requests", async (t) => {
  configure(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw new Error("unexpected RPC"); });
  const paths = [
    ["", "website"],
    ["?to=website", "website"],
    ["?to=health-hope-live", "health-hope-live"],
    ["?to=vitality-roadmap", "vitality-roadmap"],
  ];
  for (const userAgent of ["facebookexternalhit/1.1", "Facebot", "Twitterbot/1.0"]) {
    for (const method of ["GET", "HEAD"]) {
      for (const [query, item] of paths) {
        const request = new Request(`${origin}/r/${context.params.code}${query}`, {
          method, headers: { "User-Agent": userAgent },
        });
        await assertUnattributedRedirect(await referral(request, context), `/share/${item}?ref=${context.params.code}`);
      }
    }
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test("keeps the intended page and emits scrubbed reasons across RPC rejection and response failures", async (t) => {
  const privateMarker = "synthetic-body-or-credential-do-not-log";
  const rejectedByRpc = (status, code, message) => () => Response.json({ code, message, details: privateMarker }, { status });
  const authorityRejected = rejectedByRpc(403, "42501", "referral_unavailable");
  const refusals = [
    ["revoked fixture", "rpc_role_or_authority_rejected", authorityRejected, 403],
    ["suspended fixture", "rpc_role_or_authority_rejected", authorityRejected, 403, "health-hope-live", "/health-hope-live"],
    ["pending fixture", "rpc_role_or_authority_rejected", authorityRejected, 403, "website", "/"],
    ["malformed next_hash rejection", "rpc_payload_rejected", rejectedByRpc(400), 400],
    ["non-service-role ACL rejection", "rpc_execute_permission_denied",
      rejectedByRpc(403, "42501", "permission denied for function affiliate_referral_touch"), 403],
    ["other forbidden response", "rpc_forbidden", () => new Response(privateMarker, { status: 403 }), 403],
    ["credential rejection", "rpc_authentication_rejected", rejectedByRpc(401), 401],
    ["RPC unavailable", "rpc_unavailable", rejectedByRpc(404), 404],
    ["RPC unexpected status", "rpc_unexpected_status", rejectedByRpc(500), 500],
    ["RPC transport failure", "rpc_request_failed", () => { throw new Error(privateMarker); }],
    ["malformed response", "rpc_invalid_response", () => new Response(privateMarker)],
    ["unexpected touch state", "rpc_unexpected_touch_state", () => Response.json(null)],
    ["invalid issued expiry", "rpc_invalid_expiry", () => Response.json({ state: "issued", expires_at: null })],
  ];
  for (const [name, reason, reply, status, destination = "vitality-roadmap", location = "/consult.html"] of refusals) {
    await t.test(name, async (subtest) => {
      configure(subtest);
      const warn = subtest.mock.method(console, "warn", () => {});
      const fetch = subtest.mock.method(globalThis, "fetch", async () => reply());
      const request = new Request(click.replace("vitality-roadmap", destination), {
        headers: { Cookie: `${touchCookie}=${"a".repeat(64)}` },
      });
      const response = await referral(request, context);
      await assertUnattributedRedirect(response, location);
      assert.equal(fetch.mock.callCount(), 1);
      assert.deepEqual(warn.mock.calls[0].arguments, [
        "affiliate_referral_click_rejected", { requestId: context.requestId, reason, destination, upstreamStatus: status },
      ]);
    });
  }
});

test("passes visitors to their intended page when attribution is unavailable by configuration", async (t) => {
  for (const [overrides, reason] of [
    [{ RVA_AFFILIATE_ORIGIN: undefined }, "referral_origin_unconfigured"],
    [{ RVA_AFFILIATE_REFERRALS_ENABLED: "false" }, "referrals_disabled"],
    [{ RVA_HHL_SUPABASE_SERVICE_ROLE_KEY: undefined }, "service_credential_unavailable"],
  ]) {
    await t.test(reason, async (subtest) => {
      configure(subtest, overrides);
      const warn = subtest.mock.method(console, "warn", () => {});
      const fetch = subtest.mock.method(globalThis, "fetch", async () => { throw new Error("unexpected RPC"); });
      await assertUnattributedRedirect(await referral(new Request(click), context), "/consult.html");
      assert.equal(fetch.mock.callCount(), 0);
      assert.deepEqual(warn.mock.calls[0].arguments, [
        "affiliate_referral_click_rejected", {
          requestId: context.requestId, reason, destination: "vitality-roadmap", upstreamStatus: undefined,
        },
      ]);
    });
  }
});
