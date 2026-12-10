'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const source = fs.readFileSync(path.join(__dirname, '../portal/portal-health-integrations.js'), 'utf8');
const ids = [
  'client-health-metrics-panel', 'client-health-review-panel', 'client-health-integrations-section',
  'client-health-integrations-chip', 'client-connected-providers', 'client-health-attention', 'client-health-last-sync',
  'client-health-observations', 'client-health-review-status', 'client-health-review-summary', 'client-health-review-list',
];
const reviewEndpoint = 'admin_get_wave2_workout_zones';

function fixture(t, access, environment) {
  const html = ids.map(id => '<div id="' + id + '"></div>').join('') +
    '<button id="client-health-review-toggle"></button><button id="client-health-metrics-toggle"></button>';
  const { window } = new JSDOM(html, { runScripts: 'outside-only' });
  t.after(() => window.close());
  window.RVA_ENV = { environment };
  const calls = [];
  window.RA_PORTAL = {
    authClient: {
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
      rpc: async (name, args) => {
        calls.push([name, args]);
        if (name !== reviewEndpoint) return { data: [] };
        return { data: {
          cutoffs: [100, 120, 140, 160],
          readings: [
            { bpm: 120, source: 'entered', zone: 3, recorded_at: '2026-12-09T12:00:00Z' },
            { bpm: 121, source: 'device', zone: 3, recorded_at: '2026-12-09T13:00:00Z' }
          ]
        } };
      }
    },
    hasPermission: key => access && key === 'health.private.view',
    formatDate: value => value.slice(0,10),
    showStatus: (element, message) => { element.textContent = message; },
  };
  window.eval(source);
  const doc = window.document;
  doc.dispatchEvent(new window.CustomEvent('ra:contact-opened', { detail: { contactId: 'fixture-contact' } }));
  doc.getElementById('client-health-review-toggle').click();
  return { doc, calls };
}

test('coach preview shows identical entered and device workout-zone labels within contact review', async (t) => {
  const { doc, calls } = fixture(t, true, 'staging');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.find(([name]) => name === reviewEndpoint)[1].p_contact_id, 'fixture-contact');
  const result = doc.getElementById('client-health-review-list').textContent;
  assert.match(result, /Workout heart-rate readings/);
  assert.match(result, /120 bpmZone 3 · Entered/);
  assert.match(result, /121 bpmZone 3 · Device/);
});

test('the staff workout-zone endpoint stays unavailable to unscoped and production views', async (t) => {
  const isolated = fixture(t, false, 'staging');
  const production = fixture(t, true, 'production');
  await new Promise(resolve => setImmediate(resolve));
  for (const { calls } of [isolated, production]) assert.equal(calls.some(([name]) => name === reviewEndpoint), false);
});
