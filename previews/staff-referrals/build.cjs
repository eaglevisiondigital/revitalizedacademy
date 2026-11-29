const { cpSync, mkdirSync, rmSync, writeFileSync } = require("node:fs");
const { resolve } = require("node:path");

const root = resolve(__dirname, "../..");
const output = resolve(root, "referrals-preview-dist");
const { NETLIFY, CONTEXT, BRANCH, SITE_ID, COMMIT_REF } = process.env;

if (NETLIFY && (
  CONTEXT !== "deploy-preview" ||
  BRANCH !== "codex/h10-staff-referrals-preview" ||
  SITE_ID !== "ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06" ||
  !/^[0-9a-f]{40}$/.test(COMMIT_REF || "")
)) {
  throw new Error("Only the approved Staff Referrals Deploy Preview can run this hosted build");
}

rmSync(output, { recursive: true, force: true });
mkdirSync(output);
for (const [source, name] of [
  ["previews/staff-referrals/index.html", "index.html"],
  ["previews/staff-referrals/fixture.js", "fixture.js"],
  ["portal/portal-referral-report.js", "portal-referral-report.js"],
  ["portal/portal-referrals.css", "portal-referrals.css"],
  ["revitalized-shield.png", "revitalized-shield.png"]
]) cpSync(resolve(root, source), resolve(output, name));

writeFileSync(resolve(output, "_headers"),
  "/*\n  X-Robots-Tag: noindex, nofollow, noarchive\n  Content-Security-Policy: default-src 'self'; connect-src 'none'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'\n");
if (NETLIFY) writeFileSync(resolve(output, "preview-revision.txt"), COMMIT_REF + "\n");
