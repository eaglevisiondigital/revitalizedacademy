// Offline test double only. One trusted private directory on a local
// filesystem, one generation, no deletes until the parent ends the test.
// A fresh observation is never an authorization or a policy decision.
import {hash,randomUUID} from 'node:crypto';
import {lstatSync,mkdirSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

const validTag=value=>typeof value==='string' && /^[0-9a-f]{64}$/.test(value) && /[1-9a-f]/.test(value);
const bounded=n=>Number.isSafeInteger(n) && n>=1 && n<=256;
const header=(epoch,reader,capacity)=>JSON.stringify([epoch,reader,capacity]);
const exclusive={flag:'wx',mode:0o600};

export function createJournal(dir,reader,capacity){
  if(!validTag(reader) || !bounded(capacity)) throw Error('Invalid synthetic journal');
  const epoch=randomUUID();
  mkdirSync(dir,{mode:0o700});
  writeFileSync(join(dir,'binding'),header(epoch,reader,capacity),exclusive);
  return Object.freeze({dir,epoch,capacity,through:0,prefix:hash('sha256',header(epoch,reader,capacity))});
}

function matches({dir,epoch,capacity},reader){
  const info=lstatSync(dir);
  if(!info.isDirectory() || (info.mode & 0o077)!==0 || info.uid!==process.getuid()) return false;
  const binding=join(dir,'binding');
  const expected=header(epoch,reader,capacity);
  const meta=lstatSync(binding);
  return meta.isFile() && meta.size===expected.length && readFileSync(binding,'utf8')===expected;
}

// A receipt retained by the coordinator fixes an ordered prefix. It
// cannot establish the existence of entries never seen by the coordinator.
function scan(journal,reader){
  const {dir,epoch,capacity,through,prefix}=journal;
  if(!bounded(capacity) || !validTag(reader) || !validTag(prefix) ||
      !Number.isSafeInteger(through) || through<0 || !matches(journal,reader)) return null;
  const files=new Set(readdirSync(dir));
  if(!files.delete('binding') || files.size>capacity || files.size<through) return null;
  const observed=new Set();
  let root=hash('sha256',header(epoch,reader,capacity));
  for(let i=0;i<=files.size;i++){
    if(i===through && prefix!==root) return null;
    if(i===files.size) break;
    if(!files.has(String(i))) return null;
    const path=join(dir,String(i)),info=lstatSync(path);
    if(!info.isFile() || info.size!==64) return null;
    const previous=readFileSync(path,'utf8');
    if(!validTag(previous) || observed.has(previous)) return null;
    observed.add(previous);
    root=hash('sha256',root+previous);
  }
  return {observed,receipt:Object.freeze({dir,epoch,capacity,through:files.size,prefix:root})};
}

export function checkpoint(journal,reader){
  try {
    const state=scan(journal,reader);
    return state && matches(state.receipt,reader)?state.receipt:null;
  } catch {
    return null;
  }
}

export function retain(journal,reader,tag){
  try {
    if(!validTag(tag)) return false;
    const state=scan(journal,reader);
    if(!state || state.observed.has(tag)) return false;
    const {dir,through,capacity}=state.receipt;
    if(through>=capacity) return false;
    // Writers observing the same prefix contend for one numbered slot.
    // A loser holds, even for distinct IDs. A partial write blocks the
    // suffix. A complete write remains spent even if the worker exits.
    writeFileSync(join(dir,String(through)),tag,exclusive);
    const saved=scan(state.receipt,reader);
    return saved!==null && saved.observed.has(tag);
  } catch {
    return false;
  }
}
