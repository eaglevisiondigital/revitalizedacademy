// Short-lived, signed #350 browser test. Two existing synthetic QA accounts.
// Only the pinned runner can decrypt a challenge. No redirect or user input.
import {publicEncrypt,verify} from 'node:crypto';
import {billingPreviewEnvironment,type NetlifyPreviewContext} from './_shared/environment.mts';
import {acceptanceOrigin} from './_shared/test-identity.mts';
import {inspectTestSale,inspectTestReversal} from './_shared/test-reversal-transport.mts';
import {hash} from '../functions/_shared/payment-domain.mjs';
export const config={path:'/api/payments/proof-member-350'};
const project='https://nqijwrtgnivvkocwqkmh.supabase.co';
const until=Date.parse('2026-12-23T12:06:47Z');
const operator="-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEA9C0aVatr4xvWbsT30wAXMBJ8yrExZs813Cps4KrOV/o=\n-----END PUBLIC KEY-----\n";
const runner="-----BEGIN PUBLIC KEY-----\nMIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEArDNcsUl0aY/jQjxOG3CO\nEjsm8hNEzb5c8fRmsPOKPvk1aY/D1YBRedOjtP0VKIU1huLO3KRJVUHZxZVeNiTE\nYmeB+GvaEPU7fX2n5eQJg7EXk9nfO6jpC7RLUB3R87KqrNUO9icsfDn6iNqRsVNn\nxs27bFg4/5jKqtsjfw6tC9goI4ooxM0JcjUk26AiWcbCKlQHKbvwLenaCfHAXKM3\nFlwZvgVN3a6wYg3cS80WHWfbcUfdHVun2cwVhxFI5xW/BGorBO+mg0HS3y494iL0\nJmNP3NpWKdGKoAUMTehHtZ5sbKvC87o+WpJ34kq3tUt1f0J8ybWfgjnAR6hysyBC\nmp029jDe3eYX3CSzoUfdZDC9ll3/1MuZVy4UmiHf8uf6Eb2VBpRVC1trgjE0HzOx\n7mSjI2yfx9anR+DalXnL3+lA6uBcGWPE3ahsK4t5LMcvL4O8lHYF4ZrXciakcZb1\nFUlwc+hWJJZzFre0CQh4uXb0FM0DF/13IW3JeTRmacpRAgMBAAE=\n-----END PUBLIC KEY-----\n";
const headers={'cache-control':'no-store','X-Robots-Tag':'noindex'};
const missing=()=>new Response(null,{status:404,headers});
const fixtures=[
 {name:'monthly',user:'ad549859-ed0d-4eb2-98de-56abb4851423',contact:'e5672155-df21-4df1-adec-4bfd334d0d1e'},
 {name:'prepaid',user:'a21515e3-d629-45cf-b1f5-406daac83c24',contact:'93d1fb07-88ea-451a-bd87-0a41ec3b01e3'}
];
const pins=["ed2b8ac6e5d14092e3bc10e32321c774296201a5ace3f986fde70177d5ca23e3", "3b5067cee9b141b9651c8bbbeacdef84cc41017f4fc9ee5842020107e8dd15d1", "8e245b2c23fe9c415320f96c9365ec70ee5dc02a644b584802c5dffc36c5de77", "f9287327dd0a200149de201d63e73203d0796dac5a5a3bd72cb97acffa86a91f", "db0b0ef2c954051fe76a9b5a2e824164ede12e9407fe896636acc6093622193a", "62cae57e2aef9d0625b040701da63784bbaec11b73090e2425691a063d36ded5", "91e9e451933baf3488630f57b9f188f848b9f302a25af6b54077584a2d54a9bf"];
export default async function run(req:Request,ctx:NetlifyPreviewContext) {
 if(req.url!==acceptanceOrigin+config.path||req.method!=='POST'||Date.now()>=until||
    req.headers.get('origin')!==acceptanceOrigin||!ctx.deploy?.id||Number(req.headers.get('content-length'))>1000) return missing();
 try {
  const raw=await req.text();
  if(raw.length>1000||!verify(null,Buffer.from(raw),operator,Buffer.from(req.headers.get('x-proof')||'','base64url')))return missing();
  const cmd=JSON.parse(raw),deploy=ctx.deploy.id;
  if(cmd.deploy!==deploy||!Number.isSafeInteger(cmd.time)||Math.abs(Date.now()-cmd.time)>30000)return missing();
  const env=billingPreviewEnvironment(req,ctx,Netlify.env);
  if(env.get('RVA_PAYMENTS_SUPABASE_URL')!==project||env.get('RVA_PAYMENTS_ORIGIN')!==acceptanceOrigin||
     env.get('RVA_PAYMENTS_MODE')!=='sandbox'||env.get('RVA_NMI_SANDBOX_MERCHANT_ID')!=='1376550')return missing();
  if(cmd.action==='inspect'){
    const index=pins.indexOf(hash(JSON.stringify(cmd.sale)));
    if(index<0)return missing();
    const {condition}=index===0
      ? await inspectTestReversal(env,Netlify.env,{...cmd.sale,operation:'void',reversalTransactionId:cmd.sale.transactionId})
      : await inspectTestSale(env,Netlify.env,cmd.sale);
    return Response.json({deploy,condition,cents:cmd.sale.amountCents,at:new Date().toISOString()},{headers});
  }
  const f=fixtures.find(i=>i.name===cmd.action);
  const key=env.get('RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY');
  if(!f||!key||Object.keys(cmd).sort().join()!=='action,deploy,time')return missing();
  const email='rva-350-'+f.name+'-'+f.contact+'@example.invalid';
  async function auth(path:string,body?:object) {
   const res=await fetch(project+'/auth/v1/admin/'+path,{method:body?'POST':'GET',redirect:'error',
     credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(5500),
     headers:{apikey:key!,'content-type':'application/json',...(key!.startsWith('eyJ')?{Authorization:'Bearer '+key}:{})},
     ...(body&&{body:JSON.stringify(body)})});
   if(!res.ok)throw Error();
   return res.json();
  }
  const u=await auth('users/'+f.user);
  if(u.id!==f.user||u.email!==email||!u.email_confirmed_at||u.is_anonymous||u.banned_until||u.deleted_at||
     u.phone||u.factors?.length||u.app_metadata?.qa_ca350!==f.contact||u.app_metadata?.qa_pair_350)return missing();
  const grant=await auth('generate_link',{type:'magiclink',email});
  if(grant.id!==f.user||grant.email!==email||grant.verification_type!=='magiclink'||!grant.hashed_token)return missing();
  const sealed=publicEncrypt({key:runner,oaepHash:'sha256'},Buffer.from(grant.hashed_token)).toString('base64');
  return Response.json({deploy,sealed},{headers});
 } catch {return missing();}
}
