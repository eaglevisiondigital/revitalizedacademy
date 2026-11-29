const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const frozen = require("../docs/round6-r6-1-office-inventory.json");

const [baselinePath, candidatePath] = process.argv.slice(2);
assert.ok(baselinePath && candidatePath,
  "Usage: node scripts/compare-round6-office-release.cjs baseline.json candidate.json");

const load = (path) => JSON.parse(readFileSync(path, "utf8"));
const baseline = load(baselinePath);
const candidate = load(candidatePath);
const digestPattern = /^[a-f0-9]{64}$/;
const officeFunction = "affiliate-friday-office";

function ordered(rows, field) {
  const keys = rows.map((row) => row[field]);
  assert.equal(new Set(keys).size, keys.length, `Duplicate ${field}`);
  return [...rows].sort((left, right) => left[field].localeCompare(right[field]));
}

function functions(artifact) {
  return ordered(artifact.functions, "name").map(({ name, digest, routes }) => {
    assert.match(digest, digestPattern, `${name} requires its deployed SHA-256`);
    return { name, digest, routes: ordered(routes, "path") };
  });
}

function staticInventory(artifact) {
  const paths = Object.keys(artifact.staticFiles).sort();
  assert.ok(paths.some((path) => path.startsWith("/portal/affiliate-office/")),
    "The deployed Office module files must be present");
  for (const path of paths) {
    assert.ok(path.startsWith("/"), `Expected an absolute artifact path: ${path}`);
    assert.match(artifact.staticFiles[path], digestPattern, path);
  }
  return paths;
}

assert.equal(baseline.deployId, frozen.production.id, "Locked production baseline");
assert.match(candidate.deployId, /^[a-f0-9]{24}$/, "Unpublished deploy ID");
assert.notEqual(candidate.deployId, baseline.deployId, "Candidate must be a separate deploy");
assert.equal(candidate.siteId, frozen.siteId);
assert.equal(baseline.siteId, frozen.siteId);

const frozenFunctions = functions(frozen.production);
const baseFunctions = functions(baseline);
const candidateFunctions = functions(candidate);
assert.deepEqual(baseFunctions, frozenFunctions, "Baseline metadata changed");
assert.deepEqual(ordered(baseline.schedules, "name"), ordered(frozen.production.schedules, "name"));
assert.deepEqual(ordered(candidate.schedules, "name"), ordered(baseline.schedules, "name"));

const withoutOfficeDigest = (rows) => rows.map(({ name, digest, routes }) => ({
  name, routes, digest: name === officeFunction ? null : digest,
}));
assert.deepEqual(withoutOfficeDigest(candidateFunctions), withoutOfficeDigest(baseFunctions),
  "Function names, route configuration, or non-Office digests changed");
assert.notEqual(candidateFunctions.find(({ name }) => name === officeFunction).digest,
  baseFunctions.find(({ name }) => name === officeFunction).digest, "Office digest did not change");

staticInventory(baseline);
staticInventory(candidate);
assert.deepEqual(candidate.staticFiles, baseline.staticFiles, "Static paths or deployed bytes changed");

console.log(`Metadata and static byte-hash comparison passed for ${baseline.deployId} and ${candidate.deployId}`);
console.log("One changed function digest (affiliate-friday-office), with unchanged routes, schedules and static bytes");
