import {checkoutAvailability} from './_shared/production-billing.mjs';

// Runtime site and deploy metadata come from the function invocation.
// They are independent of any build-time environment variables.
type Runtime = {site: {id: string}, deploy: {context: string, published: boolean}};

export default function(request: Request, context: Runtime) {
  return checkoutAvailability(request, {get: (name: string) => Netlify.env.get(name)}, context);
}

export const config = {path: '/api/payments/availability'};
