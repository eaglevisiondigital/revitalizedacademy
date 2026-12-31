'use strict';
// Use actual HTML forms and two different Netlify functions, with no external
// redirects, contact lookup, ledger, card field, provider or outgoing message.
const {strict:assert}=require('node:assert');
const {readFileSync}=require('node:fs');
const {createHash}=require('node:crypto');
const {resolve}=require('node:path');
const amounts=[29700,26700,47400,82800,10000,94800,100000,200000,360001,600005];
const lengths=[3,3,6,12,2,12,3,3,6,12];
const dates=['2027-01-31','2027-02-28','2027-03-31','2027-04-30','2027-05-31','2027-06-30',
  '2027-07-31','2027-08-31','2027-09-30','2027-10-31','2027-11-30','2027-12-31'];
const fortnight=['2027-01-31','2027-02-14','2027-02-28'];
function visible(money){return money.replace(/[,\s]/gu,'');}
module.exports=async({constants,utils})=>{
 const e=process.env,base=e.DEPLOY_URL,root='/staff-payments-test/';
 assert.equal(e.CONTEXT,'deploy-preview');
 assert.equal(e.REVIEW_ID,'471');
 assert.equal(e.HEAD||e.BRANCH,'codex/rva-cad24-1373228-preview-20261229');
 assert.equal(e.SITE_ID,'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06');
 assert.match(e.DEPLOY_ID,/^[0-9a-f]{24}$/);
 assert.match(e.COMMIT_REF,/^[0-9a-f]{40}$/);
 assert.equal(base,'https://'+e.DEPLOY_ID+'--revitalizedacademy.netlify.app');
 assert.equal(resolve(constants.PUBLISH_DIR),resolve('dist/cad24'));
 const operator=readFileSync('.netlify/fixture-'+e.DEPLOY_ID,'utf8');
 const ids=new Set(),requests=new Set(),rows=[],evidence=[];
 async function page(path,cookie,form,status,enroll=false){
   assert.match(path,/^\/staff-payments-test\/(start|sign-in|manual|roster|roster-proof\/\d{13}\/[a-f0-9]{64}|review|create|records\/[a-f0-9]{64}(?:\/\d\d-(?:CAD|USD)-(?:once|plan|credit)-(?:signed|pending)\/[0-9a-f-]{36}\/[a-f0-9]{64})?)$/);
   const r=await fetch(base+path,{redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(15000),
     method:form?'POST':'GET',body:form?new URLSearchParams(form).toString():undefined,
     headers:{...(cookie?{cookie}:{}),...(enroll?{'x-rva-test-operator':operator}:{}),
     ...(form?{origin:base,'content-type':'application/x-www-form-urlencoded'}:{})}});
   if(Array.isArray(status))assert(status.includes(r.status));else assert.equal(r.status,status,path.split('/')[2]+' HTTP '+r.status);
   const h=r.headers,get=k=>h.get('x-rva-'+k);
   assert.equal(get('deploy'),e.DEPLOY_ID);assert.equal(get('commit'),e.COMMIT_REF);
   assert.equal(get('test'),'held-471');
   assert.equal(get('hold'),'payment_enabled=false; canadian_currency_verified=false; enrollmentHeld=true');
   const req=h.get('x-nf-request-id');assert.match(req||'',/^[a-zA-Z0-9-]{12,64}$/);
   assert(!requests.has(req));requests.add(req);
   const html=await r.text();
   if(status!==303&&status!==201&&status!==204){
     assert((h.get('content-security-policy')||'').includes("form-action 'self'"));
     const main=html.match(/<main\b[^>]*>[\s\S]*?<\/main>/ig);
     assert.equal(main?.length,1);
     assert.doesNotMatch(main[0],/<script|<iframe|https?:/i);
     if(path!==root+'manual'&&path!==root+'sign-in')assert.doesNotMatch(main[0],/type="text"/i);
   }
   return {get,h,req,html,status:r.status};
 }
 async function start(){
   const p=await page(root+'start',null,null,200,true);
   const values=p.h.getSetCookie().filter(v=>v.startsWith('__Host-rva471staff='));
   assert.equal(values.length,1);assert.match(values[0],/Secure; HttpOnly; SameSite=Strict/);
   assert(p.html.includes('action="'+root+'review"'));
   assert.equal((p.html.match(/<option value="\d\d-(?:CAD|USD)">/g)||[]).length,20);
   return values[0].split(';')[0];
 }
 function checkTerms(html,i,key,mode,n){
   assert(html.includes('sample-agreement-'+key+'-v1'));
   assert(html.includes('sample-quote-'+key+'-v1'));
   const heading=html.match(/<h1>([^<]+)<\/h1>/)?.[1].toLowerCase();
   const kind=mode==='once'?'one-time payment':'payment plan';
   assert(heading==='review '+kind||heading===kind+' saved');
   const items=[...html.matchAll(/<tr><td>(\d+)<\/td><td>([\d-]+)<\/td><td>([^<>]+)<\/td><\/tr>/g)];
   assert.equal(items.length,n);
   const currency=key.slice(-3),total=amounts[i];
   assert(visible(html).includes('class="total">'+currency+(total/100).toFixed(2)));
   let cents=0;
   for(const [j,row] of items.entries()){
     const amount=Math.floor(total/n)+Number(j<total%n);
     assert.equal(row[1],String(j+1));
     assert.equal(row[2],([4,6,7].includes(i)?fortnight:dates)[j]);
     assert.equal(visible(row[3]),currency+(amount/100).toFixed(2));
     cents+=amount;
   }
   assert.equal(cents,total);
 }
 const {finance,sha}=await import('../staff-catalog.mjs');
 assert(finance.active===true&&finance.testOnly===true&&finance.permissions.includes('finance.manage'));
 const seeded=await page(root+'roster',null,{},201,true);
 assert.match(seeded.h.get('content-type')||'',/^application\/json\b/i);
 const row=JSON.parse(seeded.html);
 const deploy=e.DEPLOY_ID,commit=e.COMMIT_REF;
 const issued=Date.now();
 assert(Number.isSafeInteger(row.expires)&&row.expires>issued);
 assert(require('node:util').isDeepStrictEqual(row,{
  operator:sha(['staff-471-held-v1',deploy,commit,['staff',finance.id]]),
  deploy,commit,preview:'471',expires:row.expires,staff:finance
 }));
 const proof=await page(root+'roster-proof/'+row.expires+'/'+sha(row),null,null,204,true);
 assert.equal(proof.html,'');
 const signIn=await page(root+'sign-in',null,null,[200,503]);
 const seedRequests=requests.size;
 assert.equal(seedRequests,3);
 rows.push('TEST sign-in page HTTP '+signIn.status+' · no sign-in attempted');
 const sessions=await Promise.all([start(),start()]);
 assert.notEqual(sessions[0],sessions[1]);
 await page(root+'start',null,null,403);
 await page(root+'review',null,{key:'01-CAD',mode:'once'},403);
 async function exercise(i,currency,mode){
   const key=String(i+1).padStart(2,'0')+'-'+currency,n=mode==='once'?1:lengths[i];
   const cookie=sessions[Number(mode==='plan')],other=sessions[Number(mode!=='plan')];
   const rev=await page(root+'review',cookie,{key,mode},200);
   checkTerms(rev.html,i,key,mode,n);
   assert(rev.html.includes('action="'+root+'create"'));
   const form=Object.fromEntries([...rev.html.split('</form>')[0].matchAll(/<input type="hidden" name="([a-z]+)" value="([^"]*)">/g)].map(m=>[m[1],m[2]]));
   assert.equal(form.key,key);assert.equal(form.mode,mode);
   assert.match(form.ticket||'',/^[0-9a-f]{64}$/);
   const submit=await page(root+'create',cookie,form,303);
   const id=submit.get('record'),version=submit.get('revision');
   assert.match(id||'',/^[a-f0-9-]{36}$/);assert(!ids.has(id));ids.add(id);
   assert.match(version||'',/^[a-f0-9]{64}$/);
   assert.equal(submit.get('storage'),'created');
   assert.equal(submit.get('terms'),rev.get('terms'));
   const target=new URL(submit.h.get('location'));
   assert.equal(target.origin,base);
   assert.match(target.pathname,/^\/staff-payments-test\/records\/[a-f0-9]{64}$/);
   assert(!target.search&&!target.hash);
   const opened=await page(target.pathname,cookie,null,200);
   const dup=await page(root+'create',cookie,form,303);
   const reopened=await page(target.pathname+'/'+key+'-'+mode+'-signed/'+id+'/'+version,cookie,null,200);
   assert.equal(dup.h.get('location'),target.href);
   assert.equal(dup.get('storage'),'reused');
   for(const part of [opened,reopened,dup]){
     assert.equal(part.get('record'),id);assert.equal(part.get('revision'),version);
     assert.equal(part.get('terms'),submit.get('terms'));
     if(part!==dup){
       assert.equal(part.get('storage'),'read');
       assert(part.html.includes(id)&&part.html.includes('Created by test-finance-471.'));
       checkTerms(part.html,i,key,mode,n);
     }
   }
   if(i===0){
     await page(target.pathname,other,null,404);
     await page(root+'create',cookie,{...form,key:key.slice(0,3)+(currency==='CAD'?'USD':'CAD')},422);
     await page(root+'create',cookie,{...form,amount:'1'},422);
   }
   const trace=[rev,submit,opened,dup,reopened].map(x=>x.req);
   return {key,mode,cents:amounts[i],parts:n,id,version,trace};
 }
 const tasks=[];
 for(let i=0;i<10;i++)for(const c of ['CAD','USD'])for(const m of ['once','plan'])tasks.push([i,c,m]);
 for(let i=0;i<tasks.length;i+=4){
   const group=await Promise.all(tasks.slice(i,i+4).map(row=>exercise(...row)));
   for(const item of group){
     evidence.push(item);
     rows.push([item.key,item.mode,item.cents,item.parts,item.id,item.version.slice(0,12)].join(' '));
     console.log('STAFF TEST',JSON.stringify(item));
   }
 }
 assert.equal(ids.size,40);assert.equal(requests.size-seedRequests,216);
 const reason='Synthetic preview reconciliation';
 const manualCases=[
   {key:'01-CAD',mode:'credit',state:'signed',reason,provider:'terminal',reference:'TEST-receipt-471',
    date:'2026-12-30',amount:'12.34',currency:'CAD',appliesTo:'once'},
   {key:'02-USD',mode:'plan',state:'pending',reason,option:'standard'}
 ];
 async function exerciseManual(fields){
   const credit=fields.mode==='credit',currency=fields.key.slice(-3),session=sessions[credit?0:1];
   const start=await page(root+'manual',session,null,200);
   assert(start.html.includes('Finance TEST identity active'));
   const forms=[...start.html.matchAll(/<form [^>]*action="\/staff-payments-test\/review"[^>]*>([\s\S]*?)<\/form>/g)];
   assert.equal(forms.length,2);
   const chooser=forms[credit?1:0][1];
   for(const field of Object.keys(fields))if(field!=='option')assert(chooser.includes('name="'+field+'"'));
   assert(chooser.includes('value="'+fields.key+'"')&&chooser.includes('value="'+fields.state+'"'));
   const review=await page(root+'review',session,fields,200);
   const form=review.html.match(/<form [^>]*action="\/staff-payments-test\/create"[^>]*>([\s\S]*?)<\/form>/)?.[1];
   assert(form);
   const inputs=[...form.matchAll(/<input type="hidden" name="([a-zA-Z]+)" value="([^"]*)">/g)];
   assert.equal(inputs.length,Object.keys(fields).length+1);
   const payload=Object.fromEntries(inputs.map(m=>[m[1],m[2]]));
   assert(/^[a-f0-9]{64}$/.test(payload.ticket));
   assert(Object.keys(fields).every(name=>fields[name]===payload[name]));
   const created=await page(root+'create',session,payload,303);
   const id=created.get('record'),version=created.get('revision');
   assert.match(id||'',/^[a-f0-9-]{36}$/);assert(!ids.has(id));ids.add(id);
   assert.match(version||'',/^[a-f0-9]{64}$/);
   assert.equal(created.get('storage'),'created');
   assert.equal(created.get('terms'),review.get('terms'));
   const target=new URL(created.h.get('location'));
   assert.equal(target.origin,base);
   assert.match(target.pathname,/^\/staff-payments-test\/records\/[a-f0-9]{64}$/);
   assert(!target.search&&!target.hash);
   const first=await page(target.pathname,session,null,200);
   const reload=await page(target.pathname+'/'+[fields.key,fields.mode,fields.state].join('-')+'/'+id+'/'+version,session,null,200);
   const cents=credit?1234:26700;
   for(const part of [review,first,reload]){
     const html=part.html,compact=visible(html);
     const fact=(k,v)=>assert(html.includes('<dt>'+k+'</dt><dd>'+v+'</dd>'),k);
     const money=(k,n)=>assert(compact.includes('<dt>'+visible(k)+'</dt><dd>'+currency+(n/100).toFixed(2)+'</dd>'),k);
     assert(html.includes('<dt>Enrollment ID</dt><dd>sample-enrollment-'+(credit?'01-CAD-once':'02-USD-plan-pending')+'-'));
     fact('Agreement status',fields.state);
     fact('Agreement',credit?'sample-agreement-01-CAD-v1':'No agreement linked');
     fact('Reason',reason);
     money('Contract amount',credit?29700:26700);
     money('Applied credit',credit?1234:0);
     money('Remaining contract balance',credit?28466:26700);
     if(credit){
       fact('Payment source',fields.provider);fact('TEST reference',fields.reference);fact('Payment date',fields.date);
       fact('Applies to','One-time payment');money('Credit amount',1234);
       assert(!html.includes('<tbody>'));
     }else{
       const due=[...html.matchAll(/<tr><td>(\d+)<\/td><td>([\d-]+)<\/td><td>([^<>]+)<\/td><\/tr>/g)];
       assert.equal(due.length,3);
       for(const [i,d] of due.entries()){
         assert.equal(d[1],String(i+1));assert.equal(d[2],dates[i]);assert.equal(visible(d[3]),'USD89.00');
       }
     }
     if(part!==review){
       assert.equal(part.get('record'),id);assert.equal(part.get('revision'),version);
       assert.equal(part.get('terms'),created.get('terms'));assert.equal(part.get('storage'),'read');
       assert.equal(html.split(id).length,2);assert(html.includes('Saved on hold'));
       fact('Who','test-finance-471');fact('What',credit?'Record external credit':'Create payment plan');
       const time=html.match(/<dt>When \(UTC\)<\/dt><dd>([^<]+)<\/dd>/)?.[1];
       assert(Number.isFinite(Date.parse(time))&&new Date(time).toISOString()===time);
     }
   }
   assert(first.html===reload.html);
   const trace=[start,review,created,first,reload].map(x=>x.req);
   const item={key:fields.key,mode:fields.mode,state:fields.state,cents,parts:credit?0:3,id,version,trace};
   evidence.push(item);
   rows.push([item.key,item.mode,item.state,item.cents,item.parts,item.id,item.version.slice(0,12)].join(' '));
   console.log('STAFF MANUAL TEST',JSON.stringify(item));
 }
 for(const item of manualCases)await exerciseManual(item);
 assert.equal(ids.size,42);assert.equal(requests.size,229);
 const digest=createHash('sha256').update(JSON.stringify(evidence)).digest('hex');
 return {title:'Staff TEST 42/42 · 229 checks · held',summary:rows.join('\n')+'\nSHA256 '+digest};
};
