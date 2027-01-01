import {createClient} from 'npm:@supabase/supabase-js@2.57.4';
import {createAffiliateVitalityHandler, vitalityRpc} from './affiliate-referral.ts';
import {affiliateVitalityEnvironment} from './affiliate-preview.ts';
import {sendResumeMail} from './mail.ts';
import {assertSyntheticRecipient} from '../_shared/environment.ts';
function admin(){
 const env = affiliateVitalityEnvironment();
 const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default;
 if(!key)throw Error('Configuration');
 const previewFetch: typeof fetch = (input,init) => {
  const target = new URL(input instanceof Request ? input.url : input.toString());
  if(target.origin!==env.supabaseUrl)throw Error('Preview database binding unavailable');
  return fetch(input,{...init,redirect:'error'});
 };
 return createClient(env.supabaseUrl,key,{
  auth:{persistSession:false,autoRefreshToken:false},...(env.preview?{global:{fetch:previewFetch}}:{})
 });
}

async function postForm(form: string, timeout: number) {
 const env = affiliateVitalityEnvironment();
 if (env.preview) assertSyntheticRecipient(new URLSearchParams(form).get('email') || '');
 return await fetch(env.appOrigin+'/',{
  method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:form,
  redirect:env.preview?'error':'follow',signal:AbortSignal.timeout(timeout)
 });
}

const referralsEnabled = Deno.env.get('RVA_AFFILIATE_REFERRALS_ENABLED') === 'true';
const handle = createAffiliateVitalityHandler({
 rpc:async(action,hash,next,payload)=>{
  const {name,args}=vitalityRpc(referralsEnabled,action,hash,next,payload);
  const {data,error}=await admin().rpc(name,args);
  if(error)throw {code:error.code};
  return data;
 },
 mail:async(recipient,url,key)=>{
  assertSyntheticRecipient(recipient);
  const {preview}=affiliateVitalityEnvironment();
  const apiKey=Deno.env.get(preview?'RVA_AFFILIATE_PREVIEW_RESEND_API_KEY':'RESEND_API_KEY');
  const previewSender=preview?Deno.env.get('RVA_AFFILIATE_PREVIEW_MAIL_FROM'):undefined;
  if(!apiKey||(preview&&!previewSender))return {state:'failed'};
  const body=JSON.stringify({
   from:previewSender||Deno.env.get('REVITALIZED_EMAIL_FROM')||'ReVitalized Academy <noreply@auth.revitalizedacademy.com>',to:[recipient],subject:'Continue Your Vitality Assessment',
   text:`ReVitalized Academy\n\nContinue your free Vitality Assessment securely:\n${url}\n\nUse this most recent email. Older links are no longer valid after a replacement is sent. This private link can be opened once and expires after 30 days. Successful saves extend your session’s 30-day inactivity window. Do not forward this email. If you did not request it, you can ignore it.`,
   html:`<!doctype html><html lang="en"><body style="font-family:Arial,sans-serif;color:#17382b"><main style="max-width:560px;margin:auto;padding:24px"><h1>ReVitalized Academy</h1><h2>Continue Your Vitality Assessment</h2><p>Your private link opens your saved assessment directly. No member account is required.</p><p><a href="${url}" style="display:inline-block;background:#17382b;color:white;padding:16px 24px;border-radius:8px">Continue Your Vitality Assessment</a></p><p>Use the most recent email. Older links are no longer valid after a replacement is sent.</p><p>This link can be opened once and expires after 30 days. Successful saves extend your session’s 30-day inactivity window.</p><p>Keep this link private. If you did not request it, you can ignore this email.</p></main></body></html>`
  });
  return await sendResumeMail(apiKey,key,body,preview?(input,init)=>fetch(input,{...init,redirect:'error'}):fetch);
 },
 lead:async(identity)=>{
  // Netlify emits the existing staff notification once from this durable start claim.
  // It has no idempotency API: never automatically retry an uncertain POST.
  const params=new URLSearchParams({'form-name':'vitality-lead',lead_source:'Free Vitality Assessment',assessment_status:'Lead captured - assessment not yet completed',...identity});
  try{const response=await postForm(params.toString(),15000);return {state:response.ok?'accepted':response.status>=500?'uncertain':'failed',provider_status:response.status};}
  catch{return {state:'uncertain'};}
 },
 final:async(form)=>{const response=await postForm(form,20000);if(!response.ok)throw Error('Final delivery unavailable');}
},{enabled:referralsEnabled,secret:Deno.env.get('RVA_AFFILIATE_FORM_PROXY_SECRET')});

Deno.serve(request=>{
 try{affiliateVitalityEnvironment();}
 catch{return new Response(JSON.stringify({error:'Environment configuration unavailable; connections disabled'}),{status:503,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});}
 return handle(request);
});
