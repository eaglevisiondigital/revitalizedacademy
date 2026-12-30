import {createHash,randomUUID} from 'node:crypto';
import {sample,matchesAnswers} from './sample.mjs';
import {assess,tiers} from './product.mjs';

export const storeName='foundations-471-enrollments';
const hash=value=>createHash('sha256').update(value).digest('hex');
const slot=(stamp,s,n)=>hash(JSON.stringify(['471-v1',stamp.deploy,stamp.commit,s.opened,s.id,n]));
const key=binding=>'applications/'+binding;
const state='submitted-on-hold';

// One creation per deployment, browser session and plan. Repeated submits must
// load the original. No URL, session cookie, customer record or card data is stored.
export async function submit(io,stamp,s,application,now){
  const {n,answers}=application;
  const binding=slot(stamp,s,n);
  const draft={schema:1,deploy:stamp.deploy,commit:stamp.commit,binding,submittedAt:now,
    state,answers,...sample(n,s.opened,randomUUID())};
  const written=await io.create(key(binding),draft);
  if(typeof written?.modified!=='boolean')throw Error('storage unavailable');
  const saved=await read(io,stamp,s,n,now);
  if(!saved||written.modified&&saved.digest!==hash(JSON.stringify(draft)))throw Error('unconfirmed enrollment');
  return {...saved,stage:written.modified?'created':'reused'};
}

// Always read from storage. No reconstruction from a tier, reference or cookie.
export async function read(io,stamp,s,n,now){
  const binding=slot(stamp,s,n);
  const record=await io.load(key(binding));
  if(!record||record.schema!==1||record.deploy!==stamp.deploy||record.commit!==stamp.commit||
     record.binding!==binding||record.opened!==s.opened||record.expires!==s.opened+7200000||
     !Number.isSafeInteger(record.submittedAt)||record.submittedAt<s.opened||record.submittedAt>now||
     record.state!==state||!matchesAnswers(record.answers,n)||
     record.enrollment?.plan?.tier!==tiers[n-1]?.tier||Object.hasOwn(record.enrollment,'eligible'))return null;
  // Eligibility to review only. Re-evaluate all plan, payer, agreement and hold
  // checks against the saved application. This cannot enable collection.
  const eligible=record.enrollment.complete===true&&record.enrollment.payment==='pending'&&
    record.answers.application_contact_consent==='Yes'&&record.state===state;
  if(!assess({...record,enrollment:{...record.enrollment,eligible}},now))return null;
  const digest=hash(JSON.stringify(record));
  return {record,digest,ref:n+'-'+digest};
}
