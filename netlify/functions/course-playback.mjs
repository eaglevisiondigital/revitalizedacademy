import { createHash } from "node:crypto";
import production from "../../config/production.json" with { type: "json" };

const { supabaseUrl, supabaseKey } = production;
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

function signedThumbnail(id, key, expires) {
  const path = `/${id}/thumbnail.jpg`;
  const token = createHash("sha256").update(key + path + expires).digest("base64url");
  const url = new URL(path, `https://${cdn}`);
  url.search = new URLSearchParams({ token, expires: String(expires) });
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
  const thumbnails = input?.purpose === "thumbnails";
  if (!isId.test(input?.enrollment) || (!thumbnails && !isId.test(input?.lesson))) {
    return reply(400, { error: "Invalid lesson" });
  }
  try {
    // Forward the member token to the existing enrollment gates.
    // Asset IDs are looked up in the authorized course or lesson.
    const rpc = thumbnails ? "get_my_migration_course" : "get_my_member_course_lesson";
    const args = { p_enrollment_id: input.enrollment };
    if (!thumbnails) args.p_lesson_id = input.lesson;
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${rpc}`, {
      method: "POST",
      headers: { apikey: supabaseKey, authorization, "Content-Type": "application/json" },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(8000)
    });
    if (response.status === 401) return reply(401, { error: "Sign in required" });
    if (response.status === 403) return reply(403, { error: "Access denied" });
    if (!response.ok) return reply(502, { error: "Lesson access unavailable" });
    const authorized = await response.json();
    const expires = Math.floor(Date.now() / 1000) + 600;
    if (thumbnails) {
      if (!authorized) return reply(404, { error: "Course unavailable" });
      const key = process.env.RVA_BUNNY_CDN_TOKEN_KEY?.trim();
      if (!key) return reply(503, { error: "Thumbnails unavailable" });
      const images = Object.fromEntries((authorized.lessons || [])
        .filter(lesson => isId.test(lesson.lesson_id) && isId.test(lesson.bunny_video_id))
        .map(lesson => [lesson.lesson_id, signedThumbnail(lesson.bunny_video_id.toLowerCase(), key, expires)]));
      return reply(200, { images });
    }
    if (!authorized) return reply(404, { error: "Lesson unavailable" });
    const videoId = bunnyVideoId(authorized.media_url);
    if (!videoId) return reply(404, { error: "Video unavailable" });
    const key = process.env.RVA_BUNNY_STREAM_EMBED_TOKEN_KEY?.trim();
    if (!key) return reply(503, { error: "Playback unavailable" });
    return reply(200, { url: signedEmbed(videoId, key, expires) });
  } catch {
    return reply(502, { error: "Playback unavailable" });
  }
}
