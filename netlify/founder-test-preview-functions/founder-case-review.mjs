import {randomBytes} from 'node:crypto';
import {isTestPublishableKey, verifyTestSession} from '../../scripts/backend/v4-test-session.cjs';

const origin = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const route = '/founder-review/v4/case';
const headers = {'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'};
const manifest='33bf4f5dbdd0fb609654c61a717d63cea2ca7f2d6a7bcd1c569b8437277d655a';
function json(code,status,extra={}) {return Response.json({code,...extra},{status,headers});}
function page(key) {
 const nonce=randomBytes(18).toString('base64');
 return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Founder TEST | Vitality Roadmap</title>
<style nonce="${nonce}">*{box-sizing:border-box}body{margin:0;background:#f9f6ef;color:#183c30;font:16px/1.65 system-ui,sans-serif}main{max-width:980px;margin:auto;padding:28px}section,form{background:white;border:1px solid #d9ded2;border-radius:12px;padding:24px;margin:20px 0}h1,h2{line-height:1.25}label{display:block;margin:12px 0}input,textarea{display:block;width:100%;font:inherit;border:1px solid #a8b9aa;border-radius:6px;padding:10px}textarea{min-height:100px}button{background:#164f3a;color:white;border:0;border-radius:6px;padding:12px 18px;font:inherit;cursor:pointer;margin:8px 8px 8px 0}button:disabled{opacity:.5}pre{font:inherit;white-space:pre-wrap;overflow-wrap:anywhere}table{width:100%;border-collapse:collapse}td,th{padding:9px;text-align:left;border-bottom:1px solid #ddd}small{color:#52685d}#report[hidden],#signin[hidden]{display:none}</style>
<main><h1>Vitality Roadmap | Founder TEST</h1><p>Private review. Member release is held.</p><form id="signin"><h2>Founder sign-in</h2><label>TEST email<input name="email" type="email" autocomplete="username" required></label><label>TEST password<input name="password" type="password" autocomplete="current-password" required></label><button>Open private review</button></form><p id="status" role="status"></p>
<div id="report" hidden><button id="logout" type="button">Sign out</button><section><h2 id="title"></h2><p id="seat"></p><table><thead><tr><th>Driver</th><th>Score / 100</th></tr></thead><tbody id="scores"></tbody></table></section>
<section><h2>Full Roadmap</h2><pre id="original"></pre></section><section><h2>40-day plan (client-only)</h2><pre id="plan"></pre></section>
<form id="review"><h2>Founder corrections and approval</h2><p>Review the original, then record a complete corrected copy and resolve the three open items. Approval applies to the exact submitted copy. Member release stays held.</p><label>Corrected Roadmap<textarea name="revised_body" rows="22" required></textarea></label><label>Corrected 40-day plan<textarea name="revised_plan" rows="22" required></textarea></label><label>Stage resolution<textarea name="stage_resolution"></textarea></label><label>Question 92 resolution<textarea name="q92_resolution"></textarea></label><label>Question 123 resolution<textarea name="q123_resolution"></textarea></label><label>Review note<textarea name="review_note"></textarea></label><button name="decision" value="corrections">Save corrections</button><button name="decision" value="approve">Approve submitted copy</button></form><section><h2>Review history</h2><div id="history"></div></section></div></main>
<script nonce="${nonce}">
const authURL=${JSON.stringify(origin+'/auth/v1/token?grant_type=password')},key=${JSON.stringify(key)},route=${JSON.stringify(route)};
const $=id=>document.getElementById(id);let token=null,draft=null;
async function api(action,fields={}){const r=await fetch(route,{method:'POST',cache:'no-store',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action,...fields})});const x=await r.json();if(!r.ok)throw Error(x.code+' (HTTP '+r.status+')');return x;}
function signout(){token=null;draft=null;$('report').hidden=true;$('signin').hidden=false;$('original').textContent='';$('plan').textContent='';$('scores').replaceChildren();$('history').replaceChildren();$('title').textContent='';$('seat').textContent='';$('review').reset();$('status').textContent='Signed out.';}
$('logout').addEventListener('click',signout);
async function load(){const x=await api('load'); draft=x.draft;$('title').textContent=draft.title;$('seat').textContent='Signed in as '+x.seat+' | Founder review pending | Member release held';$('scores').replaceChildren();for(const [name,v] of Object.entries(draft.scores)){const tr=document.createElement('tr');for(const value of [name,String(v)]){const td=document.createElement('td');td.textContent=value;tr.append(td)}$('scores').append(tr)}$('original').textContent=draft.body;$('plan').textContent=draft.plan;$('review').elements.revised_body.value=draft.body;$('review').elements.revised_plan.value=draft.plan;$('history').replaceChildren();for(const h of x.history){const d=document.createElement('details');const s=document.createElement('summary');s.textContent=h.decision+' | '+h.created_at;d.append(s);const p=document.createElement('pre');p.textContent=['Stage: '+h.stage_resolution,'Question 92: '+h.q92_resolution,'Question 123: '+h.q123_resolution,'Review note: '+h.review_note,h.revised_body,h.revised_plan].join(String.fromCharCode(10,10));d.append(p);$('history').append(d)}$('signin').hidden=true;$('report').hidden=false;$('status').textContent='Private Roadmap opened.';}
$('signin').addEventListener('submit',async e=>{e.preventDefault();const b=e.currentTarget.querySelector('button');b.disabled=true;$('status').textContent='Signing in...';try{const data=Object.fromEntries(new FormData(e.currentTarget));e.currentTarget.reset();const r=await fetch(authURL,{method:'POST',cache:'no-store',redirect:'error',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify(data)});if(!r.ok)throw Error('TEST sign-in failed (HTTP '+r.status+')');token=(await r.json()).access_token;await load()}catch(error){signout();$('status').textContent=error.message}finally{b.disabled=false}});
$('review').addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget,buttons=[...form.querySelectorAll('button')],decision=e.submitter.value;const fields=Object.fromEntries(new FormData(form));if(decision==='approve'&&['stage_resolution','q92_resolution','q123_resolution'].some(k=>!fields[k].trim())){$('status').textContent='Resolve the stage and both questions before approval.';return}buttons.forEach(b=>b.disabled=true);try{await api('submit',{...fields,decision,report_id:draft.report_id,document_hash:draft.document_hash});await load();$('status').textContent='Review saved. Member release remains held.'}catch(error){$('status').textContent=error.message}finally{buttons.forEach(b=>b.disabled=false)}});
</script></html>`,{headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self' ${origin}; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`}});
}
const columns='report_id,title,corpus_sha256,source_sha256,method_sha256,body,plan,scores,document_hash,member_release,created_at';
const fields=['revised_body','revised_plan','stage_resolution','q92_resolution','q123_resolution','review_note'];
export function createHandler({env=process.env,sessionVerifier=verifyTestSession,requestFetch=fetch}={}) {
 return async(request,context)=>{
  const u=new URL(request.url);
  if(context?.deploy?.context!=='deploy-preview'||u.hostname!=='deploy-preview-424--revitalizedacademy.netlify.app'||u.protocol!=='https:'||u.pathname!==route)return json('NOT_FOUND',404);
  const key=env.RVA_V4_TEST_SUPABASE_PUBLISHABLE_KEY;
  if(!isTestPublishableKey(key))return json('TEST_AUTH_CONFIGURATION_REQUIRED',503);
  if(request.method==='GET')return page(key);
  if(request.method!=='POST')return json('METHOD_NOT_ALLOWED',405);
  if(request.headers.get('Origin')!==u.origin)return json('ORIGIN_DENIED',403);
  const token=request.headers.get('Authorization')?.match(/^Bearer ([\w.-]{1,8192})$/)?.[1];
  if(!token)return json('TEST_AUTH_REQUIRED',401);
  const actor=await sessionVerifier(token,key);if(!actor)return json('TEST_AUTH_REQUIRED',401);
  let body;try{const raw=await request.text();if(Buffer.byteLength(raw)>250000||!request.headers.get('Content-Type')?.startsWith('application/json'))return json('INVALID_REQUEST',400);body=JSON.parse(raw)}catch{return json('INVALID_REQUEST',400)}
  if(!body||typeof body!=='object'||Array.isArray(body)||!['load','submit'].includes(body.action))return json('INVALID_REQUEST',400);
  const rest=async(path,options={})=>requestFetch(origin+'/rest/v1/'+path,{...options,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000),headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json',...options.headers}});
  try{
   const g=await rest('rva_v4_test_case_reviewers?select=report_id,seat,reviewer');
   if(!g.ok)return json('REVIEW_ACCESS_UNVERIFIED',403);
   const grants=await g.json();if(grants.length!==1||grants[0].reviewer!==actor||!['Justyn','Elle'].includes(grants[0].seat))return json('REVIEW_ACCESS_DENIED',403);
   const id=grants[0].report_id;
   if(!/^[0-9a-f-]{36}$/.test(id))return json('REVIEW_ACCESS_DENIED',403);
   const d=await rest('rva_v4_test_case_drafts?select='+columns+'&report_id=eq.'+id);
   if(!d.ok)return json('DRAFT_UNAVAILABLE',503);
   const drafts=await d.json();if(drafts.length!==1||drafts[0].corpus_sha256!==manifest||drafts[0].member_release!=='held')return json('DRAFT_UNAVAILABLE',404);
   const draft=drafts[0];
   if(body.action==='load'){
    if(Object.keys(body).length!==1)return json('INVALID_REQUEST',400);
    const h=await rest('rva_v4_test_case_review_history?select=decision,revised_body,revised_plan,stage_resolution,q92_resolution,q123_resolution,review_note,created_at&report_id=eq.'+id+'&order=created_at.desc');
    if(!h.ok)return json('HISTORY_UNAVAILABLE',503);
    return json('FOUNDER_REVIEW_READY',200,{draft,seat:grants[0].seat,history:await h.json()});
   }
   if(body.report_id!==id||body.document_hash!==draft.document_hash||!['corrections','approve'].includes(body.decision)||Object.keys(body).some(k=>!['action','report_id','document_hash','decision',...fields].includes(k))||fields.some(k=>typeof body[k]!=='string'))return json('INVALID_REQUEST',400);
   if(body.decision==='approve'&&fields.slice(2,5).some(k=>!body[k].trim()))return json('OPEN_REVIEW_ITEMS',409);
   const payload={report_id:id,document_hash:draft.document_hash,decision:body.decision,...Object.fromEntries(fields.map(k=>[k,body[k]]))};
   const saved=await rest('rva_v4_test_case_review_history',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify(payload)});
   return saved.ok?json('REVIEW_SAVED',200,{memberRelease:'held'}):json('REVIEW_NOT_SAVED',400);
  }catch{return json('REVIEW_UNAVAILABLE',503)}
 };
}
export const config = { path: '/founder-review/v4/case', method: ['GET','POST'] };
export default createHandler();
