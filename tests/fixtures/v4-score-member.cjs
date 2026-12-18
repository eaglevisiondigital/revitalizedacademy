'use strict';

const {fictionalMember} = require('./v4-member.cjs');
const {fields} = require('../../config/roadmap-b4/source-map.json');
const {slots} = require('../../scripts/backend/v4-formula-provenance.cjs').formulaEvidence();

// Enrolled Adult with explicit negative screens, no perceived limitations
// and the two endpoints of the questionnaire's habit and budget scales.
// No clinical measurements or expected score values are supplied as input.
function scoreMember(supported = true) {
  const member = fictionalMember();
  const {roadmap, answers} = member.record;
  roadmap.hydration_symptoms = ['None of these'];
  for (const part of ['disruption', 'frequency', 'duration']) delete roadmap['hydration_dry_mouth_' + part];
  roadmap.most_concerning_symptoms = ['None'];
  for (const key of ['health2','health3','health15']) answers[key] = 'None';
  for (const key of ['health16','health75','health97']) answers[key] = 'No';
  for (const key of Object.keys(roadmap)) if (key.startsWith('qol_')) roadmap[key] = ['10'];
  for (const [name, slot] of Object.entries(slots)) {
    if (name === 'overall') continue;
    for (const key of slot.fields) {
      const {options} = fields[key];
      if (options.includes('Almost always')) roadmap[key] = [supported ? 'Almost always' : 'Never'];
      else if (options.length) roadmap[key] = [options.at(key === 'training_program' || supported ? -1 : 0)];
    }
  }
  return member;
}

module.exports = {scoreMember};
