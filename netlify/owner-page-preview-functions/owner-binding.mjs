// The production guard must deny every preview request.
export {default} from '../functions/owner-binding.mjs';
export const config = {path: '/api/owner/payment-binding'};
