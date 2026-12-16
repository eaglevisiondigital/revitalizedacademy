"use strict";

const { normalize, searchInput, summarizeSearch } = require("./fooddata.cjs");
const { estimateMealPhoto, maxImageLength } = require("./meal-photo-estimate.cjs");
const { referenceFoods } = require("./usda-reference.cjs");
const { createFdcClient } = require("./usda-fdc.cjs");

const contactUuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const codePattern = /^(?:\d{8}|\d{12,14})$/;
function gtin(code) {
  if (!codePattern.test(code)) return null;
  const padded = code.padStart(14, "0");
  const sum = [...padded].reduce((total, digit, i) => total + Number(digit) * (i % 2 ? 1 : 3), 0);
  return sum % 10 === 0 ? padded : null;
}

function createHandler({ env, project, mealPhoto = false, request = fetch }) {
  const fdc = createFdcClient({ env, request });
  return async (req, context) => {
    const json = (status, data) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
    if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
    const bearer = req.headers.get("authorization");
    if (!/^Bearer [A-Za-z0-9._-]{1,8192}$/.test(bearer || "")) return json(401, { error: "sign_in_required" });

    let input, barcode;
    try {
      const raw = mealPhoto ? "{}" : await req.text();
      if (raw.length > 1024) return json(413, { error: "invalid_lookup" });
      const { action, query } = JSON.parse(raw);
      if (mealPhoto) {
        // The capability endpoint never needs an image body.
      } else if (action === "barcode" && typeof query === "string" && (barcode = gtin(query))) {
        input = searchInput({ query, mode: "branded" });
      } else if (action === "search" && typeof query === "string") {
        input = searchInput({ query, mode: "all" });
      } else {
        return json(400, { error: "invalid_lookup" });
      }
    } catch {
      return json(400, { error: "invalid_lookup" });
    }

    try {
      const { supabaseUrl, supabaseKey, legacyAccess = false } = project(req, context);
      if (!supabaseUrl || !supabaseKey) return json(503, { error: "member_lookup_unavailable" });
      // Analysis always requires nutrition access, including on the legacy site.
      const migrationAccess = legacyAccess && !mealPhoto;
      const accessSignal = AbortSignal.timeout(5000);
      const accessRpc = name => request(supabaseUrl + "/rest/v1/rpc/" + name, {
        method: "POST", body: "{}", signal: accessSignal, redirect: "error",
        headers: { apikey: supabaseKey, Authorization: bearer, "Content-Type": "application/json" },
      });
      let access = await accessRpc(migrationAccess ? "get_my_client_migration_access" : "get_my_client_nutrition_contact");
      // Match nutrition.js. Never retry an actual access denial on a different contract.
      if (!migrationAccess && access.status === 404 && (await access.json())?.code === "PGRST202") {
        access = await accessRpc("get_my_client_nutrition_access");
      }
      if (access.status === 401 || access.status === 403) return json(403, { error: "nutrition_access_required" });
      if (!access.ok) return json(503, { error: "member_lookup_unavailable" });
      const membership = await access.json();
      const contact = typeof membership === "string" ? membership : membership?.contact_id;
      if (typeof contact !== "string" || !contactUuid.test(contact)) {
        return json(403, { error: "nutrition_access_required" });
      }

      if (mealPhoto) {
        if (Number(req.headers.get("content-length")) > maxImageLength + 4096) return json(413, { error: "invalid_meal_photo" });
        const raw = await req.text();
        if (!raw) return json(422, { error: "meal_photo_input_required" });
        if (raw.length > maxImageLength + 4096) return json(413, { error: "invalid_meal_photo" });
        let value;
        try { value = JSON.parse(raw); }
        catch { return json(400, { error: "invalid_meal_photo" }); }
        return json(200, await estimateMealPhoto({ value, fdc, env, request }));
      }

      const stored = await referenceFoods(input.query, Boolean(barcode), {
        env, request, bearer, supabaseUrl, signal: AbortSignal.timeout(3500),
      });
      if (stored.length) return json(200, { foods: stored });
      const signal = AbortSignal.timeout(9000);
      const search = await fdc("foods/search", input, signal);
      if (barcode && Array.isArray(search.foods)) {
        const matching = food => typeof food.gtinUpc === "string" && gtin(food.gtinUpc) === barcode;
        let matches = search.foods.filter(matching);
        const alternate = input.query.length < 13 ? barcode.slice(1) : barcode.slice(2);
        if (!matches.length && gtin(alternate) === barcode && alternate !== input.query) {
          const retry = await fdc("foods/search", { ...input, query: alternate }, signal);
          if (!Array.isArray(retry.foods)) throw new Error("Invalid food search");
          matches = retry.foods.filter(matching);
        }
        search.foods = matches.sort((a, b) =>
          String(b.publicationDate || "").localeCompare(String(a.publicationDate || "")) || b.fdcId - a.fdcId);
      }
      const ids = [...new Set(summarizeSearch(search).map(food => food.fdcId))].slice(0, barcode ? 1 : 10);
      if (!ids.length) return json(200, { foods: [] });
      const detail = await fdc("foods", { fdcIds: ids, format: "full" }, signal);
      if (!Array.isArray(detail)) throw new Error("Invalid food details");
      const byId = new Map(detail.map(food => [food.fdcId, food]));
      const foods = ids.flatMap(fdcId => {
        const food = byId.get(fdcId);
        if (!food || (barcode && (typeof food.gtinUpc !== "string" || gtin(food.gtinUpc) !== barcode))) return [];
        const { name, brand, nutrition, source_data_type, source_portions, barcode: code } = normalize(food);
        return [{ id: "usda:" + fdcId, fdc_id: fdcId, name, brand, nutrition, source_data_type, source_portions,
          barcode: code, grams_per_serving: 100, serving_size: 100, serving_unit: "g" }];
      });
      return json(200, { foods });
    } catch (error) {
      if (error.status === 403) return json(403, { error: "nutrition_access_required" });
      if (mealPhoto) return json(error.photoCode ? error.status : [429, 503].includes(error.status) ? error.status : 502,
        { error: error.photoCode || "meal_photo_unavailable" });
      const status = [429, 503].includes(error.status) ? error.status : 502;
      return json(status, { error: "fooddata_central_unavailable" });
    }
  };
}

module.exports = { createHandler };
