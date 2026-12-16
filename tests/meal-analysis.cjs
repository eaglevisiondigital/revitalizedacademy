"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHandler } = require("../netlify/lib/member-food-lookup.cjs");
const url = "https://member.supabase.co";
const webm = new Uint8Array([0x1a,0x45,0xdf,0xa3,0,0,0,0,0,0,0,0]);
const member = "06caa278-92a4-4805-91d9-e20227a590b7";
function fixture({ auth = true, configured = true, unavailable, grams = 120, fallbackIndex = 1, badText } = {}) {
  const calls = [];
  const handler = createHandler({
    mealPhoto: true, project: () => ({ supabaseUrl:url, supabaseKey:"anon" }),
    env: key => ({ OPENAI_API_KEY:configured ? "test-openai" : "", USDA_FDC_API_KEY:"test-usda",
      RVA_FOOD_DATABASE_SUPABASE_URL:url, RVA_FOOD_DATABASE_SUPABASE_ANON_KEY:"anon" })[key],
    async request(endpoint, options) {
      const { pathname, hostname } = new URL(endpoint);
      calls.push(pathname);
      if (hostname === "member.supabase.co") {
        assert.equal(options.headers.Authorization, "Bearer member");
        if (pathname.endsWith("nutrition_contact")) return Response.json(auth ? member : null);
        const { p_query } = JSON.parse(options.body);
        if (pathname.endsWith("search_my_usda_foods")) {
          if (unavailable) return Response.json({ code: unavailable === 400 ? "42501" : "PGRST" }, { status:unavailable });
          return Response.json([]);
        }
        assert.ok(pathname.endsWith("search_my_nutrition_foods"));
        return Response.json(p_query === "Porridge" ? [{ name:"Porridge", source_verified:true,
          grams_per_serving:200, nutrition:{energy_kcal:170, protein_g:6, sodium_mg:0} }] : []);
      }
      if (hostname === "api.nal.usda.gov") {
        assert.equal(JSON.parse(options.body).query, "Lentil stew");
        return Response.json({ foods:[] });
      }
      assert.equal(hostname, "api.openai.com");
      assert.equal(options.headers.Authorization, "Bearer test-openai");
      if (pathname.endsWith("transcriptions")) {
        assert.equal(options.body.get("model"), "gpt-4o-mini-transcribe");
        assert.equal(options.body.get("file").name, "meal.webm");
        return Response.json({ text:badText ?? "I ate porridge and lentil stew." });
      }
      assert.equal(pathname, "/v1/responses");
      const body = JSON.parse(options.body);
      assert.equal(body.store, false);
      const text = JSON.parse(body.input[0].content[0].text);
      const identify = body.text.format.name === "meal_foods";
      if (identify) assert.deepEqual(text, { transcript:"I ate porridge and lentil stew." });
      else assert.deepEqual(text, [{ index:1, name:"Lentil stew" }]);
      const result = identify
        ? { label:"Lunch", foods:[{ query:"Porridge", grams }, { query:"Lentil stew", grams:200 }] }
        : { estimates:[{ index:fallbackIndex, energy_kcal:95, protein_g:6, carbohydrate_g:14, fat_g:2, fiber_g:null }] };
      return Response.json({ status:"completed", output:[{ type:"message",
        content:[{ type:"output_text", text:JSON.stringify(result) }] }] });
    },
  });
  return { calls, async invoke(bytes = webm, type = "audio/webm;codecs=opus") {
    const response = await handler(new Request("https://example.invalid", {
      method:"POST", headers:{ Authorization:"Bearer member", "Content-Type":type }, body:bytes,
    }));
    assert.equal(response.headers.get("cache-control"), "no-store");
    const body = await response.text();
    assert.doesNotMatch(body, /test-openai|test-usda|ate porridge|Bearer member/);
    return { status:response.status, data:JSON.parse(body) };
  } };
}

test("voice review estimates only unmatched profiles and never fills in a matched food's missing values", async () => {
  const { calls, invoke } = fixture();
  const { status, data } = await invoke();
  assert.equal(status, 200);
  assert.deepEqual(data.foods.map(f => f.source), ["rva", "estimate"]);
  assert.deepEqual(data.foods[0].nutrition, {energy_kcal:85, protein_g:3, sodium_mg:0});
  assert.equal(data.foods[1].nutrition.fiber_g, undefined);
  assert.deepEqual(data.nutrients, {energy_kcal:292, protein_g:15.6});
  assert.deepEqual(calls.slice(-2), ["/fdc/v1/foods/search", "/v1/responses"]);
});

test("inactive members, missing keys, invalid signatures and oversized uploads never reach a provider", async () => {
  for (const [options, body, expected] of [[{auth:false},webm,403], [{configured:false},webm,503],
    [{},new Uint8Array(24),415], [{},new Uint8Array(3145729),413]]) {
    const { calls, invoke } = fixture(options);
    assert.equal((await invoke(body)).status, expected);
    assert.deepEqual(calls, ["/rest/v1/rpc/get_my_client_nutrition_contact"]);
  }
});

test("incomplete lookups and membership denials cannot become estimates", async () => {
  for (const status of [400,403,500]) {
    const { calls, invoke } = fixture({ unavailable:status });
    const result = await invoke();
    assert.equal(result.status, status === 500 ? 503 : 403);
    assert.equal(calls.filter(path => path === "/v1/responses").length, 1);
    if (status !== 500) assert.ok(!calls.some(path => path.includes("/fdc/")));
  }
});

test("malformed transcripts, impossible portions and wrong fallback indices reject the entire proposal", async () => {
  for (const options of [{badText:" "},{badText:"a".repeat(2001)},{grams:0},{grams:2001},{fallbackIndex:0}]) {
    const { status, data } = await fixture(options).invoke();
    assert.equal(status, 422);
    assert.equal(data.foods, undefined);
  }
});
