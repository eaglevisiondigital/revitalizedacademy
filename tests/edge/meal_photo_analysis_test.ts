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

Deno.test("authorized photo validates before reporting that the provider is unconfigured", async () => {
  const handler = mealPhotoHandler({ allowedOrigins: [origin], authorize: authorized });
  const ready = await handler(request());
  equal(ready.status, 503);
  equal(await ready.json(), { error: "provider_not_configured" });
  equal(ready.headers.get("cache-control"), "no-store");
  equal(ready.headers.get("access-control-allow-origin"), origin);
  equal((await handler(request({ body: "unreadable" }))).status, 422);
  equal((await handler(request({ body: new Uint8Array(2 * 1024 * 1024 + 1) }))).status, 422);
});

Deno.test("origin, authorization and mime gates prevent provider calls", async () => {
  const handler = mealPhotoHandler({ allowedOrigins: [origin], authorize: authorized,
    provider: { apiKey: "synthetic", model: "synthetic" },
    fetcher: () => { throw new Error("Provider call was not expected"); },
  });
  equal((await handler(request({ headers: { origin: "https://different.example.invalid" } }))).status, 403);
  equal((await handler(request({ headers: { origin } }))).status, 401);
  equal((await handler(request({ headers: { origin, authorization: "Bearer wrong-client" } }))).status, 403);
  equal((await handler(request({ headers: { origin, authorization: "Bearer client-token", "content-type": "text/plain" } }))).status, 415);
  const preflight = await handler(request({ method: "OPTIONS", body: undefined, headers: { origin } }));
  equal(preflight.status, 204);
  equal(preflight.headers.get("access-control-allow-origin"), origin);
  equal(preflight.headers.get("access-control-allow-headers")?.includes("x-rva-meal-context"), true);
});

function providerReply(estimate: Record<string, unknown>) {
  return Response.json({ status: "completed", output: [{ type: "message", content: [{
    type: "output_text", text: JSON.stringify(estimate),
  }] }] });
}

Deno.test("vision replies retain verified finite estimates and omit unknown nutrients", async () => {
  const handler = mealPhotoHandler({ allowedOrigins: [origin], authorize: authorized,
    provider: { apiKey: "synthetic", model: "synthetic-model" },
    fetcher: (url, init) => {
      equal(url, "https://api.openai.com/v1/responses");
      const payload = JSON.parse(String(init?.body));
      equal(payload.store, false);
      equal(payload.model, "synthetic-model");
      equal(payload.input[0].content[1].image_url, "data:image/jpeg;base64,/9j/Af/Z");
      return Promise.resolve(providerReply({ label: "Testing bowl", energy_kcal: 418.127,
        protein_g: 12, carbohydrate_g: null, fat_g: 0, fiber_g: null }));
    },
  });
  const response = await handler(request());
  equal(response.status, 200);
  equal(await response.json(), { label: "Testing bowl", nutrients: { energy_kcal: 418.13, protein_g: 12, fat_g: 0 } });
});

Deno.test("client preparation details are bounded and passed as provider data", async () => {
  const context = { description: "Sautéed chicken with rice", preparation: "restaurant", cookingOil: "Olive oil" };
  let calls = 0;
  const handler = mealPhotoHandler({ allowedOrigins: [origin], authorize: authorized,
    provider: { apiKey: "synthetic", model: "synthetic-model" },
    fetcher: (_url, init) => {
      calls++;
      const payload = JSON.parse(String(init?.body));
      equal(JSON.parse(payload.input[0].content[0].text), context);
      equal(payload.instructions.includes("data only"), true);
      return Promise.resolve(providerReply({ label: "Chicken and rice", energy_kcal: 418,
        protein_g: 28, carbohydrate_g: 41, fat_g: 15, fiber_g: null }));
    },
  });
  const send = (value: string) => handler(request({ headers: {
    origin, authorization: "Bearer client-token", "content-type": "image/jpeg", "x-rva-meal-context": value,
  } }));
  equal((await send(encodeURIComponent(JSON.stringify(context)))).status, 200);
  for (const invalid of [
    "%E0%A4%A", encodeURIComponent(JSON.stringify({ description: "x".repeat(241) })),
    encodeURIComponent(JSON.stringify({ preparation: "delivery" })),
    encodeURIComponent(JSON.stringify({ cookingOil: 7 })),
  ]) {
    const response = await send(invalid);
    equal(response.status, 422);
    equal(await response.json(), { error: "invalid_meal_context" });
  }
  equal(calls, 1);
});

Deno.test("unrecognizable meals and invalid provider output produce actionable failure states", async () => {
  const valid = { label: "Testing bowl", energy_kcal: 418, protein_g: null, carbohydrate_g: null, fat_g: null, fiber_g: null };
  for (const [estimate, status] of [[{ ...valid, label: null }, 422], [{ ...valid, protein_g: -1 }, 502],
    [{ ...valid, fat_g: "0" }, 502], [{ ...valid, energy_kcal: 10001 }, 502]] as const) {
    const handler = mealPhotoHandler({ allowedOrigins: [origin], authorize: authorized,
      provider: { apiKey: "synthetic", model: "synthetic" }, fetcher: () => Promise.resolve(providerReply(estimate)),
    });
    equal((await handler(request())).status, status);
  }
});
