import { getStore } from "@netlify/blobs";
import production from "../../config/production.json" with { type: "json" };
import billing from "../../portal/help-seeds/billing.json" with { type: "json" };
import clients from "../../portal/help-seeds/clients.json" with { type: "json" };
import content from "../../portal/help-seeds/content.json" with { type: "json" };
import operations from "../../portal/help-seeds/operations.json" with { type: "json" };

const siteId = "ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06";
const previewHost = "revitalizedacademy.netlify.app";
const previewProject = "https://ferlxtisjxdvkjkgkqiy.supabase.co";
const productionOrigins = new Set([
  production.appOrigin, "https://www.revitalizedacademy.com", `https://${previewHost}`,
]);
const previewOrigin = /^https:\/\/deploy-preview-([1-9][0-9]*)--revitalizedacademy\.netlify\.app$/;
const deployId = /^[0-9a-f]{24}$/;

export const seeds = [...billing, ...clients, ...content, ...operations];

export const openStore = name => getStore({ name, consistency: "strong" });

export function productionBinding(origin, context) {
  if (context?.site?.id !== siteId || context.deploy?.context !== "production" ||
      context.deploy.published !== true || !productionOrigins.has(origin)) return null;
  return { supabaseUrl: production.supabaseUrl, publicKey: production.supabaseKey, storeName: "staff-help-production" };
}

export function previewBinding(binding, origin, context) {
  const review = previewOrigin.exec(binding?.appOrigin ?? "")?.[1];
  const deploy = context?.deploy;
  if (!review || binding.siteId !== siteId || context?.site?.id !== siteId ||
      deploy?.context !== "deploy-preview" || deploy.published !== false || !deployId.test(deploy.id ?? "") ||
      binding.supabaseUrl !== previewProject || !binding.publicKey || binding.publicKey === production.supabaseKey) return null;

  const immutable = `https://${deploy.id}--${previewHost}`;
  if (binding.immutableOrigin !== immutable || (origin !== binding.appOrigin && origin !== immutable)) return null;
  return { supabaseUrl: binding.supabaseUrl, publicKey: binding.publicKey, storeName: `staff-help-preview-${review}` };
}
