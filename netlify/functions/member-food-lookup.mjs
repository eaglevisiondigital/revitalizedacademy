import lookup from "../lib/member-food-lookup.cjs";
import production from "../../config/production.json" with { type: "json" };
import staging from "../../config/staging-preview.json" with { type: "json" };

export const config = { rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ["ip"] } };

const env = name => Netlify.env.get(name);
export const createProductionHandler = (mealPhoto = false) => lookup.createHandler({
  mealPhoto,
  env,
  project(req, context) {
    if (new URL(req.url).hostname !== "revitalizedacademy.com" &&
        context?.deploy?.context !== "production") return {};
    if (context.site?.id === "071b252e-a922-4846-a784-8dca1edad377") return { ...staging, legacyAccess: true };
    if (context.site?.id === "ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06") return production;
    return {};
  },
});

export default createProductionHandler();
