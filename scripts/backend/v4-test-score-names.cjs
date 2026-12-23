'use strict';

// Founder TEST display order. Policy positions are different for Momentum
// and Wise Budgeting. Keep the stable keys when reading a stored calculation.
const scoreNames = Object.freeze({
  cellular_hydration: 'Cellular Hydration',
  systemic_detoxification: 'Systemic Detoxification',
  electrobiology_rhythms: 'Electrobiology Regulation',
  the_living_diet: 'The Living Diet',
  functional_training: 'Functional Training',
  holistic_recovery: 'Holistic Recovery',
  gastrointestinal_renovation: 'G.I. Renovation',
  hormone_balancing: 'Hormonal Balancing',
  neural_repatterning: 'Neural Repatterning',
  wise_budgeting: 'Wise Budgeting',
  mentality_realignment: 'Mentality Realignment',
  momentum_regimens: 'Momentum Regimens',
  overall: 'Overall Health Score'
});
module.exports = {scoreNames};
