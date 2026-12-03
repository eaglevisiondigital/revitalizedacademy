import {coachingMembershipApp} from './_shared/coaching-membership.mjs';

export default async function(request: Request) {
  try {
    return await coachingMembershipApp({get: (name: string) => Netlify.env.get(name)}).handle(request);
  } catch {
    return Response.json({error: 'payments_unavailable'}, {status: 503, headers: {'Cache-Control': 'no-store'}});
  }
}

export const config = {path: '/api/payments/coaching/:action'};
