import {hash,randomBytes,timingSafeEqual} from 'node:crypto';

const project='https://nqijwrtgnivvkocwqkmh.supabase.co';
const site='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06';
const suffix='--revitalizedacademy.netlify.app';
const reply=(status,value={})=>Response.json(value,{status,headers:{
  'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'
}});
const hex=(str,size)=>typeof str==='string'&&str.length===size&&/^[0-9a-f]+$/.test(str);
function exact(v,keys){
  return v && typeof v==='object' && !Array.isArray(v) &&
    Object.keys(v).length===keys.length && keys.every(k=>Object.hasOwn(v,k));
}
const business=['issued_count','issued_cents','paid_count','paid_cents','outstanding_count',
  'outstanding_cents','failed_count','recovered_count'];
const founder=['gross_cents','refund_cents','void_cents','net_cents','signups',
  'renewal_count','renewal_cents','recovered_cents'];
const count=n=>Number.isSafeInteger(n)&&n>=0;
const date=d=>typeof d==='string' && /^20[2-9][0-9]-[0-9]{2}-[0-9]{2}$/.test(d)&&
  Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;

// A schema extension, unexpected free text or an inconsistent aggregation
// is an error. Never serialize an upstream response or transport exception.
export function present(r,period,day){
  const full=r?.audience==='founder';
  const keys=full?[...business,...founder]:business;
  const cols=['audience','period','start','end','currency',...keys];
  if(!exact(r,full?[...cols,'plans']:cols)||(!full&&r.audience!=='staff')||
    r.period!==period||r.currency!=='CAD'||!keys.every(k=>k==='net_cents'?Number.isSafeInteger(r[k]):count(r[k])))return null;
  const start=new Date(day);
  if(period==='week')start.setUTCDate(start.getUTCDate()-(start.getUTCDay()+6)%7);
  if(period==='month')start.setUTCDate(1);
  const end=new Date(start);
  if(period==='week')end.setUTCDate(end.getUTCDate()+6);
  if(period==='month')end.setUTCMonth(end.getUTCMonth()+1,0);
  if(start.toISOString().slice(0,10)!==r.start||end.toISOString().slice(0,10)!==r.end)return null;
  const output=Object.fromEntries(cols.map(k=>[k,r[k]]));
  if(full){
    if(r.net_cents!==r.gross_cents-r.refund_cents-r.void_cents ||
      r.recovered_count>r.renewal_count||r.recovered_cents>r.renewal_cents||
      !Array.isArray(r.plans)||r.plans.length!==4)return null;
    output.plans=[];
    for(const [i,[months,price_cents]] of [[1,9900],[3,26700],[6,47400],[12,82800]].entries()){
      const p=r.plans[i];
      if(!exact(p,['months','price_cents','active'])||p.months!==months||
        p.price_cents!==price_cents||!count(p.active))return null;
      output.plans.push({months,price_cents,active:p.active});
    }
  }
  return output;
}

export async function handle(request,context,env,identity,transport=fetch){
  try{
    const {origin,pathname,search}=new URL(request.url),deploy=context?.deploy;
    const op=pathname.split('/').at(-1);
    if(!identity||!hex(deploy?.id,24)||identity.deploy!==deploy.id||
      !/^[1-9][0-9]{2,5}$/.test(identity.review)||context?.site?.id!==site||
      deploy.context!=='deploy-preview'||deploy.published!==false||
      !['https://'+deploy.id+suffix,'https://deploy-preview-'+identity.review+suffix].includes(origin)||
      search||!['login','report','logout'].includes(op)||pathname!=='/api/revenue/'+op||
      request.method!=='POST')return reply(404);
    if(request.headers.get('origin')!==origin||!/^application\/json(;|$)/i.test(request.headers.get('content-type')||''))return reply(403);
    if(env.get('RVA_BILLING_PREVIEW_SUPABASE_URL')!==project)return reply(503);
    const contents=await request.text();
    if(contents.length>512)return reply(413);
    let data;
    try{data=JSON.parse(contents);}catch{return reply(400);}
    let token;
    const args={p_op:op,p_deploy:deploy.id};
    if(op==='login'){
      if(!exact(data,['email','password'])||typeof data.email!=='string'||
        !/^[a-z0-9-]{1,32}@revenue-test\.invalid$/.test(data.email)||!hex(data.password,64)||
        request.headers.has('authorization')||!(identity.until>Date.now()))return reply(401);
      const record=identity.users.find(x=>x.email===data.email);
      const digest=Buffer.from(record?.digest||'0'.repeat(64),'hex');
      if(!timingSafeEqual(Buffer.from(hash('sha256',data.password),'hex'),digest)||!record)return reply(401);
      args.p_subject=record.subject;
      token=randomBytes(32).toString('hex');
    }else{
      const authorization=request.headers.get('authorization')||'';
      if(!/^Bearer [a-f0-9]{64}$/.test(authorization))return reply(401);
      token=authorization.slice(7);
      if(op==='report'){
        if(!exact(data,['date','period'])||!['day','week','month'].includes(data.period)||!date(data.date))return reply(400);
        args.p_day=data.date;
        args.p_period=data.period;
      }else if(!exact(data,[]))return reply(400);
    }
    // The random session is private to this deploy and never persisted in plaintext.
    args.p_digest=hash('sha256',token);
    const service=env.get('RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY');
    if(!service)return reply(503);
    const res=await transport(project+'/rest/v1/rpc/rva_revenue26',{
      method:'POST',redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(9000),
      headers:{'Content-Type':'application/json',apikey:service,Authorization:'Bearer '+service},
      body:JSON.stringify(args)
    });
    if(!res.ok||res.redirected)return reply(503);
    const text=await res.text();
    if(!text||text==='null')return reply(403);
    const out=JSON.parse(text);
    if(op==='report'){
      const view=present(out,data.period,data.date);
      return view?reply(200,view):reply(503);
    }
    if(!exact(out,['ok'])||out.ok!==true)return reply(403);
    return reply(200,op==='login'?{token}:{ok:true});
  }catch{return reply(503);}
}
