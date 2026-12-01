'use strict';

const {prepareV4Scoring} = require('./v4-scoring-preparation.cjs');

// Ports are server-owned. The reader resolves only an approved calibration and
// verifies its stored digest. The generator does not save, publish or deliver.
function createV4DraftGenerator({readLockedCalibration, deriveScoringInputs, computeTotalHealthScore, composeDraft}) {
  return async ({calibrationRef, questionnaire}) => {
    const {version, digest} = calibrationRef ?? {};
    if (typeof version !== 'string' || !version || typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest)) {
      throw new Error('V4_CALIBRATION_UNAVAILABLE');
    }
    const calibration = await readLockedCalibration({version, digest});
    if (calibration?.version !== version || calibration.digest !== digest) {
      throw new Error('V4_CALIBRATION_UNAVAILABLE');
    }
    const inputs = await deriveScoringInputs(questionnaire, calibration);
    const assessment = await prepareV4Scoring(inputs, (input, healthStage) =>
      computeTotalHealthScore(input, healthStage, calibration));
    return composeDraft({questionnaire, calibration, ...assessment});
  };
}

module.exports = {createV4DraftGenerator};
