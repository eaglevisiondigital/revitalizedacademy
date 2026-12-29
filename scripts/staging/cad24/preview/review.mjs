import {catalog,planTerms,enrollmentTerms} from './terms.mjs';
import {invoiceDates} from './calendar.mjs';
import {demonstrate} from './workflows.mjs';
import {createExample,checkNotice,voidExample} from './invoice.mjs';

export const labels=Object.freeze({
 H1:'Plan catalog', H2:'Subscription save', H4:'Invoice issue', H6:'Invoice matching',
 H8:'Full void', H9:'Retained ID', H11:'Original checkout',
 R1:'Monthly enrollment', R3:'Monthly terms', R4:'Three-month prepayment',
 R5:'Monthly', R6:'Flex monthly', R7:'Quarterly', R8:'Semiannual', R9:'Annual', R10:'Established annual',
 R12:'Monthly to quarterly', R13:'Quarterly to monthly', R16:'Plan proposal',
 R22:'Pause and resume', R23:'Enrollment hold',
 R27:'Monthly drafts', R28:'Quarterly drafts', R29:'Six-month drafts'
});
const outstanding='An assigned payer, separate consent, one mandate, a signed TEST event and a matching ledger entry are still required.';
export function review(id,date='2028-01-31'){
  if(!Object.hasOwn(labels,id))return null;
  const result=(kind,summary,lines,open)=>Object.freeze({id,kind,summary,lines:Object.freeze(lines),open});
  const plan=planTerms(id);
  if(plan)return result('First payment',plan.display,[plan.legacy?'Historical TEST tier only':'Current plan amount',
    'One original and one mandate per payer. No subsequent collection.'],outstanding);
  const terms=enrollmentTerms(id);
  if(terms)return result('Terms only',terms.display,[id==='R4'?'Prepaid election, separate from the quarterly plan':'CA$297.00 minimum commitment'],
    'The matching election and terms must be verified in the assigned checkout.');
  if(['R27','R28','R29'].includes(id)){
    const dates=invoiceDates(id,date,6);
    return dates?result('Calendar','Six draft dates from the original calendar day.',dates,
      'Creating, deduplicating and stopping a persisted series requires staff access.'):null;
  }
  if(['R12','R13','R16','R22','R23'].includes(id)){
    const s=demonstrate(id);
    return result('Simulation',s.detail,[s.before,s.after],'The signed-in workflow and saved state have yet to be verified.');
  }
  if(id==='H1')return result('Catalog','Four current plans and two historical TEST tiers.',
    catalog.map(p=>planTerms(p.id).display),'Staff and payer views must agree on the same release.');
  if(id==='H2')return result('Blocked','Subscription setup requires a verified payer and separate recurring consent.',
    ['No card storage','No active mandate'],outstanding);
  if(id==='H9')return result('Unreproduced','This retained ID has no independently reproducible check.',[],
    'Original acceptance evidence for this ID is missing. No new behavior has been assigned.');
  if(id==='H8'){
    const example=voidExample({id:'example-void-only',test:true,cents:300,currency:'CAD',state:'unsettled',protected:false});
    return result('Simulation','The sample cancels one distinct unsettled original.',
      ['CA$3.00 sample sale','−CA$3.00 sample void','Net CA$'+(example.net/100).toFixed(2)],
      'A fresh TEST original, a linked full void and a reconciled zero balance are missing.');
  }
  if(id==='H11')return result('Blocked','The original checkout requires an assigned payer and a single-use order.',
    ['No card form or order has been opened.'],'A signed TEST transaction and exactly one matching posting are missing.');
  const draft=createExample('R5'), invoice=draft.issue();
  if(id==='H4')return result('Simulation',invoice.status+' · '+invoice.name,
    ['CA$'+(invoice.cents/100).toFixed(2),draft.issue()===null?'Second submission refused':'Unexpected duplicate'],
    'An authorized issuer and a persisted TEST invoice are still required.');
  if(id!=='H6')return null;
  const matched=checkNotice(invoice,{order:'example-1',transaction:'sample-sale',cents:9900,
    currency:'CAD',test:true,verified:true,action:'sale'});
  return result('Simulation','Matching a sample event to a CA$99.00 draft.',
    ['Sample balance CA$'+(matched.balance/100).toFixed(2)],
    'An authentic signed event, matching provider readback and a single ledger posting are still required.');
}
