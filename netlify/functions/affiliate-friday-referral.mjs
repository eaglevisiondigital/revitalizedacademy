import { createHmac, randomBytes } from "node:crypto";
import production from "../../config/production.json" with { type: "json" };
import { sha256, touchCookie, touchHash } from "./_shared/affiliate-referral-cookie.mjs";

export const config = {
  path: ["/r/:code", "/api/affiliate-referral/vitality"],
  method: ["GET", "POST"],
};

const productionSite = "ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06";
const destinations = {
  website: "/",
  "health-hope-live": "/health-hope-live",
  "vitality-roadmap": "/consult.html",
};
const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
};

function unavailable(status = 404) {
  return Response.json({ error: "referral_unavailable" }, { status, headers });
}

async function redirectReferral(request, url, code, env) {
  const destination = url.searchParams.get("to") ?? "website";
  if (!/^RVA-[A-F0-9]{10}$/.test(code ?? "") || !Object.hasOwn(destinations, destination)) {
    return unavailable();
  }
  const serviceKey = env.get("RVA_HHL_SUPABASE_SERVICE_ROLE_KEY");
  if (!serviceKey) return unavailable(503);

  const token = randomBytes(32).toString("hex");
  const result = await fetch(`${production.supabaseUrl}/rest/v1/rpc/affiliate_referral_touch`, {
    method: "POST",
    headers: { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey, "Content-Type": "application/json" },
    body: JSON.stringify({ p_data: {
      code,
      destination_key: destination,
      prior_hash: touchHash(request),
      next_hash: sha256(token),
    } }),
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  if ([400, 403, 404].includes(result.status)) return unavailable();
  if (!result.ok) return unavailable(503);

  const touch = await result.json();
  const responseHeaders = new Headers(headers);
  if (touch.state === "issued") {
    const expires = new Date(touch.expires_at);
    if (!Number.isFinite(expires.getTime())) return unavailable(503);
    responseHeaders.set("Set-Cookie", `${touchCookie}=${token}; Path=/; Secure; HttpOnly; SameSite=Lax; Expires=${expires.toUTCString()}`);
  } else if (touch.state !== "retained") {
    return unavailable(503);
  }
  responseHeaders.set("Location", destinations[destination]);
  return new Response(null, { status: 303, headers: responseHeaders });
}

async function startVitality(request, secret) {
  if (request.method !== "POST") return unavailable();
  if (!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type") ?? "")) return unavailable(415);
  const raw = await request.text();
  if (raw.length > 4000) return unavailable(413);
  try {
    if (JSON.parse(raw)?.action !== "start") return unavailable(400);
  } catch {
    return unavailable(400);
  }
  if (!secret || secret.length < 32) return unavailable(503);

  const timestamp = String(Math.floor(Date.now() / 1000));
  const hash = touchHash(request) ?? "";
  const signature = createHmac("sha256", secret).update(`${timestamp}\n${hash}\n${sha256(raw)}`).digest("hex");
  const result = await fetch(`${production.supabaseUrl}/functions/v1/vitality-resume`, {
    method: "POST",
    headers: {
      apikey: production.supabaseKey,
      "Content-Type": "application/json",
      Origin: production.appOrigin,
      "X-RVA-Affiliate-Signature": signature,
      "X-RVA-Affiliate-Timestamp": timestamp,
      "X-RVA-Affiliate-Touch": hash,
    },
    body: raw,
    redirect: "error",
    signal: AbortSignal.timeout(35_000),
  });
  return new Response(result.body, { status: result.status, headers: { ...headers, "Content-Type": "application/json" } });
}

export default async function referral(request, context) {
  const url = new URL(request.url);
  const env = globalThis.Netlify?.env;
  if (context.deploy?.context !== "production" || context.site?.id !== productionSite ||
      url.origin !== production.appOrigin || env?.get("RVA_AFFILIATE_ORIGIN") !== production.appOrigin ||
      env?.get("RVA_AFFILIATE_REFERRALS_ENABLED") !== "true") return unavailable();
  if (request.method === "POST" && request.headers.get("Origin") !== production.appOrigin) return unavailable(403);

  try {
    if (url.pathname === "/api/affiliate-referral/vitality") {
      return await startVitality(request, env.get("RVA_AFFILIATE_FORM_PROXY_SECRET"));
    }
    return await redirectReferral(request, url, context.params?.code, env);
  } catch {
    return unavailable(503);
  }
}
