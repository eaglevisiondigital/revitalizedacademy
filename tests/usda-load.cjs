"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { load } = require("../scripts/load-usda.cjs");
const { normalize } = require("../netlify/lib/fooddata.cjs");

test("operator loader validates the exact approved artifact and project before batching the service RPC", async t => {
  const dir = fs.mkdtempSync(join(tmpdir(), "usda-"));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const file = join(dir, "foods.ndjson");
  const first = normalize(require("./fixtures/usda-foods.json").foods[0]);
  const data = (JSON.stringify(first) + "\n").repeat(101);
  fs.writeFileSync(file, data);
  const url = require("../config/staging-preview.json").supabaseUrl;
  const env = { RVA_FOOD_DATABASE_SUPABASE_URL: url, RVA_FOOD_DATABASE_SUPABASE_SERVICE_ROLE_KEY: "fixture" };
  const args = ["--apply-to", url, "--sha256", createHash("sha256").update(data).digest("hex"), file];
  const sizes = [];
  async function mock(uri, options) {
    assert.equal(uri, url + "/rest/v1/rpc/import_usda_foods");
    assert.equal(options.headers.Authorization, "Bearer fixture");
    assert.equal(options.redirect, "error");
    sizes.push(JSON.parse(options.body).p_foods.length);
    return Response.json(sizes.length === 1 ? 1 : 0);
  }
  await assert.rejects(load([file], env, mock));
  await assert.rejects(load(args, { ...env, RVA_FOOD_DATABASE_SUPABASE_URL: "https://other.invalid" }, mock));
  await assert.rejects(load(args.with(3, "a".repeat(64)), env, mock));
  assert.equal(sizes.length, 0);
  assert.deepEqual(await load(args, env, mock), { [first.source_data_type]: { inserted: 1, replayed: 100 } });
  assert.deepEqual(sizes, [100, 1]);
  await assert.rejects(load(args, env, async () => Response.json({}, { status: 403 })), /403/);
});
