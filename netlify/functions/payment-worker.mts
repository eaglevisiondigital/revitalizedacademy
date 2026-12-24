import {paymentApp} from './_shared/payments.mjs';
import {receiptWorkerEnv} from './_shared/receipt-worker-env.mjs';

export default async function(_request: Request, context: unknown) {
  try {
    const env = receiptWorkerEnv({get: (name: string) => Netlify.env.get(name)}, context);
    if (!env) return Response.json({error: 'worker_forbidden'}, {status: 403});
    return Response.json(await paymentApp(env).worker());
  } catch {
    return Response.json({error: 'payments_worker_unavailable'}, {status: 503});
  }
}

export const config = {schedule: '* * * * *'};
