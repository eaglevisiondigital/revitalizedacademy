'use strict';

// Run with a fresh Playwright page and a disposable Founder TEST account.
// The caller keeps the receipt and any screenshots outside the repository.
const { createHash, randomUUID } = require('node:crypto');
const digest = value => createHash('sha256').update(value, 'utf8').digest('hex');
const button = (scope, name) => scope.getByRole('button', { name, exact: true });

async function reveal(section) {
  const parent = section.locator('xpath=ancestor::details[1]');
  if (await parent.count() && await parent.getAttribute('open') === null) {
    await parent.locator(':scope > summary').click();
  }
  await section.waitFor({ state: 'visible' });
}

async function walk({ page, origin, email, password, proof }) {
  const steps = [];
  const mark = 'TEST ' + randomUUID().slice(0, 8);
  const scoreName = 'Overall Health Score';
  const approval = mark + ' checks approval history only. Keep member release held.';
  const correction = mark + ' increased the score by one point to check saving.';
  const reason = mark + ' saved three test answers. Keep member release held.';
  const flags = ['Health stage', 'Question 92', 'Question 123'];
  const answer = name => mark + ' only. ' + name + ' still needs founder review.';
  const dialog = page.locator('.roadmap-dialog');
  const editor = dialog.locator('[data-numeric-editor]');
  const rows = editor.locator('fieldset');
  const overall = rows.filter({ has: page.locator('legend').filter({ hasText: scoreName }) });
  const flagSection = dialog.locator('[data-v4-flags]');
  const workflow = dialog.locator('[data-canonical-workflow]');
  const requireCheck = (ok, check) => {
    if (!ok) throw Object.assign(new Error(), { check });
  };
  async function step(name, run) {
    try {
      const value = await run();
      steps.push({ name, status: 'PASS' });
      return value;
    } catch (cause) {
      // Playwright diagnostics can contain field values and private page text.
      const detail = cause.check || (cause.name === 'TimeoutError' ? 'timed out' : 'check failed');
      steps.push({ name, status: 'FAIL' });
      throw Object.assign(new Error(name + ' failed (' + detail + ')'), { steps });
    }
  }

  async function menu() {
    const toggle = page.locator('#portal-view .menu-toggle');
    if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
  }
  async function openQueue() {
    await page.locator('#portal-view.ra-shell-ready').waitFor();
    await menu();
    await page.locator('button.ra-nav-item[data-workspace="people"]').filter({ hasText: 'People' }).click();
    await menu();
    await button(page, 'Vitality Assessments').click();
    const panel = page.locator('#vitality-assessments-panel');
    await button(panel, 'Founder Roadmap review').click();
    const row = panel.locator('[data-founder-queue] article').filter({ hasText: 'V4.0' });
    await row.waitFor();
    return row;
  }
  async function openCase(row) {
    await button(row, 'Review approved source').click();
    await editor.waitFor();
    const text = await dialog.innerText();
    requireCheck(/member release[^.\n]{0,30}\bheld\b/i.test(text), 'release hold missing');
    requireCheck(/\bTest founder [12]\b/i.test(text), 'test reviewer missing');
  }
  async function reopen() {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await openCase(await openQueue());
  }
  async function submit(control) {
    const old = await control.elementHandle();
    await control.click();
    await old.waitForElementState('hidden');
    await editor.waitFor();
  }

  await step('Verify the TEST portal', async () => {
    requireCheck(/^https:\/\/(?:deploy-preview-[1-9]\d*|[a-f0-9]{24})--revitalizedacademy\.netlify\.app$/.test(origin)
      || /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(origin), 'unexpected origin');
    const loaded = await page.goto(origin + '/portal/', { waitUntil: 'domcontentloaded' });
    requireCheck(loaded?.ok() && new URL(page.url()).origin === origin, 'unexpected page');
    requireCheck(await page.evaluate(() => {
      const env = window.RVA_ENV;
      return env?.environment !== 'production' && env?.projectRef === 'ferlxtisjxdvkjkgkqiy'
        && env.supabaseUrl === 'https://ferlxtisjxdvkjkgkqiy.supabase.co' && env.paymentMode === 'synthetic';
    }), 'unexpected project');
    await page.locator('#login-form').waitFor();
    requireCheck(!(await dialog.count()) && !(await page.locator('[data-founder-queue]').count()), 'signed-out data');
  });
  await step('Sign in with the staff form', async () => {
    await page.locator('#login-email').fill(email);
    await page.locator('#login-password').fill(password);
    await button(page.locator('#login-form'), 'Sign In').click();
    await page.locator('#portal-view.ra-shell-ready').waitFor();
  });
  const row = await step('People > Vitality Assessments > Founder Roadmap review', async () => {
    const entry = await openQueue();
    await proof('01-queue', page, entry);
    return entry;
  });
  const receipt = await step('Review approved source and verify all 13 scores and 40 days', async () => {
    await openCase(row);
    const scores = {};
    requireCheck(await rows.count() === 13, 'expected 13 score fields');
    for (const field of await rows.all()) {
      const name = (await field.locator('legend').innerText()).trim();
      const input = field.locator('input[type="number"]');
      const value = await input.inputValue();
      requireCheck(name && !Object.hasOwn(scores, name) && await input.isEditable()
        && /^\d{1,3}$/.test(value) && Number(value) <= 100, 'invalid score field');
      scores[name] = Number(value);
    }
    const report = dialog.locator('pre[data-v4-body]');
    const plan = dialog.locator('pre[data-v4-plan]');
    await reveal(report);
    const body = await report.textContent();
    await reveal(plan);
    const text = await plan.textContent();
    const days = Array.from(text.matchAll(/^Day (\d+):/gm), match => Number(match[1]));
    requireCheck(body.trim().length && days.length === 40 && days.every((day, i) => day === i + 1), 'report or plan incomplete');
    await proof('02-scores', page, editor);
    return { scores, bodyHash: digest(body), planHash: digest(text), days, planLength: [...text].length };
  });
  const changed = receipt.scores[scoreName] + 1;
  await step('Edit Overall Health Score and save numerical corrections', async () => {
    requireCheck(changed <= 100, 'score cannot increase by one');
    await overall.locator('input[type="number"]').fill(String(changed));
    await overall.locator('textarea').fill(correction);
    await submit(button(editor, 'Save numerical corrections'));
  });
  await step('Reload and check the saved score', async () => {
    await reopen();
    requireCheck(await overall.locator('input[type="number"]').inputValue() === String(changed), 'score did not persist');
    await proof('03-reopened', page, overall);
  });
  await step('Save the health stage and question 92 and 123 test responses', async () => {
    for (const name of flags) await flagSection.getByLabel(name).fill(answer(name));
    await dialog.getByLabel('Reason for this version').fill(reason);
    await submit(button(dialog, 'Save private draft version'));
    for (const name of flags) {
      requireCheck(await flagSection.getByLabel(name).inputValue() === answer(name), 'response did not persist');
    }
    await proof('04-flags', page, flagSection);
  });
  await step('Approve the saved version as the test reviewer', async () => {
    await workflow.getByLabel('Approval or locking rationale').fill(approval);
    await submit(button(workflow, 'Approve this saved version'));
    await proof('05-approval', page, workflow);
  });
  await step('Reload and check the saved history', async () => {
    await reopen();
    const summary = dialog.locator('summary').filter({ hasText: 'Append-only version and audit history' });
    const history = summary.locator('..');
    if (await history.getAttribute('open') === null) await summary.click();
    const visible = await history.innerText();
    requireCheck(visible.includes(approval) && visible.includes(correction) && visible.includes(reason), 'missing history entry');
    requireCheck(await overall.locator('input[type="number"]').inputValue() === String(changed), 'approved score did not persist');
    await proof('06-history', page, history);
  });
  return { ...receipt, changed, mark, steps };
}

module.exports = walk;
