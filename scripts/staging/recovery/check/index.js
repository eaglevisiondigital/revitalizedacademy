'use strict';
// No hosted checks, challenges, post-deploy HTTP or scheduled sessions.
// Only public build identifiers and an optional disposable run UUID.
const {writeFileSync}=require('node:fs');
const {buildStamp}=require('./stamp.cjs');
exports.onPreBuild=async ()=>{
  const stamp=buildStamp(process.env);
  writeFileSync('scripts/staging/recovery/check/build-proof.mjs',
    'export default Object.freeze('+JSON.stringify(stamp)+');\n');
};
