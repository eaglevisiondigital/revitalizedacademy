// This module is included only by the #456 preview function. A build stamp,
// an unexpired server policy, and the corresponding DB exercise are required.
// No wildcard, implicit approval, request override or shared setting fallback.
import {hash, randomUUID, timingSafeEqual} from 'node:crypto';
import {academyOperations} from './academy/guard.mjs';
import {alias} from './mail.mjs';
import stamp from './check/stamp.cjs';
import {matchesReaderResponse,uniqueProofObject} from './proof-input.mjs';

export const base='https://nqijwrtgnivvkocwqkmh.supabase.co';
export const site='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06';
export const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v)&&/[1-9a-f]/.test(v);
export const account=v=>typeof v==='string'&&/^(member|financial)-[a-f0-9]{16}@recovery456\.invalid$/.test(v);
export const operations=['login','logout','status',...academyOperations,'fields','replace','retry',
  'recover','tick','resend','identity','webhook','deliver'];
const permissions=new Set([...operations,'day0','day3','day7','test_mode_status','profile','validate',
  'sale','transaction','vault','mail_claim','mail_send']);
export const date=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;
export class AuthorityHeld extends Error {
  constructor(){super('Permission denied');}
}
function insist(value){if(!value) throw new AuthorityHeld();}

export function sandbox(env){
  return env.get('RVA_BILLING_PREVIEW_SUPABASE_URL')===base &&
    env.get('RVA_PAYMENTS_PREVIEW_ORIGINS')?.split(',').map(v=>v.trim()).includes(alias) &&
    env.get('RVA_PAYMENTS_MODE')==='sandbox'&&env.get('RVA_PAYMENT_GATEWAY')==='nmi'&&
    env.get('RVA_PAYMENTS_ENABLED')==='true';
}

// Only the build stamp and constants determine the target. Browser input,
// the mutable alias alone and a frozen environment cannot grant authority.
export function bindingFor(build) {
  try {
    build=Object.hasOwn(build,'proofRun')?stamp.proofStamp(build):stamp.ordinaryStamp(build);
  } catch {
    throw new AuthorityHeld();
  }
  const proof=Object.hasOwn(build,'proofRun');
  return Object.freeze({
    repository:'eaglevisiondigital/revitalizedacademy', pr:456, branch:'codex/rva-recovery-test-20261226',
    site, context:'deploy-preview', published:false, origin:alias, project:'nqijwrtgnivvkocwqkmh',
    mode:'sandbox', currency:'CAD', merchant:'1376550', processor:'ccprocessora', instance:'8548094',
    head:build.head, deploy:build.deploy, ...(proof && {proof_run:build.proofRun}),
  });
}

export const exact = (value, expected) => value && typeof value==='object' && !Array.isArray(value) &&
  Object.keys(value).length===Object.keys(expected).length &&
  Object.entries(expected).every(([k,v])=>Object.hasOwn(value,k)&&value[k]===v);
const policyKeys = new Set(['binding','revision','head','deploy','exercise_id','starts_at','expires_at',
  'allow','actors','attested','api_digest','signing_digest','identity_digest','deliver_digest','delivery']);

const readerTimeoutMs=3000;
// A suspended worker can resume with a fulfilled promise before its abort
// timer runs. Keep one elapsed-time limit across all fragments of a read.
function proofDeadline(){
  const start=performance.now();
  insist(Number.isFinite(start) && start>=0);
  let last=start;
  return ()=>{
    const now=performance.now();
    insist(Number.isFinite(now) && now>=last && now-start<readerTimeoutMs);
    last=now;
  };
}

// Optional response metadata can contradict the pinned endpoint. It
// cannot establish the reader role. Observe the same scope at each
// fragment boundary and reject ambiguous or changing values.
function proofScope(result,binding,endpoint){
  insist(result.url===endpoint && result.status===200 && result.redirected===false);
  const project=result.headers.get('sb-project-ref');
  const schema=result.headers.get('content-profile');
  insist((project===null || project===binding.project) &&
    (schema===null || schema==='public'));
  // A successful proof response has no redirect. If it names a
  // representation, require the precise RPC and stable presence on both
  // reads. Never resolve, request or expose any supplied header value.
  const resource=result.headers.get('content-location');
  insist(!result.headers.has('location') &&
    (resource===null || resource===endpoint || resource===endpoint.slice(base.length)));
  return JSON.stringify([project,schema,resource!==null]);
}

// Fetch response metadata belongs to one read. Its framing may differ
// across two reads, but must not change while consuming one body.
// Do not persist transport IDs, log them or include them in a receipt.
const replyFields=['age','warning','trailer','cf-cache-status','x-cache','cache-status',
  'etag','last-modified','date','expires','vary','cache-control','pragma','via','x-request-id',
  'content-location','content-type','content-length','transfer-encoding','content-encoding','content-range','range-unit'];
function transportTag(id){
  // UUID text is case-insensitive. Other opaque IDs keep their original
  // case. Only a digest can survive this read, solely to deny duplicates.
  if(id!==null && !/^[a-zA-Z0-9._:-]{1,128}$/.test(id)) return undefined;
  const key=id!==null && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)?id.toLowerCase():id;
  return key===null?null:hash('sha256',key);
}
function watchReply(headers,guard,identities){
  const id=headers.get('sb-request-id');
  const tag=transportTag(id);
  let consistent=guard.freshTransport(tag) && !identities.has(id);
  const fields=replyFields.map(k=>headers.get(k));
  return {
    observe(current){
      const observed=current.get('sb-request-id');
      if(observed!==id){
        // Even a rejected stream may have shown another identifier.
        // Keep observing until the body ends, including after a mismatch.
        guard.freshTransport(transportTag(observed));
        consistent=false;
      }
      if(!replyFields.every((k,i)=>current.get(k)===fields[i])) consistent=false;
    },
    evidence(policyDigest){
      return {consistent:consistent && id!==policyDigest,tagged:id!==null,tag};
    },
  };
}

// A purpose-limited PostgREST role may read a decision, never write a policy.
// Do not use the service role, a caller session or the operational RPC here.
async function decision(transport, reader, anon, binding, op, guard, checkReader, identities) {
  const nonce=randomUUID();
  const proof=op==='proof';
  if(proof){
    guard.reserveIdentity(nonce);
    identities.add(nonce);
  }
  const signal=AbortSignal.timeout(readerTimeoutMs);
  const checkTime=proof ? proofDeadline() : null;
  const endpoint=base+'/rest/v1/rpc/rva_recovery456_decision';
  const result=await transport(endpoint,{
    method:'POST', redirect:'error', cache:'no-store', credentials:'omit', signal,
    headers:{'Content-Type':'application/json',apikey:anon,Authorization:'Bearer '+reader},
    body:JSON.stringify({p_binding:binding,p_op:op,p_nonce:nonce}),
  });
  let scope,reply;
  if(proof){
    try {
      checkReader();
      checkTime();
      insist(!signal.aborted);
      // Keep the transport observation even when scope validation fails.
      // It can only veto reuse, never supply authority or a stop receipt.
      reply=watchReply(result.headers,guard,identities);
      scope=proofScope(result,binding,endpoint);
    } catch(error) {
      // No decision body is needed once the local authority is lost.
      try { void result.body?.cancel?.().catch(()=>{}); } catch {}
      throw error;
    }
  }
  insist(result.status===200 && !result.redirected &&
    result.headers.get('content-type')?.split(';')[0].trim()==='application/json' &&
    Number(result.headers.get('content-length'))<=32768);
  // Bound chunked responses as well as those with a Content-Length.
  const chunks=[];
  let bytes=0;
  for await (const chunk of result.body) {
    if(proof){
      // Observe changes after each asynchronous boundary, even if the
      // setting would be restored by the time the last fragment arrives.
      checkReader();
      checkTime();
      reply.observe(result.headers);
      insist(chunk instanceof Uint8Array && proofScope(result,binding,endpoint)===scope);
    }
    bytes+=chunk.byteLength;
    insist(!signal.aborted && bytes<=32768);
    // A proof stream can recycle its buffer on the next iteration.
    if(!proof || chunk.byteLength) chunks.push(proof ? Buffer.from(chunk) : chunk);
  }
  insist(!signal.aborted && bytes>0);
  if(proof){
    checkTime();
    reply.observe(result.headers);
    insist(proofScope(result,binding,endpoint)===scope && matchesReaderResponse(result,endpoint,bytes));
  }
  const raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:op==='proof'}).decode(Buffer.concat(chunks));
  const value=op==='proof'?uniqueProofObject(raw,(operation,id)=>{
    insist(operation===op && id===nonce);
    guard.holdGrants();
  }):JSON.parse(raw);
  // A stop can only deny. Reporting it still requires a complete,
  // well-formed receipt matching this exact operation and nonce.
  if(op==='proof' && value?.stopped===true){
    const {revision,policy_digest,stopped_at,committed_at,observed_at}=value;
    const canonical=v=>date(v) && v.length===24;
    insist(exact(value,{nonce,op,enabled:false,stopped:true,revision,policy_digest,
      stopped_at,committed_at,observed_at}) && [2,3].includes(revision) &&
      typeof policy_digest==='string' && /^[a-f0-9]{64}$/.test(policy_digest) &&
      canonical(stopped_at) && canonical(observed_at) && stopped_at<=observed_at &&
      (committed_at===null || (canonical(committed_at) && stopped_at<=committed_at && committed_at<=observed_at)));
    return {value,scope,...reply.evidence(value.policy_digest)};
  }
  insist(typeof value?.policy==='string' && Buffer.byteLength(value.policy)<=8192 &&
    Number.isSafeInteger(value.revision) && value.revision>0 &&
    exact(value,{nonce,op,enabled:true,stopped:false,revision:value.revision,
      policy:value.policy,policy_digest:hash('sha256',value.policy)}));
  return proof?{value,scope,...reply.evidence(value.policy_digest)}:value;
}

// Do not latch client input. Only a trusted local configuration failure
// interrupts this disposable worker. No fallback reader or alternate role.
function localPair(env,context,binding,guard){
  const proof=binding.proof_run!==undefined;
  try {
    // Keep the three identity facts on the same deployment snapshot.
    const deploy=context.deploy;
    insist(context.site?.id===site && deploy?.context==='deploy-preview' &&
      deploy.published===false && deploy.id===binding.deploy);
    if(proof){
      guard.operatorPin(env);
      insist(env.get('RVA_RECOVERY456_DISPOSABLE_RUN')===binding.proof_run);
    }
    if(proof) guard.checkLocalStop(env);
    else insist(env.get('RVA_RECOVERY456_STOP')==='false');
    insist(sandbox(env));
    const reader=env.get('RVA_RECOVERY456_POLICY_READER');
    const anon=env.get('RVA_BILLING_PREVIEW_SUPABASE_ANON_KEY');
    insist(typeof reader==='string' && /^[A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+$/.test(reader) &&
      typeof anon==='string' && /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)?$/.test(anon) && reader!==anon);
    // Local consistency cannot attest to the hosted role or its privileges.
    if(proof) guard.bindReader(hash('sha256',JSON.stringify([binding,reader,anon])),
      binding.proof_run,binding.deploy);
    return {reader,anon};
  } catch(error) {
    if(proof){guard.interrupt();throw new AuthorityHeld();}
    throw error;
  }
}

// Only recheck a worker already bound by an authenticated proof. A local
// interruption must outlive a rejected request. This never starts a read.
export function recheckProofInputs(env,context,build,guard){
  guard.checkLocalStop(env);
  if(!guard.hasReader()) return;
  try {
    const binding=bindingFor(build);
    insist(binding.proof_run);
    localPair(env,context,binding,guard);
  } catch {
    guard.interrupt();
    throw new AuthorityHeld();
  }
}

// Both lanes read the same authority. A proof stamp and an operational
// route are mutually exclusive, even when a caller supplies a valid policy.
export function decisionReader(env,context,build,op,transport,guard){
  const binding=bindingFor(build);
  const proof=op==='proof';
  insist(binding.proof_run ? proof : operations.includes(op));
  if(proof) insist(typeof guard?.bindReader==='function' && typeof guard.interrupt==='function' &&
    typeof guard.operatorPin==='function' && typeof guard.holdGrants==='function' &&
    typeof guard.reserveIdentity==='function' && typeof guard.freshTransport==='function' && typeof guard.checkLocalStop==='function');

  // Disallow echoing the proof's own identities as fresh transport IDs.
  // Keep the local reader inputs in the same closure as the request.
  const pair=()=>localPair(env,context,binding,guard);
  const {reader,anon}=pair();
  const identities=proof?new Set([binding.head,binding.deploy,binding.proof_run,reader,anon]):null;
  function checkReader(){
    const current=pair();
    insist(current.reader===reader && current.anon===anon);
  }
  const read=async()=>{
    checkReader();
    let value;
    try {
      value=await decision(transport,reader,anon,binding,op,guard,checkReader,identities);
    } finally {
      // A rejected or incomplete read must not hide a local interruption.
      if(proof) checkReader();
    }
    if(!proof) checkReader();
    return value;
  };
  return {binding,read};
}

export async function authority(env,context,build,op,transport){
  insist(operations.includes(op));
  const {binding,read}=decisionReader(env,context,build,op,transport);
  const {policy:source,revision,policy_digest}=await read();
  const policy=JSON.parse(source);
  insist(exact(policy?.binding,binding) && policy.revision===revision &&
    Object.keys(policy).every(key=>policyKeys.has(key)));
  const {head,deploy,exercise_id,starts_at,expires_at,allow,actors}=policy;
  insist(build&&build.head===head&&build.deploy===deploy&&/^[a-f0-9]{40}$/.test(head)&&
    /^[a-f0-9]{24}$/.test(deploy)&&uuid(exercise_id)&&operations.includes(op)&&
    date(starts_at)&&date(expires_at)&&allow&&typeof allow==='object'&&!Array.isArray(allow)&&
    Object.entries(allow).every(([k,v])=>permissions.has(k)&&date(v)&&v>starts_at&&v<=expires_at));
  insist(Array.isArray(actors)&&actors.length<=3&&actors.every(a=>uuid(a?.id)&&account(a.email)&&Object.keys(a).length===2)&&
    new Set(actors.map(a=>a.id)).size===actors.length&&new Set(actors.map(a=>a.email)).size===actors.length&&
    actors.filter(a=>a.email.startsWith('member-')).length<=2&&actors.filter(a=>a.email.startsWith('financial-')).length<=1);
  function checkWindow(steps){
    const now=Date.now();
    insist(Date.parse(starts_at)<=now&&now<Date.parse(expires_at));
    if(['identity','webhook','fields','replace','tick','retry','recover'].includes(op)){
      const api=env.get('RVA_RECOVERY456_TEST_API_KEY');
      const signer=env.get('RVA_RECOVERY456_TEST_WEBHOOK_SIGNING_KEY');
      insist(policy.attested===true&&api&&signer&&api!==signer&&
        hash('sha256',api)===policy.api_digest&&hash('sha256',signer)===policy.signing_digest);
    }
    for(const key of [op,...steps]) insist(Object.hasOwn(allow,key)&&Date.parse(allow[key])>now);
  }
  checkWindow([]);
  // The snapshot pins this request. It is never a cached authorization.
  // A failed read invalidates the entire request, including cleanup after
  // uncertain transport. Only later reconciliation may resolve that claim.
  let held=false;
  async function requireOpen(...steps){
    insist(!held);
    checkWindow(steps);
    try {
      const current=await read();
      insist(!held && current.revision===revision && current.policy_digest===policy_digest &&
        current.policy===source);
      checkWindow(steps);
    } catch {
      held=true;
      throw new AuthorityHeld();
    }
  }
  return {
    scope:Object.freeze({exercise_id,head,deploy,op,request_id:randomUUID(),revision,policy_digest}),
    requireOpen,
    actor(email,id){
      const entry=actors.find(a=>a.email===email);
      insist(entry&&(!id||entry.id===id));
      return entry.id;
    },
    delivery(){
      const job=policy.delivery;
      insist(op==='deliver' && job && uuid(job.invoice_id) && uuid(job.attempt_id) && uuid(job.job_id) &&
        ['failure','past_due','resend','success'].includes(job.kind) && Object.keys(job).length===4);
      return Object.freeze({...job,exercise_id});
    },
    operator(request){
      insist(['identity','deliver'].includes(op));
      const token=request.headers.get('authorization')||'';
      const pin=policy[op+'_digest'];
      insist(/^Bearer [0-9a-f]{64}$/.test(token)&&typeof pin==='string'&&/^[0-9a-f]{64}$/.test(pin)&&
        policy.identity_digest!==policy.deliver_digest&&
        timingSafeEqual(hash('sha256',token.slice(7),'buffer'),Buffer.from(pin,'hex')));
    }
  };
}
