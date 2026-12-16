"use strict";

// Offline release operator only. Never imported by a Function or a page.
const { createReadStream } = require("node:fs");
const { createInterface } = require("node:readline");
const { createHash } = require("node:crypto");
const { parseArgs } = require("node:util");
const allowed = [require("../config/production.json"), require("../config/staging-preview.json")].map(c => c.supabaseUrl);

async function load(args, env = process.env, request = fetch) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    "apply-to": { type: "string" }, sha256: { type: "string" },
  } });
  const url = env.RVA_FOOD_DATABASE_SUPABASE_URL?.trim();
  const key = env.RVA_FOOD_DATABASE_SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !allowed.includes(url) || !key || values["apply-to"] !== url ||
      !/^[a-f0-9]{64}$/.test(values.sha256 || "") || positionals.length !== 1) {
    throw Error("Require configured project, --apply-to exact project URL, --sha256 approved file digest and one NDJSON path.");
  }
  const hash = createHash("sha256");
  for await (const bytes of createReadStream(positionals[0])) hash.update(bytes);
  if (hash.digest("hex") !== values.sha256) throw Error("Unexpected input digest.");
  const totals = {};
  let batch = [];
  async function flush() {
    if (!batch.length) return;
    const response = await request(url + "/rest/v1/rpc/import_usda_foods", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(45000),
      headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ p_foods: batch }),
    });
    if (!response.ok) throw Error("Import batch failed (HTTP " + response.status + "). Check the project and retry this file.");
    const inserted = await response.json();
    if (!Number.isInteger(inserted) || inserted < 0 || inserted > batch.length) throw Error("Unexpected import count.");
    const summary = totals[batch[0].source_data_type];
    summary.inserted += inserted;
    summary.replayed += batch.length - inserted;
    batch = [];
  }
  for await (const line of createInterface({ input: createReadStream(positionals[0]), crlfDelay: Infinity })) {
    const row = JSON.parse(line);
    const kind = row.source_data_type;
    if (!["Foundation", "SR Legacy", "Branded"].includes(kind) ||
        row.source_metadata?.provider !== "usda_fdc" || row.source_metadata.fdc_id !== row.fdc_id) {
      throw Error("Invalid FDC source row.");
    }
    if (batch.length && batch[0].source_data_type !== kind) await flush();
    totals[kind] ??= { inserted: 0, replayed: 0 };
    batch.push(row);
    if (batch.length === 100) await flush();
  }
  await flush();
  if (!Object.keys(totals).length) throw Error("Empty release.");
  return totals;
}

if (require.main === module) load(process.argv.slice(2)).then(result => console.log(JSON.stringify(result)))
  .catch(() => { console.error("USDA load stopped. Check arguments, approved input and project. Replay is safe by FDC ID."); process.exitCode = 1; });
module.exports = { load };
