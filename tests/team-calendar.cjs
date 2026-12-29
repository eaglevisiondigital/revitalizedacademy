const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {JSDOM}=require("jsdom");

const read=file=>fs.readFileSync(path.join(__dirname,"../portal",file),"utf8");
const markup=read("index.html"), source=read("portal-team-calendar.js");
const settle=()=>new Promise(resolve=>setImmediate(resolve));

async function fixture(t,{readOnly=false,appointments=[]}={}){
  const dom=new JSDOM(markup,{runScripts:"outside-only"});
  t.after(()=>dom.window.close());
  const win=dom.window, document=win.document;
  const el=id=>document.getElementById(id);
  const change=(id,value)=>{
    el(id).value=value;
    el(id).dispatchEvent(new win.Event("change"));
  };
  win.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  win.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new win.Event("close"));};
  let actor="staff-a";
  const directory=[
    {user_id:"staff-a",role:"owner",display_name:"Owner A"},
    {user_id:"staff-b",role:"coach",display_name:"Coach B"}
  ];
  const links=[
    {id:"mine",user_id:"staff-a",label:"Mine",scope:"coach",location_url:"https://zoom.us/my/owner"},
    {id:"other",user_id:"staff-b",label:"Other",scope:"coach",location_url:"https://zoom.us/my/coach"},
    {id:"group",user_id:"staff-a",label:"Class",scope:"group",location_url:"https://zoom.us/j/0000"}
  ];
  const bookings=[], checks=[];
  const authClient={
    from(table){
      const query={then(done){done({data:table==="staff_zoom_links"?links:table==="admin_team_calendar"?appointments:[]});}};
      for(const method of ["select","eq","order","gte","lt"])query[method]=()=>query;
      return query;
    },
    rpc(name,args){
      if(name==="check_schedule_capacity")return new Promise(done=>checks.push({args,done}));
      assert.equal(name,"schedule_calendar_appointment");
      return new Promise(done=>bookings.push({args,done}));
    }
  };
  win.RA_PORTAL={
    authClient,currentUserId:()=>actor,staffDirectory:()=>directory,loadDashboard:()=>{},
    hasPermission:key=>!readOnly||key.endsWith(".view"),
    captureStaffSession:()=>actor?{userId:actor}:null,
    isStaffSessionCurrent:token=>token?.userId===actor,
    createAuthenticatedTaskGuard(){
      let n=0;
      return {begin:()=>actor?++n:null,current:task=>actor&&task===n,cancel:()=>n++};
    },
    showStatus:(target,message)=>{target.textContent=message;},
    formatDate:date=>date,titleCase:value=>value
  };
  win.eval(source);
  document.dispatchEvent(new win.Event("ra:permissions-loaded"));
  await settle();
  return {el,change,win,bookings,checks,
    async click(id){el(id).click();await settle();},
    signOut(){actor=null;document.dispatchEvent(new win.Event("ra:staff-access-reset"));},
    submit(){el("calendar-booking-form").dispatchEvent(new win.Event("submit",{cancelable:true}));}
  };
}

test("calendar name opens the client directly and Details opens the right appointment",async t=>{
  const first={item_type:"journey_appointment",item_id:"first",contact_id:"person",person_name:"Sam Example",status:"scheduled",
    scheduled_start:"2026-12-15T18:00:00Z",appointment_type:"consultation",staff_name:"Coach A",location_url:"https://example.invalid/meet"};
  const second={...first,contact_id:"other-person",item_type:"coaching_session",item_id:"second",scheduled_start:"2026-12-15T20:00:00Z",
    appointment_type:"coaching_session",staff_name:"Coach B",location_url:"javascript:alert(1)"};
  for(const readOnly of [false,true]){
    const appointments=[first,second];
    const {win,el,signOut,bookings,click}=await fixture(t,{readOnly,appointments});
    const actions=[];
    win.RA_PORTAL.openContact=id=>actions.push(id);
    win.prompt=()=>{actions.push("status");return null;};
    const cards=()=>el("team-calendar-list").querySelectorAll(".team-calendar-item");
    const details=()=>win.document.querySelector("dialog[open]");
    cards()[0].querySelector(".team-calendar-actions button").click();
    if(!readOnly)cards()[0].querySelector(".team-calendar-actions button.primary").click();
    assert.deepEqual(actions,readOnly?["person"]:["person","status"]);
    assert.equal(details(),null);
    cards()[0].querySelector(".team-calendar-time").click();
    assert.ok(details());
    assert.match(details().textContent,/Sam Example/);
    assert.match(details().textContent,/Coach A/);
    assert.equal(details().querySelector("a").href,first.location_url);
    assert.equal(!!details().querySelector(".team-calendar-actions button.primary"),!readOnly);
    details().close();
    assert.equal(win.document.activeElement,cards()[0].querySelector('[aria-haspopup="dialog"]'));
    cards()[1].querySelector(".team-calendar-person button").click();
    assert.equal(actions.at(-1),second.contact_id);
    assert.equal(details(),null);
    cards()[1].querySelector('[aria-haspopup="dialog"]').click();
    assert.match(details().textContent,/Coach B/);
    assert.doesNotMatch(details().textContent,/Coach A/);
    assert.equal(details().querySelector("a"),null);
    assert.equal(el("calendar-booking").open,false);
    assert.equal(bookings.length,0);
    appointments.reverse();
    await click("calendar-refresh");
    assert.match(details().textContent,/Coach B/);
    if(!readOnly){
      const writes=[];
      win.prompt=()=>"";
      win.RA_PORTAL.authClient.rpc=async(name,args)=>{writes.push({name,args});return {};};
      details().querySelector("button.primary").click();
      await settle();
      assert.equal(writes.length,1);
      assert.equal(writes[0].name,"update_team_calendar_item");
      assert.equal(writes[0].args.p_item_type,second.item_type);
      assert.equal(writes[0].args.p_item_id,second.item_id);
    }
    signOut();
    assert.equal(details(),null);
    assert.doesNotMatch(el("team-calendar-panel").textContent,/Sam Example/);
  }
});

test("calendar renders local day, Monday week, leap month, and editable click times",async t=>{
  const {el,change,click}=await fixture(t);
  change("calendar-date","2028-02-29");
  await settle();
  const slots=()=>Array.from(el("calendar-grid").querySelectorAll("button"));
  assert.equal(slots().length,14);
  assert.equal(slots()[3].dataset.start,"2028-02-29T10:00");
  await click("calendar-view-week");
  assert.equal(slots().length,98);
  assert.equal(slots()[0].dataset.start,"2028-02-28T07:00");
  assert.equal(slots()[6].dataset.start,"2028-03-05T07:00");
  await click("calendar-view-month");
  assert.equal(slots().length,29);
  slots().at(-1).click();
  assert.equal(el("calendar-start").value,"2028-02-29T09:00");
  change("calendar-start","2028-02-29T23:30");
  assert.equal(el("calendar-end").value,"2028-03-01T00:30");
});

test("saved links match the chosen coach, group and custom choices clear on reassignment",async t=>{
  const {el,change,click,win}=await fixture(t);
  await click("calendar-create");
  const chooser=el("calendar-link-choice"), selected=()=>Array.from(chooser.options,o=>o.value);
  assert.deepEqual(selected(),["","mine","group","custom"]);
  change("calendar-link-choice","mine");
  assert.equal(win.RA_PORTAL.scheduling.location("calendar"),"https://zoom.us/my/owner");
  change("calendar-staff","staff-b");
  assert.deepEqual(selected(),["","other","group","custom"]);
  assert.equal(win.RA_PORTAL.scheduling.location("calendar"),null);
  change("calendar-link-choice","group");
  assert.equal(win.RA_PORTAL.scheduling.location("calendar"),"https://zoom.us/j/0000");
  change("calendar-link-choice","custom");
  assert.equal(el("calendar-link").required,true);
  el("calendar-link").value="javascript:alert(1)";
  assert.throws(()=>win.RA_PORTAL.scheduling.location("calendar"),/HTTPS/);
  el("calendar-link").value="https://meet.example.invalid/lesson";
  assert.equal(win.RA_PORTAL.scheduling.location("calendar"),"https://meet.example.invalid/lesson");
});

test("capacity ignores stale responses and a rejected save leaves the draft open with no extra insert",async t=>{
  const {el,click,change,checks,bookings,submit,signOut}=await fixture(t);
  await click("calendar-create");
  change("calendar-person-mode","lead");
  change("calendar-staff","staff-b");
  el("calendar-first").value="Jamie";
  el("calendar-last").value="Test";
  el("calendar-email").value="jamie@example.invalid";
  const counts={clients:1,max_clients:1,day:1,max_day:1,week:1,max_week:1,zone:"UTC",reasons:["Client limit reached"]};
  checks.at(-1).done({data:counts});
  checks[0].done({data:{...counts,reasons:[]}});
  await settle();
  assert.match(el("calendar-capacity").textContent,/Over capacity/);
  submit();submit();
  assert.equal(bookings.length,1);
  assert.equal(bookings[0].args.p_staff_id,"staff-b");
  assert.equal(bookings[0].args.p_email,"jamie@example.invalid");
  assert.equal(bookings[0].args.p_contact_id,null);
  bookings[0].done({error:{code:"P0001",message:"Over capacity. Client limit reached."}});
  await settle();
  assert.match(el("calendar-booking-status").textContent,/Over capacity/);
  assert.equal(el("calendar-booking").open,true);
  assert.equal(el("calendar-email").value,"jamie@example.invalid");
  signOut();
  checks.at(-1).done({data:counts});
  await settle();
  assert.equal(el("calendar-booking").open,false);
  assert.equal(el("calendar-email").value,"");
  assert.equal(el("calendar-capacity").textContent,"");
  assert.equal(el("calendar-link-choice").options.length,0);
});

test("read-only staff cannot launch the editor or manage saved meetings",async t=>{
  const {el,click,checks}=await fixture(t,{readOnly:true});
  assert.equal(el("calendar-grid").querySelector("button").disabled,true);
  assert.ok(el("calendar-zoom-settings").classList.contains("hidden"));
  await click("calendar-create");
  assert.equal(el("calendar-booking").open,false);
  assert.equal(checks.length,0);
});

test("edit keeps the client, link, duration and booking ID and never schedules a duplicate",async t=>{
  const row={item_type:"coaching_session",item_id:"session",contact_id:"person",person_name:"Sam Example",
    status:"scheduled",scheduled_start:"2034-08-01T10:00:00Z",scheduled_end:"2034-08-01T10:30:00Z",
    staff_user_id:"staff-a",appointment_type:"coaching_session",staff_name:"Coach A",
    format:"Phone",location_url:"https://example.invalid/meet",updated_at:"2026-12-10T10:00:00Z"};
  const {win,el,change,submit,click}=await fixture(t,{appointments:[row]});
  const writes=[],capacity=[];
  win.RA_PORTAL.authClient.rpc=async(name,args)=>{
    if(name==="check_schedule_capacity"){capacity.push(args);return {data:{}};}
    writes.push({name,args});
    return writes.length===1?{error:{code:"PT409",message:"Refresh first"}}:{data:row.item_id};
  };
  const edit=Array.from(el("team-calendar-list").querySelectorAll("button")).find(b=>b.textContent==="Edit or reschedule");
  edit.click();await settle();
  assert.equal(el("calendar-contact").value,"person");
  assert.equal(el("calendar-contact").disabled,true);
  assert.equal(el("calendar-staff").disabled,true);
  assert.equal(el("calendar-link").value,row.location_url);
  change("calendar-start","2034-08-02T17:30");
  assert.equal(el("calendar-end").value,"2034-08-02T18:00");
  assert.equal(capacity.at(-1).p_exclude_id,row.item_id);
  change("calendar-format","In person");
  submit();await settle();
  assert.equal(el("calendar-booking").open,true);
  assert.match(el("calendar-booking-status").textContent,/Refresh first/);
  submit();await settle();
  assert.equal(writes.length,2);
  assert.ok(writes.every(w=>w.name==="edit_calendar_appointment"&&w.args.p_id==="session"&&w.args.p_version===row.updated_at));
  assert.equal(writes[0].args.p_format,"In person");
  assert.equal(el("calendar-booking").open,false);
  await click("calendar-create");
  assert.equal(el("calendar-contact").disabled,false);
  assert.equal(el("calendar-staff").disabled,false);
  assert.equal(capacity.at(-1).p_exclude_id,null);
});

test("share and remove an exact staff pair, show the delegated team as plain text, clear on sign-out",async t=>{
  const {win,el,change,signOut}=await fixture(t);
  const grants=[],writes=[];
  win.confirm=()=>true;
  win.RA_PORTAL.authClient.rpc=async(name,args)=>{
    if(name==="shared_coach_teams")return {data:{manager:true,grants,teams:[
      {coach:"Coach B",roster:["<b>Member</b>"],appointments:[{name:"Example member",start:"10:00",type:"consultation"}]}
    ]}};
    assert.equal(name,"set_coach_team_share");
    writes.push(args);
    if(args.p_enabled)grants.push({coach:"Coach B",staff:"Owner A",coach_id:args.p_coach,staff_id:args.p_staff});
    else grants.pop();
    return {data:true};
  };
  el("calendar-shared").open=true;
  el("calendar-shared").dispatchEvent(new win.Event("toggle"));
  await settle();
  assert.match(el("calendar-rosters").textContent,/Example member/);
  assert.equal(el("calendar-rosters").querySelector("b"),null);
  change("calendar-share-coach","staff-b");
  change("calendar-share-staff","staff-a");
  el("calendar-share-form").requestSubmit();
  await settle();
  el("calendar-grants").querySelector("button").click();
  await settle();
  assert.deepEqual(writes.map(row=>[row.p_coach,row.p_staff,row.p_enabled]),[["staff-b","staff-a",true],["staff-b","staff-a",false]]);
  assert.equal(el("calendar-grants").textContent,"");
  signOut();
  assert.equal(el("calendar-rosters").textContent,"");
  assert.equal(el("calendar-share-coach").options.length,0);
});
