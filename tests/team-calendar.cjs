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

test("coach sees the exact Zoom destination in the calendar and open appointment",async t=>{
  const url="https://us02web.zoom.us/j/00000000434?pwd=TEST%2Bonly&from=calendar";
  const row={item_type:"coaching_session",item_id:"booking",contact_id:"contact",person_name:"Test Member",
    status:"scheduled",scheduled_start:"2035-04-02T18:00:00Z",format:"Zoom / video",location_url:url};
  const {win,el}=await fixture(t,{appointments:[row]});
  const card=el("team-calendar-list").querySelector(".team-calendar-item");
  card.querySelector(".team-calendar-person button").click();
  for(const container of [card,win.document.querySelector("dialog[open]")]){
    const link=container.querySelector("a.coaching-join");
    assert.equal(link.textContent,"Join Zoom meeting");
    assert.equal(link.href,url);
    assert.equal(link.target,"_blank");
    assert.equal(link.rel,"noopener noreferrer");
  }
  const makeLink=win.RA_PORTAL.scheduling.meetingLink;
  for(const location of [null,"","javascript:alert(1)","http://zoom.us/","https://user@zoom.us","bad"]){
    assert.equal(makeLink(location),null);
  }
  assert.equal(makeLink("https://zoom.us.example.invalid").textContent,"Join meeting");
});

test("calendar card and name open the exact appointment without booking or intercepting actions",async t=>{
  const first={item_type:"journey_appointment",item_id:"first",contact_id:"person",person_name:"Sam Example",status:"scheduled",
    scheduled_start:"2026-12-15T18:00:00Z",appointment_type:"consultation",staff_name:"Coach A",location_url:"https://example.invalid/meet"};
  const second={...first,item_type:"coaching_session",item_id:"second",scheduled_start:"2026-12-15T20:00:00Z",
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
    assert.equal(win.document.activeElement,cards()[0].querySelector(".team-calendar-person button"));
    cards()[1].querySelector(".team-calendar-person button").click();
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
