'use strict';

// Use only signed-in, visible links. Never submit a habit or change an existing one.
module.exports = async function b5({page, origin, auth, shot, expect, B5, responseFor}) {
  B5.viewport = {width: 390, height: 844};
  await page.setViewportSize(B5.viewport);
  const member = origin + '/member/';
  const program = page.locator('nav.shell-dock[aria-label="My Program shortcuts"]:visible');
  const tracker = 'habits/';
  const library = 'nutrition/?view=recipes';
  const direct = nav => nav.locator(':scope > a:visible');
  const labels = async nav => (await direct(nav).allTextContents()).map(s => s.trim());
  const link = (nav, name) => nav.getByRole('link', {name, exact: true});
  async function follow(anchor, route) {
    const url = member + route;
    await anchor.waitFor();
    expect(new URL(await anchor.getAttribute('href'), page.url()).href === url, 'UNEXPECTED_DESTINATION');
    await anchor.click();
    await page.waitForURL(url, {waitUntil: 'domcontentloaded'});
    expect(page.url() === url && await auth('identity'), 'SIGNED_MEMBER_REQUIRED');
  }
  async function habits(nav, key) {
    await follow(link(nav, 'Habits'), tracker);
    await page.locator('#habit-workspace #habit-date[datetime]').waitFor();
    const days = await page.locator('#habit-history > li').count();
    expect(days === 7 && await page.locator('#habit-retry').isHidden(), 'HABITS_READ_FAILED');
    B5[key] = {route: '/member/' + tracker, historyDays: days};
  }

  B5.step = 'home';
  const home = await page.goto(member + 'app/', {waitUntil: 'domcontentloaded'});
  expect(home?.ok() && page.url() === member + 'app/' && await auth('identity'), 'HOME_ACCESS_FAILED');
  const today = page.locator('#client-workspace .today-shortcuts');
  await today.waitFor();
  // Let the optional photo prompt settle before capturing the shortcuts.
  // Skip changes a browser preference. Keep its cross-device PUT off the network.
  await page.locator('#profile-photo-add:visible, #member-avatar:visible, #profile-photo-dialog[open]').first().waitFor();
  const prompt = page.locator('#profile-photo-dialog[open]');
  if (await prompt.isVisible()) {
    const blockPreference = route => route.request().method() === 'PUT'
      ? route.abort('blockedbyclient') : route.fallback();
    await page.route('**/auth/v1/user*', blockPreference);
    try {
      await prompt.getByRole('button', {name: 'Skip for now', exact: true}).click();
      await page.locator('#profile-photo-dialog:not([open]), #profile-photo-skip:text-is("Close for now")')
        .first().waitFor({state: 'attached'});
      if (await prompt.isVisible()) {
        await prompt.getByRole('button', {name: 'Close for now', exact: true}).click();
      }
      await prompt.waitFor({state: 'hidden'});
      B5.photoPromptSkipped = true;
    } finally {
      await page.unroute('**/auth/v1/user*', blockPreference);
    }
  }
  B5.homeShortcuts = await labels(today);
  await shot('home-shortcuts', today);
  expect(B5.homeShortcuts.join('|') === 'Habits|Nutrition|Workouts', 'HOME_SHORTCUTS_CHANGED');
  await habits(today, 'homeHabits');
  B5.step = 'habit editor';
  await page.locator('#habit-add').click();
  const editor = page.locator('#habit-editor[open]');
  await editor.waitFor();
  expect(await editor.locator('#habit-name').isEditable() &&
    (await editor.locator('#habit-name').inputValue()) === '', 'HABIT_EDITOR_NOT_READY');
  await shot('habit-editor', editor);
  await editor.locator('#habit-cancel').click();
  await editor.waitFor({state: 'hidden'});
  B5.editorCancelled = true;

  B5.step = 'program';
  await page.locator('.shell-toggle').click();
  await follow(link(page.locator('#shell-menu'), 'My Program'), 'progress/?section=program');
  await program.waitFor();
  B5.programShortcuts = await labels(program);
  B5.moreButton = await program.getByRole('button', {name: 'More', exact: true}).count() !== 0;
  await shot('program-shortcuts', program);
  expect(B5.programShortcuts.join('|') === 'Progress|Nutrition|Detox|Workouts|Habits' &&
    !B5.moreButton, 'PROGRAM_SHORTCUTS_MISMATCH');
  await habits(program, 'programHabits');
  await shot('habit-tracker', page.locator('#habit-workspace .habit-section-heading'));

  B5.step = 'nutrition';
  await follow(link(program, 'Nutrition'), 'nutrition/');
  const views = page.locator('#nutrition-views');
  await views.waitFor();
  B5.nutritionViews = await labels(views);
  await shot('nutrition-views', views);
  const [listResponse] = await Promise.all([
    responseFor('get_my_client_recipes'), follow(link(views, 'Recipes'), library)
  ]);
  expect(listResponse.ok(), 'RECIPE_LIST_HTTP_ERROR');
  B5.listRequest = listResponse.headers()['sb-request-id'];
  B5.library = '/member/' + library;
  await page.locator('#rm-recipes-card').waitFor();
  expect(await link(views, 'Recipes').getAttribute('aria-current') === 'page' &&
    await link(program, 'Nutrition').getAttribute('aria-current') === 'page', 'RECIPES_OUTSIDE_NUTRITION');
  await shot('recipes-in-nutrition', views);
  const links = page.locator('#rm-recipes-list .rm-recipe-title-link');
  const cards = await links.evaluateAll(nodes => nodes.map(a => ({title: a.textContent.trim(), url: a.href})));
  B5.listed = cards.length;
  const ids = cards.map(card => new URL(card.url).searchParams.get('recipe'));
  B5.distinct = new Set(ids).size;
  expect(B5.listed === 15 && B5.distinct === 15, 'RECIPE_COUNT_MISMATCH');
  expect(cards.every(({title, url}, i) => title && /^[a-f0-9-]{36}$/i.test(ids[i]) &&
    url === member + library + '&recipe=' + ids[i]), 'RECIPE_LINK_MISMATCH');

  B5.recipes = [];
  const dialog = page.locator('#rm-recipe-detail-modal[open]');
  const content = dialog.locator('#rm-recipe-detail-content');
  for (const [i, {title, url}] of cards.entries()) {
    B5.step = 'recipe ' + (i + 1);
    const item = {title, closed: false};
    B5.recipes.push(item);
    const [detail] = await Promise.all([responseFor('get_my_client_recipe'), links.nth(i).click()]);
    await dialog.waitFor();
    await dialog.locator('#rm-recipe-detail-status').filter({hasNotText: /Loading/i}).waitFor({state: 'attached'});
    item.http = detail.status();
    item.request = detail.headers()['sb-request-id'];
    item.matched = page.url() === url && detail.request().postDataJSON()?.p_recipe_id === ids[i] &&
      (await dialog.locator('#rm-recipe-detail-title').innerText()).trim() === title;
    item.loaded = detail.ok() && !(await dialog.locator('#rm-recipe-detail-status').textContent()).trim();
    item.ingredients = (await content.locator('ul li label span:visible').allInnerTexts()).filter(s => s.trim()).length;
    const method = content.locator('ol li:visible, p.rm-recipe-detail-description:visible');
    item.instructionChars = (await method.allInnerTexts()).join('').trim().length;
    item.usable = item.loaded && item.matched && item.ingredients > 0 && item.instructionChars > 0;
    await shot('recipe-' + String.fromCharCode(97 + i), dialog);
    await dialog.getByRole('button', {name: 'Close recipe', exact: true}).click();
    await dialog.waitFor({state: 'hidden'});
    await page.waitForURL(member + library);
    expect(await links.nth(i).isVisible() && await links.count() === 15, 'RECIPE_RETURN_FAILED');
    item.closed = true;
  }
  B5.usable = B5.recipes.filter(r => r.usable && r.closed).length;
  B5.missingIngredients = B5.recipes.filter(r => !r.ingredients).length;
  B5.missingInstructions = B5.recipes.filter(r => !r.instructionChars).length;
  B5.step = 'library after closing all recipes';
  expect(await auth('identity'), 'RECIPE_SESSION_LOST');
  expect(B5.recipes.every(r => r.loaded && r.matched && r.closed), 'RECIPE_DETAIL_FAILED');
  expect(B5.usable === 15, 'RECIPE_CONTENT_INCOMPLETE');
};
