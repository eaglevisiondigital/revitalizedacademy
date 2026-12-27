import '../managed-setup/offline.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {matchesReaderResponse,uniqueProofObject,proofWindow} from './proof-input.mjs';

// Synthetic metadata only. No requests or environment access.
const expected='https://reader.invalid/decision';
function accepts(headers={},metadata={},bytes=80){
  const values={'content-type':'application/json',...headers};
  return matchesReaderResponse({url:expected,status:200,redirected:false,
    headers:{get:k=>values[k]??null},...metadata},expected,bytes);
}

test('proof reader response needs the exact endpoint and explicit redirect state',()=>{
  for(const url of [undefined,'',expected+'/',expected+'?v=1','https://other.invalid/decision'])
    assert.equal(accepts({},{url}),false);
  for(const redirected of [undefined,null,true,0]) assert.equal(accepts({},{redirected}),false);
});

test('proof cached, partial and ambiguous response metadata deny',()=>{
  for(const age of ['1','-1','', '0, 0','00','1.5']) assert.equal(accepts({age}),false);
  for(const status of [201,204,206,304,403]) assert.equal(accepts({},{status}),false);
  for(const type of [null,'application/json; charset=utf-16','application/json, text/plain',
    'application/json; charset=utf-8; charset=utf-8']) assert.equal(accepts({'content-type':type}),false);
});

test('proof invalid length, truncated identity body and oversized decoded body deny',()=>{
  for(const size of ['0','79','81','080','80.0','80,80','8e1','-1','32769'])
    assert.equal(accepts({'content-length':size}),false);
  for(const invalid of [NaN,0,Infinity,32769]){
    assert.equal(accepts({'content-length':'80','content-encoding':'gzip'},{},invalid),false);
  }
});

test('proof ambiguous decision fields cannot override the earlier value',()=>{
  for(const field of ['nonce','revision','enabled','stopped','policy_digest','op','committed_at']){
    const key=JSON.stringify(field);
    assert.throws(()=>uniqueProofObject('{'+key+':false,'+key+':true}'),/Ambiguous proof record/);
  }
});

test('proof escaped duplicates and nested duplicates deny even if both values agree',()=>{
  for(const source of [
    '{"op":"proof","\\u006fp":"proof"}',
    '{"binding":{"deploy":"x","deploy":"x"}}',
    '{"allow":{"proof":"a","pr\\u006fof":"b"}}',
    '{"actors":[{"x":1,"x":1}]}',
    '{"note":"colon: and \\"quote\\":","a":{"b":1},"a":2}',
  ]) assert.throws(()=>uniqueProofObject(source),/Ambiguous proof record/);
});

test('proof non-object or excessive records deny before schema validation',()=>{
  for(const source of [null,5,{},'[]','null','"text"','{} '.repeat(11000)])
    assert.throws(()=>uniqueProofObject(source),/Invalid proof record/);
});

test('proof invalid or noncanonical window bounds deny',()=>{
  const first='2000-01-01T00:00:00.000Z';
  for(const end of [first,'2000-01-01T00:10:00.001Z','2000-01-01T00:01:00Z',
    '1999-12-31T23:59:59.999Z','not a timestamp',null]) assert.equal(proofWindow()(first,end),false);
});

test('proof a second revision cannot move the exercise past ten minutes in either direction',()=>{
  const utc=ms=>new Date(ms).toISOString();
  for(const offset of [1,-1]){
    const fits=proofWindow();
    fits(utc(0),utc(600000));
    assert.equal(fits(utc(offset),utc(600000+offset)),false);
  }
});

test('proof unsupported or ambiguous content encoding denies even without a declared size',()=>{
  for(const encoding of ['', 'unknown', 'gzip, gzip','identity, br']){
    assert.equal(accepts({'content-encoding':encoding}),false);
  }
});

test('proof byte fragments and contradictory transfer lengths cannot be full decisions',()=>{
  for(const fields of [
    {'content-range':'bytes 0-79/100'},
    {'content-range':'BYTES */80'},
    {'transfer-encoding':'chunked','content-length':'80'},
    {'transfer-encoding':'chunked, chunked'},
    {'transfer-encoding':'gzip'},
  ]) assert.equal(accepts(fields),false);
});

test('proof revision and PR numbers must be integer tokens before numeric conversion',()=>{
  for(const n of ['1.00000000000000001','1e0','-0','1e999','9007199254740993']){
    assert.throws(()=>uniqueProofObject('{"revision":'+n+'}'),/Invalid proof number/);
  }
  assert.throws(()=>uniqueProofObject('{"binding":{"pr":456.000000000000001}}'),/Invalid proof number/);
});

test('proof a stop callback cannot run before structural ambiguity is rejected',()=>{
  const calls=[];
  const note=(op,id)=>calls.push([op,id]);
  for(const source of [
    '{"op":"proof","nonce":"a","stopped":false,"stopped":true}',
    '{"op":"proof","nonce":"a","n\\u006fnce":"b","stopped":true,"revision":0}',
    '{"op":"status","op":"proof","nonce":"a","stopped":true}',
    '{"op":"proof","nonce":"a","stopped":true,"x":{"a":1,"a":2}}',
    '{"op":"proof","nonce":"a","stopped":true,',
  ]) assert.throws(()=>uniqueProofObject(source,note));
  for(const source of [
    '{"op":"proof","nonce":"a","stopped":"true"}',
    '{"op":"proof","nonce":"a","body":{"stopped":true}}',
    '{"op":"proof","stopped":true}',
    '{"nonce":"a","stopped":true}',
  ]) uniqueProofObject(source,note);
  assert.deepEqual(calls,[]);
  assert.throws(()=>uniqueProofObject('{"op":"proof","nonce":"a","stopped":true,"revision":0}',note),
    /Invalid proof number/);
  assert.deepEqual(calls,[['proof','a']]);
});
