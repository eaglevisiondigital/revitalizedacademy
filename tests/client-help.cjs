const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');

const library = import('../member/app/client-help.mjs');
const features = import('../member/member-help-features.mjs');
const devices = import('../member/member-help-devices.mjs');
const drafts = require('../docs/client-help-drafts.json');

test('every article has a unique slug, topic, keywords, and steps or a release hold', async () => {
  const { helpArticles, helpTopics, searchHelp } = await library;
  const { featureHelpArticles } = await features;
  const { deviceHelpArticles } = await devices;
  const all = [...helpArticles, ...drafts];
  const slugs = new Set(helpArticles.map(article => article.slug));

  assert.equal(featureHelpArticles.length + drafts.length, 31);
  assert.equal(deviceHelpArticles.length, 8);
  assert.equal(helpTopics.size, 8);
  assert.equal(new Set(all.map(article => article.slug)).size, all.length);
  for (const article of all) {
    assert.ok(helpTopics.has(article.category), article.slug);
    assert.match(article.slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.ok(article.title && article.keywords.length);
  }
  for (const article of helpArticles) {
    assert.ok(article.steps.length > 1 && article.steps.every(step => step.trim()), article.slug);
    for (const related of article.related || []) assert.ok(slugs.has(related), related);
  }
  for (const draft of drafts) {
    assert.equal(draft.status, 'not-yet-live');
    assert.ok(draft.reason);
    assert.ok(!slugs.has(draft.slug));
    assert.ok(searchHelp(draft.title).every(article => article.slug !== draft.slug));
  }
  assert.ok(!require('../config/public-files.json').includes('docs/client-help-drafts.json'));
});

test('plain-language questions rank the relevant guide first', async () => {
  const { searchHelp } = await library;
  const cases = [
    ['how do I connect my watch', 'connect-apple-watch'],
    ['How do I connect my Samsung Galaxy Watch?', 'connect-samsung-galaxy-watch'],
    ['Can I sync a Garmin?', 'connect-garmin'],
    ['how to connect a fitbit watch', 'connect-fitbit'],
    ['Where can I see my billing and invoices?', 'view-billing-invoices-and-payments'],
    ['where can I reset my password?', 'reset-your-member-password'],
    ['How do I log a food?', 'log-food-in-your-diary'],
    ['how do I enter readings manually?', 'enter-readings-manually'],
  ];
  for (const [question, expected] of cases) assert.equal(searchHelp(question)[0]?.slug, expected, question);
  for (const question of ['', '  ', 'how do I?', 'unrelated gibberish', 'constructor']) {
    assert.deepEqual(searchHelp(question), [], question);
  }
});

test('member Help is loaded by the signed-in workspace and listed under More', () => {
  const app = fs.readFileSync('member/app/client-home.js', 'utf8');
  const shell = fs.readFileSync('member/app/client-shell.js', 'utf8');
  assert.match(shell, /\['Help Center', `\$\{shell\}#help`\]/);
  assert.match(app, /if \(!account\) return;/);
  assert.match(app, /import\('\.\/client-help\.mjs'\)/);
  assert.match(app, /if \(options\.isCurrent\(\)\) mountHelp\(options\);/);
});
