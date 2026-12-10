import { createHash } from "node:crypto";
import { createRequire } from "node:module";

const { supabaseUrl, supabaseKey } = createRequire(import.meta.url)("../../config/production.json");
const library = "838059";
const hosts = new Set(["revitalizedacademy.com", "www.revitalizedacademy.com", "revitalizedacademy.netlify.app"]);
const cdn = "vz-f19810ae-101.b-cdn.net";
const uuid = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const isId = new RegExp(`^${uuid}$`, "i");

export function bunnyVideoId(value) {
  if (isId.test(value)) return value.toLowerCase();
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    const embed = url.hostname === "iframe.mediadelivery.net" &&
      url.pathname.match(new RegExp(`^/embed/${library}/(${uuid})/?$`, "i"));
    const playlist = url.hostname === cdn &&
      url.pathname.match(new RegExp(`^/(${uuid})/playlist\\.m3u8$`, "i"));
    return (embed || playlist)?.[1].toLowerCase() || null;
  } catch {
    return null;
  }
}

export function signedEmbed(id, key, expires) {
  // Bunny Stream embed authentication uses the video ID and a Unix expiry.
  // The embed player handles delivery from the library's token-protected CDN.
  const token = createHash("sha256").update(key + id + expires).digest("hex");
  const url = new URL(`https://iframe.mediadelivery.net/embed/${library}/${id}`);
  url.search = new URLSearchParams({ token, expires: String(expires), autoplay: "false", preload: "true" });
  return url.href;
}

function reply(status, data) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export default async function handler(request) {
  if (!hosts.has(new URL(request.url).hostname)) return reply(404, { error: "Playback unavailable" });
  if (request.method !== "POST") return reply(405, { error: "Method not allowed" });
  const authorization = request.headers.get("authorization");
  if (!/^Bearer [\w.-]+$/i.test(authorization || "")) return reply(401, { error: "Sign in required" });
  let input;
  try {
    input = await request.json();
  } catch {
    return reply(400, { error: "Invalid request" });
  }
  if (!isId.test(input?.enrollment) || !isId.test(input?.lesson)) {
    return reply(400, { error: "Invalid lesson" });
  }
  try {
    // Forward the member token to the existing paid-access and enrollment gate.
    // The requested asset comes from the authorized lesson, never from input.
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/get_my_member_course_lesson`, {
      method: "POST",
      headers: { apikey: supabaseKey, authorization, "Content-Type": "application/json" },
      body: JSON.stringify({ p_enrollment_id: input.enrollment, p_lesson_id: input.lesson }),
      signal: AbortSignal.timeout(8000)
    });
    if (response.status === 401) return reply(401, { error: "Sign in required" });
    if (response.status === 403) return reply(403, { error: "Access denied" });
    if (!response.ok) return reply(502, { error: "Lesson access unavailable" });
    const lesson = await response.json();
    if (!lesson) return reply(404, { error: "Lesson unavailable" });
    const videoId = bunnyVideoId(lesson.media_url);
    if (!videoId) return reply(404, { error: "Video unavailable" });
    const key = process.env.RVA_BUNNY_STREAM_EMBED_TOKEN_KEY?.trim();
    if (!key) return reply(503, { error: "Playback unavailable" });
    return reply(200, { url: signedEmbed(videoId, key, Math.floor(Date.now() / 1000) + 600) });
  } catch {
    return reply(502, { error: "Playback unavailable" });
  }
}
