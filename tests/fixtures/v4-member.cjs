'use strict';

const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');

// Synthetic enrolled Adult. No member extract, score, stage or report text.
function fictionalMember() {
  const migration = resolve(__dirname,
    '../../supabase/environment-migrations/member-profile/20261214201050_member_health_questions.sql');
  const manifest = JSON.parse(readFileSync(migration, 'utf8').split('$catalog$')[1]);
  const roadmap = {
    primary_goals: ['Sleep', 'Energy', 'Mobility'],
    reproductive_screen_path: ['Male'],
    hydration_symptoms: ['Dry mouth'],
    hydration_dry_mouth_frequency: ['Rarely'],
    hydration_dry_mouth_duration: ['Less than 2 weeks'],
    hydration_dry_mouth_disruption: ['Mild'],
    self_perceived_spectrum: ['Impaired']
  };
  for (const [name, q] of Object.entries(manifest)) {
    if (name === '_symptomDetails' || roadmap[name]) continue;
    if (q.when && !roadmap[q.when.key]?.some(v => q.when.values.includes(v))) continue;
    roadmap[name] = [q.symptom ? 'None of these' : q.kind === 'range' ? '7' : q.options?.[0] || 'Test response'];
  }
  const answers = {};
  for (const [prefix, first, last] of [
    ['basic', 1, 4], ['discovery', 1, 63], ['health', 2, 133], ['rating', 1, 12]
  ]) {
    for (let i = first; i <= last; i++) answers[prefix + i] = prefix === 'rating' ? '6' : 'Test response';
  }
  answers.discovery10 = roadmap.primary_goals.join(', ');
  answers.health93 = roadmap.bowel_movement_frequency[0];
  const binding = {
    contact_id: '00000000-0000-4000-8000-000000000001',
    member_user: '00000000-0000-4000-8000-000000000002',
    source: null, revision: 8, roadmap_revision: 36
  };
  const record = {
    ...binding, completed: '2026-01-01T12:00:00Z', roadmap_missing: false,
    answers, roadmap, carried: {height: '175 cm', weight: '70 kg'},
    reported_age: {contact_id: binding.contact_id, age_years: 40}
  };
  return {record, binding};
}

module.exports = {fictionalMember};
