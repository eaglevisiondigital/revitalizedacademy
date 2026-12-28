'use strict';

const assert = require('node:assert/strict');
const original = 'codex/rva-elle-round-d-20261222';
const successor = 'codex/rva-elle-test-followup-20261227';
const coordinator = 'codex/test-coordinator-calendar-20261228';
const repository = 'eaglevisiondigital/revitalizedacademy';
const roundC = 'codex/rva-round-c-20261222';

function roundDHead(ref) {
  return ref === original || ref === successor || ref === coordinator;
}

function assertReview(branch, number) {
  assert(roundDHead(branch), 'Unexpected Round D branch');
  assert.match(number, /^[1-9]\d*$/);
  // The coordinator preview shares the calendar assets and must never
  // supply the deployment receipt for either earlier review.
  if (branch === coordinator) assert.notEqual(number, '460');
  assert.equal(branch === original, number === '428', 'Mismatched Round D review');
}

function checkPreview(env) {
  const head = roundDHead(env.HEAD) ? env.HEAD : env.BRANCH;
  assertReview(head, env.REVIEW_ID);
  const aliases = [head, 'pull/' + env.REVIEW_ID + '/head', 'refs/pull/' + env.REVIEW_ID + '/head'];
  for (const ref of [env.HEAD, env.BRANCH]) {
    if (ref) assert(aliases.includes(ref), 'Conflicting Round D preview refs');
  }
  assert.equal(env.PULL_REQUEST, 'true', 'Round D requires a Netlify pull request');
}

function checkDraft(env, pr) {
  assert.equal(env.GITHUB_ACTIONS, 'true');
  assert.equal(env.GITHUB_EVENT_NAME, 'pull_request');
  assert.equal(env.GITHUB_REPOSITORY, repository);
  assert.equal(pr.base.repo.full_name, repository);
  assert.equal(pr.head.repo.full_name, repository);
  assert.equal(pr.base.ref, pr.head.ref === coordinator ? successor : roundC);
  assert.equal(pr.state, 'open');
  assert.equal(pr.draft, true);
  assert.equal(pr.number, Number(env.REVIEW_ID));
  assertReview(pr.head.ref, env.REVIEW_ID);
  assert.match(env.EXPECTED_COMMIT, /^[0-9a-f]{40}$/);
  assert.equal(pr.head.sha, env.EXPECTED_COMMIT);
}

module.exports = {roundDHead, checkPreview, checkDraft};
