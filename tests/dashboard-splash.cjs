'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { applyDashboardSplash } = require('../scripts/dashboard-splash-edits.cjs');

const root = path.resolve(__dirname, '..');
const logo = '/assets/images/revitalized-logo-light-approved.png';
const member = '<head></head><body><main id="client-wait"></main><div class="member-home" id="client-workspace" hidden></div></body>';
const staff = fs.readFileSync(path.join(root, 'portal/index.html'), 'utf8');

for (const [name, html, gate] of [
  ['member', member, '#client-workspace[hidden]'],
  ['staff', staff, '#portal-view.hidden'],
]) {
  test(`${name} splash is inside the existing gated dashboard and uses the approved artwork`, () => {
    const original = new JSDOM(html);
    const result = new JSDOM(applyDashboardSplash(html));
    const doc = result.window.document;
    const layer = doc.querySelector(gate + ' > .rva-dashboard-splash[aria-hidden="true"]');
    const style = doc.querySelector('head link[rel="stylesheet"][href^="/css/dashboard-splash.css"]');
    assert.equal(layer.querySelector('img[alt=""]').getAttribute('src'), logo);
    assert.equal(createHash('sha256').update(fs.readFileSync(path.join(root, logo))).digest('hex'),
      '23d5ed12350a7e8f960820a9c454f7a80a3c21d819c6c63eabddd8c49001eb0c');
    assert.ok(fs.existsSync(path.join(root, style.getAttribute('href').split('?')[0])));
    assert.throws(() => applyDashboardSplash(result.serialize()), /access gate/);
    layer.remove();
    style.remove();
    const normalize = dom => dom.serialize().replace(/>\s+</g, '><');
    assert.equal(normalize(result), normalize(original));
  });
}

test('reject changed, ambiguous and non-dashboard shells', () => {
  for (const html of [member.replace(' hidden', ''), member + staff, '<head></head><main></main>']) {
    assert.throws(() => applyDashboardSplash(html), /access gate/);
  }
});
