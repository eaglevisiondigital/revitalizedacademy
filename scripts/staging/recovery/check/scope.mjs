import {hash} from 'node:crypto';
import proof from './build-proof.mjs';

// A random build challenge permits only a no-I/O readiness check. Never
// accepted for login, member requests, clocks, permits or collections.
export function isBuildCheck(body,deploy,now=Date.now(),expected=proof) {
  return expected?.deploy===deploy && expected.until>now && expected.until<=now+600000 &&
    body && Object.keys(body).length===1 && typeof body.challenge==='string' &&
    /^[a-f0-9]{64}$/.test(body.challenge) && hash('sha256',body.challenge)===expected.digest;
}
