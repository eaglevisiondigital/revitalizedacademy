// Temporary, fixed account read on the isolated alias. No user-controlled gateway inputs.
import {hash} from '../functions/_shared/payment-domain.mjs';
import {billingPreviewEnvironment,type NetlifyPreviewContext} from './_shared/environment.mts';
import {acceptanceOrigin,testIdentity} from './_shared/test-identity.mts';
export const config = {path:'/api/payments/billing-test-read'};
const headers = {'Cache-Control':'no-store','X-Robots-Tag':'noindex'};
export default async function requestRead(request:Request,context:NetlifyPreviewContext) {
  if (request.method!=='POST'||request.url!==acceptanceOrigin+config.path||request.body!==null||
      request.headers.get('origin')!==acceptanceOrigin||
      Date.now()>=Date.parse('2026-12-22T17:38:00Z')||
      hash(request.headers.get('x-check')||'')!=='13e7d3a038caee32ec3506473dc02ba5084cc49ae0ac1c101ec4b9437d764146') return new Response(null,{status:404,headers});
  const checks:object[]=[];
  const trace:number[]=[];const results={trace,deploy:context.deploy?.id,checks,verified:false,managedPayer:false};
  try {
    const env=billingPreviewEnvironment(request,context,Netlify.env);
    results.managedPayer=!!Netlify.env.get('RVA_BILLING_PREVIEW_350_PAYER_EMAIL');
    await testIdentity(env,Netlify.env,async(url,init)=>{
      if (url!=='https://secure.nmi.com/api/query.php'||init?.method!=='POST'||
          !(init.body instanceof URLSearchParams)) throw Error();
      const report=init.body.get('report_type');
      if (report!=='test_mode_status'&&report!=='profile') throw Error();
      const r=await fetch(url,init);
      const xml=await r.clone().text();
      const cur=(xml.match(/<currencies>[\s\S]*?<\/currencies>/g)??[]).slice(0,2).map(x=>({
        attributeNames:[...new Set([...x.matchAll(/ ([a-z_]+)=/ig)].map(m=>m[1]).filter(k=>/^(value|name|code|currency|id|symbol|description|abbreviation|currency_code|iso_code)$/i.test(k)))],
        textCAD:/>\s*CAD\s*</.test(x),textUSD:/>\s*USD\s*</.test(x),cadAttr:/="CAD"/.test(x),usdAttr:/="USD"/.test(x)}));
      checks.push({cur,nestedMerchant:(xml.match(/<merchant_id>/g)??[]).length,active:/<account_status>active<\/account_status>/i.test(xml),at:new Date().toISOString(),http:r.status,report,
        rejected:/<error(?:_|>)/i.test(xml),userNotFound:/user not found/i.test(xml),
        test:/<test_mode_enabled>\s*(?:yes|true|1|enabled)\s*<\/test_mode_enabled>/i.test(xml),
        companyMatches:/<company>Champion Life Giving TEST<\/company>/.test(xml),
        routeA:/\bccprocessora\b/.test(xml),routeB:/\bccprocessorb\b/.test(xml),
        modeLabels:[...new Set(xml.match(/<test_mode[a-z_]*>/gi)??[])].slice(0,5)
      });
      return r;
    },trace);
    results.verified=true;
  } catch { /* Fail closed without returning data from an error. */ }
  return Response.json(results,{headers});
}
