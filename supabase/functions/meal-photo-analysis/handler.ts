type Dependencies = {
  allowedOrigins: string[];
  authorize: (bearer: string) => Promise<boolean>;
  productionCapability?: (bearer: string) => Promise<Response>;
};

export function mealPhotoHandler({ allowedOrigins, authorize, productionCapability }: Dependencies) {
  return async (req: Request) => {
    const origin = req.headers.get("origin");
    const headers = new Headers({ "Cache-Control": "no-store", Vary: "Origin" });
    const json = (body: object, status = 200) => Response.json(body, { status, headers });
    if (origin && !allowedOrigins.includes(origin)) return json({ error: "origin_denied" }, 403);
    if (origin) headers.set("Access-Control-Allow-Origin", origin);
    if (req.method === "OPTIONS") {
      headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
      headers.set("Access-Control-Allow-Headers", "authorization, apikey, content-type, x-client-info");
      return new Response(null, { status: 204, headers });
    }
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    const bearer = req.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9._-]{1,8192})$/i)?.[1];
    if (!bearer) return json({ error: "sign_in_required" }, 401);
    try {
      if (productionCapability) {
        const upstream = await productionCapability(bearer);
        if (![401, 403, 422, 429, 502, 503].includes(upstream.status)) {
          return json({ error: "meal_photo_endpoint_unavailable" }, 502);
        }
        return json(await upstream.json(), upstream.status);
      }
      if (!await authorize(bearer)) return json({ error: "nutrition_access_required" }, 403);
    } catch {
      return json({ error: "nutrition_access_unavailable" }, 503);
    }
    return json({ error: "provider_capability_unsupported", provider: "USDA FoodData Central" }, 422);
  };
}
