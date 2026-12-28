'use strict';
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
// Minimum set of known ordinary #456 builds. Earlier failed, retired or
// unlisted builds still need independent coverage at evidence review.
const preserved456=Object.freeze(require('./preserved-456.json'));
// Verified by deployment ID and PR ownership. Some commits occur on
// more than one branch, so a shared commit is not itself an exclusion.
const siblings=new Set([
  '6b2fb44c8d378eec311eec11','6b2fb4a5948beb8cc4236d0e','6b2fbe8d091ca018ddc808d3', // #457
  '6b2fd39a05b56f40f9c57547','6b2fd57a59d534f6b7b62718', // #458
]);
// Compare the bundled rows with the reviewed minimum before issuing any
// stamp. A partial bundle must not free a previously reserved preview.
const reviewed=JSON.stringify([Object.entries(preserved456).sort(),[...siblings].sort()]);
assert.equal(createHash('sha256').update(reviewed).digest('hex'),
  'd0406c17c143ea81fb782d0afc778efe4a11bfaf9a2fdb8addd71fb64425044f',
  'Unverified #456 preview inventory');
// Exclude these public preview identifiers from worker observation evidence.
const siblingIds=Object.freeze([...siblings]);
const sibling=deploy=>siblings.has(deploy);
const exerciseId=run=>typeof run==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(run) &&
  /[1-9a-f]/.test(run);
function preview(deploy,head) {
  return typeof head==='string' && /^[a-f0-9]{40}$/.test(head) && /[1-9a-f]/.test(head) &&
    typeof deploy==='string' && /^[a-f0-9]{24}$/.test(deploy) && /[1-9a-f]/.test(deploy) &&
    !sibling(deploy);
}
function disposable(run,deploy,head) {
  return preview(deploy,head) && exerciseId(run) && !Object.hasOwn(preserved456,deploy);
}
// Read only the named build fields. Inherited values, getters and implicit
// string conversion must never supply an identity or opt into a proof.
function field(e,key) {
  const d=Object.getOwnPropertyDescriptor(e,key);
  if(!d){
    assert(!(key in e),'Inherited preview setting');
    return undefined;
  }
  assert(d.enumerable && typeof d.value==='string','Invalid preview setting');
  return d.value;
}
// Apply the same identity rules to ordinary builds and runtime readers.
function ordinaryStamp(input) {
  assert(Reflect.ownKeys(input).length===2 && !('proofRun' in input),'Invalid ordinary stamp fields');
  const head=field(input,'head'),deploy=field(input,'deploy');
  assert(preview(deploy,head) && (!Object.hasOwn(preserved456,deploy) || preserved456[deploy]===head),
    'Conflicting preview identity');
  return Object.freeze({head,deploy});
}
function proofStamp(input) {
  assert(Reflect.ownKeys(input).length===3,'Unexpected proof stamp fields');
  const head=field(input,'head'),deploy=field(input,'deploy'),proofRun=field(input,'proofRun');
  assert(disposable(proofRun,deploy,head),'Invalid disposable proof stamp');
  return Object.freeze({head,deploy,proofRun});
}
function buildStamp(e) {
  const branch='codex/rva-recovery-test-20261226';
  const source=field(e,'HEAD'),fallback=field(e,'BRANCH');
  const head=field(e,'COMMIT_REF'),deploy=field(e,'DEPLOY_ID');
  assert(field(e,'CONTEXT')==='deploy-preview' && field(e,'REVIEW_ID')==='456' &&
    (source||fallback)===branch &&
    field(e,'SITE_ID')==='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06');
  const proofRun=field(e,'RVA_RECOVERY456_DISPOSABLE_RUN');
  if(proofRun===undefined) return ordinaryStamp({head,deploy});
  assert((source===undefined || source===branch) && (fallback===undefined || fallback===branch),
    'Inconsistent disposable preview branch');
  return proofStamp({head,deploy,proofRun});
}
module.exports=Object.freeze({buildStamp,disposable,ordinaryStamp,proofStamp,preserved456,sibling,siblingIds,exerciseId});
