// Offline correlation only. The review must be recorded independently of the
// six responses and stopped-row readback. No record here grants permission.
import stamp from './stamp.cjs';
import {maxWindowMs,uniqueProofObject} from '../proof-input.mjs';

const stages = {first:[1,1], rotation:[1,2], second:[2,2], interrupted:[2,3], warm:[3], cold:[3]};
function shape(value, keys) {
  return value && typeof value==='object' && !Array.isArray(value) &&
    Object.keys(value).length===keys.length && keys.every(k=>Object.hasOwn(value,k));
}
const hex=(s,n)=>typeof s==='string' && s.length===n && /^[a-f0-9]+$/.test(s);
// Worker, request and decision IDs come from randomUUID(). The separately
// approved exercise ID follows the build stamp's own format.
const generatedId=s=>typeof s==='string' &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(s);
const utc=s=>typeof s==='string' && s.length===24 && Number.isFinite(Date.parse(s)) && new Date(s).toISOString()===s;

function validReview(review) {
  if (!shape(review,['head','deploy','exercise_id','starts_at','expires_at','first','second']) ||
      !stamp.disposable(review.exercise_id,review.deploy,review.head) ||
      !utc(review.starts_at) || !utc(review.expires_at) || review.starts_at>=review.expires_at ||
      Date.parse(review.expires_at)-Date.parse(review.starts_at)>maxWindowMs) return false;
  for (const grant of [review.first,review.second]) {
    if (!shape(grant,['policy_digest','starts_at','expires_at','valid_until']) ||
        !hex(grant.policy_digest,64) || !utc(grant.starts_at) || !utc(grant.expires_at) ||
        !utc(grant.valid_until) || grant.starts_at<review.starts_at ||
        grant.starts_at>=grant.valid_until || grant.valid_until>grant.expires_at ||
        grant.expires_at>review.expires_at) return false;
  }
  return review.first.policy_digest!==review.second.policy_digest;
}

// Use the original UTF-8 records for review. Ordinary JSON.parse would
// discard repeated members and round numeric tokens before correlation.
function readRecord(bytes) {
  if (!(bytes instanceof Uint8Array) || !bytes.byteLength || bytes.byteLength>32768)
    throw new Error('Invalid proof input');
  // Preserve a leading BOM so the strict JSON parser rejects it.
  const raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
  return uniqueProofObject(raw);
}

export function verifyProofRecords(responses,commitBytes,reviewBytes) {
  try {
    const names=Object.keys(stages);
    if (!shape(responses,names)) return false;
    const review=readRecord(reviewBytes);
    const transcript={commit:readRecord(commitBytes)};
    for (const name of names) transcript[name]=readRecord(responses[name]);
    return verifyProof(transcript,review);
  } catch {
    return false;
  }
}

// Structural comparison for trusted in-memory fixtures. It cannot establish
// whether original JSON bytes were unambiguous or came from a trusted source.
export function verifyProof(t,review) {
  if (!validReview(review) || !shape(t,[...Object.keys(stages),'commit'])) return false;
  const c=t.commit;
  if (!shape(c,['head','deploy','exercise_id','enabled','revision','policy_digest','stopped_at','committed_at']) ||
      c.head!==review.head || c.deploy!==review.deploy || c.exercise_id!==review.exercise_id ||
      c.enabled!==false || c.revision!==3 || c.policy_digest!==review.second.policy_digest ||
      !utc(c.stopped_at) || !utc(c.committed_at) || c.stopped_at<review.second.starts_at ||
      c.stopped_at>c.committed_at || c.committed_at>=review.second.valid_until) return false;

  const seen=new Set([c.exercise_id]);
  function fresh(id) {
    if (!generatedId(id) || seen.has(id)) return false;
    seen.add(id);
    return true;
  }
  // Grants are evaluated on the same worker. The stop and its subsequent
  // observations use the database clock. Inconsistent timing is inconclusive.
  let worker, lastGrant=review.starts_at, lastObserved=c.committed_at;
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
            read.observed_at<lastObserved || read.observed_at>=review.second.valid_until) return false;
        lastObserved=read.observed_at;
      } else {
        const expected=revision===1?review.first:review.second;
        if (!shape(read,['nonce','revision','policy_digest','valid_until','observed_at']) ||
            read.policy_digest!==expected.policy_digest || read.valid_until!==expected.valid_until ||
            !utc(read.observed_at) || read.observed_at<lastGrant || read.observed_at>c.stopped_at ||
            read.observed_at<expected.starts_at || read.observed_at>=expected.valid_until) return false;
        // Expiry must not explain the interrupted revision-one request.
        if (name==='rotation' && read.observed_at>=review.first.valid_until) return false;
        lastGrant=read.observed_at;
      }
    }
  }
  return true;
}
