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
const origin = 'https://deploy-preview-459--revitalizedacademy.netlify.app';
const {EXPECTED_COMMIT: commit, GITHUB_RUN_ID: id, GITHUB_RUN_ATTEMPT: attempt} = process.env;

const isB = process.env.WALK === '426';
const roles = isB ? ['member'] : ['owner','coach','member','advocate'];
const target = isB ? 'https://deploy-preview-426--revitalizedacademy.netlify.app' : origin;
const revision = isB ? '06228565c6e281f58b6ed34b69a325ad4a7db967' : commit;
function guard() {
  const env = process.env;
  assert(['426','459'].includes(env.WALK));
  assert(env.GITHUB_ACTIONS === 'true' && env.GITHUB_EVENT_NAME === 'pull_request');
  assert(env.GITHUB_REPOSITORY === 'eaglevisiondigital/revitalizedacademy' && env.REVIEW_ID === '459');
  const pr = JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, 'utf8')).pull_request;
  assert(pr.number === 459 && pr.draft && pr.head.repo.full_name === env.GITHUB_REPOSITORY);
  assert(pr.head.ref === 'codex/rva-dec26-20261226' && pr.head.sha === commit);
  assert(/^\d+$/.test(id) && /^\d+$/.test(attempt) && /^[a-f0-9]{40}$/.test(commit));
  const git = (...args) => execFileSync('git', args, {encoding:'utf8'}).trim();
  assert.equal(git('rev-parse','HEAD'), commit);
  const key = git('log','-1','--format=%(trailers:key=Dec26-Review-Key,valueonly)');
  if (!key) return null;
  if (isB && git('log','-1','--format=%(trailers:key=Repeat-Round-B,valueonly)') !== 'yes') return null;
  assert(/^[a-zA-Z0-9_-]{43}$/.test(key));
  return {key, file:path.join(env.RUNNER_TEMP,'dec26-key.pem'), audience:'rva459-' + env.WALK + '-' + id + '-' + attempt};
}

function prepare() {
  const review = guard();
  if (!review) return;
  const pair = generateKeyPairSync('rsa', {modulusLength:3072});
  fs.writeFileSync(review.file, pair.privateKey.export({type:'pkcs8',format:'pem'}), {mode:0o600,flag:'wx'});
  fs.writeFileSync(path.join(process.env.RUNNER_TEMP,'review-request.json'), JSON.stringify({
    commit, id, attempt, origin:target, revision, projectRef, publicKey:pair.publicKey.export({format:'jwk'})
  }), {flag:'wx'});
  fs.appendFileSync(process.env.GITHUB_OUTPUT,'requested=true\n');
}

async function receive(publishableKey) {
  const review = guard();
  assert(review);
  const privateKey = createPrivateKey(fs.readFileSync(review.file));
  fs.unlinkSync(path.join(process.env.RUNNER_TEMP,'review-request.json'));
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
          audience:review.audience, issuer:'rva459-operator', algorithms:['EdDSA'],
          requiredClaims:['exp','iat'], maxTokenAge:'3m'
        });
        assert(spec.commit === commit && spec.projectRef === projectRef && spec.origin === target && spec.revision === revision);
        assert(/^web[0-9a-f]{8}$/.test(spec.run));
        if(spec.followUp)assert(!isB&&spec.followUp===true);
        const verifyRoles = spec.followUp ? [...(spec.skipDiary?[]:['member']),'owner',...(spec.repeatAppointment?['coach']:[])] :
          spec.fixture && !isB ? [...roles,'delegate'] : roles;
        if (spec.fixture) assert(!isB && new Set(verifyRoles.map(k=>spec.users[k].id)).size===verifyRoles.length);
        for (const role of verifyRoles) {
          assert(/^[a-f0-9-]{36}$/.test(spec.users[role].id));
          assert(/^[a-f0-9]{32,128}$/.test(spec.codes[role]));
        }
        if(verifyRoles.includes('member'))assert.equal(spec.users.member.id, 'd58fdba5-0a06-4aa8-b18d-c5e217f3942c');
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

module.exports = {origin:target, test, projectRef, commit:revision, receive, roles, isB};
if (require.main === module) prepare();
