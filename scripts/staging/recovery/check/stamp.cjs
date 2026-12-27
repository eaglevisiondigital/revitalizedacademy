'use strict';
const assert=require('node:assert/strict');
const preserved=new Set(['6b3109c2b5f99f7342634087','6b312f28a4105f674435abd3','6b31437af0ac577e72b4f60c','6b31568fe07c6a56efb02878',
  '6b315ec0501ce6c2482a774b','6b316854f3d2796f4f1f31f3','6b317176e4480a1a3ce8c581',
  '6b317af1f0ac577e72c7c54f','6b31855643ae95ec752047f9','6b31904ad78e30ad93cd3851',
  '6b319740d8de4a1e26d4bb0f',
  // Independent event and reporting previews on the same site.
  '6b2fbe8d091ca018ddc808d3','6b2fd57a59d534f6b7b62718']);
function disposable(run,deploy,head) {
  return typeof head==='string' && /^[a-f0-9]{40}$/.test(head) && /[1-9a-f]/.test(head) &&
    typeof deploy==='string' && /^[a-f0-9]{24}$/.test(deploy) && /[1-9a-f]/.test(deploy) &&
    typeof run==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(run) &&
    /[1-9a-f]/.test(run) && !preserved.has(deploy);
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
    field(e,'SITE_ID')==='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' &&
    /^[0-9a-f]{40}$/.test(head) && /^[0-9a-f]{24}$/.test(deploy));
  const proofRun=field(e,'RVA_RECOVERY456_DISPOSABLE_RUN');
  if(proofRun===undefined) return Object.freeze({head,deploy});
  assert((source===undefined || source===branch) && (fallback===undefined || fallback===branch),
    'Inconsistent disposable preview branch');
  return proofStamp({head,deploy,proofRun});
}
module.exports={buildStamp,disposable,proofStamp};
