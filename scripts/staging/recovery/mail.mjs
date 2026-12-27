import crypto from 'node:crypto';
import {billingMail} from '../../../netlify/functions/_shared/billing-mail.mjs';

export const alias = 'https://deploy-preview-456--revitalizedacademy.netlify.app';
const login = alias + '/member/billing/';
const mailboxDigest = '369b727e15aa10e94fa4dc082f5b37b9f783b0e905b40074690d5189fd9f6b00';
const senderDigest = '3010f4a741500abb47de035f0744579b970a43fc7c5d6e88aa16d31fa35f1154';
const title = {
  failure:'Monthly payment failed',past_due:'Payment failed and membership is past due',
  resend:'Update your membership card',expiry:'Your membership card expires soon',
};
function requireValid(ok) { if (!ok) throw Error('Invalid TEST delivery'); }
function date(value) {
  requireValid(typeof value==='string' && Number.isFinite(Date.parse(value)));
  return new Date(value).toUTCString();
}

export function letter(job) {
  requireValid(job?.recipient==='test_inbox' && job.amount_cents===9900);
  if(job.kind==='success') {
    const receipt=billingMail({mode:'sandbox',kind:'renewal',currency:'CAD',cents:9900});
    // Keep the shared receipt styling without a production image request.
    const detail='Invoice due '+date(job.due_at)+'.';
    const html=receipt.html.replace(/<img [^>]*>/,'<strong>ReVitalized Academy</strong>')
      .replace('We received your renewal payment.', 'We received your renewal payment. '+detail);
    requireValid(html.includes(detail)&&!/(?:src|href)\s*=/i.test(html));
    return {subject:receipt.subject,html,
      text:[receipt.subject,'Payment received CA$99.00 CAD',detail,'No live funds were collected.'].join('\n\n')};
  }
  requireValid(Object.hasOwn(title,job.kind));
  const lines=[];
  if(job.kind==='expiry') {
    requireValid(/^20\d\d-(0[1-9]|1[0-2])$/.test(job.card?.expiry));
    lines.push('Your saved card expires in '+job.card.expiry+'. Update it before the next CA$99.00 monthly payment.');
  } else {
    lines.push('Your CA$99.00 CAD monthly payment due '+date(job.due_at)+' failed.');
    if(job.kind==='past_due') lines.push('Paid access is paused. Update your card and pay the outstanding balance to restore access.');
    else if(job.next_retry_at) lines.push('Your next scheduled attempt is '+date(job.next_retry_at)+'.');
    else lines.push('Please check the outstanding balance in your billing page.');
  }
  lines.push('Sign in to update your card securely. Never send card details by email.');
  const heading=title[job.kind];
  const subject='TEST · '+heading+' · ReVitalized Academy';
  const text=['ReVitalized Academy · TEST',heading,...lines,login,'No live funds moved.'].join('\n\n');
  // The CTA is a fixed sign-in location. There is no credential, email, member ID or redirect parameter.
  const html='<!doctype html><html lang="en-CA"><body style="margin:0;background:#FCF5EE;padding:24px;color:#182920;font:16px/1.5 Arial,sans-serif">'+
    '<div style="max-width:540px;margin:auto;border:1px solid #E4DCD2;border-radius:14px;background:white;text-align:center;overflow:hidden">'+
    '<h2 style="color:#154734;font:26px Georgia,serif">ReVitalized Academy</h2>'+
    '<div style="background:#154734;color:white;border-top:3px solid #B18845;padding:24px"><b>TEST</b>'+
    '<h1 style="font:30px/1.2 Georgia,serif;margin:10px 0">'+heading+'</h1></div><div style="padding:25px">'+
    lines.map(x=>'<p>'+x+'</p>').join('')+
    '<a href="'+login+'" style="display:inline-block;border-radius:7px;background:#154734;color:white;padding:13px 22px;text-decoration:none;font-weight:bold">Sign in to update card</a>'+
    '<p style="color:#42564B;font-size:14px">TEST only. No live funds moved.</p></div></div></body></html>';
  return {subject,html,text};
}
function destination(env) {
  requireValid(env.get('CONTEXT')==='deploy-preview' && env.get('RVA_PAYMENTS_MODE')==='sandbox' &&
    env.get('RVA_BILLING_PREVIEW_SUPABASE_URL')==='https://nqijwrtgnivvkocwqkmh.supabase.co' &&
    env.get('RVA_PAYMENTS_PREVIEW_ORIGINS')?.split(',').map(x=>x.trim()).includes(alias));
  const to=env.get('RVA_BILLING_PREVIEW_RECIPIENTS');
  const from=env.get('RVA_BILLING_PREVIEW_RESEND_FROM');
  // Pin the complete setting. A list containing one approved address is insufficient.
  requireValid(typeof to==='string' && crypto.hash('sha256',to)===mailboxDigest &&
    typeof from==='string' && crypto.hash('sha256',from)===senderDigest);
  const key=env.get('RVA_BILLING_PREVIEW_RESEND_API_KEY');
  requireValid(typeof key==='string' && key.length>0 && !/\s/.test(key));
  return {from,key,to};
}

// Readiness neither releases a job nor exposes the transport binding.
export function mailbox(env) {
  destination(env);
  return true;
}

const isId=value=>typeof value==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const scopeIds=['exercise_id','invoice_id','attempt_id','job_id'];
const kinds=['failure','past_due','resend','success'];

// Explicit G1 only. Both checks are server-side and must cover the same
// single-use job. Expiry reminders remain renderable but cannot be released.
export async function sendApproved(rpc,env,transport,grant,authorize) {
  requireValid(typeof authorize==='function' && typeof transport==='function' && typeof rpc==='function');
  const scope=Object.freeze({...grant});
  requireValid(Object.keys(scope).length===5 && scopeIds.every(k=>isId(scope[k])) && kinds.includes(scope.kind));
  requireValid(await authorize('mail_claim',scope)===true);
  const binding=destination(env);
  const job=await rpc('mail_claim',null,scope);
  requireValid(job?.status==='sending' && job.id===scope.job_id && job.exercise_id===scope.exercise_id &&
    job.invoice_id===scope.invoice_id && job.attempt_id===scope.attempt_id && job.kind===scope.kind &&
    job.currency==='CAD' && (job.kind==='success' ? isId(job.receipt_id) : job.receipt_id==null));
  const message=letter(job);
  const id=scope.job_id;
  // The claim can outlive a revocation, expiry, superseding payment or
  // configuration change. Hold the claimed record on any uncertainty.
  requireValid(await authorize('mail_send',scope)===true);
  const {from,key,to}=destination(env);
  requireValid(key===binding.key && from===binding.from && to===binding.to);
  let result={id,status:'unknown'};
  try {
    const r=await transport('https://api.resend.com/emails',{
      method:'POST',redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(7000),
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+key,'Idempotency-Key':'rva-recovery456-'+id},
      body:JSON.stringify({from,to:[to],...message})
    });
    if(r.ok && !r.redirected) {
      const v=await r.json();
      if(!v.error && typeof v.id==='string' && /^[a-zA-Z0-9_-]{8,100}$/.test(v.id))
        result={id,status:'sent',message_id:v.id};
    } else if(!r.redirected && [400,401,403,422].includes(r.status)) result.status='failed';
  } catch { /* A network error is not proof of non-delivery. */ }
  const saved=await rpc('mail_finish',null,result);
  requireValid(saved?.ok===true);
  return result.status==='sent'; // Provider acknowledgement only. G2 is independent.
}
