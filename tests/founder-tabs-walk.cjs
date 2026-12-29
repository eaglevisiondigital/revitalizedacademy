'use strict';

// A hosted walk for the fictional TEST case only. Supply a fresh Playwright
// page and a private screenshot sink. No report text is returned or logged.
const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
const digest = value => createHash('sha256').update(value).digest('hex');
const button = (host,name) => host.getByRole('button',{name,exact:true});
const principles = ['Cellular Hydration','Cellular Detoxification','Cellular Nourishment','Cellular Regeneration'];
const focuses = ['Energized','Refined','Athletic','Organized'];

function checkOrigin(origin) {
  assert(/^https:\/\/(?:deploy-preview-[1-9]\d*|[a-f0-9]{24})--revitalizedacademy\.netlify\.app$/.test(origin),
    'An isolated hosted RVA preview is required');
}
async function matrix({page,origin,proof}) {
  checkOrigin(origin);
  const surfaces = [];
  for (const route of ['home','webinar','families']) {
    const response = await page.goto(origin+'/matrix/'+route+'/');
    assert(response?.ok() && new URL(page.url()).origin===origin);
    const family = route==='families';
    const keys = page.locator(family ? '.family-blueprint-card' : '.mk11-key button');
    assert.equal(await keys.count(),4);
    for (let i=0; i<4; i++) {
      const text = await keys.nth(i).innerText();
      assert(text.includes(principles[i]) && text.includes(focuses[i]) && text.includes(String(i+1)));
    }
    assert(await page.locator('main img').evaluateAll(items=>items.length>0 && items.every(img=>img.naturalWidth>0)));
    await proof('matrix-'+route,page,page.locator('main'));
    if (!family) {
      const arcs = page.locator('.mk11-zones path');
      assert.equal(await arcs.count(),4);
      for (let i=0; i<4; i++) {
        await arcs.nth(i).click();
        await page.locator('#matrix-modal.is-open').waitFor();
        assert.equal(await page.locator('#matrix-focus-title').textContent(),focuses[i]);
        await page.keyboard.press('Escape');
      }
    }
    surfaces.push(route);
  }
  return surfaces;
}
async function walk({page, origin, email, password, proof}) {
  checkOrigin(origin);
  const receipt = {origin,steps:[]};
  const dialog = page.locator('.roadmap-dialog');
  const edit = dialog.locator('[data-v4-edit]');
  const body = dialog.locator('pre[data-v4-body]');
  const text = id => edit.locator('[data-v4-edit-panel="'+id+'"] textarea').first();
  const tab = id => edit.locator('[data-v4-edit-tab="'+id+'"]');
  const mark = 'TEST '+randomUUID().slice(0,8);
  async function enter() {
    await page.locator('#portal-view.ra-shell-ready').waitFor();
    const menu = page.locator('#portal-view .menu-toggle');
    async function expand() {
      if (await menu.isVisible() && await menu.getAttribute('aria-expanded') !== 'true') await menu.click();
    }
    await expand();
    await page.locator('button.ra-nav-item[data-workspace="people"]').filter({hasText:'People'}).click();
    await expand();
    await button(page,'Vitality Assessments').click();
    const panel = page.locator('#vitality-assessments-panel');
    await button(panel,'Founder Roadmap review').click();
    const row = panel.locator('[data-founder-queue] article').filter({hasText:'V4.0 garden TEST'});
    await button(row,'Review approved source').click();
    await edit.waitFor();
    assert(/Test founder [12] · Member release HELD · Test copy/.test(await dialog.innerText()));
    assert.equal(await dialog.locator('[data-canonical-workflow] p').filter({hasText:/Test founder [12] · Pending/}).count(),2);
  }
  const response = await page.goto(origin+'/portal/',{waitUntil:'domcontentloaded'});
  assert(response?.ok() && new URL(page.url()).origin===origin);
  assert(await page.evaluate(()=>{
    const env = window.RVA_ENV;
    return env?.environment==='staging' && env.projectRef==='ferlxtisjxdvkjkgkqiy'
      && env.supabaseUrl==='https://ferlxtisjxdvkjkgkqiy.supabase.co' && env.paymentMode==='synthetic';
  }));
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await button(page.locator('#login-form'),'Sign In').click();
  await enter();
  receipt.steps.push('Synthetic Founder signed in and opened held TEST case');
  const before = await body.textContent();
  assert(before.includes('A quieter evening.') && before.includes('Enjoy my garden after work.'));
  const plan = digest(await dialog.locator('pre[data-v4-plan]').textContent());
  const radial = dialog.locator('[data-v4-radial]');
  assert.deepEqual(await radial.locator('[data-v4-principle]').evaluateAll(items=>items.map(el=>el.dataset.v4Principle)), principles);
  assert.equal(await radial.locator('[data-v4-score]').count(),12);
  assert(!/Wise Budgeting is a separate planning score/.test(await dialog.innerText()));
  const planning = radial.locator('[data-v4-score=wise_budgeting] strong');
  assert.equal(await planning.innerText(),'12');
  assert.equal(await planning.evaluate(el=>getComputedStyle(el).color),'rgb(160, 29, 45)');
  await proof('founder-chart',page,radial);
  receipt.steps.push('MK11 scores, four principles and low planning score');
  await dialog.locator('[data-v4-tab=drivers]').click();
  const cards = dialog.locator('[data-v4-driver]');
  assert.equal(await cards.count(),12);
  for (let i=0; i<12; i++) {
    const card = cards.nth(i), disclosure = card.locator('[data-v4-answers]');
    const summary = disclosure.locator('summary');
    await card.locator(':scope > summary').click();
    assert.equal(await disclosure.getAttribute('open'),null);
    await summary.click();
    assert(await disclosure.locator('p').last().isVisible());
    if (!i) await proof('founder-open',page,disclosure);
    await summary.click();
    assert(!await disclosure.locator('p').last().isVisible());
    if (!i) await proof('founder-closed',page,card);
    await card.locator(':scope > summary').click();
  }
  receipt.steps.push('Opened and closed all 12 source disclosures');
  await button(dialog,'Report').click();
  await dialog.locator('[data-v4-tab=overview]').click();
  await button(dialog,'Edit in report').click();
  const inline = dialog.locator('[data-v4-inline=overview]').first();
  const initial = await inline.inputValue();
  await inline.fill(initial+' '+mark+'.');
  assert((await text('overview').inputValue()).includes(mark));
  await proof('founder-inline',page,inline.locator('..'));
  await inline.fill(initial);
  await button(dialog,'Show saved report').click();
  await button(dialog,'Edit text').click();
  assert.equal(await edit.locator('[role=tab]').count(),14);
  let expected = before;
  for (const id of ['overview','cellular_hydration','recommendations']) {
    await tab(id).click();
    const input = text(id);
    const original = await input.inputValue();
    const next = original+' '+mark+'.';
    assert(original && expected.includes(original));
    expected = expected.replace(original,next);
    await input.fill(next);
    assert(await edit.locator('.v4-draft:visible').filter({hasText:mark}).count()===1);
    await proof('founder-edit-'+id,page,id==='recommendations' ? input.locator('..') : edit);
  }
  await dialog.getByLabel('Reason for this version').fill(mark+' checks the private text editor.');
  const save = button(dialog,'Save private draft version');
  const old = await save.elementHandle();
  await save.click();
  await old.waitForElementState('hidden');
  await edit.waitFor();
  assert(digest(await body.textContent())===digest(expected));
  await page.reload({waitUntil:'domcontentloaded'});
  await enter();
  assert(digest(await body.textContent())===digest(expected));
  assert(digest(await dialog.locator('pre[data-v4-plan]').textContent())===plan);
  await proof('founder-reloaded',page,dialog.locator('.roadmap-preview > h2'));
  await button(dialog,'Edit text').click();
  await tab('cellular_hydration').click();
  assert((await text('cellular_hydration').inputValue()).includes(mark));
  await proof('founder-reopened',page,edit);
  receipt.steps.push('Saved and reloaded overview, Driver and recommendation edits. All other text, answers and plan match. Both approvals pending.');
  receipt.afterHash = digest(expected);
  await button(dialog,'Close founder review').click();
  receipt.matrix = await matrix({page,origin,proof});
  return receipt;
}
module.exports = walk;
module.exports.matrix = matrix;
