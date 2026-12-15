'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { JSDOM } = require('jsdom');

const id = '13131313-0000-4111-9111-555555555555';
const recipe = {
  id, title: 'Example recipe', recipe_ingredients: [{ ingredient: 'Tomatoes' }],
  nutrition: { energy_kcal: 100 }
};
const tick = () => new Promise(done => setImmediate(done));

async function open(t, instructions, { detail = true, access = true } = {}) {
  const path = 'member/recipes/' + (detail ? 'detail/' : '');
  const { window } = new JSDOM(readFileSync(path + 'index.html', 'utf8'), {
    url: 'https://example.invalid/' + path + (detail ? '?recipe=' + id : ''),
    runScripts: 'outside-only'
  });
  t.after(() => window.close());
  const doc = window.document;
  const calls = [];
  let authEvent;
  window.HTMLDialogElement.prototype.show = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; };
  window.RVA_ENV = {};
  window.supabase = { createClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: 'member' } } }),
      onAuthStateChange(handler) { authEvent = handler; }
    },
    async rpc(name, args) {
      calls.push([name, args?.p_recipe_id]);
      if (name === 'get_my_client_recipes') return { data: access ? [recipe] : null };
      return { data: { ...recipe, instructions } };
    }
  }) };
  window.eval(readFileSync('member/member-recipes.js', 'utf8'));
  await tick();
  if (!detail) {
    doc.querySelector('.rm-recipe-title-link').click();
    await tick();
    assert.ok(doc.querySelector('#rm-recipe-detail-modal').open);
  }
  const expected = [['get_my_client_recipes', undefined]];
  if (access) expected.push(['get_my_client_recipe', id]);
  assert.deepEqual(calls, expected);
  return { doc, authEvent };
}

test('Library dialog keeps plain-text instructions between ingredients and nutrition and clears them on sign-out', async t => {
  const directions = 'Mix well.\n\n<img src=x onerror=alert(1)> & serve.';
  const { doc, authEvent } = await open(t, directions, { detail: false });
  const body = doc.querySelector('#rm-recipe-detail-content');
  assert.deepEqual([...body.querySelectorAll('h3')].map(n => n.textContent),
    ['Ingredients', 'Instructions', 'Nutrition']);
  assert.equal(body.querySelector('p').textContent, directions);
  assert.equal(body.querySelector('img'), null);
  assert.ok(body.querySelector('input[type=checkbox]'));
  authEvent('SIGNED_OUT');
  assert.equal(body.textContent, '');
});

test('Standalone recipe renders every numbered step once', async t => {
  const { doc } = await open(t, 'Step 1. Slice.\r\n\r\n2) Blend.\n3. Serve.');
  assert.equal(doc.querySelector('#recipe-detail-page').hidden, false);
  assert.equal(doc.querySelector('ol').previousElementSibling.textContent, 'Instructions');
  assert.deepEqual([...doc.querySelectorAll('ol li')].map(li => li.textContent), ['Slice.', 'Blend.', 'Serve.']);
});

test('No empty or invented instruction section', async t => {
  for (const value of [null, ' \n\t', {}]) {
    const { doc } = await open(t, value);
    assert.deepEqual([...doc.querySelectorAll('h3')].map(n => n.textContent), ['Ingredients', 'Nutrition']);
  }
});

test('Denied library access cannot fetch or render recipe details', async t => {
  const { doc } = await open(t, 'Do not show', { access: false });
  assert.equal(doc.querySelector('#rm-recipe-detail-content').textContent, '');
  assert.match(doc.querySelector('#recipes-access-status').textContent, /unavailable/);
});
