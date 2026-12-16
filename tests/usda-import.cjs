"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { additional, options, profile } = require("../scripts/import-usda.cjs");
const { mapping } = require("../netlify/lib/fooddata.cjs");

const root = path.resolve(__dirname, "..");
const file = "FoodData_Central_branded_food_csv_2026-04-30-fixture.zip";
const archive = { name: file, version: "2026-04-30", sha256: "1".repeat(64) };
const tomato = {
  fdcId: 750854, dataType: "Branded", description: "Tuttorosso Green Italian Diced Tomatoes No Salt Added 14.5oz",
  servingSize: 121, servingSizeUnit: "g", householdServingFullText: "1/2 Cup", gtinUpc: "00072940755050",
  foodNutrients: [[1008, 33], [1093, 12], [1162, 0]],
};
const catalog = {
  1008: { id: 1008, name: "Energy", unitName: "KCAL" },
  1093: { id: 1093, name: "Sodium, Na", unitName: "MG" },
  1162: { id: 1162, name: "Vitamin C, total ascorbic acid", unitName: "MG" },
};

test("default is offline dry-run and apply-local only accepts a named disposable database", () => {
  const opt = options([file]);
  assert.equal(opt.database, undefined);
  assert.equal(opt.output, undefined);
  assert.equal(opt.archives[0].version, "2026-04-30");
  assert.equal(options(["--apply-local", "rva_usda_test_1", "--port", "5432", file]).port, 5432);
  for (const db of ["postgres", "", "rva_usda_test_", "rva_usda_test_1.host", "postgres://remote/db"]) {
    assert.throws(() => options(["--apply-local", db, file]));
  }
  assert.throws(() => options(["--host", "remote.invalid", file]));
  assert.throws(() => options(["--apply-local", "rva_usda_test_1", "--port", "65536", file]));
  assert.throws(() => options(["food.csv"]));
});

test("Branded servings preserve the label and require an explicit gram unit to scale", () => {
  for (const unit of ["g", "GRM", "GM", "mL", "MLT", "IU", null]) {
    const food = profile({ ...tomato, servingSizeUnit: unit }, catalog, archive, {});
    assert.deepEqual(food.source_metadata.label_serving, { size: 121, unit, household: "1/2 Cup" });
    assert.equal(food.nutrition.energy_kcal, 33);
    if (["g", "GRM", "GM"].includes(unit)) {
      assert.equal(food.source_portions[0].gram_weight, 121);
      assert.equal(food.nutrition.energy_kcal * food.source_portions[0].gram_weight / 100, 39.93);
    } else {
      assert.deepEqual(food.source_portions, []);
    }
  }
});

test("extra mappings preserve catalog units and measured zeros and leave unknown aggregates absent", () => {
  const sql = fs.readFileSync(path.join(root, "supabase/migrations/20261006164158_production_durable_content.sql"), "utf8");
  const units = new Map([...sql.matchAll(/\('([^']+)','[^']+','[^']+','([^']+)'/g)]
    .map(([, key, unit]) => [key, unit.replace("µ", "u")]));
  // USDA 1234 is measured in grams. It extends the original RVA catalog.
  units.set("taurine_g", "g");
  const ids = new Set(Object.keys(mapping).map(Number));
  const source = { ...catalog };
  const synthetic = [...tomato.foodNutrients];
  for (const [id, key, unitName] of additional) {
    assert.equal(unitName, units.get(key), key);
    assert.equal(ids.has(id), false);
    ids.add(id);
    source[id] = { id, unitName };
    synthetic.push([id, 0]);
  }
  source[1269] = { id: 1269, name: "PUFA 18:2", unitName: "g" };
  synthetic.push([1269, 1]);
  const { nutrition, source_metadata } = profile({ ...tomato, foodNutrients: synthetic }, source, archive, {});
  for (const [, key] of additional) assert.equal(nutrition[key], 0, key);
  assert.deepEqual(source_metadata.unmapped_nutrient_ids, [1269]);
  assert.equal(nutrition.protein_g, undefined);
  assert.equal(nutrition.omega3_g, undefined);
  assert.equal(nutrition.omega6_g, undefined);
  assert.equal(nutrition.vitamin_c_mg, 0);
});

test("SR Legacy avocado 171705 retains the three measured plant sterols individually", () => {
  const nutrients = {
    1285: { id: 1285, name: "Stigmasterol", unitName: "MG" },
    1286: { id: 1286, name: "Campesterol", unitName: "MG" },
    1288: { id: 1288, name: "Beta-sitosterol", unitName: "MG" },
  };
  const avocado = profile({
    fdcId: 171705, description: "Avocados, raw, all commercial varieties", dataType: "SR Legacy",
    foodNutrients: [[1285, 2], [1286, 5], [1288, 76]],
  }, nutrients, { ...archive, name: "FoodData_Central_sr_legacy_food_csv_2018-04.zip", version: "2018-04" }, {});
  assert.deepEqual(avocado.nutrition, { stigmasterol_mg: 2, campesterol_mg: 5, beta_sitosterol_mg: 76 });
  assert.deepEqual(avocado.source_metadata.unmapped_nutrient_ids, []);
});

test("exclude impossible amounts, count empty profiles and reject ambiguous or malformed input", () => {
  const stats = { outOfRange: 0, negativeAmounts: 0, noMappedNutrients: 0, missingName: 0 };
  const invalid = [[1008, -1], [1093, 40000000]];
  assert.equal(profile({ ...tomato, foodNutrients: invalid }, catalog, archive, stats), undefined);
  assert.equal(profile({ ...tomato, description: " " }, catalog, archive, stats), undefined);
  assert.deepEqual(stats, { outOfRange: 1, negativeAmounts: 1, noMappedNutrients: 1, missingName: 1 });
  const partial = profile({ ...tomato, foodNutrients: [...invalid, [1162, 0]] }, catalog, archive, stats);
  assert.deepEqual(partial.nutrition, { vitamin_c_mg: 0 });
  assert.deepEqual(partial.source_metadata.excluded_nutrient_amounts, invalid);
  for (const foodNutrients of [[[1008, 5], [1008, 6]], [[9999, 1]], [[1008, "8"]], [[1008, NaN]]]) {
    assert.throws(() => profile({ ...tomato, foodNutrients }, catalog, archive, stats));
  }
});

function fixture(t, filename, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rva-fdc-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const zip = path.join(dir, filename);
  const out = path.join(dir, "profiles.ndjson");
  const run = (...args) => spawnSync(process.execPath, [path.join(root, "scripts/import-usda.cjs"), ...args], { encoding: "utf8" });
  const makeZip = spawnSync("python3", ["-c", `
import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1], 'w', zipfile.ZIP_DEFLATED) as z:
    for name, content in json.load(sys.stdin).items():
        z.writestr("release/" + name + ".csv", content)
`, zip], { input: JSON.stringify(files), encoding: "utf8" });
  assert.equal(makeZip.status, 0, makeZip.stderr);
  return { dir, out, run, zip };
}

test("Foundation keeps current members and both the household unit and modifier", t => {
  const { out, run, zip } = fixture(t, file.replace("branded_food", "foundation_food"), {
    food: 'fdc_id,data_type,description,publication_date\n321611,foundation_food,"Beans, snap, green, canned, regular pack, drained solids",2019-04-01\n2,foundation_food,retired,\n',
    foundation_food: 'fdc_id\n321611\n',
    measure_unit: 'id,name\n1000,cup\n',
    food_portion: 'id,fdc_id,amount,measure_unit_id,portion_description,modifier,gram_weight\n118859,321611,1,1000,,drained,129\n',
    nutrient: 'id,name,unit_name\n1008,Energy,KCAL\n',
    food_nutrient: 'fdc_id,nutrient_id,amount\n321611,1008,21\n',
  });
  const result = run("--output", out, zip);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).candidates, 1);
  const record = JSON.parse(fs.readFileSync(out, "utf8"));
  assert.deepEqual(record.source_portions, [{ id: "118859", amount: 1, gram_weight: 129, description: "cup, drained" }]);
});

test("stream ZIP with multiline CSV records, preserve UPC and provenance, refuse output overwrite", t => {
  // Minimal extract from FDC 750854 and one synthetic row without any amounts.
  const files = {
    food: 'fdc_id,data_type,description,publication_date\n750854,branded_food,"' + tomato.description + '",2020-02-27\n2,branded_food,empty,\n',
    branded_food: 'fdc_id,brand_owner,gtin_upc,serving_size,serving_size_unit,household_serving_fulltext\n750854,Red Gold,00072940755050,121,g,"1/2\nCup"\n2,,,,,\n',
    nutrient: 'id,name,unit_name\n1008,Energy,KCAL\n1093,"Sodium, Na",MG\n1162,"Vitamin C, total ascorbic acid",MG\n',
    food_nutrient: 'fdc_id,nutrient_id,amount\n750854,1008,33\n750854,1093,12\n750854,1162,0\n2,1008,\n',
  };
  const { dir, out, run, zip } = fixture(t, file, files);
  const dry = run(zip);
  assert.equal(dry.status, 0, dry.stderr);
  assert.deepEqual(fs.readdirSync(dir), [file]);
  const exportResult = run("--output", out, zip);
  assert.equal(exportResult.status, 0, exportResult.stderr);
  assert.equal(exportResult.stdout, dry.stdout);
  const { candidates, prepared, inserted, noMappedNutrients } = JSON.parse(dry.stdout);
  assert.deepEqual([candidates, prepared, inserted, noMappedNutrients], [2, 1, null, 1]);
  const record = JSON.parse(fs.readFileSync(out, "utf8"));
  assert.equal(record.barcode, "00072940755050");
  assert.equal(record.brand, "Red Gold");
  assert.equal(record.source_portions[0].description, "1/2\nCup");
  assert.deepEqual(record.nutrition, { energy_kcal: 33, sodium_mg: 12, vitamin_c_mg: 0 });
  assert.equal(record.source_metadata.dataset_version, "2026-04-30");
  assert.equal(record.source_metadata.archive_sha256, createHash("sha256").update(fs.readFileSync(zip)).digest("hex"));
  assert.equal(record.source_metadata.basis_grams, 100);
  assert.match(record.source_version, /^[a-f0-9]{64}$/);
  assert.match(run("--output", out, zip).stderr, /EEXIST/);
});
