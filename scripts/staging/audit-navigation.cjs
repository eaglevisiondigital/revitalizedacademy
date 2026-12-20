'use strict';
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const source = require('./audit-navigation/source.json');

// Only the isolated comparison page loads #388 styles and behavior.
// The fragments and line deltas come from git show 731af3e:<file>. Check
// the reconstructed bytes before writing so no preview can silently drift.
module.exports = function(write,read) {
  const base='previews/navigation-388/';
  for (const [file,{sha256,hunks}] of Object.entries(source.files)) {
    const lines=read(file).toString().match(/[^\n]*\n|[^\n]+$/g);
    for(const [offset,count,text] of hunks.slice().reverse()) lines.splice(offset,count,text);
    const result=lines.join('');
    assert.equal(createHash('sha256').update(result).digest('hex'),sha256,file);
    if(hunks.length) write(base+file,result);
  }
  const comparison=`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'none'">
<title>Navigation preview | ReVitalized Academy</title>
<link rel="stylesheet" href="/portal/affiliate-office/shell.css">
<link rel="stylesheet" href="member/app/client-home.css">
<link rel="stylesheet" href="css/review-standard.css">
<link rel="stylesheet" href="member/navigation/member-dock.css">
<style>.office-shell{min-height:0;padding:0}.member-home{min-height:0;background:none;border:0}body{margin:0}main{padding:2rem 1rem;text-align:center;color:#f7f3e9}</style>
<script defer src="member/navigation/member-dock.js"></script>
</head><body>
<section class="portal-view office-shell"><header class="office-topbar office-dashboard-header">
<strong>Staff portal</strong><div class="topbar-actions">${source.button}</div></header></section>
<main><h1>Navigation preview</h1><p>Staff header and member dock from PR #388</p></main>
<div class="member-home">${source.dock}<nav id="more-links" hidden></nav></div>
</body></html>`;
  write(base+'index.html',comparison);
  // Compare the integrated controls without changing the real login gates.
  const dock=read('member/app/index.html').toString().match(/<nav class="dock rva-home-dock"[^>]*>[\s\S]*?<\/nav>/)[0];
  const button=read('portal/index.html').toString().match(/<button class="icon-button menu-toggle [^>]*>[\s\S]*?<\/button>/)[0];
  write('previews/navigation/index.html',comparison
    .replace(source.dock,dock).replace(source.button,button)
    .replace('PR #388','the current draft')
    .replaceAll('href="member/', 'href="/member/')
    .replace('href="css/', 'href="/css/')
    .replace('src="member/', 'src="/member/'));

};
