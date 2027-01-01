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
        select(){return this;},order(){return this;},is(){return this;},in(){return this;},limit(){return this;},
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
  window.RVA_ENV={publicSiteOrigin:'https://example.invalid'};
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

function weeklyReview(t,read,write){
  return harness(t,'coaching',({table,filters,update})=>{
    if(update)return write({table,filters,update});
    if(table==='client_access')return {data:{membership_id:'membership'}};
    if(table==='client_memberships')return {data:{id:'membership'}};
    if(table==='client_checkins'){
      assert.equal(filters.contact_id,contact);
      return read(filters);
    }
    if(table==='checkin_template_fields'){
      const fields=[
        ['best_health','Best thing that happened for your health this week?'],
        ['mood','Honestly rate overall mood.'],
        ['felt_healthy','Honestly, how healthy did you feel 1-10 (history over time).'],
        ['sleep_hours','Average Sleep','hours'],['cognitive_clarity','Cognitive clarity 1-10'],
        ['stress','Stress 1-10'],['weight','Bodyweight','lb'],['waist','Waist','in']
      ].map(([field_key,label,unit],display_order)=>({template_id:'weekly',field_key,label,display_order,metadata:{unit}}));
      fields.push({template_id:'other',field_key:'mood',label:'Other template'});
      return {data:fields};
    }
    return {data:[]};
  });
}

test('Weekly review follows template order and shows all answers, units and legacy weeks as text',async t=>{
  const answer='<em>Walked</em>\n'+'a'.repeat(1900);
  const row={id:'new',template_id:'weekly',period_start:'2026-12-14',status:'submitted'};
  const {$,open,emit}=weeklyReview(t,()=>({data:[
    {...row,responses:{waist:29.5,weight:150,stress:3,cognitive_clarity:8,sleep_hours:0,felt_healthy:7,mood:6,best_health:answer}},
    {...row,id:'smart',period_start:'2026-12-07',status:'reviewed',responses:{best_health:'Slept well'}},
    {...row,id:'old',period_start:'2026-11-30',status:'reviewed',responses:{mood:4,old_prompt:'Old answer'}},
    {...row,id:'draft',status:'draft',responses:{best_health:'Unsubmitted'}}
  ]}));
  open();await settle();
  $('#client-manage-coaching').click();await settle();
  const list=$('#coaching-checkin-list');
  const [current,smart,legacy]=list.children;
  assert.equal(list.childElementCount,3);
  assert.match(current.textContent,/Week of 2026-12-14/);
  assert.equal(current.querySelector('em'),null);
  assert.deepEqual(Array.from(current.querySelectorAll('p'),p=>p.textContent),[
    'Best thing that happened for your health this week? '+answer,'Honestly rate overall mood. 6',
    'Honestly, how healthy did you feel 1-10 (history over time). 7','Average Sleep 0 hours',
    'Cognitive clarity 1-10 8','Stress 1-10 3','Bodyweight 150 lb','Waist 29.5 in'
  ]);
  assert.match(smart.textContent,/Average Sleep Via smart tech/);
  assert.match(legacy.textContent,/mood 4.*Old answer/);
  assert.doesNotMatch(legacy.textContent,/smart tech|Honestly/);
  current.querySelector('button').click();
  assert.equal($('#coaching-review-checkin-id').value,'new');
  $('#coaching-checkin-response').value='Private response';
  emit('ra:staff-access-reset');
  assert.equal(list.textContent,'');
  assert.equal($('#coaching-checkin-response').value,'');
});

test('Weekly review is private and late reads cannot restore revoked access',async t=>{
  let reads=0,release;
  const {$,open,window,emit}=weeklyReview(t,()=>new Promise(resolve=>{reads++;release=resolve;}));
  const list=$('#coaching-checkin-list');
  window.RA_PORTAL.hasPermission=key=>key!=='health.private.view';
  open();await settle();
  $('#client-manage-coaching').click();await settle();
  assert.equal(reads,0);
  window.RA_PORTAL.hasPermission=()=>true;
  emit('ra:permissions-loaded');await settle();
  assert.equal(reads,1);
  emit('ra:permissions-refresh');
  release({data:[{status:'submitted',responses:{best_health:'Private answer'}}]});await settle();
  assert.equal(list.textContent,'');
  window.RA_PORTAL.hasPermission=key=>key!=='coaching.manage';
  emit('ra:permissions-loaded');await settle();
  release({data:[{status:'submitted',responses:{best_health:'Read-only answer'}}]});await settle();
  assert.match(list.textContent,/Read-only answer/);
  assert.equal(list.querySelector('button'),null);
  emit('ra:contact-closed');
  assert.equal(list.textContent,'');
});

test('Coach review labels late answers by the missed week and keeps reviews attached to their rows',async t=>{
  const row={template_id:'weekly',status:'submitted'};
  const rows=[
    {...row,id:'today',period_start:'2026-12-28',submitted_at:'2026-12-28T12:00:00Z',responses:{best_health:'This week'}},
    {...row,id:'backfill',period_start:'2026-12-21',submitted_at:'2026-12-29T12:00:00Z',responses:{best_health:'Last week'}}
  ];
  const writes=[];
  const {$,open}=weeklyReview(t,filters=>({data:rows.filter(r=>!filters.status||r.status===filters.status)}),
    ({table,filters,update})=>{
      writes.push({table,filters});
      if(table==='client_checkins')Object.assign(rows.find(r=>r.id===filters.id),update);
      return {data:{id:filters.id}};
    });
  open();await settle();
  $('#client-manage-coaching').click();await settle();
  const [current,previous]=$('#coaching-checkin-list').children;
  assert.match(current.textContent,/Week of 2026-12-28.*This week/);
  assert.match(previous.textContent,/Week of 2026-12-21.*Last week/);
  assert.doesNotMatch(previous.textContent,/Week of 2026-12-29/);
  previous.querySelector('button').click();
  assert.equal($('#coaching-review-checkin-id').value,'backfill');
  const submit=$('#coaching-checkin-review-form [type="submit"]');
  submit.click();await settle();
  assert.deepEqual(writes,[{table:'client_checkins',filters:{id:'backfill',contact_id:contact,status:'submitted'}}]);
  $('#coaching-checkin-list button').click();
  submit.click();await settle();
  assert.equal(writes[1].filters.id,'today');
  assert.deepEqual(writes[2],{table:'follow_up_tasks',filters:{contact_id:contact,title:'Review client weekly check-in',status:'open'}});
});

test('A stale or denied weekly review never completes a task for another contact',async t=>{
  const writes=[];
  let finish;
  const {$,open,emit}=weeklyReview(t,()=>({data:[{id:'weekly-1',status:'submitted',responses:{best_health:'Walked'}}]}),
    request=>new Promise(resolve=>{writes.push(request);finish=resolve;}));
  open();await settle();
  $('#client-manage-coaching').click();await settle();
  $('#coaching-checkin-list button').click();
  $('#coaching-checkin-response').value='Keep walking';
  const submit=$('#coaching-checkin-review-form [type="submit"]');
  submit.click();await settle();
  assert.deepEqual(writes[0].filters,{id:'weekly-1',contact_id:contact,status:'submitted'});
  finish({data:null});await settle();
  assert.match($('#coaching-checkin-status').textContent,/Could not confirm/);
  assert.equal(writes.length,1);
  submit.click();await settle();
  emit('ra:contact-closed');
  finish({data:{id:'weekly-1'}});await settle();
  assert.deepEqual(writes.map(row=>row.table),['client_checkins','client_checkins']);
});

test('Client record renders authorized messages when video or template reads fail, retries and discards late reads',async t=>{
  let fail=false,late;
  const {$,open,emit}=harness(t,'messaging',({table,filters})=>{
    if(table==='message_templates')throw Error('unavailable');
    if(table==='personal_video_messages')return {error:{code:'503'}};
    if(table==='contact_messages'){
      if(filters.contact_id==='other')return new Promise(resolve=>{late=resolve;});
      assert.equal(filters.contact_id,contact);
      if(fail)return {error:{code:'500'}};
      return {data:[{channel:'email',body:'Client history <b>only</b>',status:'sent',created_at:'2027-01-01'}]};
    }
    return {data:null};
  });
  const list=$('#contact-messages-list');
  open();await settle();
  assert.equal(list.querySelector('article p').textContent,'Client history <b>only</b>');
  assert.equal(list.querySelector('b'),null);
  assert.match(list.textContent,/templates.*videos/);
  fail=true;open();await settle();
  assert.match(list.textContent,/Could not load .*messages/);
  assert.doesNotMatch(list.textContent,/No messages/);
  fail=false;list.querySelector('button').click();await settle();
  assert.match(list.textContent,/Client history/);
  emit('ra:contact-opened',{contactId:'other',contact:{id:'other'}});await settle();
  assert.doesNotMatch(list.textContent,/Client history/);
  open();await settle();late({data:[{body:'Other client'}]});await settle();
  assert.doesNotMatch(list.textContent,/Other client/);
  emit('ra:contact-closed');
  assert.equal(list.textContent,'');
});

test('Private client thread retries a failed read in place and ignores a closed record',async t=>{
  let attempts=0;
  const {$,open,emit}=harness(t,'member-messaging',({table,filters})=>{
    if(table==='member_conversations'){
      assert.deepEqual(filters,{contact_id:contact,conversation_type:'coach_client',status:'active'});
      return {data:{conversation_id:'thread',contact_id:contact}};
    }
    if(table==='member_messages'){
      if(++attempts===1)throw Error('temporarily offline');
      return {data:[{id:'a',sender_contact_id:contact,body:'Ready for my check-in'}]};
    }
    return {data:[]};
  });
  open();await settle();
  const preview=$('#client-message-preview');
  preview.querySelector('button').click();await settle();
  assert.equal(preview.querySelector('p').textContent,'Ready for my check-in');
  emit('ra:staff-access-reset');
  assert.equal(preview.textContent,'');
});

test('Coach sees the paginated transcript, not a preview placeholder. Send refreshes both views.',async t=>{
  const messages=Array.from({length:105},(_,i)=>({id:'msg-'+i,sender_user_id:'member',sender_contact_id:contact,body:'Message '+i,created_at:'2026-12-14'}));
  const row={contact_id:contact,conversation_id:'thread',title:'Conversation',last_message_preview:'Placeholder'};
  const {$,open,emit}=harness(t,'member-messaging',({table,range,insert,filters})=>{
    if(table==='member_conversations')return {data:row};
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
    if(table==='admin_work_desk_assignments')return {data:[]};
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

test('Dashboard keeps all six Quick Actions immediately before Follow-Up and Tasks', t=>{
  const dom=new JSDOM(html,{url:'https://example.invalid/portal/',runScripts:'outside-only'});
  const {window}=dom;
  t.after(()=>window.close());
  window.scrollTo=()=>{};
  window.eval(read('portal/portal-shell.js'));
  const quick=window.document.querySelector('.ra-dashboard-quick-actions');
  assert.equal(quick.nextElementSibling,window.document.querySelector('.dashboard-grid'));
  assert.ok(quick.nextElementSibling.querySelector('#followup-list'));
  assert.ok(quick.nextElementSibling.querySelector('#task-list'));
  assert.deepEqual(Array.from(quick.querySelectorAll('button'), button=>button.textContent),
    ['Add Person','People Directory','Journey Pipeline','Team Calendar','Messages','Billing & Agreements']);
  quick.querySelectorAll('button')[3].click();
  assert.equal(window.document.body.dataset.raWorkspace,'calendar');
  assert.ok(quick.classList.contains('ra-workspace-hidden'));
});

test('Weekly Work Desk creation previews the chosen local weekday, rolls to the next occurrence on completion and can stop', async t=>{
  const writes=[];
  const tasks=[];
  const {$,window,emit}=harness(t,'work-desk',({table,rpc,args})=>{
    if(table==='admin_work_desk')return {data:tasks};
    writes.push({rpc,args});
    if(rpc==='create_weekly_work_desk_task'){
      tasks.push({task_id:'t1',title:args.p_title,status:'open',task_type:'desk',
        recurrence_weekday:args.p_weekday,recurrence_timezone:args.p_timezone,due_at:args.p_due_at});
      return {data:'t1'};
    }
    if(rpc==='finish_work_desk_task')tasks[0]={...tasks[0],task_id:'t2',due_at:new Date('2026-12-27T14:30').toISOString()};
    if(rpc==='stop_work_desk_recurrence')tasks[0].recurrence_weekday=null;
    return {data:true};
  });
  emit('ra:dashboard-loaded');await settle();
  $('#work-create').click();
  $('#work-new-title').value='Client check-in';
  $('#work-new-repeat').value='weekly';
  $('#work-new-repeat').dispatchEvent(new window.Event('change'));
  assert.equal($('#work-new-due').required,true);
  $('#work-save').click();
  assert.deepEqual(writes,[]);
  $('#work-new-weekday').value='0';
  $('#work-new-due').value='2026-12-17T14:30';
  $('#work-new-due').dispatchEvent(new window.Event('input'));
  const first=new Date('2026-12-20T14:30').toISOString();
  assert.ok($('#work-repeat-hint').textContent.includes('First due Sunday, '+first));
  $('#work-save').click();await settle();
  assert.equal(writes[0].rpc,'create_weekly_work_desk_task');
  assert.equal(writes[0].args.p_weekday,0);
  assert.equal(writes[0].args.p_timezone,Intl.DateTimeFormat().resolvedOptions().timeZone);
  assert.equal(writes[0].args.p_due_at,first);
  assert.equal($('#work-new-due').required,false);
  assert.equal($('#work-tab-team').getAttribute('aria-selected'),'true');
  assert.match($('.work-repeat').textContent,/Weekly on Sunday/);
  $('.work-item button.primary').click();await settle();
  assert.equal(writes[1].args.p_task,'t1');
  assert.equal($('.work-due strong').textContent,new Date('2026-12-27T14:30').toISOString());
  window.confirm=()=>false;
  $('.stop-repeat').click();
  assert.equal(writes.length,2);
  window.confirm=()=>true;
  $('.stop-repeat').click();await settle();
  assert.equal(writes[2].args.p_task,'t2');
  assert.equal($('.work-repeat'),null);
  assert.ok($('.work-item button.primary'));
});

test('Weekly check-in is a staff reminder with an explicit due time and no member delivery',async t=>{
  const writes=[];
  const {$,window,emit}=harness(t,'work-desk',({table,rpc,args})=>{
    if(table)return {data:[]};
    writes.push({rpc,args});
    return {data:'weekly-task'};
  });
  emit('ra:dashboard-loaded');await settle();
  $('#work-check-in').click();
  assert.equal($('#work-create-form').hidden,false);
  assert.equal($('#work-check-in').hidden,true);
  assert.equal($('#work-new-title').value,'Weekly client check-in');
  assert.equal($('#work-new-type').value,'staff');
  assert.equal($('#work-new-target').value,coach);
  assert.equal($('#work-new-repeat').value,'weekly');
  assert.match($('#work-new-hint').textContent,/Team Work/);
  $('#work-save').click();
  assert.deepEqual(writes,[]);
  $('#work-new-weekday').value='2';
  $('#work-new-due').value='2035-03-12T09:00';
  $('#work-new-due').dispatchEvent(new window.Event('input'));
  assert.match($('#work-repeat-hint').textContent,/First due Tuesday/);
  $('#work-save').click();await settle();
  assert.equal(writes.length,1);
  const [{rpc,args}]=writes;
  assert.equal(rpc,'create_weekly_work_desk_task');
  assert.equal(args.p_type,'staff');
  assert.equal(args.p_recipient,coach);
  assert.equal(args.p_due_at,new Date('2035-03-13T09:00').toISOString());
  assert.equal($('#work-tab-mine').getAttribute('aria-selected'),'true');
  $('#work-create').click();
  assert.equal($('#work-new-type').value,'general');
  assert.equal($('#work-new-repeat').value,'once');
});

test('Check-in shortcut respects permissions, missing staff directory entries and unsaved work',async t=>{
  const {$,window,emit}=harness(t,'work-desk',()=>({data:[]}));
  window.RA_PORTAL.hasPermission=key=>key==='crm.view';
  emit('ra:permissions-loaded');await settle();
  assert.equal($('#work-check-in').hidden,true);
  $('#work-check-in').click();
  assert.equal($('#work-create-form').hidden,true);
  window.RA_PORTAL.hasPermission=()=>true;
  window.RA_PORTAL.staffDirectory=()=>[];
  emit('ra:permissions-loaded');await settle();
  $('#work-check-in').click();
  assert.equal($('#work-new-target').value,'');
  assert.equal($('#work-new-target').required,true);
  $('#work-new-title').value='Unsaved reminder';
  emit('ra:dashboard-loaded');await settle();
  assert.equal($('#work-check-in').hidden,true);
  $('#work-check-in').click();
  assert.equal($('#work-new-title').value,'Unsaved reminder');
  $('#work-cancel').click();
  assert.equal($('#work-check-in').hidden,false);
});

function assignmentHarness(t,query) {
  const app=harness(t,'work-desk',query);
  const dialog=app.$('#work-assign-dialog');
  dialog.showModal=()=>{dialog.open=true;};
  dialog.close=()=>{dialog.open=false;};
  return app;
}

test('Assign and Take It use a guarded task write and show actor, recipient and prior owner in Task History',async t=>{
  const task={task_id:'t1',status:'open',contact_id:contact,task_type:'follow_up',title:'Follow up',assigned_to:null};
  const members=[{user_id:coach,display_name:'Review Coach',role:'coach'},
    {user_id:'a',display_name:'Coach A',role:'coach'},{user_id:'b',display_name:'Coach B',role:'coach'}];
  const writes=[];
  const {$,window}=assignmentHarness(t,({table,rpc,args,filters})=>{
    if(table==='admin_work_desk')return {data:filters.status==='open'?[{...task}]:[
      {task_id:'t0',status:'completed',title:'Earlier task',completed_at:'2026-12-14T14:05:00Z',completed_by_name:'Review Coach'}
    ]};
    if(table==='admin_work_desk_assignments')return {data:[{title:'Follow up',assigned_at:'2026-12-14T14:30:00Z',
      previous_name:'Coach A',assigned_by_name:'Review Coach',assigned_name:'Coach B'}]};
    if(rpc==='work_desk_assignees')return {data:members};
    if(rpc==='assign_work_desk_task'){
      writes.push({...args});
      task.assigned_to=args.p_assignee;
      task.assigned_name=members.find(person=>person.user_id===task.assigned_to).display_name;
      return {data:true};
    }
    throw Error(table||rpc);
  });
  $('#work-tab-team').click();await settle();
  assert.equal($('.take').nextElementSibling,$('.assign'));
  for(const id of ['a','b']){
    $('.assign').click();await settle();
    assert.equal($('#work-assign-dialog').open,true);
    const options=Array.from($('#work-assignee').options,option=>option.value);
    assert.ok(!options.includes(coach));
    if(id==='b')assert.ok(!options.includes('a'));
    $('#work-assignee').value=id;
    $('#work-assign-save').click();await settle();
    assert.equal($('#work-assign-dialog').open,false);
    assert.ok($('.work-meta').textContent.includes('Assigned to Coach '+id.toUpperCase()));
  }
  $('.take').click();await settle();
  assert.equal($('#work-tab-mine').getAttribute('aria-selected'),'true');
  assert.equal($('.take'),null);
  assert.ok($('.assign'));
  assert.deepEqual(writes,[
    {p_task:'t1',p_assignee:'a',p_expected_assignee:null},
    {p_task:'t1',p_assignee:'b',p_expected_assignee:'a'},
    {p_task:'t1',p_assignee:coach,p_expected_assignee:'b'}
  ]);
  $('#work-tab-history').click();await settle();
  assert.equal($('.work-item'),$('.work-assignment'));
  assert.match($('.work-assignment').textContent,/Previously Coach A.*Assigned by Review Coach.*Assigned to Coach B/);
  assert.match($('#work-desk-list').textContent,/Completed by Review Coach/);
  assert.equal($('.assign'),null);
  window.RA_PORTAL.hasPermission=key=>key==='crm.view';
  $('#work-tab-team').click();await settle();
  assert.equal($('.assign'),null);
  assert.equal($('#work-create').hidden,true);
});

test('Stale assignments fail closed, client tasks cannot be reassigned, and sign-out discards delayed choices',async t=>{
  let release;
  const {$,emit}=assignmentHarness(t,({table,rpc})=>{
    if(table==='admin_work_desk')return {data:[
      {task_id:'1',task_type:'desk',status:'open',title:'Internal'},
      {task_id:'2',task_type:'desk_client',status:'open',title:'For client',contact_id:contact}
    ]};
    if(rpc==='assign_work_desk_task')return {data:false};
    if(rpc==='work_desk_assignees')return new Promise(resolve=>{release=resolve;});
    throw Error(table||rpc);
  });
  $('#work-tab-team').click();await settle();
  assert.equal($('.work-item:last-child .assign'),null);
  assert.equal($('.work-item:last-child .take'),null);
  $('.take').click();await settle();
  assert.match($('#work-status').textContent,/task has changed/);
  assert.match($('.work-meta').textContent,/Unassigned/);
  $('.assign').click();
  assert.equal($('#work-assign-save').disabled,true);
  emit('ra:staff-access-reset');
  release({data:[{user_id:'a',display_name:'Coach A',role:'coach'}]});await settle();
  assert.equal($('#work-assign-dialog').open,false);
  assert.equal($('#work-assignee').options.length,0);
  assert.equal($('#work-assign-task').textContent,'');
});

test('An unconfirmed task assignment unlocks the dialog without retrying or claiming success',async t=>{
  let timeout;
  let writes=0;
  const {$,window}=assignmentHarness(t,({table,rpc})=>{
    if(table==='admin_work_desk')return {data:[{task_id:'1',task_type:'desk',status:'open',title:'Follow up'}]};
    if(rpc==='work_desk_assignees')return {data:[{user_id:'a',display_name:'Coach A',role:'coach'}]};
    if(rpc==='assign_work_desk_task'){writes++;return new Promise(()=>{});}
    throw Error(table||rpc);
  });
  $('#work-tab-team').click();await settle();
  $('.assign').click();await settle();
  $('#work-assignee').value='a';
  const schedule=window.setTimeout;
  window.setTimeout=(callback,ms)=>ms===15000?(timeout=callback,1):schedule(callback,ms);
  $('#work-assign-save').click();
  assert.equal($('#work-assign-save').disabled,true);
  timeout();await settle();
  assert.equal(writes,1);
  assert.match($('#work-assign-status').textContent,/Could not confirm assignment/);
  assert.equal($('#work-assign-cancel').disabled,false);
  $('#work-assign-cancel').click();
  assert.equal($('#work-assign-dialog').open,false);
  assert.match($('.work-meta').textContent,/Unassigned/);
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

function detailHarness(t,query) {
  const app=assignmentHarness(t,query);
  const dialog=app.$('#work-detail-dialog');
  dialog.showModal=()=>{dialog.open=true;};
  dialog.close=()=>{dialog.open=false;};
  return {...app,dialog};
}

test('Task details edit a linked follow-up and read persisted changes and completion back from Team Work',async t=>{
  const due=new Date('2035-03-13T09:00:09.123').toISOString();
  const revised=new Date('2035-03-14T15:30').toISOString();
  const task={task_id:'follow',task_type:'general',contact_id:contact,first_name:'Rowan',title:'Call <client>',
    status:'open',assigned_to:coach,assigned_name:'Review Coach',due_at:due};
  const writes=[],opened=[];
  const {$,dialog,window}=detailHarness(t,({table,rpc,filters,args})=>{
    if(table==='admin_work_desk')return {data:filters.status===task.status?[{...task}]:[]};
    if(table==='admin_work_desk_assignments')return {data:[]};
    if(table==='follow_up_tasks')return {data:filters.id===task.task_id?{instructions:'Read <b>carefully</b>'}:null};
    if(rpc==='work_desk_assignees')return {data:[{user_id:'b',display_name:'Coach B',role:'coach'}]};
    if(rpc==='save_work_desk_task'){
      writes.push({...args});
      Object.assign(task,{assigned_to:args.p_assignee,assigned_name:'Coach B',due_at:args.p_due_at});
      if(args.p_complete)Object.assign(task,{status:'completed',completed_by_name:'Review Coach'});
      return {data:true};
    }
    throw Error(table||rpc);
  });
  window.RA_PORTAL.openContact=id=>opened.push(id);
  $('#work-tab-team').click();await settle();
  $('.work-actions button:not(.assign)').click();
  assert.deepEqual(opened,[contact]);
  assert.equal(dialog.open,false);
  $('.work-task .work-open').click();await settle();
  assert.equal(dialog.open,true);
  assert.equal($('#work-detail-title').textContent,task.title);
  assert.equal($('#work-detail-notes').textContent,'Read <b>carefully</b>');
  assert.equal($('#work-detail-notes b'),null);
  assert.equal($('#work-detail-assignee').value,coach);
  assert.equal($('#work-detail-due').value,'2035-03-13T09:00');
  $('#work-detail-contact').click();
  assert.deepEqual(opened,[contact,contact]);
  assert.equal(dialog.open,false);
  $('.work-item').click();await settle();
  $('#work-detail-assignee').value='b';
  $('#work-detail-due').value='2035-03-14T15:30';
  $('#work-detail-save').click();
  $('#work-detail-save').click();await settle();
  assert.equal(dialog.open,false);
  $('#work-refresh').click();await settle();
  $('.work-due').click();await settle();
  assert.equal($('#work-detail-assignee').value,'b');
  assert.equal($('#work-detail-due').value,'2035-03-14T15:30');
  $('#work-detail-complete').click();await settle();
  assert.equal($('.work-item'),null);
  assert.deepEqual(writes,[
    {p_task:'follow',p_assignee:'b',p_due_at:revised,p_expected_due_at:due,p_expected_assignee:coach,p_complete:false},
    {p_task:'follow',p_assignee:'b',p_due_at:revised,p_expected_due_at:revised,p_expected_assignee:'b',p_complete:true}
  ]);
  $('#work-tab-history').click();await settle();
  $('.work-open').click();await settle();
  assert.equal($('#work-detail-state').textContent,'completed');
  assert.equal($('#work-detail-save').hidden,true);
  assert.equal($('#work-detail-complete').hidden,true);
  assert.equal($('#work-detail-due').disabled,true);
});

test('Task details respect client and view-only boundaries and discard late notes after sign-out',async t=>{
  let release;
  const calls=[];
  const {$,dialog,window,emit}=detailHarness(t,({table,rpc,filters})=>{
    if(table==='admin_work_desk')return {data:[
      {task_id:'1',title:'Goal',task_type:'desk_client',contact_id:contact,status:'open'},
      {task_id:'2',title:'Reminder',task_type:'desk',status:'open'}
    ]};
    if(table==='follow_up_tasks')return filters.id==='1'?{data:{instructions:null}}:
      new Promise(resolve=>{release=resolve;});
    calls.push(rpc);
    return {data:[]};
  });
  $('#work-tab-team').click();await settle();
  $('.work-open').click();await settle();
  assert.equal($('#work-detail-assignee').disabled,true);
  assert.equal($('#work-detail-assignee').textContent,'Client');
  assert.equal($('#work-detail-due').disabled,false);
  assert.equal($('#work-detail-notes').textContent,'No notes.');
  $('#work-detail-close').click();
  window.RA_PORTAL.hasPermission=key=>key==='crm.view';
  $('.work-item:last-child').click();await settle();
  assert.equal($('#work-detail-complete').hidden,true);
  assert.equal($('#work-detail-save').hidden,true);
  assert.equal($('#work-detail-contact').disabled,true);
  emit('ra:staff-access-reset');
  release({data:{instructions:'Private text'}});await settle();
  assert.equal(dialog.open,false);
  assert.equal($('#work-detail-title').textContent,'');
  assert.equal($('#work-detail-notes').textContent,'');
  assert.equal($('#work-detail-assignee').options.length,0);
  assert.deepEqual(calls,[]);
});

test('Task details preserve an unchanged precise due time and reject stale saves without replay',async t=>{
  const due='2035-11-04T01:30:14.123456-06:00';
  const writes=[];
  const {$,dialog}=detailHarness(t,({table,rpc,args})=>{
    if(table==='admin_work_desk')return {data:[{task_id:'1',title:'Call',task_type:'desk',status:'open',due_at:due}]};
    if(table==='follow_up_tasks')return {data:{instructions:null}};
    if(rpc==='work_desk_assignees')return {data:[]};
    writes.push({...args});
    return {data:false};
  });
  $('#work-tab-team').click();await settle();
  $('.work-open').click();await settle();
  $('#work-detail-complete').click();await settle();
  assert.equal(dialog.open,false);
  assert.match($('#work-status').textContent,/task has changed/);
  assert.deepEqual(writes,[{p_task:'1',p_assignee:null,p_due_at:due,p_expected_due_at:due,p_expected_assignee:null,p_complete:true}]);
});

test('Task details recover from timeouts and clear private content if staff access changes',async t=>{
  let timeout;
  let writes=0;
  const {$,window,dialog,emit}=detailHarness(t,({table,rpc})=>{
    if(table==='admin_work_desk')return {data:[{task_id:'1',title:'Call',task_type:'desk',status:'open'}]};
    if(table==='follow_up_tasks')return {data:{instructions:'Private notes'}};
    if(rpc==='work_desk_assignees')return {error:{message:'Unavailable'}};
    if(rpc==='save_work_desk_task'){writes++;return new Promise(()=>{});}
    throw Error(table||rpc);
  });
  $('#work-tab-team').click();await settle();
  $('.work-open').click();await settle();
  assert.match($('#work-detail-status').textContent,/Could not load team members/);
  assert.equal($('#work-detail-assignee').disabled,true);
  const schedule=window.setTimeout;
  window.setTimeout=(callback,ms)=>ms===15000?(timeout=callback,1):schedule(callback,ms);
  $('#work-detail-due').value='2035-03-14T15:30';
  $('#work-detail-save').click();
  dialog.dispatchEvent(new window.Event('cancel'));
  assert.equal(dialog.open,true);
  timeout();await settle();
  assert.equal(writes,1);
  assert.match($('#work-detail-status').textContent,/Could not confirm/);
  assert.equal($('#work-detail-close').disabled,false);
  assert.equal($('#work-detail-assignee').disabled,true);
  window.RA_PORTAL.hasPermission=()=>false;
  emit('ra:permissions-loaded');
  assert.equal(dialog.open,false);
  assert.equal($('#work-detail-notes').textContent,'');
  assert.equal($('#work-desk-list').textContent,'');
});

test('Team Work combines staff and advocate assignments with existing filters and scoped counts',async t=>{
  const rows=[
    {assigned_to:coach,assigned_name:'Review Coach',title:'Coach call'},
    {assigned_to:'advocate',assigned_name:'Jordan',title:'Advocate call',work_category:'Calls'},
    {assigned_to:'advocate',assigned_name:'Jordan',title:'Advocate email',work_category:'Email'},
    {title:'General work'},
    {task_type:'desk_client',title:'Client work'}
  ].map((row,i)=>({task_id:String(i),status:'open',task_type:'desk',...row}));
  const {$,window,emit}=harness(t,'work-desk',()=>({data:rows}));
  const filter=$('#work-person-filter');
  const list=$('#work-desk-list');
  const choose=(select,value)=>{select.value=value;select.dispatchEvent(new window.Event('change'));};
  $('#work-tab-team').click();await settle();
  assert.equal(filter.closest('label').hidden,false);
  choose(filter,'advocate');
  assert.match(list.textContent,/Advocate call/);
  assert.match(list.textContent,/Advocate email/);
  assert.doesNotMatch(list.textContent,/Coach call|General work/);
  assert.equal($('#work-desk-stats strong').textContent,'2');
  choose($('#work-category-filter'),'Email');
  assert.doesNotMatch(list.textContent,/Advocate call/);
  assert.match(list.textContent,/Advocate email/);
  choose($('#work-category-filter'),'');
  choose(filter,'unassigned');
  assert.match(list.textContent,/General work/);
  assert.doesNotMatch(list.textContent,/Client work|Advocate/);
  $('#work-tab-mine').click();await settle();
  assert.equal(filter.closest('label').hidden,true);
  assert.match(list.textContent,/Coach call/);
  assert.doesNotMatch(list.textContent,/General work|Advocate/);
  emit('ra:staff-access-reset');
  assert.equal(filter.options.length,0);
});

test('Contact editor writes changed fields only, checks the row version and refreshes the open record',async t=>{
  const writes=[],reopened=[];
  const {$,window,emit}=harness(t,'contact-details',query=>{
    writes.push(query);
    return {data:contact};
  });
  window.RA_PORTAL.openContact=async id=>reopened.push(id);
  $('#contact-content').classList.remove('hidden');
  emit('ra:contact-opened',{contactId:contact,contact:{id:contact,updated_at:'v1',first_name:'Rowan',city:'Old town'}});
  $('#contact-edit').click();
  const form=$('#contact-details-form');
  assert.equal(form.elements.first_name.value,'Rowan');
  form.elements.city.value=' New town ';
  form.elements.email.value='rowan@example.invalid';
  form.requestSubmit();await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(writes)),[{rpc:'edit_contact_details',args:{p_contact:contact,p_version:'v1',
    p_changes:{city:'New town',email:'rowan@example.invalid'}}}]);
  assert.deepEqual(reopened,[contact]);
  assert.match($('#contact-details-status').textContent,/saved/);
});

test('Contact editor handles SMS opt-in, stale saves, cancellation and lost permissions',async t=>{
  const calls=[];
  const {$,window,emit}=harness(t,'contact-details',query=>{
    calls.push(query.rpc);
    return query.args.p_changes.phone?{error:{message:'sms_permission_review'}}:{data:null};
  });
  $('#contact-content').classList.remove('hidden');
  emit('ra:contact-opened',{contactId:contact,contact:{id:contact,updated_at:'v1',first_name:'Rowan',phone:'5550100'}});
  $('#contact-edit').click();
  const form=$('#contact-details-form');
  form.elements.phone.value='5550111';
  form.requestSubmit();await settle();
  assert.match($('#contact-details-status').textContent,/SMS permission/);
  assert.deepEqual(calls,['edit_contact_details']);
  $('#contact-edit-cancel').click();
  $('#contact-edit').click();
  assert.equal(form.elements.phone.value,'5550100');
  form.elements.first_name.value='Rob';
  form.requestSubmit();await settle();
  assert.match($('#contact-details-status').textContent,/record changed/);
  window.RA_PORTAL.hasPermission=()=>false;
  emit('ra:permissions-loaded');
  assert.ok(form.classList.contains('hidden'));
  assert.ok($('#contact-edit').classList.contains('hidden'));
  form.requestSubmit();await settle();
  assert.deepEqual(calls,['edit_contact_details','edit_contact_details']);
});

test('Province edits send state and distinguish a missing editor RPC from invalid input',async t=>{
  const calls=[];
  const {$,emit}=harness(t,'contact-details',query=>{
    calls.push(query);
    return {error:{code:'PGRST202'}};
  });
  $('#contact-content').classList.remove('hidden');
  emit('ra:contact-opened',{contactId:contact,contact:{id:contact,updated_at:'v1',first_name:'Rowan',country:'CA'}});
  $('#contact-edit').click();
  const form=$('#contact-details-form');
  form.requestSubmit();await settle();
  assert.equal(calls.length,0);
  $('#contact-edit').click();
  form.elements.state.value=' Ontario ';
  form.requestSubmit();await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(calls)),[{rpc:'edit_contact_details',args:{
    p_contact:contact,p_version:'v1',p_changes:{state:'Ontario'}
  }}]);
  assert.match($('#contact-details-status').textContent,/Contact editing is unavailable/);
  assert.equal(form.elements.state.disabled,false);
  assert.equal(form.elements.state.value,' Ontario ');
});
