// Build-time TEST contract only. The preview publishes no payment transport.
// A sandbox label is an accounting constraint, never a merchant attestation.
import {catalog} from './preview/terms.mjs';
export const target = Object.freeze({
  merchant:'1373228', processor:'elavonemv', instance:'8520429', currency:'CAD',
  project:'nqijwrtgnivvkocwqkmh', ledger:'sandbox', test_mode:'enabled'
});
export const items = Object.freeze([
  'H1','H2','H4','H6','H8','H9','H11','R1','R3','R4','R5','R6','R7','R8','R9','R10',
  'R12','R13','R16','R22','R23','R27','R28','R29'
]);
export function checkContext([commit,deploy,context,review,branch,site,...extra]){
  if (extra.length || context!=='deploy-preview' || branch!=='codex/rva-cad24-1373228-preview-20261229' ||
      site!=='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' || !/^[1-9]\d*$/.test(review??'') ||
      !/^[a-f0-9]{40}$/.test(commit??'') || !/^[a-f0-9]{24}$/.test(deploy??'')) throw Error('Wrong review context');
  return Object.freeze({commit,deploy,review});
}
// Both independent reports must already have been checked server-side. A
// successful comparison alone cannot turn on this review or dispatch funds.
export function missingEvidence(reading,context,now){
  const missing=[];
  if (!reading || !context || !Number.isSafeInteger(now)) return ['evidence'];
  const {route,status,profile,identity}=reading;
  if (route?.project!==target.project || route.ledger!==target.ledger || route.currency!=='CAD' ||
      route.name!=='CA_NMI' || route.cadVerified!==true || route.paymentEnabled!==true) missing.push('isolated CAD route');
  if (!identity || identity.deploy!==context.deploy || identity.commit!==context.commit ||
      identity.review!==context.review || identity.merchant!==target.merchant ||
      identity.dedicated!==true || identity.fieldsVerified!==true || identity.webhookVerified!==true) missing.push('merchant binding');
  for(const [kind,report] of [['status',status],['profile',profile]]){
    if(!report || report.kind!==kind || report.merchant!==target.merchant || report.testEnabled!==true ||
       report.binding!==context.deploy || !Number.isSafeInteger(report.at) || report.at>now || now-report.at>30000)
      missing.push(kind);
  }
  if(profile?.processor!==target.processor || profile.instance!==target.instance || profile.currency!=='CAD' ||
     profile.active!==true) missing.push('CAD processor');
  return missing;
}
// Pure intent validation. Only a fixed in-memory example is possible here.
// The caller cannot choose a mode, merchant, processor, currency or endpoint.
export function exampleIntent(id){
  const row=catalog.find(p=>p.id===id);
  if(!row && id!=='H8') return null;
  return Object.freeze({...target,id,firstCents:row?.cents??300,months:row?.months??0});
}
