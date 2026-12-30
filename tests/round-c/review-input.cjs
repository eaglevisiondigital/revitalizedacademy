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
const origin = 'https://deploy-preview-427--revitalizedacademy.netlify.app';
const {EXPECTED_COMMIT: commit, GITHUB_RUN_ID: id, GITHUB_RUN_ATTEMPT: attempt} = process.env;

function guard() {
  const env = process.env;
  assert(env.GITHUB_ACTIONS === 'true' && env.GITHUB_EVENT_NAME === 'push' &&
    env.GITHUB_REF === 'refs/heads/codex/verify-427-c3-c6-isolation');
  assert(env.GITHUB_REPOSITORY === 'eaglevisiondigital/revitalizedacademy' && env.REVIEW_ID === '427');
  const pr = JSON.parse(fs.readFileSync(path.join(env.RUNNER_TEMP,'draft.json'), 'utf8'));
  assert(pr.number === 427 && pr.draft && pr.head.repo.full_name === env.GITHUB_REPOSITORY);
  assert(pr.head.ref === 'codex/rva-round-c-20261222' && pr.head.sha === commit);
  assert(/^\d+$/.test(id) && /^\d+$/.test(attempt) && /^[a-f0-9]{40}$/.test(commit));
  const git = (...args) => execFileSync('git', args, {encoding:'utf8'}).trim();
  assert.equal(git('rev-parse','HEAD'), env.GITHUB_SHA);
  assert.equal(commit, '9b799126884e5d569527703bfd02f46c2d8a81ad');
  const key = git('log','-1','--format=%(trailers:key=Round-C-Review-Key,valueonly)');
  if (!key) return null;
  assert(/^[a-zA-Z0-9_-]{43}$/.test(key));
  return {key, file:path.join(env.RUNNER_TEMP,'round-c-key.pem'), audience:'rva427-' + id + '-' + attempt};
}

function prepare() {
  const review = guard();
  if (!review) return;
  const pair = generateKeyPairSync('rsa', {modulusLength:3072});
  fs.writeFileSync(review.file, pair.privateKey.export({type:'pkcs8',format:'pem'}), {mode:0o600,flag:'wx'});
  fs.writeFileSync(path.join(process.env.RUNNER_TEMP,'review-request.json'), JSON.stringify({
    commit, runner:process.env.GITHUB_SHA, id, attempt, origin, projectRef, publicKey:pair.publicKey.export({format:'jwk'})
  }), {flag:'wx'});
  fs.appendFileSync(process.env.GITHUB_OUTPUT,'requested=true\n');
}

async function receive(publishableKey) {
  const review = guard();
  assert(review);
  const privateKey = createPrivateKey(fs.readFileSync(review.file));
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
          audience:review.audience, issuer:'rva427-operator', algorithms:['EdDSA'],
          requiredClaims:['exp','iat'], maxTokenAge:'3m'
        });
        assert(spec.commit === commit && spec.projectRef === projectRef && spec.origin === origin);
        assert(/^web[0-9a-f]{8}$/.test(spec.run) && spec.runner === process.env.GITHUB_SHA);
        for (const role of ['a','b','coach','owner','one','two']) {
          assert(/^[a-f0-9-]{36}$/.test(spec.users[role].id));
          assert(/^[a-f0-9]{32,128}$/.test(spec.codes[role]));
        }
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

module.exports = {origin, test, projectRef, commit, receive};
if (require.main === module) prepare();
