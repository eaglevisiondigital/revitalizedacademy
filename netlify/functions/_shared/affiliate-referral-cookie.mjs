import { createHash } from "node:crypto";

export const touchCookie = "__Host-rva-affiliate-touch";
export const sha256 = (value) => createHash("sha256").update(value).digest("hex");

export function touchHash(request) {
  const cookie = request.headers.get("Cookie") ?? "";
  const prefix = `${touchCookie}=`;
  const token = cookie.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(prefix))?.slice(prefix.length);
  return /^[a-f0-9]{64}$/.test(token ?? "") ? sha256(token) : null;
}
