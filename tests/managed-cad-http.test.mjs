import {test} from 'node:test';
import assert from 'node:assert/strict';
import {managedCadPage} from '../netlify/functions/_shared/managed-cad-page.mjs';

// Exercise the production handler with in-memory Requests. Do not navigate,
// mount a card frame or use a session. The separate DOM suite covers interaction.
const url='https://revitalizedacademy.com/membership-payments/';
const load=(path='',options={})=>managedCadPage(new Request(new URL(path,url),options));
for(const path of ['', 'portal.js']){
  const asset=path||'review page';
  test(asset+' refuses a request body and returns no content',async()=>{
    for(const method of ['POST','PUT','PATCH']){
      const r=load(path,{method,body:'test'});
      assert.equal(r.status,404);
      assert.equal(await r.text(),'');
    }
  });
  test(asset+' refuses identifiers in the query and alternate origins',async()=>{
    for(const address of [url+path+'?document=synthetic',url+path+'?amount=1',
          url.replace('https:', 'http:')+path, url.replace('.com/', '.com.invalid/')+path]){
      const r=load(address);
      assert.equal(r.status,404);
      assert.equal(await r.text(),'');
    }
  });
  test(asset+' never reflects an authorization header or cookie',async()=>{
    const response=load(path,{headers:{Authorization:'Bearer local-check',Cookie:'test=local-check'}});
    const anonymous=load(path);
    assert.equal(response.status,200);
    assert.equal(response.headers.get('cache-control'),'private, no-store');
    assert.equal(response.headers.get('referrer-policy'),'no-referrer');
    assert.equal(response.headers.get('set-cookie'),null);
    assert.deepEqual([...response.headers],[...anonymous.headers]);
    assert.equal(await response.text(),await anonymous.text());
  });
}
test('review begins with two independent required approvals and no card inputs',async()=>{
  const html=await load().text();
  const inputs=html.match(/<input[^>]*type="checkbox"[^>]*>/g);
  assert.equal(inputs.length,2);
  for(const [i,id] of ['payment','saved'].entries()){
    assert.match(inputs[i],new RegExp('id="'+id+'"'));
    assert.match(inputs[i],/\brequired\b/);
    assert.doesNotMatch(inputs[i],/\bchecked\b/);
  }
  assert.doesNotMatch(html,/<iframe\b|autocomplete="cc-/i);
});
test('unverified visitors see neither assignment nor approval actions',async()=>{
  const html=await load().text();
  for(const id of ['review','approvals','staff','review-link']){
    assert.match(html,new RegExp('<[^>]+id="'+id+'"[^>]*\\bhidden\\b'));
  }
});
