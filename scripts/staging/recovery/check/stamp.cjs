'use strict';
const assert=require('node:assert/strict');
const preserved=new Set(['6b3109c2b5f99f7342634087','6b312f28a4105f674435abd3','6b31437af0ac577e72b4f60c','6b31568fe07c6a56efb02878',
  '6b315ec0501ce6c2482a774b','6b316854f3d2796f4f1f31f3','6b317176e4480a1a3ce8c581',
  '6b317af1f0ac577e72c7c54f','6b31855643ae95ec752047f9','6b31904ad78e30ad93cd3851']);
function disposable(run,deploy,head) {
  return typeof head==='string' && /^[a-f0-9]{40}$/.test(head) && /[1-9a-f]/.test(head) &&
    typeof deploy==='string' && /^[a-f0-9]{24}$/.test(deploy) && /[1-9a-f]/.test(deploy) &&
    typeof run==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(run) &&
    /[1-9a-f]/.test(run) && !preserved.has(deploy);
}
function buildStamp(e) {
  assert(e.CONTEXT==='deploy-preview' && e.REVIEW_ID==='456' &&
    (e.HEAD||e.BRANCH)==='codex/rva-recovery-test-20261226' &&
    e.SITE_ID==='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' &&
    /^[0-9a-f]{40}$/.test(e.COMMIT_REF) && /^[0-9a-f]{24}$/.test(e.DEPLOY_ID));
  const stamp={head:e.COMMIT_REF,deploy:e.DEPLOY_ID};
  const run=e.RVA_RECOVERY456_DISPOSABLE_RUN;
  if(run!==undefined){
    assert(disposable(run,stamp.deploy,stamp.head),'Invalid disposable proof stamp');
    stamp.proofRun=run;
  }
  return Object.freeze(stamp);
}
module.exports={buildStamp,disposable};
