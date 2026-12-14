import {gatewayName, requireEnrollmentNmi} from './payment-gateway.mjs';
import {paymentEnvironment, paymentRpc, verifiedPaymentActor} from './payment-rpc.mjs';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const headers = {'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer'};
const absent = () => new Response(null, {status: 404, headers});
const result = status => Response.json({status}, {headers});

export function billingProviderStatus(env, fetcher = fetch) {
  return {
    async handle(request, {merchantTest = false} = {}) {
      try {
        const {origin} = paymentEnvironment(env);
        const owner = env.get('RVA_NMI_PROVIDER_OWNER_USER_ID')?.trim().toLowerCase();
        if (!uuid.test(owner ?? '') || request.method !== 'POST' || request.headers.get('origin') !== origin) {
          return absent();
        }
        const actor = await verifiedPaymentActor(env, request, fetcher, true);
        if (actor.actor_id.toLowerCase() !== owner ||
            await paymentRpc(env, fetcher)('billing_provider_owner_is_active', {p_actor: actor.actor_id}) !== true) {
          return absent();
        }
      } catch {
        return absent();
      }

      try {
        const mode = env.get('RVA_PAYMENTS_MODE');
        const prefix = `RVA_NMI_${mode?.toUpperCase()}_`;
        if (env.get('RVA_PAYMENTS_ENABLED') !== 'true' || !mode ||
            ['API_KEY', 'TOKENIZATION_KEY', 'WEBHOOK_SIGNING_KEY', 'CAD_PROCESSOR_ID']
              .some(field => !env.get(prefix + field)?.trim())) {
          return result('not_connected');
        }
        gatewayName(env);
        requireEnrollmentNmi(env, 'CAD');
        if (merchantTest && (mode !== 'sandbox' || env.get(prefix + 'CAD_PROCESSOR_ID') !== 'elavonemv')) {
          return result('error');
        }

        // The authenticated reporting API performs no transaction or configuration change.
        const host = mode === 'live' || merchantTest ? 'secure.nmi.com' : 'sandbox.nmi.com';
        const reply = await fetcher(`https://${host}/api/query.php`, {
          method: 'POST',
          headers: {'Content-Type': 'application/x-www-form-urlencoded'},
          body: new URLSearchParams({security_key: env.get(prefix + 'API_KEY'), result_limit: '1', page_number: '0'}),
          redirect: 'error',
          signal: AbortSignal.timeout(5000),
        });
        if (!reply.ok) return result('error');
        const xml = (await reply.text()).trim();
        if (xml.length > 100000 || !/^(?:<\?xml[^>]*\?>\s*)?<nm_response(?:\s[^>]*)?>[\s\S]*<\/nm_response>$/.test(xml) ||
            /<(?:error(?:_response|_message)?|fault)(?:\s|>)/i.test(xml)) {
          return result('error');
        }
        return result(mode === 'live' ? 'live' : 'test');
      } catch {
        return result('error');
      }
    },
  };
}
