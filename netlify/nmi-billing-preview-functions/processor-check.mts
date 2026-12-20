// Short-lived #350 read-only diagnostic. No live endpoint or card operation.
import {createHash} from 'node:crypto';
import {billingPreviewEnvironment, type NetlifyPreviewContext} from './_shared/environment.mts';
import {billingSandboxFetch} from './_shared/sandbox-transport.mts';

const origin = 'https://deploy-preview-350--revitalizedacademy.netlify.app';
const headers = {'cache-control':'no-store','x-robots-tag':'noindex'};
const deny = () => new Response(null, {status:404,headers});
export const config = {path: '/api/payments/processor-check'};
export default async function(request: Request, context: NetlifyPreviewContext) {
  if (request.url !== origin + config.path || request.method !== 'POST' ||
      request.headers.get('origin') !== origin || request.body !== null ||
      Date.now() >= Date.parse('2026-12-20T23:45:00Z') ||
      createHash('sha256').update(request.headers.get('x-check') ?? '').digest('hex') !==
        '4fccf91d5b18f53578666b62b8e8f9cdccfa7bcaaf97c647faea0177343cad66') return deny();
  try {
    const env = billingPreviewEnvironment(request,context,Netlify.env);
    const security_key = env.get('RVA_NMI_SANDBOX_API_KEY');
    if (!security_key || env.get('RVA_PAYMENTS_MODE') !== 'sandbox') return deny();
    const flags = ['APPROVED','MERCHANT_ID','API_KEY','TOKENIZATION_KEY','WEBHOOK_SIGNING_KEY','CAD_PROCESSOR_ID'];
    const legacy = flags.map(name => !!Netlify.env.get('RVA_BILLING_NMI_SANDBOX_' + name)?.trim());
    const runtime = flags.map((name,i) => i ? !!env.get('RVA_NMI_SANDBOX_' + name)?.trim() : legacy[0]);
    const r = await billingSandboxFetch(env.transport)('https://sandbox.nmi.com/api/query.php',{
      method:'POST', body:new URLSearchParams({security_key, report_type:'gateway_processors'}),
      signal:AbortSignal.timeout(8000),
    });
    const xml = await r.text();
    const rejected = /error_response|<error\b|<error_message>|user not found|invalid security key|authentication failed/i.test(xml);
    const contains = (id:string) => !rejected && r.ok && new RegExp('(?:>|=")\\s*'+id+'\\s*(?:<|")').test(xml);
    const reason = ['User not found','Invalid Security Key','Authentication failed','Invalid API Key',
      'Permission denied','Invalid Username','Access Denied','Invalid report type'].find(msg =>
        xml.toLowerCase().includes(msg.toLowerCase())) ?? (rejected ? 'other rejection' : null);
    const reference = xml.match(/(?:ref_?id|REFID)[^0-9]{1,10}(\d{5,14})/i)?.[1];
    const fields = [...new Set([...xml.matchAll(/<([a-z_]{1,30})\b/gi)].map(m=>m[1]))].slice(0,24);
    return Response.json({legacy,runtime,http:r.status,rejected,reason,reference,fields,
      merchantMatched:contains('1376550'),processorA:contains('8548094'),processorB:contains('8548095'),
      aliasA:contains('ccprocessora'),aliasB:contains('ccprocessorb')},{headers});
  } catch { return Response.json({error:'test_query_unavailable'},{status:503,headers}); }
}
