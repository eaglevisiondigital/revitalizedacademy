import { execFile, execFileSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import sharp from "sharp";
import { socialOrigin, socialShareItems } from "../lib/social-share.mjs";

const run = promisify(execFile);
const root = fileURLToPath(new URL("..", import.meta.url));
const historicalOrigin = "https://6b0c1f0ebd18819b88c1e767--revitalizedacademy.netlify.app";
const isolatedOrigin = "https://rva-affiliate-friday-20261124.netlify.app";
const eventSource = "42bfbd0cbd95b28ea5d27c17b3aecaf9fa99c8f9:health-hope-live.html";
const syntheticCode = "RVA-0000000000";
const agents = ["facebookexternalhit/1.1", "Facebot", "Twitterbot/1.0"];
const [mode, candidate] = process.argv.slice(2);

function print(record) {
  console.log(JSON.stringify(record));
}

function previewOrigin(value) {
  const url = new URL(value);
  if (url.href !== url.origin + "/" ||
      !/^https:\/\/[a-f0-9]{24}--(?:revitalizedacademy(?:-staging)?|rva-affiliate-friday-20261124)\.netlify\.app$/.test(url.origin) ||
      url.origin !== socialOrigin(url.href)) {
    throw new Error("Use the immutable URL of an approved Netlify preview.");
  }
  return url.origin;
}

function casesFor(origin, eventOrigin) {
  return socialShareItems.flatMap(item => {
    const itemOrigin = item.id === "health-hope-live" ? eventOrigin : origin;
    const sharePath = "/share/" + item.id;
    const imagePath = "/assets/social-share/" + item.id + ".png";
    const personalPath = sharePath + "?ref=" + syntheticCode;
    const directPath = `/r/${syntheticCode}?${new URLSearchParams({ to: item.destination, item: item.id })}`;
    const title = item.id === "website" ? item.title : item.title + " | ReVitalized Academy";
    const paths = [
      ...(item.file ? [["direct", item.path]] : []),
      ["anonymous share", sharePath],
      ["synthetic personal share", personalPath],
      ["synthetic direct referral", directPath, personalPath],
      ...(item.destination === item.id ? [["synthetic legacy direct referral",
        `/r/${syntheticCode}?${new URLSearchParams({ to: item.destination, gbraid: "synthetic" })}`, personalPath]] : []),
    ];
    return paths.flatMap(([surface, path, canonicalPath = path]) => agents.map(agent => ({
      item: item.id,
      type: item.kind,
      surface,
      agent,
      url: itemOrigin + path,
      canonical: itemOrigin + canonicalPath,
      image: itemOrigin + imagePath,
      expected: {
        "og:title": title,
        "og:description": item.description,
        "og:image": itemOrigin + imagePath,
        "og:url": itemOrigin + canonicalPath,
        "og:type": "website",
        "og:site_name": "ReVitalized Academy",
        "og:image:alt": `${item.title} – ReVitalized Academy`,
        "twitter:card": "summary_large_image",
        "twitter:title": title,
        "twitter:description": item.description,
        "twitter:image": itemOrigin + imagePath,
        "twitter:image:alt": `${item.title} – ReVitalized Academy`,
        "og:image:type": "image/png",
        "og:image:width": "1200",
        "og:image:height": "630",
      },
    })));
  });
}

async function retrieve(url, agent, saved, loopback) {
  const target = new URL(url);
  const address = loopback ? loopback + target.pathname + target.search : url;
  const args = ["--silent", "--show-error", "--max-time", "12", "--user-agent", agent,
    "--output", saved, "--write-out", "%{http_code}\t%{http_connect}\t%{content_type}\t%{redirect_url}"];
  if (loopback) args.push("--noproxy", "127.0.0.1", "--header", "Host: " + target.host);
  try {
    const { stdout } = await run("curl", [...args, address]);
    const [status, connect, type, redirect] = stdout.split("\t");
    return { status, connect, type, redirect, bytes: await readFile(saved) };
  } catch (error) {
    const [status, connect, type, redirect] = (error.stdout ?? "").split("\t");
    return { status, connect, type, redirect, curlExit: error.code, error: error.stderr?.trim() ?? error.message };
  }
}

async function checkCase(entry, directory, loopback) {
  const { expected, ...record } = entry;
  const errors = [];
  let result = await retrieve(entry.url, entry.agent, join(directory, "page"), loopback);
  let redirect = null;
  if (entry.url !== entry.canonical) {
    const target = new URL(entry.canonical);
    const expectedRedirect = loopback ? loopback + target.pathname + target.search : target.href;
    redirect = { status: result.status, location: result.redirect === expectedRedirect ? target.href : result.redirect };
    if (result.status !== "303" || result.redirect !== expectedRedirect || result.bytes?.length !== 0) {
      errors.push("referral redirect");
    } else {
      result = await retrieve(entry.canonical, entry.agent, join(directory, "page"), loopback);
    }
  }
  const { bytes, ...html } = result;
  const { bytes: imageBytes, ...image } = await retrieve(entry.image, entry.agent, join(directory, "image"), loopback);
  let tags = null;
  if (html.status === "200" && /^text\/html(?:;|$)/i.test(html.type)) {
    const { window } = new JSDOM(bytes.toString("utf8"));
    try {
      if (new URL(entry.canonical).pathname.startsWith("/share/") &&
          window.document.querySelector('script[src="/js/social-share-redirect.js"]')) {
        errors.push("crawler auto-continuation");
      }
      tags = Object.fromEntries(Object.keys(expected).map(name => {
        const values = [...window.document.querySelectorAll("head meta")]
          .filter(tag => [tag.getAttribute("property"), tag.getAttribute("name")].includes(name))
          .map(tag => tag.content);
        if (values.length !== 1 || values[0] !== expected[name]) errors.push(name);
        return [name, values.length === 1 ? values[0] : values];
      }));
    } finally {
      window.close();
    }
  } else {
    errors.push("HTML response");
  }
  let dimensions = null;
  if (image.status === "200" && image.type === "image/png") {
    try {
      const { format, width, height } = await sharp(imageBytes).metadata();
      dimensions = { format, width, height };
      if (format !== "png" || width !== 1200 || height !== 630) errors.push("image dimensions");
    } catch {
      errors.push("image decode");
    }
  } else {
    errors.push("image response");
  }
  print({ ...record, redirect, html, tags, image: { url: record.image, ...image, dimensions }, errors });
  return errors.length === 0;
}

async function localServer(publish) {
  const { default: buildSocialSharing } = await import("./build-social-share.cjs");
  const { default: healthHopeSocial } = await import("../netlify/edge-functions/health-hope-social.ts");
  const { default: referral } = await import("../netlify/functions/affiliate-friday-referral.mjs");
  const { default: share } = await import("../netlify/functions/social-share.mjs");
  await mkdir(publish);
  for (const { id, file } of socialShareItems) {
    if (file && id !== "health-hope-live") await copyFile(join(root, file), join(publish, file));
  }
  const socialCards = await buildSocialSharing(root, publish, {
    CONTEXT: "deploy-preview", DEPLOY_URL: historicalOrigin, DEPLOY_PRIME_URL: isolatedOrigin,
  });
  print({ localBuild: { socialCards, origin: historicalOrigin }, eventSource });
  const eventPage = execFileSync("git", ["show", eventSource], { cwd: root });
  const files = new Map(socialShareItems.filter(item => item.file).map(item => [item.path, item.file]));
  const images = new Set(socialShareItems.map(item => "/assets/social-share/" + item.id + ".png"));
  const server = createServer(async (incoming, outgoing) => {
    try {
      const request = new Request("https://" + incoming.headers.host + incoming.url, {
        headers: { "User-Agent": incoming.headers["user-agent"] },
      });
      const path = new URL(request.url).pathname;
      let response;
      if (path.startsWith("/share/")) {
        response = share(request, { params: { item: path.slice("/share/".length) } });
      } else if (path.startsWith("/r/")) {
        response = await referral(request, {});
      } else if (path === "/health-hope-live") {
        response = await healthHopeSocial(request, {
          next: () => new Response(eventPage, { headers: { "Content-Type": "text/html" } }),
        });
      } else if (files.has(path)) {
        response = new Response(await readFile(join(publish, files.get(path))), {
          headers: { "Content-Type": "text/html" },
        });
      } else if (images.has(path)) {
        response = new Response(await readFile(join(publish, path.slice(1))), {
          headers: { "Content-Type": "image/png" },
        });
      } else {
        response = new Response("Not found", { status: 404 });
      }
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(Buffer.from(await response.arrayBuffer()));
    } catch {
      outgoing.writeHead(500).end();
    }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  return server;
}

async function main() {
  if (!["--dry-run", "--local", "--historical", "--hosted"].includes(mode) ||
      (mode === "--hosted" && !candidate) || (candidate && !["--dry-run", "--hosted"].includes(mode))) {
    throw new Error("Usage: node scripts/verify-social-share.mjs --local | --historical | --dry-run [preview] | --hosted preview");
  }
  const origin = candidate ? previewOrigin(candidate) : historicalOrigin;
  const eventOrigin = candidate ? origin : isolatedOrigin;
  const plan = casesFor(origin, eventOrigin);
  const source = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  print({ mode, checkout: source, preview: origin, healthHopePreview: eventOrigin, cases: plan.length });
  if (mode === "--dry-run") {
    for (const entry of plan) print(entry);
    print({ boundary: `GET ${plan[0].url} User-Agent: ${plan[0].agent}`, networkRequests: 0 });
    return;
  }
  const directory = await mkdtemp(join(tmpdir(), "rva-social-proof-"));
  let server;
  let passed = 0;
  try {
    if (mode === "--local") server = await localServer(join(directory, "publish"));
    const loopback = server ? "http://127.0.0.1:" + server.address().port : null;
    for (const entry of plan) {
      if (await checkCase(entry, directory, loopback)) passed += 1;
    }
  } finally {
    server?.close();
    await rm(directory, { force: true, recursive: true });
  }
  print({ passed, failed: plan.length - passed });
  if (passed !== plan.length) process.exitCode = 1;
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
