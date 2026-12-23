// Temporary acceptance operator. Signed commands bind an exact unpublished deploy
// and a digest of a single verified TEST sale. Removed once the check finishes.
import {verify} from 'node:crypto';
import {billingPreviewEnvironment, type NetlifyPreviewContext} from './_shared/environment.mts';
import {acceptanceOrigin} from './_shared/test-identity.mts';
import {hash, PaymentError} from '../functions/_shared/payment-domain.mjs';
import {inspectTestSale} from './_shared/test-reversal-transport.mts';

export const config = {path:'/api/payments/test-reversal-350'};
const project = 'https://nqijwrtgnivvkocwqkmh.supabase.co';
const headers = {'Cache-Control':'no-store','X-Robots-Tag':'noindex'};
const pins = ["ed2b8ac6e5d14092e3bc10e32321c774296201a5ace3f986fde70177d5ca23e3",
  "3b5067cee9b141b9651c8bbbeacdef84cc41017f4fc9ee5842020107e8dd15d1",
  "8e245b2c23fe9c415320f96c9365ec70ee5dc02a644b584802c5dffc36c5de77",
  "f9287327dd0a200149de201d63e73203d0796dac5a5a3bd72cb97acffa86a91f",
  "db0b0ef2c954051fe76a9b5a2e824164ede12e9407fe896636acc6093622193a",
  "62cae57e2aef9d0625b040701da63784bbaec11b73090e2425691a063d36ded5",
  "91e9e451933baf3488630f57b9f188f848b9f302a25af6b54077584a2d54a9bf"];
const publicKey = "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAMZgRrZlvgTHUcMjQYgVMTMB0b46HvYvkSzj1YpLi8XY=\n-----END PUBLIC KEY-----\n";
const until = Date.parse('2026-12-23T12:30:00Z');
const hidden = () => new Response(null, {status:404,headers});

export default async function run(req:Request,ctx:NetlifyPreviewContext) {
  if (req.url !== acceptanceOrigin+config.path || req.method !== 'POST' ||
      req.headers.get('origin') !== acceptanceOrigin || !ctx.deploy?.id || Date.now() >= until ||
      Number(req.headers.get('content-length')) > 1536) return hidden();
  let cmd,env;
  try {
    const raw = await req.text();
    if (raw.length>1536 || !verify(null,Buffer.from(raw),publicKey,
        Buffer.from(req.headers.get('x-proof')||'','base64url'))) return hidden();
    cmd = JSON.parse(raw);
    if (cmd.deploy !== ctx.deploy.id || !Number.isSafeInteger(cmd.time) ||
        Math.abs(Date.now()-cmd.time)>30000 || !pins.includes(hash(JSON.stringify(cmd.sale))) ||
        !['inspect'].includes(cmd.action)) return hidden();
    env = billingPreviewEnvironment(req,ctx,Netlify.env);
    if (env.get('RVA_PAYMENTS_ORIGIN')!==acceptanceOrigin || env.get('RVA_PAYMENTS_SUPABASE_URL')!==project ||
        env.get('RVA_PAYMENTS_MODE')!=='sandbox' || env.get('RVA_NMI_SANDBOX_MERCHANT_ID')!=='1376550') return hidden();
  } catch {return hidden();}
  const result:any = {deploy:ctx.deploy.id,action:cmd.action,cents:cmd.sale.amountCents,ok:false};
  try {
    const proof = await inspectTestSale(env, Netlify.env,cmd.sale);
    result.condition = proof.condition;
    result.operation = proof.operation;
    result.verifiedMerchant = true;
    result.receiptConfig = !!env.get('RESEND_API_KEY') && !!env.get('REVITALIZED_EMAIL_FROM');
    result.ok = true;
  } catch (err) {
    result.error = err instanceof PaymentError && /^[a-z0-9_]{1,64}$/.test(err.code) ? err.code : 'check_failed';
  }
  return Response.json({...result,at:new Date().toISOString()},{headers});
}
