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
const walk = '426';
const target = 'https://deploy-preview-426--revitalizedacademy.netlify.app';
const revision = '37acae39ba546f37ae8f7d5222da9bb5a146dad9';
const {EXPECTED_COMMIT: commit, GITHUB_RUN_ID: id, GITHUB_RUN_ATTEMPT: attempt} = process.env;

function guard() {
  const env = process.env;
  assert(env.GITHUB_ACTIONS === 'true' && env.GITHUB_EVENT_NAME === 'push');
  assert(env.GITHUB_REPOSITORY === 'eaglevisiondigital/revitalizedacademy');
  assert(env.GITHUB_REF === 'refs/heads/codex/rva-426-verify-37acae3');
  assert(/^\d+$/.test(id) && /^\d+$/.test(attempt) && /^[a-f0-9]{40}$/.test(commit));
  const git = (...args) => execFileSync('git', args, {encoding:'utf8'}).trim();
  assert.equal(git('rev-parse','HEAD'), commit);
  const key = git('log','-1','--format=%(trailers:key=Round-B-Review-Key,valueonly)');
  assert(/^[a-zA-Z0-9_-]{43}$/.test(key));
  return {key,reviewTest:'roundb',file:path.join(env.RUNNER_TEMP,'round-b-review.pem'), audience:'rva-round-b-' + id + '-' + attempt};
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
          audience:review.audience, issuer:'rva-round-b-operator', algorithms:['EdDSA'],
          requiredClaims:['exp','iat'], maxTokenAge:'3m'
        });
        assert(spec.commit === commit && spec.projectRef === projectRef && spec.origin === target && spec.revision === revision);
        assert(/^web[0-9a-f]{8}$/.test(spec.run));
        assert(spec.fixture?.isolatedMail===true);
        assert(spec.fixture.scope==='roundb');
        assert.deepEqual(Object.keys(spec.users),['member']);
        assert(spec.users.member.id==='d58fdba5-0a06-4aa8-b18d-c5e217f3942c');
        assert(/^[a-f0-9]{32,128}$/.test(spec.codes.member));
        ticket.resolve(spec);
      } catch { /* Discard unauthenticated or stale inputs without logging their contents. */ }
    }).subscribe(status => {
      if (status === 'SUBSCRIBED') console.log('Ready for one authorized TEST walk.');
      if (['CHANNEL_ERROR','TIMED_OUT'].includes(status)) ticket.reject(Error('TEST subscription unavailable'));
    });
    timer = setTimeout(() => ticket.reject(Error('Approval expired')), 480000);
    return await ticket.promise;
  } finally {
    clearTimeout(timer);
    await client.removeChannel(channel);
    client.realtime.disconnect();
  }
}

module.exports = {receive};
if (require.main === module) prepare();
