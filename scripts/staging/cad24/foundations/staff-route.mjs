import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {allowed,actor,terms,sha} from './staff-catalog.mjs';
import {page,chooser,summary} from './staff-page.mjs';
import {held} from './product.mjs';
const prefix='/staff-payments-test';
const site='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06';
const cookie='__Host-rva471staff';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export const namespace='staff-471-held-v1';
const hold='payment_enabled=false; canadian_currency_verified=false; enrollmentHeld=true';
const at=(stamp,id)=>sha([namespace,stamp.deploy,stamp.commit,id]);
function parse(data,write){
  const form=new URLSearchParams(data);
  const keys=write?['key','mode','option','ticket']:form.has('option')?['key','mode','option']:['key','mode'];
  if(form.size!==keys.length||keys.some(k=>form.getAll(k).length!==1))return null;
  return Object.fromEntries(form);
}
function flags(){
 return held.payment_enabled===false&&held.canadian_currency_verified===false&&held.enrollmentHeld===true&&
 held.collectionEnabled===false&&held.ledgerWrites===false&&held.charged===false&&held.synthetic===true&&held.accessGranted===false;
}
export function staffRoute(stamp,css,admission,open,reader=false){
 return async (request,context,now=Date.now())=>{
  const u=new URL(request.url),path=u.pathname,origin=u.origin;
  const no=()=>new Response(null,{status:404,headers:{'cache-control':'no-store'}});
  if(!flags()||stamp.review!=='471'||!/^[a-f0-9]{24}$/.test(stamp.deploy)||!/^[a-f0-9]{40}$/.test(stamp.commit)||
    !/^[a-f0-9]{64}$/.test(admission)||context?.site?.id!==site||context.deploy?.id!==stamp.deploy||
    context.deploy.context!=='deploy-preview'||context.deploy.published!==false||!Number.isSafeInteger(now)||
    origin!=='https://'+stamp.deploy+'--revitalizedacademy.netlify.app'||u.search||u.hash||
    !path.startsWith(prefix+'/'))return no();
  const match=/^\/staff-payments-test\/records\/([a-f0-9]{64})$/.exec(path);
  if(Boolean(match)!==reader)return no();
  const headers=new Headers({'content-type':'text/html; charset=utf-8','cache-control':'private, no-store, no-transform',
    'netlify-cdn-cache-control':'no-store','x-content-type-options':'nosniff','x-frame-options':'DENY',
    'referrer-policy':'same-origin','x-robots-tag':'noindex, nofollow, noarchive',
    'content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    'x-rva-deploy':stamp.deploy,'x-rva-test':'held-471','x-rva-commit':stamp.commit,'x-rva-hold':hold});
  const reply=(code,body=null)=>new Response(body,{status:code,headers});
  const stop=code=>reply(code,page(css,0,'Payment on hold','<p class="lead">No payment can be collected. A matching TEST staff session and approved terms are required.</p>'));
  const post=request.method==='POST',start=path===prefix+'/start',create=path===prefix+'/create';
  if((start||reader)?request.method!=='GET':(!post||(!create&&path!==prefix+'/review')))return no();
  if(post&&(request.headers.get('origin')!==origin||
    request.headers.get('content-type')?.split(';')[0]!=='application/x-www-form-urlencoded'||
    Number(request.headers.get('content-length'))>512))return stop(403);
  try{
    // Only the isolated build can attest the TEST staff fixture. A public request,
    // role field or customer review cookie is never a staff session.
    const proof=request.headers.get('x-rva-test-operator');
    // For interactive use, require BOTH a Netlify-verified visitor and an
    // independent, pre-approved TEST finance assignment in this deploy.
    // Neither a visitor alone nor a submitted profile is staff authority.
    const principal=context.user;
    const operator=typeof principal?.id==='string' && principal.id.length>0 &&
      principal.expiresAt instanceof Date && principal.expiresAt.getTime()>now?
      at(stamp,['staff',principal.id]):null;
    const assignment=async()=>{
      if(!operator)return null;
      const row=await open().load('staff-roster/'+operator);
      if(!row||row.operator!==operator||row.deploy!==stamp.deploy||row.commit!==stamp.commit||
        row.preview!=='471'||!Number.isSafeInteger(row.expires)||now>=row.expires||
        !allowed(row.staff)||row.staff.id!==actor.id)return null;
      return row;
    };
    const hasSession=(request.headers.get('cookie')||'').split(';').some(v=>v.trim().startsWith(cookie+'='));
    if(start&&(proof||(!hasSession&&operator))){
      if(proof&&(!uuid.test(proof)||at(stamp,proof)!==admission))return stop(403);
      const staffRow=proof?null:await assignment();
      if(!proof&&!staffRow)return stop(403);
      const id=randomUUID(),io=open(),key='actors/'+at(stamp,id);
      const staff={actor:staffRow?.staff??actor,opened:now,expires:now+1800000,admission,binding:at(stamp,id),
        identity:proof?'synthetic-build':'test-staff',assignment:staffRow?sha(staffRow):null};
      if((await io.create(key,staff))?.modified!==true||!same(await io.load(key),staff))return stop(503);
      headers.set('set-cookie',cookie+'='+id+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=1800');
      return reply(200,chooser(css));
    }
    const matches=(request.headers.get('cookie')||'').split(';').map(v=>v.trim()).filter(v=>v.startsWith(cookie+'='));
    const id=matches.length===1?matches[0].slice(cookie.length+1):'';
    if(!uuid.test(id))return stop(403);
    const binding=at(stamp,id),io=open(),session=await io.load('actors/'+binding);
    if(!session||session.binding!==binding||!allowed(session.actor)||session.admission!==admission||
      !Number.isSafeInteger(session.opened)||session.opened>now||now>=session.expires||session.expires!==session.opened+1800000)return stop(403);
    if(session.identity==='test-staff'){
      const current=await assignment();
      if(!current||sha(current)!==session.assignment||!same(current.staff,session.actor))return stop(403);
    }else if(session.identity!=='synthetic-build'||session.assignment!==null||!same(session.actor,actor))return stop(403);
    if(start)return reply(200,chooser(css));
    // Each TEST workspace has its own synthetic payer and enrollment. They do
    // not represent shared staff or customer accounts in another workspace.
    const workspaceBinding=session.identity==='test-staff'?operator:binding;
    function quote(k,m,o){
      const base=terms(session.actor,k,m,o);
      const workspace=workspaceBinding.slice(0,16);
      return {...base,workspace,authority:session.identity,enrollment:base.enrollment+'-'+workspace,customer:base.customer+'-'+workspace};
    }
    const identity=t=>sha([stamp.deploy,t.enrollment]);
    function verified(value,key){
      if(!value||!uuid.test(value.id)||!Number.isSafeInteger(value.created)||value.created<=0||value.created>now||(session.identity==='synthetic-build'&&value.created<session.opened))return false;
      const t=value.terms;
      const canonical=quote(t.key,t.mode,t.option);
      return identity(canonical)===key&&same(value,{id:value.id,created:value.created,binding:workspaceBinding,deploy:stamp.deploy,
        commit:stamp.commit,terms:canonical});
    }
    function evidence(value,operation){
      headers.set('x-rva-record',value.id);headers.set('x-rva-storage',operation);
      headers.set('x-rva-revision',sha(value));headers.set('x-rva-terms',sha(value.terms));
    }
    if(reader){
      const value=await io.load('payments/'+match[1]);
      if(!verified(value,match[1]))return stop(404);
      evidence(value,'read');
      return reply(200,summary(css,value,null,true));
    }
    const raw=await request.text();
    if(raw.length>512)return stop(422);
    const form=parse(raw,create);
    if(!form)return stop(422);
    let t;
    try{t=quote(form.key,form.mode,form.option??(form.mode==='once'?'full':'standard'));}
    catch{return stop(422);}
    const ticket=sha([binding,t]),key=identity(t);
    if(!create){
      headers.set('x-rva-terms',sha(t));
      return reply(200,summary(css,{terms:t},ticket,false));
    }
    if(form.ticket!==ticket)return stop(422);
    // One open obligation per synthetic enrollment. Replays re-use the ID.
    // A second mode or changed schedule cannot create a competing obligation.
    const record={id:randomUUID(),created:now,binding:workspaceBinding,deploy:stamp.deploy,commit:stamp.commit,terms:t};
    const result=await io.create('payments/'+key,record);
    if(typeof result?.modified!=='boolean')return stop(503);
    const value=await io.load('payments/'+key);
    if(!verified(value,key)||result.modified&&!same(value,record))return stop(503);
    if(!same(value.terms,t))return stop(409);
    evidence(value,result.modified?'created':'reused');
    headers.set('location',origin+prefix+'/records/'+key);
    return reply(303);
  }catch{return stop(503);}
 };
}
