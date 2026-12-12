import lookup from "../lib/member-food-lookup.cjs";

export const config = { rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ["ip"] } };
export default lookup.createHandler({
  env: name => Netlify.env.get(name),
  project(req) {
    return {
      legacyAccess: true,
      supabaseUrl: "https://ferlxtisjxdvkjkgkqiy.supabase.co",
      supabaseKey: req.headers.get("apikey"),
    };
  },
});
