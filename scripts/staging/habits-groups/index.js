'use strict';

// Verify the immutable TEST preview after the upload. Only public files are read.
const assert = require('node:assert/strict');
const {reviewContext,origin} = require('./preview.cjs');
const {runtime,project} = require('./build.cjs');
exports.onSuccess = async ({utils}) => {
  const env=process.env;
  reviewContext(env);
  let asset;
  async function read(file) {
    asset=file;
    const response=await fetch(env.DEPLOY_URL+'/'+file,{redirect:'error',signal:AbortSignal.timeout(15000)});
    assert(response.ok);
    return response.text();
  }
  try {
    const info=JSON.parse(await read('habits-groups-build.json'));
    assert(info.commit===env.COMMIT_REF && info.project===project && info.origin===origin);
    assert((await read('runtime-config.js')).trim()===runtime(origin,env).trim());
    for (const [file,marker] of [
      ['portal/','habit-matrix-open'], ['portal/portal-programs.js','assign_habit_templates'],
      ['portal/health-hope-live.js','group-create'], ['member/events/','schedule'],
      ['css/review-standard.css','#04271B'], ['member/navigation/member-dock.css','--rva-home-field']
    ]) assert((await read(file)).includes(marker));
    utils.status.show({title:'TEST preview verified',summary:'Commit, TEST binding, habits, group scheduling, member events and both emerald stylesheets passed.'});
  } catch {
    utils.build.failPlugin('TEST preview verification failed on '+asset);
  }
};
