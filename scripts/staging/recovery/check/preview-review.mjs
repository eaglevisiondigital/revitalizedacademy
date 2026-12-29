// Offline cross-check of the ordinary preview minimum. Input is a plain JSON
// projection of independently collected GitHub and Netlify metadata. No URL
// is opened. Agreement here says nothing about unlisted builds or readers.
import {hash} from 'node:crypto';
import {types} from 'node:util';
import stamp from './stamp.cjs';

const branch='codex/rva-recovery-test-20261226';
const alias='https://deploy-preview-456--revitalizedacademy.netlify.app';
const target=/^https:\/\/app\.netlify\.com\/projects\/revitalizedacademy\/deploys\/([0-9a-f]{24})$/;
const rules=['Header rules','Redirect rules','Pages changed'].map(s=>s+' - revitalizedacademy');
// Independent order of the reviewed single-parent PR commits. Neither
// check order nor the order of Netlify's deployment export is significant.
const base='a102882ba44396c73c283e8b9e3448a969986292';
const orderedHeads='e017414ac014e92daec8048059357153eff10e476087a905d4c45cf26a059700';
const netlifyApp=13473;
function data(row,key){
  const field=Object.getOwnPropertyDescriptor(row,key);
  return field?.enumerable && Object.hasOwn(field,'value');
}
function fields(row,names){
  return row && typeof row==='object' && !types.isProxy(row) &&
    Object.getPrototypeOf(row)===Object.prototype && Reflect.ownKeys(row).length===names.length &&
    names.every(name=>data(row,name));
}
function list(rows,max){
  if(!Array.isArray(rows) || types.isProxy(rows) || Object.getPrototypeOf(rows)!==Array.prototype ||
     !rows.length || rows.length>max || Reflect.ownKeys(rows).length!==rows.length+1) return false;
  for(let i=0;i<rows.length;i++) if(!data(rows,i)) return false;
  return true;
}

// Check runs and commit statuses have independent ID spaces. A single
// observation can be counted only once, even across different commits.
function takeId(seen,id){
  if(!Number.isSafeInteger(id) || id<1 || seen.has(id)) return false;
  seen.add(id);
  return true;
}

// Group by immutable deploy ID. A commit may have multiple deployments.
// The moving alias can confirm the PR context but never identifies a build.
function matchesCommit(commit,remaining,checkIds,statusIds){
  const {head,checks,statuses}=commit;
  if(!list(checks,rules.length*remaining.size) || !list(statuses,2*remaining.size)) return false;
  const byId=new Map();
  for(const check of checks){
    if(!fields(check,['name','head','url','id','app_id','status','conclusion']) ||
       !takeId(checkIds,check.id) || check.app_id!==netlifyApp || check.status!=='completed' ||
       check.conclusion!==(check.name===rules[2]?'neutral':'success')) return false;
    const id=typeof check.url==='string' && target.exec(check.url)?.[1];
    if(!id || check.head!==head || !remaining.has(id) || remaining.get(id)!==head) return false;
    if(!byId.has(id)) byId.set(id,new Set(rules));
    if(!byId.get(id).delete(check.name)) return false;
  }
  if(!byId.size || statuses.length!==2*byId.size) return false;
  let successes=0;
  for(const status of statuses){
    if(!fields(status,['context','url','state','id']) || !takeId(statusIds,status.id) ||
       status.context!=='netlify/revitalizedacademy/deploy-preview') return false;
    if(status.state==='success' && status.url===alias){successes++;continue;}
    const id=typeof status.url==='string' && target.exec(status.url)?.[1];
    if(status.state!=='pending' || !id || byId.get(id)?.size!==0) return false;
    byId.delete(id);
    remaining.delete(id);
  }
  return !byId.size && successes*2===statuses.length;
}

export function matchesPreviewMinimum(report,expectedHead){
  try {
    if(!fields(report,['repository','pr','branch','head','total','commits','deploys'])) return false;
    const {repository,pr,head,total,commits,deploys}=report;
    if(repository!=='eaglevisiondigital/revitalizedacademy' || pr!==456 || report.branch!==branch ||
       head!==expectedHead) return false;
    const remaining=new Map(Object.entries(stamp.preserved456));
    if(!list(deploys,remaining.size) || deploys.length!==remaining.size ||
       !list(commits,remaining.size) || commits.length!==total) return false;
    const seen=new Set();
    for(const d of deploys){
      if(!fields(d,['id','review_id','branch','site_id','context','state','published_at','commit_ref'])) return false;
      if(d.site_id!=='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' || d.review_id!==456 ||
         d.branch!==branch || d.context!=='deploy-preview' || d.state!=='ready' ||
         d.published_at!==null || seen.has(d.id) ||
         !remaining.has(d.id) || remaining.get(d.id)!==d.commit_ref) return false;
      seen.add(d.id);
    }
    const heads=new Set(),checkIds=new Set(),statusIds=new Set();
    let parent=base;
    for(const commit of commits){
      if(!fields(commit,['head','parent','checks','statuses']) || commit.parent!==parent ||
         heads.has(commit.head) || !matchesCommit(commit,remaining,checkIds,statusIds)) return false;
      heads.add(commit.head);
      parent=commit.head;
    }
    return remaining.size===0 && parent===head &&
      hash('sha256',JSON.stringify([...heads]))===orderedHeads;
  } catch {
    return false;
  }
}

// Compare the exported projection with its separately retained fingerprint.
// The exact encoding prevents JSON.parse from silently discarding duplicate
// fields or rounding IDs. This cannot establish completeness or provenance.
function readCapture(bytes,expectedDigest){
  if(!types.isUint8Array(bytes) || ['length','byteLength','byteOffset','buffer'].some(k=>Object.hasOwn(bytes,k)) ||
     types.isSharedArrayBuffer(bytes.buffer) || !bytes.byteLength || bytes.byteLength>131072 ||
     typeof expectedDigest!=='string' || !/^[a-f0-9]{64}$/.test(expectedDigest)) return null;
  const copy=new Uint8Array(bytes);
  if(hash('sha256',copy)!==expectedDigest) return null;
  const source=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(copy);
  const report=JSON.parse(source);
  return source===JSON.stringify(report,null,2)+'\n'?report:null;
}

export function matchesPreviewRecord(bytes,expectedHead,expectedDigest){
  try {
    return matchesPreviewMinimum(readCapture(bytes,expectedDigest),expectedHead);
  } catch {
    return false;
  }
}

// A stricter review for a one-commit extension of the pinned inventory.
// Preserve the exact projection (including check and status identifiers)
// across a historical cutoff and two independent fresh capture files.
// This says nothing about builds or reservations absent from all sources.
export function matchesPreviewExtension(prior,tip,first,repeat,pins,expectedHead){
  try {
    if(arguments.length!==6 || !list(pins,4) || pins.length!==4) return false;
    const [a,b,c,d]=[prior,tip,first,repeat].map((bytes,i)=>readCapture(bytes,pins[i]));
    if(!matchesPreviewMinimum(c,expectedHead) || !matchesPreviewMinimum(d,expectedHead) ||
       pins[2]!==pins[3] || (first.buffer===repeat.buffer && first.byteOffset===repeat.byteOffset)) return false;
    for(const r of [a,b]){
      if(!fields(r,['repository','pr','branch','head','total','commits','deploys']) ||
         r.repository!==c.repository || r.pr!==c.pr || r.branch!==c.branch ||
         !Array.isArray(r.commits) || !Array.isArray(r.deploys) ||
         r.total!==r.commits.length || !r.total || r.head!==r.commits.at(-1).head) return false;
    }
    if(b.total!==1 || b.head!==expectedHead || b.commits[0].parent!==a.head ||
       b.deploys.length!==1 || b.deploys[0].commit_ref!==b.head) return false;
    return ['commits','deploys'].every(k=>JSON.stringify([...a[k],...b[k]])===JSON.stringify(c[k]));
  } catch {
    return false;
  }
}

// Reviewed file fingerprints are independent of the candidate exports.
// This offline entry point cannot accept substitute pins from a caller.
// The lower-level comparison above also accepts synthetic test inputs.
const reviewedPins=Object.freeze([
  '937f4acdf27ef15e8700f3d84839baf0f3289120f8b8cd1b44b4c1cbb73391e6',
  'b1a15536c10ff772a4cb05fc39efe950e99d035543a3da74e5b062a5c708bbbf',
  'cf5636a810adb48753c879e4a748aa066c90c397b7e88cd8be231909dd585637',
  'cf5636a810adb48753c879e4a748aa066c90c397b7e88cd8be231909dd585637',
]);
const reviewedHead='37b7181d1743768ef19bbf962835f19913063123';
export function matchesReviewedHistory(prior,tip,first,repeat){
  return arguments.length===4 &&
    matchesPreviewExtension(prior,tip,first,repeat,reviewedPins,reviewedHead);
}
