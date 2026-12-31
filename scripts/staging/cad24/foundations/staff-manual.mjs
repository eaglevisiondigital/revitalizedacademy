import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {allowed,manualTerms,sha} from './staff-catalog.mjs';
import {summary} from './staff-page.mjs';

const fields=['provider','reference','date','amount','currency','appliesTo'];
const actions={once:'Create one-time payment',plan:'Create payment plan',credit:'Record external credit'};
function parse(form,create){
  const {key,mode,state,reason,option,ticket,...extra}=Object.fromEntries(form);
  const credit=mode==='credit';
  const expected=['key','mode','state','reason',...(credit?fields:create||form.has('option')?['option']:[]),
    ...(create?['ticket']:[])];
  if(!same([...form.keys()].sort(),expected.sort()))throw Error('Unexpected form fields');
  return {key,mode,state,reason,option:credit?'external':option??(mode==='once'?'full':'standard'),
    external:credit?extra:null,ticket};
}
function audit(t,when){
  return {who:t.staff,what:actions[t.mode],when,reason:t.reason};
}
// One ordered, immutable journal per deployment and staff workspace. The
// write-once slot commits the audit and the balance effect together. Never
// reserve a payment and an external reference in two independent writes.
export async function manual({css,io,stamp,session,workspaceBinding,binding,now,form,create,readKey,
  headers,origin,reply,stop,evidence}){
  if(!['test-staff','synthetic-build'].includes(session.identity)||!allowed(session.actor)||
    session.actor.testOnly!==true||stamp.review!=='471')return stop(403);
  const workspace=workspaceBinding.slice(0,16);
  const quote=({key,mode,option,state,reason,external})=>{
    const t=manualTerms(session.actor,key,mode,option,state,reason,external);
    return {...t,workspace,authority:session.identity,enrollment:t.enrollment+'-'+workspace,customer:t.customer+'-'+workspace};
  };
  const slot=i=>sha(['manual-v1',stamp.deploy,stamp.commit,workspaceBinding,i]);
  const record=(t,id,created)=>({id,created,binding:workspaceBinding,deploy:stamp.deploy,
    commit:stamp.commit,terms:t,audit:audit(t,created)});
  const credits=new Map(),saved=new Map();
  const identity=t=>t.external?'ref:'+t.external.reference.toUpperCase():'request:'+t.enrollment;
  const amount=t=>credits.get(t.enrollment)??0;
  const balance=(t,add=0)=>({credited:amount(t)+add,balance:t.total-amount(t)-add});
  let request,t,ticket,found;
  if(readKey==null){
    try{
      request=parse(form,create);
      t=quote(request);
      ticket=sha([binding,t]);
      if(create&&request.ticket!==ticket)return stop(422);
    }catch{return stop(422);}
  }
  try{
    let index=0;
    for(;;){
      // Batch independent reads. Only consume the contiguous prefix. If two
      // creators observe the same end, the loser must load and count the winner.
      const batch=await Promise.all(Array.from({length:Math.min(index+1,12)},(_,j)=>io.load('manual/'+slot(index+j))));
      let pending;
      for(let row of batch){
        const key=slot(index),path='manual/'+key;
        if(row==null){
          if(readKey!=null){
            if(!found)return stop(404);
            evidence(found,'read');
            return reply(200,summary(css,found,null,true,balance(found.terms)));
          }
          const prior=saved.get(identity(t));
          if(prior&&!same(prior.row.terms,t))return stop(409);
          const amounts=balance(t,prior?0:t.external?.cents??0);
          if(amounts.balance<0)return stop(409);
          if(!create){
            headers.set('x-rva-terms',sha(t));
            return reply(200,summary(css,{terms:t},ticket,false,amounts));
          }
          if(prior){
            evidence(prior.row,'reused');
            headers.set('location',origin+'/staff-payments-test/records/'+prior.key);
            return reply(303,'');
          }
          pending=record(t,randomUUID(),now);
          const result=await io.create(path,pending);
          if(typeof result?.modified!=='boolean')return stop(503);
          row=await io.load(path);
          if(!row||(result.modified&&!same(row,pending)))return stop(503);
          if(!result.modified)pending=null;
        }
        const x=row.terms.external;
        const external=x&&{provider:x.provider,reference:x.reference,date:x.date,currency:x.currency,
          appliesTo:x.appliesTo,amount:(x.cents/100).toFixed(2)};
        const canonical=quote({...row.terms,external});
        if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(row.id)||
          !Number.isSafeInteger(row.created)||row.created<=0||row.created>now||
          !same(row,record(canonical,row.id,row.created))||saved.has(identity(canonical)))return stop(503);
        saved.set(identity(canonical),{key,row});
        if(x){
          const next=amount(canonical)+x.cents;
          if(next>canonical.total)return stop(503);
          credits.set(canonical.enrollment,next);
        }
        if(key===readKey)found=row;
        if(pending){
          evidence(row,'created');
          headers.set('location',origin+'/staff-payments-test/records/'+key);
          return reply(303,'');
        }
        index++;
      }
    }
  }catch{return stop(503);}
}
