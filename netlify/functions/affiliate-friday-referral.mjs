import { createHmac, randomBytes } from "node:crypto";
import production from "../../config/production.json" with { type: "json" };
import { isSocialTrackingParameter, referralPaths, shareItem, shareReferralCode } from "../../lib/social-share.mjs";
import { sha256, touchCookie, touchHash } from "./_shared/affiliate-referral-cookie.mjs";

export const config = {
  path: ["/r", "/r/*", "/api/affiliate-referral/vitality"],
  method: ["GET", "HEAD", "POST"],
};

const productionSite = "ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06";
const previewSite = "071b252e-a922-4846-a784-8dca1edad377";
const previewSupabaseUrl = "https://ferlxtisjxdvkjkgkqiy.supabase.co";
const previewHosts = new Map([
  [productionSite, "revitalizedacademy.netlify.app"],
  [previewSite, "revitalizedacademy-staging.netlify.app"],
]);
const destinations = referralPaths;
const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
};
const socialCrawler = /(?:^|\s)(?:facebookexternalhit|twitterbot)\/\d+(?:\.\d+)*(?:\s|$)/i;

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

function isProductionOrigin(url, context) {
  return context.deploy?.context === "production" && context.site?.id === productionSite &&
    url.origin === production.appOrigin;
}

function isPreviewOrigin(url, context) {
  const host = previewHosts.get(context.site?.id);
  if (context.deploy?.context !== "deploy-preview" || !host || url.protocol !== "https:" || url.port ||
      !url.hostname.endsWith(`--${host}`)) return false;
  return /^(?:[a-f0-9]{24}|deploy-preview-\d+)$/.test(url.hostname.slice(0, -host.length - 2));
}

function clickCode(pathname) {
  const [, segment] = /^\/r\/([^/]+)\/?$/.exec(pathname) ?? [];
  if (!segment) return null;
  try {
    return shareReferralCode(decodeURIComponent(segment));
  } catch {
    return null;
  }
}

async function referralClick(request, url, context, env) {
  const requestedDestination = url.searchParams.get("to") ?? "website";
  const destinationAllowed = Object.hasOwn(destinations, requestedDestination);
  const destination = destinationAllowed ? requestedDestination : "website";
  const itemId = url.searchParams.get("item");
  const item = shareItem(itemId);
  const matchingItem = destinationAllowed && item?.destination === destination;
  const location = matchingItem ? item.path : destinations[destination];

  function rejected(reason, upstreamStatus) {
    console.warn("affiliate_referral_click_rejected", {
      requestId: context.requestId, reason, destination, upstreamStatus,
    });
    return redirectTo(location);
  }

  const isCrawler = socialCrawler.test(request.headers.get("User-Agent") ?? "");
  if (request.method !== "GET" && !(request.method === "HEAD" && isCrawler && matchingItem)) {
    return rejected("unsupported_referral_method");
  }
  const code = clickCode(url.pathname);
  if (!destinationAllowed) return rejected("unsupported_destination");
  if (!code) return rejected("invalid_code_format");
  if (itemId !== null && !matchingItem) return rejected("unsupported_share_item");
  if (url.searchParams.getAll("to").length > 1 || url.searchParams.getAll("item").length > 1) {
    return rejected("ambiguous_referral_parameters");
  }
  for (const name of url.searchParams.keys()) {
    if (name === "to" || name === "item" || isSocialTrackingParameter(name)) continue;
    return rejected(name === "next_hash" ? "unexpected_referral_hash" : "unsupported_referral_parameter");
  }

  if (isCrawler && matchingItem) {
    const params = new URLSearchParams({ ref: code });
    return redirectTo(`/share/${item.id}?${params}`);
  }

  let supabaseUrl;
  let serviceKey;
  if (isProductionOrigin(url, context)) {
    if (env?.get("RVA_AFFILIATE_ORIGIN") !== production.appOrigin) return rejected("referral_origin_unconfigured");
    if (env.get("RVA_AFFILIATE_REFERRALS_ENABLED") !== "true") return rejected("referrals_disabled");
    supabaseUrl = production.supabaseUrl;
    serviceKey = env.get("RVA_HHL_SUPABASE_SERVICE_ROLE_KEY");
  } else if (isPreviewOrigin(url, context)) {
    if (env?.get("RVA_AFFILIATE_PREVIEW_ORIGIN") !== url.origin) return rejected("preview_origin_unconfigured");
    supabaseUrl = previewSupabaseUrl;
    serviceKey = env.get("RVA_AFFILIATE_PREVIEW_SERVICE_ROLE_KEY");
  } else {
    return rejected("referral_context_unavailable");
  }
  if (!serviceKey) return rejected("service_credential_unavailable");

  let token;
  let result;
  try {
    token = randomBytes(32).toString("hex");
    result = await fetch(`${supabaseUrl}/rest/v1/rpc/affiliate_referral_touch`, {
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
  const env = globalThis.Netlify?.env;
  if (url.pathname === "/r" || url.pathname.startsWith("/r/")) {
    return referralClick(request, url, context, env);
  }
  if (!isProductionOrigin(url, context)) return unavailable();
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
