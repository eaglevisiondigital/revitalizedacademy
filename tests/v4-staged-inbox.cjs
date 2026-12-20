'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createServer} = require('node:http');
const {once} = require('node:events');
const previewFetch = globalThis.fetch;
const {setup} = require('./fixtures/v4-private-store.cjs');
const {createFounderPresentation} = require('../scripts/backend/v4-founder-presentation.cjs');

test('TEST preview discovers a synthetic package only for granted Founders',async t => {
  const {db,actors,options,target,store,document,output} = await setup(t);
  actors.member = (await db.query('SELECT member_user FROM rva_v4_test.requests WHERE report_id=$1',
    [target.reportId])).rows[0].member_user;
  const server = createServer(async (req,res) => {
    const request = new Request(origin + req.url,{
      method:req.method,headers:req.headers,body:req,duplex:'half'
    });
    const response = await handle(request);
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(await response.text());
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  const handle = createFounderPresentation({...options,origin});
  async function post(actor,status=200,body={action:'inbox'}) {
    const res = await previewFetch(origin + '/founder-review/v4',{method:'POST',
      headers:{origin,authorization:'Bearer '+actor,'content-type':'application/json'},
      body:JSON.stringify(body)});
    assert.equal(res.status,status);
    assert.match(res.headers.get('cache-control'),/no-store/);
    const html = await res.text();
    if (status !== 200) assert.doesNotMatch(html,/Synthetic|data-score/);
    return html;
  }
  assert.match(await post('reader'),/No staged reports/);
  const key = await store.save(target,await store.request(target),output);
  const html = await post('reader');
  assert.match(html,/Synthetic summary/);
  assert.equal(html.replace('<article>','').replace('</article>',''),await post('reader',200,{action:'read',...key}));
  assert.equal((html.match(/data-score=/g)||[]).length,13);
  for (const [name,score] of Object.entries({...document.scores.drivers,overall:document.scores.overall})) {
    assert.ok(html.includes('data-score="' + name + '">' + score.value + '<'));
  }
  for (const actor of ['staff','member','unknown']) {
    await post(actor,403);
    await post(actor,403,{action:'read',...key});
  }
  await db.exec('CREATE ROLE authenticated; SET ROLE authenticated');
  await assert.rejects(db.query('SELECT * FROM rva_v4_test.drafts'),/permission denied/);
  await db.exec('RESET ROLE');
  await db.query('UPDATE rva_v4_test.grants SET active=false WHERE actor=$1',[actors.reader]);
  assert.match(await post('reader'),/No staged reports/);
  await post('reader',403,{action:'read',...key});
  await db.query('DELETE FROM rva_v4_test.drafts WHERE report_id=$1',[key.reportId]);
  assert.match(await post('author'),/No staged reports/);
  assert.equal((await db.query('SELECT * FROM rva_v4_test.drafts')).rows.length,0);
});
