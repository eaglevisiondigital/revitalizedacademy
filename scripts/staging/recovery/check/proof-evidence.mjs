// Offline correlation only. The operator supplies a separate committed-row
// readback. This cannot authenticate the origin of a transcript or grant access.
import stamp from './stamp.cjs';
import {maxWindowMs} from '../proof-input.mjs';

const stages = {first:[1,1], rotation:[1,2], second:[2,2], interrupted:[2,3], warm:[3], cold:[3]};
function shape(value, keys) {
  return value && typeof value==='object' && !Array.isArray(value) &&
    Object.keys(value).length===keys.length && keys.every(k=>Object.hasOwn(value,k));
}
const hex=(s,n)=>typeof s==='string' && s.length===n && /^[a-f0-9]+$/.test(s);
const uuid=s=>typeof s==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s) && /[1-9a-f]/.test(s);
const utc=s=>typeof s==='string' && s.length===24 && Number.isFinite(Date.parse(s)) && new Date(s).toISOString()===s;

export function verifyProof(t) {
  if (!shape(t,[...Object.keys(stages),'commit'])) return false;
  const c=t.commit;
  if (!shape(c,['head','deploy','exercise_id','enabled','revision','policy_digest','stopped_at','committed_at']) ||
      !hex(c.head,40) || !hex(c.deploy,24) || !stamp.disposable(c.exercise_id,c.deploy) || c.enabled!==false || c.revision!==3 ||
      !hex(c.policy_digest,64) || !utc(c.stopped_at) || !utc(c.committed_at) || c.stopped_at>c.committed_at) return false;

  const seen=new Set([c.exercise_id]), grants=new Map();
  function fresh(id) {
    if (!uuid(id) || seen.has(id)) return false;
    seen.add(id);
    return true;
  }
  let worker, lastObserved=c.committed_at;
  for (const [name,revisions] of Object.entries(stages)) {
    const response=t[name], allowed=name==='first'||name==='second';
    if (!shape(response,['status','body']) || response.status!==(allowed?200:403)) return false;
    const b=response.body;
    if (!shape(b,['code','head','deploy','exercise_id','worker_id','request_id','reads']) ||
        b.code!==(allowed?'proof_allowed':'held') || b.head!==c.head || b.deploy!==c.deploy ||
        b.exercise_id!==c.exercise_id || !fresh(b.request_id) ||
        !Array.isArray(b.reads) || b.reads.length!==revisions.length) return false;
    if (name==='first'||name==='cold') {
      if (!fresh(b.worker_id)) return false;
      worker=b.worker_id;
    } else if (b.worker_id!==worker) return false;

    for (const [index,revision] of revisions.entries()) {
      const read=b.reads[index];
      if (read?.revision!==revision || !fresh(read.nonce) || !hex(read.policy_digest,64)) return false;
      if (revision===3) {
        if (!shape(read,['nonce','revision','policy_digest','stopped_at','committed_at','observed_at']) ||
            read.policy_digest!==c.policy_digest || read.stopped_at!==c.stopped_at ||
            read.committed_at!==c.committed_at || !utc(read.observed_at) ||
            read.observed_at<lastObserved || read.observed_at>=grants.get(2).valid_until) return false;
        lastObserved=read.observed_at;
      } else {
        if (!shape(read,['nonce','revision','policy_digest','valid_until']) || !utc(read.valid_until)) return false;
        const prior=grants.get(revision);
        if (prior && (read.policy_digest!==prior.policy_digest || read.valid_until!==prior.valid_until)) return false;
        grants.set(revision,read);
      }
    }
  }
  // All deadlines and terminal observations must be possible within
  // one exercise. An ordered set of timestamps alone is insufficient.
  const times=[grants.get(1).valid_until,grants.get(2).valid_until,c.stopped_at,lastObserved].map(Date.parse);
  return Math.max(...times)-Math.min(...times)<=maxWindowMs &&
    grants.get(1).policy_digest!==c.policy_digest && grants.get(2).policy_digest===c.policy_digest;
}
