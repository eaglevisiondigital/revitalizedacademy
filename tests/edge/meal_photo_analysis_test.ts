import { mealPhotoHandler } from "../../supabase/functions/meal-photo-analysis/handler.ts";

const origin = "https://preview.example.invalid";
const image = new Uint8Array([255, 216, 255, 1, 255, 217]);
const authorized = (bearer: string) => Promise.resolve(bearer === "client-token");
const request = (opts: RequestInit = {}) => new Request("https://edge.example.invalid/meal-photo-analysis", {
  method: "POST", body: image,
  headers: { origin, authorization: "Bearer client-token", "content-type": "image/jpeg" }, ...opts,
});
function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`Expected ${JSON.stringify(expected)}; got ${JSON.stringify(actual)}`);
  }
}

Deno.test("authorized photo returns the USDA capability limitation", async () => {
  const handler = mealPhotoHandler({ allowedOrigins: [origin], authorize: authorized });
  const ready = await handler(request());
  equal(ready.status, 422);
  equal(await ready.json(), { error: "provider_capability_unsupported", provider: "USDA FoodData Central" });
  equal(ready.headers.get("cache-control"), "no-store");
  equal(ready.headers.get("access-control-allow-origin"), origin);
});

Deno.test("origin and authorization gates protect the photo endpoint", async () => {
  const handler = mealPhotoHandler({ allowedOrigins: [origin], authorize: authorized,
  });
  equal((await handler(request({ headers: { origin: "https://different.example.invalid" } }))).status, 403);
  equal((await handler(request({ headers: { origin } }))).status, 401);
  equal((await handler(request({ headers: { origin, authorization: "Bearer wrong-client" } }))).status, 403);
  const preflight = await handler(request({ method: "OPTIONS", body: undefined, headers: { origin } }));
  equal(preflight.status, 204);
  equal(preflight.headers.get("access-control-allow-origin"), origin);
});
