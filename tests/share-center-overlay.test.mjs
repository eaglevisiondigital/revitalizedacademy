import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { JSDOM } from "jsdom";
import office from "../netlify/functions/affiliate-friday-office.mjs";
import { socialShareItems } from "../lib/social-share.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const source = "ae1da9798c26b0ba9af1c711eb638042ae881009";
const officePath = "portal/affiliate-office";
const patch = join(root, "release-overlays/round14-share-center.patch");
const origin = "https://revitalizedacademy.com";
const actor = "11111111-1111-4111-8111-111111111111";
const code = "RVA-0123456789";
const restricted = {
  access: "limited",
  profile: { referral_code: code },
  capabilities: ["contacts", "tasks", "personal_links"],
};

async function applyOverlay(t) {
  const directory = await mkdtemp(join(tmpdir(), "rva-share-center-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const paths = execFileSync("git", ["ls-tree", "-r", "--name-only", source, officePath], {
    cwd: root, encoding: "utf8",
  }).trim().split("\n");
  for (const path of paths) {
    const target = join(directory, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, execFileSync("git", ["show", `${source}:${path}`], { cwd: root }));
  }
  execFileSync("git", ["apply", "--check", patch], { cwd: directory });
  execFileSync("git", ["apply", patch], { cwd: directory });
  return import(pathToFileURL(join(directory, officePath, "live-office.mjs")).href);
}

async function findAfterRender(document, selector) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const match = document.querySelector(selector);
    if (match) return match;
    await setTimeout(5);
  }
  assert.fail(`The Share Center did not render ${selector}`);
}

test("recovered Share Center issues an approved item and renders the matching card", async t => {
  const previous = globalThis.Netlify;
  const settings = {
    RVA_AFFILIATE_OFFICE_ENABLED: "true",
    RVA_AFFILIATE_OFFICE_SUPABASE_URL: "https://office.synthetic.invalid",
    RVA_AFFILIATE_OFFICE_SUPABASE_PUBLIC_KEY: "synthetic-public-key",
  };
  globalThis.Netlify = { env: { get: name => settings[name] } };
  t.after(() => { globalThis.Netlify = previous; });
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url.href, "https://office.synthetic.invalid/rest/v1/rpc/affiliate_friday_operation");
    assert.equal(options.headers.Authorization, "Bearer synthetic-token");
    const request = JSON.parse(options.body);
    requests.push(request);
    let data;
    if (request.p_action === "session") {
      data = restricted;
    } else if (request.p_action === "referral-profile") {
      data = { status: "active", referral_code: code };
    } else {
      assert.equal(request.p_action, "links.issue");
      assert.deepEqual(request.p_input, { destination_path: "/" });
      data = { destination_path: "/", referral_code: code, url: `${origin}/r/${code}?to=website` };
    }
    return Response.json({ schema_version: 1, subject_user_id: actor, request_id: "synthetic-request", data });
  });

  const { connectLiveAffiliateOffice } = await applyOverlay(t);
  const { window } = new JSDOM('<div id="office"></div>', { url: `${origin}/portal/#share-center` });
  const connection = connectLiveAffiliateOffice({
    doc: window.document, win: window, host: window.document.querySelector("#office"),
    getSession: async () => ({ user: { id: actor }, access_token: "synthetic-token" }),
    fetchImpl: (url, options) => office(new Request(url, options), { deploy: { context: "production" } }),
  });
  t.after(() => { connection.dispose(); window.close(); });
  await connection.ready;
  const picker = await findAfterRender(window.document, '[name="share_item"]');
  assert.deepEqual([...picker.options].slice(1).map(option => option.value), socialShareItems.map(item => item.id));
  assert.equal(window.document.querySelectorAll('[data-affiliate-action="issue-link"]').length, 3);
  picker.value = "holistic-foundations";
  picker.form.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
  const image = await findAfterRender(window.document, 'img[alt="Holistic Foundations social share card"]');
  assert.equal(image.src, `${origin}/assets/social-share/holistic-foundations.png`);
  const itemPanel = image.closest(".panel");
  assert.equal(itemPanel.querySelector("input[type=url]").value, `${origin}/share/holistic-foundations?ref=${code}`);
  assert.equal(itemPanel.querySelector('[data-affiliate-action="copy-link"]').dataset.value, "share-holistic-foundations");
  assert.deepEqual(requests.map(request => request.p_action), ["session", "referral-profile", "referral-profile", "links.issue"]);
  assert.match(requests.at(-1).p_idempotency_key, /^[a-f0-9]{64}$/);
  console.log(JSON.stringify({ offers: picker.options.length - 1, legacyLinks: 3, destination: "/plans.html#holistic-foundations",
    shareRoute: "/share/holistic-foundations", card: "holistic-foundations.png", subjectBinding: "verified in synthetic response" }));
});
