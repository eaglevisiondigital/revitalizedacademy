(()=>{'use strict';const portal=window.RA_PORTAL;if(!portal)return;
 const section=document.getElementById('payment-requests-section'),list=document.getElementById('payment-requests-list'),status=document.getElementById('payment-requests-status'),button=document.getElementById('payment-request-create');
 const catalogEnabled=window.RVA_ENV?.commerceCatalogEnabled===true;
 const useSavedTerms=catalogEnabled||window.RVA_ENV?.backofficeEnrollmentEnabled===true;
 let contact=null,generation=0,dialog=null;const money=(n,c='CAD')=>new Intl.NumberFormat(undefined,{style:'currency',currency:c}).format(Number(n)/100);
 const requestErrors={
  payments_unavailable:'Payment processing is unavailable for this plan and market.',
  provider_not_configured:'Payment processing is unavailable for this plan and market.',
  enrollment_region_unavailable:'Canadian checkout requires an eligible province or territory on the contact record. Checkout is unavailable in Quebec.',
  enrollment_payment_request_exists:'A payment request already exists for this enrollment. Use the original link or review the request with Finance.',
  item_not_available:'The item price or availability changed. Select the item again.',
  item_market_unavailable:'This item is unavailable in the contact’s payment market.',
 };
 async function api(action,data){const session=(await portal.authClient.auth.getSession()).data.session;if(!session)throw Error('Sign in again to continue.');const res=await fetch('/api/payments/'+action,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify(data),cache:'no-store'});const j=await res.json();if(!res.ok)throw Error(requestErrors[j.error]||'Payment request unavailable. Check contact scope, catalog configuration and the balanced schedule.');return j;}
 async function enrollment(contactId){const r=await portal.authClient.rpc('production_client_enrollment_state',{p_contact_id:contactId});if(r.error)throw r.error;return r.data;}
 function clear(){generation++;contact=null;list.replaceChildren();status.textContent='';section.classList.add('hidden');dialog?.remove();dialog=null;}
 async function load(){const g=++generation,id=contact?.id;list.replaceChildren();if(!id||!portal.hasPermission?.('finance.view')){section.classList.add('hidden');return;}section.classList.remove('hidden');button.disabled=!portal.hasPermission('finance.manage');status.textContent='Loading payment ledger…';try{const rows=await api('staff-list',{contact_id:id});if(g!==generation)return;for(const r of rows){const card=document.createElement('div');card.className='payment-request-summary';const title=document.createElement('strong');title.textContent=(r.provider_mode==='sandbox'?'Sandbox — ':'')+r.description;const p=document.createElement('p');p.textContent='Plan: '+(r.plan_code||r.product)+' · Total: '+(r.contract_total_cents===null?money(r.monthly_amount_cents,r.currency)+'/month':money(r.contract_total_cents,r.currency))+' · Paid: '+money(r.paid_cents,r.currency)+' · '+r.status;card.append(title,p);list.append(card);}status.textContent=rows.length?'':'No payment requests yet.';}catch(e){if(g===generation)status.textContent=e.message;}}
 async function open(defaultProduct='webinar',expectedActivationId=null){if(!contact||!portal.hasPermission?.('finance.manage')||dialog)return;const id=contact.id,nonce=crypto.randomUUID();dialog=document.createElement('dialog');dialog.className='payment-request-dialog';dialog.innerHTML='<form><h2>Create Payment Request</h2><label>Product<select name="product"><option value="webinar">Webinar — $50 CAD</option><option value="program_plan">Current approved enrollment plan</option><option value="coaching">Coaching</option><option value="custom">Custom</option></select></label><label>Description<input name="description" maxlength="500" required></label><label>Market<input name="market" readonly></label><label>Currency<input name="currency" readonly></label><label><span data-amount-label>Amount</span><input name="total" type="number" min="0.01" step="0.01" required></label><label>Payment plan<select name="plan"><option value="one_time">One time</option><option value="installments">Installments</option><option value="monthly">Monthly recurring</option></select></label><label>Installment count<select name="count"><option>2</option><option>3</option><option>4</option></select></label><div data-schedule></div><label>Optional link expiration<input name="expires" type="datetime-local"></label><label>Notes / Internal reference<textarea name="internal_reference" maxlength="1000"></textarea></label><p data-gate></p><p data-status role="status" aria-live="polite"></p><div class="payment-request-actions"><button type="submit">Create Secure Payment Link</button><button type="button" data-close>Cancel</button></div></form>';
 const paymentDialog=dialog,form=paymentDialog.querySelector('form'),fields=form.elements;
 const info=form.querySelector('[data-status]'),gate=form.querySelector('[data-gate]'),schedule=form.querySelector('[data-schedule]');
 const submit=form.querySelector('[type=submit]'),productSelect=fields.product;
 let current=null,productRun=0,submitting=false,items=[];
 const itemLabel=document.createElement('label'),itemSelect=document.createElement('select');
 itemSelect.name='catalog_item';
 itemLabel.append('Item',itemSelect);
 itemLabel.hidden=true;
 fields.description.closest('label').before(itemLabel);
 if(catalogEnabled)productSelect.add(new Option('Catalog item','catalog_item'));
 function closeDialog(){
  paymentDialog.remove();
  if(dialog===paymentDialog)dialog=null;
 }
 const cents=s=>{if(!/^\d+(\.\d{1,2})?$/.test(s))throw Error('Use an amount with at most two decimal places.');const[a,b='']=s.split('.');return Number(a)*100+Number(b.padEnd(2,'0'));};
 function rows(){const count=fields.plan.value==='installments'?Number(fields.count.value):1,total=cents(fields.total.value||'0'),base=Math.floor(total/count);schedule.replaceChildren();for(let n=0;n<count;n++){const row=document.createElement('div');row.className='payment-request-row';const date=new Date();date.setMonth(date.getMonth()+n);date.setMinutes(date.getMinutes()-date.getTimezoneOffset());row.innerHTML='<label>Amount<input data-amount type="number" step="0.01" min="0.01" required></label><label>Due date<input data-date type="datetime-local" required></label>';row.querySelector('[data-amount]').value=((base+(n<total%count?1:0))/100).toFixed(2);row.querySelector('[data-date]').value=date.toISOString().slice(0,16);schedule.append(row);}}
 async function product(){
  const p=productSelect.value,run=++productRun;
  const isItem=p==='catalog_item';
  current=null;
  gate.textContent='';
  info.textContent='';
  submit.disabled=true;
  itemLabel.hidden=!isItem;
  if(p==='program_plan'){
   const selected=await enrollment(id);
   if(dialog!==paymentDialog||run!==productRun)return;
   if(!selected?.plan_code)throw Error('Save an approved enrollment plan first.');
   if(expectedActivationId&&expectedActivationId!==selected.activation_id)throw Error('The enrollment changed. Refresh its status before creating a link.');
   current=selected;
   fields.description.value=useSavedTerms&&current.plan_title||current.plan_code;
   fields.market.value=current.market_code;
   fields.currency.value=current.currency;
   fields.total.value=(current.amount_cents/100).toFixed(2);
   fields.plan.value=current.billing_cadence==='monthly'?'monthly':'one_time';
   gate.textContent=useSavedTerms
    ? 'The link uses the client’s saved enrollment terms. Agreement and payment gates still apply.'
    : 'Price, currency, route, commitment and eligibility will be re-resolved by the server. Agreement and payment gates still apply.';
  }else if(isItem){
   const result=await portal.authClient.rpc('selfserve_catalog');
   if(dialog!==paymentDialog||run!==productRun)return;
   if(result.error)throw Error('Could not load active items.');
   items=result.data?.items||[];
   const selected=itemSelect.value;
   itemSelect.replaceChildren(...items.map(item=>new Option(`${item.title} · ${money(item.amount_cents,item.currency)}`,item.id)));
   if(items.some(item=>item.id===selected))itemSelect.value=selected;
   current=items.find(item=>item.id===itemSelect.value);
   if(!current)throw Error('No catalog items are active.');
   fields.description.value=current.title;
   fields.market.value=current.currency==='USD'?'US':'CA';
   fields.currency.value=current.currency;
   fields.total.value=(current.amount_cents/100).toFixed(2);
   fields.plan.value='one_time';
   gate.textContent=current.description;
  }else{
   fields.description.value=p==='webinar'?'ReVitalized Roadmap to a Healthy You — October 17, 2026':'';
   fields.market.value='CA';
   fields.currency.value='CAD';
   fields.total.value=p==='webinar'?'50.00':'';
   fields.plan.value='one_time';
  }
  const fixed=p==='program_plan'||p==='webinar'||isItem;
  const monthly=p==='program_plan'&&fields.plan.value==='monthly';
  form.querySelector('[data-amount-label]').textContent=monthly?'Monthly payment':'Amount';
  if(monthly)gate.append(' The payment link shows the initial charge and asks the client to authorize monthly billing.');
  for(const f of [fields.description,fields.market,fields.currency,fields.total,fields.plan])f.readOnly=fixed;
  fields.plan.disabled=fixed;
  rows();
  submit.disabled=false;
 }
 const loadProduct=()=>{
  const work=product(),run=productRun;
  return work.catch(error=>{if(dialog===paymentDialog&&run===productRun)info.textContent=error.message;});
 };
 productSelect.addEventListener('change',loadProduct);
 itemSelect.addEventListener('change',loadProduct);
 for(const name of ['plan','count','total'])fields[name].addEventListener('change',rows);
 form.querySelector('[data-close]').addEventListener('click',closeDialog);
 paymentDialog.addEventListener('cancel',closeDialog);
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(submitting||submit.disabled||contact?.id!==id)return;
  submitting=true;
  submit.disabled=true;
  productSelect.disabled=true;
  info.textContent='Creating secure link…';
  try{
   const productCode=productSelect.value,program=productCode==='program_plan'?current:null;
   const item=productCode==='catalog_item'?current:null;
   const data={
    contact_id:id,nonce,product:productCode,activation_id:program?.activation_id,
    plan_code:program?.plan_code??null,item_id:item?.id,description:fields.description.value,
    country:fields.market.value,currency:fields.currency.value,merchant_route:program?.merchant_route??(item&&fields.market.value==='US'?'US_AUTHORIZE_NET':'CA_AUTHORIZE_NET'),
    plan:fields.plan.value,total_cents:cents(fields.total.value),
    expires_at:fields.expires.value?new Date(fields.expires.value).toISOString():null,
    internal_reference:fields.internal_reference.value,
    schedule:Array.from(schedule.children,row=>({
     amount_cents:cents(row.querySelector('[data-amount]').value),
     due_at:new Date(row.querySelector('[data-date]').value).toISOString(),
    })),
   };
   if(data.schedule.reduce((sum,item)=>sum+item.amount_cents,0)!==data.total_cents)throw Error('Schedule must exactly equal the total.');
   const result=await api('staff-create',data);
   if(dialog!==paymentDialog||!portal.hasPermission?.('finance.manage'))return;
   form.replaceChildren();
   const title=document.createElement('h2');title.textContent='Payment Request Created';
   const link=document.createElement('a');link.href=result.url;link.textContent=result.url;
   const p=document.createElement('p');p.textContent='Copy this private link for the intended payer. The link is shown once.';
   const close=document.createElement('button');close.type='button';close.textContent='Close';close.onclick=closeDialog;
   form.append(title,p,link,close);
   await load();
  }catch(error){
   if(dialog===paymentDialog)info.textContent=error.message;
  }finally{
   submitting=false;
   submit.disabled=false;
   productSelect.disabled=Boolean(expectedActivationId);
  }
 });
 productSelect.value=defaultProduct;
 productSelect.disabled=Boolean(expectedActivationId);
 document.body.append(paymentDialog);
 paymentDialog.showModal();
 await loadProduct();
 }
 button.addEventListener('click',()=>open().catch(e=>status.textContent=e.message));
 document.addEventListener('ra:lifecycle-payment-requested',event=>{
  if(!contact||contact.id!==event.detail?.contactId)return;
  open('program_plan',event.detail.activationId).catch(error=>status.textContent=error.message);
 });
 document.addEventListener('ra:contact-opened',e=>{clear();contact=e.detail.contact;load();});document.addEventListener('ra:contact-closed',clear);document.addEventListener('ra:permissions-loaded',()=>{if(contact)load();});for(const e of ['ra:staff-access-reset','ra:identity-reset','ra:permissions-reset'])document.addEventListener(e,clear);portal.authClient.auth.onAuthStateChange?.(event=>{if(['SIGNED_OUT','USER_UPDATED'].includes(event))clear();});
})();
