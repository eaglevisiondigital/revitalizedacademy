import {hash} from '../../../netlify/functions/_shared/payment-domain.mjs';
import {billingMail} from '../../../netlify/functions/_shared/billing-mail.mjs';

export const alias = 'https://deploy-preview-456--revitalizedacademy.netlify.app';
const login = alias + '/member/billing/';
const mailboxDigest = '369b727e15aa10e94fa4dc082f5b37b9f783b0e905b40074690d5189fd9f6b00';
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
  const receipt=billingMail({mode:'sandbox',kind:'renewal',currency:'CAD',cents:9900});
  if(job.kind==='success') return receipt;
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
export function mailbox(env) {
  const recipients=(env.get('RVA_BILLING_PREVIEW_RECIPIENTS')||'').split(',').map(x=>x.trim().toLowerCase());
  const match=recipients.filter(x=>hash(x)===mailboxDigest);
  const from=env.get('RVA_BILLING_PREVIEW_RESEND_FROM');
  const key=env.get('RVA_BILLING_PREVIEW_RESEND_API_KEY');
  requireValid(key && from && !/[\r\n,;]/.test(from) && match.length===1);
  return {from,key,to:match[0]};
}
export async function sendNext(rpc,env,transport=fetch) {
  const {from,key,to}=mailbox(env);
  const job=await rpc('mail_claim',null,{});
  if(!job) return false;
  requireValid(/^[0-9a-f-]{36}$/.test(job.id));
  const message=letter(job);
  let result={id:job.id,status:'unknown'};
  try {
    const r=await transport('https://api.resend.com/emails',{
      method:'POST',redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(7000),
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+key,'Idempotency-Key':'rva-recovery456-'+job.id},
      body:JSON.stringify({from,to:[to],...message})
    });
    if(r.ok && !r.redirected) {
      const v=await r.json();
      if(!v.error && /^[a-zA-Z0-9_-]{8,100}$/.test(v.id)) result={id:job.id,status:'sent',message_id:v.id};
    } else if([400,401,403,422].includes(r.status)) result.status='failed';
  } catch { /* A network error is not proof of non-delivery. */ }
  await rpc('mail_finish',null,result);
  return true;
}
