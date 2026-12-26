'use strict';

// Add the held V4 editor to a fresh, isolated TEST portal. Reuse the portal's
// sign-in and runtime, and include the real Matrix sections without signup,
// payments, analytics, external scripts or video playback.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { compose } = require('../../founder-queue.cjs');
const root = path.resolve(__dirname,'../../..');
const manifest = new Set(require('../../../config/public-files.json'));
const dir = 'portal/v3-founder-review/';

module.exports = function attach(output) {
  const dist = path.resolve(output);
  assert.notEqual(dist,root);
  assert.equal(fs.realpathSync(dist),dist);
  function read(file, base=root) {
    const target = path.join(base,file);
    assert.equal(fs.realpathSync(target),target);
    assert(fs.lstatSync(target).isFile());
    return fs.readFileSync(target);
  }
  function write(file,contents) {
    const target = path.join(dist,file);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    assert.equal(fs.realpathSync(path.dirname(target)),path.dirname(target));
    if (fs.existsSync(target)) assert(read(file,dist).equals(Buffer.from(contents)), 'Conflicting asset '+file);
    else fs.writeFileSync(target,contents,{flag:'wx'});
  }
  const runtime = read('runtime-config.js',dist).toString();
  assert(runtime.includes('https://ferlxtisjxdvkjkgkqiy.supabase.co') &&
    runtime.includes('synthetic') && /staging|local/.test(runtime) && !/voalfpxiyznnqfcqcymd|production/.test(runtime),
    'Requires the isolated TEST runtime');
  const page = 'portal/index.html';
  const html = read(page,dist).toString();
  assert(html.includes('/runtime-config.js') && html.includes('portal-vitality-assessments.js') && html.includes('</body>'));
  const scripts = ['vitality-roadmap-view.js','v3-numeric-review.js','founder.js'];
  for (const file of ['workspace.css',...scripts.slice(0,2)]) write(dir+file,read(dir+file));
  write(dir+'founder.js',compose(read('scripts/staging/founder-queue/founder.source').toString(),{preview:true}));
  const portal = html.replace(/<(?:link|script)\b[^>]+(?:src|href)="\/portal\/v3-founder-review\/[^"]+"[^>]*>(?:<\/script>)?/gi, '')
    .replace('</head>','<link rel="stylesheet" href="/'+dir+'workspace.css">\n</head>')
    .replace('</body>',scripts.map(name=>'<script defer src="/'+dir+name+'"></script>').join('\n')+'\n</body>');
  assert.equal(portal.split(dir+'founder.js').length,2);
  fs.writeFileSync(path.join(dist,page),portal);

  for (const file of ['assets/images/longevity-matrix-mk11.png', 'css/matrix-mk11.css',
      'css/styles.css','css/webinar-founders.css','css/family-health77.css','css/family-health78.css',
      'css/family-health79.css','css/header-glass.css','js/app.js',
      ...['energized','refined','athletic','organized'].flatMap(name =>
        ['family-icon-'+name+'.png','assets/images/icon-'+name+'-approved.png'])]) {
    assert(manifest.has(file),file);
    write(file,read(file));
  }
  function section(file, marker, end) {
    const source = read(file).toString();
    const start = source.indexOf(marker);
    const stop = source.indexOf(end,start);
    assert(start >= 0 && stop > start && source.lastIndexOf(marker) === start, file);
    return source.slice(start,stop);
  }
  const previews = [
    ['home','',section('index.html','<section class="matrix-section','<div class="matrix-cta-row">')+'</section>',[]],
    ['webinar','wf-page',section('webinar.html','<section class="wf-section wf-matrix">','</section>')+'</section>'+
      section('webinar.html','<div class="matrix-modal"','</main>'),['webinar-founders']],
    ['families','family-health-page77',section('families.html','<section class="family-matrix-section','</section>')+'</section>',
      ['family-health77','family-health78','family-health79']],
  ];
  for (const [route,bodyClass,section,extra] of previews) {
    const markup = section.replace(/<a\b[^>]*>[\s\S]*?<\/a>/g,'')
      .replace(' Click the center to watch the Longevity Matrix overview.','')
      .replaceAll('src="assets/', 'src="/assets/').replaceAll('src="family-icon-', 'src="/family-icon-');
    assert(!/https?:|<script|<form|<iframe/i.test(markup));
    const css = ['styles',...extra,'matrix-mk11'].map(name =>
      '<link rel="stylesheet" href="/css/'+name+'.css">').join('\n');
    write('matrix/'+route+'/index.html','<!doctype html><html lang="en"><head><meta charset="utf-8">'+
      '<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">'+
      '<title>Longevity Matrix | '+route+' TEST</title>'+css+'</head><body class="'+bodyClass+'"><main>'+
      markup+'</main><script src="/js/app.js"></script></body></html>\n');
  }
};
