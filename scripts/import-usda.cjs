"use strict";

const { spawn } = require("node:child_process");
const { createHash } = require("node:crypto");
const { once } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const { createInterface } = require("node:readline");
const { parseArgs } = require("node:util");
const { normalize, additional } = require("../netlify/lib/fooddata.cjs");

function profile(food, catalog, archive, stats) {
  if (!food.description?.trim()) { stats.missingName++; return; }
  const measurements = new Map();
  const excluded = [];
  for (const [id, amount] of food.foodNutrients) {
    if (!Number.isFinite(amount) || !catalog[id]) {
      throw new Error("Invalid USDA nutrient on FDC " + food.fdcId);
    }
    // Negative nutrient-by-difference results are unknown, never zero.
    if (amount < 0) { stats.negativeAmounts++; excluded.push([id, amount]); continue; }
    const ceiling = { g: 100, mg: 100000, ug: 100000000, kcal: 1000, kj: 4184 };
    const unit = catalog[id].unitName.trim().toLowerCase().replace(/[µμ]/g, "u").replace(/^mcg$/, "ug");
    if (amount > (ceiling[unit] ?? 1e9)) {
      stats.outOfRange++; excluded.push([id, amount]); continue;
    }
    if (measurements.has(id) && measurements.get(id).amount !== amount) {
      throw new Error("Conflicting USDA nutrient on FDC " + food.fdcId);
    }
    measurements.set(id, { nutrient: catalog[id], amount });
  }
  const servingSizeUnit = /^(?:g|grm|gm|grams?)$/i.test(food.servingSizeUnit) ? "g" : food.servingSizeUnit;
  const record = normalize({ ...food, servingSizeUnit, foodNutrients: [...measurements.values()] }, { archive: true });
  if (!Object.keys(record.nutrition).length) { stats.noMappedNutrients++; return; }
  const meta = record.source_metadata;
  if (excluded.length) meta.excluded_nutrient_amounts = excluded;
  if (food.dataType === "Branded") meta.label_serving = {
    size: food.servingSize, unit: food.servingSizeUnit, household: food.householdServingFullText,
  };
  meta.mapping_version = Math.max(2, meta.mapping_version);
  meta.archive = archive.name;
  meta.archive_sha256 = archive.sha256;
  meta.dataset_version = archive.version;
  record.source_version = createHash("sha256").update(JSON.stringify(meta)).digest("hex");
  return record;
}

function options(args) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    output: { type: "string" }, "apply-local": { type: "string" }, port: { type: "string" },
  } });
  const database = values["apply-local"];
  const port = Number(values.port ?? 55439);
  if (!positionals.length || !Number.isInteger(port) || port < 1 || port > 65535 ||
      (values.port && !database) || (database !== undefined && !/^rva_usda_test_[a-z0-9_]{1,40}$/.test(database))) {
    throw new Error("Usage: node scripts/import-usda.cjs [--output new.ndjson] [--apply-local rva_usda_test_NAME --port 55439] FoodData_Central_…zip …");
  }
  const archives = positionals.map(file => {
    const name = path.basename(file);
    const match = /^FoodData_Central_(foundation_food|sr_legacy_food|branded_food)_csv_(\d{4}-\d{2}(?:-\d{2})?)(?:-[\w-]+)?\.zip$/i.exec(name);
    if (!match) throw new Error("Expected an FDC CSV archive with the release date in its filename");
    return { file, name, kind: match[1].toLowerCase(), version: match[2] };
  });
  return { database, port, output: values.output, archives };
}

async function runArchive(archive, client, output) {
  const hash = createHash("sha256");
  for await (const chunk of fs.createReadStream(archive.file)) hash.update(chunk);
  archive.sha256 = hash.digest("hex");
  const stats = { archive: archive.name, sha256: archive.sha256, candidates: 0, prepared: 0,
    inserted: client ? 0 : null, missingName: 0, noMappedNutrients: 0, negativeAmounts: 0, outOfRange: 0 };
  const batch = [];
  async function flush() {
    if (!batch.length) return;
    if (client) {
      const query = "SELECT public.import_usda_foods($1::jsonb) AS inserted";
      const { rows } = await client.query(query, [JSON.stringify(batch)]);
      stats.inserted += rows[0].inserted;
    }
    if (output) await output.writeFile(batch.map(row => JSON.stringify(row) + "\n").join(""));
    batch.length = 0;
  }
  const child = spawn("python3", [path.join(__dirname, "usda-csv.py"), archive.file, archive.kind],
    { stdio: ["ignore", "pipe", "inherit"] });
  const exit = once(child, "close");
  let catalog;
  try {
    for await (const line of createInterface({ input: child.stdout, crlfDelay: Infinity })) {
      if (!catalog) { catalog = JSON.parse(line); continue; }
      stats.candidates++;
      const record = profile(JSON.parse(line), catalog, archive, stats);
      if (!record) continue;
      stats.prepared++;
      batch.push(record);
      if (batch.length === 100) await flush();
    }
    if ((await exit)[0] !== 0 || !catalog || !stats.candidates) throw new Error("Could not read " + archive.name);
    await flush();
    return stats;
  } finally { if (child.exitCode == null) child.kill(); }
}

async function main(args) {
  const { database, port, output, archives } = options(args);
  const client = database && new (require("pg").Client)({
    host: "127.0.0.1", user: "postgres", port, database, ssl: false,
  });
  const file = output && await fs.promises.open(output, "wx", 0o600);
  try {
    if (client) {
      await client.connect();
      const { rows } = await client.query("SELECT current_database() AS db, inet_server_addr()::text AS host");
      if (rows[0].db !== database || rows[0].host !== "127.0.0.1/32") throw new Error("Disposable loopback database required");
    }
    for (const archive of archives) console.log(JSON.stringify(await runArchive(archive, client, file)));
  } finally {
    if (file) await file.close();
    if (client) await client.end();
  }
}

if (require.main === module) main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
module.exports = { profile, options, additional };
