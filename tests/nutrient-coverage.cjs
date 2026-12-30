"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {coverage} = require("../scripts/audit-usda-nutrients.cjs");
const {normalize, mapping, additional} = require("../netlify/lib/fooddata.cjs");
const {profile} = require("../scripts/import-usda.cjs");

const apiFood = {fdcId:1, dataType:"Foundation", description:"Example"};
const parse = (...rows) => normalize({...apiFood,
  foodNutrients:rows.map(([id,amount,unitName])=>({nutrient:{id,unitName},amount}))});
const nutrient = nutrient_key => ({nutrient_key, name:nutrient_key, category:"test", unit:"g"});

test("distinguish measured zero from an absent field, keep target values out of the audit", () => {
  const audit = coverage([{...nutrient("protein_g"),target:31}, nutrient("fat_g"), nutrient("omega3_g")]);
  audit.add({protein_g:0, fat_g:1}, {protein_g:0, fat_g:1});
  assert.deepEqual(audit.add({protein_g:2},{protein_g:2, fat_g:0}),{fat_g:0});
  const rows = audit.report();
  assert.deepEqual(rows.slice(0,3).map(r=>[r.present,r.zero,r.positive,r.missing,r.recoveredZero,r.status]),[
    [2,1,1,0,0,"complete"], [1,0,1,1,1,"partial"], [0,0,0,2,0,"absent"],
  ]);
  assert(!Object.hasOwn(rows[0],"target"));
  assert.equal(rows.at(-1).active,false);
});

test("the audit stops if an existing measurement changes, goes missing or uses an unknown key", () => {
  for (const next of [{}, {protein_g:1}, {protein_g:0,bogus:3}, {protein_g:0,taurine_g:-1}]) {
    assert.throws(()=>coverage([nutrient("protein_g")]).add({protein_g:0},next));
  }
});

test("the app catalog and the active USDA import mappings agree on units and the five uncovered fields", () => {
  const seed = readFileSync("supabase/environment-migrations/habit-preview/20261004013000_nutrition_engine_nutrient_catalog.sql","utf8");
  const expected = new Map([...seed.matchAll(/\('([a-z0-9_]+)','[^']+','[^']+','([^']+)',(?:true|false),\d+\)/g)]
    .map(([,key,unit])=>[key,unit.replace("µ","u")]));
  assert.equal(expected.size,101);
  expected.set("taurine_g","g");
  const mapped = new Map([...Object.values(mapping),...additional.map(([,k,u])=>[k,u])]);
  for (const [key,unit] of mapped) assert.equal(expected.get(key),unit,key);
  assert.deepEqual([...expected.keys()].filter(k=>!mapped.has(k)),
    ["net_carbs_g","omega3_g","omega6_g","oxalate_mg","phytate_mg"]);
});

test("the live and archive paths agree on the extra active catalog mappings", () => {
  const rows = additional.map(([id,key,unit])=>[id,id/1000,unit==="ug"?"mcg":unit]);
  const catalog = Object.fromEntries(rows.map(([id,,unitName])=>[id,{id,unitName}]));
  const live = parse(...rows);
  const stored = profile({...apiFood,foodNutrients:rows},catalog,{}, {});
  for(const [,key] of additional) {
    if (key!=="taurine_g") assert.equal(live.nutrition[key],stored.nutrition[key]);
  }
  assert.equal(stored.nutrition.taurine_g,1.234);
  assert.deepEqual(live.source_metadata.unmapped_nutrient_ids,[1234]);
  assert.equal(live.nutrition.soluble_fiber_g,1.082);
  assert.equal(live.nutrition.iodine_ug,1.1);
  assert.equal(live.nutrition.chromium_ug,1.096);
});

test("vitamin D IU belongs only to 1110, with an explicit microgram result first", () => {
  const result = parse([1110,400,"IU"], [1104,400,"IU"], [1124,400,"IU"]);
  assert.deepEqual(result.nutrition,{vitamin_d_ug:10});
  assert.equal(result.source_metadata.mapping_version,3);
  assert.deepEqual(result.source_metadata.unmapped_nutrient_ids,[1104,1124]);
  assert.equal(parse([1110,80,"IU"],[1114,0,"mcg"]).nutrition.vitamin_d_ug,0);
  assert.equal(parse([1110,0,"iu"]).nutrition.vitamin_d_ug,0);
  assert.equal(parse([1110,40,"g"]).nutrition.vitamin_d_ug,undefined);
});

test("the total fat, carbohydrate and vitamin E alternatives only fill absent fields", () => {
  const rows = [[1085,30,"g"],[1050,22,"g"],[2068,2,"mg"]];
  assert.deepEqual(parse(...rows).nutrition, {fat_g:30,carbohydrate_g:22,vitamin_e_mg:2});
  const direct = parse(...rows,[1004,0,"g"],[1005,17,"g"],[1109,1,"mg"]);
  assert.deepEqual(direct.nutrition,{fat_g:0,carbohydrate_g:17,vitamin_e_mg:1});
});

test("lutein plus zeaxanthin and total folate require both parts or the direct total", () => {
  const left = [[1119,0,"µg"],[1186,200,"ug"]];
  const right = [[1121,50,"μg"],[1187,35,"mcg"]];
  assert.deepEqual(parse(...left,[1190,375,"ug"]).nutrition,{});
  assert.deepEqual(parse(...right).nutrition,{});
  assert.deepEqual(parse(...left,...right).nutrition,{lutein_zeaxanthin_ug:50,folate_ug:235});
  const preferred = parse(...left,...right,[1123,44,"ug"],[1177,210,"ug"]);
  assert.deepEqual(preferred.nutrition,{lutein_zeaxanthin_ug:44,folate_ug:210});
});

test("the archive converter rejects out-of-range amounts in any microgram spelling", () => {
  for (const unitName of ["ug","µg","μg","mcg"]) {
    const stats = {outOfRange:0, noMappedNutrients:0};
    const record = profile({...apiFood, foodNutrients:[[1100,1e9]]},{1100:{id:1100,unitName}}, {},stats);
    assert.equal(record,undefined);
    assert.equal(stats.outOfRange,1);
  }
});
