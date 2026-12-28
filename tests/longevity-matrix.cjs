'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const publicFiles = require('../config/public-files.json');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const art = 'assets/images/longevity-matrix-mk11.svg';
const poster = 'assets/images/video-thumb-longevity-matrix-mk11.png';
const principles = ['Cellular Hydration', 'Cellular Detoxification', 'Cellular Nourishment', 'Cellular Regeneration'];
const focus = ['Energized', 'Refined', 'Athletic', 'Organized'];
const drivers = [
  ['Cellular Hydration', 'Systemic Detoxification', 'Electrobiology Regulation'],
  ['G.I. Renovation', 'Hormone Balancing', 'Neural Repatterning'],
  ['Living Diet', 'Functional Training', 'Holistic Recovery'],
  ['Momentum Regimens', 'Mentality Realignment', 'Wise Budgeting']
];
function surface(t, file) {
  const {window} = new JSDOM(read(file), {
    runScripts: 'outside-only', url: 'https://example.invalid/' + file
  });
  t.after(() => window.close());
  window.matchMedia = () => ({matches:false});
  return window;
}
const texts = (node, selector) => [...node.querySelectorAll(selector)].map(el => el.textContent.trim());

test('MK11 sectors have the clockwise labels and reference colors in the actual artwork', t => {
  const {window} = new JSDOM(read(art), {contentType:'image/svg+xml'});
  t.after(() => window.close());
  const doc = window.document;
  const colors = ['#fff89a', '#f5b2b5', '#9ae5f4', '#dbbcdf'];
  focus.forEach((name, i) => {
    const group = doc.getElementById(name.toLowerCase());
    const sector = group.querySelector('use');
    assert.equal(group.getAttribute('transform') || sector.getAttribute('transform'), [null, 'rotate(90)', 'rotate(180)', 'rotate(-90)'][i]);
    assert.equal(sector.getAttribute('fill'), colors[i]);
    assert.deepEqual(texts(group, '.cellular, .principle, .focus'), ['CELLULAR', principles[i].split(' ')[1], name.toUpperCase()]);
  });
  for (const file of [art, poster, 'assets/social-share/website.png', 'member/roadmap/index.html',
    'member/roadmap/client-roadmap.css', 'member/roadmap/client-roadmap.js', 'member/roadmap/route.js']) {
    assert.ok(publicFiles.includes(file), file);
  }
});

for (const file of ['index.html', 'webinar.html']) {
  test(file + ' opens each sector in order with the right three Drivers', t => {
    const w = surface(t, file);
    const doc = w.document;
    w.eval(read('js/app.js'));
    const image = doc.querySelector('.matrix-approved-art, .wf-matrix-live-art');
    assert.equal(image.getAttribute('src'), art);
    assert.ok(image.alt.includes('Cellular Hydration, Cellular Detoxification, Cellular Nourishment and Cellular Regeneration'));
    const buttons = [...doc.querySelectorAll('[data-matrix-target]')];
    assert.equal(buttons.length, 4);
    buttons.forEach((button, i) => {
      assert.equal(button.dataset.matrixTarget, focus[i].toLowerCase());
      assert.equal(button.getAttribute('transform'), 'rotate(' + i * 90 + ')');
      assert.match(button.getAttribute('aria-label'), new RegExp(principles[i]));
      button.dispatchEvent(new w.KeyboardEvent('keydown', {key: i % 2 ? 'Enter' : ' '}));
      assert.equal(doc.querySelector('#matrix-modal').getAttribute('aria-hidden'), 'false');
      assert.equal(doc.querySelector('#matrix-focus-title').textContent, focus[i]);
      assert.deepEqual(texts(doc,'.matrix-focus-row-title'), drivers[i]);
      doc.dispatchEvent(new w.KeyboardEvent('keydown', {key:'Escape'}));
      assert.equal(doc.querySelector('#matrix-modal').getAttribute('aria-hidden'), 'true');
      assert.equal(doc.activeElement, button);
    });
    if (file === 'webinar.html') {
      assert.deepEqual(texts(doc,'.wf-pill-grid b'), focus);
      assert.deepEqual(texts(doc,'.wf-pill-grid strong'), principles);
      assert.equal(doc.querySelector('.matrix-svg-overlay a').getAttribute('href'),'https://youtu.be/ti0p-qibQao');
    }
  });
}

test('Family Health, brand artwork, and both Matrix video buttons use the current order', t => {
  const family = surface(t, 'families.html').document;
  assert.deepEqual(texts(family, '#family-matrix h3'), focus);
  assert.deepEqual(texts(family, '#family-matrix strong'), principles);
  assert.ok(surface(t,'brand-guide/index.html').document.querySelector('a[href="/' + art + '"]'));
  for (const file of ['index.html','vitality-next.html']) {
    const button = surface(t,file).document.querySelector('button[aria-label="Play The Longevity Matrix"]');
    assert.equal(button.querySelector('img').getAttribute('src'),poster);
  }
});

test('member Roadmap uses the same public diagram without painting a held report or score', t => {
  const w = surface(t, 'member/roadmap/index.html');
  w.eval(read('member/roadmap/client-roadmap.js'));
  const target = w.document.getElementById('client-section-content');
  const snapshot = { report:{status:'held',message:'SYNTHETIC_HELD_REPORT'} };
  w.RVAClientRoadmap.render(target, snapshot, {starting_score:73});
  assert.deepEqual(texts(target,'.roadmap-matrix li'), principles);
  assert.equal(target.querySelector('.roadmap-matrix img').getAttribute('src'), '/' + art);
  assert.equal(target.querySelector('.roadmap-score'), null);
  assert.doesNotMatch(target.textContent, /SYNTHETIC_HELD_REPORT/);
});

test('the Matrix preview uses the pinned TEST queue, local SDK and authenticated member route', t => {
  const {build, previewConfig} = require('../scripts/staging/founder-queue/build.cjs');
  const suffix='--revitalizedacademy.netlify.app';
  const env={NETLIFY:'true', CONTEXT:'deploy-preview', SITE_ID:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
    HEAD:'codex/rva-matrix-chart-dropdown-20261227', REVIEW_ID:'461', COMMIT_REF:'a'.repeat(40),
    DEPLOY_URL:'https://'+'b'.repeat(24)+suffix, DEPLOY_PRIME_URL:'https://deploy-preview-461'+suffix,
    RVA_R12_PREVIEW_PUBLISHABLE_KEY:'sb_publishable_'+'f'.repeat(32)};
  for (const patch of [{CONTEXT:'production'}, {HEAD:'main'}, {SITE_ID:'other'}, {REVIEW_ID:'432'},
    {DEPLOY_PRIME_URL:'https://revitalizedacademy.com'}, {RVA_R12_PREVIEW_PUBLISHABLE_KEY:'secret'}]) {
    assert.throws(()=>previewConfig({...env,...patch}));
  }
  const output=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'rva-matrix-'));
  t.after(()=>fs.rmSync(output,{recursive:true,force:true}));
  assert.equal(build(env,output).projectRef,'ferlxtisjxdvkjkgkqiy');
  const built=name=>fs.readFileSync(path.join(output,name),'utf8');
  assert.match(built('index.html'),/longevity-matrix-mk11.svg/);
  assert.match(built('matrix-webinar.html'),/longevity-matrix-mk11.svg/);
  assert.equal(built(art),read(art));
  assert.match(built('runtime-config.js'),/"paymentMode":"synthetic"/);
  assert.match(built('portal/v3-founder-review/founder.js'),/v4Answers/);
  assert.match(built('member/roadmap/index.html'),/src="\/js\/supabase.min.js"/);
  assert.match(built('member/roadmap/route.js'),/member_paid_access_allowed/);
  assert.doesNotMatch(built('_redirects'),/^\/ /m);
  assert.doesNotMatch(built('portal/portal.js')+built('js/revitalized-data.js'),/voalfpxiyznnqfcqcymd/);
  assert.match(built('_headers'),/no-store/);
});
