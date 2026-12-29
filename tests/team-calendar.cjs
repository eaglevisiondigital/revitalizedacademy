const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {JSDOM}=require("jsdom");

const read=file=>fs.readFileSync(path.join(__dirname,"../portal",file),"utf8");
const markup=read("index.html"), source=read("portal-team-calendar.js");
const settle=()=>new Promise(resolve=>setImmediate(resolve));

async function fixture(t,{readOnly=false,appointments=[],notices=[]}={}){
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
  const bookings=[], checks=[], changes=[];
  const authClient={
    from(table){
      const query={then(done){done({data:table==="staff_zoom_links"?links:table==="admin_team_calendar"?appointments:table==="my_notifications"?notices:[]});}};
      for(const method of ["select","eq","order","gte","lt","in","limit","or"])query[method]=()=>query;
      return query;
    },
    rpc(name,args){
      if(name==="check_schedule_capacity")return new Promise(done=>checks.push({args,done}));
      if(["edit_calendar_appointment","accept_calendar_reschedule"].includes(name))return new Promise(done=>changes.push({name,args,done}));
      assert.equal(name,"schedule_calendar_appointment");
      return new Promise(done=>bookings.push({args,done}));
    }
  };
  win.RA_PORTAL={
    authClient,currentUserId:()=>actor,staffDirectory:()=>directory,loadDashboard:()=>{},
    clientRecordUrl:id=>"https://staff.example.invalid/portal/?contact="+encodeURIComponent(id),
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
  return {el,change,win,bookings,checks,changes,
    open(index=0){el("team-calendar-list").querySelectorAll("[aria-haspopup=dialog]")[index].click();},
    action(label){return [...document.querySelectorAll("dialog[open] button")].find(button=>button.textContent===label);},
    async click(id){el(id).click();await settle();},
    signOut(){actor=null;document.dispatchEvent(new win.Event("ra:staff-access-reset"));},
    submit(){el("calendar-booking-form").dispatchEvent(new win.Event("submit",{cancelable:true}));}
  };
}

const scheduled={
  item_type:"journey_appointment",item_id:"journey-hold",contact_id:"person",person_name:"Sam Example",
  status:"scheduled",scheduled_start:"2030-06-04T17:00:00Z",scheduled_end:"2030-06-04T17:30:00Z",
  updated_at:"2026-12-28T10:00:20.999999Z",appointment_type:"consultation",staff_user_id:"staff-a",
  staff_name:"Owner A",format:"Zoom / video",location_url:"https://zoom.us/my/owner",location:"Room 5"
};

test("editing uses the original identity, version and capacity exclusion, even across refreshes",async t=>{
  const appointments=[scheduled,{...scheduled,item_id:"other",contact_id:"other-person"}];
  const {el,click,change,open,action,checks,changes,bookings,submit}=await fixture(t,{appointments});
  open();
  action("Edit").click();
  await settle();
  assert.equal(el("calendar-booking").open,true);
  assert.equal(el("calendar-contact").disabled,true);
  assert.equal(el("calendar-link-choice").value,"mine");
  assert.equal(el("calendar-location").value,"Room 5");
  appointments.reverse();
  await click("calendar-refresh");
  change("calendar-booking-type","application_interview");
  change("calendar-staff","staff-b");
  assert.equal(el("calendar-link").value,"");
  change("calendar-link-choice","other");
  el("calendar-location").value="Room 20";
  change("calendar-start","2030-06-05T09:15");
  assert.equal(el("calendar-end").value,"2030-06-05T09:45");
  assert.equal(checks.at(-1).args.p_exclude_id,scheduled.item_id);
  assert.equal(checks.at(-1).args.p_contact_id,scheduled.contact_id);
  submit();submit();
  assert.equal(bookings.length,0);
  assert.equal(changes.length,1);
  assert.equal(changes[0].name,"edit_calendar_appointment");
  assert.deepEqual({...changes[0].args},{
    p_item_id:scheduled.item_id,p_item_type:scheduled.item_type,p_updated_at:scheduled.updated_at,
    p_type:"application_interview",p_staff_id:"staff-b",p_format:"Zoom / video",p_location:"Room 20",
    p_location_url:"https://zoom.us/my/coach",p_zone:Intl.DateTimeFormat().resolvedOptions().timeZone,
    p_start:new Date("2030-06-05T09:15").toISOString(),p_end:new Date("2030-06-05T09:45").toISOString()
  });
  changes[0].done({error:{code:"40001"}});
  await settle();
  assert.match(el("calendar-booking-status").textContent,/changed/);
  assert.equal(el("calendar-booking").open,true);
  await click("calendar-close");
  await click("calendar-create");
  assert.equal(el("calendar-location").value,"");
  assert.equal(el("calendar-contact").disabled,false);
  assert.equal(checks.at(-1).args.p_exclude_id,null);
  assert.equal(el("calendar-booking-type").querySelector('[value=coaching_session]').disabled,false);
});

test("Reschedule keeps coaching identity, format and length and navigates to the saved day",async t=>{
  const coaching={...scheduled,item_type:"coaching_session",appointment_type:"coaching_session",item_id:"session",format:"video"};
  const {el,win,change,open,action,changes,bookings,submit}=await fixture(t,{appointments:[coaching]});
  open();
  action("Reschedule").click();
  assert.equal(win.document.activeElement,el("calendar-start"));
  assert.equal(el("calendar-booking-type").disabled,true);
  change("calendar-start","2030-06-07T10:00");
  submit();
  assert.equal(changes[0].args.p_item_id,"session");
  assert.equal(changes[0].args.p_type,"coaching_session");
  assert.equal(changes[0].args.p_format,coaching.format);
  assert.equal(changes[0].args.p_end,new Date("2030-06-07T10:30").toISOString());
  assert.equal(bookings.length,0);
  changes[0].done({data:coaching.item_id});
  await settle();
  assert.equal(el("calendar-booking").open,false);
  assert.equal(el("calendar-date").value,"2030-06-07");
  assert.match(el("calendar-result").textContent,/Appointment updated/);
});

test("the booking editor drops private drafts on lost access and late saves cannot repopulate the calendar",async t=>{
  const {el,win,open,action,changes,submit,signOut,click}=await fixture(t,{appointments:[scheduled]});
  open();
  action("Edit").click();
  const access=win.RA_PORTAL.hasPermission;
  win.RA_PORTAL.hasPermission=key=>key.endsWith(".view");
  await click("calendar-refresh");
  assert.equal(el("calendar-booking").open,false);
  assert.equal(el("calendar-location").value,"");
  assert.doesNotMatch(el("calendar-booking").textContent,/Sam Example/);
  win.RA_PORTAL.hasPermission=access;
  await click("calendar-refresh");
  open();
  action("Edit").click();
  submit();
  signOut();
  changes[0].done({data:scheduled.item_id});
  await settle();
  assert.equal(el("calendar-location").value,"");
  assert.equal(el("team-calendar-list").textContent,"");
  assert.doesNotMatch(el("calendar-result").textContent,/Appointment updated/);
});

test("only a manager can accept a proposed time, preserving the scheduled appointment until acceptance",async t=>{
  const proposed={...scheduled,request_id:"request-1",requested_start:"2030-06-06T16:00:00Z"};
  const notices=[{title:"Appointment scheduled",body:"<b>test</b>",created_at:scheduled.updated_at}];
  const {win,el,open,action,changes,bookings,signOut}=await fixture(t,{appointments:[proposed],notices});
  el("calendar-notices").open=true;
  el("calendar-notices").dispatchEvent(new win.Event("toggle"));
  await settle();
  assert.match(el("calendar-notices").textContent,/Appointment scheduled/);
  assert.equal(el("calendar-notices").querySelector("b"),null);
  assert.match(el("team-calendar-list").textContent,/Reschedule requested/);
  open();
  const detail=win.document.querySelector("dialog[open]");
  assert.ok(detail.textContent.includes(scheduled.scheduled_start));
  assert.ok(detail.textContent.includes(proposed.requested_start));
  action("Accept request").click();
  action("Accept request").click();
  assert.equal(changes.length,1);
  assert.equal(changes[0].name,"accept_calendar_reschedule");
  assert.deepEqual({...changes[0].args},{p_request_id:proposed.request_id});
  changes[0].done({data:proposed.item_id});
  await settle();
  assert.equal(detail.open,false);
  assert.match(el("calendar-result").textContent,/Request accepted/);
  assert.equal(bookings.length,0);
  signOut();
  assert.doesNotMatch(el("calendar-notices").textContent,/Appointment scheduled/);
  for(const readOnly of [true,false]){
    const restricted=await fixture(t,{readOnly,appointments:[readOnly?proposed:{...scheduled,status:"completed"}]});
    restricted.open();
    for(const label of ["Edit","Reschedule","Accept request"])assert.equal(restricted.action(label),undefined);
  }
});

test("calendar client names link to the exact contact and the separate details action opens the appointment",async t=>{
  const first={item_type:"journey_appointment",item_id:"first",contact_id:"person",person_name:"Sam Example",status:"scheduled",
    scheduled_start:"2026-12-15T18:00:00Z",appointment_type:"consultation",staff_name:"Coach A",location_url:"https://example.invalid/meet"};
  const second={...first,item_type:"coaching_session",item_id:"second",contact_id:"same-name",scheduled_start:"2026-12-15T20:00:00Z",
    appointment_type:"coaching_session",staff_name:"Coach B",location_url:"javascript:alert(1)"};
  for(const readOnly of [false,true]){
    const appointments=[first,second];
    const {win,el,signOut,bookings,click}=await fixture(t,{readOnly,appointments});
    const actions=[];
    win.RA_PORTAL.openContact=id=>actions.push(id);
    win.prompt=()=>{actions.push("status");return null;};
    const cards=()=>el("team-calendar-list").querySelectorAll(".team-calendar-item");
    const details=()=>win.document.querySelector("dialog[open]");
    const checkRecord=(container,row)=>{
      const link=container.querySelector("a.calendar-client-name");
      assert.equal(link.textContent,row.person_name);
      assert.equal(link.href,win.RA_PORTAL.clientRecordUrl(row.contact_id));
    };
    checkRecord(cards()[0],first);
    checkRecord(cards()[1],second);
    win.document.addEventListener("click",event=>event.preventDefault(),{once:true});
    cards()[1].querySelector("a.calendar-client-name").click();
    assert.equal(details(),null);
    cards()[0].querySelector(".team-calendar-actions button").click();
    if(!readOnly)cards()[0].querySelector(".team-calendar-actions button.primary").click();
    assert.deepEqual(actions,readOnly?["person"]:["person","status"]);
    assert.equal(details(),null);
    cards()[0].querySelector(".team-calendar-time").click();
    assert.ok(details());
    assert.match(details().textContent,/Sam Example/);
    assert.match(details().textContent,/Coach A/);
    checkRecord(details(),first);
    assert.equal(details().querySelector(".team-calendar-actions a").href,first.location_url);
    assert.equal(!!details().querySelector(".team-calendar-actions button.primary"),!readOnly);
    details().close();
    assert.equal(win.document.activeElement,cards()[0].querySelector(".team-calendar-person button"));
    cards()[1].querySelector(".team-calendar-person button").click();
    assert.match(details().textContent,/Coach B/);
    assert.doesNotMatch(details().textContent,/Coach A/);
    checkRecord(details(),second);
    assert.equal(details().querySelector(".team-calendar-actions a"),null);
    assert.equal(el("calendar-booking").open,false);
    assert.equal(bookings.length,0);
    appointments.reverse();
    await click("calendar-refresh");
    checkRecord(cards()[0],second);
    checkRecord(cards()[1],first);
    checkRecord(details(),second);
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
