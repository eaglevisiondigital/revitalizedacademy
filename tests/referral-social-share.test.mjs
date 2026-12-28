import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { JSDOM } from "jsdom";
import socialShare, { config } from "../netlify/edge-functions/referral-social-share.js";
import referral from "../netlify/functions/affiliate-friday-referral.mjs";
import { sha256, touchCookie } from "../netlify/functions/_shared/affiliate-referral-cookie.mjs";

const origin = "https://revitalizedacademy.com";
const code = "RVA-0123456789";
const referralPath = `/r/${code}`;
const crawler = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";
const context = {
  site: { id: "ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06" },
  deploy: { context: "production" },
  params: { code },
};

function configure(t, overrides = {}) {
  const previous = globalThis.Netlify;
  const values = {
    RVA_AFFILIATE_ORIGIN: origin,
    RVA_AFFILIATE_REFERRALS_ENABLED: "true",
    RVA_HHL_SUPABASE_SERVICE_ROLE_KEY: "synthetic-server-key",
    ...overrides,
  };
  globalThis.Netlify = { env: { get: (key) => values[key] } };
  t.after(() => { globalThis.Netlify = previous; });
}

function crawlerRequest(path = referralPath, agent = crawler, method = "GET") {
  return new Request(new URL(path, origin), { method, headers: { "User-Agent": agent } });
}

test("renders a complete branded card for each referral destination", async (t) => {
  configure(t);
  const fetch = t.mock.method(globalThis, "fetch", () => assert.fail("A crawler should never write a touch"));
  const destinations = [
    ["website", "", "ReVitalized Academy"],
    ["website", "to=&", "ReVitalized Academy"],
    ["website", "to=website&", "ReVitalized Academy"],
    ["health-hope-live", "to=health-hope-live&", "Health & Hope Live | ReVitalized Academy"],
    ["vitality-roadmap", "to=vitality-roadmap&", "Free Vitality Roadmap | ReVitalized Academy"],
  ];
  for (const [destination, query, title] of destinations) {
    const response = await socialShare(crawlerRequest(`${referralPath}?${query}fbclid=fixture&utm_source=social`), context);
    assert.equal(response?.status, 200, destination);
    assert.equal(response.headers.get("Content-Type"), "text/html; charset=utf-8");
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    assert.match(response.headers.get("Vary"), /\bUser-Agent\b/i);
    assert.equal(response.headers.get("Referrer-Policy"), "no-referrer");
    assert.equal(response.headers.get("Set-Cookie"), null);
    assert.equal(response.headers.get("Location"), null);

    const { document } = new JSDOM(await response.text()).window;
    const property = (name) => document.head.querySelector(`meta[property="${name}"]`)?.content;
    const named = (name) => document.head.querySelector(`meta[name="${name}"]`)?.content;
    const canonical = new URL(referralPath, origin);
    if (destination !== "website") canonical.searchParams.set("to", destination);
    const image = `${origin}/assets/social-share/${destination}.png`;

    assert.equal(property("og:title"), title);
    assert.ok(property("og:description")?.trim());
    assert.equal(property("og:type"), "website");
    assert.equal(property("og:site_name"), "ReVitalized Academy");
    assert.equal(property("og:url"), canonical.href);
    assert.equal(document.head.querySelector('link[rel="canonical"]')?.href, canonical.href);
    assert.equal(document.querySelector("main a")?.href, canonical.href);
    assert.equal(property("og:image"), image);
    assert.equal(property("og:image:type"), "image/png");
    assert.equal(property("og:image:width"), "1254");
    assert.equal(property("og:image:height"), "1254");
    assert.ok(property("og:image:alt")?.trim());
    assert.equal(named("twitter:card"), "summary_large_image");
    assert.equal(named("twitter:title"), title);
    assert.equal(named("twitter:description"), property("og:description"));
    assert.equal(named("twitter:image"), image);
    assert.equal(named("twitter:image:alt"), property("og:image:alt"));
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test("serves social crawler cards on GET and passes HEAD through", async (t) => {
  configure(t);
  const fetch = t.mock.method(globalThis, "fetch", () => assert.fail("A crawler should never write a touch"));
  assert.deepEqual(config.methods, ["GET"]);
  for (const agent of [crawler, "Facebot", "Twitterbot/1.0", "LinkedInBot", "LinkedInBot/1.0",
    "Slackbot-LinkExpanding 1.0", "Discordbot/2.0", "TelegramBot (like TwitterBot)",
    "meta-externalagent/1.1", "meta-externalfetcher/1.1"]) {
    const get = await socialShare(crawlerRequest(referralPath, agent), context);
    const head = await socialShare(crawlerRequest(referralPath, agent, "HEAD"), context);
    assert.equal(get?.status, 200, agent);
    assert.equal(head, undefined, agent);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test("serves the destination share image to Signal and WhatsApp", async (t) => {
  configure(t);
  const agents = [
    "Signal/7.0",
    "Signal-Android/7.0",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Signal/7.0",
    "Preview-sIgNaL-iOS/7.0",
    "WhatsApp/2.0",
    "Preview-wHaTsApP-iOS/2.0",
  ];
  const destinations = [
    ["", "website"],
    ["?to=health-hope-live", "health-hope-live"],
    ["?to=vitality-roadmap", "vitality-roadmap"],
  ];
  for (const agent of agents) {
    for (const [query, destination] of destinations) {
      const response = await socialShare(crawlerRequest(`${referralPath}${query}`, agent), context);
      const description = `${agent} requesting ${destination}`;
      assert.equal(response?.status, 200, description);
      const { document } = new JSDOM(await response.text()).window;
      const image = document.head.querySelector('meta[property="og:image"]')?.content;
      assert.equal(image, `${origin}/assets/social-share/${destination}.png`, description);
    }
  }
});

test("leaves ineligible requests to the existing routing", async (t) => {
  configure(t);
  for (const target of ["/", "/r/not-a-code", `${referralPath}/extra`, "/api/affiliate-referral/vitality",
    `${referralPath}?to=https://example.invalid`, `${referralPath}?to=website&to=vitality-roadmap`,
    `${referralPath}?next_hash=untrusted`,
    `https://example.invalid${referralPath}`]) {
    assert.equal(await socialShare(crawlerRequest(target), context), undefined, target);
  }
  assert.equal(await socialShare(crawlerRequest(referralPath, "Mozilla/5.0 NotTwitterbot/1.0"), context), undefined);
  assert.equal(await socialShare(crawlerRequest(referralPath, crawler, "POST"), context), undefined);
  assert.equal(await socialShare(crawlerRequest(), { ...context, deploy: { context: "deploy-preview" } }), undefined);
  assert.equal(await socialShare(crawlerRequest(), { ...context, site: { id: "other-site" } }), undefined);
});

test("keeps the existing referral origin and enablement gates", async (t) => {
  configure(t, { RVA_AFFILIATE_ORIGIN: "https://example.invalid" });
  assert.equal(await socialShare(crawlerRequest(), context), undefined);
});

test("passes through when advocate referrals are disabled", async (t) => {
  configure(t, { RVA_AFFILIATE_REFERRALS_ENABLED: "false" });
  assert.equal(await socialShare(crawlerRequest(), context), undefined);
});

test("redirects a plain browser to the default referral destination", async (t) => {
  configure(t);
  t.mock.method(globalThis, "fetch", async () => Response.json({
    state: "issued", expires_at: "2030-11-20T12:00:00Z",
  }));
  const browser = crawlerRequest(referralPath, "Mozilla/5.0");
  assert.equal(await socialShare(browser, context), undefined);
  const response = await referral(browser, context);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("Location"), "/");
});

test("allows browser redirects, touch attribution, and first-touch retention to run as before", async (t) => {
  configure(t);
  const expires = "2030-11-20T12:00:00Z";
  const touches = new Map();
  const fetch = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.match(url, /\/rest\/v1\/rpc\/affiliate_referral_touch$/);
    assert.equal(options.method, "POST");
    const { p_data: touch } = JSON.parse(options.body);
    if (touches.has(touch.prior_hash)) return Response.json({ state: "retained" });
    touches.set(touch.next_hash, touch);
    return Response.json({ state: "issued", expires_at: expires });
  });
  const browser = new Request(`${origin}${referralPath}?to=vitality-roadmap`, {
    headers: { "User-Agent": "Mozilla/5.0" },
  });
  assert.equal(await socialShare(browser, context), undefined);
  assert.equal(fetch.mock.callCount(), 0);
  const issued = await referral(browser, context);
  assert.equal(issued.status, 303);
  assert.equal(issued.headers.get("Location"), "/consult.html");
  const cookie = issued.headers.get("Set-Cookie");
  assert.match(cookie, /; Path=\/; Secure; HttpOnly; SameSite=Lax; Expires=/);
  const [cookiePair] = cookie.split(";");
  assert.match(cookiePair, new RegExp(`^${touchCookie}=[a-f0-9]{64}$`));
  const hash = sha256(cookiePair.slice(touchCookie.length + 1));
  assert.deepEqual([...touches.values()], [{
    code, destination_key: "vitality-roadmap", prior_hash: null, next_hash: hash,
  }]);

  const followUp = new Request(`${origin}${referralPath}?to=health-hope-live`, {
    headers: { "User-Agent": "Mozilla/5.0", Cookie: cookiePair },
  });
  assert.equal(await socialShare(followUp, context), undefined);
  const retained = await referral(followUp, context);
  assert.equal(retained.status, 303);
  assert.equal(retained.headers.get("Location"), "/health-hope-live");
  assert.equal(retained.headers.get("Set-Cookie"), null);
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal(JSON.parse(fetch.mock.calls[1].arguments[1].body).p_data.prior_hash, hash);
  assert.equal(touches.size, 1);
});

test("all advertised share images match the MK11 invitation and original campaign PNGs", async () => {
  const hashes = {
    website: "ea03d8a5e922d4046257290bc505d5793a929c11d197d999038aaddecfb646f0",
    "health-hope-live": "3aa85d3042585f4f29dd536a5a10461b5cd765d5806d36b801f6f2912bd57507",
    "vitality-roadmap": "5230c82fa48dd667bcbc72a3662304ea175f25923b4e96f177a6b2dcc3c908b5",
  };
  for (const [destination, hash] of Object.entries(hashes)) {
    const bytes = await readFile(new URL(`../assets/social-share/${destination}.png`, import.meta.url));
    assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", destination);
    assert.equal(bytes.toString("ascii", 12, 16), "IHDR", destination);
    assert.equal(bytes.readUInt32BE(16), 1254, destination);
    assert.equal(bytes.readUInt32BE(20), 1254, destination);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), hash, destination);
  }
});
