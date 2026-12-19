// Older activations can contain third-party links. Only return private RVA
// checkout routes, whose payment handler independently verifies the NMI route.
export function checkoutUrl(value: unknown, origin: string): string | null {
  if (typeof value !== "string") return null;
  const path = value.startsWith(origin + "/") ? value.slice(origin.length) : value;
  return /^\/pay\/(?:coaching\/index\.html#)?[A-Za-z0-9_-]{43}$/.test(path) ? origin + path : null;
}
