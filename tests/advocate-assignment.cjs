"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {JSDOM}=require("jsdom");
const html=readFileSync("portal/index.html","utf8");
const script=readFileSync("portal/portal-referrals.js","utf8");
const source=new JSDOM(html).window.document;
const markup=["referral-admin-panel","referral-program-modal"].map(id=>source.getElementById(id).outerHTML).join("");
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const read="staff_list_assignable_affiliate_leads";
const write="staff_assign_existing_affiliate_contact";
const stepUp={error:{code:"42501",hint:"office_assignment_mfa_required"}};
const person={contact_id:"lead-a",first_name:"Jordan",last_name:"Lee",email:"jordan@example.invalid",
  created_at:"2027-01-01T18:30:00Z",lifecycle_stage:"assessment_lead",referral_source:"Sales Rep",sales_rep_name:"Sample Sales",evidence:[]};
const advocates=[{user_id:"user-x",display_name:"Alex One",referral_code:"RVA-0000000001"},
  {user_id:"user-y",display_name:"Taylor Two",referral_code:"RVA-0000000002"}];
const page=(items=[person],next_cursor=null)=>({data:{items,advocates,next_cursor}});
const receipt={data:{contact_id:"lead-a",affiliate_user_id:"user-y",advocate_name:"Taylor Two",
  assigned_by:"admin",assigned_by_name:"Pat Manager",assigned_at:"2027-01-01T18:30:00Z"}};

function setup(t,{role="admin",denied="",workspace="people",answer=()=>page(),history=()=>[],metrics=()=>({})}={}){
  const {window:w}=new JSDOM(markup,{runScripts:"outside-only"});
  t.after(()=>w.close());
  const doc=w.document;
  doc.body.dataset.raWorkspace=workspace;
  const get=s=>doc.querySelector(s);
  const dialog=get("#advocate-assignment-dialog");
  dialog.showModal=()=>{dialog.setAttribute("open","");dialog.open=true;};
  dialog.close=()=>{dialog.removeAttribute("open");dialog.open=false;};
  const calls=[];
  const state={role,denied,session:"admin"};
  w.RA_PORTAL={
    hasPermission:key=>key!==state.denied,
    currentStaffRole:()=>state.role,
    captureStaffSession:()=>state.session,
    createAuthenticatedTaskGuard:()=>{
      let epoch=0;
      return {begin:()=>({epoch:++epoch,session:state.session}),cancel:()=>epoch++,
        current:task=>task.epoch===epoch&&state.session===task.session};
    },
    titleCase:value=>value.replaceAll("_"," ").replace(/\b\w/g,c=>c.toUpperCase()),
    authClient:{
      from:table=>({select:()=>({order:()=>({data:table==="admin_referral_pipeline"?history():[]}),maybeSingle:()=>({data:metrics()})})}),
      rpc:async(name,args)=>{
        calls.push({name,args:{...args}});
        return answer(name,args,calls.length);
      }
    }
  };
  w.eval(script);
  function event(type,detail){doc.dispatchEvent(new w.CustomEvent(type,{detail}));}
  function choose(){
    const select=get("[data-advocate-select]");
    select.value="user-y";
    select.dispatchEvent(new w.Event("change",{bubbles:true}));
    get("[data-advocate-review]").click();
  }
  return {calls,doc,get,state,dialog,event,choose,status:get("#advocate-assignment-status"),
    panel:get("#advocate-assignment"),list:get("#advocate-assignment-list")};
}

test("Referrals keeps marked people and historical evidence visible while refreshing picker and totals",async t=>{
  let marked=false;
  const ui=setup(t,{
    history:()=>[{referred_name:"Lead",referrer_name:"Referrer",status:"referred",
      referred_is_test_account:marked,referrer_is_test_account:marked}],
    metrics:()=>({active_ambassadors:marked?1:2}),
    answer:(_name,args)=>({data:{items:[{...person,is_test_account:marked,
      current_assignment:args.p_assigned?{affiliate_user_id:"user-y",advocate_name:"Taylor Two",revision:1,is_test_account:marked}:null,
      evidence:[{kind:"touch",advocate_name:"Taylor Two",is_test_account:marked}]}],
      advocates:marked?[advocates[0]]:advocates,unavailable_advocates:[],
      test_advocates:marked?[{display_name:"Taylor Two",referral_code:"RVA-0000000002"}]:[]}})
  });
  ui.event("ra:permissions-loaded");
  await tick();
  ui.choose();
  assert.equal(ui.dialog.open,true);
  marked=true;
  ui.event("ra:test-account-changed");
  assert.equal(ui.dialog.open,false);
  assert.equal(ui.list.textContent,"");
  await tick();
  const list=selector=>Array.from(ui.doc.querySelectorAll(selector));
  assert.match(ui.get("#referral-admin-metrics").textContent,/Active Referral Profiles1/);
  assert.deepEqual(list("#referral-admin-list .referral-test-badge").map(node=>node.textContent),["Test account","Test account"]);
  assert.equal(list("#advocate-assignment-list .referral-test-badge").length,2);
  assert.match(ui.get("#advocate-availability").textContent,/1 of 1 active referral profiles/);
  assert.match(ui.get("#advocate-availability details[open] li").textContent,/Taylor Two.*Test account/);
  assert.doesNotMatch(ui.get("[data-advocate-select]").textContent,/Taylor Two|RVA-0000000002/);
  ui.get("#advocate-assignment-switch").click();
  await tick();
  assert.equal(list("#advocate-assignment-list .referral-test-badge").length,3);
  assert.match(ui.get(".advocate-assignment-person").textContent,/Current advocate · Taylor Two Test account/);
  ui.get("#advocate-assignment-switch").click();
  await tick();
  marked=false;
  ui.event("ra:test-account-changed");
  await tick();
  assert.equal(list(".referral-test-badge").length,0);
  assert.match(ui.get("#referral-admin-metrics").textContent,/Active Referral Profiles2/);
  assert.match(ui.get("[data-advocate-select]").textContent,/Taylor Two/);
  assert.ok(ui.calls.every(({name})=>name===read));
});

test("People loads unowned leads only with the staff role, active session and all three permissions",async t=>{
  const ui=setup(t,{workspace:"dashboard"});
  assert.equal(ui.calls.length,0);
  ui.state.role="coach";
  ui.event("ra:workspace-changed",{workspace:"people",target:"#referral-admin-panel"});
  assert.equal(ui.panel.hidden,true);
  ui.state.role="owner";
  for(const permission of ["crm.view","crm.manage","referrals.manage"]){
    ui.state.denied=permission;
    ui.event("ra:permissions-loaded");
    assert.equal(ui.calls.length,0);
  }
  ui.state.denied="";
  ui.state.session=null;
  ui.event("ra:permissions-loaded");
  assert.equal(ui.calls.length,0);
  ui.state.session="admin";
  ui.event("ra:permissions-loaded");
  await tick();
  assert.deepEqual(ui.calls,[{name:read,args:{p_after:null,p_limit:25,p_search:"",p_assigned:false}}]);
  assert.match(ui.get("#referral-admin-metrics").textContent,/Active Referral Profiles/);
  assert.equal(ui.panel.hidden,false);
  ui.state.denied="crm.manage";
  ui.event("ra:permissions-loaded");
  assert.equal(ui.panel.hidden,true);
  assert.equal(ui.list.textContent,"");
});

test("keeps reported source separate from evidence, displays actual touch and referral details safely, never preselects",async t=>{
  const facts=[{kind:"touch",surface:"vitality-roadmap",touch_id:"touch-123",occurred_at:"2026-12-05T13:10:00Z",
      advocate_name:"<b>Recorded advocate</b>"},
    {kind:"referral",surface:"CRM",referral_code:"RVA-001",referral_status:"pending",advocate_name:"Another person"}];
  const ui=setup(t,{answer:()=>page([person,{...person,contact_id:"lead-b",evidence:facts}])});
  await tick();
  const a=ui.get('[data-contact-id="lead-a"]');
  const b=ui.get('[data-contact-id="lead-b"]');
  assert.match(a.textContent,/Source on file · Sales Rep · Sample Sales/);
  assert.match(a.textContent,/Referral · Not recorded/);
  assert.match(b.textContent,/Link visit · <b>Recorded advocate<\/b>/);
  assert.match(b.textContent,/Vitality Roadmap.*2026.*Touch ID touch-123/);
  assert.equal(b.querySelector("b"),null);
  assert.match(b.textContent,/Referral · Another person.*Referral status · Pending.*Recorded referral code RVA-001/);
  for(const item of [a,b]){
    assert.equal(item.querySelector("select").value,"");
    assert.equal(item.querySelector("select").options.length,3);
    assert.equal(item.querySelector("[data-advocate-review]").disabled,true);
  }
  assert.equal(ui.calls.length,1);
});

test("review and cancel never write. Confirmation writes once and a server receipt names staff, lead, advocate and date",async t=>{
  let save;
  const ui=setup(t,{answer:(name,args,n)=>name===write?new Promise(resolve=>{save=resolve;}):page(n===1?[person]:[])});
  await tick();
  ui.choose();
  assert.equal(ui.dialog.open,true);
  assert.match(ui.dialog.textContent,/Jordan Lee.*Taylor Two/);
  assert.match(ui.dialog.textContent,/does not change the recorded referral/);
  ui.get("[data-advocate-cancel]").click();
  assert.equal(ui.dialog.open,false);
  assert.equal(ui.calls.length,1);
  ui.choose();
  ui.get("[data-advocate-confirm]").click();
  ui.get("[data-advocate-confirm]").click();
  assert.deepEqual(ui.calls.slice(1),[{name:write,args:{p_contact_id:"lead-a",p_affiliate_user_id:"user-y"}}]);
  save(receipt);
  await tick();
  assert.equal(ui.calls.at(-1).name,read);
  assert.equal(ui.list.querySelector("[data-contact-id]"),null);
  assert.match(ui.status.textContent,/Pat Manager assigned Jordan Lee .*Taylor Two on .*2027.*\d:\d\d/);
  assert.match(ui.list.textContent,/No leads/);
});

test("a previous assignment blocks action. Paging and refresh use only the returned cursor",async t=>{
  const blocked={...person,blocked_reason:"A previous assignment needs review."};
  const ui=setup(t,{answer:(_name,args)=>args.p_after?page():page([blocked],"lead-a")});
  await tick();
  assert.match(ui.list.textContent,/previous assignment needs review/);
  assert.equal(ui.get("[data-advocate-select]"),null);
  for(const action of ["more","back","more","refresh"]){
    const button=ui.get("#advocate-assignment-"+action);
    assert.equal(button.hidden,false);
    button.click();
    await tick();
  }
  assert.deepEqual(ui.calls.map(c=>c.args.p_after),[null,"lead-a",null,"lead-a",null]);
  assert.ok(ui.calls.every(c=>c.name===read));
});

test("a closed workspace or expired staff session cannot render late leads or a saved receipt",async t=>{
  let finish;
  const ui=setup(t,{answer:(_name,_args,n)=>n===2?page():new Promise(resolve=>{finish=resolve;})});
  ui.event("ra:workspace-changed",{workspace:"dashboard"});
  finish(page());
  await tick();
  assert.equal(ui.list.textContent,"");
  ui.event("ra:workspace-changed",{workspace:"people"});
  await tick();
  ui.choose();
  ui.get("[data-advocate-confirm]").click();
  ui.event("ra:staff-access-reset");
  ui.state.session="new-user";
  finish(receipt);
  await tick();
  assert.equal(ui.calls.length,3);
  assert.equal(ui.panel.hidden,true);
  assert.doesNotMatch(ui.panel.textContent,/Jordan Lee|Taylor Two|Pat Manager/);
});

test("permission refresh clears an open confirmation and detaches stale controls",async t=>{
  const ui=setup(t);
  await tick();
  ui.choose();
  const review=ui.get("[data-advocate-review]");
  ui.event("ra:permissions-refresh");
  assert.equal(ui.dialog.open,false);
  ui.event("ra:permissions-loaded");
  await tick();
  review.click();
  ui.get("[data-advocate-confirm]").click();
  assert.equal(ui.dialog.open,false);
  assert.ok(ui.calls.every(call=>call.name===read));
});

for(const [code,message] of [["42501",/permission/],["P0002",/no longer available/],["40001",/needs review/],
    ["22023",/no longer eligible/],["unknown",/Refresh the list/]]){
  test("assignment error "+code+" clears stale choices and never repeats the write",async t=>{
    const ui=setup(t,{answer:(name,args,n)=>name===write?{error:{code,message:"private details"}}:page(n===1?[person]:[])});
    await tick();
    ui.choose();
    ui.get("[data-advocate-confirm]").click();
    await tick();
    assert.match(ui.status.textContent,message);
    assert.doesNotMatch(ui.status.textContent,/private details/);
    assert.equal(ui.list.querySelector("select"),null);
    assert.equal(ui.calls.filter(c=>c.name===write).length,1);
  });
}

test("token renewal waits for refreshed permissions and reloads once with intact access",async t=>{
  const ui=setup(t);
  await tick();
  ui.choose();
  ui.event("ra:staff-access-refreshing");
  assert.equal(ui.dialog.open,false);
  assert.equal(ui.list.textContent,"");
  ui.event("ra:staff-access-refreshed");
  ui.event("ra:permissions-refresh");
  ui.event("ra:workspace-changed",{workspace:"people"});
  await tick();
  assert.equal(ui.calls.length,1);
  ui.event("ra:permissions-loaded");
  await tick();
  assert.equal(ui.calls.length,2);
  assert.match(ui.list.textContent,/Jordan Lee/);
  assert.ok(ui.calls.every(call=>call.name===read));
});

test("a new staff identity cannot confirm a previous staff member's selection",async t=>{
  const ui=setup(t);
  await tick();
  ui.choose();
  ui.state.session="new-user";
  ui.get("[data-advocate-confirm]").click();
  assert.equal(ui.dialog.open,false);
  assert.equal(ui.panel.hidden,true);
  assert.ok(ui.calls.every(call=>call.name===read));
});

test("an actual denial offers no verification or assignment",async t=>{
  const ui=setup(t,{answer:()=>({error:{code:"42501"}})});
  await tick();
  assert.match(ui.status.textContent,/do not have permission/);
  assert.equal(ui.get("#advocate-verify").hidden,true);
  assert.equal(ui.get("#advocate-search").hidden,true);
  assert.equal(ui.list.textContent,"");
});

test("verification during a save reloads the search and requires a new choice and confirmation",async t=>{
  const ui=setup(t,{answer:name=>name===write?stepUp:page()});
  await tick();
  const form=ui.get("#advocate-search");
  form.querySelector("input").value="  Jordan Lee ";
  form.querySelector("[type=submit]").click();
  await tick();
  ui.choose();
  ui.get("[data-advocate-confirm]").click();
  await tick();
  assert.equal(ui.list.textContent,"");
  assert.equal(ui.dialog.open,false);
  assert.equal(ui.get("#advocate-verify").hidden,false);
  ui.doc.defaultView.RA_MFA={controller:()=>({
    inspect:async()=>({phase:"existing",verified:[{label:"App",index:0}]}),
    verify:async()=>({verified:true,assurance:"aal2"}),cancel(){}
  })};
  ui.get("#advocate-verify").click();
  await tick();
  ui.get("#advocate-verification input").value="123456";
  ui.get("#advocate-verification [type=submit]").click();
  await tick();
  assert.deepEqual(ui.calls.map(c=>c.name),[read,read,write,read]);
  assert.equal(ui.calls.at(-1).args.p_search,"Jordan Lee");
  assert.equal(ui.get("[data-advocate-select]").value,"");
  assert.equal(ui.get("[data-advocate-review]").disabled,true);
  form.querySelector("[type=button]").click();
  assert.deepEqual(ui.calls.at(-1),{name:read,args:{p_after:null,p_limit:25,p_search:"",p_assigned:false}});
});

test("cancel and a session change clear the code and ignore late verification",async t=>{
  const ui=setup(t,{answer:()=>stepUp});
  await tick();
  let finish;
  ui.doc.defaultView.RA_MFA={controller:()=>({
    inspect:async()=>({phase:"existing",verified:[{label:"App",index:0}]}),
    verify:()=>new Promise(resolve=>{finish=resolve;}),cancel(){}
  })};
  const input=ui.get("#advocate-verification input");
  for(const action of ["button","submit"]){
    ui.get("#advocate-verify").click();
    await tick();
    input.value="123456";
    ui.get("#advocate-verification [type="+action+"]").click();
    assert.equal(input.value,"");
  }
  ui.event("ra:staff-access-reset");
  ui.state.session="someone-else";
  finish({verified:true,assurance:"aal2"});
  await tick();
  assert.equal(ui.calls.length,1);
  assert.equal(ui.panel.hidden,true);
  assert.equal(ui.get("#advocate-verification").hidden,true);
});

test("unavailable profiles have no usable ID, display reasons and clear on session reset",async t=>{
  const unavailable=["no_account","no_membership","pending","suspended","revoked","mismatch","access_incomplete"].map(
    (reason,i)=>({display_name:"<b>Profile</b> "+i,referral_code:"RVA-"+i,reason}));
  const ui=setup(t,{answer:()=>({data:{items:[person],advocates:[],unavailable_advocates:unavailable,next_cursor:null}})});
  await tick();
  const box=ui.get("#advocate-availability");
  assert.match(box.textContent,/0 of 7 active referral profiles can receive leads/);
  assert.equal(box.querySelector("b"),null);
  const select=ui.get("[data-advocate-select]");
  assert.deepEqual([...select.options].slice(1).map(o=>o.text.split(" · ").at(-1)),[
    "No linked account","No Office membership","Office access pending","Office access suspended",
    "Office access revoked","Account links need review","Office access incomplete"
  ]);
  assert.ok([...select.options].slice(1).every(o=>o.disabled&&!o.value));
  select.selectedIndex=1;
  select.dispatchEvent(new ui.doc.defaultView.Event("change"));
  assert.equal(ui.get("[data-advocate-review]").disabled,true);
  assert.ok(ui.calls.every(c=>c.name===read));
  ui.event("ra:staff-access-reset");
  assert.equal(box.textContent,"");
  assert.equal(ui.list.textContent,"");
});

test("manual_referral records how the lead was added without implying any verified evidence",async t=>{
  const manual={...person,first_source:"manual_referral",referral_source:null,sales_rep_name:null};
  const ui=setup(t,{answer:()=>page([manual])});
  await tick();
  const evidence=ui.get(".advocate-assignment-evidence");
  assert.deepEqual([...evidence.children].map(node=>node.textContent),[
    "How added · Manual Referral","Source on file · Not recorded","Referral · Not recorded"
  ]);
  assert.equal(ui.get("[data-advocate-select]").value,"");
  assert.equal(ui.calls.length,1);
});

const historyRead="staff_get_affiliate_assignment_history";
const historyButton="[data-advocate-history]";
const historyPanel=".advocate-assignment-history";
const assignedLead={...person,current_assignment:{...receipt.data,revision:"2",affiliate_user_id:"user-x",advocate_name:"Alex One"}};
const records=[
  {action:"affiliate_lead_reassigned",assigned_by_name:"Pat Manager",previous_advocate_name:"Taylor Original",
    advocate_name:"Alex One",assigned_at:"2027-01-01T18:30:09.123456+00:00"},
  {action:"affiliate_lead_assigned",assigned_by_name:"<b>Casey</b>",previous_advocate_name:null,
    advocate_name:"Taylor Original",assigned_at:"2027-01-01T18:30:03Z"}
];

async function staffAssignments(t,answer,items=[assignedLead]){
  const ui=setup(t,{answer:(name,args)=>name===read?page(args.p_assigned?items:[person]):answer(args)});
  await tick();
  assert.equal(ui.get(historyButton),null);
  ui.get("#advocate-assignment-switch").click();
  await tick();
  assert.deepEqual(ui.calls.map(c=>c.name),[read,read]);
  return ui;
}

test("only expanding a staff assignment reads its recorded receipts, even without an eligible replacement",async t=>{
  const ui=await staffAssignments(t,()=>({data:records}),[{...assignedLead,blocked_reason:"Review required."}]);
  const button=ui.get(historyButton),box=ui.get(historyPanel);
  assert.equal(ui.get("[data-advocate-select]"),null);
  assert.equal(button.textContent,"Assignment history");
  assert.equal(button.getAttribute("aria-controls"),box.id);
  assert.equal(button.getAttribute("aria-expanded"),"false");
  assert.equal(box.hidden,true);
  button.click();
  await tick();
  assert.deepEqual(ui.calls.slice(2),[{name:historyRead,args:{p_contact_id:"lead-a"}}]);
  assert.equal(button.getAttribute("aria-expanded"),"true");
  assert.equal(box.hidden,false);
  assert.equal(box.querySelector("b"),null);
  const rows=[...box.querySelectorAll("li")];
  assert.deepEqual(rows.map(row=>[...row.querySelectorAll("dd")].slice(0,3).map(cell=>cell.textContent)),[
    ["Pat Manager","Taylor Original","Alex One"],["<b>Casey</b>","Unassigned","Taylor Original"]
  ]);
  assert.deepEqual(rows.map(row=>row.querySelector("time").dateTime),records.map(r=>r.assigned_at));
  assert.match(rows[0].querySelector("time").textContent,/2027.*\d:\d\d:09.*[A-Z]/);
  button.click();
  assert.equal(box.hidden,true);
  assert.equal(box.textContent,"");
  assert.equal(ui.calls.length,3);
});

test("independent history requests share no receipts and rapid toggles do not duplicate a pending read",async t=>{
  const pending=new Map();
  const ui=await staffAssignments(t,args=>new Promise(resolve=>pending.set(args.p_contact_id,resolve)),
    [assignedLead,{...assignedLead,contact_id:"lead-b",first_name:"Sam"}]);
  const [a,b]=ui.list.querySelectorAll(historyButton);
  const [first,second]=ui.list.querySelectorAll(historyPanel);
  assert.notEqual(first.id,second.id);
  a.click();
  b.click();
  a.click();
  b.click();
  b.click();
  assert.deepEqual(ui.calls.slice(2).map(c=>c.args),[{p_contact_id:"lead-a"},{p_contact_id:"lead-b"}]);
  pending.get("lead-b")({data:[{action:"affiliate_lead_reassigned",assigned_by_name:" ",assigned_at:"invalid"}]});
  pending.get("lead-a")({data:records});
  await tick();
  assert.equal(first.textContent,"");
  assert.deepEqual([...second.querySelectorAll("dd")].map(dd=>dd.textContent),Array(4).fill("Not recorded"));
  assert.equal(second.querySelector("time"),null);
  ui.choose();
  assert.equal(ui.dialog.open,true);
  assert.equal(ui.calls.length,4);
});

test("history failures remain local, suppress private errors and allow a fresh read",async t=>{
  const replies=[{error:{message:"private details"}},{data:{}},{data:[...records,{action:"unrelated"}]},{data:[]}];
  const ui=await staffAssignments(t,()=>replies.shift());
  for(let attempt=0;attempt<4;attempt++){
    ui.get(historyButton).click();
    await tick();
    const box=ui.get(historyPanel);
    assert.match(box.textContent,attempt===3?/No assignment history/:/Could not load/);
    assert.doesNotMatch(box.textContent,/private details|Taylor Original/);
    assert.equal(ui.get("[data-advocate-select]").value,"");
    ui.get(historyButton).click();
  }
  assert.equal(ui.calls.length,6);
  assert.ok(ui.calls.slice(2).every(c=>c.name===historyRead));
});

test("old history responses and detached controls cannot repaint the same lead after refresh or reset",async t=>{
  let finish;
  const ui=await staffAssignments(t,()=>new Promise(resolve=>{finish=resolve;}));
  for(const response of [{data:records},stepUp]){
    const old=ui.get(historyButton);
    old.click();
    ui.get("#advocate-assignment-refresh").click();
    await tick();
    old.click();
    finish(response);
    await tick();
    assert.equal(ui.get(historyPanel).textContent,"");
    assert.equal(ui.get("#advocate-verify").hidden,true);
  }
  ui.get(historyButton).click();
  ui.event("ra:staff-access-reset");
  finish({data:records});
  await tick();
  assert.equal(ui.list.textContent,"");
  assert.equal(ui.calls.filter(c=>c.name===historyRead).length,3);
});

test("history rechecks the staff identity and permissions before and after a request",async t=>{
  const stale=await staffAssignments(t,()=>({data:records}));
  stale.state.session="another-staff-member";
  stale.get(historyButton).click();
  assert.equal(stale.calls.length,2);
  assert.equal(stale.list.textContent,"");
  let finish;
  const ui=await staffAssignments(t,()=>new Promise(resolve=>{finish=resolve;}));
  ui.get(historyButton).click();
  ui.state.denied="crm.view";
  finish({data:records});
  await tick();
  assert.equal(ui.list.textContent,"");
  assert.equal(ui.panel.hidden,true);
});

test("history access loss clears the lead and prompts for verification only on the existing MFA hint",async t=>{
  for(const response of [stepUp,{error:{code:"42501",message:"private details"}}]){
    const ui=await staffAssignments(t,()=>response);
    ui.get(historyButton).click();
    ui.choose();
    await tick();
    assert.equal(ui.dialog.open,false);
    assert.equal(ui.list.textContent,"");
    assert.equal(ui.get("#advocate-verify").hidden,response!==stepUp);
    assert.match(ui.status.textContent,response===stepUp?/Verify your identity/:/do not have permission/);
    assert.deepEqual(ui.calls.map(c=>c.name),[read,read,historyRead]);
  }
});

test("a lead that left staff assignments is removed without retrying the history or writing a change",async t=>{
  const items=[assignedLead];
  const ui=await staffAssignments(t,()=>{
    items.length=0;
    return {error:{code:"P0002"}};
  },items);
  ui.get(historyButton).click();
  await tick();
  assert.match(ui.status.textContent,/assignment is no longer available/);
  assert.equal(ui.get("[data-contact-id]"),null);
  assert.equal(ui.calls.at(-1).args.p_assigned,true);
  assert.deepEqual(ui.calls.map(c=>c.name),[read,read,historyRead,read]);
});
