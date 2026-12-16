import { createProductionHandler } from "./member-food-lookup.mjs";

export const config = { rateLimit: { windowLimit: 12, windowSize: 60, aggregateBy: ["ip"] } };
export default createProductionHandler(true);
