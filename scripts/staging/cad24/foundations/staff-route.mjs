import {financeAuth,signInPage} from './staff-auth.mjs';
import {manual} from './staff-manual.mjs';
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {allowed,finance,actor,terms,sha} from './staff-catalog.mjs';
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
export function staffRoute(stamp,css,admission,open,reader=false,auth=financeAuth()){
 return async (request,context,now=Date.now())=>{
  const u=new URL(request.url),path=u.pathname,origin=u.origin;
  const no=()=>new Response(null,{status:404,headers:{'cache-control':'no-store'}});
  if(!flags()||stamp.review!=='471'||!/^[a-f0-9]{24}$/.test(stamp.deploy)||!/^[a-f0-9]{40}$/.test(stamp.commit)||
    !/^[a-f0-9]{64}$/.test(admission)||context?.site?.id!==site||context.deploy?.id!==stamp.deploy||
    context.deploy.context!=='deploy-preview'||context.deploy.published!==false||!Number.isSafeInteger(now)||
    (origin!=='https://'+stamp.deploy+'--revitalizedacademy.netlify.app'&&origin!=='https://deploy-preview-471--revitalizedacademy.netlify.app')||u.search||u.hash||
    !path.startsWith(prefix+'/'))return no();
  const match=/^\/staff-payments-test\/records\/([a-f0-9]{64})(?:\/(\d{2}-(?:CAD|USD)-(?:once|plan|credit)-(?:signed|pending))\/([0-9a-f-]{36})\/([a-f0-9]{64}))?$/.exec(path);
  if(Boolean(match)!==reader)return no();
  const headers=new Headers({'content-type':'text/html; charset=utf-8','cache-control':'private, no-store, no-transform',
    'netlify-cdn-cache-control':'no-store','x-content-type-options':'nosniff','x-frame-options':'DENY',
    'referrer-policy':'same-origin','x-robots-tag':'noindex, nofollow, noarchive',
    'content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    'x-rva-deploy':stamp.deploy,'x-rva-test':'held-471','x-rva-commit':stamp.commit,'x-rva-hold':hold});
  const reply=(code,body=null)=>new Response(body,{status:code,headers});
  const stop=code=>reply(code,page(css,0,'Payment on hold','<p class="lead">No payment can be collected. A matching TEST staff session and approved terms are required.</p><a class="back" href="/staff-payments-test/sign-in">Finance sign-in</a>'));
  const post=request.method==='POST',start=path===prefix+'/start',create=path===prefix+'/create';
  const signIn=path===prefix+'/sign-in',manualPage=path===prefix+'/manual',seed=path===prefix+'/roster';
  const receipt=/^\/staff-payments-test\/roster-proof\/(\d{13})\/([a-f0-9]{64})$/.exec(path);
  if(post?(!create&&!signIn&&!seed&&path!==prefix+'/review'):
     (request.method!=='GET'||!(start||reader||manualPage||receipt||signIn)))return no();
  if(post&&(request.headers.get('origin')!==origin||
    request.headers.get('content-type')?.split(';')[0]!=='application/x-www-form-urlencoded'||
    Number(request.headers.get('content-length'))>4096))return stop(403);
  try{
    const proof=request.headers.get('x-rva-test-operator');
    const immutable=origin==='https://'+stamp.deploy+'--revitalizedacademy.netlify.app';
    const operator=at(stamp,['staff',finance.id]),rosterKey='staff-roster/'+operator;
    const row=expires=>({operator,deploy:stamp.deploy,commit:stamp.commit,preview:'471',expires,staff:finance});
    async function assignment(){
      const value=await open().load(rosterKey);
      return Number.isSafeInteger(value?.expires)&&now<value.expires&&same(value,row(value.expires))?value:null;
    }
    if(proof&&(!immutable||!uuid.test(proof)||at(stamp,proof)!==admission))return stop(403);
    // Only the existing deploy acceptance job may seed this fixed, expiring
    // roster entry. No supplied subject, permission or overwrite is possible.
    if(seed||receipt){
      if(!proof)return stop(403);
      if(seed){
        if((await request.text())!=='')return stop(422);
        const attempted=row(now+86400000);
        const result=await open().create(rosterKey,attempted);
        const actual=await assignment();
        if(!actual||typeof result?.modified!=='boolean'||(result.modified&&!same(actual,attempted)))return stop(503);
        headers.set('content-type','application/json');
        return reply(201,JSON.stringify(actual));
      }
      const actual=await assignment();
      if(!actual||String(actual.expires)!==receipt[1]||sha(actual)!==receipt[2])return stop(403);
      return reply(204);
    }
    if(proof&&!start)return stop(403);
    const visitCookie='__Host-rva471visitor';
    const readCookie=name=>{
      const hits=(request.headers.get('cookie')||'').split(';').map(v=>v.trim()).filter(v=>v.startsWith(name+'='));
      return hits.length===1?hits[0].slice(name.length+1):'';
    };
    const set=(name,value)=>headers.append('set-cookie',name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=1800');
    const interactive=signIn&&post;
    if(signIn&&!post){
      const ready=auth.ready()&&!!await assignment();
      return reply(ready?200:503,signInPage(css,ready));
    }
    if(interactive||(start&&proof)){
      let staffRow=null,visitor=null;
      if(interactive){
        staffRow=await assignment();
        if(!staffRow||!auth.ready())return stop(403);
        const data=await request.text();
        if(data.length>4096)return stop(422);
        visitor=await auth.login(new URLSearchParams(data));
        if(!visitor||!await auth.verify(visitor))return stop(403);
      }
      const id=randomUUID(),io=open(),key='actors/'+at(stamp,id);
      const staff={actor:staffRow?.staff??actor,origin,opened:now,expires:now+1800000,admission,binding:at(stamp,id),
        identity:interactive?'test-staff':'synthetic-build',assignment:staffRow?sha(staffRow):null,
        visitor:visitor?sha(visitor):null};
      if((await io.create(key,staff))?.modified!==true||!same(await io.load(key),staff))return stop(503);
      set(cookie,id);
      if(interactive){
        set(visitCookie,visitor);
        headers.set('location',origin+prefix+'/start');
        return reply(303);
      }
      return reply(200,chooser(css));
    }
    const id=readCookie(cookie);
    if(!uuid.test(id))return stop(403);
    const binding=at(stamp,id),io=open(),session=await io.load('actors/'+binding);
    if(!session||session.origin!==origin||session.binding!==binding||!allowed(session.actor)||session.admission!==admission||
      !Number.isSafeInteger(session.opened)||session.opened>now||now>=session.expires||session.expires!==session.opened+1800000)return stop(403);
    const human=session.identity==='test-staff';
    if(human){
      const current=await assignment(),visitor=readCookie(visitCookie);
      if(!current||sha(current)!==session.assignment||!same(current.staff,session.actor)||
        !visitor||sha(visitor)!==session.visitor||!await auth.verify(visitor))return stop(403);
    }else if(!immutable||session.identity!=='synthetic-build'||session.visitor!==null||session.assignment!==null||!same(session.actor,actor))return stop(403);
    if(match?.[2]&&human)return no();
    if(start||manualPage)return reply(200,chooser(css,human||manualPage));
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
      // The synthetic job reloads a labelled receipt. A successful read
      // links the case, record ID and revision without exposing a session.
      if(match?.[2]){
        const t=value.terms;
        if(match[2]!==[t.key,t.mode,t.state??'signed'].join('-')||match[3]!==value.id||match[4]!==sha(value))
          throw Error('Mismatched synthetic receipt');
      }
      headers.set('x-rva-record',value.id);headers.set('x-rva-storage',operation);
      headers.set('x-rva-revision',sha(value));headers.set('x-rva-terms',sha(value.terms));
    }
    const raw=reader?'':await request.text();
    if(raw.length>4096)return stop(422);
    const fields=reader?null:new URLSearchParams(raw);
    // Visitors may use only the audited manual flow. The legacy signed-only
    // fixture is kept separate for the original deployment acceptance suite.
    if(human||fields?.has('state')||(reader&&!await io.load('payments/'+match[1]))){
      return await manual({css,io,stamp,session,workspaceBinding,binding,now,form:fields,create,
        readKey:match?.[1],headers,origin,reply,stop,evidence});
    }
    if(reader){
      const value=await io.load('payments/'+match[1]);
      if(!verified(value,match[1]))return stop(404);
      evidence(value,'read');
      return reply(200,summary(css,value,null,true));
    }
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
