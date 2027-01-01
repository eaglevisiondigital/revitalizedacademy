// Optional same-origin proxy proof; no browser authority claim is accepted.
import {createHandler,type Dependencies,digest} from './handler.ts';
export type ReferralOptions={enabled:boolean;secret?:string;now?:()=>number};
export function createAffiliateVitalityHandler(deps:Dependencies,options:ReferralOptions){
 const original=createHandler(deps);
 return async(request:Request)=>{
  const signature=request.headers.get('X-RVA-Affiliate-Signature');
  if(!options.enabled){
   // A disabled Edge and enabled proxy must never turn a referred start
   // into a successful unaffiliated intake. Leave ordinary starts available.
   if(signature && request.headers.get('X-RVA-Affiliate-Touch')){
    return Response.json({error:'We could not save your referral. Please try again in a few minutes.'},
      {status:503,headers:{'Cache-Control':'no-store'}});
   }
   return original(request);
  }
  // No proxy proof: retain the unaffiliated legacy handler, never trust a hash.
  if(!signature)return original(request);
  const reject=()=>new Response(JSON.stringify({error:'Request unavailable'}),{status:403,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
  if(!options.secret||options.secret.length<32||!/^\d{10}$/.test(request.headers.get('X-RVA-Affiliate-Timestamp')||'')||!/^[a-f0-9]{64}$/.test(signature))return reject();
  const stamp=request.headers.get('X-RVA-Affiliate-Timestamp')!,touch=request.headers.get('X-RVA-Affiliate-Touch')||'';
  if(touch&&!/^[a-f0-9]{64}$/.test(touch)||Math.abs((options.now?.()??Date.now())/1000-Number(stamp))>60)return reject();
  const raw=await request.clone().text();if(raw.length>4000)return reject();
  try{if(JSON.parse(raw)?.action!=='start')return reject();}catch{return reject();}
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(options.secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  const bytes=Uint8Array.from(signature.match(/../g)!,x=>parseInt(x,16));
  if(!await crypto.subtle.verify('HMAC',key,bytes,new TextEncoder().encode(stamp+'\n'+touch+'\n'+await digest(raw))))return reject();
  const bound=createHandler({...deps,rpc:(action,hash,next,payload)=>deps.rpc(action,hash,next,{...payload,...(action==='start'?{affiliate_touch_hash:touch||null}:{})})});
  return bound(request);
 };
}

// The database receives the proof separately from the intake and answers.
// Redemption and completion use the draft's original referral, even on a new device.
export function vitalityRpc(enabled: boolean, action: string, hash: string | null,
                            next: string | null, payload: Record<string, unknown>) {
  const {affiliate_touch_hash, ...original} = payload;
  const args = {p_action: action, p_hash: hash, p_next_hash: next, p_payload: original};
  if (!enabled) return {name: 'vitality_resume_command', args};
  const touch = action === 'start' && typeof affiliate_touch_hash === 'string' ? affiliate_touch_hash : null;
  return {name: 'affiliate_vitality_command', args: {...args, p_touch_hash: touch}};
}
