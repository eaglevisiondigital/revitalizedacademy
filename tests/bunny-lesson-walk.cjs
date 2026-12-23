'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {walk, advancing} = require('../scripts/staging/bunny-lesson-walk.cjs');

test('requires moving video before capturing a lesson', () => {
  const start = {width:1280, height:720, ready:4, time:1, frames:30, paused:false, error:null};
  const end = {...start, time:6, frames:180};
  assert.equal(advancing(start, end), true);
  for (const change of [
    {time:5.9}, {time:NaN}, {frames:30}, {frames:undefined}, {width:0},
    {height:0}, {ready:1}, {paused:true}, {error:2},
  ]) assert.equal(advancing(start, {...end, ...change}), false);
  assert.equal(advancing({...start, paused:true}, end), false);
});

test('rejects other sites before making a request', async () => {
  await assert.rejects(walk({url:() => 'https://example.invalid/'}), /Use the staging preview/);
});

test('rejects the wrong project and build before opening a course', async () => {
  const page = {
    url:() => 'https://deploy-preview-411--revitalizedacademy.netlify.app/member/',
    request:{get:async () => ({ok:() => true, json:async () => ({commit:'wrong',projectRef:'wrong'})})},
  };
  await assert.rejects(walk(page), /Preview build mismatch/);
});
