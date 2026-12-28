// Offline cross-check of the ordinary preview minimum. Input is a plain JSON
// projection of independently collected GitHub and Netlify metadata. No URL
// is opened. Agreement here says nothing about unlisted builds or readers.
import stamp from './stamp.cjs';

const branch='codex/rva-recovery-test-20261226';
const alias='https://deploy-preview-456--revitalizedacademy.netlify.app';
const target=/^https:\/\/app\.netlify\.com\/projects\/revitalizedacademy\/deploys\/([0-9a-f]{24})$/;
const rules=['Header rules','Redirect rules','Pages changed'].map(s=>s+' - revitalizedacademy');
const fields=(row,names)=>row && typeof row==='object' && !Array.isArray(row) &&
  Object.keys(row).length===names.length && names.every(name=>Object.hasOwn(row,name));

// Group by immutable deploy ID. A commit may have multiple deployments.
// The moving alias can confirm the PR context but never identifies a build.
function matchesCommit(commit,remaining){
  if(!fields(commit,['head','checks','statuses'])) return false;
  const {head,checks,statuses}=commit;
  if(!Array.isArray(checks) || !Array.isArray(statuses)) return false;
  const byId=new Map();
  for(const check of checks){
    if(!fields(check,['name','head','url'])) return false;
    const id=typeof check.url==='string' && target.exec(check.url)?.[1];
    if(!id || check.head!==head || !remaining.has(id) || remaining.get(id)!==head) return false;
    if(!byId.has(id)) byId.set(id,new Set(rules));
    if(!byId.get(id).delete(check.name)) return false;
  }
  if(!byId.size || statuses.length!==2*byId.size) return false;
  let successes=0;
  for(const status of statuses){
    if(!fields(status,['context','url','state']) ||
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
       head!==expectedHead || !Array.isArray(commits) || commits.at(-1)?.head!==head ||
       commits.length!==total || !Array.isArray(deploys)) return false;
    const remaining=new Map(Object.entries(stamp.preserved456));
    if(deploys.length!==remaining.size) return false;
    const seen=new Set();
    for(const d of deploys){
      if(!fields(d,['id','review_id','branch','site_id','context','state','published_at','commit_ref'])) return false;
      if(d.site_id!=='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' || d.review_id!==456 ||
         d.branch!==branch || d.context!=='deploy-preview' || d.state!=='ready' ||
         d.published_at!==null || seen.has(d.id) ||
         !remaining.has(d.id) || remaining.get(d.id)!==d.commit_ref) return false;
      seen.add(d.id);
    }
    const heads=new Set();
    for(const commit of commits){
      if(heads.has(commit.head) || !matchesCommit(commit,remaining)) return false;
      heads.add(commit.head);
    }
    return remaining.size===0;
  } catch {
    return false;
  }
}
