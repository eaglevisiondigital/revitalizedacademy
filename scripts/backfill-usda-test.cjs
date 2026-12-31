"use strict";

// One reviewed TEST catalog only. No URL or project override. Dry by default.
// Use direct PostgreSQL from the TEST project when approved connectivity exists.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {createHash} = require("node:crypto");
const {normalize} = require("../netlify/lib/fooddata.cjs");
const project = "ferlxtisjxdvkjkgkqiy";
const artifact = "812445418bdb44dc0dd892b8f0b587eb2cc5f4fde6d4b0613441085af4a45e36";
const mirror = "5b571ca4360f2576cdbf42c7a380efb24d1b6b1088fa1564fa8789986e1c2cc9";
const sha = value => createHash("sha256").update(value).digest("hex");

function read(file) {
  const raw = fs.readFileSync(file);
  assert.equal(sha(raw),artifact,"Use only the reviewed December 30 correction file");
  const rows = raw.toString("utf8").trimEnd().split("\n").map(line=>JSON.parse(line));
  assert.equal(rows.length,73276);
  assert.equal(new Set(rows.map(r=>r.fdc_id)).size,rows.length);
  return rows.sort((a,b)=>a.fdc_id-b.fdc_id);
}

async function batch(db, rows) {
  const {rows:existing} = await db.query(`
    SELECT fdc_id, source_version, source_metadata, nutrition, name, source_data_type
    FROM private.usda_foods WHERE fdc_id = ANY($1::integer[]) ORDER BY fdc_id FOR UPDATE
  `, [rows.map(r=>r.fdc_id)]);
  assert.equal(existing.length,rows.length,"A reviewed food is missing");
  const changes = existing.map((food,i)=>{
    const r = rows[i];
    const m = food.source_metadata;
    assert.equal(r.fdc_id,food.fdc_id);
    assert.equal(r.source_version,food.source_version,"Source changed or already repaired");
    assert.equal(m.provider,"usda_fdc");
    assert.equal(m.fdc_id,r.fdc_id);
    assert.equal(m.basis_grams,100);
    assert.equal(m.data_type,food.source_data_type);
    assert(!m.nutrient_repair);
    const computed = normalize({fdcId:food.fdc_id, description:food.name, dataType:food.source_data_type,
      foodNutrients:r.amounts.map(n=>({amount:n.amount,nutrient:{id:n.id,unitName:n.unit}}))});
    assert.deepEqual(r.additions,computed.nutrition);
    assert(Object.keys(r.additions).every(k=>!Object.hasOwn(food.nutrition,k)), "Existing value would change");
    const ids = new Set(r.amounts.map(n=>n.id));
    if (m.nutrients) {
      for (const n of r.amounts) assert(m.nutrients.some(x=>x.id===n.id && x.unit===n.unit && x.amount===n.amount));
    }
    const next = {...m, mapping_version:3, nutrient_repair:{
      prior_version:r.source_version, prior_mapping:m.mapping_version, prior_unmapped:m.unmapped_nutrient_ids,
      input_sha256:artifact, mirror_sha256:mirror, measured:r.amounts, added:r.additions,
    }};
    if (m.unmapped_nutrient_ids) next.unmapped_nutrient_ids = m.unmapped_nutrient_ids.filter(id=>!ids.has(id));
    return {id:r.fdc_id, previous:r.source_version, version:sha(JSON.stringify(next)), metadata:next, additions:r.additions};
  });
  const result = await db.query(`
    UPDATE private.usda_foods AS f
       SET nutrition = f.nutrition || x.additions,
           source_version = x.version, source_metadata = x.metadata
      FROM jsonb_to_recordset($1::jsonb) x(id integer,previous text,version text,metadata jsonb,additions jsonb)
     WHERE f.fdc_id=x.id AND f.source_version=x.previous
       AND NOT EXISTS (SELECT FROM jsonb_object_keys(x.additions) AS additions(key) WHERE f.nutrition ? additions.key)
    RETURNING f.fdc_id
  `,[JSON.stringify(changes)]);
  assert.equal(result.rows.length,rows.length);
}

async function backfill(db,rows,apply) {
  await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
  try {
    await db.query("SET LOCAL lock_timeout = '3s'");
    for (let start=0;start<rows.length;start+=500) await batch(db,rows.slice(start,start+500));
    await db.query(apply ? "COMMIT" : "ROLLBACK");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
}

async function main([file,flag,...rest]) {
  assert(file && !rest.length && [undefined,"--verify-test","--apply-test"].includes(flag),
    "Use review-only.ndjson with an optional --verify-test or --apply-test");
  const rows = read(file);
  console.log("Verified reviewed TEST corrections",rows.length);
  if (!flag) return;
  assert(process.env.RVA_TEST_DATABASE_PASSWORD,"TEST database password required");
  const db = new (require("pg").Client)({
    host:"db."+project+".supabase.co", port:5432, user:"postgres", database:"postgres",
    password:process.env.RVA_TEST_DATABASE_PASSWORD, ssl:{rejectUnauthorized:true}, connectionTimeoutMillis:10000,
  });
  await db.connect();
  try {
    await backfill(db, rows, flag==="--apply-test");
    console.log(project,flag==="--apply-test"?"committed":"rolled back",rows.length);
  } finally { await db.end(); }
}
if(require.main===module) main(process.argv.slice(2)).catch(error=>{
  console.error(error.message);
  process.exitCode=1;
});
module.exports = {read, backfill};
