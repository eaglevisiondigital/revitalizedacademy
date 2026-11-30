import { createHash } from "node:crypto";
import { cardMetadata, referralPaths, shareItem, shareReferralCode, socialOrigin, socialShareItems } from "../../lib/social-share.mjs";

const base = "/api/affiliate-office";
const routes = {
  "/session": { GET: "session" },
  "/contacts": { GET: "contacts.list", POST: "contacts.create" },
  "/contacts/:contactId": { GET: "contacts.read", PATCH: "contacts.update" },
  "/contacts/:contactId/notes": { GET: "notes.list", POST: "notes.create" },
  "/tasks": { GET: "tasks.list", POST: "tasks.create" },
  "/tasks/:taskId": { PATCH: "tasks.update" },
  "/referral-profile": { GET: "referral-profile" },
  "/links": { POST: "links.issue" },
};

// Netlify reads custom routes from the literal function configuration at build time.
export const config = {
  path: [
    "/api/affiliate-office/session",
    "/api/affiliate-office/contacts",
    "/api/affiliate-office/contacts/:contactId",
    "/api/affiliate-office/contacts/:contactId/notes",
    "/api/affiliate-office/tasks",
    "/api/affiliate-office/tasks/:taskId",
    "/api/affiliate-office/referral-profile",
    "/api/affiliate-office/links",
  ],
};

const errors = {
  "22023": [400, "invalid_affiliate_input"],
  "22P02": [400, "invalid_affiliate_input"],
  "42501": [403, "affiliate_access_unavailable"],
  "P0002": [404, "affiliate_record_not_found"],
  "23505": [409, "affiliate_request_conflict"],
  "40001": [409, "affiliate_revision_conflict"],
};

function json(body, status = 200, headers = {}) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
}

export default async function office(request, context) {
  const url = new URL(request.url);
  const { contactId, taskId } = context.params ?? {};
  const path = url.pathname.slice(base.length).replace(/\/$/, "")
    .replace(/^\/contacts\/[^/]+(?=\/|$)/, "/contacts/:contactId")
    .replace(/^\/tasks\/[^/]+$/, "/tasks/:taskId");
  const methods = Object.hasOwn(routes, path) ? routes[path] : null;
  if (!methods) return json({ error: "affiliate_record_not_found" }, 404);

  const action = Object.hasOwn(methods, request.method) ? methods[request.method] : null;
  if (!action) {
    return json({ error: "method_not_allowed" }, 405, { Allow: Object.keys(methods).join(", ") });
  }

  const authorization = request.headers.get("Authorization");
  if (!/^Bearer [^\s,]+$/i.test(authorization ?? "")) {
    return json({ error: "affiliate_access_unavailable" }, 401);
  }

  const isWrite = request.method !== "GET";
  let input = {};
  if (isWrite) {
    try {
      input = await request.json();
      if (!input || typeof input !== "object" || Array.isArray(input)) throw new TypeError();
    } catch {
      return json({ error: "invalid_affiliate_input" }, 400);
    }
  } else {
    for (const [key, value] of url.searchParams) {
      if (["cursor", "limit", "contact_id"].includes(key)) {
        input[key] = key === "limit" && /^[1-9][0-9]{0,2}$/.test(value) ? Number(value) : value;
      }
    }
  }
  if (contactId) input.contact_id = contactId;
  if (taskId) input.task_id = taskId;
  if ((path.includes(":contactId") && !contactId) || (path.includes(":taskId") && !taskId)) {
    return json({ error: "invalid_affiliate_input" }, 400);
  }

  let item = null;
  const explicitShareItem = action === "links.issue" && Object.hasOwn(input, "share_item");
  let idempotencyKey = isWrite ? request.headers.get("Idempotency-Key") : null;
  if (action === "links.issue") {
    if (explicitShareItem) {
      item = shareItem(input.share_item);
      if (!item || (Object.hasOwn(input, "destination_path") && input.destination_path !== item.path)) {
        return json({ error: "invalid_affiliate_input" }, 400);
      }
      delete input.share_item;
      input.destination_path = referralPaths[item.destination];
      if (item.path !== input.destination_path && /^[A-Za-z0-9][A-Za-z0-9_-]{7,127}$/.test(idempotencyKey ?? "")) {
        idempotencyKey = createHash("sha256").update(`share-item\n${item.id}\n${idempotencyKey}`).digest("hex");
      }
    } else {
      item = socialShareItems.find(entry => entry.path === input.destination_path &&
        entry.path === referralPaths[entry.destination]);
    }
  }

  const env = globalThis.Netlify?.env;
  const supabaseUrl = env?.get("RVA_AFFILIATE_OFFICE_SUPABASE_URL");
  const supabaseKey = env?.get("RVA_AFFILIATE_OFFICE_SUPABASE_PUBLIC_KEY");
  if (env?.get("RVA_AFFILIATE_OFFICE_ENABLED") !== "true" || !supabaseUrl || !supabaseKey) {
    return json({ error: "affiliate_service_unavailable" }, 503);
  }

  // Forward the caller's token. The RPC verifies the live session and checks
  // the caller's grant and record ownership before every operation.
  try {
    const response = await fetch(new URL("/rest/v1/rpc/affiliate_friday_operation", supabaseUrl), {
      method: "POST",
      headers: { Authorization: authorization, apikey: supabaseKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        p_action: action,
        p_input: input,
        p_idempotency_key: idempotencyKey,
      }),
      signal: AbortSignal.timeout(8000),
      redirect: "error",
    });
    const body = await response.json();
    if (response.ok) {
      const enveloped = body?.schema_version === 1 && Object.hasOwn(body, "data");
      const data = enveloped ? body.data : body;
      const reply = value => json(enveloped ? { ...body, data: value } : value);
      if (action === "referral-profile" && data?.status === "active" && shareReferralCode(data.referral_code)) {
        const shareItems = socialShareItems.map(({ id, title, path }) => ({ id, title, path }));
        return reply({ ...data, share_items: shareItems });
      }
      const code = item && shareReferralCode(data?.referral_code);
      if (!code || data.destination_path !== input.destination_path || typeof data.url !== "string" ||
          !URL.canParse(data.url)) return json(body);
      const issued = new URL(data.url);
      const referralOrigin = socialOrigin(issued.origin);
      if (issued.origin !== referralOrigin || issued.pathname !== `/r/${code}` ||
          (issued.searchParams.get("to") ?? "website") !== item.destination) return json(body);
      const card = cardMetadata(item, referralOrigin, { sharePage: true, referralCode: code });
      issued.searchParams.set("item", item.id);
      return reply({
        ...data,
        destination_path: item.path,
        // The existing Office client verifies the exact issued direct URL and its QR.
        url: explicitShareItem ? card.url : data.url,
        share_url: card.url,
        referral_url: issued.href,
        share_card: card,
      });
    }
    if (response.status === 401) return json({ error: "affiliate_access_unavailable" }, 401);
    if (body && Object.hasOwn(errors, body.code)) {
      const [status, error] = errors[body.code];
      return json({ error }, status);
    }
  } catch {
    return json({ error: "affiliate_service_unavailable" }, 503);
  }
  return json({ error: "affiliate_service_unavailable" }, 503);
}
