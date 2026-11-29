const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { host, fixtures, preview, production } = require("../docs/round6-r6-1-office-inventory.json");

require("./check-round6-office-staging.cjs");

const openingHead = "165b823e74840dfe5cef836dbc54fb6f3cb68db9";
const readRound8 = (part) => readFileSync(
  path.join(__dirname, "..", "docs", `round8-r8-1-office-${part}.md`),
  "utf8",
);
const engineer = readRound8("route-a");
const browser = readRound8("route-b");
const release = readRound8("release");

for (const pack of [engineer, browser]) {
  assert.ok(pack.includes(openingHead), "Round 7 handoff head");
  assert.ok(pack.includes(preview.commit), "Pinned candidate source");
  assert.ok(pack.includes(`https://${host}/portal/?workspace=affiliate`), "Immutable Office URL");
}
assert.ok(release.includes(production.id), "Locked production baseline");
for (const fixture of fixtures) assert.ok(browser.includes(fixture), fixture);
for (const { name } of preview.functions) {
  const rows = browser.split("\n").filter((line) => line.startsWith(`| ${name} |`));
  assert.equal(rows.length, 1, name);
}
for (const evidence of [
  "x-nf-request-id",
  "r8-1-incident-office",
  "r8-1-incident-session",
  "r8-1-incident-operation",
  "r8-1-control-office",
  "r8-1-control-session",
  "r8-1-control-operation",
]) assert.ok(browser.includes(evidence), evidence);
console.log("Round 8 pack check: immutable host, source and predecessor head; 15 distinct function rows; two fixture aliases; six login evidence captures.");
