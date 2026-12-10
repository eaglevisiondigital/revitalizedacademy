import lookup from "../lib/member-food-lookup.cjs";
import production from "../../config/production.json";
import staging from "../../config/staging-preview.json";

export const config = { rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ["ip"] } };

const env = name => Netlify.env.get(name);
export default lookup.createHandler({
  env,
  project() {
    if (env("CONTEXT") === "production") {
      if (env("SITE_ID") === "071b252e-a922-4846-a784-8dca1edad377") return staging;
      if (env("SITE_ID") === "ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06") return production;
    }
    if (env("CONTEXT") === "deploy-preview" && env("SITE_ID") === "ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06") {
      return {
        supabaseUrl: "https://ferlxtisjxdvkjkgkqiy.supabase.co",
        supabaseKey: env("RVA_R12_PREVIEW_PUBLISHABLE_KEY"),
      };
    }
    return {};
  },
});
