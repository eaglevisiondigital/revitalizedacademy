import {planTerms} from './terms.mjs';

// Disposable examples. No storage, personal data, network or payment tokens.
export function createExample(id){
  const plan=planTerms(id);
  if(!plan || plan.legacy) return null;
  let issued=false;
  return Object.freeze({issue(){
    if(issued) return null;
    issued=true;
    return Object.freeze({status:'Sample draft',name:plan.name,cents:plan.cents,
      interval:plan.months,balance:plan.cents,currency:'CAD'});
  }});
}
export function checkNotice(invoice, notice){
  if(!invoice || !notice || invoice.status!=='Sample draft' ||
      invoice.currency!=='CAD' || !Number.isSafeInteger(invoice.cents) || invoice.cents<=0 ||
      invoice.cents!==invoice.balance || notice.cents!==invoice.cents || notice.currency!=='CAD' ||
      notice.test!==true || notice.verified!==true || notice.order!=='example-1' ||
      notice.transaction!=='sample-sale' || notice.action!=='sale') return null;
  return Object.freeze({example:true,balance:0,applied:invoice.cents});
}
export function voidExample(original){
  if(original?.id!=='example-void-only' || original.cents!==300 || original.currency!=='CAD' ||
     original.test!==true || original.state!=='unsettled' || original.protected!==false) return null;
  return Object.freeze({example:true,state:'cancelled',original:300,reversal:-300,net:0});
}
