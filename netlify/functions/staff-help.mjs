import { createStaffHelpHandler } from "../lib/staff-help-service.mjs";
import { openStore, productionBinding, seeds } from "../lib/staff-help-runtime.mjs";

export const config = { path: "/api/staff-help" };

export default createStaffHelpHandler({ seeds, openStore, resolveBinding: productionBinding });
