const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM } = require('jsdom');

const portal = path.join(__dirname, '..', 'portal');
const html = fs.readFileSync(path.join(portal, 'index.html'), 'utf8');
const shell = fs.readFileSync(path.join(portal, 'portal-shell.js'), 'utf8');

test('Content Library and Programs shortcut open the same courses and knowledge tools', (t) => {
  const { window } = new JSDOM(html, {
    url: 'https://example.invalid/portal/#content-library',
    runScripts: 'outside-only',
  });
  t.after(() => window.close());
  window.scrollTo = () => {};
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.requestAnimationFrame = (callback) => callback();
  window.eval(shell);

  const { document } = window;
  const library = document.getElementById('program-content-panel');
  const contentTab = document.querySelector('.ra-nav-item[data-workspace="content-library"]');
  const programsTab = document.querySelector('.ra-nav-item[data-workspace="programs"]');
  const programsShortcut = document.querySelector('.ra-subnav [data-target="#program-content-panel"]');
  const knowledgeButtons = document.querySelectorAll('#companion-manage-knowledge');

  assert.equal(document.body.dataset.raWorkspace, 'content-library');
  assert.equal(library.classList.contains('ra-workspace-hidden'), false);
  assert.equal(knowledgeButtons.length, 1);
  assert.ok(library.contains(knowledgeButtons[0]));
  assert.ok(document.getElementById(knowledgeButtons[0].getAttribute('aria-controls')));
  assert.ok(library.querySelector('[data-program-content="courses"]'));

  programsTab.click();
  assert.equal(library.classList.contains('ra-workspace-hidden'), true);
  programsShortcut.click();
  assert.equal(document.body.dataset.raWorkspace, 'content-library');
  assert.equal(library.classList.contains('ra-workspace-hidden'), false);
  assert.equal(window.location.hash, '#content-library');

  programsTab.click();
  contentTab.click();
  assert.equal(library.classList.contains('ra-workspace-hidden'), false);
});
