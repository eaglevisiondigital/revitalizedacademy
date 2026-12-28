// Offline test double only. One trusted private directory on a local
// filesystem, one generation, no deletes until the parent ends the test.
// A fresh observation is never an authorization or a policy decision.
import {hash,randomUUID} from 'node:crypto';
import {lstatSync,realpathSync,mkdirSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,join,isAbsolute} from 'node:path';
import {types} from 'node:util';

const validTag=value=>typeof value==='string' && /^[0-9a-f]{64}$/.test(value) && /[1-9a-f]/.test(value);
const bounded=n=>Number.isSafeInteger(n) && n>=1 && n<=256;
const exclusive={flag:'wx',mode:0o600};
const digest=v=>hash('sha256',v);
const keys=['dir','epoch','capacity','through','prefix'];

// The coordinator passes a plain data record by value across IPC. Never
// evaluate a getter or use a path from a different read of that record.
function snapshot(input){
  if(!input || types.isProxy(input) || Object.getPrototypeOf(input)!==Object.prototype ||
      Reflect.ownKeys(input).length!==keys.length) return null;
  const copy={};
  for(const key of keys){
    const field=Object.getOwnPropertyDescriptor(input,key);
    if(!field?.enumerable || !Object.hasOwn(field,'value')) return null;
    copy[key]=field.value;
  }
  const {dir,epoch,capacity,through,prefix}=copy;
  if(typeof dir!=='string' || !isAbsolute(dir) || typeof epoch!=='string' ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(epoch) ||
      !bounded(capacity) || !validTag(prefix) || !Number.isSafeInteger(through) ||
      through<0 || through>capacity) return null;
  return copy;
}

// This fixture assumes a private local filesystem. A copied directory
// (even at the old path) must not take over the prior generation.
function directoryIdentity(dir){
  const info=lstatSync(dir,{bigint:true});
  if(!info.isDirectory() || (info.mode & 0o077n)!==0n || info.uid!==BigInt(process.getuid()) ||
      realpathSync(dir)!==dir) throw Error('Unexpected test directory');
  return [digest(dir),String(info.dev),String(info.ino),String(info.birthtimeNs)];
}
// A sibling directory keeps an independent record of each attempted
// append. It shares the local filesystem's failure domain. Never create
// or repair it when reopening an existing generation.
const reservations=(dir,epoch)=>join(dirname(dir),'reserved-'+epoch);
const witness=root=>digest('rva456-reserved-v1:'+root);
function header(dir,epoch,reader,capacity){
  return JSON.stringify([epoch,reader,capacity,directoryIdentity(dir),
    directoryIdentity(reservations(dir,epoch))]);
}
function readPrivate(path,size){
  const info=lstatSync(path);
  if(!info.isFile() || info.size!==size || info.nlink!==1 ||
      info.uid!==process.getuid() || (info.mode & 0o077)!==0) throw Error('Invalid journal record');
  return readFileSync(path,'utf8');
}
export function createJournal(dir,reader,capacity){
  if(!validTag(reader) || !bounded(capacity)) throw Error('Invalid synthetic journal');
  const epoch=randomUUID();
  mkdirSync(dir,{mode:0o700});
  dir=realpathSync(dir);
  mkdirSync(reservations(dir,epoch),{mode:0o700});
  const binding=header(dir,epoch,reader,capacity);
  writeFileSync(join(reservations(dir,epoch),'binding'),witness(digest(binding)),exclusive);
  writeFileSync(join(dir,'binding'),binding,exclusive);
  return Object.freeze({dir,epoch,capacity,through:0,prefix:digest(binding)});
}

// Reconcile the two local histories before recognizing any observation.
// An external receipt is still necessary if all three slot files vanish.
function scan(input,reader){
  const journal=snapshot(input);
  if(!journal || !validTag(reader)) return null;
  const {dir,epoch,capacity,through,prefix}=journal;
  const binding=header(dir,epoch,reader,capacity);
  if(readPrivate(join(dir,'binding'),binding.length)!==binding) return null;
  const other=reservations(dir,epoch);
  if(readPrivate(join(other,'binding'),64)!==witness(digest(binding))) return null;
  const files=new Set(readdirSync(dir)),slots=new Set(readdirSync(other));
  if(!files.delete('binding') || files.size%2!==0) return null;
  const count=files.size/2;
  if(!slots.delete('binding') || slots.size!==count || count>capacity || count<through) return null;
  const observed=new Set(),reserved=new Set([reader,digest(reader),digest(epoch)]);
  let root=digest(binding);
  for(let i=0;i<=count;i++){
    if(i===through && prefix!==root) return null;
    reserved.add(root);
    reserved.add(witness(root));
    if(i===count) break;
    if(!files.has(String(i)) || !files.has('claim-'+i)) return null;
    const previous=readPrivate(join(dir,String(i)),64);
    if(!validTag(previous) || reserved.has(previous) || observed.has(previous)) return null;
    observed.add(previous);
    root=digest(root+previous);
    if(readPrivate(join(dir,'claim-'+i),64)!==root || !slots.has(String(i)) ||
        readPrivate(join(other,String(i)),64)!==witness(root)) return null;
  }
  if(header(dir,epoch,reader,capacity)!==binding) return null;
  return {observed,reserved,receipt:Object.freeze({dir,epoch,capacity,through:count,prefix:root})};
}

export function checkpoint(journal,reader){
  try {
    return scan(journal,reader)?.receipt??null;
  } catch {
    return null;
  }
}

export function retain(journal,reader,tag){
  try {
    if(!validTag(tag)) return false;
    const state=scan(journal,reader);
    if(!state || state.observed.has(tag) || state.reserved.has(tag)) return false;
    const {dir,epoch,through,capacity,prefix}=state.receipt;
    if(through>=capacity) return false;
    // Reserve before writing the observation. Never retry or repair a
    // contested or abandoned slot. Even a loser must report a hold.
    const next=digest(prefix+tag);
    writeFileSync(join(reservations(dir,epoch),String(through)),witness(next),exclusive);
    writeFileSync(join(dir,'claim-'+through),next,exclusive);
    writeFileSync(join(dir,String(through)),tag,exclusive);
    const saved=scan(state.receipt,reader);
    return saved!==null && saved.observed.has(tag);
  } catch {
    return false;
  }
}
