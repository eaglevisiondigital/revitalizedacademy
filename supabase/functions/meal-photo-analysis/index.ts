import { edgeEnvironment } from "../_shared/environment.ts";
import { mealPhotoHandler } from "./handler.ts";

Deno.serve(async (request) => {
  try {
    const { environment, supabaseUrl, allowedOrigins } = edgeEnvironment();
    const origins = environment === "staging" && supabaseUrl === "https://ferlxtisjxdvkjkgkqiy.supabase.co"
      ? [...allowedOrigins, "https://deploy-preview-302--revitalizedacademy.netlify.app"]
      : allowedOrigins;
    const anonymousKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!anonymousKey) throw new Error("Database unavailable");
    const apiKey = Deno.env.get("RVA_MEAL_PHOTO_OPENAI_API_KEY");
    const model = Deno.env.get("RVA_MEAL_PHOTO_OPENAI_MODEL");
    const provider = Deno.env.get("RVA_MEAL_PHOTO_ANALYSIS_ENABLED") === "true" && apiKey && model
      ? { apiKey, model } : undefined;
    return await mealPhotoHandler({
      allowedOrigins: origins, provider,
      async authorize(bearer) {
        const response = await fetch(`${supabaseUrl}/rest/v1/rpc/get_my_client_migration_access`, {
          method: "POST", body: "{}", signal: AbortSignal.timeout(5000),
          headers: { apikey: anonymousKey, Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
        });
        if (response.status === 401 || response.status === 403) return false;
        if (!response.ok) throw new Error("Database unavailable");
        const access = await response.json();
        return typeof access?.contact_id === "string" && access.contact_id.length > 0;
      },
    })(request);
  } catch {
    return Response.json({ error: "meal_photo_endpoint_unavailable" }, {
      status: 503, headers: { "Cache-Control": "no-store" },
    });
  }
});
