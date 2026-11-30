import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, mkdir, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import sharp from "sharp";
import { JSDOM } from "jsdom";
import office from "../netlify/functions/affiliate-friday-office.mjs";
import referral from "../netlify/functions/affiliate-friday-referral.mjs";
import share from "../netlify/functions/social-share.mjs";
import healthHopeSocial from "../netlify/edge-functions/health-hope-social.ts";
import buildSocialSharing from "../scripts/build-social-share.cjs";
import { shareItem, socialShareItems } from "../lib/social-share.mjs";

const origin = "https://revitalizedacademy.com";
const preview = "https://rva-affiliate-friday-20261124.netlify.app";
const referralCode = "RVA-0000000000";
const required = ["og:title", "og:description", "og:image", "og:url", "og:type", "twitter:card"];

function metadata(html) {
  const doc = new JSDOM(html).window.document;
  return Object.fromEntries([...doc.querySelectorAll('head meta[property^="og:"], head meta[name^="twitter:"]')]
    .map(tag => [tag.getAttribute("property") ?? tag.getAttribute("name"), tag.content]));
}

test("both crawler agents receive complete, distinct server HTML for every catalog item", async () => {
  const images = new Set();
  for (const item of socialShareItems) {
    for (const agent of ["facebookexternalhit/1.1", "Twitterbot/1.0"]) {
      const request = new Request(`${preview}/share/${item.id}?ref=${referralCode}`, {
        headers: { "User-Agent": agent },
      });
      const response = share(request, { params: { item: item.id } });
      assert.equal(response.status, 200, item.id);
      assert.match(response.headers.get("Content-Type"), /^text\/html/);
      assert.equal(response.headers.get("Cache-Control"), "private, no-store");
      const html = await response.text();
      const tags = metadata(html);
      for (const tag of required) assert.ok(tags[tag], item.id + " " + tag);
      assert.equal(tags["twitter:card"], "summary_large_image");
      assert.equal(tags["og:url"], `${preview}/share/${item.id}?ref=${referralCode}`);
      assert.equal(tags["og:image"], `${preview}/assets/social-share/${item.id}.png`);
      assert.equal(tags["og:image:width"], "1200");
      assert.equal(tags["og:image:height"], "630");
      assert.doesNotMatch(tags["og:image"], /RVA-/);
      const doc = new JSDOM(html).window.document;
      const continuation = new URL(doc.getElementById("share-continue").getAttribute("href"), preview);
      assert.equal(continuation.pathname, `/r/${referralCode}`);
      assert.equal(continuation.searchParams.get("to"), item.destination);
      assert.equal(continuation.searchParams.get("item"), item.id);
      images.add(tags["og:image"]);
    }
  }
  assert.equal(images.size, socialShareItems.length);
});

test("personal share canonical and cache behavior keep consecutive referrals distinct", async () => {
  const id = "health-hope-live";
  const codes = ["RVA-0000000000", "RVA-1111111111"];
  for (const code of codes) {
    const url = `${preview}/share/${id}?ref=${code}`;
    const response = share(new Request(url, { headers: { "User-Agent": "facebookexternalhit/1.1" } }), {
      params: { item: id },
    });
    const doc = new JSDOM(await response.text()).window.document;
    assert.equal(doc.querySelector('link[rel="canonical"]').href, url);
    assert.equal(doc.querySelector('meta[property="og:url"]').content, url);
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    const other = codes.find(candidate => candidate !== code);
    assert.ok(!doc.documentElement.outerHTML.includes(other));
  }
});

test("share page rejects unknown items and ignores malformed referral codes", async () => {
  const unknown = share(new Request(origin + "/share/__proto__"), { params: { item: "__proto__" } });
  assert.equal(unknown.status, 303);
  assert.equal(unknown.headers.get("Location"), "/");
  assert.equal(await unknown.text(), "");
  const response = share(new Request(origin + "/share/longevity-matrix?ref=https%3A%2F%2Fevil.example"), {
    params: { item: "longevity-matrix" },
  });
  const doc = new JSDOM(await response.text()).window.document;
  assert.equal(doc.getElementById("share-continue").getAttribute("href"), "/#matrix");
});

test("build emits distinct 1200x630 PNGs and injects HTML tags in published pages", async () => {
  const root = path.resolve(import.meta.dirname, "..");
  const output = await mkdtemp(path.join(tmpdir(), "rva-share-build-"));
  try {
    await mkdir(path.join(output, "js"));
    for (const item of socialShareItems.filter(item => item.file && item.id !== "health-hope-live")) {
      await copyFile(path.join(root, item.file), path.join(output, item.file));
    }
    assert.equal(await buildSocialSharing(root, output), socialShareItems.length);
    assert.match(await readFile(path.join(output, "js/social-share-redirect.js"), "utf8"), /location.replace/);
    const contents = new Set();
    for (const item of socialShareItems) {
      const bytes = await readFile(path.join(output, `assets/social-share/${item.id}.png`));
      const { format, width, height } = await sharp(bytes).metadata();
      assert.deepEqual([format, width, height], ["png", 1200, 630]);
      assert.ok(bytes.length < 1024 * 1024, item.id);
      contents.add(bytes.toString("base64"));
      if (item.file && item.id !== "health-hope-live") {
        const html = await readFile(path.join(output, item.file), "utf8");
        const tags = metadata(html);
        for (const name of required) assert.ok(tags[name], item.id + " " + name);
        assert.equal(tags["og:image"], `${origin}/assets/social-share/${item.id}.png`);
      }
    }
    assert.equal(contents.size, socialShareItems.length);
    const roadmapCard = path.join(output, "assets/social-share/vitality-roadmap.png");
    const artwork = await sharp(roadmapCard).extract({ left: 810, top: 200, width: 220, height: 190 }).png().toBuffer();
    const { channels } = await sharp(artwork).stats();
    assert.ok(channels.some(channel => channel.stdev > 3), "Roadmap artwork renders inside its card");
    for (const item of socialShareItems.filter(entry => entry.path.includes("#"))) {
      const page = new URL(item.path, origin);
      const target = path.join(output, page.pathname === "/" ? "index.html" : page.pathname.slice(1));
      const doc = new JSDOM(await readFile(target, "utf8")).window.document;
      assert.ok(doc.getElementById(page.hash.slice(1)), item.path);
    }
  } finally {
    await rm(output, { recursive: true, force: true });
  }
});

test("Health & Hope overlay replaces stale metadata and preserves registration markup", async () => {
  const body = '<body><main id="register"><input name="session_id"></main></body>';
  const original = '<!doctype html><html><head><meta property="og:title" content="Stale"></head>' + body + '</html>';
  const response = await healthHopeSocial(new Request(preview + "/health-hope-live"), {
    next: async () => new Response(original, { headers: {
      "Content-Type": "text/html", "ETag": "stale", "Content-Length": "12", "X-Frame-Options": "SAMEORIGIN",
    } }),
  });
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("ETag"), null);
  assert.equal(response.headers.get("X-Frame-Options"), "SAMEORIGIN");
  assert.ok(html.includes(body));
  assert.equal((html.match(/property="og:title"/g) ?? []).length, 1);
  assert.equal(metadata(html)["og:image"], preview + "/assets/social-share/health-hope-live.png");
});

test("ordinary Share Center issuance returns item card while preserving backend RPC inputs", async t => {
  t.mock.method(globalThis, "fetch", async (_, options) => {
    const argumentsSent = JSON.parse(options.body);
    assert.equal(argumentsSent.p_action, "links.issue");
    const selected = argumentsSent.p_input.destination_path;
    assert.deepEqual(argumentsSent.p_input, { destination_path: selected });
    assert.match(argumentsSent.p_idempotency_key, /^[a-z0-9_-]{8,128}$/i);
    const destinationKey = selected === "/health-hope-live" ? "health-hope-live" :
      selected === "/consult.html" ? "vitality-roadmap" : "website";
    return Response.json({
      referral_code: referralCode,
      destination_path: selected,
      url: `${preview}/r/${referralCode}?to=${destinationKey}`,
    });
  });
  const previous = globalThis.Netlify;
  globalThis.Netlify = { env: { get: key => ({
    RVA_AFFILIATE_OFFICE_SUPABASE_URL: "https://example.invalid",
    RVA_AFFILIATE_OFFICE_SUPABASE_PUBLIC_KEY: "synthetic-public-key",
    RVA_AFFILIATE_OFFICE_ENABLED: "true",
  })[key] } };
  try {
    const cases = [
      ["website", { destination_path: "/" }],
      ["health-hope-live", { destination_path: "/health-hope-live" }],
      ["vitality-roadmap", { destination_path: "/consult.html" }],
      ...socialShareItems.map(item => [item.id, { share_item: item.id }]),
    ];
    for (const [id, payload] of cases) {
      const response = await office(new Request(preview + "/api/affiliate-office/links", {
        method: "POST",
        headers: { Authorization: "Bearer synthetic", "Idempotency-Key": "rva-test-key" },
        body: JSON.stringify(payload),
      }), { params: {} });
      assert.equal(response.status, 200, id);
      const issued = await response.json();
      assert.equal(issued.url, `${preview}/share/${id}?ref=${referralCode}`);
      assert.equal(issued.destination_path, shareItem(id).path);
      assert.equal(issued.share_card.image, `${preview}/assets/social-share/${id}.png`);
      assert.equal(new URL(issued.referral_url).searchParams.get("item"), id);
    }

    const rejected = await office(new Request(preview + "/api/affiliate-office/links", {
      method: "POST",
      headers: { Authorization: "Bearer synthetic", "Idempotency-Key": "rva-test-key" },
      body: JSON.stringify({ share_item: "not-approved" }),
    }), { params: {} });
    assert.equal(rejected.status, 400);
  } finally {
    globalThis.Netlify = previous;
  }
});

test("issued, retained and rejected referrals use the same allowlisted item landing", async t => {
  let outcome = "issued";
  let touches = 0;
  t.mock.method(console, "warn", () => {});
  t.mock.method(globalThis, "fetch", async (_, options) => {
    touches += 1;
    const { p_data } = JSON.parse(options.body);
    assert.equal(p_data.destination_key, "website");
    assert.equal(p_data.code, referralCode);
    if (outcome === "rejected") return Response.json({ code: "42501", message: "referral_unavailable" }, { status: 403 });
    return Response.json({ state: outcome, expires_at: "2099-01-01T00:00:00Z" });
  });
  const previous = globalThis.Netlify;
  globalThis.Netlify = { env: { get: key => ({
    RVA_AFFILIATE_ORIGIN: origin,
    RVA_AFFILIATE_REFERRALS_ENABLED: "true",
    RVA_HHL_SUPABASE_SERVICE_ROLE_KEY: "synthetic-service-key",
  })[key] } };
  const context = {
    deploy: { context: "production" },
    site: { id: "ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06" },
    params: { code: referralCode },
  };
  try {
    const response = await referral(new Request(`${origin}/r/${referralCode}?to=website&item=holistic-foundations`), context);
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("Location"), "/plans.html#holistic-foundations");
    assert.match(response.headers.get("Set-Cookie"), /Secure; HttpOnly; SameSite=Lax/);
    const unknown = await referral(new Request(`${origin}/r/${referralCode}?to=website&item=https://external.example`), context);
    assert.equal(unknown.headers.get("Location"), "/");
    assert.equal(unknown.headers.get("Set-Cookie"), null);

    for (const state of ["retained", "rejected"]) {
      outcome = state;
      const next = await referral(new Request(`${origin}/r/${referralCode}?to=website&item=holistic-foundations`), context);
      assert.equal(next.status, 303);
      assert.equal(next.headers.get("Location"), "/plans.html#holistic-foundations");
      assert.equal(next.headers.get("Set-Cookie"), null);
    }
    const unsupported = await referral(new Request(
      `${origin}/r/${referralCode}?to=unsupported&item=holistic-foundations`), context);
    assert.equal(unsupported.status, 303);
    assert.equal(unsupported.headers.get("Location"), "/");
    assert.equal(unsupported.headers.get("Set-Cookie"), null);
    assert.equal(touches, 3);
  } finally {
    globalThis.Netlify = previous;
  }
});
