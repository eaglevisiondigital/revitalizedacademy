import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { review, selectedPosts, attribution, sample, maxBytes } from '../previews/wins-import/import.mjs';

const base = { actor: 'self', group: {space_id:'walk', space_type:'community', membership_status:'active', posting_mode:'members'} };
const csv = rows => 'post_id,body,permission\n' + rows;
const inspect = (rows, ...rest) => review(csv(rows), base, ...rest);

test('BOM, CRLF, Unicode, quotes, commas and embedded newlines survive', async () => {
  const rows = await review('\uFEFFpost_id,body,permission\r\n77,"We walked, then ""ran""!\r\n🌲",yes\r\n', base);
  assert.equal(rows.length, 1);
  const [post] = selectedPosts(rows,[1],true);
  assert.equal(post.body, attribution + '\n\nWe walked, then "ran"!\n🌲');
  assert.equal(post.author_user_id,base.actor);
  assert.equal(post.space_id,base.group.space_id);
  assert.equal(post.post_type,'win');
  assert.equal(post.status,'published');
  assert.equal(post.pinned,false);
  assert.match(post.id,/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.ok(!Object.hasOwn(post,'author_contact_id'));
});

test('sample imports two once. Selection and permission are both required', async () => {
  const rows = await review(sample,base);
  assert.throws(() => selectedPosts(rows, [], true));
  assert.throws(() => selectedPosts(rows, [1], false));
  assert.throws(() => selectedPosts(rows,[1,3,4],true));
  assert.throws(() => selectedPosts(rows,[5],true));
  assert.equal(selectedPosts(rows,[1],true).length,1);
  const saved = selectedPosts(rows,[1,2],true);
  assert.equal(saved.length, 2);
  const second = await review(sample, base, saved);
  assert.ok(second.every(row=>row.reason&&!row.entry));
  assert.equal(second[0].reason, 'Already imported');
  assert.equal((await review(sample, base))[0].entry.id,saved[0].id);
  const [copy] = await inspect('121,"I took the stairs ALL week,  even on Friday!",yes', saved);
  assert.equal(copy.reason,'Duplicate text');
  assert.ok((await inspect('104,Different text,yes',saved))[0].reason);
  const elsewhere = {...base,group:{...base.group,space_id:'foreign'}};
  assert.ok((await review(sample,elsewhere,saved)).every(row=>row.reason));
});

test('discordant consent or revised source blocks both rows without returning their text', async () => {
  const rows = await inspect('101,Private,yes\n101,Private,no\n102,Private A,yes\n102,Private B,yes\n103,Private,\n104,Private,YES');
  assert.equal(rows.length,6);
  assert.ok(rows.every(row=>row.reason));
  assert.ok(!JSON.stringify(rows).includes('Private'));
});

test('no identity override, metadata, reused group or formula-bearing content', async () => {
  await assert.rejects(review('post_id,author_user_id,permission\n1,other,yes',base));
  await assert.rejects(review('post_id,body,permission,space_id\n1,test,yes,other',base));
  const held = ['<a href=bad>','https://invalid.example','name@example.invalid','\u0000','  =1+1','-1','+1','＠x','a\n=1','\t1','\u202eHello',' ', 'a'.repeat(12001)];
  for (const content of held) {
    const [row] = await inspect('1,"' + content + '",yes');
    assert.ok(row.reason && !row.entry);
  }
  assert.ok((await inspect('=1,Today,yes'))[0].reason);
  for (const change of [{space_type:'challenge'},{membership_status:'muted'},{posting_mode:'staff_only'}, {space_id:''}]) {
    await assert.rejects(review(sample,{...base,group:{...base.group,...change}}));
  }
  await assert.rejects(review(sample,{...base,actor:null}));
});

test('malformed or oversize files fail as a whole',async()=>{
  for (const invalid of ['1,"open,yes','1,"closed"x,yes','1,a"b,yes','1,wrong','comma,inside,text,yes','']) {
    await assert.rejects(inspect(invalid));
  }
  await assert.rejects(inspect('1,'+'a'.repeat(maxBytes)+',yes'));
  await assert.rejects(inspect('1,word,yes\n'.repeat(101)));
});

test('offline tool is excluded from release manifests and has no online API',()=>{
  for (const file of ['public-files.json','production-public-files.json','release-338-public-files.json']) {
    assert.doesNotMatch(readFileSync('config/'+file,'utf8'),/wins-import/);
  }
  for (const file of ['import.mjs','preview.mjs','index.html']) {
    assert.doesNotMatch(readFileSync('previews/wins-import/'+file,'utf8'),/innerHTML|\bfetch\(|XMLHttpRequest|supabase|service_role|localStorage|sessionStorage|\beval\(|sendBeacon/);
  }
});
