"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHandler } = require("../netlify/lib/member-food-lookup.cjs");
const { normalize } = require("../netlify/lib/fooddata.cjs");
const apple = require("./fixtures/usda-foods.json").foods[0];
const project = { supabaseUrl: "https://example.supabase.co", supabaseKey: "fixture" };
function fixture({ status = 200, url = project.supabaseUrl } = {}) {
  const calls = [];
  const handler = createHandler({
    env: key => ({ RVA_FOOD_DATABASE_SUPABASE_URL: url, RVA_FOOD_DATABASE_SUPABASE_ANON_KEY: "public",
      USDA_FDC_API_KEY: "usda" })[key],
    project: () => project,
    async request(url, init) {
      const path = new URL(url).pathname;
      calls.push([path, JSON.parse(init.body), init.headers.Authorization]);
      if (path.endsWith("nutrition_contact")) return Response.json("06caa278-92a4-4805-91d9-e20227a590b7");
      if (path.endsWith("search_my_usda_foods")) {
        assert.equal(init.headers.apikey, "public");
        return Response.json(status === 200 ? [{ fdc_id: apple.fdcId, nutrition: normalize(apple).nutrition }] : {}, { status });
      }
      assert.equal(new URL(url).hostname, "api.nal.usda.gov");
      return Response.json(path.endsWith("search") ? { foods: [apple] } : [apple]);
    },
  });
  return { calls, lookup: (action, query) => handler(new Request("https://example.test/", {
    method: "POST", headers: { Authorization: "Bearer member" }, body: JSON.stringify({ action, query }),
  })) };
}
test("member text and UPC lookups hit the imported reference database first, as the member", async () => {
  for (const [action, query] of [["search", "apple"], ["barcode", "012345678905"]]) {
    const { calls, lookup } = fixture();
    const res = await lookup(action, query);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).foods[0].fdc_id, apple.fdcId);
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[1], ["/rest/v1/rpc/search_my_usda_foods", { p_query: query, p_barcode: action === "barcode" }, "Bearer member"]);
  }
});
test("no retry after a membership denial", async () => {
  const { calls, lookup } = fixture({ status: 403 });
  assert.equal((await lookup("search", "apple")).status, 403);
  assert.equal(calls.length, 2);
});
test("missing RPC or wrong project retains live lookup and source portions, never leaks the bearer", async () => {
  for (const opts of [{ status: 404 }, { url: "https://other.invalid" }]) {
    const { calls, lookup } = fixture(opts);
    const res = await lookup("search", "apple");
    assert.equal(res.status, 200);
    assert.deepEqual((await res.json()).foods[0].source_portions, normalize(apple).source_portions);
    assert.equal(calls.length, opts.url ? 3 : 4);
    assert.equal(calls.at(-1)[2], undefined);
  }
});
