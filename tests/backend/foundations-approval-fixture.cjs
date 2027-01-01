const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');

async function installSignup(q){
    const script=readFileSync(resolve(__dirname,'../../scripts/billing/foundations-signup.sql'),'utf8');
    // Keep the release inside the caller's rollback transaction.
    await q(script.replace(/^BEGIN;\s*$/m,'').replace(/^COMMIT;\s*$/m,''));
}

async function approvedSignup(q,issuer){
    await installSignup(q);
    await q(`INSERT INTO private.foundations_offer_approvals(price_id,template_id,template_version,template_hash,
        plan_code,currency,amount_cents,interval_months,minimum_cents,approved_by,authorization_reference)
      SELECT price.id,t.id,t.version,t.content_hash,price.plan_code,price.currency,price.amount_cents,
        req.billing_interval_months,plan.minimum_contract_amount_cents,$1,'Local fixture only'
      FROM public.program_plan_prices price JOIN public.program_product_plans plan ON plan.plan_code=price.plan_code
        JOIN public.program_agreement_requirements req ON private.agreement_requirement_matches_price(req,price.id)
        JOIN public.agreement_templates t ON t.id=req.agreement_template_id`,[issuer]);
}
module.exports={approvedSignup,installSignup};
