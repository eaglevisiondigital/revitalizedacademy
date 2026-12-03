import production from "../../config/production.json" with { type: "json" };
import cards from "../../config/referral-social-share.json" with { type: "json" };

export const config = {
  path: "/r/:code",
  methods: ["GET"],
  onError: "bypass",
};

const productionSite = "ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06";
const brand = "ReVitalized Academy";
// Signal and WhatsApp can appear anywhere in the user agent.
const crawler = /(?:^|[\s(])(?:facebookexternalhit|facebot|meta-externalagent|meta-externalfetcher|twitterbot|linkedinbot|slackbot-linkexpanding|discordbot|telegrambot)(?=$|[\s/;)])|signal|whatsapp/i;
const referralPath = /^\/r\/RVA-[A-F0-9]{10}$/;
const trackingKeys = new Set([
  "fbclid", "gclid", "dclid", "gbraid", "wbraid", "msclkid", "ttclid", "twclid", "li_fat_id", "igshid",
  "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "utm_id",
  "utm_source_platform", "utm_creative_format", "utm_marketing_tactic",
]);

function escapeHtml(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function renderCard(destination, referralUrl) {
  const card = cards[destination];
  const title = destination === "website" ? card.title : `${card.title} | ${brand}`;
  const image = new URL(`/assets/social-share/${destination}.png`, referralUrl).href;
  const alt = `${card.title} branded share graphic`;
  const openGraph = {
    "og:title": title,
    "og:description": card.description,
    "og:url": referralUrl.href,
    "og:type": "website",
    "og:site_name": brand,
    "og:image": image,
    "og:image:type": "image/png",
    "og:image:width": 1254,
    "og:image:height": 1254,
    "og:image:alt": alt,
  };
  const twitter = {
    "twitter:card": "summary_large_image",
    "twitter:title": title,
    "twitter:description": card.description,
    "twitter:image": image,
    "twitter:image:alt": alt,
  };
  const tags = [
    ...Object.entries(openGraph).map(([name, value]) => `<meta property="${name}" content="${escapeHtml(value)}">`),
    ...Object.entries(twitter).map(([name, value]) => `<meta name="${name}" content="${escapeHtml(value)}">`),
  ].join("\n");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<link rel="canonical" href="${escapeHtml(referralUrl.href)}">
${tags}
</head>
<body><main>
<h1>${escapeHtml(card.title)}</h1>
<p>${escapeHtml(card.description)}</p>
<a href="${escapeHtml(referralUrl.href)}">Continue to ${escapeHtml(card.title)}</a>
</main></body>
</html>`;
}

export default function referralSocialShare(request, context) {
  if (!config.methods.includes(request.method) || !crawler.test(request.headers.get("User-Agent") ?? "")) return;

  const url = new URL(request.url);
  if (url.origin !== production.appOrigin || context.deploy?.context !== "production" ||
      context.site?.id !== productionSite || !referralPath.test(url.pathname)) return;

  const env = globalThis.Netlify?.env;
  if (env?.get("RVA_AFFILIATE_ORIGIN") !== production.appOrigin ||
      env.get("RVA_AFFILIATE_REFERRALS_ENABLED") !== "true") return;

  const destination = url.searchParams.get("to") || "website";
  if (!Object.hasOwn(cards, destination) || url.searchParams.getAll("to").length > 1 ||
      [...url.searchParams.keys()].some(key => key !== "to" && !trackingKeys.has(key))) return;

  const referralUrl = new URL(url.pathname, production.appOrigin);
  if (destination !== "website") referralUrl.searchParams.set("to", destination);

  // A preview request never enters the redirect handler that records a touch.
  return new Response(renderCard(destination, referralUrl), {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      "Referrer-Policy": "no-referrer",
      "Vary": "User-Agent",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
