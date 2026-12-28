'use strict';

// A manual review is opt-in. The commit trailer is the operator's public
// Ed25519 key. Each Actions attempt has its own ephemeral JWE recipient key.
// Only public material is uploaded. TEST Realtime carries opaque envelopes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {generateKeyPairSync, createPrivateKey} = require('node:crypto');
const {createClient} = require('@supabase/supabase-js');

const projectRef = 'ferlxtisjxdvkjkgkqiy';
const test = 'https://' + projectRef + '.supabase.co';
const walk = process.env.WALK;
assert(['459','463','426'].includes(walk));
const origin = 'https://deploy-preview-'+walk+'--revitalizedacademy.netlify.app';
const {EXPECTED_COMMIT: commit, GITHUB_RUN_ID: id, GITHUB_RUN_ATTEMPT: attempt} = process.env;

const target=origin;
const baseRevision='45b53b6d18472f5a797c3c2c696163ad5f8a4601';
const revision=walk==='426'?'06228565c6e281f58b6ed34b69a325ad4a7db967':walk==='459'?'dc2b6eada6f3732f6ecbb18008d074aeea2dbd91':baseRevision;
function guard() {
  const env = process.env;
  assert(env.GITHUB_ACTIONS === 'true' && env.GITHUB_EVENT_NAME === 'pull_request');
  assert(env.GITHUB_REPOSITORY === 'eaglevisiondigital/revitalizedacademy' && /^\d+$/.test(env.REVIEW_ID));
  const pr = JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, 'utf8')).pull_request;
  assert(pr.number === Number(env.REVIEW_ID) && pr.draft && pr.head.repo.full_name === env.GITHUB_REPOSITORY);
  assert(pr.head.ref === 'codex/elle-test-browser-20261227' && pr.head.sha === commit);
  assert(/^\d+$/.test(id) && /^\d+$/.test(attempt) && /^[a-f0-9]{40}$/.test(commit));
  const git = (...args) => execFileSync('git', args, {encoding:'utf8'}).trim();
  assert.equal(git('rev-parse','HEAD'), commit);
  const key = git('log','-1','--format=%(trailers:key=Elle-Review-Key,valueonly)');
  const requested = git('log','-1','--format=%(trailers:key=Review-Walk,valueonly)');
  if (!key || !requested.split(',').includes(walk)) return null;
  const reviewTest=walk==='459'?(git('log','-1','--format=%(trailers:key=Review-Test,valueonly)')||'booking'):
    walk==='426'?'roundb':'hosted';
  if(walk==='459')assert(['remaining','cancel','cleanup','booking'].includes(reviewTest));
  assert(pr.base.ref==='codex/rva-elle-test-followup-20261227' && pr.number===464 && pr.base.sha===baseRevision && pr.state==='open');
  assert(/^[a-zA-Z0-9_-]{43}$/.test(key));
  return {key,reviewTest, file:path.join(env.RUNNER_TEMP,'elle-key-'+walk+'.pem'), audience:'rva-elle-'+walk+'-' + id + '-' + attempt};
}

function prepare() {
  const review = guard();
  if (!review) return;
  const pair = generateKeyPairSync('rsa', {modulusLength:3072});
  fs.writeFileSync(review.file, pair.privateKey.export({type:'pkcs8',format:'pem'}), {mode:0o600,flag:'wx'});
  fs.writeFileSync(path.join(process.env.RUNNER_TEMP,'review-request-'+walk+'.json'), JSON.stringify({
    commit, id, attempt, reviewTest:review.reviewTest, origin:target, revision, projectRef, publicKey:pair.publicKey.export({format:'jwk'})
  }), {flag:'wx'});
  fs.appendFileSync(process.env.GITHUB_OUTPUT,'requested=true\nprogram='+review.reviewTest+'\n');
}

async function receive(publishableKey) {
  const review = guard();
  assert(review);
  const privateKey = createPrivateKey(fs.readFileSync(review.file));
  fs.unlinkSync(path.join(process.env.RUNNER_TEMP,'review-request-'+walk+'.json'));
  fs.unlinkSync(review.file);
  const {compactDecrypt, jwtVerify, importJWK} = require('jose');
  const signer = await importJWK({kty:'OKP',crv:'Ed25519',x:review.key}, 'EdDSA');
  const client = createClient(test, publishableKey, {auth:{persistSession:false,autoRefreshToken:false}});
  const channel = client.channel(review.audience);
  const ticket = Promise.withResolvers();
  let timer;
  try {
    channel.on('broadcast',{event:'review'}, async ({payload}) => {
      if (typeof payload?.sealed !== 'string' || payload.sealed.length > 8192) return;
      try {
        const {plaintext} = await compactDecrypt(payload.sealed, privateKey, {
          keyManagementAlgorithms:['RSA-OAEP-256'], contentEncryptionAlgorithms:['A256GCM']
        });
        const {payload:spec} = await jwtVerify(plaintext, signer, {
          audience:review.audience, issuer:'rva-elle-operator', algorithms:['EdDSA'],
          requiredClaims:['exp','iat'], maxTokenAge:'3m'
        });
        assert(spec.commit === commit && spec.projectRef === projectRef && spec.origin === target && spec.revision === revision);
        assert(/^web[0-9a-f]{8}$/.test(spec.run));
        assert(spec.fixture?.isolatedMail===true);
        const verifyRoles=walk==='426'?['member']:review.reviewTest==='remaining'?
          (spec.fixture.only==='staff-editor'?['owner']:spec.fixture.only==='workouts'?['member']:
            ['owner','member',...(spec.users.pricing?['pricing']:[])]):
          walk==='459'||spec.fixture.calendarOnly===true?['coach']:['female','male','coach'];
        if(['remaining','cancel','cleanup','roundb'].includes(review.reviewTest)){
          assert(spec.fixture.scope===review.reviewTest);
        }
        assert(Object.keys(spec.users).length===verifyRoles.length && new Set(verifyRoles.map(k=>spec.users[k].id)).size===verifyRoles.length);
        for (const role of verifyRoles) {
          assert(/^[a-f0-9-]{36}$/.test(spec.users[role].id));
          assert(/^[a-f0-9]{32,128}$/.test(spec.codes[role]));
        }
        ticket.resolve(spec);
      } catch { /* Discard unauthenticated or stale inputs without logging their contents. */ }
    }).subscribe(status => {
      if (status === 'SUBSCRIBED') console.log('Ready for one authorized TEST walk.');
      if (['CHANNEL_ERROR','TIMED_OUT'].includes(status)) ticket.reject(Error('TEST subscription unavailable'));
    });
    timer = setTimeout(() => ticket.reject(Error('Approval expired')), 300000);
    return await ticket.promise;
  } finally {
    clearTimeout(timer);
    await client.removeChannel(channel);
    client.realtime.disconnect();
  }
}

module.exports = {receive};
if (require.main === module) prepare();
