import { createHmac, randomBytes } from "node:crypto";
import production from "../../config/production.json" with { type: "json" };
import { referralDestination, referralPaths } from "../../lib/social-share.mjs";
import { sha256, touchCookie, touchHash } from "./_shared/affiliate-referral-cookie.mjs";

export const config = {
  path: ["/r/:code", "/api/affiliate-referral/vitality"],
  method: ["GET", "POST"],
};

const productionSite = "ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06";
const destinations = referralPaths;
const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
};

function unavailable(status = 404) {
  return Response.json({ error: "referral_unavailable" }, { status, headers });
}

function redirectTo(location, cookie) {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Location", location);
  if (cookie) responseHeaders.set("Set-Cookie", cookie);
  return new Response(null, { status: 303, headers: responseHeaders });
}

const rpcRejections = {
  400: "rpc_payload_rejected",
  401: "rpc_authentication_rejected",
  404: "rpc_unavailable",
};

async function rpcRejection(result) {
  if (result.status !== 403) return rpcRejections[result.status] ?? "rpc_unexpected_status";
  const error = await result.json().catch(() => null);
  if (error?.code === "42501") {
    if (error.message === "permission denied for function affiliate_referral_touch") return "rpc_execute_permission_denied";
    if (error.message === "referral_unavailable") return "rpc_role_or_authority_rejected";
  }
  return "rpc_forbidden";
}

async function referralClick(request, url, context, env) {
  const requestedDestination = url.searchParams.get("to") ?? "website";
  const destinationAllowed = Object.hasOwn(destinations, requestedDestination);
  const destination = destinationAllowed ? requestedDestination : "website";
  const location = destinationAllowed
    ? referralDestination(destinations[destination], destination, url.searchParams.get("item"))
    : destinations.website;

  function rejected(reason, upstreamStatus) {
    console.warn("affiliate_referral_click_rejected", {
      requestId: context.requestId, reason, destination, upstreamStatus,
    });
    return redirectTo(location);
  }

  const code = context.params?.code;
  if (!destinationAllowed) return rejected("unsupported_destination");
  if (!/^RVA-[A-F0-9]{10}$/.test(code ?? "")) return rejected("invalid_code_format");
  if (env?.get("RVA_AFFILIATE_ORIGIN") !== production.appOrigin) return rejected("referral_origin_unconfigured");
  if (env.get("RVA_AFFILIATE_REFERRALS_ENABLED") !== "true") return rejected("referrals_disabled");
  const serviceKey = env.get("RVA_HHL_SUPABASE_SERVICE_ROLE_KEY");
  if (!serviceKey) return rejected("service_credential_unavailable");

  let token;
  let result;
  try {
    token = randomBytes(32).toString("hex");
    result = await fetch(`${production.supabaseUrl}/rest/v1/rpc/affiliate_referral_touch`, {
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
  } catch {
    return rejected("rpc_request_failed");
  }
  if (!result.ok) return rejected(await rpcRejection(result), result.status);

  let touch;
  try {
    touch = await result.json();
  } catch {
    return rejected("rpc_invalid_response");
  }
  if (touch?.state === "issued") {
    const expires = new Date(typeof touch.expires_at === "string" ? touch.expires_at : NaN);
    if (!Number.isFinite(expires.getTime())) return rejected("rpc_invalid_expiry");
    return redirectTo(location, `${touchCookie}=${token}; Path=/; Secure; HttpOnly; SameSite=Lax; Expires=${expires.toUTCString()}`);
  }
  if (touch?.state === "retained") return redirectTo(location);
  return rejected("rpc_unexpected_touch_state");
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
  if (context.deploy?.context !== "production" || context.site?.id !== productionSite ||
      url.origin !== production.appOrigin) return unavailable();
  const env = globalThis.Netlify?.env;
  if (request.method === "GET" && url.pathname.startsWith("/r/")) {
    return referralClick(request, url, context, env);
  }
  if (env?.get("RVA_AFFILIATE_ORIGIN") !== production.appOrigin ||
      env?.get("RVA_AFFILIATE_REFERRALS_ENABLED") !== "true") return unavailable();
  if (request.method === "POST" && request.headers.get("Origin") !== production.appOrigin) return unavailable(403);

  try {
    if (url.pathname === "/api/affiliate-referral/vitality") {
      return await startVitality(request, env.get("RVA_AFFILIATE_FORM_PROXY_SECRET"));
    }
    return unavailable();
  } catch {
    return unavailable(503);
  }
}
