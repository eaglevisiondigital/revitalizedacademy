import catalog from "../config/social-share.json" with { type: "json" };

const productionOrigin = "https://revitalizedacademy.com";
const approvedNetlifyNames = [
  "revitalizedacademy.netlify.app",
  "revitalizedacademy-staging.netlify.app",
  "rva-affiliate-friday-20261124.netlify.app",
];
const trackingKeys = new Set([
  "fbclid", "gclid", "dclid", "gbraid", "wbraid", "msclkid", "ttclid", "twclid", "li_fat_id", "igshid",
]);
const socialCrawler = /(?:^|\s)(?:(?:facebookexternalhit|twitterbot)\/\d+(?:\.\d+)*|facebot)(?:\s|$)/i;

export const referralPaths = {
  website: "/",
  "health-hope-live": "/health-hope-live",
  "vitality-roadmap": "/consult.html",
};

export const cardSize = { width: 1200, height: 630 };
export const socialShareItems = Object.entries(catalog).map(([id, entry]) => ({ id, ...entry }));

export function isSocialTrackingParameter(name) {
  return trackingKeys.has(name) || /^utm_[a-z_]+$/.test(name);
}

export function isSocialCrawler(request) {
  return socialCrawler.test(request.headers.get("User-Agent") ?? "");
}

export function shareItem(id) {
  if (typeof id !== "string" || !Object.hasOwn(catalog, id)) return null;
  return { id, ...catalog[id] };
}

export function socialOrigin(value) {
  try {
    const url = new URL(value);
    const isApprovedNetlifyHost = approvedNetlifyNames.some(name =>
      url.hostname === name || url.hostname.endsWith(`--${name}`));
    if (url.protocol === "https:" && !url.username && !url.password && !url.port &&
        (url.origin === productionOrigin || isApprovedNetlifyHost)) return url.origin;
  } catch {
    return productionOrigin;
  }
  return productionOrigin;
}

export function escapeHtml(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

export function socialImagePath(item) {
  return `/assets/social-share/${item.id}.png`;
}

export function cardMetadata(item, origin, options = {}) {
  const itemPage = item.file ? item.path : `/share/${item.id}`;
  const url = new URL(options.sharePage ? `/share/${item.id}` : itemPage, origin);
  const code = options.sharePage && shareReferralCode(options.referralCode);
  if (code) url.searchParams.set("ref", code);
  const image = new URL(socialImagePath(item), origin).href;
  const title = item.id === "website" ? item.title : `${item.title} | ReVitalized Academy`;
  return { url: url.href, image, title, description: item.description, alt: `${item.title} – ReVitalized Academy` };
}

export function socialMetaTags(item, origin, options) {
  const card = cardMetadata(item, origin, options);
  const openGraph = {
    "og:title": card.title,
    "og:description": card.description,
    "og:url": card.url,
    "og:type": "website",
    "og:site_name": "ReVitalized Academy",
    "og:image": card.image,
    "og:image:type": "image/png",
    "og:image:width": cardSize.width,
    "og:image:height": cardSize.height,
    "og:image:alt": card.alt,
  };
  const twitter = {
    "twitter:card": "summary_large_image",
    "twitter:title": card.title,
    "twitter:description": card.description,
    "twitter:image": card.image,
    "twitter:image:alt": card.alt,
  };
  return [
    ...Object.entries(openGraph).map(([key, value]) => `<meta property="${key}" content="${escapeHtml(value)}">`),
    ...Object.entries(twitter).map(([key, value]) => `<meta name="${key}" content="${escapeHtml(value)}">`),
  ].join("\n");
}

export function applySocialMeta(html, item, origin) {
  const head = /(<head\b[^>]*>)([\s\S]*?)(<\/head\s*>)/i;
  if (!head.test(html)) throw new Error(`Missing HTML head for ${item.id}`);
  return html.replace(head, (_, start, content, end) => {
    const priorTags = /<meta\b(?=[^>]*\b(?:name|property)\s*=\s*["'](?:og:|twitter:))[^>]*>/gi;
    return `${start}${content.replace(priorTags, "")}${socialMetaTags(item, origin)}\n${end}`;
  });
}

export function shareReferralCode(value) {
  return typeof value === "string" && /^RVA-[A-F0-9]{10}$/.test(value) ? value : null;
}
