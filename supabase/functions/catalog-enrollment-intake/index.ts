const previewOrigin = "https://deploy-preview-299--revitalizedacademy.netlify.app";
const projectRef = "ferlxtisjxdvkjkgkqiy";
const previewDatabase = `https://${projectRef}.supabase.co`;

Deno.serve(async (request: Request) => {
  const deployment = Deno.env.get("DENO_DEPLOYMENT_ID");
  if (Deno.env.get("SUPABASE_URL") !== previewDatabase ||
    (deployment && !deployment.startsWith(`${projectRef}_`)) ||
    request.headers.get("Origin") !== previewOrigin) {
    return new Response(null, { status: 403 });
  }
  const headers = {
    "Access-Control-Allow-Origin": previewOrigin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "apikey, content-type",
    "Cache-Control": "no-store",
    "Vary": "Origin",
  };
  const json = (data: unknown, status = 200) => Response.json(data, { headers, status });
  if (request.method === "OPTIONS") return new Response(null, { headers, status: 204 });
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    const body = await request.json();
    if (!body || body.type !== "enrollment_start") return json({ error: "invalid_enrollment_intent" }, 400);
    if (body.website) return json({ ok: true });
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    const key = keys.default || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!key) return json({ error: "intake_unavailable" }, 503);
    const result = await fetch(`${previewDatabase}/rest/v1/rpc/start_catalog_enrollment`, {
      method: "POST",
      headers: {
        apikey: key,
        ...(key.startsWith("sb_secret_") ? {} : { Authorization: `Bearer ${key}` }),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_payload: body }),
      signal: AbortSignal.timeout(10000),
    });
    if (result.ok) return json({ ok: true });
    const error = await result.json().catch(() => ({}));
    if (error.message === "catalog_plan_unavailable") return json({ error: error.message }, 409);
    if (error.message === "invalid_enrollment_intent") return json({ error: error.message }, 400);
    return json({ error: "intake_unavailable" }, 503);
  } catch (error) {
    if (error instanceof SyntaxError) return json({ error: "invalid_enrollment_intent" }, 400);
    return json({ error: "intake_unavailable" }, 503);
  }
});
