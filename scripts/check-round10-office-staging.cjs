const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { fixtures, host, preview, production } = require("../docs/round6-r6-1-office-inventory.json");

const predecessor = "a1cfab8d0afcacf5270ee70d078bcdc62e78c643";
const portal = `https://${host}/portal/?workspace=affiliate`;
const docs = path.join(__dirname, "..", "docs");
const readPack = (part) => readFileSync(path.join(docs, `round10-r10-5-office-${part}.md`), "utf8");
const engineer = readPack("route-a");
const browser = readPack("route-b");

for (const pack of [engineer, browser]) {
  for (const value of [predecessor, preview.id, preview.commit, portal, "x-nf-request-id"]) {
    assert.ok(pack.includes(value), value);
  }
}

const browserRows = browser.split("\n");
const scheduledNames = new Set(production.schedules.map(({ name }) => name));
for (const { name } of production.functions) {
  const rows = browserRows.filter((line) => line.startsWith(`| ${name} |`));
  assert.equal(rows.length, 1, `${name} needs exactly one evidence row`);
  const expectedMethod = scheduledNames.has(name) ? "Passive invocation" : "GET `";
  assert.ok(rows[0].includes(expectedMethod), `${name} expected ${expectedMethod}`);
}

for (const alias of fixtures) assert.ok(browser.includes(alias), alias);
for (const pattern of ["incident", "control"]) {
  for (const evidence of ["render", "session", "operation"]) {
    const label = `r10-5-${pattern}-${evidence}`;
    assert.ok(browser.includes(label), label);
  }
}
assert.ok(browser.includes("ferlxtisjxdvkjkgkqiy.supabase.co"));
assert.ok(readPack("release").includes(production.id));

console.log(`Round 10 predecessor=${predecessor}`);
console.log("Round 10 procedure check: 12 anonymous GET rows, 3 passive schedule rows, 2 reserved aliases and 6 login captures");
require("./check-round9-office-staging.cjs");
