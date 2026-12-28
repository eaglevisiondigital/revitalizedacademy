// Operator-only decision evidence for a disposable #456 build. This path
// cannot obtain an operational gate, service role or authenticated session.
import {hash,randomUUID,timingSafeEqual} from 'node:crypto';
import {AuthorityHeld,date,decisionReader,exact,uuid} from './authority.mjs';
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

// Each handler serves one frozen build and disposable exercise. Remember
// only reasons to deny. Fresh handlers still depend on the primary database.
// No policy, operator material, positive response or decision nonce is cached.
export function proofGuard(){
  const windowFits=proofWindow();
  // Denial memory is scoped to this disposable worker. Reserve each
  // optional identifier synchronously before awaiting the reply body.
  // Never evict a previous observation to make another decision possible.
  const transports=new Set();
  function freshTransport(tag){
    if(transports.size>=256) return false;
    if(tag===null) return true;
    if(transports.has(tag)) return false;
    transports.add(tag);
    return true;
  }
  let latest,terminal,lastTerminalTime,stopped=false;
  let readerTag,operatorTag,interrupted=false,lastTime=-Infinity;
  function interrupt(){interrupted=true;}
  // The trusted local stop applies even if the current request will never
  // be authorized. Bad client input alone must not interrupt other reads.
  function checkLocalStop(env){
    if(!interrupted){
      try {
        if(env.get('RVA_RECOVERY456_STOP')==='false') return;
      } catch {
        // No trusted answer is itself an interruption.
      }
      interrupt();
    }
    throw new AuthorityHeld();
  }
  function grantTime(){
    try {
      const now=Date.now();
      check(Number.isSafeInteger(now) && now>=lastTime);
      lastTime=now;
      return now;
    } catch {
      // Loss of the trusted clock cannot become a new permission after
      // recovery. Still permit a fresh, correlated stop observation.
      holdGrants();
      throw new AuthorityHeld();
    }
  }
  function checkFinalGrant(receipt){
    check(!interrupted && !stopped && latest?.revision===receipt.revision &&
      latest.policy_digest===receipt.policy_digest && grantTime()<Date.parse(receipt.valid_until));
  }
  // Keep reading for fresh terminal evidence, never for a new grant.
  function holdGrants(){stopped=true;}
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
  function bindReader(tag){
    readerTag??=tag;
    check(!interrupted && readerTag===tag);
  }
  function observe(value,policy){
    const {revision,policy_digest,stopped_at,committed_at,observed_at}=value;
    if(value.stopped){
      check(stopped && !interrupted && Date.parse(stopped_at)>=lastTime);
      if(latest) check(revision===latest.revision+1 && policy_digest===latest.policy_digest);
      const record={revision,policy_digest,stopped_at,committed_at};
      if(terminal) check(exact(terminal,record) && observed_at>=lastTerminalTime);
      terminal=record;
      lastTerminalTime=observed_at;
      return;
    }
    check(!stopped && !interrupted);
    if(latest) check(revision>latest.revision ||
      (revision===latest.revision && policy_digest===latest.policy_digest));
    check(windowFits(policy.starts_at,policy.expires_at));
    latest={revision,policy_digest};
    return grantTime();
  }
  return {freshTransport,bindReader,hasReader:()=>readerTag!==undefined,interrupt,holdGrants,observe,operatorPin,
    checkLocalStop,checkFinalGrant};
}

export async function nonbillingProof(request,env,context,build,transport,worker_id,guard){
  check(uuid(Object.getOwnPropertyDescriptor(build??{},'proofRun')?.value));
  const token=request.headers.get('authorization')||'';
  const pin=guard.operatorPin(env);
  check(/^Bearer [a-f0-9]{64}$/.test(token) &&
    timingSafeEqual(hash('sha256',token.slice(7),'buffer'),Buffer.from(pin,'hex')));
  const {binding,read}=decisionReader(env,context,build,'proof',transport,guard);
  const reads=[];
  const trace={head:binding.head,deploy:binding.deploy,exercise_id:binding.proof_run,worker_id,
    request_id:randomUUID(),reads};
  const held=()=>({status:403,body:{code:'held',...trace}});
  // Scope belongs to one pair of observations. Check it after observing
  // valid authority so an inconsistent pair cannot erase a rotation or
  // a stop, and never return scope metadata in a receipt.
  let first,firstScope,firstTagged;
  for(let i=0;i<2;i++){
    const {value,scope,consistent,tagged}=await read();
    if(i===0){firstScope=scope;firstTagged=tagged;}
    // An optional transport ID can contradict two independent reads. It
    // never replaces either nonce or grants permission. Apply this check
    // only after retaining any valid higher revision or terminal stop.
    const paired=consistent && scope===firstScope && tagged===firstTagged;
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
  return {status:200,body:{code:'proof_allowed',...trace}};
}
