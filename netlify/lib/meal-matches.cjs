"use strict";

const { normalize, searchInput, summarizeSearch } = require("./fooddata.cjs");
const { referenceFoods } = require("./usda-reference.cjs");
const { createFdcClient } = require("./usda-fdc.cjs");

function words(name) {
  return (name.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])
    .map(word => word.replace(/ies$/, "y").replace(/oes$/, "o").replace(/([^siu])s$/, "$1"));
}

// Require the whole food and preparation, allowing common USDA qualifiers and
// word order ("banana" → "Bananas, raw", never "banana bread" or "banana chips").
function ranked(query, foods) {
  const wanted = words(query);
  const prepared = wanted.some(word => /^(grilled|baked|roasted|fried|boiled|steamed)$/.test(word));
  const matches = [];
  for (const food of foods) {
    if (!wanted.length || typeof food?.name !== "string" || !food.name.trim()) continue;
    const tokens = words(food.name);
    // A brand's generic label alone is not enough to identify a product.
    if (food.brand || food.type === "Branded" || food.source_data_type === "Branded") {
      const brand = words(food.brand || "");
      if (!brand.length || !brand.every(word => wanted.includes(word))) continue;
      tokens.push(...brand);
    }
    if (!wanted.every(word => tokens.includes(word))) continue;
    const extra = tokens.filter(word => !wanted.includes(word));
    let unrecognized = extra.join(" ")
      .replace(/\b(with skin|meat only|broiler or fryer|(?:long|medium|short) grain|commercially prepared)\b/g, "")
      .replace(/\b(fresh|plain|regular|enriched)\b/g, "").trim();
    // The USDA raw-apple profiles identify cultivars even for a generic
    // apple request. Prefer a generic profile, and preserve explicit varieties.
    if (wanted.includes("apple") && tokens.includes("raw") && !wanted.some(word => /^(fuji|gala)$/.test(word))) {
      unrecognized = unrecognized.replace(/\b(fuji|gala)\b/, "").trim();
    }
    if (unrecognized === "raw" && (prepared || wanted.includes("cooked"))) continue;
    if (unrecognized && unrecognized !== "raw" && !(unrecognized === "cooked" && prepared)) continue;
    matches.push({ food, score: extra.length });
  }
  // Stable sort preserves the FoodData Central generic type preference on ties.
  return matches.sort((a, b) => a.score - b.score).map(match => match.food);
}

const limits = { energy_kcal: 1000, protein_g: 100, fat_g: 100, carbohydrate_g: 100, fiber_g: 100, water_g: 100 };

function per100g(food, grams) {
  if (!Number.isFinite(grams) || grams <= 0 || !food.nutrition || typeof food.nutrition !== "object") return;
  const nutrition = {};
  for (const [key, amount] of Object.entries(food.nutrition)) {
    if (!/^[a-z][a-z0-9_]{0,63}_(?:kcal|g|mg|ug)$/.test(key) || !Number.isFinite(amount) || amount < 0) continue;
    const value = amount * (100 / grams);
    if (value <= (limits[key] ?? 1e9)) nutrition[key] = value;
  }
  if (!Object.keys(limits).some(key => Object.hasOwn(nutrition, key))) return;
  return nutrition;
}

// ad550c9: search_my_nutrition_foods joins active/published rows and
// computes nutrition_available only after filtering by source_verified.
// A direct table fallback must prove all three conditions explicitly.
function verified(row, direct) {
  if (direct) return row.active === true && row.source_verified === true &&
    row.nutrition_methodologies?.status === "published";
  if ("active" in row && row.active !== true) return false;
  if ("methodology_status" in row && row.methodology_status !== "published") return false;
  if ("nutrition_methodologies" in row && row.nutrition_methodologies?.status !== "published") return false;
  if ("nutrition_available" in row && row.nutrition_available !== true) return false;
  return "source_verified" in row ? row.source_verified === true : row.nutrition_available === true;
}

async function catalog(query, { env, request, bearer, supabaseUrl, supabaseKey, signal }) {
  // The catalog belongs to the same project as this member. Never send a
  // member token to another configured host or run as a staff service role.
  const url = env("RVA_FOOD_DATABASE_SUPABASE_URL");
  const anon = url === supabaseUrl && env("RVA_FOOD_DATABASE_SUPABASE_ANON_KEY");
  const options = {
    headers: { apikey: anon || supabaseKey, Authorization: bearer, "Content-Type": "application/json" },
    redirect: "error", signal,
  };
  let response = await request(supabaseUrl + "/rest/v1/rpc/search_my_nutrition_foods", {
    ...options, method: "POST", body: JSON.stringify({ p_query: query }),
  });
  // Only an absent member search RPC may fall back to a constrained RLS read.
  const fallback = response.status === 404 && (await response.clone().json())?.code === "PGRST202";
  if (fallback) {
    const filter = new URLSearchParams({
      select: "name,brand,active,source_verified,source_data_type,nutrition,serving_size,serving_unit,grams_per_serving,nutrition_methodologies!inner(status)",
      active: "eq.true", source_verified: "eq.true", "nutrition_methodologies.status": "eq.published",
      name: "ilike.*" + words(query)[0] + "*", limit: "30",
    });
    response = await request(supabaseUrl + "/rest/v1/food_catalog?" + filter, options);
  }
  if (!response.ok) {
    const code = (await response.json().catch(() => null))?.code;
    if (response.status === 401 || response.status === 403 || code === "42501") {
      throw Object.assign(new Error("Nutrition access required"), { status: 403 });
    }
    throw new Error("Catalog unavailable");
  }
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error("Invalid catalog response");
  for (const row of ranked(query, rows)) {
    if (!verified(row, fallback)) continue;
    const serving = /^(g|grams?)$/i.test(row.serving_unit) ? row.serving_size : null;
    if (serving != null && row.grams_per_serving != null && serving !== row.grams_per_serving) continue;
    const grams = row.grams_per_serving ?? serving;
    const nutrition = per100g(row, grams);
    if (nutrition) return { name: row.name.trim().slice(0, 120), nutrition, source: "rva" };
  }
}

async function imported(query, options) {
  const rows = await referenceFoods(query, false, { ...options, strict: true });
  for (const row of ranked(query, rows)) {
    if (row.source_verified === false || !Number.isSafeInteger(row.fdc_id) || row.fdc_id < 1 ||
        row.grams_per_serving !== 100 || row.serving_size !== 100 || row.serving_unit !== "g") continue;
    const nutrition = per100g(row, 100);
    if (nutrition) return { name: row.name.trim().slice(0, 120), nutrition, fdc_id: row.fdc_id, source: "usda" };
  }
}

// The caller authorizes the member and bounds each meal to six items.
// Resolve duplicates once, keeping their own grams and their original order.
async function matchMeals(items, { env, request = fetch, bearer, supabaseUrl, supabaseKey, signal = AbortSignal.timeout(7000) }) {
  const lookups = new Map(items.map(({ name }) => [name, {}]));
  const fdc = createFdcClient({ env, request });
  // Finish each member-authorized stage for the entire meal before sending
  // any unresolved terms to USDA. An access denial stops the whole request.
  for (const resolve of [catalog, imported]) {
    const stage = { env, request, bearer, supabaseUrl, supabaseKey,
      signal: AbortSignal.any([signal, AbortSignal.timeout(2000)]) };
    await Promise.all([...lookups].map(async ([query, lookup]) => {
      if (lookup.match) return;
      try {
        lookup.match = await resolve(query, stage);
      } catch (error) {
        if (error.status === 403) throw error;
        lookup.incomplete = true;
      }
    }));
  }

  // Fetch full profiles in one batch. USDA search results and label servings
  // are not a substitute for per-100-g composition from the details endpoint.
  const searchSignal = AbortSignal.any([signal, AbortSignal.timeout(2600)]);
  await Promise.all([...lookups].map(async ([query, lookup]) => {
    if (lookup.match) return;
    try {
      const result = await fdc("foods/search", searchInput({ query, mode: "all" }), searchSignal);
      lookup.ids = ranked(query, summarizeSearch(result)).slice(0, 2).map(food => food.fdcId);
    } catch {
      lookup.incomplete = true;
    }
  }));
  const ids = [...new Set([...lookups.values()].flatMap(lookup => lookup.ids || []))];
  if (ids.length) {
    const details = await fdc("foods", { fdcIds: ids, format: "full" }, signal).catch(() => []);
    for (const [query, lookup] of lookups) {
      for (const id of lookup.ids || []) {
        try {
          const row = normalize(details.find(item => item?.fdcId === id));
          const nutrition = per100g(row, 100);
          if (!nutrition || !ranked(query, [row]).length) continue;
          lookup.match = { name: row.name.slice(0, 120), nutrition, fdc_id: row.fdc_id, source: "usda" };
          break;
        } catch { /* Try the next comparable profile. */ }
      }
      if (lookup.ids?.length && !lookup.match) lookup.incomplete = true;
    }
  }

  return items.map(({ name, grams }) => {
    const { match, incomplete } = lookups.get(name);
    if (match) return { ...match, grams };
    // A whole-profile estimate is the last resort. Never fill gaps in measured
    // profiles with AI values, or misrepresent an outage as a successful search.
    return { name, grams, source: "estimate", ...(incomplete && { incomplete: true }) };
  });
}

module.exports = { matchMeals };
