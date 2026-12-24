import {deliverCoachingReceipt} from './_shared/coaching-receipts.mjs';
import {receiptWorkerEnv} from './_shared/receipt-worker-env.mjs';

export default async function(_request: Request, context: unknown) {
  try {
    const env = receiptWorkerEnv({get: (name: string) => Netlify.env.get(name)}, context);
    if (!env) return Response.json({error: 'worker_forbidden'}, {status: 403});
    return Response.json(await deliverCoachingReceipt(env));
  } catch {
    return Response.json({error: 'receipt_worker_unavailable'}, {status: 503});
  }
}

export const config = {schedule: '* * * * *'};
