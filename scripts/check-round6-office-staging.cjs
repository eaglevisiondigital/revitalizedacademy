const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { readFileSync } = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const docs = path.join(root, "docs");
const inventory = require("../docs/round6-r6-1-office-inventory.json");
const { production, preview } = inventory;
const runGit = (...args) =>
  execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim();

assert.equal(production.state, "ready");
assert.equal(production.context, "production");
assert.equal(production.locked, true);
assert.equal(preview.state, "ready");
assert.equal(preview.context, "deploy-preview");
assert.ok(inventory.host.startsWith(`${preview.id}--`));

const stable = (rows, key) => [...rows].sort((left, right) => left[key].localeCompare(right[key]));
const prodFunctions = stable(production.functions, "name");
const previewFunctions = stable(preview.functions, "name");
const routeInventory = (functions) => functions.map(({ name, routes }) => ({
  name,
  routes: stable(routes, "path"),
}));
assert.equal(previewFunctions.length, 15);
assert.deepEqual(routeInventory(previewFunctions), routeInventory(prodFunctions));
assert.equal(previewFunctions.flatMap((fn) => fn.routes).length, 19);
assert.deepEqual(stable(preview.schedules, "name"), stable(production.schedules, "name"));
assert.equal(preview.schedules.length, 3);

const sourcePaths = runGit("ls-tree", "-r", "--name-only", preview.commit, "--", "netlify/functions")
  .split("\n");
for (const { name } of previewFunctions) {
  const supportedExtensions = [".mjs", ".js", ".cjs", ".mts"];
  assert.ok(supportedExtensions.some((extension) =>
    sourcePaths.includes(`netlify/functions/${name}${extension}`)), name);
}

const liveness = readFileSync(path.join(docs, "round5-r5-1-office-route-b.md"), "utf8");
for (const { name } of previewFunctions) assert.ok(liveness.includes(`| ${name} |`), name);
const routeB = readFileSync(path.join(docs, "round6-r6-1-office-route-b.md"), "utf8");
for (const alias of inventory.fixtures) assert.ok(routeB.includes(alias), alias);

const staticOfficePaths = runGit("ls-tree", "-r", "--name-only", preview.commit, "--", "portal/affiliate-office");
const matchingDigests = previewFunctions.filter((fn, index) => fn.digest === prodFunctions[index].digest).length;
console.log("Deploy metadata match: 15 function names, 19 routes, 3 schedules");
console.log(`Production-to-preview function digest matches: ${matchingDigests}/15`);
console.log(`Candidate Git tree Office module paths: ${staticOfficePaths ? staticOfficePaths.split("\n").length : 0}`);
console.log(`Pack coverage: 15 function evidence rows and ${inventory.fixtures.length} reserved preview aliases`);
console.log("Checked local staging only. Candidate binding, fixtures and deployed module bytes require read-back.");
console.log(`Network boundary: GET https://${inventory.host}/portal/?workspace=affiliate`);
