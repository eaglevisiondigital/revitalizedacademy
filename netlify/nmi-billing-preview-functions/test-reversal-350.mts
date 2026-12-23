import {verify} from 'node:crypto';
import {billingPreviewEnvironment, type NetlifyPreviewContext} from './_shared/environment.mts';
import {acceptanceOrigin} from './_shared/test-identity.mts';
import {verifiedPaymentActor} from '../functions/_shared/payment-rpc.mjs';
import {hash, PaymentError} from '../functions/_shared/payment-domain.mjs';
import {inspectTestReversal, inspectTestSale} from './_shared/test-reversal-transport.mts';

import {managedRefundReceipt, requireSmallest, testReversal} from './_shared/test-reversal.mts';

const contact='b3d714f1-99b2-430d-aa8c-6399449e6360';
const actor='0b635a3e-f4c1-43fb-873b-c2d38fed3526';
export const config = {path:'/api/payments/test-reversal-350'};
const project = 'https://nqijwrtgnivvkocwqkmh.supabase.co';
const headers = {'Cache-Control':'no-store','X-Robots-Tag':'noindex'};
// Pinned SHA-256 over the complete synthetic sale snapshot, including the
// original transaction, order, subscription, currency-specific cents and attempt.
// A signed inspection can read the seven originals. No payment key or customer
// identifier is accepted as authorization. Rotate the public verification key
// and its expiry only for a separately scoped run.
const pins = ["ed2b8ac6e5d14092e3bc10e32321c774296201a5ace3f986fde70177d5ca23e3",
  "3b5067cee9b141b9651c8bbbeacdef84cc41017f4fc9ee5842020107e8dd15d1",
  "8e245b2c23fe9c415320f96c9365ec70ee5dc02a644b584802c5dffc36c5de77",
  "f9287327dd0a200149de201d63e73203d0796dac5a5a3bd72cb97acffa86a91f",
  "db0b0ef2c954051fe76a9b5a2e824164ede12e9407fe896636acc6093622193a",
  "62cae57e2aef9d0625b040701da63784bbaec11b73090e2425691a063d36ded5",
  "91e9e451933baf3488630f57b9f188f848b9f302a25af6b54077584a2d54a9bf"];
const publicKey = "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAMZgRrZlvgTHUcMjQYgVMTMB0b46HvYvkSzj1YpLi8XY=\n-----END PUBLIC KEY-----\n";
// A separate verification key grants no session, transaction or mail access.
// It only permits settlement reads of the six pinned synthetic managed sales.
const queryKey = "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEA9L2wxSbcfREN4O1ncsbedBug+knzLwk94Z1YGyARt6M=\n-----END PUBLIC KEY-----\n";
const until = Date.parse('2026-12-23T12:30:00Z');
const hidden = () => new Response(null, {status:404,headers});

export default async function run(req:Request,ctx:NetlifyPreviewContext) {
  if (req.url !== acceptanceOrigin+config.path || req.method !== 'POST' ||
      req.headers.get('origin') !== acceptanceOrigin || !ctx.deploy?.id ||
      Number(req.headers.get('content-length')) > 2400) return hidden();
  let cmd,env;
  try {
    const raw = await req.text();
    if (raw.length>2400) return hidden();
    cmd = JSON.parse(raw);
    const read = cmd.action==='settlement';
    if ((!read && Date.now()>=until) || !verify(null,Buffer.from(raw),read ? queryKey : publicKey,
        Buffer.from(req.headers.get('x-proof')||'','base64url'))) return hidden();
    if (cmd.deploy !== ctx.deploy.id || !Number.isSafeInteger(cmd.time) ||
        Math.abs(Date.now()-cmd.time)>30000 || !pins.includes(hash(JSON.stringify(cmd.sale))) ||
        !['settlement','inspect','preflight','execute','check','receipt'].includes(cmd.action)) return hidden();
    env = billingPreviewEnvironment(req,ctx,Netlify.env);
    if (env.get('RVA_PAYMENTS_ORIGIN')!==acceptanceOrigin || env.get('RVA_PAYMENTS_SUPABASE_URL')!==project ||
        env.get('RVA_PAYMENTS_MODE')!=='sandbox' || env.get('RVA_NMI_SANDBOX_MERCHANT_ID')!=='1376550') return hidden();
  } catch {return hidden();}
  const result = {deploy:ctx.deploy.id,action:cmd.action,
    ...(['settlement','inspect'].includes(cmd.action) ? {cents:cmd.sale.amountCents} :
      {cents:1,originalCents:cmd.sale.amountCents,currency:'CAD'})};
  const done = (data:object) => Response.json({...result,...data,at:new Date().toISOString()},{headers});
  try {
    if (cmd.action==='settlement') {
      if (pins.indexOf(hash(JSON.stringify(cmd.sale)))<1 || !cmd.sale.subscriptionId ||
          Object.keys(cmd).sort().join()!=='action,deploy,sale,time') return hidden();
      const proof=await inspectTestSale(env,Netlify.env,cmd.sale);
      return done({ok:true,condition:proof.condition,settleAction:proof.settleAction});
    }
    if (cmd.action==='inspect') {
      const proof = await inspectTestSale(env, Netlify.env, cmd.sale);
      const suffixes=['APPROVED','MERCHANT_ID','API_KEY','TOKENIZATION_KEY','WEBHOOK_SIGNING_KEY','CAD_PROCESSOR_ID'];
      const legacy=suffixes.map(s=>!!Netlify.env.get('RVA_BILLING_NMI_SANDBOX_'+s));
      const bindings=suffixes.map((s,i)=>i ? !!env.get('RVA_NMI_SANDBOX_'+s) : legacy[0]);
      return done({ok:true, condition:proof.condition,operation:proof.operation,verifiedMerchant:true,
        legacy,bindings,receiptConfig:!!env.get('RESEND_API_KEY') && !!env.get('REVITALIZED_EMAIL_FROM')});
    }
    const index=pins.indexOf(hash(JSON.stringify(cmd.sale)));
    // No full refund or replay of the one-off void. Require an explicit
    // one-cent authorization even on commands signed by the write key.
    if (index<1 || !cmd.sale.subscriptionId || cmd.operation!=='refund' ||
        cmd.amountCents!==1 || cmd.currency!=='CAD' || cmd.evidence!==undefined) return hidden();
    if (cmd.action==='check') {
      const query=await inspectTestReversal(env,Netlify.env,{...cmd.sale,operation:cmd.operation,
        reversalTransactionId:cmd.reversalTransactionId});
      return done({ok:true,...query});
    }
    // The void and its notice have already completed. No additional void,
    // re-send, or new session can be initiated via the acceptance endpoint.
    if (!req.headers.get('authorization')) return hidden();
    const staff=await verifiedPaymentActor(env,req,env.transport,true);
    if (staff.actor_id!==actor) return hidden();
    if (cmd.action==='receipt') {
      const notice=await managedRefundReceipt(env,Netlify.env,cmd.sale,contact,actor);
      return done({ok:notice.accepted,...notice});
    }
    if (cmd.action==='execute') {
      await requireSmallest(env,Netlify.env,cmd.sale,cmd.sales,pins.slice(1));
      if (Date.now()>=until || Math.abs(Date.now()-cmd.time)>30000) return hidden();
    }
    const outcome=await testReversal(env,Netlify.env,req,cmd.sale,cmd.operation,contact,actor,cmd.action==='execute');
    return done({ok:true,...outcome});
  } catch (err) {
    const error=err instanceof PaymentError && /^[a-z0-9_]{1,64}$/.test(err.code) ? err.code : 'check_failed';
    return done({ok:false,error});
  }
}
