import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {servePlayback} from '../scripts/staging/course-playback.mjs';

const binding = {
  origin:'https://deploy-preview-123--revitalizedacademy.netlify.app',
  immutable:'https://'+'a'.repeat(24)+'--revitalizedacademy.netlify.app',
  key:'sb_publishable_test', project:'https://ferlxtisjxdvkjkgkqiy.supabase.co',
};
const context={site:{id:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'},deploy:{context:'deploy-preview'}};
const enrollment='00000000-0000-4000-8000-000000000001';
const lesson='00000000-0000-4000-8000-000000000002';
const media='00000000-0000-4000-8000-000000000003';
const authorized={lesson_id:lesson,media_url:media};
function request({origin=binding.origin,source=origin,token=true,body={enrollment,lesson}}={}) {
  return new Request(origin+'/.netlify/functions/course-playback',{method:'POST',body:JSON.stringify(body),
    headers:{Origin:source,'Content-Type':'application/json',...(token?{Authorization:'Bearer member'}:{})}});
}

test('preview rejects production, untrusted origins, missing credentials and caller-supplied media', async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>{throw Error('unexpected fetch')});
  const run=(opts,ctx=context,b=binding)=>servePlayback(request(opts),ctx,b,()=>null);
  assert.equal((await run({origin:'https://revitalizedacademy.com'})).status,404);
  assert.equal((await run({source:'https://bad.invalid'})).status,403);
  assert.equal((await run({}, {...context,deploy:{context:'production'}})).status,404);
  assert.equal((await run({},context,{...binding,project:'https://voalfpxiyznnqfcqcymd.supabase.co'})).status,404);
  assert.equal((await run({},context,{...binding,key:'sb_secret_test'})).status,404);
  assert.equal((await run({token:false})).status,401);
  assert.equal((await run({body:{enrollment,lesson,video:media}})).status,400);
  assert.equal((await run({body:{enrollment,lesson:[lesson]}})).status,400);
  assert.equal(fetch.mock.callCount(),0);
});

test('only the 10-minute TEST lesson embed is returned, never an arbitrary recording or CDN key', async t=>{
  const key='local-test-only-key';
  const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json({...authorized,notes:'private'}));
  for (const origin of [binding.origin,binding.immutable]) {
    const response=await servePlayback(request({origin}),context,binding,()=>key);
    assert.equal(response.status,200);
    const [endpoint,opts]=fetch.mock.calls.at(-1).arguments;
    assert.equal(endpoint,binding.project+'/rest/v1/rpc/get_my_member_course_lesson');
    assert.equal(opts.headers.authorization,'Bearer member');
    assert.equal(opts.headers.apikey,binding.key);
    assert.equal(opts.redirect,'error');
    assert.deepEqual(JSON.parse(opts.body),{p_enrollment_id:enrollment,p_lesson_id:lesson});
    assert.match(response.headers.get('Cache-Control'),/no-store/);
    const result=await response.json();
    assert.deepEqual(Object.keys(result),['url']);
    const url=new URL(result.url);
    assert.equal(url.origin,'https://iframe.mediadelivery.net');
    assert.equal(url.pathname,'/embed/838059/'+media);
    const expires=Number(url.searchParams.get('expires'));
    const remaining=expires-Math.floor(Date.now()/1000);
    assert.ok(remaining >= 598 && remaining <= 600);
    assert.equal(url.searchParams.get('token'),createHash('sha256').update(key+media+expires).digest('hex'));
    assert.equal(url.searchParams.get('autoplay'),'false');
    assert.equal(result.url.includes(key),false);
  }
});

test('missing key, expired session, denial, mismatched lesson and failed TEST reads fail closed', async t=>{
  let status=200, body=authorized, reads=0;
  t.mock.method(globalThis,'fetch',async()=>Response.json(body,{status}));
  const run=()=>servePlayback(request(),context,binding,()=>{reads++;return ''});
  for ([status,body] of [[401,{}],[403,{}],[500,{}],[200,null],[200,{...authorized,lesson_id:media}],
    [200,{...authorized,media_url:'https://evil.invalid/'}]]) {
    const result=await run();
    assert.equal(result.status,status===200 ? 404 : status===500 ? 502 : status);
    assert.equal((await result.json()).url,undefined);
  }
  assert.equal(reads,0);
  body=authorized;
  assert.equal((await run()).status,503);
});
