'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {setTimeout: pause} = require('node:timers/promises');
const {checkDraft} = require('./round-d.cjs');

const localOrigin = 'http://127.0.0.1:4197';
const projectRef = 'ferlxtisjxdvkjkgkqiy';

function previewOrigin(env, event) {
  checkDraft(env, event.pull_request);
  return 'https://deploy-preview-' + env.REVIEW_ID + '--revitalizedacademy.netlify.app';
}

// Only repeated 404s count as an absent preview. A stale commit, unexpected
// TEST project, redirect or transport error can never qualify for a pass.
async function previewAvailable(env, event, request=fetch, wait=pause) {
  const url = previewOrigin(env,event) + '/round-d.json';
  let missing = 0;
  for (let attempt=0; attempt<10; attempt++) {
    if (attempt) await wait(6000);
    const response = await request(url, {redirect:'error', cache:'no-store', signal:AbortSignal.timeout(10000)});
    if (response.status === 404) { missing++; continue; }
    assert.equal(response.status,200,'Could not verify the Round D preview');
    const data = await response.json();
    assert.equal(data.projectRef,projectRef,'Unexpected Round D project');
    if (data.commit === env.EXPECTED_COMMIT) return true;
  }
  assert.equal(missing,10,'No matching deployment for this revision');
  return false;
}

// The loopback smoke check loads only files from the reviewed build, with
// Chromium offline. It never retries against another review or public site.
function smokeBuild(commit) {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'round-d-smoke-'));
  const dir = path.join(root,'site');
  const close = () => fs.rmSync(root,{recursive:true,force:true});
  try {
    require('../weekly-checkin/build.cjs').build({
      origin:localOrigin, commit, publishableKey:'sb_publishable_fixture'
    },dir);
  } catch(error) {
    close();
    throw error;
  }
  function asset(url) {
    if (url.origin !== localOrigin) return null;
    const file = path.resolve(dir,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
    if (!file.startsWith(dir+path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return null;
    return file;
  }
  return {asset,close};
}

module.exports = {previewOrigin,previewAvailable,localOrigin,smokeBuild};

if (require.main === module) {
  const env = process.env;
  const event = JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH,'utf8'));
  previewAvailable(env,event).then(available => {
    const summary = available
      ? 'Netlify served the current Round D revision. The hosted step checks simulated roles only.'
      : 'Hosted Round D check skipped. The preview receipt returned HTTP 404 on all ten checks. Hosted acceptance remains unproven.';
    console.log(available ? summary : '::warning::'+summary);
    fs.appendFileSync(env.GITHUB_STEP_SUMMARY, summary+'\n');
    fs.appendFileSync(env.GITHUB_OUTPUT,'available='+available+'\n');
  });
}
