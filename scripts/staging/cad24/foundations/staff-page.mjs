import {catalog,options} from './staff-catalog.mjs';
const money=(c,v)=>new Intl.NumberFormat('en-CA',{style:'currency',currency:c,currencyDisplay:'code'}).format(v/100);
const path='/staff-payments-test';
const html=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const step=(n,label)=>`<span ${n?'aria-current="step"':''}>${label}</span>`;
export function page(css,view,heading,body){
 return `<!doctype html><html lang="en-CA"><head><meta charset="utf-8">
 <meta name="viewport" content="width=device-width,initial-scale=1">
 <title>${heading} · RVA staff TEST</title>
 <style>${css}
 .staff.wrap{max-width:810px}nav{justify-content:space-between;flex-wrap:wrap;gap:10px}
 .staff select{display:block;width:100%;max-width:100%;padding:.8rem;font:inherit;color:#174535;background:#fff;border:1px solid #9cb8aa;border-radius:9px}
 .staff fieldset{margin:20px 0}.staff h1{font-size:clamp(29px,5vw,40px)}
 .staff table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums;margin:16px 0}
 .staff td,.staff th{font-size:.97rem;text-align:left;padding:10px 3px;border-bottom:1px solid #e2e8e3}
 .staff td:last-child,.staff th:last-child{text-align:right}.staff .kicker{letter-spacing:1px}
 .staff label,.staff legend{color:#214f40}.staff .back{display:block;margin-top:18px;color:#20583e}
 .staff .total{font-size:26px;font-variant-numeric:tabular-nums;margin:.4em 0}
 .staff code,.staff p{overflow-wrap:anywhere}.staff button{width:100%;margin-top:18px}.staff .alternate{background:#f4f7f4;color:#174535;border:1px solid #adc5b9;margin-top:10px}.staff .brand{font-size:18px}
 .staff .meta{background:#eff5f1;padding:14px;border-radius:10px;margin-top:16px}
 .staff a:focus-visible,.staff button:focus-visible,.staff select:focus-visible{outline:3px solid #ad5905;outline-offset:3px}
 @media(max-width:540px){.staff.wrap{padding:0 14px}.staff section{padding:18px}.staff th,.staff td{font-size:.84rem}.staff nav{font-size:10px}}
 </style></head><body><header><div class="staff wrap"><div class="brand">ReVitalized Academy</div><div class="badge">Staff · TEST</div></div></header>
 <main class="wrap staff"><nav aria-label="Progress">${step(view===1,'1 · Payment')}<i></i>${step(view===2,'2 · Review')}<i></i>${step(view===3,'3 · Saved')}</nav>
 <section><div class="kicker">Billing &nbsp; / &nbsp; Sample enrollment</div><h1>${heading}</h1>${body}</section>
 <p class="sample">TEST only. All people, agreements and quotes are synthetic. Collection and enrollment are on hold. No email, card entry or funds transfer.</p></main></body></html>`;
}
const hidden=(k,v)=>`<input type="hidden" name="${k}" value="${html(v)}">`;
export function chooser(css){
 const list=['CAD','USD'].map(c=>`<optgroup label="${c} · TEST">${catalog.filter(p=>p.currency===c).map(p=>
   `<option value="${p.key}">${p.name} · ${money(c,p.total)}${p.legacy?' · Existing only':''}</option>`).join('')}</optgroup>`).join('');
 return page(css,1,'Create a payment',`<p class="lead">Choose the enrollment and its agreement currency. Review the full amount or split it into dated payments.</p>
 <form action="${path}/review" method="post">
 <fieldset><legend>Program and currency</legend><select name="key" aria-label="Program and currency" required><option value="">Choose a TEST enrollment</option>${list}</select></fieldset>
 <fieldset><legend>Payment type</legend>
 <label class="choice"><input type="radio" name="mode" value="once" required><span><strong>One-time payment</strong><small>Request the full contract balance once.</small></span></label>
 <label class="choice"><input type="radio" name="mode" value="plan" required><span><strong>Payment plan</strong><small>Split the same balance over scheduled dates. No automatic debit.</small></span></label>
 </fieldset><button type="submit">Review payment →</button></form>`);
}
export function summary(css,record,ticket,stored){
 const t=record.terms,p=catalog.find(p=>p.key===t.key),result=Boolean(stored);
 const title=t.mode==='once'?'One-time payment':'Payment plan';
 const rows=t.installments.map(i=>`<tr><td>${i.number}</td><td>${i.date}</td><td>${money(t.currency,i.cents)}</td></tr>`).join('');
 const inputs=hidden('key',t.key)+hidden('mode',t.mode)+hidden('option',t.option);
 const action=`<form method="post" action="${path}/create">${inputs}${hidden('ticket',ticket)}
 <button type="submit">Create ${title.toLowerCase()}</button></form>`;
 const alternate=options(p,t.mode).filter(q=>q.id!==t.option).map(q=>`<form method="post" action="${path}/review">${hidden('key',t.key)+hidden('mode',t.mode)+hidden('option',q.id)}
 <button class="alternate" type="submit">Review ${q.n} ${q.cadence} payments instead</button></form>`).join('');
 const saved=result?`<div class="meta"><b>Saved on hold</b><p>${html(record.id)}</p><p>Created by ${t.staff}. No payment was taken.</p></div>`:'';
 return page(css,result?3:2,result?title+' saved':'Review '+title.toLowerCase(),`
 <p class="lead">${p.name} · ${p.source}</p><p class="total">${money(t.currency,t.total)}</p>
 <p>${p.key.startsWith('01-')?money(t.currency,t.unit)+' per month × 3 months. ':''}${p.key.startsWith('02-')?'Three-month prepaid price. ':''}${t.mode==='plan'?t.installments.length+' '+t.cadence+' installments.':'One payment for the entire balance.'}</p>
 ${t.mode==='plan'&&p.key.startsWith('02-')?'<p class="mini">Proposed split only. The prepaid agreement still requires full funding. This schedule does not change access or authorize automatic billing.</p>':''}
 ${saved}<table aria-label="Due dates"><thead><tr><th>No.</th><th>Due date</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table>
 <p class="mini">Payer · ${t.customer}<br>Agreement · ${t.agreement}<br>Quote · ${t.price}</p>
 ${result?'':action+alternate}<a class="back" href="${path}/start">${result?'Back to payments':'Change selection'}</a>`);
}
