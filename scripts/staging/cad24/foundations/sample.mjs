// Fictional test data only. No real account, mandate, signature or provider assertion.
import {tiers,held,program} from './product.mjs';
export function inputs(n){
  if(!Number.isSafeInteger(n)||n<1||n>4)throw Error('invalid case');
  return {enrollment_for:'self',completed_by_name:'',full_name:'Sample Foundation'+n,
    email:'sample-foundation-'+n+'@example.invalid',phone:'+1 204 555 010'+n,
    age:'35',sex:'Female',referral_source:'RVA 471 synthetic',biggest_goals:'Sample goal for TEST only',
    program_interest:'Holistic Foundations',holistic_billing_tier:tiers[n-1].tier,
    start_timeline:'Within the next 30 days',application_contact_consent:'Yes'};
}
export function sample(n,opened){
  const ref=name=>'sample471-'+name+'-'+n;
  const plan=tiers[n-1];
  const enrollment={id:ref('application'),activation:ref('activation'),order:ref('order'),revision:ref('revision'),
    agreement:ref('terms'),payer:ref('payer'),market:'CA',program,plan,complete:true,eligible:true,
    mapping:'ready',payment:'pending',external:false,waived:false,suspended:false,historyComplete:true,catalogOnly:false};
  const payer={id:enrollment.payer,claimed:true,verified:true};
  const terms={id:enrollment.agreement,activation:enrollment.activation,payer:payer.id,revision:enrollment.revision,
    enrollment:enrollment.id,program,plan,satisfied:true,signed:true,waived:false};
  return {hold:held,scope:'rva471-fixtures-only',opened,expires:opened+7200000,enrollment,payer,terms};
}
