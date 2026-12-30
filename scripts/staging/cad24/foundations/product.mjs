// Only immutable Canadian Foundations TEST products reviewed in #471.
export const tiers=Object.freeze([
  ['holistic_foundations_monthly_99',9900,1,3,9900,1],
  ['holistic_foundations_3_month',26700,3,3,9900,1],
  ['holistic_foundations_6_month',47400,6,6,47400,6],
  ['holistic_foundations_annual',82800,12,12,82800,12]
].map(([tier,first,months,minimumMonths,next,interval])=>Object.freeze({
  tier,first,months,minimumMonths,next,interval,currency:'CAD'
})));
export const program='holistic-foundations';
export const held=Object.freeze({payment_enabled:false,canadian_currency_verified:false,enrollmentHeld:true,
  synthetic:true,collectionEnabled:false,charged:false,ledgerWrites:false,accessGranted:false});
export const strict=(value,keys)=>value!==null && typeof value==='object'&&!Array.isArray(value)
  && Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const matches=(a,b)=>strict(a,Object.keys(b))&&Object.keys(b).every(k=>a[k]===b[k]);
export function assess(record,now){
  if(!record||!Number.isSafeInteger(now)||now<=0)return null;
  const {enrollment:e,payer:p,terms:a,hold,expires,opened}=record;
  if(!matches(hold,held)||record.scope!=='rva471-fixtures-only'||!Number.isSafeInteger(expires)||
     !Number.isSafeInteger(opened)||now<opened||now>=expires||expires-opened>7200000)return null;
  const price=tiers.find(t=>t.tier===e?.plan?.tier);
  if(!price||!matches(e.plan,price)||!matches(a?.plan,price))return null;
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(e.id))return null;
  for(const name of ['activation','order','revision','agreement','payer']){
    if(e[name]!=='sample471-'+(name==='agreement'?'terms':name)+'-'+e.id)return null;
  }
  if(new Set([e.id,e.activation,e.order,e.revision,e.payer,e.agreement]).size!==6||
     e.program!==program||e.market!=='CA'||e.complete!==true||e.eligible!==true||
     e.mapping!=='ready'||e.payment!=='pending'||e.external!==false||e.waived!==false||
     e.suspended!==false||e.historyComplete!==true||e.catalogOnly!==false||
     !p||p.id!==e.payer||p.verified!==true||p.claimed!==true||
     a.id!==e.agreement||a.activation!==e.activation||a.payer!==p.id||
     a.revision!==e.revision||a.enrollment!==e.id||a.program!==program||
     a.signed!==true||a.satisfied!==true||a.waived!==false)return null;
  return e.plan;
}
