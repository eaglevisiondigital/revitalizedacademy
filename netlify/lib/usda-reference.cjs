"use strict";

// Never forward a session to an environment-selected third party. The food
// database must be the very project that just confirmed this membership.
async function referenceFoods(query, barcode, { env, request, bearer, supabaseUrl, signal, strict = false }) {
  const url = env("RVA_FOOD_DATABASE_SUPABASE_URL")?.trim().replace(/\/$/, "");
  const key = env("RVA_FOOD_DATABASE_SUPABASE_ANON_KEY")?.trim();
  if (!key || !url || url !== supabaseUrl) return [];
  let response;
  try {
    response = await request(url + "/rest/v1/rpc/search_my_usda_foods", {
      method: "POST", redirect: "error", signal,
      headers: { apikey: key, Authorization: bearer, "Content-Type": "application/json" },
      body: JSON.stringify({ p_query: query, p_barcode: barcode }),
    });
  } catch (error) {
    if (strict) throw error;
    return []; // The existing, separately authorized live USDA lookup still works.
  }
  if (response.status === 401 || response.status === 403 ||
      (!response.ok && (await response.json().catch(() => null))?.code === "42501")) {
    throw Object.assign(new Error("Nutrition access required"), { status: 403 });
  }
  if (!response.ok) {
    if (strict) throw new Error("Reference food search unavailable");
    return [];
  }
  const rows = await response.json();
  if (strict && !Array.isArray(rows)) throw new Error("Invalid reference results");
  return Array.isArray(rows) ? rows : [];
}

module.exports = { referenceFoods };
