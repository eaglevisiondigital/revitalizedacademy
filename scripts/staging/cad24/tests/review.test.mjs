import {test} from 'node:test';
import assert from 'node:assert/strict';
import {labels,review} from '../preview/review.mjs';
import {items} from '../policy.mjs';
test('only 24 named outcomes',()=>assert.deepEqual(Object.keys(labels),items));
for(const id of items)test('review '+id,()=>{
  const r=review(id);assert.ok(r.summary && r.open && r.kind);
  assert.equal(r.id,id);assert.equal(r.paid,undefined);
  if(id==='H9')assert.equal(r.kind,'Unreproduced');
  if(id==='R4')assert.match(r.summary,/CA\$267\.00.*CA\$99\.00/);
  if(id==='H8')assert.equal(r.lines.at(-1),'Net CA$0.00');
  if(id==='H6')assert.equal(r.lines[0],'Sample balance CA$0.00');
  if(id==='H4')assert.equal(r.lines[1],'Second submission refused');
});
test('excluded or missing IDs cannot produce a preview',()=>{
  for(const id of ['H3','H5','H7','H10','R2','R11','R14','R15','R17','R18','R19','R20','R21','R24','R25','R26','R30','constructor',undefined])assert.equal(review(id),null);
});
