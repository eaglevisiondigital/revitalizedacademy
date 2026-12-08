import {createHash, timingSafeEqual} from 'node:crypto';
import {previewEnvironment, type NetlifyPreviewContext} from './_shared/environment.mts';

const transactionId = '12904644794';
const orderId = '7a7546d2-ae97-41c2-9286-efaa98b5d2ba';
const accessDigest = Buffer.from('b98fe35d2d7d69f813e7d9d7c6bcfb8ef183ce5da3a81dbe1b98354f69f34aab', 'hex');
const expiresAt = 1796691051009;
const queryUrl = 'https://secure.nmi.com/api/query.php';

function value(xml: string, name: string) {
  return new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml)?.[1] ?? null;
}

async function query(securityKey: string, params: Record<string, string>) {
  const response = await fetch(queryUrl, {
    method: 'POST',
    headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams({security_key: securityKey, ...params}),
    redirect: 'error',
    signal: AbortSignal.timeout(7000),
  });
  return {status: response.status, xml: await response.text()};
}

export default async function(request: Request, context: NetlifyPreviewContext) {
  const access = request.headers.get('X-RVA-Proof-Access') ?? '';
  if (request.method !== 'POST' || Date.now() >= expiresAt ||
      !timingSafeEqual(createHash('sha256').update(access).digest(), accessDigest)) return new Response(null, {status: 404});

  try {
    const env = previewEnvironment(request, context, Netlify.env);
    const securityKey = env.get('RVA_NMI_SANDBOX_API_KEY');
    if (!securityKey) return Response.json({error: 'provider_not_configured'}, {status: 503});
    const [transaction, profile] = await Promise.all([
      query(securityKey, {transaction_id: transactionId}),
      query(securityKey, {report_type: 'profile'}),
    ]);
    const error = (xml: string) => value(xml, 'error_response')?.replaceAll(securityKey, '[redacted]') ?? null;
    const merchant = /<merchant>([\s\S]*?)<\/merchant>/.exec(profile.xml)?.[1] ?? '';
    const action = /<action>([\s\S]*?)<\/action>/.exec(transaction.xml)?.[1] ?? '';
    const match = value(transaction.xml, 'transaction_id') === transactionId &&
      value(transaction.xml, 'order_id') === orderId;
    return Response.json({
      confirmed: match && transaction.status === 200,
      transactionId: match ? transactionId : null,
      orderId: match ? orderId : null,
      processorId: match ? value(transaction.xml, 'processor_id') : null,
      currency: match ? value(transaction.xml, 'currency') : null,
      amount: match ? value(action, 'amount') : null,
      responseCode: match ? value(action, 'response_code') : null,
      responseText: match ? value(action, 'response_text')?.replaceAll(securityKey, '[redacted]') ?? null : null,
      isTestMode: match ? value(transaction.xml, 'is_test_mode') : null,
      merchantName: value(merchant, 'company')?.replaceAll(securityKey, '[redacted]') ?? null,
      transactionHttpStatus: transaction.status,
      transactionError: error(transaction.xml),
      profileHttpStatus: profile.status,
      profileError: error(profile.xml),
    }, {headers: {'Cache-Control': 'no-store'}});
  } catch {
    return Response.json({error: 'gateway_query_unavailable'}, {status: 503, headers: {'Cache-Control': 'no-store'}});
  }
}

export const config = {path: '/api/payments/nmi-proof-report'};
