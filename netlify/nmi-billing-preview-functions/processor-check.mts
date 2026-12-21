// Temporary #350-only TEST environment check. Fixed processor metadata query only.
import {SaxesParser} from 'saxes';
import {createHash} from 'node:crypto';
import {billingPreviewEnvironment, type NetlifyPreviewContext} from './_shared/environment.mts';
import scope from '../../config/nmi-billing-preview.json' with {type:'json'};

const origin = 'https://deploy-preview-350--revitalizedacademy.netlify.app';
const headers = {'cache-control':'no-store','x-robots-tag':'noindex'};
const deny = () => new Response(null, {status:404,headers});
export const config = {path: '/api/payments/processor-check'};
export default async function(request: Request, context: NetlifyPreviewContext) {
  if (request.url !== origin + config.path || request.method !== 'POST' ||
      request.headers.get('origin') !== origin || request.body !== null ||
      Date.now() >= Date.parse('2026-12-21T13:35:43Z') ||
      createHash('sha256').update(request.headers.get('x-check') ?? '').digest('hex') !==
        'f718c10692b0da2effc78d3eb5ecb1fd52b53b143eea9b8df1a87bd7a94b6608') return deny();
  try {
    const env = billingPreviewEnvironment(request,context,Netlify.env);
    const security_key = env.get('RVA_NMI_SANDBOX_API_KEY');
    if (!security_key || env.get('RVA_PAYMENTS_MODE') !== 'sandbox') return deny();
    const key = env.get('RVA_NMI_SANDBOX_TOKENIZATION_KEY');
    if (!key || env.get('RVA_NMI_SANDBOX_MERCHANT_ID') !== '1376550' ||
        createHash('sha256').update(key).digest('hex') !== scope.acceptance.testFieldsKeySha256) return deny();
    const flags = ['APPROVED','MERCHANT_ID','API_KEY','TOKENIZATION_KEY','WEBHOOK_SIGNING_KEY','CAD_PROCESSOR_ID'];
    const legacy = flags.map(name => !!Netlify.env.get('RVA_BILLING_NMI_SANDBOX_' + name)?.trim());
    const runtime = flags.map((name,i) => i ? !!env.get('RVA_NMI_SANDBOX_' + name)?.trim() : legacy[0]);
    const r = await fetch('https://secure.nmi.com/api/query.php',{redirect:'error',
      method:'POST', body:new URLSearchParams({security_key, report_type:'gateway_processors'}),
      signal:AbortSignal.timeout(8000),
    });
    const xml = await r.text();
    const responseHash = createHash('sha256').update(xml).digest('hex');
    const rejected = /error_response|<error\b|<error_message>|user not found|invalid security key|authentication failed/i.test(xml);
    const contains = (id:string) => !rejected && r.ok && new RegExp('(?:>|=")\\s*'+id+'\\s*(?:<|")').test(xml);
    const rows: {ids:string[],test:boolean}[] = [];
    const parser=new SaxesParser();
    let row:typeof rows[number]|undefined;
    let tag='', value='';
    parser.on('doctype',()=>{throw Error('Unexpected document');});
    parser.on('opentag',({name,attributes})=>{
      tag=name;value='';
      if (name==='gateway_processor') {
        row={ids:Object.entries(attributes).filter(([k])=>['id','processor_id'].includes(k)).map(([,v])=>String(v)),test:false};
        rows.push(row);
      }
    });
    parser.on('text',t=>{value+=t;});
    parser.on('cdata',t=>{value+=t;});
    parser.on('closetag',({name})=>{
      if (tag===name && row) {
        if (name==='processor_id') row.ids.push(value.trim());
        if (['platform','description'].includes(name) && /\btest\b/i.test(value)) row.test=true;
      }
      if(name==='gateway_processor') row=undefined;
    });
    parser.write(xml).close();
    const processors = rows.map(row=>({
      testLabel:row.test,
      idMatches:row.ids.filter(id=>['8548094','8548095','ccprocessora','ccprocessorb'].includes(id.toLowerCase())),
      otherIds:row.ids.filter(id=>!['8548094','8548095','ccprocessora','ccprocessorb'].includes(id.toLowerCase())).length,
    }));
    const reason = ['User not found','Invalid Security Key','Authentication failed','Invalid API Key',
      'Permission denied','Invalid Username','Access Denied','Invalid report type'].find(msg =>
        xml.toLowerCase().includes(msg.toLowerCase())) ?? (rejected ? 'other rejection' : null);
    const reference = xml.match(/(?:ref_?id|REFID)[^0-9]{1,10}(\d{5,14})/i)?.[1];
    const fields = [...new Set([...xml.matchAll(/<([a-z_]{1,30})\b/gi)].map(m=>m[1]))].slice(0,24);
    return Response.json({legacy,runtime,processors,responseHash,http:r.status,rejected,reason,reference,fields,
      merchantMatched:contains('1376550'),processorA:contains('8548094'),processorB:contains('8548095'),
      aliasA:contains('ccprocessora'),aliasB:contains('ccprocessorb')},{headers});
  } catch { return Response.json({error:'test_query_unavailable'},{status:503,headers}); }
}
