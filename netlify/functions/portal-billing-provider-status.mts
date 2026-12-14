import {billingProviderStatus} from './_shared/billing-provider-status.mjs';

const env = {get: (name: string) => Netlify.env.get(name)};

export default function (request: Request) {
  return billingProviderStatus(env).handle(request);
}
