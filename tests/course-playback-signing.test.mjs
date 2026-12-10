import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import handler, { bunnyVideoId } from "../netlify/functions/course-playback.mjs";

const enrollment = "e0e84b57-4dbe-403a-8e3d-d0bfc3523b7e";
const lesson = "21246d51-d680-4908-b4be-0f0fcd2cbdff";
const asset = "77237279-cd50-4573-a9ef-1783d0ce2202";
const endpoint = "https://revitalizedacademy.com/.netlify/functions/course-playback";

function request(token, ids = { enrollment, lesson }, url = endpoint) {
  return new Request(url, {
    method: "POST",
    headers: token ? { Authorization: "Bearer " + token } : {},
    body: JSON.stringify(ids)
  });
}

test("recognizes only the configured Bunny library and CDN", () => {
  assert.equal(bunnyVideoId(asset), asset);
  assert.equal(bunnyVideoId(`https://iframe.mediadelivery.net/embed/838059/${asset}?token=old`), asset);
  assert.equal(bunnyVideoId(`https://vz-f19810ae-101.b-cdn.net/${asset}/playlist.m3u8`), asset);
  for (const value of [
    `http://iframe.mediadelivery.net/embed/838059/${asset}`,
    `https://iframe.mediadelivery.net/embed/123/${asset}`,
    `https://iframe.mediadelivery.net.example/embed/838059/${asset}`,
    `https://vz-other.b-cdn.net/${asset}/playlist.m3u8`
  ]) assert.equal(bunnyVideoId(value), null);
});

test("issues a short-lived no-store embed only for the authorized lesson asset", async t => {
  const key = "fixture-embed-key";
  const original = process.env.RVA_BUNNY_STREAM_EMBED_TOKEN_KEY;
  t.after(() => {
    if (original === undefined) delete process.env.RVA_BUNNY_STREAM_EMBED_TOKEN_KEY;
    else process.env.RVA_BUNNY_STREAM_EMBED_TOKEN_KEY = original;
  });
  delete process.env.RVA_BUNNY_STREAM_EMBED_TOKEN_KEY;
  let rpcReply = Response.json(null);
  const rpc = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.match(url, /\/rest\/v1\/rpc\/get_my_member_course_lesson$/);
    assert.equal(options.headers.authorization, "Bearer fixture");
    assert.deepEqual(JSON.parse(options.body), { p_enrollment_id: enrollment, p_lesson_id: lesson });
    return rpcReply;
  });

  assert.equal((await handler(request())).status, 401);
  assert.equal((await handler(request("fixture", { enrollment: "wrong", lesson }))).status, 400);
  assert.equal((await handler(request("fixture", undefined, "https://preview.example/test"))).status, 404);
  assert.equal(rpc.mock.callCount(), 0);
  assert.equal((await handler(request("fixture"))).status, 404);

  rpcReply = Response.json({ media_url: asset });
  assert.equal((await handler(request("fixture"))).status, 503);

  process.env.RVA_BUNNY_STREAM_EMBED_TOKEN_KEY = key;
  rpcReply = Response.json({ media_url: asset });
  const response = await handler(request("fixture", { enrollment, lesson, video: lesson }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  const embed = new URL((await response.json()).url);
  assert.equal(embed.origin, "https://iframe.mediadelivery.net");
  assert.equal(embed.pathname, "/embed/838059/" + asset);
  const expires = Number(embed.searchParams.get("expires"));
  const now = Math.floor(Date.now() / 1000);
  assert.ok(expires >= now + 595 && expires <= now + 600);
  assert.equal(embed.searchParams.get("token"), createHash("sha256").update(key + asset + expires).digest("hex"));
});
