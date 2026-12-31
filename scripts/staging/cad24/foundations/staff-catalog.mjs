// Isolated #471 catalog. A price, enrollment and agreement form one immutable TEST case.
// No rate conversion. Coach quotes and market prices are fixtures, not offers.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {tiers,program as hf,held} from './product.mjs';
export const sha=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export const programs=[hf,'vitality-accelerator-cohort','vitality-accelerator','total-wellness-6','total-wellness-12'];
export const currencies=['CAD','USD'];
export const modes=['once','plan'];
export const actor={id:'test-finance-471',role:'admin',active:true,permissions:['finance.manage'],testOnly:true};
export function allowed(a){
  return a?.active===true && a.testOnly===true && a.id===actor.id &&
    ['admin','owner'].includes(a.role) && Array.isArray(a.permissions) && a.permissions.includes('finance.manage');
}
const stops={...held,mailSent:false,providerConnected:false,autoDebit:false,renewalEnabled:false};
function requireThat(value){if(!value)throw Error('Incomplete TEST terms');}
const foundationNames=['Foundations · Monthly','Foundations · Three months prepaid','Foundations · Six months','Foundations · Annual'];
const offers=tiers.map((t,i)=>({
  code:t.tier,name:foundationNames[i],program:hf,months:t.months,
  choice:'monthly',source:'Fixed tier',total:t.first*(i===0?3:1),unit:t.first,parts:[3,3,6,12][i],cadence:'monthly'
}));
for(const [code,label,total,months,count] of [
  ['monthly_flex','Monthly Flex',10000,1,2],['annual_established','Established annual',94800,12,12]
])offers.push({code:'holistic_foundations_'+code,name:'Foundations · '+label,program:hf,months,
  choice:months===1?'monthly':'annual',source:'Existing contract only',legacy:true,
  total,unit:total,parts:count,cadence:months===1?'biweekly':'monthly'});
for(const [i,name,choice,total,parts,cadence] of [
  [1,'Vitality Accelerator · Cohort','one_time',100000,3,'biweekly'],
  [2,'Vitality Accelerator · Private + group','one_time',200000,3,'biweekly'],
  [3,'Wellness Intensive · Six months','coach',360001,6,'monthly'],
  [4,'Total Wellness Intensive · Twelve months','coach',600005,12,'monthly']
])offers.push({code:'catalog:'+programs[i]+':'+choice,name,program:programs[i],months:null,
  choice,source:choice==='coach'?'Coach quote':'Fixed TEST price',total,unit:total,parts,cadence});
// Separate explicit USD fixtures. None is derived by converting a CAD value.
const usdTotals=[29700,26700,47400,82800,10000,94800,100000,200000,360001,600005];
export const catalog=Object.freeze(offers.flatMap((o,i)=>currencies.map(currency=>{
  const key=String(i+1).padStart(2,'0')+'-'+currency;
  // Both currency amounts are seeded independently of production. Only the
  // selected currency and matching version can supply the approved total.
  const total=currency==='USD'?usdTotals[i]:o.total;
  const unit=currency==='USD'?(i===0?9900:total):o.unit;
  requireThat(Number.isSafeInteger(total)&&total>0);
  const offer={...o,key,total,unit,currency,market:currency==='CAD'?'CA':'US',revision:'sample-quote-'+key+'-v1',active:true};
  return Object.freeze(offer);
})));
export const requirements=Object.freeze(catalog.map(p=>Object.freeze({
  id:'sample-agreement-'+p.key+'-v1',program:p.program,product:p.program===hf?p.code:null,
  interval:p.months,choice:p.choice,currency:p.currency,active:true,required:true,
  published:true,audience:'client',type:'client_contract'
})));
export const enrollments=Object.freeze(catalog.map(p=>Object.freeze({
  offer:p.key,id:'sample-enrollment-'+p.key,payer:'sample-payer-'+p.key,
  quote:p.revision,program:p.program,product:p.code,currency:p.currency,
  agreement:'sample-agreement-'+p.key+'-v1',total:p.total,verified:true,signed:true,eligible:true,
  currentContract:true,waived:false,external:false,suspended:false,satisfied:false,termsLocked:true
})));
export const registry=Object.freeze({catalog,requirements,enrollments});
const unique=rows=>{requireThat(rows.length===1);return rows[0];};
export function resolveCase(k,source=registry){
  const p=unique(source.catalog.filter(p=>p.key===k&&p.active===true));
  const expected=unique(catalog.filter(p=>p.key===k));
  requireThat(isDeepStrictEqual(p,expected)&&currencies.includes(p.currency)&&Number.isSafeInteger(p.total)&&p.total>0);
  const e=unique(source.enrollments.filter(e=>e.offer===k));
  const a=unique(source.requirements.filter(a=>a.program===p.program&&a.product===(p.program===hf?p.code:null)&&
    a.interval===p.months&&(a.choice===null||a.choice===p.choice)&&(a.currency===null||a.currency===p.currency)&&
    a.active===true&&a.required===true&&a.published===true&&a.audience==='client'&&a.type==='client_contract'));
  requireThat(isDeepStrictEqual(e,unique(enrollments.filter(e=>e.offer===k)))&&
    a.currency===p.currency&&a.choice===p.choice&&a.id===e.agreement&&p.revision===e.quote&&
    e.total===p.total&&e.product===p.code&&e.program===p.program&&e.currency===p.currency&&
    e.eligible&&e.verified&&e.signed&&e.currentContract&&e.termsLocked&&!e.external&&!e.waived&&!e.suspended&&!e.satisfied);
  return {p,e,a};
}
export function schedule(total,n,cadence,start){
  requireThat(Number.isSafeInteger(total)&&total>0&&total<=2147483647&&Number.isInteger(n)&&n>=1&&n<=520&&n<=total);
  requireThat(n===1?cadence==='once':['weekly','biweekly','monthly'].includes(cadence));
  requireThat(typeof start==='string'&&/^20\d\d-\d\d-\d\d$/.test(start));
  const anchor=new Date(start+'T00:00:00Z');
  const iso=d=>d.toISOString().slice(0,10);
  requireThat(Number.isFinite(+anchor)&&iso(anchor)===start);
  const y=anchor.getUTCFullYear(),m=anchor.getUTCMonth(),d=anchor.getUTCDate();
  return Array.from({length:n},(_,i)=>{
    const last=new Date(Date.UTC(y,m+i+1,0)).getUTCDate();
    const day=cadence==='monthly'?Date.UTC(y,m+i,Math.min(last,d)):Date.UTC(y,m,d+i*(cadence==='weekly'?7:14));
    return {number:i+1,date:iso(new Date(day)),cents:Math.floor(total/n)+Number(i<total%n)};
  });
}
export function terms(staff,k,mode,option,source=registry){
  requireThat(allowed(staff)&&modes.includes(mode));
  const {p,e,a}=resolveCase(k,source);
  const choices=options(p,mode);
  const {n,cadence}=unique(choices.filter(q=>q.id===option));
  const installments=schedule(p.total,n,cadence,'2027-01-31');
  requireThat(installments.reduce((s,row)=>s+row.cents,0)===e.total&&((mode==='once')===(n===1)));
  return {scope:'synthetic-471-staff-v1',status:'held',staff:staff.id,role:staff.role,enrollment:e.id,customer:e.payer,agreement:a.id,
    enrollmentRevision:sha(e),price:p.revision,program:p.program,plan:p.code,key:k,currency:p.currency,
    total:p.total,unit:p.unit,mode,option,cadence,installments,agreementAmended:false,collectionConsent:false,hold:{...stops}};
}
export function options(p,mode){
  if(mode==='once')return [{id:'full',n:1,cadence:'once'}];
  if(mode!=='plan')return [];
  // An installment schedule changes the split only. It never revises the signed total.
  const result=[{id:'standard',n:p.parts,cadence:p.cadence}];
  if(p.program!==hf)result.push({id:'split',n:2,cadence:p.cadence});
  return result;
}
