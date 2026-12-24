(()=>{'use strict';
 const portal=window.RA_PORTAL;
 // The lifecycle RPC is restricted to Owner/Admin. On the isolated billing
 // preview Financial can read an assigned activation through RLS and its
 // terms through the existing contact-scoped billing RPC. Neither creates a link.
 const financialPreview=()=>location.origin==='https://deploy-preview-350--revitalizedacademy.netlify.app'&&
  window.RVA_PUBLIC_CONFIG?.managedBillingOnly===true&&window.RVA_ENV?.appOrigin===location.origin&&
  window.RVA_ENV?.environment==='staging'&&window.RVA_ENV?.paymentMode==='synthetic'&&
  window.RVA_ENV?.projectRef==='nqijwrtgnivvkocwqkmh';
 async function assignedEnrollment(contact,valid){
  const id=contact.id;
  const unavailable='Unable to verify one assigned Canadian TEST enrollment. Review the contact and approved plan.';
  if(!financialPreview()||!valid()||!['CA','Canada'].includes(contact.country))throw Error(unavailable);
  const {data:rows,error}=await portal.authClient.from('journey_enrollment_activations')
   .select('id,contact_id,journey_id,program_code,plan_code,commitment_months,payment_status')
   .eq('contact_id',id).limit(2);
  const row=rows?.[0];
  if(!valid()||error||!Array.isArray(rows)||rows.length!==1||!row?.id||row.contact_id!==id||!row.journey_id||
     row.program_code!=='holistic-foundations'||row.plan_code!=='holistic_foundations_3_month'||
     row.commitment_months!==3||row.payment_status!=='pending')throw Error(unavailable);
  const {data:terms,error:denied}=await portal.authClient.rpc('staff_enrollment_billing_summary',{p_journey_id:row.journey_id});
  if(!valid()||denied||terms?.id!==row.id||terms.program_code!==row.program_code||
     terms.payment_status!==row.payment_status||terms.commitment_months!==row.commitment_months||
     terms.billing_choice!=='monthly'||terms.currency!=='CAD'||terms.amount_cents!==9900)throw Error(unavailable);
  return {activation_id:row.id,plan_code:row.plan_code,market_code:'CA',currency:terms.currency,
   amount_cents:terms.amount_cents,billing_cadence:terms.billing_choice};
 }
 if(!portal||!financialPreview())return;
 Object.defineProperty(window,'RVA_ASSIGNED_BILLING',{
  value:Object.freeze({enabled:financialPreview,read:assignedEnrollment})
 });
})();
