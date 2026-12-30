// Fixed, non-personal values. A real application or any other text is refused.
import {tiers,held,program} from './product.mjs';
import {applicationAnswers} from './answers.mjs';

export const applicant=Object.freeze({
  enrollment_for:'self', completed_by_name:'', full_name:'Sample Foundations',
  email:'foundations-471@example.invalid', phone:'+1 204 555 0101', age:'35',
  sex:'Female',referral_source:'RVA 471 synthetic',biggest_goals:'Sample goal for TEST only',
  program_interest:'Holistic Foundations',start_timeline:'Within the next 30 days',
  application_contact_consent:'Yes'
});

// All twelve fixed answers plus the chosen tier must come through the submitted form.
// The server resolves every amount, interval and agreement from the allowed plan.
export function parseApplication(body){
  const form=new URLSearchParams(body);
  const id=form.get('plan');
  if(!/^[1-4]$/.test(id)||form.size!==13||
     !Object.entries(applicant).every(([k,v])=>form.get(k)===v))return null;
  const values=Object.fromEntries(form);
  values.holistic_billing_tier=tiers[Number(id)-1].tier;
  const answers=applicationAnswers(values,values);
  return matchesAnswers(answers,Number(id))?{n:Number(id),answers}:null;
}
export function matchesAnswers(answers,n){
  return !!answers&&Object.keys(answers).length===13&&
    Object.entries(applicant).every(([k,v])=>answers[k]===v)&&
    answers.holistic_billing_tier===tiers[n-1]?.tier;
}

// Only the payer and terms prerequisites are fixtures. No real identity, signature,
// collection or membership authority is created. No eligibility bit is stored.
export function sample(n,opened,id){
  const ref=name=>'sample471-'+name+'-'+id;
  const plan=tiers[n-1];
  const enrollment={id,activation:ref('activation'),order:ref('order'),revision:ref('revision'),
    agreement:ref('terms'),payer:ref('payer'),market:'CA',program,plan,complete:true,
    mapping:'ready',payment:'pending',external:false,waived:false,suspended:false,historyComplete:true,catalogOnly:false};
  const payer={id:enrollment.payer,claimed:true,verified:true};
  const terms={id:enrollment.agreement,activation:enrollment.activation,payer:payer.id,revision:enrollment.revision,
    enrollment:id,program,plan,satisfied:true,signed:true,waived:false};
  return {hold:held,scope:'rva471-fixtures-only',opened,expires:opened+7200000,enrollment,payer,terms};
}
