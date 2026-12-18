'use strict';

// Resolve ONE exact private draft independently of the integrated V3 cohort.
// There is no list, publication, lock, approval, edit or member endpoint.
// Only an authenticated server can supply the grant and storage ports.
const {createHash} = require('node:crypto');
const {isDeepStrictEqual} = require('node:util');
const {verifyScores} = require('./v4-founder-draft.cjs');
const {coachingPlanContent} = require('./v4-review-projection.cjs');
const hash = value => createHash('sha256').update(value).digest('hex');
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
const check = ok => { if (!ok) throw Error('V4_FOUNDER_DENIED'); };

function createFounderRead({authorizeFounder, readPrivateV4}) {
  return async ({session, reportId, revision, documentHash}) => {
    check(typeof session === 'string' && session.length && uuid(reportId) &&
      Number.isSafeInteger(revision) && revision > 0 && digest(documentHash));
    const target = Object.freeze({reportId, revision, documentHash});
    // authorizeFounder checks the live session, named Founder, exact grant,
    // current head, scope, expiry and revocation on each call.
    async function verify() {
      const p = await authorizeFounder(session, target);
      check(p?.audience === 'founder' && p.scope === 'v4-draft' && uuid(p.actor) &&
        uuid(p.grantId) && digest(p.sourceDigest) && digest(p.calibrationDigest) &&
        p.reportId === reportId && p.revision === revision && p.documentHash === documentHash);
      return Object.freeze({actor: p.actor, grantId: p.grantId, sourceDigest: p.sourceDigest,
        calibrationDigest: p.calibrationDigest});
    }
    const grant = await verify();
    const saved = await readPrivateV4(target, grant);
    check(saved?.reportId === reportId && saved.revision === revision &&
      typeof saved.documentBytes === 'string' && hash(saved.documentBytes) === documentHash);
    let document, plan;
    try {
      document = JSON.parse(saved.documentBytes);
      plan = JSON.parse(saved.planBytes);
    } catch { throw Error('V4_FOUNDER_DENIED'); }
    check(document?.sourceDigest === grant.sourceDigest &&
      document.calibrationRef?.digest === grant.calibrationDigest &&
      typeof saved.planBytes === 'string' && hash(saved.planBytes) === document.planDigest &&
      document.review?.state === 'unreviewed' && document.review.clientVisible === false &&
      ['delivery','email','export'].every(k => document.review[k] === 'held'));
    verifyScores(document.scores);
    const coachingPlan = coachingPlanContent(plan);
    check(isDeepStrictEqual(await verify(), grant));
    return {reportId, revision, documentHash, document, coachingPlan};
  };
}

module.exports = {createFounderRead};
