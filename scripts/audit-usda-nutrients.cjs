"use strict";

// Offline replay only. Verify the original files and hosted batch receipts
// before writing the report. No credentials, diary entries or profile values.
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");
const { profile } = require("./import-usda.cjs");
const { normalize } = require("../netlify/lib/fooddata.cjs");

const read = p => JSON.parse(fs.readFileSync(p, "utf8"));
const hash = value => crypto.createHash("sha256").update(value).digest("hex");
async function fileHash(file) {
  const h = crypto.createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) h.update(chunk);
  return h.digest("hex");
}
function coverage(fields) {
  const counts = new Map();
  for (const {nutrient_key:key, name, category, unit} of fields) {
    assert(!counts.has(key) && /^[a-z][a-z_0-9]*$/.test(key), key);
    counts.set(key, {key, name, category, unit, active:true, present:0, zero:0, recovered:0, recoveredZero:0});
  }
  // Additional catalog migration. Include this imported field even on the
  // older TEST catalog, while keeping its scope visible to reviewers.
  if (!counts.has("taurine_g")) counts.set("taurine_g", {
    key:"taurine_g", name:"Taurine", category:"amino_acids", unit:"g", active:false,
    present:0, zero:0, recovered:0, recoveredZero:0,
  });
  let total = 0;
  function add(before, after) {
    total++;
    const changes = {};
    for (const [key, amount] of Object.entries(before)) {
      assert.equal(after[key], amount, "Existing field changed: " + key);
    }
    for (const [key, amount] of Object.entries(after)) {
      const row = counts.get(key);
      assert(row && Number.isFinite(amount) && amount >= 0, key);
      if (Object.hasOwn(before, key)) {
        row.present++;
        if (amount === 0) row.zero++;
      } else {
        changes[key] = amount;
        row.recovered++;
        if (amount === 0) row.recoveredZero++;
      }
    }
    return changes;
  }
  function report() {
    return [...counts.values()].map(row => ({
      ...row, missing:total-row.present, positive:row.present-row.zero, corrected:row.present+row.recovered,
      status:!row.present ? "absent" : row.present === total ? "complete" : "partial",
    }));
  }
  return {add, report};
}

async function audit([catalogPath, initialPath, expandedPath, mirrorPath, receipts, output]) {
  assert(output, "Use catalog.json initial.json additional.ndjson mirror.db receipts-directory output-directory");
  const receipt = name => read(path.join(receipts, name + ".json"));
  const manifest = receipt("manifest");
  const hosted = receipt("hosted-count");
  const imported = receipt("import");
  assert.equal(imported.project, "ferlxtisjxdvkjkgkqiy");
  const initialHash = await fileHash(initialPath);
  assert.equal(initialHash, "461583ad8cb443c3dd8d0cddb956f18d058a34ed28378ada0ec26712327b0006");
  const expandedHash = await fileHash(expandedPath);
  assert.equal(expandedHash, imported.sourceSha256);
  const mirrorHash = await fileHash(mirrorPath);
  assert.equal(mirrorHash, manifest.archive.sha256);
  const fields = coverage(read(catalogPath));
  const ids = new Set(), changes = [], totals = {};
  const sourceKeys = {
    vitamin_d_ug:[1110], vitamin_e_mg:[2068], fat_g:[1085], carbohydrate_g:[1050],
    lutein_zeaxanthin_ug:[1119,1121], folate_ug:[1186,1187],
  };
  function record(food, mapped) {
    const {fdc_id, source_data_type, source_version, nutrition} = food;
    assert(Number.isSafeInteger(fdc_id) && !ids.has(fdc_id));
    assert.match(source_version, /^[a-f0-9]{64}$/);
    assert.equal(food.source_metadata.basis_grams, 100);
    ids.add(fdc_id);
    totals[source_data_type] = (totals[source_data_type] || 0) + 1;
    const additions = fields.add(nutrition, mapped.nutrition);
    if (!Object.keys(additions).length) return;
    const inputs = Object.keys(additions).flatMap(k => sourceKeys[k]);
    const amounts = mapped.source_metadata.nutrients.filter(n => inputs.includes(n.id))
      .map(({id,amount,unit}) => ({id,amount,unit}));
    assert.equal(amounts.length, inputs.length);
    changes.push({fdc_id, source_version, additions, amounts});
  }

  // The original 11,373 records retain a compact source reference. Match
  // the full mirror by FDC ID, description, date, type and all stored values.
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(mirrorPath, { readOnly:true });
  try {
    const nutrients = Object.fromEntries(db.prepare("select * from nutrients").all()
      .map(n=>[n.id, {id:n.id, name:n.name, unitName:n.unit_name}]));
    const foodById = db.prepare("select data_type,description,publication_date from foods where fdc_id=?");
    const amounts = db.prepare("select nutrient_id,amount from food_nutrients where food_fdc_id=?");
    amounts.setReturnArrays(true);
    for (const food of read(initialPath)) {
      const raw = foodById.get(food.fdc_id);
      assert.equal(raw.description.trim(),food.name);
      assert.equal(raw.publication_date,food.source_metadata.publication_date);
      assert.equal(raw.data_type,food.source_data_type.toLowerCase().replace(" ","_"));
      record(food, profile({fdcId:food.fdc_id, description:food.name, dataType:food.source_data_type,
        foodNutrients:amounts.all(food.fdc_id)}, nutrients, manifest.archive, {outOfRange:0,negativeAmounts:0}));
    }
  } finally { db.close(); }
  assert.equal(ids.size, imported.before);
  const batches = fs.readFileSync(path.join(receipts,"batches.ndjson"),"utf8").trim().split("\n")
    .map(line => JSON.parse(line)).sort((a,b)=>a.index-b.index);
  assert.equal(new Set(batches.map(b=>b.request)).size, imported.batches);
  let index = 0;
  const group = [];
  for await (const line of readline.createInterface({input:fs.createReadStream(expandedPath)})) {
    const food = JSON.parse(line);
    const m = food.source_metadata;
    assert.equal(hash(JSON.stringify(m)), food.source_version);
    assert.equal(m.fdc_id, food.fdc_id);
    record(food, normalize({fdcId:food.fdc_id, description:food.name, dataType:food.source_data_type,
      foodNutrients:m.nutrients.map(n => ({amount:n.amount, nutrient:{id:n.id, name:n.name, unitName:n.unit}}))},
      { archive:true }));
    group.push(line);
    const b = batches[index];
    if (group.length === b.rows) {
      assert.equal(b.index, index++);
      assert.equal(b.status, 200);
      assert.equal(b.inserted, b.rows);
      assert.equal(hash('{"p_foods":[' + group.join(",") + "]}"), b.sha256);
      group.length = 0;
    }
  }
  assert.equal(group.length, 0);
  assert.equal(index, imported.batches);
  assert.equal(index, batches.length);
  assert.equal(ids.size, hosted.foods);
  assert.equal(ids.size, hosted.unique_fdc_ids);
  const idHash = hash([...ids].sort((a,b)=>a-b).join(","));
  assert.equal(idHash, hosted.ordered_id_sha256);
  const rows = fields.report();
  fs.mkdirSync(output, {recursive:true});
  const write = (name, content) => fs.writeFileSync(path.join(output,name), content, {mode:0o600});
  const patch = changes.map(c=>JSON.stringify(c)).join("\n") + "\n";
  write("review-only.ndjson",patch);
  const summary = {
    checkedAt:hosted.checked_at, foods:ids.size, totals, initialHash, expandedHash, mirrorHash,
    verifiedBatches:index, idHash, affectedFoods:changes.length, patchHash:hash(patch),
    recovered:rows.reduce((sum,n)=>sum+n.recovered,0),
  };
  write("coverage.json", JSON.stringify({summary,rows},null,2)+"\n");
  const csv = value => '"' + String(value).replaceAll('"','""') + '"';
  write("coverage.csv", [Object.keys(rows[0]),...rows.map(r=>Object.values(r))]
    .map(values => values.map(csv).join(",")).join("\n") + "\n");
  console.log(summary);
}
if (require.main === module) audit(process.argv.slice(2)).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
module.exports = {coverage};
