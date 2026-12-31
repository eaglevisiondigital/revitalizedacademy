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
   assert.match(path,/^\/staff-payments-test\/(start|review|create|records\/[a-f0-9]{64})$/);
   const r=await fetch(base+path,{redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(15000),
     method:form?'POST':'GET',body:form?new URLSearchParams(form).toString():undefined,
     headers:{...(cookie?{cookie}:{}),...(enroll?{'x-rva-test-operator':operator}:{}),
     ...(form?{origin:base,'content-type':'application/x-www-form-urlencoded'}:{})}});
   assert.equal(r.status,status,path.split('/')[2]+' HTTP '+r.status);
   const h=r.headers,get=k=>h.get('x-rva-'+k);
   assert.equal(get('deploy'),e.DEPLOY_ID);assert.equal(get('commit'),e.COMMIT_REF);
   assert.equal(get('test'),'held-471');
   assert.equal(get('hold'),'payment_enabled=false; canadian_currency_verified=false; enrollmentHeld=true');
   const req=h.get('x-nf-request-id');assert.match(req||'',/^[a-zA-Z0-9-]{12,64}$/);
   assert(!requests.has(req));requests.add(req);
   const html=await r.text();
   if(status!==303){
     assert((h.get('content-security-policy')||'').includes("form-action 'self'"));
     const main=html.match(/<main\b[^>]*>[\s\S]*?<\/main>/ig);
     assert.equal(main?.length,1);
     assert.doesNotMatch(main[0],/<script|<iframe|type="text"|https?:/i);
   }
   return {get,h,req,html};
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
   const reopened=await page(target.pathname,cookie,null,200);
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
 assert.equal(ids.size,40);assert.equal(requests.size,216);
 const digest=createHash('sha256').update(JSON.stringify(evidence)).digest('hex');
 return {title:'Staff TEST 40/40 · 216 checks · held',summary:rows.join('\n')+'\nSHA256 '+digest};
};
