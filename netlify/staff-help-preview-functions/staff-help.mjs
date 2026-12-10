import { createStaffHelpHandler } from "../lib/staff-help-service.mjs";
import { openStore, previewBinding, seeds } from "../lib/staff-help-runtime.mjs";
import { binding } from "./_shared/binding.mjs";

export const config = { path: "/api/staff-help" };

export default createStaffHelpHandler({
  seeds,
  openStore,
  resolveBinding: (origin, context) => previewBinding(binding, origin, context),
});
