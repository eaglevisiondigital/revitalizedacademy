'use strict';

const DRIVER_KEYS = Object.freeze([
  'cellular_hydration', 'systemic_detoxification', 'electrobiology_rhythms',
  'the_living_diet', 'functional_training', 'holistic_recovery',
  'gastrointestinal_renovation', 'hormone_balancing', 'neural_repatterning',
  'momentum_regimens', 'mentality_realignment', 'wise_budgeting',
]);
const HASH = /^[a-f0-9]{64}$/;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const AUDIENCES = ['lead', 'client', 'coach'];
// Justyn Oliver's November 30 V4 presentation direction.
const COACHING_PHASES = [
  {from: 1, through: 10, title: 'Practice and adjust'},
  {from: 11, through: 40, title: 'Continue and review'},
];
const REVIEW_DAYS = Object.freeze([10, 20, 30, 40]);

function demand(ok, code) {
  if (!ok) throw new Error(code);
}

function plainText(value, limit) {
  return typeof value === 'string' && value.trim() && value.length <= limit;
}

function latestBinding(value, target) {
  return value?.reportId === target.reportId && value?.revision === target.revision &&
    value?.documentHash === target.documentHash;
}

function approvedPresentation(content, evidenceIds) {
  demand(Array.isArray(evidenceIds) && evidenceIds.length > 0, 'V4_INCOMPLETE');
  const validSources = new Set(evidenceIds);
  const hasEvidence = item => Array.isArray(item?.evidenceRefs) &&
    item.evidenceRefs.length > 0 && Array.from(item.evidenceRefs).every(ref =>
      typeof ref === 'string' && validSources.has(ref)
    );
  const {strengths, priorities} = content;
  demand(Array.isArray(strengths) && strengths.length >= 1 && strengths.length <= 2 &&
    Array.from(strengths).every(item => plainText(item?.text, 720) &&
      !/\n\s*\n/.test(item.text) && hasEvidence(item)), 'V4_INCOMPLETE');
  demand(Array.isArray(priorities) && priorities.length >= 3 && priorities.length <= 4 &&
    // Any of the twelve Drivers may be a cited individual priority. This
    // presentation choice does not alter source scores or budget scoring rules.
    Array.from(priorities).every(item => DRIVER_KEYS.includes(item?.driver) &&
      plainText(item.reason, 1200) && hasEvidence(item)) &&
    new Set(priorities.map(item => item.driver)).size === priorities.length, 'V4_INCOMPLETE');
  return {
    strengths: strengths.map(item => item.text),
    priorities: priorities.map(({driver, reason}) => ({driver, reason})),
  };
}

function coachingPlan(plan, target) {
  demand(latestBinding(plan, target), 'V4_PLAN_UNAVAILABLE');
  return coachingPlanContent(plan);
}

function coachingPlanContent(plan) {
  const phases = plan?.phases;
  demand(Array.isArray(phases) && phases.length === COACHING_PHASES.length, 'V4_PLAN_UNAVAILABLE');
  const result = COACHING_PHASES.map((expected, index) => {
    const saved = phases[index];
    demand(saved?.from === expected.from && saved.through === expected.through &&
      saved.title === expected.title && plainText(saved.guidance, 3500), 'V4_PLAN_UNAVAILABLE');
    return {...expected, guidance: saved.guidance};
  });
  demand(Array.isArray(plan.reviews) && plan.reviews.length === REVIEW_DAYS.length, 'V4_PLAN_UNAVAILABLE');
  const reviews = REVIEW_DAYS.map(day => {
    const review = plan.reviews.find(item => item?.day === day);
    demand(review && plainText(review.title, 180) && plainText(review.guidance, 3500), 'V4_PLAN_UNAVAILABLE');
    return {day, title: review.title, guidance: review.guidance};
  });
  // Return only the saved plan fields; do not synthesize missing review content.
  return {phases: result, reviews};
}

// Ports are server-owned. authorize resolves a current verified session, subject,
// scoped audience and exact permitted revision from trusted records. Its client
// result must bind current enrollment/consent and exact locked release.
// readPresentation returns an integrity-verified snapshot and evidence ID list.
// readPlan verifies the stored payload against its plan digest in the same
// authorized revision. Its store operation is never invoked for a lead.
// The private result retains phases and the four dated reviews together.
function createV4ReviewProjection({authorize, readPresentation, readPlan}) {
  demand([authorize, readPresentation, readPlan].every(port => typeof port === 'function'), 'V4_UNAVAILABLE');
  return async ({session, reportId, revision, documentHash}) => {
    demand(typeof session === 'string' && session.length > 0 &&
      typeof reportId === 'string' && UUID.test(reportId) &&
      Number.isSafeInteger(revision) && revision >= 1 &&
      typeof documentHash === 'string' && HASH.test(documentHash), 'V4_DENIED');
    const target = Object.freeze({reportId, revision, documentHash});
    const check = async () => {
      const proof = await authorize(session, target);
      demand(latestBinding(proof, target) && AUDIENCES.includes(proof.audience) &&
        typeof proof.subject === 'string' && UUID.test(proof.subject) &&
        (proof.audience !== 'client' || (proof.activeClient === true && proof.exactLockedRelease === true)),
        'V4_DENIED');
      return {audience: proof.audience, subject: proof.subject};
    };
    const proof = await check();
    const source = await readPresentation(target, proof.subject);
    demand(latestBinding(source, target), 'V4_UNAVAILABLE');
    const view = {
      revision,
      documentHash,
      ...approvedPresentation(source.presentation ?? {}, source.evidenceIds),
    };
    if (proof.audience !== 'lead') {
      view.coachingPlan = coachingPlan(await readPlan(target, proof.subject), target);
    }
    const current = await check();
    demand(current.subject === proof.subject && current.audience === proof.audience, 'V4_DENIED');
    return view;
  };
}

module.exports = {createV4ReviewProjection, approvedPresentation, coachingPlanContent};
