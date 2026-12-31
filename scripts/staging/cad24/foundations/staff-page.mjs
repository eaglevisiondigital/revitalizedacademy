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
export function chooser(css,interactive=false){
 if(interactive)return financeChooser(css);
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
export function summary(css,record,ticket,stored,amounts){
 if(amounts)return financeSummary(css,record,ticket,stored,amounts);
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

// Local finance TEST view. No automatic entry, payment, message or external provider request.
const financeStyles=`
 .staff .finance{margin-top:1.3rem}
 .staff .finance+.finance{margin-top:2rem;padding-top:1.7rem;border-top:1px solid var(--edge)}
 .staff .finance h2{scroll-margin-top:16px}
 .staff .finance p{margin-top:.5rem}
 .staff .finance label:not(.choice){display:block;min-width:0;font-size:.95rem;font-weight:600;margin-top:.95rem}
 .staff .finance select,.staff .finance input:not([type="radio"]){display:block;box-sizing:border-box;min-width:0;width:100%;max-width:100%;height:auto;padding:.75rem;margin-top:.35rem;color:#174535;background:#fff;border:1px solid #9cb8aa;border-radius:9px;font:400 1rem Arial,sans-serif}
 .staff .finance input:focus-visible{outline:3px solid #ad5905;outline-offset:3px}
 .staff .finance .pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:1rem}
 .staff .facts{display:grid;grid-template-columns:minmax(8rem,36%) minmax(0,1fr);font-size:.94rem;line-height:1.45;margin:1rem 0}
 .staff .facts dt,.staff .facts dd{margin:0;padding:.45rem 0;overflow-wrap:anywhere;border-bottom:1px solid var(--edge);font-variant-numeric:tabular-nums}
 .staff .facts dd{text-align:right;font-weight:600}
 .staff .jump{display:flex;gap:.6rem 1.2rem;flex-wrap:wrap;margin-top:1rem}
 .staff .jump a{color:#20583e}
 @media(max-width:540px){.staff .finance .pair,.staff .facts{grid-template-columns:minmax(0,1fr)}.staff .facts dt{border:0;padding-bottom:0}.staff .facts dd{text-align:left;padding-top:0}}
`;
const identity=`<div class="meta"><b>Finance TEST identity active</b><p>Enrollment and collection are on hold. Use synthetic data only.</p></div>`;
function financeChooser(css){
 const offers=['CAD','USD'].map(c=>`<optgroup label="${c} · TEST">${catalog.filter(p=>p.currency===c).map(p=>
   `<option value="${html(p.key)}">${html(p.name)} · ${html(money(c,p.total))}${p.legacy?' · Existing only':''}</option>`).join('')}</optgroup>`).join('');
 const program=`<label>Program and currency<select name="key" required><option value="">Choose a TEST enrollment</option>${offers}</select></label>
 <label>Agreement status<select name="state" required>
 <option value="">Select the current status</option><option value="signed">Signed</option><option value="unsigned">Unsigned</option>
 <option value="pending">Pending</option><option value="catalog-only">Catalog only</option></select></label>`;
 const reason=`<label>Reason for this record<input name="reason" type="text" required minlength="3" maxlength="160" placeholder="Enter 3 to 160 characters"></label>`;
 return page(css+financeStyles,1,'Staff payments',`${identity}
 <div class="jump"><a href="#request">Create a payment</a><a href="#credit">Record an external credit</a></div>
 <form class="finance" action="${path}/review" method="post" autocomplete="off" aria-labelledby="request">
 <h2 id="request">Create a payment</h2><p class="mini">Review a one-time request or a schedule for the selected program.</p>
 ${program}<fieldset><legend>Payment type</legend>
 <label class="choice"><input type="radio" name="mode" value="once" required><span><strong>One-time payment</strong><small>Request the outstanding amount once.</small></span></label>
 <label class="choice"><input type="radio" name="mode" value="plan" required><span><strong>Payment plan</strong><small>Propose scheduled installments without automatic collection.</small></span></label>
 </fieldset>${reason}<button type="submit">Review payment →</button></form>
 <form class="finance" action="${path}/review" method="post" autocomplete="off" aria-labelledby="credit">
 <h2 id="credit">Record an external credit</h2>
 <p class="mini">Apply a simulated payment received elsewhere. This entry only updates the TEST balance.</p>
 ${hidden('mode','credit')}${program}
 <div class="pair"><label>Apply to<select name="appliesTo" required><option value="">Select payment type</option>
 <option value="once">One-time payment</option><option value="plan">Payment plan</option></select></label>
 <label>Payment source<select name="provider" required><option value="">Select source</option><option value="terminal">Terminal</option>
 <option value="cash">Cash</option><option value="check">Check</option><option value="Square">Square</option></select></label>
 <label>TEST reference<input type="text" name="reference" required maxlength="64" pattern="TEST-[A-Za-z0-9][A-Za-z0-9._\\-]{0,58}" placeholder="TEST-1234" title="Start with TEST-, then a letter or digit. Use letters, digits, periods, underscores and hyphens."></label>
 <label>Payment date<input type="date" name="date" required></label>
 <label>Amount<input type="number" name="amount" min="0.01" step="0.01" inputmode="decimal" placeholder="0.00" required></label>
 <label>Currency<select name="currency" required><option value="">Match the program currency</option><option value="CAD">CAD</option><option value="USD">USD</option></select></label></div>
 ${reason}<button type="submit">Review credit →</button></form>`);
}

const facts=entries=>`<dl class="facts">${entries.map(([k,v])=>`<dt>${html(k)}</dt><dd>${html(v)}</dd>`).join('')}</dl>`;
function financeSummary(css,record,ticket,stored,{credited,balance}){
 const t=record.terms,p=catalog.find(row=>row.key===t.key),credit=t.mode==='credit',x=t.external;
 const name=credit?'External credit':t.mode==='once'?'One-time payment':'Payment plan';
 const fmt=v=>money(p.currency,v);
 const common={key:t.key,mode:t.mode,state:t.state,reason:t.reason};
 const fields=credit?{...common,provider:x.provider,reference:x.reference,date:x.date,amount:(x.cents/100).toFixed(2),currency:x.currency,appliesTo:x.appliesTo}
                    :{...common,option:t.option};
 const inputs=values=>Object.entries(values).map(([k,v])=>hidden(k,v)).join('');
 const action=stored?'':`<form method="post" action="${path}/create">${inputs(fields)}${hidden('ticket',ticket)}
 <button type="submit">${credit?'Record external credit':'Create '+name.toLowerCase()}</button></form>`;
 const alternatives=stored||credit?'':options(p,t.mode).filter(q=>q.id!==t.option).map(q=>`<form method="post" action="${path}/review">
 ${inputs({...fields,option:q.id})}<button type="submit" class="alternate">Review ${html(q.n)} ${html(q.cadence)} payments instead</button></form>`).join('');
 const detail=credit?facts([['Applies to',x.appliesTo==='plan'?'Payment plan':'One-time payment'],['Payment source',x.provider],['TEST reference',x.reference],['Payment date',x.date],['Credit amount',money(x.currency,x.cents)]]):
 `<table aria-label="Due dates"><thead><tr><th>No.</th><th>Due date</th><th>Amount</th></tr></thead><tbody>${t.installments.map(i=>
   `<tr><td>${html(i.number)}</td><td>${html(i.date)}</td><td>${html(fmt(i.cents))}</td></tr>`).join('')}</tbody></table>`;
 const audit=stored?record.audit:null;
 const notice=stored?`<div class="meta"><b>Saved on hold</b><p>Record ID · ${html(record.id)}</p><p>No payment was taken.</p></div>`:'';
 const trail=stored?facts([['Who',audit.who],['What',audit.what],['When (UTC)',new Date(audit.when).toISOString()],['Reason',audit.reason]]):
 facts([['Reason',t.reason]]);
 const account=facts([['Enrollment ID',t.enrollment],['Payer',t.customer],['Agreement status',t.state],['Agreement',t.agreement??'No agreement linked']]);
 const amounts=facts([['Contract amount',fmt(p.total)],['Applied credit',fmt(credited)],['Remaining contract balance',fmt(balance)]]);
 return page(css+financeStyles,stored?3:2,stored?name+' saved':'Review '+name.toLowerCase(),`${identity}${notice}
 <p class="lead">${html(p.name)} · ${html(p.source)}</p>
 <p class="total">${html(fmt(credit?x.cents:t.total))}</p>
 ${account}${detail}
 ${t.mode==='plan'&&p.key.startsWith('02-')?'<p class="mini">The prepaid agreement still requires full funding. This proposal does not grant access or authorize automatic billing.</p>':''}
 <h2>${stored?'Contract balance':'Balance after saving'}</h2>${amounts}
 <h2>${stored?'Record history':'Staff note'}</h2>${trail}${action}${alternatives}
 <a class="back" href="${path}/start">${stored?'Back to payments':'Change selection'}</a>`);
}
