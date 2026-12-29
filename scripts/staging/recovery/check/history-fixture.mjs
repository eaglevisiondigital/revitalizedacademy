// Tests only. Model independent inputs before changing any supplied
// records. These reconstructed stamps are synthetic, never hosted proof.
import {hash} from 'node:crypto';
import reserved from './preserved-456.json' with {type:'json'};

export function syntheticHistory(){
  return Object.entries(reserved).map(([deploy,head])=>Buffer.from(JSON.stringify({head,deploy})));
}

export function fixturePin(build,review,prior,unbuilt,registerPin,checkpointPin,through=JSON.parse(review).expires_at){
  const sha=bytes=>hash('sha256',bytes);
  return sha(JSON.stringify(['rva456-history-v5',checkpointPin,registerPin,through,sha(build),sha(review),prior.length,prior.map(sha),
    [...unbuilt].sort()]));
}

// Synthetic independent source snapshot. Mutate only one side of each
// comparison after capture. No fixture here supplies hosted evidence.
export function fixtureSource(build,review,prior){
  const scope={repository:'eaglevisiondigital/revitalizedacademy',pr:456,
    branch:'codex/rva-recovery-test-20261226',site:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
    context:'deploy-preview',project:'nqijwrtgnivvkocwqkmh'};
  const rows=[...prior.map(b=>JSON.parse(b)),build].map(({deploy,head,proofRun=null})=>
    ({deploy,head,proofRun,published_at:null}));
  const reservations=rows.filter(r=>r.proofRun).map(({deploy,proofRun})=>({deploy,proofRun}));
  const ledger=records=>({complete:true,next:null,total:records.length,records});
  return {version:1,...scope,build_sha256:hash('sha256',JSON.stringify(build)),
    review_sha256:hash('sha256',JSON.stringify(review)),through:review.expires_at,
    deployments:ledger(rows),exercises:ledger(reservations)};
}

export function fixtureSeal(source){
  const bytes=Buffer.isBuffer(source)?source:Buffer.from(JSON.stringify(source));
  return [bytes,hash('sha256',bytes)];
}

// Synthetic earlier register, captured before the proposed deployment.
// The real comparison requires a retained source independent of later rows.
export function fixtureRegister(review,prior,unbuilt=[]){
  const records=prior.map(bytes=>{
    const {head,deploy,proofRun=null}=JSON.parse(bytes);
    return {head,deploy,proofRun,published_at:null};
  });
  for(const proofRun of unbuilt) records.push({head:null,deploy:null,proofRun,published_at:null});
  return {version:1,repository:'eaglevisiondigital/revitalizedacademy',pr:456,
    branch:'codex/rva-recovery-test-20261226',site:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
    context:'deploy-preview',project:'nqijwrtgnivvkocwqkmh',
    through:new Date(Date.parse(review.starts_at)-1).toISOString(),
    complete:true,next:null,total:records.length,records};
}
