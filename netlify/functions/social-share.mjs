import {
  cardMetadata, escapeHtml, isSocialCrawler, isSocialTrackingParameter, shareItem, shareReferralCode, socialMetaTags,
  socialOrigin,
} from "../../lib/social-share.mjs";

export const config = {
  path: ["/share", "/share/*"],
  method: ["GET", "HEAD"],
};

function itemFromPath(pathname) {
  const [, segment] = /^\/share\/([^/]+)\/?$/.exec(pathname) ?? [];
  if (!segment) return null;
  try {
    return shareItem(decodeURIComponent(segment));
  } catch {
    return null;
  }
}

export default function socialShare(request, context) {
  const requestUrl = new URL(request.url);
  const item = itemFromPath(requestUrl.pathname);
  if (!item) {
    console.warn("referral_share_rejected", { requestId: context.requestId, reason: "invalid_share_item" });
    return new Response(null, {
      status: 303,
      headers: { Location: "/", "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
    });
  }

  const origin = socialOrigin(requestUrl.origin);
  const refValues = requestUrl.searchParams.getAll("ref");
  const unexpectedParameter = [...requestUrl.searchParams.keys()].some(name =>
    name !== "ref" && !isSocialTrackingParameter(name));
  let code = null;
  if (refValues.length > 0) {
    let reason;
    if (refValues.length > 1) reason = "ambiguous_share_referral";
    else if (unexpectedParameter) reason = "unsupported_share_parameter";
    else {
      code = shareReferralCode(refValues[0]);
      if (!code) reason = "invalid_share_referral_code";
    }
    if (reason) console.warn("referral_share_rejected", { requestId: context.requestId, reason });
  }
  let continuation = item.path;
  if (code) {
    const params = new URLSearchParams({ to: item.destination, item: item.id });
    continuation = `/r/${code}?${params}`;
  }

  const options = { sharePage: true, referralCode: code };
  const card = cardMetadata(item, origin, options);
  const continuationScript = isSocialCrawler(request) ? "" : '<script src="/js/social-share-redirect.js" defer></script>';
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(card.title)}</title>
<link rel="canonical" href="${escapeHtml(card.url)}">
<link rel="stylesheet" href="/css/social-share.css">
${socialMetaTags(item, origin, options)}
${continuationScript}
</head>
<body>
<main>
<img class="share-logo" src="/assets/images/revitalized-logo-dark-approved-v69.png" alt="ReVitalized Academy" width="208" height="60">
<h1>${escapeHtml(item.title)}</h1>
<p>${escapeHtml(item.description)}</p>
<a id="share-continue" href="${escapeHtml(continuation)}">Continue to ${escapeHtml(item.title)}</a>
<p class="share-tagline">Live Longer. Live Better.</p>
</main>
</body>
</html>`;

  return new Response(request.method === "HEAD" ? null : html, {
    headers: {
      "Cache-Control": code ? "private, no-store" : "public, max-age=300",
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'",
      "Referrer-Policy": "no-referrer",
      "Vary": "User-Agent",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
