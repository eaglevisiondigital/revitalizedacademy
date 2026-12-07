import { randomUUID } from "node:crypto";

const base = "/api/affiliate-office";
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const requestIdPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;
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

function runtimeBindings() {
  const env = globalThis.Netlify?.env;
  if (env?.get("RVA_AFFILIATE_OFFICE_ENABLED") !== "true") return {};
  return {
    supabaseUrl: env.get("RVA_AFFILIATE_OFFICE_SUPABASE_URL"),
    supabaseKey: env.get("RVA_AFFILIATE_OFFICE_SUPABASE_PUBLIC_KEY"),
  };
}

export function createAffiliateOfficeHandler(bindings) {
  return (request, context, expectedSubject) => office(request, context, bindings, expectedSubject);
}

export default function productionOffice(request, context, expectedSubject) {
  return office(request, context, runtimeBindings(), expectedSubject);
}

async function office(request, context, { supabaseUrl, supabaseKey }, expectedSubject) {
  const url = new URL(request.url);
  const { contactId, taskId } = context?.params ?? {};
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
      if (["cursor", "limit", "contact_id", "before_at", "before_id"].includes(key)) {
        input[key] = key === "limit" && /^[1-9][0-9]{0,2}$/.test(value) ? Number(value) : value;
      }
    }
  }
  if (contactId) input.contact_id = contactId;
  if (taskId) input.task_id = taskId;
  if ((path.includes(":contactId") && !contactId) || (path.includes(":taskId") && !taskId)) {
    return json({ error: "invalid_affiliate_input" }, 400);
  }

  if (!supabaseUrl || !supabaseKey) {
    return json({ error: "affiliate_service_unavailable" }, 503);
  }

  // Bind the transport envelope to the Auth-verified user. The Office RPC
  // uses the same bearer and independently checks session, grant and scope.
  try {
    const upstream = (path, init = {}) => fetch(new URL(path, supabaseUrl), {
      ...init,
      headers: { Authorization: authorization, apikey: supabaseKey, ...init.headers },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
      redirect: "error",
    });
    const auth = await upstream("/auth/v1/user");
    if ([400, 401, 403].includes(auth.status)) return json({ error: "affiliate_access_unavailable" }, 401);
    if (!auth.ok || auth.redirected) return json({ error: "affiliate_service_unavailable" }, 503);
    const user = await auth.json();
    if (typeof user?.id !== "string" || !uuid.test(user.id) || !user.email_confirmed_at ||
        user.is_anonymous || (expectedSubject && user.id !== expectedSubject)) {
      return json({ error: "affiliate_access_unavailable" }, 401);
    }
    const requestId = typeof context?.requestId === "string" && requestIdPattern.test(context.requestId)
      ? context.requestId : randomUUID();
    const envelope = (data, id = requestId) => json({
      schema_version: 1,
      subject_user_id: user.id,
      request_id: id,
      data,
    });
    const assignmentRead = action === "contacts.list" || action === "contacts.read";
    const assignmentNotes = action === "notes.list";
    let rpc = "affiliate_friday_operation";
    let args = { p_action: action, p_input: input,
      p_idempotency_key: isWrite ? request.headers.get("Idempotency-Key") : null };
    if (assignmentRead) {
      rpc = "my_contact_assignments";
      args = { p_role: "advocate", p_contact_id: contactId ?? null,
        p_before_at: input.before_at ?? null, p_before_id: input.before_id ?? null };
    } else if (assignmentNotes) {
      rpc = "my_contact_assignment_notes";
      args = { p_contact_id: contactId, p_cursor: input.cursor ?? null, p_limit: input.limit ?? 30 };
    }
    const response = await upstream("/rest/v1/rpc/" + rpc, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(args),
    });
    const body = await response.json();
    if (response.ok) {
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return json({ error: "affiliate_service_unavailable" }, 503);
      }
      if (Object.hasOwn(body, "schema_version") || Object.hasOwn(body, "subject_user_id")) {
        if (body.schema_version !== 1 || body.subject_user_id !== user.id ||
            typeof body.request_id !== "string" || !requestIdPattern.test(body.request_id) ||
            !Object.hasOwn(body, "data")) return json({ error: "affiliate_service_unavailable" }, 503);
        return envelope(body.data, body.request_id);
      }
      return envelope(body);
    }
    if (response.status === 401) return json({ error: "affiliate_access_unavailable" }, 401);
    if (action === "session" && response.status === 403 && body?.code === "42501" &&
        await hasOwnerSetupAccess(upstream)) {
      return envelope({ access: "setup_required" });
    }
    if ((action === "contacts.read" || assignmentNotes) && body?.code === "42501") {
      return json({ error: "affiliate_record_not_found" }, 404);
    }
    if (body && Object.hasOwn(errors, body.code)) {
      const [status, error] = errors[body.code];
      return json({ error }, status);
    }
  } catch {
    return json({ error: "affiliate_service_unavailable" }, 503);
  }
  return json({ error: "affiliate_service_unavailable" }, 503);
}

async function hasOwnerSetupAccess(upstream) {
  const staff = await upstream("/rest/v1/rpc/get_my_staff_access");
  if (!staff.ok) return false;
  const rows = await staff.json();
  if (!Array.isArray(rows) || rows.length !== 1 || rows[0].role !== "owner" ||
      rows[0].status !== "active" || rows[0].onboarding_status !== "complete") return false;

  const permissions = await upstream("/rest/v1/my_staff_permissions_view?select=allowed&permission_key=eq.referrals.manage&limit=2");
  if (!permissions.ok) return false;
  const grants = await permissions.json();
  return Array.isArray(grants) && grants.length === 1 && grants[0].allowed === true;
}
