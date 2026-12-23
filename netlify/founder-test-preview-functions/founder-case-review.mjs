import {randomBytes} from 'node:crypto';
import {isTestPublishableKey, verifyTestSession} from '../../scripts/backend/v4-test-session.cjs';

const origin = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const route = '/founder-review/v4/case';
const headers = {'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'};
const scoreNames=['Overall Health Score','Cellular Hydration','Systemic Detoxification','Electrobiology Regulation','The Living Diet','Functional Training','Holistic Recovery','G.I. Renovation','Hormonal Balancing','Neural Repatterning','Wise Budgeting','Mentality Realignment','Momentum Regimens'];
const manifest='33bf4f5dbdd0fb609654c61a717d63cea2ca7f2d6a7bcd1c569b8437277d655a';
function json(code,status,extra={}) {return Response.json({code,...extra},{status,headers});}
function page(key) {
 const nonce=randomBytes(18).toString('base64');
 return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Founder TEST | Vitality Roadmap</title>
<style nonce="${nonce}">*{box-sizing:border-box}body{margin:0;background:#f9f6ef;color:#183c30;font:16px/1.65 system-ui,sans-serif}main{max-width:980px;margin:auto;padding:28px}section,form{background:white;border:1px solid #d9ded2;border-radius:12px;padding:24px;margin:20px 0}h1,h2{line-height:1.25}label{display:block;margin:12px 0}input,textarea{display:block;width:100%;font:inherit;border:1px solid #a8b9aa;border-radius:6px;padding:10px}textarea{min-height:100px}button{background:#164f3a;color:white;border:0;border-radius:6px;padding:12px 18px;font:inherit;cursor:pointer;margin:8px 8px 8px 0}button:disabled{opacity:.5}pre{font:inherit;white-space:pre-wrap;overflow-wrap:anywhere}table{width:100%;border-collapse:collapse}td,th{padding:9px;text-align:left;border-bottom:1px solid #ddd}small{color:#52685d}#report[hidden],#signin[hidden]{display:none}</style>
<main><h1>Vitality Roadmap | Founder TEST</h1><p>Private review. Member release is held.</p><form id="signin"><h2>Founder sign-in</h2><label>TEST email<input name="email" type="email" autocomplete="username" required></label><label>TEST password<input name="password" type="password" autocomplete="current-password" required></label><button>Open private review</button><button id="emailLink" type="button">Email me a sign-in link</button><small>Use your Founder TEST email. If you do not have a TEST password, request a sign-in link. No production login is used.</small></form><p id="status" role="status"></p>
<div id="report" hidden><button id="logout" type="button">Sign out</button><details><summary>Set or change your TEST password</summary><form id="setPassword"><label>New TEST password<input type="password" name="password" required minlength="12" autocomplete="new-password"></label><button>Save TEST password</button></form></details><section><h2 id="title"></h2><p id="seat"></p><table><thead><tr><th>Driver</th><th>Score / 100</th></tr></thead><tbody id="scores"></tbody></table></section>
<section><h2>Full Roadmap</h2><pre id="original"></pre></section><section><h2>40-day plan (client-only)</h2><pre id="plan"></pre></section>
<form id="review"><h2>Founder corrections and approval</h2><p>Edit the 13 scores below, correct the report and plan, then settle all three open items. Wise Budgeting stays separate. Both founders must approve the same saved version. Member release stays held.</p><div id="reviewScores"></div><p id="approvalState" role="status"></p><label>Corrected Roadmap<textarea name="revised_body" rows="22" required></textarea></label><label>Corrected 40-day plan<textarea name="revised_plan" rows="22" required></textarea></label><label>Stage resolution<textarea name="stage_resolution"></textarea></label><label>Question 92 resolution<textarea name="q92_resolution"></textarea></label><label>Question 123 resolution<textarea name="q123_resolution"></textarea></label><label>Review note<textarea name="review_note"></textarea></label><button name="decision" value="corrections">Save corrections</button><button name="decision" value="approve">Approve submitted copy</button></form><section><h2>Review history</h2><div id="history"></div></section></div></main>
<script nonce="${nonce}">
const authURL=${JSON.stringify(origin+'/auth/v1/token?grant_type=password')},key=${JSON.stringify(key)},route=${JSON.stringify(route)};
const $=id=>document.getElementById(id);const scoreNames=${JSON.stringify(scoreNames)},authOrigin=${JSON.stringify(origin)};let token=null,draft=null,historyRows=[],currentReport=null;
async function api(action,fields={}){const r=await fetch(route,{method:'POST',cache:'no-store',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action,...fields})});const x=await r.json();if(!r.ok)throw Error(x.code+' (HTTP '+r.status+')');return x;}
function signout(){const priorToken=token;token=null;draft=null;historyRows=[];currentReport=null;if(priorToken)fetch(authOrigin+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+priorToken},cache:'no-store'}).catch(()=>{});$('report').hidden=true;$('signin').hidden=false;$('original').textContent='';$('plan').textContent='';$('scores').replaceChildren();$('history').replaceChildren();$('title').textContent='';$('seat').textContent='';$('review').reset();$('reviewScores').replaceChildren();$('approvalState').textContent='';$('setPassword').reset();$('status').textContent='Signed out.';}
$('logout').addEventListener('click',signout);
function useVersion(h){
 const form=$('review'),v=h||{revised_body:draft.body,revised_plan:draft.plan,revised_scores:draft.scores,stage_resolution:'',q92_resolution:'',q123_resolution:'',review_note:''};
 for(const field of ['revised_body','revised_plan','stage_resolution','q92_resolution','q123_resolution','review_note'])form.elements[field].value=field==='review_note'?'':v[field];
 $('reviewScores').replaceChildren();
 for(const name of scoreNames){const label=document.createElement('label'),input=document.createElement('input');label.textContent=name+' / 100';input.type='number';input.min='0';input.max='100';input.step='1';input.required=true;input.value=String(v.revised_scores[name]);input.dataset.score=name;label.append(input);$('reviewScores').append(label)}
}
async function load(){
 const x=await api('load',currentReport?{report_id:currentReport}:{});draft=x.draft;currentReport=draft.report_id;historyRows=x.history;
 $('title').textContent=draft.title;$('seat').textContent='Signed in as '+x.seat+' | Member release held';$('scores').replaceChildren();
 for(const name of scoreNames){const tr=document.createElement('tr');for(const value of [name,String(draft.scores[name])]){const td=document.createElement('td');td.textContent=value;tr.append(td)}$('scores').append(tr)}
 $('original').textContent=draft.body;$('plan').textContent=draft.plan;
 useVersion(historyRows[0]||null);
 $('approvalState').textContent=x.approvals.complete?'Both founders approved the same version. Member release remains held.':'Latest version: Justyn '+x.approvals.Justyn+'; Elle '+x.approvals.Elle+'.';
 $('history').replaceChildren();for(const h of historyRows){const d=document.createElement('details');const s=document.createElement('summary');s.textContent=h.seat+' | '+h.decision+' | '+h.created_at;d.append(s);const b=document.createElement('button');b.type='button';b.textContent='Load this version for review';b.addEventListener('click',()=>{useVersion(h);$('status').textContent='Selected saved version. Review before submitting.'});d.append(b);const p=document.createElement('pre');p.textContent=[...scoreNames.map(n=>n+': '+h.revised_scores[n]),'Stage: '+h.stage_resolution,'Question 92: '+h.q92_resolution,'Question 123: '+h.q123_resolution,'Review note: '+h.review_note,h.revised_body,h.revised_plan].join(String.fromCharCode(10,10));d.append(p);$('history').append(d)}
 $('signin').hidden=true;$('report').hidden=false;$('status').textContent='Private Roadmap opened.';
}
$('emailLink').addEventListener('click',async()=>{const email=$('signin').elements.email;if(!email.reportValidity())return;const b=$('emailLink');b.disabled=true;try{const r=await fetch(authOrigin+'/auth/v1/otp?redirect_to='+encodeURIComponent(location.origin+route),{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({email:email.value,create_user:false,gotrue_meta_security:{}})});$('status').textContent=r.ok?'Check your TEST email for a sign-in link.':'TEST sign-in email could not be sent (HTTP '+r.status+'). Contact David for a private setup link.';}catch{$('status').textContent='Unable to request sign-in email.'}finally{b.disabled=false}});
$('setPassword').addEventListener('submit',async e=>{e.preventDefault();const f=e.currentTarget,b=f.querySelector('button'),password=f.elements.password.value;b.disabled=true;try{const r=await fetch(authOrigin+'/auth/v1/user',{method:'PUT',headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({password}),cache:'no-store'});$('status').textContent=r.ok?'TEST password saved.':'TEST password not saved (HTTP '+r.status+').';if(r.ok)f.reset()}catch{$('status').textContent='Unable to save TEST password.'}finally{b.disabled=false}});
(async()=>{const params=new URLSearchParams(location.hash.slice(1));const callbackToken=params.get('access_token'),setupHash=params.get('setup_token');if(!callbackToken&&!setupHash)return;history.replaceState(null,'',location.pathname);try{if(callbackToken)token=callbackToken;else{const r=await fetch(authOrigin+'/auth/v1/verify',{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({type:'magiclink',token_hash:setupHash}),cache:'no-store'});if(!r.ok)throw Error('TEST setup link expired or was already used.');token=(await r.json()).access_token}await load();$('status').textContent='Private Roadmap opened. You may set your personal TEST password.'}catch(e){signout();$('status').textContent=e.message}})();
$('signin').addEventListener('submit',async e=>{e.preventDefault();const b=e.currentTarget.querySelector('button');b.disabled=true;$('status').textContent='Signing in...';try{const data=Object.fromEntries(new FormData(e.currentTarget));e.currentTarget.reset();const r=await fetch(authURL,{method:'POST',cache:'no-store',redirect:'error',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify(data)});if(!r.ok)throw Error('TEST sign-in failed (HTTP '+r.status+')');token=(await r.json()).access_token;await load()}catch(error){signout();$('status').textContent=error.message}finally{b.disabled=false}});
$('review').addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget,buttons=[...form.querySelectorAll('button')],decision=e.submitter.value;const fields=Object.fromEntries(new FormData(form));fields.revised_scores=Object.fromEntries([...$('reviewScores').querySelectorAll('input')].map(i=>[i.dataset.score,Number(i.value)]));if(decision==='approve'&&['stage_resolution','q92_resolution','q123_resolution'].some(k=>!fields[k].trim())){$('status').textContent='Resolve the stage and both questions before approval.';return}buttons.forEach(b=>b.disabled=true);try{await api('submit',{...fields,decision,report_id:draft.report_id,document_hash:draft.document_hash});await load();$('status').textContent='Review saved. Member release remains held.'}catch(error){$('status').textContent=error.message}finally{buttons.forEach(b=>b.disabled=false)}});
</script></html>`,{headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self' ${origin}; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`}});
}
const columns='report_id,title,corpus_sha256,source_sha256,method_sha256,body,plan,scores,document_hash,member_release,created_at';
const fields=['revised_body','revised_plan','stage_resolution','q92_resolution','q123_resolution','review_note'];
function validScores(scores){return scores&&typeof scores==='object'&&!Array.isArray(scores)&&Object.keys(scores).length===scoreNames.length&&scoreNames.every(n=>Object.hasOwn(scores,n)&&Number.isInteger(scores[n])&&scores[n]>=0&&scores[n]<=100)}
function syncScores(body,scores){
 const lines=body.split(String.fromCharCode(10));
 return lines.map(line=>{
  for(const n of scoreNames){
   const summary=n+': ',detail=n+' | ';
   if(line.startsWith(summary)&&/^[0-9]+ \/ 100/.test(line.slice(summary.length)))return summary+scores[n]+line.slice(summary.length).replace(/^[0-9]+/,'');
   if(line.startsWith(detail)&&/^[0-9]+/.test(line.slice(detail.length)))return detail+scores[n]+line.slice(detail.length).replace(/^[0-9]+/,'');
   const priority=line.match(/^([1-4]\. )(.+?) \([0-9]+\)(.*)$/);if(priority&&priority[2]===n)return priority[1]+n+' ('+scores[n]+')'+priority[3];
  }
  return line;
 }).join(String.fromCharCode(10));
}
function reviewState(history,actor,seat){
 const current=history[0]?.revision_hash,other=seat==='Justyn'?'Elle':'Justyn';
 const latestOwn=history.find(h=>h.actor===actor),latestOther=history.find(h=>h.actor!==actor);
 const state=(h)=>h?.decision==='approve'&&h.revision_hash===current?'approved':'pending';
 return {[seat]:state(latestOwn),[other]:state(latestOther),complete:state(latestOwn)==='approved'&&state(latestOther)==='approved'};
}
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
   if(body.report_id!==undefined&&(typeof body.report_id!=='string'||!/^[0-9a-f-]{36}$/.test(body.report_id)))return json('INVALID_REQUEST',400);
   const g=await rest('rva_v4_test_case_reviewers?select=report_id,seat,reviewer'+(body.report_id?'&report_id=eq.'+body.report_id:''));
   if(!g.ok)return json('REVIEW_ACCESS_UNVERIFIED',403);
   const grants=await g.json();if(grants.length!==1||grants[0].reviewer!==actor||!['Justyn','Elle'].includes(grants[0].seat))return json('REVIEW_ACCESS_DENIED',403);
   const id=grants[0].report_id;
   if(!/^[0-9a-f-]{36}$/.test(id))return json('REVIEW_ACCESS_DENIED',403);
   const d=await rest('rva_v4_test_case_drafts?select='+columns+'&report_id=eq.'+id);
   if(!d.ok)return json('DRAFT_UNAVAILABLE',503);
   const drafts=await d.json();if(drafts.length!==1||drafts[0].corpus_sha256!==manifest||drafts[0].member_release!=='held')return json('DRAFT_UNAVAILABLE',404);
   const draft=drafts[0];
   if(body.action==='load'){
    if(Object.keys(body).some(k=>!['action','report_id'].includes(k)))return json('INVALID_REQUEST',400);
    const h=await rest('rva_v4_test_case_review_history?select=id,actor,decision,revision_hash,revised_scores,revised_body,revised_plan,stage_resolution,q92_resolution,q123_resolution,review_note,created_at&report_id=eq.'+id+'&order=created_at.desc,id.desc');
    if(!h.ok)return json('HISTORY_UNAVAILABLE',503);
    const history=await h.json(),seat=grants[0].seat,approvals=reviewState(history,actor,seat);
    return json('FOUNDER_REVIEW_READY',200,{draft,seat,approvals,history:history.map(({actor:reviewActor,...row})=>({...row,seat:reviewActor===actor?seat:seat==='Justyn'?'Elle':'Justyn'}))});
   }
   if(body.report_id!==id||body.document_hash!==draft.document_hash||!['corrections','approve'].includes(body.decision)||Object.keys(body).some(k=>!['action','report_id','document_hash','decision','revised_scores',...fields].includes(k))||fields.some(k=>typeof body[k]!=='string')||!validScores(body.revised_scores))return json('INVALID_REQUEST',400);
   if(body.decision==='approve'&&fields.slice(2,5).some(k=>!body[k].trim()))return json('OPEN_REVIEW_ITEMS',409);
   const payload={report_id:id,document_hash:draft.document_hash,decision:body.decision,...Object.fromEntries(fields.map(k=>[k,body[k]])),revised_scores:body.revised_scores,revised_body:syncScores(body.revised_body,body.revised_scores)};
   const saved=await rest('rva_v4_test_case_review_history',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify(payload)});
   return saved.ok?json('REVIEW_SAVED',200,{memberRelease:'held'}):json('REVIEW_NOT_SAVED',400);
  }catch{return json('REVIEW_UNAVAILABLE',503)}
 };
}
export const config = { path: '/founder-review/v4/case', method: ['GET','POST'] };
export default createHandler();
