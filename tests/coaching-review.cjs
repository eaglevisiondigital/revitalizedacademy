const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {JSDOM} = require('jsdom');

const read = path => readFileSync(path,'utf8');
const html = read('portal/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
const coach='68141214-0000-4000-8000-000000000002';
const contact='68141214-0000-4000-8000-000000000013';
const settle=()=>new Promise(resolve=>setImmediate(resolve));

function harness(t,module,query,storage){
  const dom=new JSDOM(html,{url:'https://example.invalid/portal/',runScripts:'outside-only'});
  const {window}=dom;
  t.after(()=>window.close());
  const $=selector=>window.document.querySelector(selector);
  const client={
    rpc:(rpc,args)=>Promise.resolve(query({rpc,args})),
    from(table){
      const options={table,filters:{}};
      const methods={
        select(){return this;},order(){return this;},is(){return this;},in(){return this;},
        eq(key,value){options.filters[key]=value;return this;},
        range(start,end){options.range=[start,end];return this;},
        insert(row){options.insert=row;return this;},update(row){options.update=row;return this;},
        single(){return this;},maybeSingle(){return this;},
        then(resolve,reject){return Promise.resolve(query(options)).then(resolve,reject);}
      };
      return methods;
    },
    storage:{from:()=>storage}
  };
  window.RA_PORTAL={
    authClient:client,currentUserId:()=>coach,
    hasPermission:()=>true,permissions:()=>({'coaching.manage':true,'crm.manage':true}),
    captureStaffSession:()=>({userId:coach}),isStaffSessionCurrent:s=>s?.userId===coach,
    createAuthenticatedTaskGuard:()=>{
      let current;
      return { begin:()=>current={session:{userId:coach}},current:task=>task===current,cancel:()=>{current=null;} };
    },
    staffDirectory:()=>[{user_id:coach,display_name:'Review Coach',role:'coach'}],
    formatDate:value=>value,titleCase:value=>value,showStatus:(target,text)=>target.textContent=text,
    logActivity:async()=>{},loadDashboard:async()=>{}
  };
  const emit=(type,detail)=>window.document.dispatchEvent(new window.CustomEvent(type,{detail}));
  const open=()=>emit('ra:contact-opened',{contactId:contact,contact:{id:contact,first_name:'Rowan'}});
  window.eval(read('portal/portal-'+module+'.js'));
  return {$,window,emit,open};
}

test('Coach sees the paginated transcript, not a preview placeholder. Send refreshes both views.',async t=>{
  const messages=Array.from({length:105},(_,i)=>({id:'msg-'+i,sender_user_id:'member',sender_contact_id:contact,body:'Message '+i,created_at:'2026-12-14'}));
  const row={contact_id:contact,conversation_id:'thread',title:'Conversation',last_message_preview:'Placeholder'};
  const {$,open,emit}=harness(t,'member-messaging',({table,range,insert,filters})=>{
    if(table==='admin_contact_conversations')return {data:row};
    if(table==='admin_staff_inbox')return {data:[row]};
    if(table==='member_messages'){
      if(insert){messages.push(insert);return {error:null};}
      assert.equal(filters.conversation_id,row.conversation_id);
      return {data:messages.slice(range[0],range[1]+1)};
    }
    return {data:[]};
  });
  open();await settle();
  assert.equal($('#client-message-preview').childElementCount,105);
  assert.equal($('#client-message-preview p').textContent,'Message 0');
  $('#contact-content [data-coach-action="message"]').click();await settle();
  $('#staff-message-body').value='Read <strong>this</strong>';
  $('#staff-message-form button[type="submit"]').click();
  await settle();
  assert.equal(messages.length,106);
  for(const panel of ['#staff-message-thread','#client-message-preview']){
    assert.equal($(panel+' .mine p').textContent,'Read <strong>this</strong>');
    assert.equal($(panel+' .mine strong'),null);
  }
  emit('ra:staff-access-reset');
  assert.equal($('#staff-message-thread').textContent,'');
  assert.equal($('#client-message-preview').textContent,'');
});

test('Upload keeps workspace visibility valid while private Storage is pending, then shares only on success',async t=>{
  const actions=[];
  let fail=false;
  const {$,open,window}=harness(t,'documents',({table,insert,update,filters})=>{
    if(table==='client_documents'){
      if(!insert&&!update){
        assert.equal(filters.staff_upload_pending,false);
        assert.equal(filters.status,'active');
        return {data:[]};
      }
      actions.push(insert||update);
      return {data:{id:filters.id}};
    }
    return {data:[]};
  },{upload:async(path,file,options)=>{
    actions.push({path,options});
    return fail?{error:{message:'Storage unavailable'}}:{error:null};
  }});
  const upload=async()=>{
    $('#contact-content [data-coach-action="upload"]').click();
    $('#client-document-title').value='Private plan';
    const file={name:'A coaching plan.txt',type:'',size:4,slice:()=>({arrayBuffer:async()=>Buffer.from('Text')})};
    Object.defineProperty($('#client-document-file'),'files',{value:[file],configurable:true});
    $('#client-document-form').dispatchEvent(new window.Event('submit',{cancelable:true}));
    await settle();
  };
  open();await settle();
  await upload();
  const [record,stored,ready]=actions;
  assert.equal(record.contact_id,contact);
  assert.equal(record.client_workspace,true);
  assert.equal(record.member_visible,true);
  assert.equal(record.staff_upload_pending,true);
  assert.equal(record.storage_path,contact+'/'+record.id+'/A-coaching-plan.txt');
  assert.equal(stored.path,record.storage_path);
  assert.equal(stored.options.contentType,'text/plain');
  assert.equal(ready.staff_upload_pending,false);
  fail=true;
  await upload();
  assert.equal(actions.at(-1).status,'archived');
  assert.equal($('#client-document-form-status').textContent,'Storage unavailable');
});

test('Work Desk creates stand-alone, staff and client tasks and keeps completion history separate',async t=>{
  const tasks=[];
  const {$,window,emit}=harness(t,'work-desk',({table,rpc,args,filters})=>{
    if(table==='work_desk_clients')return {data:[{id:contact,first_name:'Rowan'}]};
    if(table==='admin_work_desk')return {data:tasks.filter(t=>t.status===filters.status)};
    if(rpc==='create_work_desk_task'){
      const {p_title:title,p_type:type,p_recipient:id,p_priority}=args;
      assert.equal(p_priority,'normal');
      assert.equal(args.p_due_at,null);
      assert.equal(id===null,type==='general');
      const task={title,task_type:type==='client'?'desk_client':'desk',contact_id:type==='client'?id:null,
        assigned_to:type==='staff'?id:null,status:'open',task_id:String(tasks.length+1)};
      tasks.push(task);
      return {data:task.task_id};
    }
    if(rpc==='finish_work_desk_task'){
      const task=tasks.find(t=>t.task_id===args.p_task);
      Object.assign(task,{status:'completed',completed_by_name:'Review Coach',completed_at:'2026-12-14 10:15'});
      return {data:true};
    }
    throw Error(table);
  });
  emit('ra:dashboard-loaded');await settle();
  for(const [kind,id] of [['general',''],['staff',coach],['client',contact]]){
    $('#work-create').click();
    $('#work-new-title').value=kind+' task';
    $('#work-new-type').value=kind;
    $('#work-new-type').dispatchEvent(new window.Event('change'));
    await settle();
    if(id)$('#work-new-target').value=id;
    $('#work-save').click();await settle();
  }
  assert.deepEqual(tasks.map(t=>[t.task_type,t.assigned_to,t.contact_id]),[
    ['desk',null,null],['desk',coach,null],['desk_client',null,contact]
  ]);
  assert.ok(!$('.work-item .work-actions').textContent.includes('Open Contact'));
  $('.work-item .work-actions .primary').click();await settle();
  $('#work-tab-history').click();await settle();
  assert.match($('#work-desk-list').textContent,/Completed by Review Coach/);
  assert.match($('#work-desk-list').textContent,/2026-12-14 10:15/);
  assert.equal($('.work-actions .primary'),null);
});

test('Migrated clients use the existing scoped RPCs for the whole conversation and their own idempotent replies',async t=>{
  const dom=new JSDOM(read('member/messages/index.html'),{url:'https://example.invalid/member/messages/',runScripts:'outside-only'});
  const {window}=dom;
  t.after(()=>window.close());
  const $=selector=>window.document.querySelector(selector);
  const session={user:{id:'member'}};
  const clientHistory=Array.from({length:54},(_,i)=>({
    id:'id-'+i,created_at:'2026-12-14T10:00:00Z',is_mine:false,body:'Message '+i
  }));
  let signIn;
  const requests=[];
  const client={
    auth:{
      onAuthStateChange:cb=>{signIn=cb;},
      getUser:async()=>({data:session})
    },
    rpc:async(name,args)=>{
      requests.push(name);
      if(name==='member_paid_access_allowed') return {data:false};
      if(name==='get_my_client_migration_access') return {data:{contact_id:contact}};
      if(name==='my_work_desk_tasks') return {data:[]};
      if(name==='get_my_client_migration_messages'){
        const end=args.p_before_id ? clientHistory.findIndex(row=>row.id===args.p_before_id) : clientHistory.length;
        return {data:{conversation_available:true,messages:clientHistory.slice(Math.max(0,end-50),end),has_older:end>50}};
      }
      if(name==='send_my_client_migration_message'){
        clientHistory.push({id:args.p_request_id,body:args.p_body,is_mine:true,created_at:'2026-12-14T11:00:00Z'});
        return {data:args.p_request_id};
      }
      throw Error(name);
    }
  };
  window.RVA_ENV={};
  window.supabase={createClient:()=>client};
  window.RVAMessageControls={mount:()=>({
    clearThread(){},reset(){},setProfile(){},setMember(){},
    avatar:()=>window.document.createElement('span')
  })};
  window.eval(read('member/messages/messages.js'));
  signIn('INITIAL_SESSION',session);
  await new Promise(resolve=>window.setTimeout(resolve,10));
  assert.equal(requests.includes('get_my_client_migration_messages'),false);
  $('#messages-list button').click();await settle();
  assert.equal(window.document.querySelectorAll('#messages-transcript p').length,54);
  assert.equal($('#messages-transcript p').textContent,'Message 0');
  assert.equal($('#messages-file').disabled,true);
  $('#messages-body').value='My reply';
  $('#messages-send').click();await settle();
  assert.equal(requests.filter(name=>name==='send_my_client_migration_message').length,1);
  assert.equal($('#messages-transcript .is-mine p').textContent,'My reply');
  assert.equal($('#messages-send-status').textContent,'Message sent.');
  assert.equal(window.document.querySelectorAll('#messages-transcript p').length,55);
  signIn('SIGNED_OUT',null);
  assert.equal($('#messages-transcript').textContent,'');
  assert.equal($('#messages-workspace').hidden,true);
});
