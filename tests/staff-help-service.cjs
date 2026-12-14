const assert = require("node:assert/strict");
const {test} = require("node:test");

const origin = "https://deploy-preview-302--revitalizedacademy.netlify.app";
const url = `${origin}/api/staff-help`;
const publishableKey = "sb_publishable_staff_help_test";
const userId = "ed3af206-d69c-4c1f-b415-c9cb3b901851";
const seed = {
  slug: "void-a-payment", title: "Void a payment", category: "Payments and Billing",
  steps: ["Open the transaction."], keywords: ["void transaction"], availability: "available",
};

async function fixture(options = {}) {
  const {createStaffHelpHandler} = await import("../netlify/lib/staff-help-service.mjs");
  const defaultStaff = {role: "owner", status: "active", onboarding_status: "complete"};
  const staff = options.staff === undefined ? defaultStaff : options.staff;
  const entries = new Map();
  const calls = [];
  const store = {
    list: async () => ({blobs: [...entries.keys()].map(key => ({key}))}),
    getWithMetadata: async key => entries.get(key) ?? null,
    async setJSON(key, data, condition) {
      const existing = entries.get(key);
      if (condition.onlyIfNew ? Boolean(existing) : existing?.etag !== condition.onlyIfMatch) return {modified: false};
      entries.set(key, {data, etag: options.missingEtag ? undefined : data.version});
      return {modified: true};
    },
  };
  const handler = createStaffHelpHandler({
    seeds: [seed],
    resolveBinding: target => target === origin && !options.disableBinding ? {
      supabaseUrl: "https://preview.example.invalid", publicKey: publishableKey, storeName: "staff-help-preview-302",
    } : null,
    openStore: name => {
      assert.equal(name, "staff-help-preview-302");
      calls.push("blob");
      return store;
    },
    clock: () => new Date("2026-12-14T20:00:00.000Z"),
    fetcher: async (target, init) => {
      assert.equal(target.origin, "https://preview.example.invalid");
      assert.equal(init.headers.Authorization, "Bearer signed-in-test-token");
      assert.equal(init.headers.apikey, publishableKey);
      calls.push(target.pathname);
      if (target.pathname === "/auth/v1/user") return options.rejectAuth
        ? Response.json({}, {status: 401}) : Response.json({id: userId, email_confirmed_at: "2026-12-09T12:00:00.000Z"});
      if (target.pathname === "/rest/v1/rpc/get_my_staff_access") {
        assert.equal(init.method, "POST");
        return Response.json(staff ? [staff] : []);
      }
      assert.equal(target.pathname, "/rest/v1/my_staff_permissions_view");
      assert.equal(target.searchParams.get("permission_key"), "eq.staff.manage");
      return Response.json([{allowed: options.allowed !== false}]);
    },
  });
  const request = async (method = "GET", body, {token = true, requestOrigin} = {}) => {
    const headers = {};
    if (token) headers.Authorization = "Bearer signed-in-test-token";
    if (requestOrigin) headers.Origin = requestOrigin;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const response = await handler(new Request(url, {
      method, headers, ...(body !== undefined && {body: JSON.stringify(body)}),
    }));
    assert.equal(response.headers.get("cache-control"), "no-store");
    return {status: response.status, body: await response.json()};
  };
  return {request, calls};
}

test("anonymous, non-staff, suspended and agreement-pending coach sessions never reach storage", async () => {
  const noToken = await fixture();
  assert.equal((await noToken.request("GET", undefined, {token: false})).status, 401);
  assert.deepEqual(noToken.calls, []);
  for (const options of [
    {rejectAuth: true}, {staff: null}, {staff: {role: "owner", status: "suspended", onboarding_status: "complete"}},
    {staff: {role: "coach", status: "active", onboarding_status: "pending"}},
  ]) {
    const help = await fixture(options);
    const response = await help.request();
    assert.equal(response.status, options.rejectAuth ? 401 : 403);
    assert.equal(help.calls.includes("blob"), false);
  }
});

test("regular staff and an admin whose editor grant is disabled can read but cannot save", async () => {
  for (const options of [
    {staff: {role: "coach", status: "active", onboarding_status: "complete"}},
    {staff: {role: "admin", status: "active", onboarding_status: "complete"}, allowed: false},
  ]) {
    const {request} = await fixture(options);
    const {status, body} = await request();
    assert.equal(status, 200);
    assert.equal(body.canEdit, false);
    assert.equal(body.articles[0].slug, seed.slug);
    assert.equal((await request("POST", {...seed, slug: "new-help"})).status, 403);
  }
});

test("editors can add and update articles and a subsequent list reads saved values", async () => {
  const {request} = await fixture();
  const {body: before} = await request();
  assert.equal(before.canEdit, true);
  assert.equal(before.articles[0].lastUpdated.slice(0, 10), "2026-12-14");

  const created = await request("POST", {...seed, slug: undefined, title: "Take a payment"});
  assert.equal(created.status, 201);
  assert.equal(created.body.article.slug, "take-a-payment");
  assert.equal((await request("POST", {...seed, slug: "take-a-payment"})).status, 409);
  assert.equal((await request("POST", seed)).status, 409);

  const edited = await request("PATCH", {...seed, version: before.articles[0].version, steps: ["Review the transaction ID."]});
  assert.equal(edited.status, 200);
  assert.equal(edited.body.article.lastUpdated, "2026-12-14T20:00:00.000Z");
  assert.notEqual(edited.body.article.version, before.articles[0].version);
  const {body: after} = await request();
  assert.deepEqual(after.articles.find(article => article.slug === seed.slug), edited.body.article);
  assert.deepEqual(after.articles.find(article => article.slug === "take-a-payment"), created.body.article);
});

test("an existing article with no storage ETag cannot be overwritten", async () => {
  const {request} = await fixture({missingEtag: true});
  const {body: {article}} = await request("POST", {...seed, slug: "stored"});
  const result = await request("PATCH", {...seed, slug: article.slug, version: article.version, title: "Changed"});
  assert.equal(result.status, 503);
  assert.deepEqual((await request()).body.articles.find(a => a.slug === article.slug), article);
});

test("concurrent edits and concurrent article creation do not overwrite an accepted write", async () => {
  const {request} = await fixture();
  const {body: {articles: [article]}} = await request();
  const edit = {...seed, version: article.version};
  const edits = await Promise.all([
    request("PATCH", {...edit, title: "Void an unsettled payment"}),
    request("PATCH", {...edit, title: "Void a gateway payment"}),
  ]);
  assert.deepEqual(edits.map(result => result.status).sort(), [200, 409]);
  assert.equal(edits.find(result => result.status === 409).body.error, "article_conflict");

  const draft = {...seed, slug: "new-help"};
  const creates = await Promise.all([request("POST", draft), request("POST", draft)]);
  assert.deepEqual(creates.map(result => result.status).sort(), [201, 409]);
});

test("validates unavailable articles, versions, categories, body size and environment binding", async () => {
  const {request} = await fixture();
  const draft = {...seed, slug: "new-help"};
  for (const article of [
    {...draft, steps: []}, {...draft, category: "Public"}, {...draft, title: "x".repeat(121)},
    {...draft, steps: ["x".repeat(200_000)]}, {...draft, availability: "unavailable", steps: []},
    {...draft, availability: "unavailable", note: "No flow yet"},
  ]) assert.equal((await request("POST", article)).status, 400);
  assert.equal((await request("PATCH", draft)).status, 400);
  assert.equal((await request("PATCH", {...draft, version: "missing"})).status, 404);
  assert.equal((await request("POST", {
    ...draft, availability: "unavailable", steps: [], note: "No workflow is available in the staff portal.",
  })).status, 201);
  assert.equal((await request("GET", undefined, {requestOrigin: "https://other.example.invalid"})).status, 403);

  const wrongBinding = await fixture({disableBinding: true});
  assert.equal((await wrongBinding.request()).status, 503);
  assert.deepEqual(wrongBinding.calls, []);
});

test("runtime configuration separates production from each exact linked preview", async () => {
  const {previewBinding, productionBinding} = await import("../netlify/lib/staff-help-runtime.mjs");
  const site = {id: "ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06"};
  const deploy = {id: "0123456789abcdef01234567", context: "deploy-preview", published: false};
  const immutableOrigin = `https://${deploy.id}--revitalizedacademy.netlify.app`;
  const binding = {
    siteId: site.id, appOrigin: origin, immutableOrigin,
    supabaseUrl: "https://ferlxtisjxdvkjkgkqiy.supabase.co", publicKey: publishableKey,
  };
  const productionOrigin = "https://revitalizedacademy.com";
  const production = {site, deploy: {context: "production", published: true}};
  assert.equal(productionBinding(productionOrigin, production).storeName, "staff-help-production");
  assert.equal(productionBinding(origin, production), null);
  assert.equal(productionBinding(productionOrigin, {site, deploy}), null);
  assert.equal(previewBinding(binding, origin, {site, deploy}).storeName, "staff-help-preview-302");
  assert.equal(previewBinding(binding, immutableOrigin, {site, deploy}).storeName, "staff-help-preview-302");
  assert.equal(previewBinding(binding, origin, {site, deploy: {...deploy, published: true}}), null);
  assert.equal(previewBinding(binding, origin, {site, deploy: {...deploy, id: "f".repeat(24)}}), null);
  assert.equal(previewBinding(binding, productionOrigin, {site, deploy}), null);
  assert.equal(previewBinding({...binding, supabaseUrl: "https://voalfpxiyznnqfcqcymd.supabase.co"}, origin, {site, deploy}), null);
});
