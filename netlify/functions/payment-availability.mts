import {checkoutAvailability} from './_shared/production-billing.mjs';

export default function(request: Request) {
  return checkoutAvailability(request, {get: (name: string) => Netlify.env.get(name)});
}

export const config = {path: '/api/payments/availability'};
