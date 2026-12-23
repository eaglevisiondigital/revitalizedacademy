'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {JSDOM}=require('jsdom');
const read=file=>readFileSync(resolve(__dirname,'../portal',file),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));

function fixture(t){
  const {window:w}=new JSDOM(read('index.html'),{runScripts:'outside-only'});
  t.after(()=>w.close());
  const projectRef='ferlxtisjxdvkjkgkqiy';
  const supabaseUrl='https://'+projectRef+'.supabase.co';
  w.RVA_ENV={environment:'local',paymentMode:'synthetic',projectRef,supabaseUrl};
  const f={role:'owner',manage:true,calls:[],updates:0,reads:0,
    row:{id:'offer',agreement_name:'TEST agreement',template_version:'1',status:'sent',signature_count:0}};
  const db={
    supabaseUrl,
    from(table){
      assert.equal(table,'admin_client_agreements');
      return {
        select(){return this;},
        eq(key,id){assert.equal(key,'contact_id');this.id=id;return this;},
        async order(){f.reads++;return {data:[{...f.row,contact_id:this.id}]};}
      };
    },
    async rpc(name,args){
      f.calls.push([name,{...args}]);
      if(f.response)return f.response;
      f.row.status='withdrawn';
      return {data:f.row.id};
    }
  };
  w.RA_PORTAL={
    authClient:db,currentUserId:()=> 'staff',currentStaffRole:()=>f.role,
    hasPermission:key=>key==='finance.view'||(key==='finance.manage'&&f.manage),
    titleCase:value=>value,personName:c=>c.id,showStatus:(node,text)=>{node.textContent=text;}
  };
  w.prompt=()=> '   Duplicate agreement    ';
  w.confirm=()=>true;
  w.eval(read('portal-agreements.js'));
  const d=w.document;
  d.addEventListener('ra:lifecycle-agreement-updated',()=>f.updates++);
  const list=d.getElementById('client-agreements-list');
  return Object.assign(f,{w,db,list,status:d.getElementById('client-agreements-status'),
    button:()=>[...list.querySelectorAll('button')].find(b=>b.textContent==='Void agreement'),
    async open(id='TEST Client'){
      d.dispatchEvent(new w.CustomEvent('ra:contact-opened',{detail:{contactId:id,contact:{id}}}));
      await tick();
    }});
}

test('confirmed void calls only the TEST withdrawal RPC and verifies the terminal row',async t=>{
  const f=fixture(t);
  await f.open();
  const button=f.button();
  button.click();
  button.click();
  await tick();
  assert.deepEqual(f.calls,[['staff_withdraw_unsigned_agreement',{
    p_client_agreement_id:'offer',p_reason:'Duplicate agreement'
  }]]);
  assert.equal(f.reads,2);
  assert.equal(f.updates,1);
  assert.match(f.status.textContent,/Agreement withdrawn/);
  assert.match(f.list.textContent,/withdrawn/);
  await f.open();
  assert.equal(f.list.querySelectorAll('button').length,0);
});

test('only authorized TEST staff see void on sent or viewed unsigned rows',async t=>{
  const f=fixture(t);
  f.row.status='viewed';f.role='admin';f.w.RVA_ENV.environment='staging';
  await f.open();assert.ok(f.button());
  for(const [target,field,blocked] of [
    [f,'role','coach'],[f,'manage',false],[f.row,'signature_count',1],[f.row,'signature_count',null],
    [f.row,'signed_at','today'],[f.row,'status','signed'],[f.row,'status','waived'],
    [f.row,'status','declined'],[f.row,'status','not_sent'],[f.row,'status','withdrawn'],
    [f.w.RVA_ENV,'environment','production'],[f.w.RVA_ENV,'projectRef','other'],
    [f.w.RVA_ENV,'paymentMode','existing'],[f.db,'supabaseUrl','https://other.invalid']
  ]){
    const prior=target[field];target[field]=blocked;
    await f.open();assert.equal(f.button(),undefined,field+' '+blocked);
    target[field]=prior;
  }
});

test('invalid reason, cancellation and stale staff permission send no request',async t=>{
  const f=fixture(t);await f.open();
  for(const value of [null,' short ','x'.repeat(501)]){
    f.w.prompt=()=>value;f.button().click();
  }
  f.w.prompt=()=> 'Duplicate agreement';
  f.w.confirm=()=>false;f.button().click();
  f.w.confirm=()=>true;f.manage=false;f.button().click();
  await tick();
  assert.deepEqual(f.calls,[]);
});

test('a failure or unchanged readback never reports a successful withdrawal',async t=>{
  const f=fixture(t);
  for(const response of [{error:{message:'private error'}},{data:f.row.id}]){
    f.response=response;
    await f.open();f.button().click();await tick();
    assert.match(f.status.textContent,/could not be confirmed/);
    assert.doesNotMatch(f.status.textContent,/private error/);
  }
});

test('a delayed withdrawal never updates another contact',async t=>{
  const f=fixture(t);
  let finish;
  f.response=new Promise(resolve=>{finish=resolve;});
  await f.open();f.button().click();
  f.row.id='other-offer';await f.open('Different TEST Client');
  finish({data:'offer'});await tick();
  assert.equal(f.status.textContent,'');
  assert.equal(f.updates,0);
  assert.ok(f.button());
});
