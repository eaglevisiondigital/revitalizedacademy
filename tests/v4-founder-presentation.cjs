'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID,createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {createFounderPresentation} = require('../scripts/backend/v4-founder-presentation.cjs');
const origin = 'http://127.0.0.1:3911';
const url = origin + '/founder-review/v4';
const reportId = randomUUID();
const token = randomUUID();
const headers = {origin,authorization:'Bearer '+token,'content-type':'application/json'};
const request = (body,extras={}) => new Request(extras.url || url,{
  method:extras.method || 'POST',headers:{...headers,...extras.headers},
  body:typeof body === 'string' ? body : JSON.stringify(body)
});

test('TEST presentation denies production, foreign origins, duplicate or extra keys and release requests',async () => {
  let queries = 0;
  const options = {mode:'TEST',origin,verifySession:() => randomUUID(),pool:{query:() => { queries++; }}};
  for (const change of [{mode:'production'},{origin:'https://revitalizedacademy.com'},{origin:'https://other.invalid'}]) {
    assert.throws(() => createFounderPresentation({...options,...change}),/V4_FOUNDER_DENIED/);
  }
  const handle = createFounderPresentation(options);
  const body = {action:'generate',reportId};
  for (const input of [
    request(undefined,{method:'GET'}),request(body,{headers:{origin:'https://other.invalid'}}),
    request(body,{headers:{authorization:''}}),request(body,{headers:{'content-type':'text/plain'}}),
    request(body,{url:url+'?id='+reportId}),request({...body,actor:randomUUID()}),
    request({...body,action:'read'}),request({...body,action:'release'}),request({...body,action:'approve'}),
    request({...body,action:'read',revision:1,documentHash:'wrong'}),request('{'),request(' '.repeat(513)),
    request(`{"action":"read","action":"generate","reportId":"${reportId}"}`)
  ]) {
    const response = await handle(input);
    assert.equal(response.status,403);
    assert.match(response.headers.get('cache-control'),/no-store/);
    assert.match(response.headers.get('content-security-policy'),/default-src 'none'/);
    const text = await response.text();
    assert.ok(!text.includes(reportId) && !text.includes(token) && !text.includes('data-score'));
  }
  assert.equal(queries,0);
});

test('the original incomplete calibration returns an authenticated hold without a score or member read',async () => {
  const raw = readFileSync(require.resolve('../config/roadmap-v4-openai-adoption.json'),'utf8');
  const queries = [];
  const handle = createFounderPresentation({mode:'TEST',origin,verifySession:s => s === token ? randomUUID() : null,
    pool:{async query(sql) {
      queries.push(sql);
      return {rows:[{calibrationBytes:raw,digest:createHash('sha256').update(raw).digest('hex')}]};
    }}});
  const response = await handle(request({action:'generate',reportId}));
  assert.equal(response.status,409);
  assert.equal(queries.length,1);
  assert.doesNotMatch(queries[0],/member_snapshots|INSERT/);
  const text = await response.text();
  assert.match(text,/Roadmap on hold/);
  assert.doesNotMatch(text,/data-score|calibration_bytes|V4_|<script|<form|<iframe/);
  assert.equal(response.headers.get('referrer-policy'),'no-referrer');
});
