'use strict';
// Only in draft #389. Six JS assets are byte copies from #391 8b8002d.
// Inert UI, synthetic responses, no account code and no service access.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const dir = path.resolve(__dirname,'../tests/fixtures/mobile-clock');
const hashes = require('../tests/fixtures/mobile-clock/hashes.json');
const pages = [
  ['app','mission','40-day mission'],
  ['habits','habits','Habit Tracker'],
  ['nutrition','diary','Meal plans'],
  ['nutrition/summary','summary','Nutrition Summary'],
];
const root = 'previews/local-day/';
module.exports = function clockDemo(put,files) {
  for (const [file,hash] of Object.entries(hashes)) {
    const bytes = fs.readFileSync(path.join(dir,path.basename(file)));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),hash);
    put(root+path.basename(file),bytes);
  }
  for (const file of ['sample.js','review.js','review.css']) put(root+file,fs.readFileSync(path.join(dir,file)));
  // The diary probes a relative module even when the form is inert.
  const scanner = 'member/nutrition/member-barcode-scanner.js';
  assert(files.has(scanner));
  put(root+path.basename(scanner),fs.readFileSync(path.resolve(__dirname,'..',scanner)));
  for (const [page,name] of pages) {
    const source = 'member/'+page+'/index.html';
    assert(files.has(source));
    const html = fs.readFileSync(path.resolve(__dirname,'..',source),'utf8');
    const options = pages.map(([,key,label]) =>
      '<option value="/'+root+key+'/"'+(name===key?' selected':'')+'>'+label+'</option>').join('');
    const bar = `<aside id="clock-review" aria-label="Clock demonstration">
    <div><strong>Local time · Sample data</strong><output>Dec 15 · 23:59:59</output></div>
    <div><select aria-label="Screen">${options}</select><button type="button">Cross midnight</button></div></aside>`;
    const body = html.replace(/<script [^>]*src="([^"?]+)(?:\?[^"]*)?"[^>]*><\/script>/g,(_,url)=>{
      const file=url.slice(1);
      if (file === 'member/navigation/local-day.js') return ''; // Already loaded above with the sample clock.
      if (Object.hasOwn(hashes,file)) return '<script defer src="/'+root+path.basename(file)+'"></script>';
      return files.has(file) && /\/(member-dock|dashboard-view|client-meal-photo|personal-foods)\.js$/.test(url)
        ? '<script defer src="'+url+'"></script>' : '';
    }).replace('<head>',`<head>
  <meta http-equiv="Content-Security-Policy" content="connect-src 'none'; form-action 'none'; object-src 'none'">
  <script src="/${root}review.js"></script>
  <script src="/${root}sample.js"></script>
  <script defer src="/${root}local-day.js"></script>`)
      .replace('</head>','<link rel="stylesheet" href="/'+root+'review.css"></head>')
      .replace(/<body[^>]*>/,tag=>tag+bar);
    assert(!/runtime-config\.js|supabase-2|\/js\/environment\.js|src="https:/.test(body));
    put(root+name+'/index.html',body);
  }
};
