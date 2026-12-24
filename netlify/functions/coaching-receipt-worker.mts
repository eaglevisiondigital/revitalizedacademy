import {deliverCoachingReceipt} from './_shared/coaching-receipts.mjs';

export default async function() {
  try {
    return Response.json(await deliverCoachingReceipt({get: (name: string) => Netlify.env.get(name)}));
  } catch {
    return Response.json({error: 'receipt_worker_unavailable'}, {status: 503});
  }
}

export const config = {schedule: '* * * * *'};
