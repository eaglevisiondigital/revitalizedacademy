import {coachingMembershipApp} from './_shared/coaching-membership.mjs';

export default async function() {
  try {
    return Response.json(await coachingMembershipApp({get: (name: string) => Netlify.env.get(name)}).worker());
  } catch {
    return Response.json({error: 'coaching_worker_unavailable'}, {status: 503});
  }
}

export const config = {schedule: '* * * * *'};
