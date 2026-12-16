"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { matchMeals } = require("../netlify/lib/meal-matches.cjs");
const { normalize } = require("../netlify/lib/fooddata.cjs");
const { foods } = require("./fixtures/usda-foods.json");
const [fuji, gala, banana] = foods;
const supabaseUrl = "https://member.supabase.co";
const item = (name, grams = 75) => ({ name, grams, nutrition: { energy_kcal: 22, fat_g: 2 } });

function fixture({ catalog = () => [], imported = () => [], search = () => [], details, config } = {}) {
  const calls = [];
  const settings = {
    RVA_FOOD_DATABASE_SUPABASE_URL: supabaseUrl,
    RVA_FOOD_DATABASE_SUPABASE_ANON_KEY: "catalog-anon",
    USDA_FDC_API_KEY: "test-fdc", ...config,
  };
  async function request(url, init) {
    const endpoint = new URL(url);
    const body = init.body && JSON.parse(init.body);
    calls.push({ endpoint, init, body });
    let result;
    if (endpoint.pathname.endsWith("/search_my_usda_foods")) result = imported(body.p_query);
    else if (endpoint.origin === supabaseUrl) result = catalog(body?.p_query, endpoint);
    else if (endpoint.pathname.endsWith("/search")) result = { foods: search(body.query) };
    else result = details || foods.filter(food => body.fdcIds.includes(food.fdcId));
    return result instanceof Response ? result : Response.json(result);
  }
  return {
    calls,
    match: inputs => matchMeals(inputs, {
      env: key => settings[key], request, supabaseUrl, supabaseKey: "app-key", bearer: "Bearer member",
    }),
  };
}

test("RVA search uses only member authorization and converts recorded serving weights to 100 g once", async () => {
  const { match, calls } = fixture({
    catalog: () => [
      { name: "Porridge", source_verified: true, active: false, grams_per_serving: 100, nutrition: { energy_kcal: 90 } },
      { name: "Porridge", source_verified: true, methodology_status: "draft", grams_per_serving: 100, nutrition: { energy_kcal: 91 } },
      { name: "Porridge", nutrition_available: true, grams_per_serving: 200, serving_size: 1, serving_unit: "cup",
        nutrition: { energy_kcal: 300, carbohydrate_g: 50, sodium_mg: 0, water_g: null, fiber_g: "2" } },
    ],
  });
  const result = await match([item("porridge", 125), item("porridge", 250)]);
  assert.deepEqual(result, [125, 250].map(grams => ({
    source: "rva", grams, name: "Porridge", nutrition: { energy_kcal: 150, carbohydrate_g: 25, sodium_mg: 0 },
  })));
  assert.equal(calls.length, 1);
  const [{ endpoint, init, body }] = calls;
  assert.equal(endpoint.href, supabaseUrl + "/rest/v1/rpc/search_my_nutrition_foods");
  assert.deepEqual(body, { p_query: "porridge" });
  assert.equal(init.headers.apikey, "catalog-anon");
  assert.equal(init.headers.Authorization, "Bearer member");
  assert.equal(init.redirect, "error");
});

test("RVA unavailable serving weight and unrelated foods yield to full USDA profiles in one batch", async () => {
  const { match, calls } = fixture({
    catalog: name => [{ name, source_verified: true, serving_unit: "mL", serving_size: 150, nutrition: { fat_g: 2 } }],
    search: () => [{ ...banana, description: "Banana chips", fdcId: 1 }, gala, fuji, banana],
  });
  const inputs = [item("banana", 85), item("Fuji apple", 140), item("banana", 20)];
  const result = await match(inputs);
  assert.deepEqual(result, [banana, fuji, banana].map((food, i) => ({
    name: food.description, source: "usda", fdc_id: food.fdcId,
    grams: inputs[i].grams, nutrition: normalize(food).nutrition,
  })));
  const providers = calls.filter(call => call.endpoint.origin !== supabaseUrl);
  assert.equal(providers.length, 3);
  assert.deepEqual(providers.at(-1).body, { fdcIds: [banana.fdcId, fuji.fdcId], format: "full" });
  for (const { endpoint, init } of providers) {
    assert.equal(endpoint.origin, "https://api.nal.usda.gov");
    assert.equal(endpoint.searchParams.get("api_key"), "test-fdc");
    assert.equal(JSON.stringify(init).includes("Bearer member"), false);
  }
});

test("an absent RPC can use the current project's active published catalog, never a different host", async () => {
  const { match, calls } = fixture({
    config: { RVA_FOOD_DATABASE_SUPABASE_URL: "https://other.supabase.co" },
    catalog: query => query ? Response.json({ code: "PGRST202" }, { status: 404 }) :
      [{ name: "Soup", active: true, source_verified: true, nutrition_methodologies: { status: "published" }, serving_size: 50, serving_unit: "g", nutrition: { energy_kcal: 45 } }],
  });
  assert.deepEqual(await match([item("soup")]), [{ name: "Soup", grams: 75, source: "rva", nutrition: { energy_kcal: 90 } }]);
  assert.equal(calls.length, 2);
  for (const { endpoint, init } of calls) {
    assert.equal(endpoint.origin, supabaseUrl);
    assert.equal(init.headers.apikey, "app-key");
  }
  const { pathname, searchParams } = calls[1].endpoint;
  assert.equal(pathname, "/rest/v1/food_catalog");
  assert.equal(searchParams.get("active"), "eq.true");
  assert.equal(searchParams.get("source_verified"), "eq.true");
  assert.equal(searchParams.get("nutrition_methodologies.status"), "eq.published");
  assert.match(searchParams.get("select"), /nutrition_methodologies!inner\(status\)/);
});

test("denied member search never falls through to another endpoint or an estimate", async () => {
  for (const status of [400, 401, 403]) {
    const { match, calls } = fixture({ catalog: () => Response.json({ code: "42501" }, { status }) });
    await assert.rejects(() => match([item("banana")]), { status: 403 });
    assert.equal(calls.length, 1);
  }
});

test("a missing USDA detail can use another comparable profile, without substituting a brand", async () => {
  const brandedApple = foods.find(food => food.dataType === "Branded");
  const { match, calls } = fixture({
    search: () => [{ ...banana, fdcId: 123 }, banana, brandedApple],
    details: [banana],
  });
  const [measured, estimated] = await match([item("banana"), item("apple")]);
  assert.deepEqual(calls.at(-1).body.fdcIds, [123, banana.fdcId]);
  assert.equal(measured.fdc_id, banana.fdcId);
  assert.deepEqual(estimated, { name: "apple", grams: 75, source: "estimate" });
});

test("catalog descriptions retain preparation and cannot select raw or a mixture for a cooked food", async () => {
  const profile = { source_verified: true, serving_unit: "g", serving_size: 100, nutrition: { protein_g: 25 } };
  const name = "Chicken, broilers or fryers, breast, meat only, cooked, grilled";
  const { match } = fixture({ catalog: () => [
    { ...profile, name: "Chicken breast, raw" },
    { ...profile, name: "Grilled chicken breast sandwich" },
    { ...profile, name },
  ] });
  const [food] = await match([item("Grilled chicken breast")]);
  assert.deepEqual(food, { name, source: "rva", nutrition: profile.nutrition, grams: 75 });
});

test("no comparable preparation or weighed profile gives a labeled estimate, preserving each portion", async () => {
  const { match } = fixture({
    catalog: name => [{ name, source_verified: true, grams_per_serving: 100, nutrition: { energy_kcal: "unknown" } }],
    search: () => [banana, { ...banana, description: "Fried banana bread" }],
  });
  const inputs = [item("fried banana"), item("banana soup")];
  assert.deepEqual(await match(inputs), inputs.map(({ name, grams }) => ({ name, grams, source: "estimate" })));
});

test("outages and invalid details are distinguished from genuinely unmatched foods", async () => {
  const food = item("banana");
  for (const options of [
    { config: { USDA_FDC_API_KEY: undefined } },
    { search() { throw new Error("Synthetic provider failure"); } },
    { catalog: () => Response.json({}, { status: 503 }) },
    { imported: () => Response.json({}, { status: 503 }) },
    { search: () => [banana], details: [fuji] },
    { search: () => [banana], details: [{ ...banana, foodNutrients: [] }] },
  ]) {
    const { match } = fixture(options);
    assert.deepEqual(await match([food]), [{ name: food.name, grams: food.grams, source: "estimate", incomplete: true }]);
  }
  const { match } = fixture({ catalog: () => Response.json({}, { status: 503 }), search: () => [banana] });
  assert.equal((await match([food]))[0].source, "usda");
});

const stored = food => ({ ...normalize(food), serving_size: 100, serving_unit: "g", grams_per_serving: 100 });

test("verified RVA first, then reference data, then live details, never guess a conflicting weight", async () => {
  const { match, calls } = fixture({
    catalog: name => [
      { name, grams_per_serving: 100, nutrition: { protein_g: 5 } },
      { name, source_verified: false, nutrition_available: true, grams_per_serving: 100, nutrition: { protein_g: 6 } },
      { name, source_verified: true, grams_per_serving: 10, serving_size: 100, serving_unit: "g", nutrition: { protein_g: 7 } },
      ...(name === "yogurt" ? [{ name, active: true, methodology_status: "published", source_verified: true,
        grams_per_serving: 100, nutrition: { protein_g: 8 } }] : []),
    ],
    imported: () => [stored(fuji), { ...stored(banana), grams_per_serving: 75 }],
    search: () => [banana],
  });
  assert.deepEqual(await match([item("banana"), item("yogurt"), item("apple", 150)]), [
    { name: banana.description, grams: 75, source: "usda", fdc_id: banana.fdcId, nutrition: normalize(banana).nutrition },
    { name: "yogurt", grams: 75, source: "rva", nutrition: { protein_g: 8 } },
    { name: fuji.description, grams: 150, source: "usda", fdc_id: fuji.fdcId, nutrition: normalize(fuji).nutrition },
  ]);
  const imports = calls.filter(call => call.endpoint.pathname.endsWith("/search_my_usda_foods"));
  assert.deepEqual(imports.map(call => call.body), ["banana", "apple"].map(p_query => ({ p_query, p_barcode: false })));
  for (const { init } of imports) {
    assert.equal(init.headers.Authorization, "Bearer member");
    assert.equal(init.headers.apikey, "catalog-anon");
    assert.equal(init.redirect, "error");
  }
  assert.deepEqual(calls.filter(c => c.body.query).map(c => c.body.query), ["banana"]);
});

test("generic apple finds the raw Fuji fixture with no imported database configured", async () => {
  const { match, calls } = fixture({
    config: { RVA_FOOD_DATABASE_SUPABASE_URL: undefined },
    search: () => [{ ...fuji, description: "Apple pie", fdcId: 7 }, fuji],
  });
  assert.deepEqual(await match([{ name: "apple", grams: 150 }]), [
    { name: fuji.description, grams: 150, source: "usda", fdc_id: fuji.fdcId, nutrition: normalize(fuji).nutrition },
  ]);
  assert.equal(calls.some(c => c.endpoint.pathname.endsWith("/search_my_usda_foods")), false);
});

test("access denial from the imported database stops live lookup for the entire meal", async () => {
  for (const status of [400, 401, 403]) {
    const { match, calls } = fixture({
      imported: name => name === "apple" ? Response.json({ code: "42501" }, { status }) : [],
    });
    await assert.rejects(match([item("banana"), item("apple")]), { status: 403 });
    assert(calls.every(c => c.endpoint.origin === supabaseUrl));
  }
});

test("stored profiles preserve missing nutrients and cannot substitute brands or preparations", async () => {
  const { match } = fixture({
    imported: () => [
      stored(foods.find(f => f.dataType === "Branded")),
      { ...stored(fuji), source_verified: false },
      { ...stored(gala), nutrition: { energy_kcal: 57, sodium_mg: 0 } },
    ],
  });
  assert.deepEqual(await match([item("apple"), item("Fuji apple"), item("baked apple")]), [
    { name: gala.description, grams: 75, source: "usda", fdc_id: gala.fdcId, nutrition: { energy_kcal: 57, sodium_mg: 0 } },
    { name: "Fuji apple", grams: 75, source: "estimate" },
    { name: "baked apple", grams: 75, source: "estimate" },
  ]);
});
