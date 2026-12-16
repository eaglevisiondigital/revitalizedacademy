'use strict';
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');

// Hash the published method text as saved in the pre-import snapshots. Ordered
// lists get their numbers from the browser, so reconstruct those markers first.
const recipes = [
  ['Sauerkraut', '102', 3, 503, 'b7f33837fe90a079db0185e19378e1f5efc123fe9b063e462d22998e3c0e5ee3'],
  ['Raw Tomato Soup', '101', 12, 138, 'a96f9aaa88d920a2558e6e269a99c56d3d361ff5a99888a81c4fac7f5c7a46fb'],
  ['Veggie Broth', '103', 12, 325, '6f6d58e5cbeeca5e64ec53a47b84810083d64cd9d3d5cb440ab2ed3ba0d1e074']
];

module.exports = async ({ login, shot, base }) => {
  assert.match(base, /^https:\/\/(?:deploy-preview-\d+|[a-f0-9]{24})--revitalizedacademy\.netlify\.app$/);
  const page = await login('member');
  const previous = page.viewportSize();
  await page.setViewportSize({ width: 1180, height: 1060 });
  try {
    await page.goto(base + '/member/app/');
    await page.locator('.dock [data-panel="more"]').click();
    await page.locator('#more-links').getByRole('link', { name: 'Recipes', exact: true }).click();
    const library = base + '/member/recipes/';
    const body = page.locator('#rm-recipe-detail-content');
    const receipts = [];
    for (const [title, suffix, ingredientCount, chars, hash] of recipes) {
      await page.waitForURL(library);
      await page.getByRole('searchbox', { name: 'Search recipes' }).fill(title);
      const link = page.getByRole('link', { name: 'View recipe: ' + title, exact: true });
      const id = '68141214-0000-4000-8000-000000000' + suffix;
      const direct = new URL(await link.getAttribute('href'), base).href;
      assert.equal(direct, library + 'detail/?recipe=' + id);
      await link.click();
      const slug = title.toLowerCase().replaceAll(' ', '-');
      for (const surface of ['dialog', 'page']) {
        if (surface === 'page') await page.goto(direct);
        await page.locator(surface === 'dialog' ? '#rm-recipe-detail-modal[open]' : '#recipe-detail-page').waitFor();
        await body.getByRole('heading', { name: 'Instructions', exact: true }).waitFor();
        assert.equal(page.url(), surface === 'dialog' ? library + '?recipe=' + id : direct);
        assert.equal(await page.locator('#rm-recipe-detail-title').textContent(), title);
        assert.deepEqual(await body.locator('h3').allTextContents(), ['Ingredients', 'Instructions', 'Nutrition']);
        assert.equal(await body.getByRole('checkbox').count(), ingredientCount);
        const steps = await body.locator('ol li').allTextContents();
        const method = steps.length
          ? steps.map((line, i) => (i + 1) + '. ' + line).join('\n')
          : await body.locator('p.rm-recipe-detail-description').textContent();
        assert.equal(method.length, chars);
        assert.equal(createHash('sha256').update(method).digest('hex'), hash);
        const caption = surface === 'dialog'
          ? 'Member Home → More → Recipes → Search → ' + title + '.'
          : 'Standalone member page for ' + title + '.';
        await shot(page, '02-' + slug + '-' + surface, caption + ' All ' + chars +
          ' characters of the saved method match the import snapshot. Ingredients and nutrition remain visible.');
        receipts.push({ title, surface, chars, sha256: hash });
      }
      await page.getByRole('link', { name: 'Browse Recipes', exact: true }).click();
    }
    await page.waitForURL(library);
    return receipts;
  } finally {
    if (previous) await page.setViewportSize(previous);
  }
};
