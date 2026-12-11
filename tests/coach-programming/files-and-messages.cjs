const fs=require('node:fs');const assert=require('node:assert/strict');const path=require('node:path');
const {JSDOM}=require('jsdom');
if (!process.argv[2]) throw Error('Pass the prepared static overlay directory');
const checkFiles = path.resolve(process.argv[2], 'portal');
const dom=new JSDOM(fs.readFileSync(path.join(checkFiles,'index.html'),'utf8'),{runScripts:'outside-only',url:'https://revitalizedacademy.com/portal/'});const {window}=dom;const d=window.document;
const data=[],auth={epoch:1,userId:'coach'},contact={id:'contact-a',first_name:'Sample',last_name:'Member'};
const name=id=>d.getElementById(id);const tick=()=>new Promise(resolve=>setTimeout(resolve,10));
const permissions={'coaching.manage':true,'messaging.manage':true};let active=true,storageError=null, grant=true,delay;
class Query{
 constructor(table){this.table=table;this.filters={};this.op='select'}
 select(){return this} single(){return this} maybeSingle(){return this} order(){return this} eq(k,v){this.filters[k]=v;return this} is(){return this} in(){return this}
 update(body){this.op='update';this.body=body;return this} insert(body){this.op='insert';this.body=body;return this}
 async go(){data.push({table:this.table,op:this.op,b:this.body,where:this.filters});if(this.table==='admin_contact_conversations'){if(delay)await delay;return {data:grant?{conversation_id:'thread-'+this.filters.contact_id,contact_id:this.filters.contact_id,conversation_type:'coach_client'}:null}}
 if(this.op==='update'&&this.table==='client_documents')return {data:{id:this.filters.id},error:null};
 return {data:[],error:null}}
 then(a,b){return this.go().then(a,b)}
}
window.RA_PORTAL={authClient:{from:t=>new Query(t),storage:{from:bucket=>({upload:async(k,f)=>{data.push({table:bucket,op:'object',name:k,file:f.name});return {error:storageError}}})}},createAuthenticatedTaskGuard(){let seq=0;return {begin:()=>++seq,current:v=>active&&v===seq,cancel:()=>++seq}},captureStaffSession:()=>active?auth:null,isStaffSessionCurrent:s=>s===auth&&active,currentUserId:()=>auth.userId,permissions:()=>permissions,hasPermission:k=>Boolean(permissions[k]),logActivity:async(...args)=>{data.push({op:'audit',args})},makeBadge:()=>d.createElement('span'),titleCase:v=>v,formatDate:()=>'',personName:()=>''};
for(const file of ['portal-documents.js','portal-member-messaging.js'])window.eval(fs.readFileSync(path.join(checkFiles,file),'utf8'));
const open=c=>d.dispatchEvent(new window.CustomEvent('ra:contact-opened',{detail:{contactId:c.id,contact:c}}));
async function upload(){name('client-document-title').value='Programming PDF';Object.defineProperty(name('client-document-file'),'files',{configurable:true,value:[new window.File(['%PDF'],'workout.pdf',{type:'application/pdf'})]});name('client-document-form').dispatchEvent(new window.Event('submit',{cancelable:true}));await tick()}
(async()=>{
 open(contact);await tick();const portal=window.RA_PORTAL;
 assert(!portal.openCoachingUpload('other-contact'));assert(portal.openCoachingUpload(contact.id));assert.equal(name('client-document-category').value,'coaching');assert.equal(name('client-document-visible').checked,true);assert.equal(name('client-document-visible').disabled,true);
 await upload();const ins=data.find(v=>v.table==='client_documents'&&v.op==='insert');assert.equal(ins.b.contact_id,contact.id);assert.equal(ins.b.client_workspace,true);assert.equal(ins.b.member_visible,false);assert.equal(ins.b.uploaded_by_user_id,'coach');
 const obj=data.find(v=>v.op==='object');assert.equal(obj.name,ins.b.storage_path);assert.equal(obj.file,'workout.pdf');assert(data.find(v=>v.op==='update'&&v.where.id===ins.b.id&&v.b.member_visible===true));assert.equal(name('client-document-form-status').textContent,'Shared in Client Files.');const length=data.length;await upload();assert.equal(data.length,length);
 storageError={message:'test failed storage'};assert(portal.openCoachingUpload(contact.id));await upload();const second=data.filter(v=>v.op==='insert').at(-1);assert(data.find(v=>v.b?.status==='archived'&&v.where.id===second.b.id));assert(!data.find(v=>v.b?.member_visible===true&&v.where.id===second.b.id));assert.equal(name('client-document-form-status').textContent,'test failed storage');
 assert.equal(await portal.openCoachingMessage('other-contact'),false);assert.equal(await portal.openCoachingMessage(contact.id),true);assert.equal(name('staff-message-modal').getAttribute('aria-hidden'),'false');assert(!data.some(v=>v.table==='member_messages'&&v.op==='insert'));
 grant=false;assert.equal(await portal.openCoachingMessage(contact.id),false);grant=true;
 let resolve;delay=new Promise(r=>resolve=r);const pending=portal.openCoachingMessage(contact.id);open({id:'contact-b',first_name:'Other'});resolve();assert.equal(await pending,false);delay=null;await tick();assert.equal(name('staff-message-modal').getAttribute('aria-hidden'),'true');
 permissions['messaging.manage']=false;permissions['coaching.manage']=false;assert(!portal.openCoachingUpload('contact-b'));assert.equal(await portal.openCoachingMessage('contact-b'),false);
 console.log('Hosted DOM fixture: target-bound PDF uploaded and shared; double-submit suppressed; failed file archived before exposure; denied/missing/wrong client thread blocked; authorized Message opened without sending; switched-contact response discarded.');
 window.close();
})().catch(e=>{console.error(e);window.close();process.exitCode=1});
