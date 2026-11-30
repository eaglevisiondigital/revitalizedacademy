import { applySocialMeta, shareItem, socialOrigin } from "../../lib/social-share.mjs";

export const config = { path: ["/health-hope-live", "/health-hope-live.html"] };

export default async function healthHopeSocial(request: Request, context: { next: () => Promise<Response> }) {
  if (request.method !== "GET") return;
  const response = await context.next();
  if (!response.ok || !/^text\/html(?:;|$)/i.test(response.headers.get("content-type") ?? "")) return response;

  const item = shareItem("health-hope-live");
  if (!item) return response;
  const html = await response.text();
  if (!/<\/head\s*>/i.test(html)) return new Response(html, response);
  const headers = new Headers(response.headers);
  for (const name of ["Content-Length", "Content-Encoding", "ETag", "Content-MD5"]) headers.delete(name);
  const origin = socialOrigin(new URL(request.url).origin);
  return new Response(applySocialMeta(html, item, origin), {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
