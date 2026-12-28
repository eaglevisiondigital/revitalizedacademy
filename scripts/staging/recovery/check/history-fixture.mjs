// Tests only. Model two independent inputs before changing any supplied
// records. These reconstructed stamps are synthetic, never hosted proof.
import {hash} from 'node:crypto';
import reserved from './preserved-456.json' with {type:'json'};

export function syntheticHistory(){
  return Object.entries(reserved).map(([deploy,head])=>Buffer.from(JSON.stringify({head,deploy})));
}

export function fixturePin(build,review,prior){
  const sha=bytes=>hash('sha256',bytes);
  return sha(JSON.stringify(['rva456-history-v1',sha(build),sha(review),prior.length,prior.map(sha)]));
}
