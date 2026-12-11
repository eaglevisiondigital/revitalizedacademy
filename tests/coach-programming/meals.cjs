const { JSDOM }=require('jsdom');
const {readFileSync}=require('node:fs');
const assert=require('node:assert/strict');
const path=require('node:path');
const src=readFileSync(path.join(__dirname,'../../portal/portal-coach-meals.js'),'utf8');
const wait=()=>new Promise(resolve=>setTimeout(resolve,0));
(async()=>{
 const dom=new JSDOM('<div id="target"></div>',{url:'https://revitalizedacademy.com/portal/',runScripts:'outside-only'});
 const {window:w}=dom, doc=w.document, panel=doc.querySelector('#target');
 const contact='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',controller=new w.AbortController();
 let pendingAck=false,data=null,args, prior=null,writeN=0, canProgram=true;
 const dataFor=p=>({day:{date:p.p_day,items:[],totals:{}},plan:data,can_program:canProgram});
 w.RA_PORTAL={authClient:{
   rpc:async(name,p)=>{
     if(name==='coach_get_client_meals') return {data:dataFor(p)};
     assert.equal(p.p_contact_id,contact);assert.equal(name,'coach_add_client_meal');writeN++;
     if(!pendingAck){pendingAck=true;prior=p.p_request_id;return {error:true};}
     assert.equal(p.p_request_id,prior); args=p; data={title:'Coaching meal plan',items:[{title:p.p_name,meal_slot:p.p_slot}]};return {data:p.p_request_id};
   },
   from:()=>({select(){return this},eq(){return this},order(){return this},limit:()=>Promise.resolve({data:[]})})
 }};
 w.eval(src);
 const open=()=>doc.dispatchEvent(new w.CustomEvent('ra:coach-programming-open',{detail:{action:'meals',contactId:contact,panel,signal:controller.signal}}));
 open();await wait();
 assert.match(panel.textContent,/No meal plan assigned/);
 panel.querySelector('#coach-meal-name').value='<img src=x onerror=alert(1)>';
 const submit=()=>panel.querySelector('form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
 submit();await wait();assert.match(panel.textContent,/not confirmed/);
 submit();await wait();assert.match(panel.textContent,/Meal added/);assert.equal(writeN,2);assert.equal(args.p_name,'<img src=x onerror=alert(1)>');assert.equal(panel.querySelector('img'),null);
 canProgram=false;open();await wait();assert.equal(panel.querySelector('form').hidden,true);
 let release;w.RA_PORTAL.authClient.rpc=()=>new Promise(r=>{release=r});
 open();controller.abort();release({data:{day:{date:'2026-12-11',items:[]},plan:{title:'stale'},can_program:true}});await wait();assert.doesNotMatch(panel.textContent,/stale/);
 console.log('Passed coach meal form, selected target, idempotent retry, text escaping, read-only gate, and aborted results.');
 dom.window.close();
})().catch(e=>{console.error(e);process.exit(1)});
