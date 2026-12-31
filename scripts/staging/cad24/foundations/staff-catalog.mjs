// Isolated #471 catalog. A price, enrollment and agreement form one immutable TEST case.
// No rate conversion. Coach quotes and market prices are fixtures, not offers.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {tiers,program as hf,held} from './product.mjs';
export const sha=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export const programs=[hf,'vitality-accelerator-cohort','vitality-accelerator','total-wellness-6','total-wellness-12'];
export const currencies=['CAD','USD'];
export const modes=['once','plan'];
// The isolated acceptance fixture and the one approved TEST visitor never
// share a session or a workspace. No inherited owner/admin permission.
export const actor=Object.freeze({id:'test-finance-471',role:'financial',active:true,
  permissions:Object.freeze(['finance.manage','finance.view']),testOnly:true});
export const finance=Object.freeze({...actor,id:'29ecbaeb-acaa-4fe1-9927-26f9f7e82e96',project:'ferlxtisjxdvkjkgkqiy'});
export function allowed(a){
  return isDeepStrictEqual(a,actor)||isDeepStrictEqual(a,finance);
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
// A staff member can exercise both options in one workspace. Each option has
// its own synthetic enrollment. Alternative schedules share the plan enrollment.
export const enrollments=Object.freeze(catalog.flatMap(p=>modes.map(mode=>Object.freeze({
  offer:p.key,mode,id:'sample-enrollment-'+p.key+'-'+mode,payer:'sample-payer-'+p.key+'-'+mode,
  quote:p.revision,program:p.program,product:p.code,currency:p.currency,
  agreement:'sample-agreement-'+p.key+'-v1',total:p.total,verified:true,signed:true,eligible:true,
  currentContract:true,waived:false,external:false,suspended:false,satisfied:false,termsLocked:true
}))));
export const registry=Object.freeze({catalog,requirements,enrollments});
const unique=rows=>{requireThat(rows.length===1);return rows[0];};
export function resolveCase(k,source=registry,mode='once'){
  requireThat(modes.includes(mode));
  const p=unique(source.catalog.filter(p=>p.key===k&&p.active===true));
  const expected=unique(catalog.filter(p=>p.key===k));
  requireThat(isDeepStrictEqual(p,expected)&&currencies.includes(p.currency)&&Number.isSafeInteger(p.total)&&p.total>0);
  const matches=e=>e.offer===k&&e.mode===mode;
  const e=unique(source.enrollments.filter(matches));
  requireThat(source.enrollments.filter(row=>row.id===e.id).length===1);
  const a=unique(source.requirements.filter(a=>a.program===p.program&&a.product===(p.program===hf?p.code:null)&&
    a.interval===p.months&&(a.choice===null||a.choice===p.choice)&&(a.currency===null||a.currency===p.currency)&&
    a.active===true&&a.required===true&&a.published===true&&a.audience==='client'&&a.type==='client_contract'));
  requireThat(isDeepStrictEqual(e,unique(enrollments.filter(matches)))&&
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
  const {p,e}=resolveCase(k,source,mode);
  return requestTerms(staff,p,e,mode,option);
}
function requestTerms(staff,p,e,mode,option){
  const choices=options(p,mode);
  const {n,cadence}=unique(choices.filter(q=>q.id===option));
  const installments=schedule(p.total,n,cadence,'2027-01-31');
  requireThat(installments.reduce((s,row)=>s+row.cents,0)===e.total&&((mode==='once')===(n===1)));
  return recordTerms(staff,p,e,mode,option,cadence,installments);
}
function recordTerms(staff,p,e,mode,option,cadence,installments){
  return {scope:'synthetic-471-staff-v1',status:'held',staff:staff.id,role:staff.role,enrollment:e.id,customer:e.payer,agreement:e.agreement,
    enrollmentRevision:sha(e),price:p.revision,program:p.program,plan:p.code,key:p.key,currency:p.currency,
    total:p.total,unit:p.unit,mode,option,cadence,installments,agreementAmended:false,collectionConsent:false,hold:{...stops}};
}
// Manual TEST records use the catalog even when there is no signed agreement.
// They describe held requests only and never confer enrollment eligibility.
const manualStates=['signed','unsigned','pending','catalog-only'];
const providers=['terminal','cash','check','Square'];
function manualCase(k,mode,state){
  if(state==='signed')return resolveCase(k,registry,mode);
  const p=unique(catalog.filter(p=>p.key===k&&p.active===true));
  const suffix=k+'-'+mode+'-'+state;
  const e={offer:k,mode,state,id:'sample-enrollment-'+suffix,payer:'sample-payer-'+suffix,
    quote:p.revision,program:p.program,product:p.code,currency:p.currency,total:p.total,
    agreement:null,signed:false,eligible:false};
  return {p,e};
}
function creditDetails(external,p){
  const {provider,reference,date,amount,currency,appliesTo}=external;
  requireThat(providers.includes(provider)&&currency===p.currency);
  requireThat(typeof reference==='string'&&/^TEST-[A-Za-z0-9][A-Za-z0-9._-]{0,58}$/.test(reference));
  requireThat(typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&!date.startsWith('0000-'));
  const day=new Date(date+'T00:00:00Z');
  requireThat(Number.isFinite(+day)&&day.toISOString().slice(0,10)===date);
  requireThat(typeof amount==='string'&&/^(0|[1-9]\d{0,8})(?:\.\d{1,2})?$/.test(amount));
  const [whole,fraction='']=amount.split('.');
  const cents=Number(whole)*100+Number(fraction.padEnd(2,'0'));
  requireThat(Number.isSafeInteger(cents)&&cents>0&&cents<=p.total);
  return {provider,reference,date,currency,appliesTo,cents};
}
export function manualTerms(staff,k,mode,option,state,reason,external){
  requireThat(allowed(staff)&&manualStates.includes(state)&&typeof reason==='string');
  reason=reason.trim();
  requireThat(reason.length>=3&&reason.length<=160&&!/[\u0000-\u001f\u007f]/.test(reason));
  if(mode==='credit'){
    requireThat(option==='external'&&external&&typeof external==='object'&&!Array.isArray(external));
    requireThat(isDeepStrictEqual(Object.keys(external).sort(),['amount','appliesTo','currency','date','provider','reference']));
    requireThat(modes.includes(external.appliesTo));
    const {p,e}=manualCase(k,external.appliesTo,state);
    const details=creditDetails(external,p);
    // Preserve the original amount for reconciliation. The external amount is
    // separate and cannot establish the available balance or imply collection.
    return {...recordTerms(staff,p,e,mode,option,null,[]),state,reason,external:details};
  }
  requireThat(modes.includes(mode)&&external==null);
  const {p,e}=manualCase(k,mode,state);
  return {...requestTerms(staff,p,e,mode,option),state,reason};
}
export function options(p,mode){
  if(mode==='once')return [{id:'full',n:1,cadence:'once'}];
  if(mode!=='plan')return [];
  // An installment schedule changes only the split of the fixed total.
  const result=[{id:'standard',n:p.parts,cadence:p.cadence}];
  if(p.program!==hf)result.push({id:'split',n:2,cadence:p.cadence});
  return result;
}
