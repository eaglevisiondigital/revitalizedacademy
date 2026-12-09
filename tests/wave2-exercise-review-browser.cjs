'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { chromium } = require(process.env.RVA_PLAYWRIGHT_PATH || 'playwright');

const read = name => readFileSync(join(__dirname, '..', 'portal', name), 'utf8');

async function openedWellness(page, environment) {
  await page.route('**/*', r => r.abort());
  await page.route('https://wave2.example.invalid/portal/', r => r.fulfill({ body: '<!doctype html><body></body>', contentType: 'text/html' }));
  await page.goto('https://wave2.example.invalid/portal/');
  await page.setContent(read('index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<link[^>]*>/gi, ''));
  for (const style of ['portal.css', 'portal-wellness.css']) await page.addStyleTag({ content: read(style) });
  await page.evaluate(environment => {
    document.getElementById('auth-view').classList.add('hidden');
    document.getElementById('portal-view').classList.remove('hidden');
    window.RVA_ENV = { environment };
    window.calls = [];
    const assigned = 'fitness-program';
    const records = [];
    const tables = {
      client_access: { membership_id: 'membership' },
      client_memberships: { id: 'membership' },
      fitness_programs: [{ title: 'Published Fitness Program', id: assigned }],
      meal_plan_templates: []
    };
    const rpc = async (name, args) => {
      window.calls.push({ name, args });
      if (name === 'wave2_record_exercise_restriction') {
        records.push({ id: args.p_id, kind: args.p_kind, label: args.p_label, notes: args.p_notes,
          avoid_movements: args.p_avoid_movements, avoid_muscles: args.p_avoid_muscles });
        return { data: args.p_id };
      }
      if (name === 'wave2_resolve_exercise_restriction') {
        records.splice(records.findIndex(row => row.id === args.p_id), 1);
        return { data: null };
      }
      const walking = { title: 'Walking Workout', duration_minutes: 15 };
      const overhead = { title: 'Overhead Workout', duration_minutes: 15 };
      const candidates = [walking];
      const review = [];
      if (records.length) {
        review.push({ ...overhead, reasons: [{ exercise: 'Overhead Press', matched: 'Push, Shoulders', restriction: records[0].label }] });
      } else candidates.push(overhead);
      return { data: { restrictions: records, candidates, candidate_count: candidates.length, review, review_count: review.length } };
    };
    window.RA_PORTAL = {
      authClient: {
        from(table) {
          const result = Promise.resolve({ data: tables[table] ?? null });
          const query = { select: () => query, eq: () => query, order: () => query, limit: () => query,
            maybeSingle: () => query, then: done => result.then(done) };
          return query;
        },
        rpc
      },
      titleCase: value => value,
      hasPermission: () => true
    };
  }, environment);
  await page.addScriptTag({ content: read('portal-wellness.js') });
  await page.evaluate(() => {
    document.dispatchEvent(new CustomEvent('ra:contact-opened', { detail: { contactId: 'own-contact', contact: { id: 'own-contact' } } }));
  });
  await page.waitForFunction(() => !document.querySelector('#client-wellness-section').classList.contains('hidden'));
  await page.evaluate(() => document.querySelector('#client-manage-wellness').click());
}

test('coach records and resolves an exercise restriction with visible reasons on mobile', async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.RVA_CHROMIUM_EXECUTABLE });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await openedWellness(page, 'staging');
    const panel = page.locator('#wellness-exercise-review');
    const candidates = page.locator('#wellness-exercise-candidates');
    const flagged = page.locator('#wellness-exercise-flagged');
    await candidates.getByText('Overhead Workout').waitFor();
    await panel.getByText('Record an injury or imbalance', { exact: true }).click();
    await panel.getByRole('textbox', { name: 'Recorded injury or imbalance' }).fill('Shoulder impingement');
    await panel.getByRole('button', { name: 'Save Restriction' }).click();
    await panel.getByText('Enter a label and select at least one movement or muscle area.').waitFor();
    await panel.getByRole('checkbox', { name: 'Push', exact: true }).check();
    await panel.getByRole('checkbox', { name: 'Shoulders', exact: true }).check();
    await panel.getByRole('button', { name: 'Save Restriction' }).click();
    await flagged.getByText('Overhead Press uses Push, Shoulders, listed under Shoulder impingement.').waitFor();
    assert.equal(await candidates.getByText('Overhead Workout').count(), 0);
    assert.equal(await candidates.getByText('Walking Workout').count(), 1);
    await page.locator('#wellness-fitness-program').selectOption('fitness-program');
    await panel.getByText(/Selected fitness program/).waitFor();
    assert.equal(await page.evaluate(() => window.calls.at(-1).args.p_program_id), 'fitness-program');
    await panel.getByRole('button', { name: 'Mark Shoulder impingement resolved' }).click();
    await candidates.getByText('Overhead Workout').waitFor();
    assert.equal(await flagged.getByText('Overhead Workout').count(), 0);
    assert.ok(await panel.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
    await page.evaluate(() => document.dispatchEvent(new Event('ra:staff-access-reset')));
    assert.equal(await panel.isVisible(), false);
    assert.equal(await panel.getByText('Shoulder impingement').count(), 0);
  } finally {
    await browser.close();
  }
});

test('production environment keeps the Wave 2 panel hidden and makes no Wave 2 API calls', async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.RVA_CHROMIUM_EXECUTABLE });
  try {
    const page = await browser.newPage();
    await openedWellness(page, 'production');
    assert.equal(await page.locator('#wellness-exercise-review').isVisible(), false);
    assert.deepEqual(await page.evaluate(() => window.calls), []);
  } finally {
    await browser.close();
  }
});
