// Operator-only decision evidence for a disposable #456 build. This path
// cannot obtain an operational gate, service role or authenticated session.
import {hash,randomUUID,timingSafeEqual} from 'node:crypto';
import stamp from './check/stamp.cjs';
import {AuthorityHeld,date,decisionReader,exact,recheckProofInputs,uuid} from './authority.mjs';
import {maxWindowMs,proofWindow,uniqueProofObject} from './proof-input.mjs';

function check(ok){if(!ok) throw new AuthorityHeld();}

function grant(value,binding,pin,p,guard){
  const {head,deploy,proof_run:exercise_id}=binding;
  const {revision,policy_digest,nonce}=value;
  const {starts_at,expires_at,allow,actors}=p;
  check(exact(p,{binding:p.binding,head,deploy,exercise_id,revision,starts_at,expires_at,
    allow,actors,proof_digest:pin}) && exact(p.binding,binding) && [1,2].includes(revision) &&
    Array.isArray(actors) && actors.length===0 && exact(allow,{proof:allow?.proof}) &&
    date(starts_at) && date(expires_at) && date(allow.proof) &&
    Date.parse(starts_at)<Date.parse(allow.proof) &&
    allow.proof.length===24 && allow.proof<=expires_at &&
    Date.parse(expires_at)-Date.parse(starts_at)<=maxWindowMs);
  // Only a structurally valid, bound policy can raise the revision floor.
  // Observe it before testing expiry so an expired rotation cannot restore
  // the older permission. Neither observation alone permits a grant.
  const now=guard.observe(value,p);
  check(Date.parse(starts_at)<=now && now<Date.parse(allow.proof));
  return {nonce,revision,policy_digest,valid_until:allow.proof,observed_at:new Date(now).toISOString()};
}

// One denial history per authenticated disposable exercise within this
// loaded module. A separately loaded runtime has no shared memory.
// Never evict a previous observation or cache a grant, token or nonce.
const exercises=new Map(),deployments=new Set(),seenTransports=new Set();
const maxExercises=1024, maxTransports=256;
const digest=id=>hash('sha256',id);
// Keep identity exclusions separate from the observed transport quota.
// A failed or pending request also consumes its identity. Never evict it.
// At most four new digests per read (worker, request, nonce, policy)
// plus five binding identities per exercise and the independently reviewed minimum.
const excluded=new Set([...Object.entries(stamp.preserved456).flat(),...stamp.siblingIds].map(digest));
const maxExcluded=excluded.size+maxExercises*(5+4*maxTransports);
function exclude(id){
  const tag=digest(id);
  check(excluded.size<maxExcluded);
  excluded.add(tag);
  return !seenTransports.has(tag);
}

// Link the last receipt to its request only until synchronous delivery.
// Neither response tags nor the verifier become part of the receipt.
const pendingPairs=new WeakMap();
const independent=tags=>tags.every(tag=>tag===null || (seenTransports.has(tag) && !excluded.has(tag)));

export function proofGuard(){
  let history,operatorTag,workerTag,interrupted=false;

  function bindReader(tag,run,deploy){
    check(!interrupted && operatorTag && typeof tag==='string' &&
      /^[a-f0-9]{64}$/.test(tag) && /[1-9a-f]/.test(tag) && uuid(run) && typeof deploy==='string' &&
      /^[a-f0-9]{24}$/.test(deploy) && /[1-9a-f]/.test(deploy));
    let existing=exercises.get(run);
    if(!existing){
      // A valid caller binds both directions before any asynchronous read.
      // An abandoned or stopped run never frees its deployment.
      check(!history && exercises.size<maxExercises && !deployments.has(deploy) && !excluded.has(digest(run)));
      check(exclude(run) && exclude(deploy));
      // Exclude the aggregate reader binding and the operator pin. The
      // operator tag already is the digest of that pin.
      exclude(tag);
      check(excluded.size<maxExcluded);
      excluded.add(operatorTag);
      existing={tag,operatorTag,deploy,count:0,windowFits:proofWindow(),
        lastTime:-Infinity,stopped:false,localStop:false};
      deployments.add(deploy);
      exercises.set(run,existing);
    }
    check(!existing.localStop && existing.deploy===deploy &&
      existing.tag===tag && existing.operatorTag===operatorTag &&
      (!history || history===existing));
    history=existing;
  }
  // One bounded denial set for this module. Even an ID rejected after
  // the per-exercise limit cannot become fresh on another exercise.
  function freshTransport(tag){
    if(!history || excluded.size>=maxExcluded || seenTransports.size>=maxExercises*maxTransports) return false;
    if(tag!==null){
      if(typeof tag!=='string' || !/^[a-f0-9]{64}$/.test(tag) || seenTransports.has(tag)) return false;
      if(excluded.has(tag)) return false;
      seenTransports.add(tag);
    }
    if(history.count>=maxTransports) return false;
    if(tag!==null) history.count++;
    return true;
  }
  function interrupt(){interrupted=true;}
  // The trusted local stop applies even if the current request will never
  // be authorized. Bad client input alone must not interrupt other reads.
  function checkLocalStop(env){
    if(!interrupted && !history?.localStop){
      try {
        if(env.get('RVA_RECOVERY456_STOP')==='false') return;
      } catch {
        // No trusted answer is itself an interruption.
      }
      if(history) history.localStop=true;
      interrupt();
    }
    throw new AuthorityHeld();
  }
  function grantTime(){
    try {
      const now=Date.now();
      check(Number.isSafeInteger(now) && now>=history.lastTime);
      history.lastTime=now;
      return now;
    } catch {
      // Loss of the trusted clock cannot become a new permission after
      // recovery. Still permit a fresh, correlated stop observation.
      holdGrants();
      throw new AuthorityHeld();
    }
  }
  function checkFinalGrant(receipt){
    const pair=pendingPairs.get(receipt);
    check(pair?.owner===checkFinalGrant);
    pendingPairs.delete(receipt);
    // Consume first, even when trusted local inputs changed after the
    // second read. This check performs no new decision or network read.
    pair.recheck();
    const {stopped,latest}=history;
    check(independent(pair.tags));
    check(!interrupted && !history.localStop && !stopped && latest?.revision===receipt.revision &&
      latest.policy_digest===receipt.policy_digest && grantTime()<Date.parse(receipt.valid_until));
  }
  // Keep reading for fresh terminal evidence, never for a new grant.
  function holdGrants(){history.stopped=true;}
  // Bind only the trusted local setting. Caller authentication stays
  // outside this check so a bad bearer cannot interrupt a healthy worker.
  function operatorPin(env){
    check(!interrupted);
    try {
      const pin=env.get('RVA_RECOVERY456_PROOF_DIGEST');
      check(typeof pin==='string' && /^[a-f0-9]{64}$/.test(pin));
      const tag=hash('sha256',pin);
      operatorTag??=tag;
      check(operatorTag===tag);
      return pin;
    } catch {
      interrupt();
      throw new AuthorityHeld();
    }
  }
  function observe(value,policy){
    const {revision,policy_digest,stopped_at,committed_at,observed_at}=value;
    const {latest,terminal,stopped,lastTime,lastTerminalTime}=history;
    if(value.stopped){
      check(stopped && !interrupted && Date.parse(stopped_at)>=lastTime);
      if(latest) check(revision===latest.revision+1 && policy_digest===latest.policy_digest);
      const record={revision,policy_digest,stopped_at,committed_at};
      if(terminal) check(exact(terminal,record) && observed_at>=lastTerminalTime);
      history.terminal=record;
      history.lastTerminalTime=observed_at;
      return;
    }
    check(!stopped && !interrupted);
    if(latest) check(revision>latest.revision ||
      (revision===latest.revision && policy_digest===latest.policy_digest));
    check(history.windowFits(policy.starts_at,policy.expires_at));
    history.latest={revision,policy_digest};
    return grantTime();
  }
  // reviewHandler generates one worker ID per guard. Bind it before
  // the first asynchronous read, even if that read never completes.
  // The existing bounded set also keeps retired workers and earlier
  // exercise, request and nonce identities unavailable for reassignment.
  function bindWorker(id){
    check(history && !interrupted);
    if(workerTag!==undefined){
      if(uuid(id) && digest(id)===workerTag) return;
      interrupt();
      throw new AuthorityHeld();
    }
    check(uuid(id) && !excluded.has(digest(id)));
    reserveIdentity(id);
    workerTag=digest(id);
  }
  function reserveIdentity(id){
    check(history && typeof id==='string' && exclude(id));
  }
  return {reserveIdentity,freshTransport,bindReader,bindWorker,hasReader:()=>history!==undefined,interrupt,holdGrants,observe,operatorPin,
    checkLocalStop,checkFinalGrant};
}

export async function nonbillingProof(request,env,context,build,transport,worker_id,guard){
  check(uuid(Object.getOwnPropertyDescriptor(build??{},'proofRun')?.value));
  const token=request.headers.get('authorization')||'';
  const pin=guard.operatorPin(env);
  check(/^Bearer [a-f0-9]{64}$/.test(token) &&
    timingSafeEqual(hash('sha256',token.slice(7),'buffer'),Buffer.from(pin,'hex')));
  const {binding,read}=decisionReader(env,context,build,'proof',transport,guard);
  guard.bindWorker(worker_id);
  const reads=[],tags=[];
  const trace={head:binding.head,deploy:binding.deploy,exercise_id:binding.proof_run,worker_id,
    request_id:randomUUID(),reads};
  guard.reserveIdentity(binding.head);
  guard.reserveIdentity(trace.request_id);
  // All trace and observation fields are scalar except the read array.
  // Seal each level before exposing either a held or successful handoff.
  function finish(status,code){
    for(const observation of reads) Object.freeze(observation);
    Object.freeze(reads);
    return Object.freeze({status,body:Object.freeze({code,...trace})});
  }
  const held=()=>finish(403,'held');
  // Scope belongs to one pair of observations. Check it after observing
  // valid authority so an inconsistent pair cannot erase a rotation or
  // a stop, and never return scope metadata in a receipt.
  let first,firstScope,firstTagged;
  for(let i=0;i<2;i++){
    const {value,scope,consistent,tagged,tag}=await read();
    tags.push(tag);
    if(i===0){firstScope=scope;firstTagged=tagged;}
    // An optional transport ID can contradict two independent reads. It
    // never replaces either nonce or grants permission. Apply this check
    // only after retaining any valid higher revision or terminal stop.
    exclude(value.policy_digest);
    const paired=consistent && independent(tags) && scope===firstScope && tagged===firstTagged;
    check(pin===guard.operatorPin(env));
    if(value.stopped){
      guard.observe(value);
      check(paired);
      const {nonce,revision,policy_digest,stopped_at,committed_at,observed_at}=value;
      reads.push({nonce,revision,policy_digest,stopped_at,committed_at,observed_at});
      return held();
    }
    const policy=uniqueProofObject(value.policy);
    reads.push(grant(value,binding,pin,policy,guard));
    check(paired);
    if(first && (value.policy!==first.policy || value.revision!==first.revision ||
        value.policy_digest!==first.policy_digest)) return held();
    first=value;
  }
  const result=finish(200,'proof_allowed');
  pendingPairs.set(reads.at(-1),{owner:guard.checkFinalGrant,tags,
    recheck:()=>recheckProofInputs(env,context,build,guard)});
  return result;
}
