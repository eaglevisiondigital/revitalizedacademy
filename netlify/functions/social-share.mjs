import {
  cardMetadata, escapeHtml, shareItem, shareReferralCode, socialMetaTags, socialOrigin,
} from "../../lib/social-share.mjs";

export const config = {
  path: "/share/:item",
  method: ["GET", "HEAD"],
};

export default function socialShare(request, context) {
  const item = shareItem(context.params?.item);
  if (!item) return new Response(null, {
    status: 303,
    headers: { Location: "/", "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
  });

  const requestUrl = new URL(request.url);
  const origin = socialOrigin(requestUrl.origin);
  const code = shareReferralCode(requestUrl.searchParams.get("ref"));
  let continuation = item.path;
  if (code) {
    const params = new URLSearchParams({ to: item.destination, item: item.id });
    continuation = `/r/${code}?${params}`;
  }

  const options = { sharePage: true, referralCode: code };
  const card = cardMetadata(item, origin, options);
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(card.title)}</title>
<link rel="canonical" href="${escapeHtml(card.url)}">
${socialMetaTags(item, origin, options)}
<script src="/js/social-share-redirect.js" defer></script>
</head>
<body>
<main>
<h1>${escapeHtml(item.title)}</h1>
<p>${escapeHtml(item.description)}</p>
<a id="share-continue" href="${escapeHtml(continuation)}">Continue to ${escapeHtml(item.title)}</a>
</main>
</body>
</html>`;

  return new Response(request.method === "HEAD" ? null : html, {
    headers: {
      "Cache-Control": code ? "private, no-store" : "public, max-age=300",
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; script-src 'self'; base-uri 'none'; frame-ancestors 'none'",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
