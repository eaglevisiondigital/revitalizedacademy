import { createHash, randomUUID } from "node:crypto";

const categories = new Set([
  "Payments and Billing", "Clients", "Courses and Content", "Nutrition and Recipes",
  "Workouts and Exercises", "Scheduling", "Messaging and Files", "Advocates and Staff", "Settings",
]);
const seedDate = "2026-12-14T00:00:00.000Z";
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const userIdPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const articleFields = new Set(["slug", "title", "category", "steps", "keywords", "availability", "note", "version"]);
const maxBodyBytes = 192 * 1024;

function json(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

function validSlug(value) {
  return typeof value === "string" && value.length <= 120 && slugPattern.test(value);
}

function articleSlug(title) {
  const slug = title.normalize("NFKD").replace(/\p{Mark}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return slug || `article-${createHash("sha256").update(title.normalize("NFKC")).digest("hex").slice(0, 16)}`;
}

function boundedText(value, limit) {
  if (typeof value !== "string") return null;
  const cleaned = value.trim();
  return cleaned.length <= limit && !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(cleaned)
    ? cleaned : null;
}

function boundedList(value, maxItems, maxLength) {
  if (!Array.isArray(value) || value.length > maxItems) return null;
  const cleaned = value.map(item => boundedText(item, maxLength));
  return cleaned.every(Boolean) ? cleaned : null;
}

function parseArticle(value, { editing = false } = {}) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some(key => !articleFields.has(key))) return null;

  const { category, availability, version } = value;
  const title = boundedText(value.title, 120);
  const note = boundedText(value.note === undefined ? "" : value.note, 2000);
  const steps = boundedList(value.steps, 30, 1200);
  const keywords = boundedList(value.keywords, 40, 80);
  if (!title || note === null || !steps || !keywords || !categories.has(category)) return null;
  const validSteps = availability === "available" && steps.length > 0;
  const validUnavailable = availability === "unavailable" && steps.length === 0 && note;
  if (!validSteps && !validUnavailable) return null;
  if (editing && (typeof version !== "string" || !version || version.length > 128)) return null;

  const slug = value.slug === undefined && !editing ? articleSlug(title) : value.slug;
  if (!validSlug(slug)) return null;
  return { slug, title, category, steps, keywords: [...new Set(keywords)], availability, note };
}

function seedIndex(seeds) {
  const index = new Map();
  for (const seed of seeds) {
    const article = parseArticle(seed);
    if (!article || !seed.slug || index.has(article.slug)) throw new Error("Invalid or duplicate staff help seed");
    const content = { ...article, lastUpdated: seedDate };
    const version = createHash("sha256").update(JSON.stringify(content)).digest("hex");
    index.set(article.slug, { ...content, version });
  }
  return index;
}

async function readInput(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "") || !request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let raw = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(raw + decoder.decode());
      size += value.byteLength;
      if (size > maxBodyBytes) {
        await reader.cancel();
        return null;
      }
      raw += decoder.decode(value, { stream: true });
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

async function authorize({ authorization, supabaseUrl, publicKey, fetcher }) {
  const signal = AbortSignal.timeout(8000);
  const upstream = (path, init) => fetcher(new URL(path, supabaseUrl), {
    ...init,
    headers: { Authorization: authorization, apikey: publicKey, ...init?.headers },
    redirect: "error",
    cache: "no-store",
    signal,
  });
  const auth = await upstream("/auth/v1/user");
  if ([400, 401, 403].includes(auth.status)) return { error: "auth_required", status: 401 };
  if (!auth.ok) throw new Error("Staff Auth unavailable");
  const user = await auth.json();
  if (!userIdPattern.test(user?.id ?? "") || !user.email_confirmed_at || user.is_anonymous) {
    return { error: "auth_required", status: 401 };
  }

  const access = await upstream("/rest/v1/rpc/get_my_staff_access", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
  });
  if ([401, 403].includes(access.status)) return { error: "staff_access_required", status: 403 };
  if (!access.ok) throw new Error("Staff access unavailable");
  const rows = await access.json();
  const staff = Array.isArray(rows) && rows.length === 1 ? rows[0] : null;
  if (!staff || staff.status !== "active" ||
      (staff.role === "coach" && !["complete", "waived"].includes(staff.onboarding_status))) {
    return { error: "staff_access_required", status: 403 };
  }

  if (!["owner", "admin"].includes(staff.role) || staff.onboarding_status !== "complete") return { canEdit: false };
  const permissions = await upstream("/rest/v1/my_staff_permissions_view?select=allowed&permission_key=eq.staff.manage&limit=2");
  if ([401, 403].includes(permissions.status)) return { canEdit: false };
  if (!permissions.ok) throw new Error("Staff permissions unavailable");
  const grants = await permissions.json();
  return { canEdit: Array.isArray(grants) && grants.length === 1 && grants[0].allowed === true };
}

async function listArticles(store, seeds) {
  const articles = new Map(seeds);
  const { blobs } = await store.list();
  const saved = await Promise.all(blobs.filter(blob => validSlug(blob.key)).map(async ({ key }) => ({
    key, entry: await store.getWithMetadata(key, { type: "json" }),
  })));
  for (const { key, entry } of saved) {
    if (entry) articles.set(key, entry.data);
  }
  return [...articles.values()];
}

export function createStaffHelpHandler({ seeds, resolveBinding, openStore, fetcher = fetch, clock = () => new Date() }) {
  const index = seedIndex(seeds);
  return async (request, context) => {
    const { origin, pathname } = new URL(request.url);
    if (pathname !== "/api/staff-help") return json({ error: "article_not_found" }, 404);
    const method = request.method;
    if (!["GET", "POST", "PATCH"].includes(method)) {
      return json({ error: "method_not_allowed" }, 405, { Allow: "GET, POST, PATCH" });
    }
    const authorization = request.headers.get("authorization");
    if (!/^Bearer [A-Za-z0-9_.-]+$/i.test(authorization ?? "")) return json({ error: "auth_required" }, 401);
    const originHeader = request.headers.get("origin");
    if (originHeader && originHeader !== origin) return json({ error: "staff_access_required" }, 403);

    try {
      const binding = resolveBinding(origin, context);
      if (!binding) return json({ error: "service_unavailable" }, 503);
      const access = await authorize({ authorization, ...binding, fetcher });
      if (access.error) return json({ error: access.error }, access.status);
      if (method !== "GET" && !access.canEdit) return json({ error: "editor_access_required" }, 403);

      if (method === "GET") {
        const articles = await listArticles(openStore(binding.storeName), index);
        return json({ articles, canEdit: access.canEdit });
      }

      const input = await readInput(request);
      const editing = method === "PATCH";
      const values = parseArticle(input, { editing });
      if (!values) return json({ error: "invalid_article" }, 400);
      const { slug } = values;
      const seed = index.get(slug);
      if (!editing && seed) return json({ error: "article_exists" }, 409);

      const store = openStore(binding.storeName);
      const existing = editing ? await store.getWithMetadata(slug, { type: "json" }) : null;
      const current = existing?.data ?? seed;
      if (editing && !current) return json({ error: "article_not_found" }, 404);
      if (editing && current.version !== input.version) return json({ error: "article_conflict" }, 409);
      // Never allow an existing article to fall back to an unconditional write.
      if (existing && (typeof existing.etag !== "string" || !existing.etag.trim())) {
        return json({ error: "service_unavailable" }, 503);
      }

      const article = { ...values, lastUpdated: clock().toISOString(), version: randomUUID() };
      const condition = existing ? { onlyIfMatch: existing.etag } : { onlyIfNew: true };
      const written = await store.setJSON(slug, article, condition);
      if (!written.modified) return json({ error: editing ? "article_conflict" : "article_exists" }, 409);
      return json({ article }, editing ? 200 : 201);
    } catch (error) {
      console.error("Staff help service unavailable", error?.name);
      return json({ error: "service_unavailable" }, 503);
    }
  };
}
