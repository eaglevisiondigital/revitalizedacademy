import production from "../../config/production.json" with { type: "json" };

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

  const env = globalThis.Netlify?.env;
  const isProduction = context.deploy?.context === "production";
  const supabaseUrl = env?.get("RVA_AFFILIATE_SUPABASE_URL") ?? (isProduction ? production.supabaseUrl : null);
  const supabaseKey = env?.get("RVA_AFFILIATE_SUPABASE_ANON_KEY") ?? (isProduction ? production.supabaseKey : null);
  if (!supabaseUrl || !supabaseKey) {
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
        p_idempotency_key: isWrite ? request.headers.get("Idempotency-Key") : null,
      }),
      signal: AbortSignal.timeout(8000),
      redirect: "error",
    });
    const body = await response.json();
    if (response.ok) return json(body);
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
