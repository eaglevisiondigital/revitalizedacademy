// Offline correlation only. The review must be recorded independently of the
// six responses and stopped-row readback. No record here grants permission.
import {hash} from 'node:crypto';
import {types} from 'node:util';
import stamp from './stamp.cjs';
import {maxWindowMs,uniqueProofObject} from '../proof-input.mjs';

const stages = {first:[1,1], rotation:[1,2], second:[2,2], interrupted:[2,3], warm:[3], cold:[3]};
function shape(value, keys) {
  return value && typeof value==='object' && !types.isProxy(value) && !Array.isArray(value) &&
    Reflect.ownKeys(value).length===keys.length && keys.every(k=>{
      const d=Object.getOwnPropertyDescriptor(value,k);
      return d?.enumerable && Object.hasOwn(d,'value');
    });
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
  checkBytes(bytes);
  // Preserve a leading BOM so the strict JSON parser rejects it.
  const raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
  return uniqueProofObject(raw);
}

function matchesRecords(responses,commitBytes,review,through,reserved=[],series) {
  const names=Object.keys(stages);
  if (!shape(responses,names)) return false;
  const originals=[commitBytes,...names.map(name=>responses[name])].map(snapshot);
  const transcript={commit:readRecord(originals[0])};
  names.forEach((name,i)=>{transcript[name]=readRecord(originals[i+1]);});
  if(series && reserved.some(id=>series.used.has(id))) return false;
  if(!verifyProof(transcript,review,series?[...reserved,...series.used]:reserved) ||
      (through!==undefined && transcript.cold.body.reads[0].observed_at>through)) return false;
  if(series){
    for(const name of names){
      const {worker_id,request_id,reads}=transcript[name].body;
      series.used.add(worker_id);
      series.used.add(request_id);
      for(const read of reads) series.used.add(read.nonce);
    }
    if(series.audit) series.audit.push(transcript);
    series.firstAt=transcript.first.body.reads[0].observed_at;
    series.entries.push(originals.map(sha));
  }
  return true;
}

export function verifyProofRecords(responses,commitBytes,reviewBytes) {
  try {
    return matchesRecords(responses,commitBytes,readRecord(reviewBytes));
  } catch {
    return false;
  }
}

// Hash exactly the snapshot that is parsed. The inventory digest must come
// from a separate review, never from an assertion inside the transcript.
const sha=bytes=>hash('sha256',bytes);
function checkBytes(bytes){
  if(!types.isUint8Array(bytes) || ['buffer','length','byteLength','byteOffset'].some(k=>Object.hasOwn(bytes,k)) ||
     types.isSharedArrayBuffer(bytes.buffer) || !bytes.byteLength || bytes.byteLength>32768)
    throw new Error('Invalid proof input');
}
function snapshot(bytes) {
  checkBytes(bytes);
  return new Uint8Array(bytes);
}

function complete(ledger){
  return shape(ledger,['complete','next','total','records']) && ledger.complete===true &&
    ledger.next===null && Array.isArray(ledger.records) && ledger.records.length===ledger.total;
}

// These are two independent lists from the review, not assertions on the
// submitted stamps. Include abandoned reservations even without a deploy.
function matchesCoverage(source,deploys){
  const {deployments,exercises}=source;
  if(deployments.total!==deploys.size) return false;
  const reservations=new Map();
  for(const row of exercises.records){
    if(!shape(row,['proofRun','deploy']) || !stamp.exerciseId(row.proofRun) ||
        reservations.has(row.proofRun)) return false;
    if(row.deploy!==null && deploys.get(row.deploy)?.proofRun!==row.proofRun) return false;
    reservations.set(row.proofRun,row.deploy);
  }
  // Consume each exact deployment once. Distinct rebuilds may share a head.
  for(const row of deployments.records){
    if(!shape(row,['head','deploy','proofRun','published_at']) || row.published_at!==null) return false;
    const expected=deploys.get(row.deploy);
    if(!expected || row.head!==expected.head || row.proofRun!==expected.proofRun ||
        (row.proofRun!==null && reservations.get(row.proofRun)!==row.deploy)) return false;
    deploys.delete(row.deploy);
  }
  return deploys.size===0;
}

function scoped(source,fields){
  return shape(source,['version','repository','pr','branch','site','context','project','through',...fields]) &&
    source.version===1 && source.repository==='eaglevisiondigital/revitalizedacademy' &&
    source.pr===456 && source.branch==='codex/rva-recovery-test-20261226' &&
    source.site==='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' && source.context==='deploy-preview' &&
    source.project==='nqijwrtgnivvkocwqkmh' && utc(source.through);
}

function scopedSource(source,buildHash,reviewHash,review){
  return scoped(source,['build_sha256','review_sha256','deployments','exercises']) &&
    source.build_sha256===buildHash && source.review_sha256===reviewHash &&
    source.through<=review.expires_at &&
    complete(source.deployments) && complete(source.exercises);
}

// A later export and its inventory may agree with each other while both
// omit an earlier build. Require the separately retained pre-exercise
// register to account for the entire history except the new candidate.
function matchesRegister(register,review,build,deploys,unbuilt){
  if(!scoped(register,['complete','next','total','records']) ||
      !utc(review.starts_at) || register.through>=review.starts_at ||
      register.complete!==true || register.next!==null || !Array.isArray(register.records) ||
      register.total!==register.records.length || register.total!==deploys.size-1+unbuilt.length) return false;
  const retired=new Set(unbuilt);
  deploys.delete(build.deploy);
  for(const row of register.records){
    if(!shape(row,['head','deploy','proofRun','published_at']) || row.published_at!==null) return false;
    if(row.deploy===null){
      if(row.head!==null || !retired.delete(row.proofRun)) return false;
    }else{
      const expected=deploys.get(row.deploy);
      if(!expected || row.head!==expected.head || row.proofRun!==expected.proofRun) return false;
      deploys.delete(row.deploy);
    }
  }
  return !deploys.size && !retired.size;
}

// Compare against an independently preserved earlier snapshot as well.
// The newer register has already been fully validated. Its records can
// grow or change order, but a previous observation cannot disappear,
// including a retired exercise that never acquired a deployment ID.
function preservesCheckpoint(saved,register){
  if(!scoped(saved,['complete','next','total','records']) || saved.through>=register.through ||
     saved.complete!==true || saved.next!==null || !Array.isArray(saved.records) ||
     saved.total!==saved.records.length || !saved.total || saved.total>register.total) return false;
  return retainsRows(saved,register);
}

function retainsRows(saved,register){
  const tuple=r=>JSON.stringify([r.head,r.deploy,r.proofRun,r.published_at]);
  const remaining=new Set(register.records.map(tuple));
  return saved.records.every(row=>shape(row,['head','deploy','proofRun','published_at']) &&
    remaining.delete(tuple(row)));
}

// Compare newest to oldest. Each step must retain every earlier observation,
// including one lost in the middle and restored in the final export.
function preservesHistory(bytes,pin,register,series){
  if(!hex(pin,64) || types.isProxy(bytes)) return false;
  if(!Array.isArray(bytes)){
    const saved=pinnedRecord(bytes,pin);
    series?.observations.push(saved);
    return preservesCheckpoint(saved,register);
  }
  if(Object.getPrototypeOf(bytes)!==Array.prototype || bytes.length<2 || bytes.length>32 ||
     Reflect.ownKeys(bytes).length!==bytes.length+1) return false;
  const copies=[];
  for(let i=0;i<bytes.length;i++){
    const field=Object.getOwnPropertyDescriptor(bytes,i);
    if(!field?.enumerable || !Object.hasOwn(field,'value')) return false;
    copies.push(snapshot(field.value));
  }
  if(pin!==sha(JSON.stringify(['rva456-checkpoints-v1',copies.map(sha)]))) return false;
  let later=register;
  for(let i=copies.length-1;i>=0;i--){
    const earlier=readRecord(copies[i]);
    if(!preservesCheckpoint(earlier,later)) return false;
    series?.observations.push(earlier);
    later=earlier;
  }
  return true;
}

function matchesInventory(build,history,source,pin,register,review,registerPin,checkpointPin) {
  const required=new Set(Object.keys(stamp.preserved456));
  if(types.isProxy(history) || !Array.isArray(history) || Object.getPrototypeOf(history)!==Array.prototype ||
     history.length>=32768 ||
     history.length<required.size || Reflect.ownKeys(history).length!==history.length+1) return false;
  const deploys=new Map([[build.deploy,build]]),exercises=new Set([build.proofRun]),digests=[];
  const count=history.length;
  for(let i=0;i<count;i++){
    const d=Object.getOwnPropertyDescriptor(history,i);
    if(!d?.enumerable || !Object.hasOwn(d,'value')) return false;
    const bytes=snapshot(d.value);
    const prior=readRecord(bytes);
    const {head,deploy}=prior;
    if(!hex(head,40) || !/[1-9a-f]/.test(head) || !hex(deploy,24) || !/[1-9a-f]/.test(deploy) ||
       stamp.sibling(deploy) || deploys.has(deploy)) return false;
    if(required.delete(deploy) && stamp.preserved456[deploy]!==head) return false;
    let proofRun=null;
    if(!shape(prior,['head','deploy'])){
      proofRun=stamp.proofStamp(prior).proofRun;
      if(exercises.has(proofRun)) return false;
      exercises.add(proofRun);
    }
    deploys.set(deploy,{head,proofRun});
    digests.push(sha(bytes));
  }
  if(required.size!==0 || !matchesCoverage(source,new Map(deploys))) return false;
  // Ordered stamps already commit to every deployed exercise. Reservations
  // without a build must survive a second export, even if its total changes.
  const unbuilt=source.exercises.records.filter(row=>row.deploy===null).map(row=>row.proofRun).sort();
  // Link the reviewed inventory to the exact retained register. Comparing
  // rows alone cannot distinguish two exports with different cutoffs.
  return pin===sha(JSON.stringify(['rva456-history-v5',checkpointPin,registerPin,source.through,source.build_sha256,
    source.review_sha256,count,digests,unbuilt])) &&
    matchesRegister(register,review,build,deploys,unbuilt);
}

function pinnedRecord(bytes,pin){
  const original=snapshot(bytes);
  if(!hex(pin,64) || sha(original)!==pin) throw new Error('Unverified proof record');
  return readRecord(original);
}

// Disconnected comparison only. This does not reserve an exercise, prove
// that the source archive was complete or authorize a hosted operation.
function matchesUse(responses,commitBytes,reviewBytes,buildBytes,priorBuilds,inventoryPin,
    coverageBytes,coveragePin,registerBytes,registerPin,checkpointBytes,checkpointPin,series) {
  try {
    if(!hex(inventoryPin,64) || !hex(checkpointPin,64)) return false;
    const register=pinnedRecord(registerBytes,registerPin);
    const source=pinnedRecord(coverageBytes,coveragePin);
    const current=snapshot(buildBytes),plan=snapshot(reviewBytes);
    const build=stamp.proofStamp(readRecord(current));
    const review=readRecord(plan);
    if(build.deploy!==review.deploy || build.head!==review.head ||
       build.proofRun!==review.exercise_id) return false;
    if(!scopedSource(source,sha(current),sha(plan),review) ||
       !matchesInventory(build,priorBuilds,source,inventoryPin,register,review,registerPin,checkpointPin) ||
       !preservesHistory(checkpointBytes,checkpointPin,register,series) ||
       !matchesRecords(responses,commitBytes,review,source.through,
         source.exercises.records.map(row=>row.proofRun),series)) return false;
    if(series){
      if(series.last && series.last>=register.through) return false;
      series.last=source.through;
      // Final coverage includes the just-consumed preview, plus reservations
      // that never received any build. Both must survive subsequent reviews.
      const records=[...source.deployments.records];
      for(const {deploy,proofRun} of source.exercises.records){
        if(deploy===null) records.push({head:null,deploy:null,proofRun,published_at:null});
      }
      // The first allowed observation already names this build. A checkpoint
      // inside the review window cannot postpone it until the final export.
      const observed={...register,through:series.firstAt,total:records.length,records};
      series.observations.push(register,observed,{...observed,through:source.through});
      series.entries.at(-1).unshift(inventoryPin,coveragePin);
    }
    return true;
  } catch {
    return false;
  }
}

export function verifyProofUse(...args){
  return args.length===12 && matchesUse(...args);
}

// Copy data properties only. A missing run, sparse tuple or extra field
// must never be silently skipped while reconstructing the reviewed order.
function dense(input,min,max){
  if(types.isProxy(input) || !Array.isArray(input) || Object.getPrototypeOf(input)!==Array.prototype ||
     input.length<min || input.length>max || Reflect.ownKeys(input).length!==input.length+1)
    throw new Error('Invalid proof sequence');
  return Array.from({length:input.length},(_,i)=>{
    const field=Object.getOwnPropertyDescriptor(input,i);
    if(!field?.enumerable || !Object.hasOwn(field,'value')) throw new Error('Missing proof record');
    return field.value;
  });
}

// An independently retained minimum can include a build omitted from every
// complete export or a reservation abandoned without a build. It never
// asserts completeness. Every observation needs a covering full snapshot.
function coversMinimum(minimum,ordered){
  if(!scoped(minimum,['kind','total','records']) || minimum.kind!=='observed-minimum' ||
     minimum.through>ordered.at(-1).through || !Array.isArray(minimum.records) ||
     !minimum.records.length || minimum.total!==minimum.records.length) return false;
  const deployments=new Set(),reservations=new Set(),bySnapshot=new Map();
  for(const record of minimum.records){
    if(!shape(record,['observed_at','head','deploy','proofRun','published_at']) ||
       !utc(record.observed_at) || record.observed_at>minimum.through) return false;
    const {observed_at,...row}=record;
    if(row.deploy!==null){
      if(deployments.has(row.deploy)) return false;
      deployments.add(row.deploy);
    }
    if(row.proofRun!==null){
      if(reservations.has(row.proofRun)) return false;
      reservations.add(row.proofRun);
    }
    // Full snapshots have already been validated as cumulative. Membership
    // in the first one at or after the observation covers all later ones.
    const snapshot=ordered.find(s=>s.through>=observed_at);
    if(!snapshot) return false;
    if(!bySnapshot.has(snapshot)) bySnapshot.set(snapshot,[]);
    bySnapshot.get(snapshot).push(row);
  }
  for(const [snapshot,records] of bySnapshot){
    if(!retainsRows({records},snapshot)) return false;
  }
  return true;
}

// Compare independently retained digests against each exact request
// and nonce, across warm and cold workers and across exercises. Never
// infer a missing transport ID from the decision nonce or worker ID.
function matchesTransports(files,series){
  // The independently recorded IDs must be distinct from values that can
  // be copied from the complete review, even a later exercise or a retired
  // reservation. The last cumulative snapshot must cover every earlier row.
  const transcripts=series.audit;
  const seen=new Set(Array.from(series.used,sha));
  // Keep the same public-ID exclusions as the worker. Sibling deploys
  // cannot appear as #456 inventory rows, even in a complete register.
  for(const id of stamp.siblingIds) seen.add(sha(id));
  // A copied policy digest (or its hash) is not independent transport
  // evidence, even if it belongs to a later decision in another worker.
  for(const t of transcripts){
    for(const name of Object.keys(stages)){
      for(const {policy_digest} of t[name].body.reads){
        seen.add(policy_digest);
        seen.add(sha(policy_digest));
      }
    }
  }
  for(const row of series.observations.at(-1).records){
    for(const id of [row.head,row.deploy,row.proofRun]) if(id!==null) seen.add(sha(id));
  }
  return files.every((bytes,i)=>{
    const trace=readRecord(bytes),t=transcripts[i];
    if(!shape(trace,['version','head','deploy','exercise_id','reads']) ||
        trace.version!==1 || trace.head!==t.commit.head || trace.deploy!==t.commit.deploy ||
        trace.exercise_id!==t.commit.exercise_id || !Array.isArray(trace.reads)) return false;
    let next=0;
    for(const name of Object.keys(stages)){
      const {worker_id,request_id,reads}=t[name].body;
      for(const {nonce} of reads){
        const row=trace.reads[next++];
        if(!shape(row,['worker_id','request_id','nonce','transport_sha256']) ||
           worker_id!==row.worker_id || request_id!==row.request_id || nonce!==row.nonce) return false;
        const id=row.transport_sha256;
        if(!hex(id,64) || !/[1-9a-f]/.test(id) || seen.has(id)) return false;
        seen.add(id);
      }
    }
    return next===trace.reads.length;
  });
}

// Independent full snapshots fill gaps between the exercises. They do
// not extend the trusted cutoff. Every row must survive into the latest
// validated inventory, including reservations with no deployment.
function addRegisters(files,series){
  const last=series.observations.at(-1);
  let previous;
  for(const bytes of files){
    const r=readRecord(bytes);
    if(!scoped(r,['complete','next','total','records']) || r.complete!==true ||
        r.next!==null || !Array.isArray(r.records) || !r.records.length ||
        r.records.length!==r.total || r.through>series.last ||
        (previous && previous>=r.through) ||
        !retainsRows(r,last)) return false;
    series.observations.push(r);
    previous=r.through;
  }
  return true;
}

// Offline only. Each tuple has the same arguments as verifyProofUse.
// Replay every reviewed observation, even checkpoints shared by several
// completed exercises. A final export alone can hide a temporary omission.
function compareReviews(bundles,sequencePin,observationBytes,audit,retain=false){
  let retained;
  try {
    if(!hex(sequencePin,64)) return false;
    // A series of partial files is never flattened into its latest member.
    // Pin original file boundaries and order independently of the exercises.
    const multiple=Array.isArray(observationBytes);
    const files=multiple?dense(observationBytes,2,16).map(snapshot):
      observationBytes===undefined?[]:[snapshot(observationBytes)];
    const series={used:new Set(),observations:[],entries:[],audit:audit?[]:null};
    for(const bundle of dense(bundles,files.length?1:2,16)){
      if(!matchesUse(...dense(bundle,12,12),series)) return false;
    }
    const fileHashes=files.map(sha);
    const domain=multiple?['rva456-observed-history-v1',fileHashes,series.entries]:
      files.length?['rva456-observed-v1',fileHashes[0],series.entries]:
      ['rva456-sequence-v1',series.entries];
    const basePin=sha(JSON.stringify(domain));
    if(audit){
      if(!multiple) return false;
      const registers=dense(audit.registers,1,16).map(snapshot);
      const count=series.entries.length;
      const traces=dense(audit.traces,count,count).map(snapshot);
      const registerHashes=registers.map(sha),traceHashes=traces.map(sha);
      const full=['rva456-audit-v1',basePin,registerHashes,traceHashes];
      if(sequencePin!==sha(JSON.stringify(full)) || !matchesTransports(traces,series) ||
          !addRegisters(registers,series)) return false;
      // Use only digests from the snapshots checked above. Never reread
      // caller-owned buffers during a second-period comparison.
      if(retain) retained=[series.entries.map(e=>sha(JSON.stringify(e))),
        fileHashes,registerHashes,traceHashes];
    }else if(sequencePin!==basePin) return false;
    const ordered=series.observations.sort((a,b)=>a.through<b.through?-1:a.through>b.through?1:0);
    for(let i=1;i<ordered.length;i++){
      const earlier=ordered[i-1],later=ordered[i];
      if(earlier.through===later.through){
        // Identical cutoffs require identical sets, irrespective of row order.
        if(earlier.total!==later.total || !retainsRows(earlier,later)) return false;
      } else if(!preservesCheckpoint(earlier,later)) return false;
    }
    // A later partial capture may overlap or be disjoint. Test each
    // observation at its own time, including the earliest report of a row.
    let previous;
    for(const bytes of files){
      const minimum=readRecord(bytes);
      if(!coversMinimum(minimum,ordered) || (previous && previous>=minimum.through)) return false;
      previous=minimum.through;
    }
    return retain?retained:true;
  } catch {
    return false;
  }
}

export function verifyProofSequence(bundles,sequencePin){
  return arguments.length===2 && compareReviews(bundles,sequencePin);
}

// Keep explicitly observed evidence distinct from sequence-only review.
// A missing file or an older digest cannot fall back to a weaker comparison.
export function verifyObservedSequence(bundles,observationBytes,reviewPin){
  return arguments.length===3 && observationBytes!==undefined &&
    compareReviews(bundles,reviewPin,observationBytes);
}

// A separately pinned offline audit. No fallback to partial-only review
// when a register, a worker observation or the independent pin is absent.
export function verifyObservedAudit(bundles,files,registers,traces,reviewPin){
  return arguments.length===5 && compareReviews(bundles,reviewPin,files,{registers,traces});
}

// Offline append check. Each packet contains exercises, partial observations,
// full registers and worker traces, in that order. Both seals must have
// been retained independently. This compares observed records only and
// cannot identify an event missing from both review periods.
export function verifyObservedExtension(prior,priorPin,current,currentPin){
  if(arguments.length!==4) return false;
  function review(packet,pin){
    const [runs,files,registers,traces]=dense(packet,4,4);
    return compareReviews(runs,pin,files,{registers,traces},true);
  }
  try {
    const earlier=review(prior,priorPin);
    if(!earlier) return false;
    const later=review(current,currentPin);
    return !!later && later[0].length>earlier[0].length &&
      earlier.every((list,i)=>list.every((digest,j)=>digest===later[i][j]));
  } catch {
    return false;
  }
}

// Structural comparison for trusted in-memory fixtures. It cannot establish
// whether original JSON bytes were unambiguous or came from a trusted source.
export function verifyProof(t,review,reserved=[]) {
  if (!validReview(review) || !shape(t,[...Object.keys(stages),'commit'])) return false;
  const c=t.commit;
  if (!shape(c,['head','deploy','exercise_id','enabled','revision','policy_digest','stopped_at','committed_at']) ||
      c.head!==review.head || c.deploy!==review.deploy || c.exercise_id!==review.exercise_id ||
      c.enabled!==false || c.revision!==3 || c.policy_digest!==review.second.policy_digest ||
      !utc(c.stopped_at) || !utc(c.committed_at) || c.stopped_at<review.second.starts_at ||
      c.stopped_at>c.committed_at || c.committed_at>=review.second.valid_until) return false;

  const seen=new Set([c.exercise_id,...reserved]);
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
