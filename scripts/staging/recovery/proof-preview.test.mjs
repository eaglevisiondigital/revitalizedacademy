import '../managed-setup/offline.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import stamp from './check/stamp.cjs';
import {matchesPreviewMinimum} from './check/preview-review.mjs';

// Synthetic projection. The real metadata review is a separate local
// comparison. These strings never become requests.
const branch='codex/rva-recovery-test-20261226';
const context='netlify/revitalizedacademy/deploy-preview';
const expected='246c1a1579715b6c6dceccad682c81a364a2dbe6';
function sample(){
  const deploys=[],byHead=new Map();
  for(const [id,head] of Object.entries(stamp.preserved456)){
    deploys.push({id,commit_ref:head,site_id:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
      review_id:456,branch,context:'deploy-preview',state:'ready',published_at:null});
    if(!byHead.has(head)) byHead.set(head,{head,checks:[],statuses:[]});
    const {checks,statuses}=byHead.get(head);
    const url='https://app.netlify.com/projects/revitalizedacademy/deploys/'+id;
    for(const label of ['Pages changed','Redirect rules','Header rules'])
      checks.push({head,name:label+' - revitalizedacademy',url});
    statuses.push({context,url,state:'pending'},
      {context,url:'https://deploy-preview-456--revitalizedacademy.netlify.app',state:'success'});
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
