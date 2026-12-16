'use strict';

const {source, patterns} = require('../../config/roadmap-v4-health-stages.json');

function matchHealthStage(observations) {
  const matches = patterns.filter(({signalGroups}) => signalGroups.every(group =>
    group.some(signal => Object.hasOwn(observations, signal) && observations[signal] === true)
  ));
  if (matches.length !== 1) return null;

  const {stage, priorities, context} = matches[0];
  return Object.freeze({stage, priorities: Object.freeze([...priorities]), context, source});
}

// Observations are already grounded in the bound questionnaire by the caller.
// The scorer is supplied by the approved scoring runtime.
async function prepareV4Scoring({observations, scoringInput}, computeTotalHealthScore) {
  const healthStage = matchHealthStage(observations ?? {});
  const totalHealthScore = await computeTotalHealthScore(scoringInput, healthStage);
  return {healthStage, totalHealthScore};
}

module.exports = {prepareV4Scoring};
