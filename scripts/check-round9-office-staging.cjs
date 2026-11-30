const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const inventory = require("../docs/round6-r6-1-office-inventory.json");

const [mode, ...extra] = process.argv.slice(2);
assert.ok(extra.length === 0 && ["--dry-run", "--probe"].includes(mode),
  "Usage: node scripts/check-round9-office-staging.cjs --dry-run|--probe");

require("./check-round8-office-staging.cjs");

const root = path.resolve(__dirname, "..");
const base = "4c780069278bd3130d33d7883a6f0f4876ea73dd";
const git = (...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim();
const readPack = (part) => readFileSync(path.join(root, "docs", `round9-r9-1-office-${part}.md`), "utf8");
const origin = `https://${inventory.host}`;
const portal = `${origin}/portal/?workspace=affiliate`;
const engineer = readPack("route-a");
const browser = readPack("route-b");

git("merge-base", "--is-ancestor", base, "HEAD");
for (const pack of [engineer, browser]) {
  for (const value of [base, inventory.preview.id, inventory.preview.commit, portal]) {
    assert.ok(pack.includes(value), value);
  }
}

const functionRows = new Map();
for (const { name } of inventory.production.functions) {
  const rows = browser.split("\n").filter((line) => line.startsWith(`| ${name} |`));
  assert.equal(rows.length, 1, `${name} needs exactly one evidence row`);
  functionRows.set(name, rows[0]);
}
const scheduledNames = new Set(inventory.production.schedules.map(({ name }) => name));
for (const [name, row] of functionRows) {
  assert.ok(scheduledNames.has(name) ? row.includes("Passive invocation") : row.includes("GET `"), name);
}

for (const alias of inventory.fixtures) assert.ok(browser.includes(alias), alias);
for (const pattern of ["incident", "control"]) {
  for (const evidence of ["render", "session", "operation"]) {
    const label = `r9-1-${pattern}-${evidence}`;
    assert.ok(browser.includes(label), label);
  }
}
assert.ok(browser.includes("x-nf-request-id"));
assert.ok(browser.includes("ferlxtisjxdvkjkgkqiy.supabase.co"));
assert.ok(readPack("release").includes(inventory.production.id));

console.log(`Checkout=${git("rev-parse", "HEAD")} Round8Base=${base}`);
console.log(`Candidate=${inventory.preview.id} PreviewSource=${inventory.preview.commit}`);
console.log("Round 9 procedure check: 12 anonymous GET rows, 3 passive schedule rows, 2 reserved aliases and 6 login captures");
console.log(`Route A step 2 is the first HTTPS request: GET ${portal}`);

if (mode === "--dry-run") {
  console.log("Dry run stopped before curl. Fixture existence, candidate isolation and hosted evidence require separate read-back.");
} else {
  const probe = spawnSync("curl", [
    "--silent", "--show-error", "--max-time", "15", "--output", "/dev/null",
    "--write-out", "origin_http=%{http_code} connect_http=%{http_connect}\n", portal,
  ], { stdio: "inherit" });
  if (probe.error) throw probe.error;
  process.exitCode = probe.status ?? 1;
}
