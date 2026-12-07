import {runNmiEnrollmentRenewal} from './_shared/nmi-enrollment-renewals.mjs';

export default async function() {
  try {
    const env = {get: (name: string) => Netlify.env.get(name)};
    return Response.json(await runNmiEnrollmentRenewal(env));
  } catch {
    return Response.json({error: 'payments_worker_unavailable'}, {status: 503});
  }
}

export const config = {schedule: '* * * * *'};
