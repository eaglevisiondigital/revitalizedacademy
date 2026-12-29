import '../managed-setup/offline.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {hash} from 'node:crypto';
import stamp from './check/stamp.cjs';
import {matchesReviewedHistory,matchesPreviewExtension,matchesPreviewMinimum,matchesPreviewRecord} from './check/preview-review.mjs';

// Synthetic projection. The real metadata review is a separate local
// comparison. These strings never become requests.
const branch='codex/rva-recovery-test-20261226';
const context='netlify/revitalizedacademy/deploy-preview';
const expected='37b7181d1743768ef19bbf962835f19913063123';
function sample(){
  const deploys=[],byHead=new Map();
  let checkId=0,statusId=0;
  for(const [id,head] of Object.entries(stamp.preserved456)){
    deploys.push({id,commit_ref:head,site_id:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
      review_id:456,branch,context:'deploy-preview',state:'ready',published_at:null});
    if(!byHead.has(head)) byHead.set(head,{head,checks:[],statuses:[]});
    const {checks,statuses}=byHead.get(head);
    const url='https://app.netlify.com/projects/revitalizedacademy/deploys/'+id;
    for(const label of ['Pages changed','Redirect rules','Header rules'])
      checks.push({head,name:label+' - revitalizedacademy',url,id:++checkId,app_id:13473,
        status:'completed',conclusion:label==='Pages changed'?'neutral':'success'});
    statuses.push({context,url,state:'pending',id:++statusId},
      {context,url:'https://deploy-preview-456--revitalizedacademy.netlify.app',state:'success',id:++statusId});
  }
  let parent='a102882ba44396c73c283e8b9e3448a969986292';
  for(const row of byHead.values()){row.parent=parent;parent=row.head;}
  return {repository:'eaglevisiondigital/revitalizedacademy',pr:456,branch,head:expected,
    total:byHead.size,commits:[...byHead.values()],deploys};
}

test('proof preview minimum compares independent lists by ID and requires a separate head',()=>{
  const data=sample();
  data.deploys.reverse();
  for(const c of data.commits){ c.checks.reverse();c.statuses.reverse(); }
  assert.ok(matchesPreviewMinimum(data,expected));
  assert.equal(matchesPreviewMinimum(data),false);
  assert.equal(matchesPreviewMinimum(data,data.commits[0].head),false);
});

for(const [label,change] of [
  ['wrong repository',s=>s.repository='other/revitalizedacademy'],
  ['another pull request',s=>s.pr=457],
  ['a branch alias',s=>s.branch='deploy-preview-456'],
  ['a missing commit',s=>s.commits.shift()],
  ['another page of commits',s=>s.next='more'],
  ['a partial status report',s=>s.commits[0].complete=false],
  ['a missing historical head',s=>delete s.commits[0].head],
  ['an ambiguous check record',s=>s.commits[0].checks[0].deploy=s.deploys[1].id],
  ['a second status target',s=>s.commits[0].statuses[0].target_url=s.commits[1].statuses[0].url],
  ['an incomplete deployment entry',s=>s.deploys[0].next='more'],
  ['a truncated list with adjusted count',s=>{s.commits.shift();s.total--;}],
  ['a repeated commit',s=>{s.commits.unshift(s.commits[0]);s.total++;}],
  ['another final commit',s=>s.commits.reverse()],
  ['a missing Netlify build',s=>s.deploys.pop()],
  ['two entries for one build',s=>s.deploys[1]=s.deploys[0]],
  ['an unreviewed rebuild on the same commit',s=>s.deploys.push({...s.deploys[0],id:'c'.repeat(24)})],
  ['an additional build in only the statuses',s=>s.commits[0].statuses.push(s.commits[1].statuses[0])],
  ['alias alone',s=>s.commits[0].statuses.shift()],
  ['duplicate check name',s=>s.commits[0].checks[1]=s.commits[0].checks[0]],
  ['missing check',s=>s.commits[0].checks.pop()],
  ['check on a different commit',s=>s.commits[0].checks[0].head=s.commits[1].head],
  ['check pointing to the next deployment',s=>s.commits[0].checks[0].url=s.commits[1].checks[0].url],
  ['status pointing to the next deployment',s=>s.commits[0].statuses[0].url=s.commits[1].statuses[0].url],
  ['sibling final alias',s=>s.commits[0].statuses[1].url='https://deploy-preview-457--revitalizedacademy.netlify.app'],
  ['conflicting status context',s=>s.commits[0].statuses[0].context='other'],
  ['missing publication fact',s=>delete s.deploys[0].published_at],
  ['malformed metadata',s=>s.commits[0]=null],
]){
  test('proof preview minimum rejects '+label,()=>{
    const data=sample();
    change(data);
    assert.equal(matchesPreviewMinimum(data,expected),false);
  });
}

for(const [key,value] of Object.entries({site_id:'other',branch:'main',review_id:458,
  context:'production',state:'building',published_at:'2026-12-27T00:00:00.000Z',
  id:'6b2fd57a59d534f6b7b62718',commit_ref:'1'.repeat(40)})){
  test('proof preview minimum refuses inconsistent Netlify '+key,()=>{
    const data=sample();
    data.deploys[0][key]=value;
    assert.equal(matchesPreviewMinimum(data,expected),false);
  });
}

// Only inert JSON projections count. A non-data property must be rejected
// without running it, even if another access could supply a valid value.
for(const [part,get,key] of [
  ['report',s=>s,'total'],['commit',s=>s.commits.at(-1),'head'],
  ['check',s=>s.commits[0].checks[0],'url'],['status',s=>s.commits[0].statuses[0],'state'],
  ['deployment',s=>s.deploys[0],'published_at'],
  ['commit list',s=>s.commits,'0'],['deployment list',s=>s.deploys,'0'],
  ['check list',s=>s.commits[0].checks,'0'],['status list',s=>s.commits[0].statuses,'0'],
]){
  test('proof preview projection refuses computed '+part+' fields before reading',()=>{
    const data=sample(),row=get(data),value=row[key];
    let reads=0;
    Object.defineProperty(row,key,{get(){reads++;return value;}});
    assert.equal(matchesPreviewMinimum(data,expected),false);
    assert.equal(reads,0);
  });
  test('proof preview projection refuses hidden pagination on the '+part,()=>{
    const data=sample();
    Object.defineProperty(get(data),'next',{value:'unread'});
    assert.equal(matchesPreviewMinimum(data,expected),false);
  });
}

for(const [label,change] of [
  ['reordered interior commits',s=>[s.commits[1],s.commits[2]]=[s.commits[2],s.commits[1]]],
  ['an inherited continuation',s=>Object.setPrototypeOf(s,{next:'unread'})],
  ['a nonstandard list',s=>Object.setPrototypeOf(s.commits,Object.create(Array.prototype))],
  ['symbol metadata',s=>s.deploys[0][Symbol('incomplete')]=true],
  ['a list with an omitted page',s=>s.commits[0].checks.next='unread'],
  ['a hidden status row',s=>Object.defineProperty(s.commits[0].statuses,0,{enumerable:false})],
  ['an unreported extra check',s=>{
    const rows=s.commits[0].checks,copy=rows.slice();
    rows.push({...rows[0]});
    rows[Symbol.iterator]=()=>copy.values();
  }],
  ['a sparse deployment list',s=>{
    const rows=s.deploys,copy=rows.slice();
    delete rows[1];
    rows[Symbol.iterator]=()=>copy.values();
  }],
]){
  test('proof preview projection refuses '+label,()=>{
    const data=sample();
    change(data);
    assert.equal(matchesPreviewMinimum(data,expected),false);
  });
}

for(const [label,change] of [
  ['missing link',rows=>delete rows[1].parent],
  ['unexpected base',rows=>rows[0].parent='a'.repeat(40)],
  ['self link',rows=>rows[2].parent=rows[2].head],
  ['skipped parent',rows=>rows[3].parent=rows[1].head],
  ['multiple parents',rows=>rows[3].parent=[rows[2].head,rows[1].head]],
  ['rewritten interior with matching links',rows=>{
    [rows[1],rows[2]]=[rows[2],rows[1]];
    for(let i=1;i<rows.length;i++) rows[i].parent=rows[i-1].head;
  }],
  ['a shorter claimed head with adjusted links',rows=>{
    [rows[1],rows[rows.length-1]]=[rows.at(-1),rows[1]];
    for(let i=1;i<rows.length;i++) rows[i].parent=rows[i-1].head;
  }],
]){
  test('proof preview ancestry rejects '+label,()=>{
    const data=sample();
    change(data.commits);
    data.head=data.commits.at(-1).head;
    assert.equal(matchesPreviewMinimum(data,data.head),false);
  });
}

for(const [label,replace] of [
  ['row',s=>s.commits[0]=new Proxy(s.commits[0],{})],
  ['list',s=>s.deploys=new Proxy(s.deploys,{})],
]){
  test('proof preview projection refuses a proxy '+label,()=>{
    const s=sample();
    replace(s);
    assert.equal(matchesPreviewMinimum(s,expected),false);
  });
}

// A URL alone does not establish a completed check from this integration.
for(const [label,change] of [
  ['wrong app',c=>c.checks[0].app_id=123],
  ['missing app',c=>delete c.checks[0].app_id],
  ['string app ID',c=>c.checks[0].app_id='13473'],
  ['pending check',c=>c.checks[1].status='in_progress'],
  ['failed redirect rule',c=>c.checks[1].conclusion='failure'],
  ['skipped headers',c=>c.checks[2].conclusion='skipped'],
  ['cancelled pages comparison',c=>c.checks[0].conclusion='cancelled'],
  ['a rule marked neutral',c=>c.checks[2].conclusion='neutral'],
  ['missing conclusion',c=>delete c.checks[2].conclusion],
  ['reused check ID',c=>c.checks[1].id=c.checks[0].id],
  ['reused status ID',c=>c.statuses[1].id=c.statuses[0].id],
  ['reused check across commits',(c,d)=>c.checks[0].id=d.checks[0].id],
  ['reused status across commits',(c,d)=>c.statuses[1].id=d.statuses[1].id],
]){
  test('proof preview source rejects '+label,()=>{
    const s=sample();
    change(s.commits[0],s.commits.at(-1));
    assert.equal(matchesPreviewMinimum(s,expected),false);
  });
}

for(const row of ['checks','statuses']){
  for(const id of [undefined,null,'1',0,-1,0.5,Number.MAX_SAFE_INTEGER+1]){
    test('proof preview source rejects invalid '+row+' ID '+JSON.stringify(id),()=>{
      const s=sample();
      s.commits[0][row][0].id=id;
      assert.equal(matchesPreviewMinimum(s,expected),false);
    });
  }
}

const encode=s=>Buffer.from(JSON.stringify(s,null,2)+'\n');
const seal=b=>hash('sha256',b);
test('proof preview source preserves independent namespaces and exact archived bytes',()=>{
  const s=sample(),bytes=encode(s),digest=seal(bytes);
  assert.equal(s.commits[0].checks[0].id,s.commits[0].statuses[0].id);
  assert.ok(matchesPreviewRecord(bytes,expected,digest));
  assert.ok(matchesPreviewRecord(new Uint8Array(bytes),expected,digest));
  assert.equal(matchesPreviewRecord(bytes,expected),false);
  assert.equal(matchesPreviewRecord(bytes,s.commits[1].head,digest),false);
  s.commits[0].checks[0].id=99999;
  assert.ok(matchesPreviewMinimum(s,expected));
  assert.equal(matchesPreviewRecord(encode(s),expected,digest),false);
});

for(const [label,change] of [
  ['duplicate root member',s=>s.replace('{','{\n  "pr": 457,')],
  ['duplicate nested source ID',s=>s.replace('"id": 1,','"id": 5, "id": 1,')],
  ['rounded number',s=>s.replace('"id": 1,','"id": 1.00000000000000001,')],
  ['exponent form',s=>s.replace('"app_id": 13473','"app_id": 13473e0')],
  ['leading byte order mark',s=>'\ufeff'+s],
  ['truncation',s=>s.slice(0,-4)],
  ['oversized archive',s=>' '.repeat(131073)+s],
  ['an additional page',s=>s+s],
  ['missing final newline',s=>s.trimEnd()],
  ['wrong app with a matching file digest',s=>s.replace('"app_id": 13473','"app_id": 13474')],
]){
  test('proof preview source refuses '+label+' even with a corresponding digest',()=>{
    const original=encode(sample()),altered=Buffer.from(change(original.toString()));
    assert.notDeepEqual(altered,original);
    assert.equal(matchesPreviewRecord(altered,expected,seal(altered)),false);
  });
}

test('proof preview source refuses malformed UTF-8 and non-byte exports',()=>{
  const invalid=encode(sample());
  invalid[12]=0xff;
  assert.equal(matchesPreviewRecord(invalid,expected,seal(invalid)),false);
  const original=encode(sample());
  for(const input of [null,original.toString(),original.buffer,[...original],{byteLength:original.length}])
    assert.equal(matchesPreviewRecord(input,expected,seal(original)),false);
});

test('proof preview fingerprint comparison requires a nonshared snapshot',()=>{
  const raw=encode(sample()), bytes=new Uint8Array(new SharedArrayBuffer(raw.length));
  bytes.set(raw);
  assert.equal(matchesPreviewRecord(bytes,expected,seal(raw)),false);
});
for(const name of ['byteLength','length','byteOffset','buffer']){
  test('proof preview rejects a shadowed '+name+' on a metadata export',()=>{
    const raw=encode(sample()),bytes=new Uint8Array(raw);
    Object.defineProperty(bytes,name,{value:bytes[name]});
    assert.equal(matchesPreviewRecord(bytes,expected,seal(raw)),false);
  });
}

// Two fresh captures, the protected prefix and a separately recorded tip.
// Recompute each input fingerprint to exercise the join, not just hashing.
function captureSet(){
  const current=sample();
  const prefix=structuredClone(current),tip=structuredClone(current);
  tip.commits=[prefix.commits.pop()];
  tip.deploys=[prefix.deploys.pop()];
  tip.total=1;
  prefix.head=prefix.commits.at(-1).head;
  prefix.total--;
  return [prefix,tip,current,structuredClone(current)];
}
function checkCaptures(inputs){
  const records=inputs.map(encode);
  return matchesPreviewExtension(...records,records.map(seal),expected);
}
test('proof preview extension joins the archived prefix and independently captured tip',()=>{
  assert.ok(checkCaptures(captureSet()));
});
for(const [kind,change] of [
  ['an omitted earlier deployment',s=>s[0].deploys.pop()],
  ['an omitted earlier commit',s=>s[0].commits.pop()],
  ['a missing status',s=>s[1].commits[0].statuses.pop()],
  ['an extra build on the same tip',s=>s[1].deploys.push({...s[1].deploys[0],id:'b'.repeat(24)})],
  ['another tip parent',s=>s[1].commits[0].parent=s[0].commits[0].head],
  ['an earlier reassignment',s=>s[0].deploys[0].commit_ref=s[0].head],
  ['a changed old check identifier',s=>s[0].commits[0].checks[0].id=1000000],
  ['a changed tip status identifier',s=>s[1].commits[0].statuses[0].id=1000000],
  ['a branch change',s=>s[0].branch+='-other'],
  ['a different owner',s=>s[1].pr=457],
  ['an unknown field',s=>s[1].extra=true],
  ['a changed archived cutoff',s=>s[0].head=s[1].head],
  ['a new count at the same cutoff',s=>s[0].total++],
  ['a second capture with changed evidence',s=>s[3].commits[0].checks[0].id=900000],
  ['coordinated changes to both fresh captures',s=>{for(const r of s.slice(2))r.commits.at(-1).checks[0].id=900001;}],
]){
  test('proof preview extension holds on '+kind,()=>{
    const s=captureSet();
    change(s);
    assert.equal(checkCaptures(s),false);
  });
}
for(let i=0;i<4;i++){
  test('proof preview extension requires an independent digest at position '+i,()=>{
    const inputs=captureSet().map(encode),pins=inputs.map(seal);
    pins[i]='0'.repeat(64);
    assert.equal(matchesPreviewExtension(...inputs,pins,expected),false);
  });
}
test('proof preview extension cannot substitute a single buffer for a second capture',()=>{
  const inputs=captureSet().map(encode),pins=inputs.map(seal);
  inputs[3]=inputs[2].subarray();
  assert.equal(matchesPreviewExtension(...inputs,pins,expected),false);
});

test('proof archive review cannot accept a self-consistent synthetic history as recorded evidence',()=>{
  const inputs=captureSet().map(encode);
  assert.ok(matchesPreviewExtension(...inputs,inputs.map(seal),expected));
  assert.equal(matchesReviewedHistory(...inputs),false);
  assert.equal(matchesReviewedHistory(...inputs,inputs.map(seal),expected),false);
});
for(const field of ['checks','statuses']){
  test('proof archive review holds coordinated replacement of historical '+field,()=>{
    const rows=captureSet();
    for(const i of [0,2,3]) rows[i].commits[0][field][0].id+=1000000;
    assert.ok(checkCaptures(rows));
    assert.equal(matchesReviewedHistory(...rows.map(encode)),false);
  });
}
