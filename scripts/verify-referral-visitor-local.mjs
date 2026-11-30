import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import referral from "../netlify/functions/affiliate-friday-referral.mjs";

const root = new URL("../", import.meta.url);
const origin = "https://100000000000000000000000--revitalizedacademy.netlify.app";
const site = { id: "ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06" };
const nativeFetch = globalThis.fetch;
const event = execFileSync("git", ["show", "42bfbd0cbd95b28ea5d27c17b3aecaf9fa99c8f9:health-hope-live.html"], { cwd: root });
const files = {
  "/": await readFile(new URL("production-dist/index.html", root)),
  "/health-hope-live": event,
  "/consult.html": await readFile(new URL("production-dist/consult.html", root)),
};
const casePath = (digit, query) => "/r/RVA-000000000" + digit + "?" + query;
const cases = [
  ["bad-code", "/r/malformed?to=vitality-roadmap", "/consult.html"],
  ["unknown-destination", casePath(0, "to=unsupported"), "/"],
  ["bad-browser-hash", casePath(0, "to=vitality-roadmap&next_hash=bad"), "/consult.html"],
  ["extra-browser-key", casePath(0, "to=vitality-roadmap&extra=ignored"), "/consult.html"],
  ["duplicate-destination", casePath(0, "to=website&to=health-hope-live"), "/"],
  ["unknown-share-item", casePath(0, "to=website&item=unknown"), "/"],
  ["cross-destination-item", casePath(0, "to=website&item=vitality-roadmap"), "/"],
  ["missing-code", "/r?to=health-hope-live", "/health-hope-live"],
  ["empty-code", "/r/?to=health-hope-live", "/health-hope-live"],
  ["multi-segment", "/r/RVA-0000000000/extra?to=health-hope-live", "/health-hope-live"],
  ["malformed-encoding", "/r/%C0?to=health-hope-live", "/health-hope-live"],
  ["head-navigation", casePath(0, "to=vitality-roadmap"), "/consult.html", "HEAD"],
  ["revoked-fixture", casePath(1, "to=vitality-roadmap"), "/consult.html"],
  ["suspended-fixture", casePath(2, "to=health-hope-live"), "/health-hope-live"],
  ["pending-fixture", casePath(3, "to=website"), "/"],
  ["rpc-hash-rejected", casePath(4, "to=vitality-roadmap"), "/consult.html"],
  ["rpc-execute-denied", casePath(5, "to=health-hope-live"), "/health-hope-live"],
  ["rpc-payload-rejected", casePath(6, "to=vitality-roadmap"), "/consult.html"],
  ["constructed-bio-equivalent", casePath(0, "to=website&fbclid=synthetic&utm_source=social"), "/"],
  ["issued-website", casePath(7, "to=website"), "/"],
  ["issued-event", casePath(7, "to=health-hope-live"), "/health-hope-live"],
  ["issued-service", casePath(7, "to=vitality-roadmap"), "/consult.html"],
  ["issued-facebook-decoration", casePath(7, "to=vitality-roadmap&fbclid=synthetic"), "/consult.html"],
  ["issued-facebook-and-utm-decoration", casePath(7, "to=vitality-roadmap&fbclid=synthetic&utm_source=facebook&utm_medium=social&utm_campaign=synthetic"), "/consult.html"],
  ["issued-recovered-tracking-keys", casePath(7, "to=health-hope-live&dclid=synthetic&gbraid=synthetic&wbraid=synthetic&twclid=synthetic&li_fat_id=synthetic&igshid=synthetic"), "/health-hope-live"],
  ["rejected-tracking-plus-unknown-key", casePath(7, "to=health-hope-live&dclid=synthetic&extra=ignored"), "/health-hope-live"],
];
const logs = new Map();
console.warn = (_, { requestId, reason }) => logs.set(requestId, reason);
globalThis.Netlify = { env: { get: name => ({
  RVA_AFFILIATE_PREVIEW_ORIGIN: origin,
  RVA_AFFILIATE_PREVIEW_SERVICE_ROLE_KEY: "synthetic-preview-key",
})[name] } };
globalThis.fetch = async (url, options) => {
  assert.equal(url, "https://ferlxtisjxdvkjkgkqiy.supabase.co/rest/v1/rpc/affiliate_referral_touch");
  const { p_data: data } = JSON.parse(options.body);
  assert.deepEqual(Object.keys(data).sort(), ["code", "destination_key", "next_hash", "prior_hash"]);
  assert.match(data.next_hash, /^[0-9a-f]{64}$/);
  const digit = Number(data.code.at(-1));
  if (digit === 7) return Response.json({ state: "issued", expires_at: "2099-01-01T00:00:00Z" });
  if (digit === 4 || digit === 6) return Response.json({ code: "22023", message: "referral_unavailable" }, { status: 400 });
  if (digit === 5) return Response.json({ code: "42501", message: "permission denied for function affiliate_referral_touch" }, { status: 403 });
  return Response.json({ code: "42501", message: "referral_unavailable" }, { status: 403 });
};
const handler = createServer(async (request, reply) => {
  try {
    const path = new URL(request.url, origin).pathname;
    if (path === "/r" || path.startsWith("/r/")) {
      const result = await referral(new Request(origin + request.url, { method: request.method }), {
        requestId: request.headers["x-test-case"], site, deploy: { context: "deploy-preview" },
      });
      reply.writeHead(result.status, Object.fromEntries(result.headers));
      reply.end(Buffer.from(await result.arrayBuffer()));
      return;
    }
    reply.writeHead(files[path] ? 200 : 404, { "Content-Type": "text/html" });
    reply.end(files[path]);
  } catch (error) {
    console.error(error);
    reply.writeHead(500).end();
  }
});
await new Promise(resolve => handler.listen(0, "127.0.0.1", resolve));
const base = "http://127.0.0.1:" + handler.address().port;
try {
  for (const [name, path, destination, method = "GET"] of cases) {
    const response = await nativeFetch(base + path, { method, redirect: "manual", headers: { "x-test-case": name } });
    assert.equal(response.status, 303, name);
    assert.equal(response.headers.get("Location"), destination, name);
    const bytes = (await response.arrayBuffer()).byteLength;
    assert.equal(bytes, 0, name);
    const setCookie = response.headers.has("Set-Cookie");
    assert.equal(setCookie, name.startsWith("issued-"), name);
    const final = await nativeFetch(base + destination);
    assert.equal(final.status, 200, name);
    assert.match(await final.text(), /<!doctype html>/i, name);
    console.log(JSON.stringify({ name, method, request: path, status: [303, 200], final: destination, bodyClass: "empty -> text/html", bytes, setCookie, reason: logs.get(name) ?? null }));
  }
  console.log(JSON.stringify({ passed: cases.length, failed: 0, skipped: 0 }));
} finally {
  handler.close();
  globalThis.fetch = nativeFetch;
}
