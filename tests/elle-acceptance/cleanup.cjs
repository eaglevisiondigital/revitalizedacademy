'use strict';
const run=require('./cancel.cjs');
if(require.main===module)run({receive:require('./review.cjs').receive,readOnly:true}).then(result=>{
  const outcome=result.checks['cleanup-readback'].outcome;
  console.log('Stage',result.stage,'read-only cleanup',outcome,'evidence',result.images.length);
  if(outcome!=='pass')process.exitCode=1;
}).catch(()=>{console.log('TEST cleanup readback stopped');process.exitCode=1});
