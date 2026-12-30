import {applicant} from './sample.mjs';
// HTML forms with same-origin actions only. No hosted card fields, third-party scripts or personal inputs.
import {tiers} from './product.mjs';
export const root='/foundations-test/';
const money=cents=>'CA$'+(cents/100).toFixed(2);
const schedule=p=>p.months===1?'CA$99.00 monthly with a three-month minimum of CA$297.00.':
  'Then '+money(p.next)+(p.interval===1?' monthly.':' every '+p.interval+' months.');
function render(css,body,step=1){
  return `<!doctype html><html lang="en-CA"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Holistic Foundations · TEST enrollment</title><style>${css}</style></head><body>
<header><div class="wrap"><div class="brand"><svg viewBox="0 0 40 40" aria-hidden="true"><path d="M19 35V16Q5 17 5 4Q22 5 19 17M20 29Q18 9 36 9Q36 27 20 29M20 35L31 18M19 29L10 10"/></svg> ReVitalized Academy</div>
<span class="badge">TEST only</span></div></header>
<main class="wrap"><nav aria-label="Progress"><span ${step===1?'aria-current="step"':''}>01 &nbsp; Enrollment</span><i></i><span ${step===2?'aria-current="step"':''}>02 &nbsp; Checkout</span></nav>
<section><p class="kicker">Holistic Foundations</p>${body}</section>
<footer>Isolated TEST · Payments disabled · No membership activation</footer></main></body></html>`;
}
export function start(css){
  const radios=tiers.map((plan,i)=>`<label class="choice">
<input type="radio" required name="plan" value="${i+1}" ${i===0?'checked':''}>
<span><b>${i===0?'Monthly':plan.months+' months'}</b>
<small>${i===0?'Three-month minimum of CA$297':i===1?'Then CA$99 monthly':'Renews every '+plan.months+' months'}</small></span>
<strong>CA$${plan.first/100}</strong></label>`).join('');
  return render(css,`<h1>Choose a payment plan</h1>
<p class="lead">Submit a fictional Canadian application to open its TEST checkout automatically. Payer and agreement details are samples.</p>
<form action="${root}enroll" method="post" autocomplete="off">
<div class="sample">Sample Foundations · Canada · Start within 30 days</div>
${Object.entries(applicant).map(([k,v])=>`<input type="hidden" name="${k}" value="${v}">`).join('')}
<fieldset><legend>All amounts in Canadian dollars</legend>${radios}</fieldset>
<p class="sample">No card or personal details needed. No payment will be taken.</p>
<button id="continue">Complete TEST enrollment &nbsp; →</button></form>`);
}
export function bill(css,record,ref,reviewed){
  const p=record.enrollment.plan, link=root+'checkout/'+ref;
  const finish=reviewed?`<div id="receipt" role="status"><h2>TEST review complete</h2><p>No money moved. Enrollment is still on hold.</p></div>`:
    `<p class="mini">Simulate both choices to finish this review. No card is collected or saved.</p>
<form method="post" action="${link}/review" autocomplete="off">
<label class="consent"><input id="payment" type="checkbox" name="payment" value="yes" required><span>Include the first payment above in this TEST.</span></label>
<label class="consent"><input id="recurring" type="checkbox" name="recurring" value="yes" required><span>Include the recurring schedule and saved payment method in this TEST.</span></label>
<button id="review">Confirm TEST review</button></form>`;
  return render(css,`<h1>Review your checkout</h1>
<p id="subject" class="lead">${record.answers.full_name} · Saved TEST enrollment</p>
<p class="mini" style="overflow-wrap:anywhere">Enrollment <span id="enrollment-id">${record.enrollment.id}</span></p>
<div class="invoice"><span>${p.months===1?'First monthly payment':'First '+p.months+' months'}</span><strong id="total">${money(p.first)}</strong><p id="schedule">${schedule(p)}</p></div>
${finish}<a id="resume" href="${link}">Reopen this TEST checkout</a><a href="${root}start">Choose another TEST plan</a>`,2);
}
export function stopped(css){
  return render(css,`<h1>Checkout on hold</h1><p class="lead">This sample is incomplete or has expired. No payment was taken.</p><a href="${root}start">Return to TEST enrollment</a>`,2);
}
