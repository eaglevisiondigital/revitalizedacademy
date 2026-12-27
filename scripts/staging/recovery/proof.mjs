// Operator-only decision evidence for a disposable #456 build. This path
// cannot obtain an operational gate, service role or authenticated session.
import {hash,randomUUID,timingSafeEqual} from 'node:crypto';
import {AuthorityHeld,date,decisionReader,exact,uuid} from './authority.mjs';
import {maxWindowMs,proofWindow,uniqueProofObject} from './proof-input.mjs';

function check(ok){if(!ok) throw new AuthorityHeld();}

function grant(value,binding,pin,p){
  const {head,deploy,proof_run:exercise_id}=binding;
  const {revision,policy_digest,nonce}=value;
  const {starts_at,expires_at,allow,actors}=p;
  check(exact(p,{binding:p.binding,head,deploy,exercise_id,revision,starts_at,expires_at,
    allow,actors,proof_digest:pin}) && exact(p.binding,binding) && [1,2].includes(revision) &&
    Array.isArray(actors) && actors.length===0 && exact(allow,{proof:allow?.proof}) &&
    date(starts_at) && date(expires_at) && date(allow.proof) &&
    Date.parse(starts_at)<=Date.now() && Date.now()<Date.parse(allow.proof) &&
    allow.proof.length===24 && allow.proof<=expires_at &&
    Date.parse(expires_at)-Date.parse(starts_at)<=maxWindowMs);
  return {nonce,revision,policy_digest,valid_until:allow.proof};
}

// Each handler serves one frozen build and disposable exercise. Remember
// only reasons to deny. Fresh handlers still depend on the primary database.
// No policy, operator material, positive response or decision nonce is cached.
export function proofGuard(){
  const windowFits=proofWindow();
  let latest,terminal,stopped=false;
  return (value,policy)=>{
    const {revision,policy_digest,stopped_at,committed_at}=value;
    if(value.stopped){
      // Even an incomplete stop receipt closes this handler to grants.
      stopped=true;
      if(latest) check(revision===latest.revision+1 && policy_digest===latest.policy_digest);
      const record={revision,policy_digest,stopped_at,committed_at};
      if(terminal) check(exact(terminal,record));
      terminal=record;
      return;
    }
    check(!stopped);
    if(latest) check(revision>latest.revision ||
      (revision===latest.revision && policy_digest===latest.policy_digest));
    check(windowFits(policy.starts_at,policy.expires_at));
    latest={revision,policy_digest};
  };
}

export async function nonbillingProof(request,env,context,build,transport,worker_id,observe){
  check(uuid(build?.proofRun));
  const token=request.headers.get('authorization')||'';
  const pin=env.get('RVA_RECOVERY456_PROOF_DIGEST');
  check(/^Bearer [a-f0-9]{64}$/.test(token) && typeof pin==='string' && /^[a-f0-9]{64}$/.test(pin) &&
    timingSafeEqual(hash('sha256',token.slice(7),'buffer'),Buffer.from(pin,'hex')));
  const {binding,read}=decisionReader(env,context,build,'proof',transport);
  const reads=[];
  const trace={head:binding.head,deploy:binding.deploy,exercise_id:binding.proof_run,worker_id,
    request_id:randomUUID(),reads};
  const held=()=>({status:403,body:{code:'held',...trace}});
  let first;
  for(let i=0;i<2;i++){
    const value=await read();
    check(pin===env.get('RVA_RECOVERY456_PROOF_DIGEST'));
    if(value.stopped){
      observe(value);
      const {nonce,revision,policy_digest,stopped_at,committed_at,observed_at}=value;
      reads.push({nonce,revision,policy_digest,stopped_at,committed_at,observed_at});
      return held();
    }
    const policy=uniqueProofObject(value.policy);
    reads.push(grant(value,binding,pin,policy));
    observe(value,policy);
    if(first && (value.policy!==first.policy || value.revision!==first.revision ||
        value.policy_digest!==first.policy_digest)) return held();
    first=value;
  }
  return {status:200,body:{code:'proof_allowed',...trace}};
}
