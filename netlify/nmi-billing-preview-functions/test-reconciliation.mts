// Temporary, closed-input TEST identity read-back. A check never accepts an
// arbitrary query, signature input, recipient, event, URL or payment object.
import {createHash, createHmac, randomUUID} from 'node:crypto';
import {SaxesParser} from 'saxes';
import {billingPreviewEnvironment, type NetlifyPreviewContext} from './_shared/environment.mts';
import scope from '../../config/nmi-billing-preview.json' with {type:'json'};

const origin = 'https://deploy-preview-350--revitalizedacademy.netlify.app';
const digest = (v:string) => createHash('sha256').update(v).digest('hex');
const headers = {'Cache-Control':'no-store','X-Robots-Tag':'noindex'};
const deny = () => new Response(null, {status:404,headers});
export const config = {path:'/api/payments/test-reconciliation'};
const known = ['8548094','8548095','ccprocessora','ccprocessorb'];
const flag = (s:string) => /^(true|1|enabled|active|yes|on)$/i.test(s) ? true :
  /^(false|0|disabled|inactive|no|off)$/i.test(s) ? false : null;
type Report = 'test_mode_status' | 'profile' | 'gateway_processors';

async function report(security_key:string, report_type:Report) {
  const body = new URLSearchParams({security_key,report_type});
  if (report_type === 'profile') body.set('processor_details','true');
  const r = await fetch('https://secure.nmi.com/api/query.php', {method:'POST', body,
    redirect:'error',signal:AbortSignal.timeout(6000)});
  const at = new Date().toISOString();
  const xml = await r.text();
  if (!r.ok || xml.length > 1048576) throw Error('unavailable');
  const tags:string[] = [], modes:string[] = [], companies:string[] = [], merchants:string[] = [];
  const rows:{ids:string[],currencies:Set<string>}[] = [];
  const names = new Set<string>();
  let text = '', rejected = false, root = false;
  const parser = new SaxesParser();
  parser.on('doctype',()=>{throw Error('invalid');});
  parser.on('opentag',({name,attributes})=>{
    text = '';
    tags.push(name);
    if (tags.length === 1) root = name === 'nm_response';
    if (/^error($|_)/.test(name)) rejected = true;
    const path = tags.slice(1).join('/');
    if (report_type==='test_mode_status' && /^[a-z_]{1,40}$/.test(name)) names.add(name);
    if (path==='gateway_processor' || path==='processors/processor') {
      const ids = Object.entries(attributes).filter(([k]) => k==='id'||k==='processor_id').map(([,v]) => String(v).trim());
      rows.push({ids,currencies:new Set()});
    }
    if (path==='merchant' && attributes.id) merchants.push(String(attributes.id).trim());
    if (/^processors\/processor\/currencies\//.test(path)) {
      for (const value of [name,...Object.values(attributes)]) {
        if (/^(CAD|USD)$/i.test(String(value))) rows.at(-1)?.currencies.add(String(value).toUpperCase());
      }
    }
  });
  parser.on('text',v=>{text+=v;});
  parser.on('cdata',v=>{text+=v;});
  parser.on('closetag',()=>{
    const path = tags.slice(1).join('/');
    const v = text.trim();
    if (/^(account_details\/)?(test_mode_status|test_mode_enabled|test_mode|is_test_mode|test_mode_active|testmode|testmode_status)(\/(status|enabled|active))?$/.test(path) && v) modes.push(v);
    if (path==='merchant/company') companies.push(v);
    if (/^(merchant_id|merchant\/id|merchant\/merchant_id|account_details\/merchant_id)$/.test(path)) merchants.push(v);
    if (/^(processors\/processor|gateway_processor)\/(processor_id|id)$/.test(path) && v) rows.at(-1)?.ids.push(v);
    if (/^processors\/processor\/currencies(\/|$)/.test(path)) {
      for (const c of v.toUpperCase().split(/[^A-Z]+/)) if (['CAD','USD'].includes(c)) rows.at(-1)?.currencies.add(c);
    }
    text=''; tags.pop();
  });
  parser.write(xml).close();
  if (!root || rejected) return {at,http:r.status,rejected:true,mode:null};
  const mode = modes.length===1 ? flag(modes[0]) : null;
  const modeRead = report_type==='test_mode_status';
  return {at,http:r.status,rejected:false,mode,
    modeTags:modeRead ? Array.from(names).slice(0,12) : undefined,
    companyMatches:companies.length===1 ? companies[0]==='Champion Life Giving TEST' : null,
    merchantMatches:merchants.length===1 ? merchants[0]==='1376550' : null,
    processorCount:rows.length, processors:rows.slice(0,8).map(row=>({
      expected:known.filter(id=>row.ids.includes(id)), otherIds:row.ids.filter(id=>!known.includes(id)).length,
      cad:row.currencies.has('CAD'),usd:row.currencies.has('USD'),
    })), priorReportIdentical:report_type==='gateway_processors' ?
      digest(xml)==='0205ce3b89d5707ab4cf79bca2c976401218a0e7a8907a77847455e7eae8a05c' : undefined};
}

async function receiver(signing:string) {
  // A reserved, unrecognized event has no transaction fields and is discarded
  // after signature verification, before RPC or receipt handling.
  const body = '{"event_type":"rva.preview.health"}';
  const nonce = randomUUID();
  const mac = createHmac('sha256',signing).update(nonce+'.'+body).digest('hex');
  const r = await fetch(origin+'/api/payments/nmi-webhook',{method:'POST',redirect:'error',
    signal:AbortSignal.timeout(6500),body,headers:{'Content-Type':'application/json','Webhook-Signature':'t='+nonce+',s='+mac}});
  const id = r.headers.get('x-nf-request-id') ?? '';
  return {at:new Date().toISOString(),http:r.status,accepted:(await r.text())==='{"received":true}',
    noStore:r.headers.get('cache-control')?.includes('no-store'),id:/^[A-Za-z0-9-]{12,65}$/.test(id)?id:null};
}

export default async function(request:Request, context:NetlifyPreviewContext) {
  if (request.method!=='POST' || request.url!==origin+config.path || request.body!==null ||
      request.headers.get('origin')!==origin || Date.now()>=Date.parse('2026-12-21T14:29:56+00:00') ||
      digest(request.headers.get('x-check') ?? '')!=='8abec7de24220216ffc2e4fb30a5e12bbfe81ef7d504667aa2bf8481e8276e14') return deny();
  try {
    const env = billingPreviewEnvironment(request,context,Netlify.env);
    const api = env.get('RVA_NMI_SANDBOX_API_KEY'), signature = env.get('RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY');
    if (!api || !signature || env.get('RVA_PAYMENTS_MODE')!=='sandbox' ||
        env.get('RVA_NMI_SANDBOX_MERCHANT_ID')!=='1376550' ||
        digest(env.get('RVA_NMI_SANDBOX_TOKENIZATION_KEY') ?? '')!==scope.acceptance.testFieldsKeySha256) return deny();
    const flags = ['APPROVED','MERCHANT_ID','API_KEY','TOKENIZATION_KEY','WEBHOOK_SIGNING_KEY','CAD_PROCESSOR_ID'];
    const legacy = flags.map(k=>!!Netlify.env.get('RVA_BILLING_NMI_SANDBOX_'+k)?.trim());
    const runtime = flags.map((k,i)=>i ? !!env.get('RVA_NMI_SANDBOX_'+k)?.trim() : legacy[0]);
    const equal = ['MERCHANT_ID','API_KEY','TOKENIZATION_KEY'].map(k=>
      Netlify.env.get('RVA_BILLING_NMI_SANDBOX_'+k)?.trim()===env.get('RVA_NMI_SANDBOX_'+k));
    const result:Record<string,unknown> = {legacy,runtime,equal};
    const check = async (type:Report) => {
      try { return await report(api,type); } catch { return {unavailable:true,mode:null}; }
    };
    const status = await check('test_mode_status');
    result.status = status;
    if (status.mode===true) {
      const profile = await check('profile');
      result.profile = profile;
      if (profile.mode===true && 'companyMatches' in profile && profile.companyMatches===true && profile.merchantMatches!==false) {
        result.visible = await check('gateway_processors');
      }
    }
    try { result.receiver = await receiver(signature); } catch { result.receiver = {unavailable:true}; }
    return Response.json(result,{headers});
  } catch { return deny(); }
}
