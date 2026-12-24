// Only the page is routed on this PR. Its published-production check must deny every preview request.
export {default} from '../functions/owner-binding-page.mjs';
export const config = {path: '/portal/payment-binding/'};
