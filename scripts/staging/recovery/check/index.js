'use strict';
// Phase A has no hosted checks, rehearsal challenges, post-deploy HTTP or
// scheduled sessions. This stamp contains only public build identifiers.
const {writeFileSync}=require('node:fs');
const assert=require('node:assert/strict');
exports.onPreBuild=async ()=>{
  const e=process.env;
  assert(e.CONTEXT==='deploy-preview' && e.REVIEW_ID==='456' &&
    (e.HEAD||e.BRANCH)==='codex/rva-recovery-test-20261226' &&
    e.SITE_ID==='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' &&
    /^[0-9a-f]{40}$/.test(e.COMMIT_REF) && /^[a-f0-9]{24}$/.test(e.DEPLOY_ID));
  const stamp={head:e.COMMIT_REF,deploy:e.DEPLOY_ID};
  writeFileSync('scripts/staging/recovery/check/build-proof.mjs',
    'export default '+JSON.stringify(stamp)+';\n');
};
