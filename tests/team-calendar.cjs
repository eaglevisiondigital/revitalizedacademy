const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {JSDOM}=require("jsdom");

const read=file=>fs.readFileSync(path.join(__dirname,"../portal",file),"utf8");
const markup=read("index.html"), source=read("portal-team-calendar.js");
const settle=()=>new Promise(resolve=>setImmediate(resolve));

async function fixture(t,{readOnly=false,appointments=[],permissions,team=[]}={}){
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
  const bookings=[], checks=[], reads=[];
  const authClient={
    from(table){
      reads.push({table});
      const query={then(done){done({data:table==="staff_zoom_links"?links:table==="admin_team_calendar"?appointments:[]});}};
      for(const method of ["select","eq","order","gte","lt"])query[method]=()=>query;
      return query;
    },
    rpc(name,args){
      if(name==="coordinator_calendar_items"){
        const page={name,args,order:[]};
        reads.push(page);
        return {
          order(key){page.order.push(key);return this;},
          range(start,end){page.start=start;return {data:team.slice(start,end+1)};}
        };
      }
      if(name==="check_schedule_capacity")return new Promise(done=>checks.push({args,done}));
      assert.ok(["schedule_calendar_appointment","reschedule_calendar_item"].includes(name));
      return new Promise(done=>bookings.push({name,args,done}));
    }
  };
  win.RA_PORTAL={
    authClient,currentUserId:()=>actor,staffDirectory:()=>directory,loadDashboard:()=>{},
    hasPermission:key=>permissions?permissions.includes(key):key!=="calendar.coordinate"&&(!readOnly||key.endsWith(".view")),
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
  return {el,change,win,bookings,checks,reads,
    async click(id){el(id).click();await settle();},
    signOut(){actor=null;document.dispatchEvent(new win.Event("ra:staff-access-reset"));},
    submit(){el("calendar-booking-form").dispatchEvent(new win.Event("submit",{cancelable:true}));}
  };
}

const coordinatorSlot={
  item_type:"coaching_session",item_id:"session-1",contact_id:"client-1",staff_user_id:"outside-directory",
  person_name:"Synthetic client",staff_name:"Synthetic coach",status:"scheduled",appointment_type:"coaching_session",
  email:"client@example.invalid",secondary_email:null,
  scheduled_start:"2028-06-10T14:00:00Z",scheduled_end:"2028-06-10T14:30:00Z"
};

test("coordinator can move another coach's appointment without access to contacts, status or new bookings",async t=>{
  const second={...coordinatorSlot,item_type:"journey_appointment",appointment_type:"consultation",staff_user_id:"staff-b",
    staff_name:"Coach B",item_id:"consultation-1"};
  const team=[{...coordinatorSlot},second];
  const {el,change,win,checks,submit,bookings,reads,click}=await fixture(t,{team,permissions:["calendar.coordinate"]});
  const list=el("team-calendar-list"), cards=()=>list.querySelectorAll(".team-calendar-item");
  assert.equal(el("team-calendar-panel").classList.contains("hidden"),false);
  assert.equal(cards().length,2);
  assert.equal(reads.length,1);
  assert.equal(reads[0].name,"coordinator_calendar_items");
  assert.deepEqual(reads[0].order,["scheduled_start","item_type","item_id"]);
  assert.equal(el("calendar-create").classList.contains("hidden"),true);
  assert.equal(el("calendar-zoom-settings").classList.contains("hidden"),true);
  await click("calendar-create");
  assert.equal(el("calendar-booking").open,false);
  for(const card of cards())assert.equal(card.querySelector(".team-calendar-actions").textContent,"Reschedule");
  change("calendar-staff-filter",coordinatorSlot.staff_user_id);
  await settle();
  assert.equal(cards().length,1);
  assert.match(cards()[0].textContent,/Synthetic coach/);
  cards()[0].querySelector(".team-calendar-person button").click();
  const detail=win.document.querySelector("dialog[open]");
  assert.equal(detail.querySelector(".team-calendar-actions").textContent,"Reschedule");
  detail.querySelector(".team-calendar-actions button").click();
  assert.equal(el("calendar-booking").open,true);
  assert.equal(checks[0].args.p_staff_id,coordinatorSlot.staff_user_id);
  assert.equal(checks[0].args.p_exclude_id,coordinatorSlot.item_id);
  change("calendar-start","2028-06-11T09:00");
  submit();
  assert.equal(bookings.length,1);
  const {name,args,done}=bookings[0];
  assert.equal(name,"reschedule_calendar_item");
  assert.equal(args.p_item_id,coordinatorSlot.item_id);
  assert.equal(args.p_expected_start,coordinatorSlot.scheduled_start);
  assert.equal(args.p_start,new Date("2028-06-11T09:00").toISOString());
  assert.equal(args.p_end,new Date("2028-06-11T09:30").toISOString());
  assert.equal(args.p_secondary_email,null);
  team[0].scheduled_start=args.p_start;
  team[0].scheduled_end=args.p_end;
  done({data:null});
  await settle();
  assert.equal(el("calendar-booking").open,false);
  assert.match(el("calendar-result").textContent,/Appointment updated/);
  assert.equal(cards()[0].querySelector(".team-calendar-time strong").textContent,args.p_start);
  assert.ok(reads.every(r=>r.name==="coordinator_calendar_items"));
});

test("an existing scoped manager keeps status actions only on appointments within the original scope",async t=>{
  const consultation={...coordinatorSlot,item_type:"journey_appointment",appointment_type:"consultation"};
  const team=[coordinatorSlot,consultation];
  const {el}=await fixture(t,{team,appointments:[consultation],permissions:[
    "crm.view","crm.manage","coaching.view","coaching.manage","calendar.coordinate"
  ]});
  const actions=el("team-calendar-list").querySelectorAll(".team-calendar-actions");
  assert.equal(actions[0].textContent,"Reschedule");
  assert.match(actions[1].textContent,/Open ContactRescheduleCompleteNo ShowCancel/);
});

test("staff filtering includes later pages and a rejected refresh clears prior appointments",async t=>{
  const team=[];
  const {el,win,change,click,reads}=await fixture(t,{team,permissions:["calendar.coordinate"]});
  for(let i=0;i<500;i++)team.push({...coordinatorSlot,item_id:"appointment-"+i});
  team.push({...coordinatorSlot,item_id:"last",staff_user_id:"staff-b",staff_name:"Coach B"});
  change("calendar-staff-filter","staff-b");
  await settle();
  assert.deepEqual(reads.map(r=>r.start),[0,0,500]);
  const list=el("team-calendar-list");
  assert.equal(list.childElementCount,1);
  assert.match(list.textContent,/Coach B/);
  list.querySelector(".team-calendar-person button").click();
  assert.ok(win.document.querySelector("dialog[open]"));
  win.RA_PORTAL.authClient.rpc=()=>({
    order(){return this;},range(){return {data:null,error:{code:"42501"}};}
  });
  await click("calendar-refresh");
  assert.equal(win.document.querySelector("dialog[open]"),null);
  assert.match(list.textContent,/could not be loaded/);
  assert.doesNotMatch(list.textContent,/Synthetic client/);
});

test("calendar permission loss closes open edits and leaves no team data or staff choices",async t=>{
  const permissions=["calendar.coordinate"];
  const {el,win,submit,bookings,reads}=await fixture(t,{team:[coordinatorSlot],permissions});
  el("team-calendar-list").querySelector(".team-calendar-actions button").click();
  assert.equal(el("calendar-booking").open,true);
  permissions.pop();
  win.document.dispatchEvent(new win.Event("ra:permissions-loaded"));
  submit();
  await settle();
  assert.equal(bookings.length,0);
  assert.equal(reads.length,1);
  assert.equal(el("calendar-booking").open,false);
  assert.equal(el("team-calendar-panel").classList.contains("hidden"),true);
  assert.doesNotMatch(el("team-calendar-panel").textContent,/Synthetic/);
});

test("an account without staff permissions cannot load team records even through Calendar navigation",async t=>{
  const {el,win,reads,click}=await fixture(t,{team:[coordinatorSlot],permissions:[]});
  win.document.dispatchEvent(new win.CustomEvent("ra:workspace-changed",{detail:{workspace:"calendar"}}));
  await click("calendar-refresh");
  assert.deepEqual(reads,[]);
  assert.equal(el("team-calendar-panel").classList.contains("hidden"),true);
  assert.equal(el("team-calendar-list").childElementCount,0);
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
  for(const field of ["p_secondary_email","p_frequency","p_count","p_until"])
    assert.equal(bookings[0].args[field],null);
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

test("a lead and both appointment emails are submitted once for the whole series",async t=>{
  const {el,click,change,bookings,submit}=await fixture(t);
  await click("calendar-create");
  change("calendar-person-mode","lead");
  el("calendar-first").value="Jamie";
  el("calendar-last").value="Lee";
  el("calendar-email").value="jamie@example.invalid";
  for(const bad of ["invalid","a@b","one@test.invalid,two@test.invalid","JAMIE@example.invalid"]){
    el("calendar-secondary-email").value=bad;
    submit();
    assert.match(el("calendar-booking-status").textContent,/second email/);
    assert.equal(bookings.length,0);
  }
  el("calendar-secondary-email").value="Partner@Example.invalid";
  change("calendar-start","2028-01-31T10:00");
  for(const [pattern,min] of [["daily","2028-02-01"],["weekly","2028-02-07"],["biweekly","2028-02-14"],["monthly","2028-02-29"]]){
    change("calendar-frequency",pattern);
    assert.equal(el("calendar-until").min,min);
    assert.equal(el("calendar-count").required,true);
    assert.equal(el("calendar-until").disabled,true);
  }
  for(const count of ["","1","53","3.5"]){
    el("calendar-count").value=count;
    submit();
    assert.equal(bookings.length,0);
  }
  el("calendar-count").value="3";
  submit();submit();
  assert.equal(bookings.length,1);
  const {name,args,done}=bookings[0];
  assert.equal(name,"schedule_calendar_appointment");
  assert.equal(args.p_frequency,"monthly");
  assert.equal(args.p_count,3);
  assert.equal(args.p_until,null);
  assert.equal(args.p_secondary_email,"partner@example.invalid");
  assert.equal(args.p_email,"jamie@example.invalid");
  assert.equal(el("calendar-book").textContent,"Save 3 appointments");
  done({error:{code:"P0001",message:"Over capacity."}});
  await settle();
  assert.equal(el("calendar-secondary-email").value,"Partner@Example.invalid");
  change("calendar-ends","until");
  assert.equal(el("calendar-count").disabled,true);
  assert.equal(el("calendar-until").required,true);
  for(const date of ["","2028-02-28","2032-05-31"]){
    el("calendar-until").value=date;
    submit();
    assert.equal(bookings.length,1);
  }
  el("calendar-until").value="2028-03-30";
  submit();
  assert.equal(el("calendar-book").textContent,"Save 2 appointments");
  assert.equal(bookings[1].args.p_count,null);
  assert.equal(bookings[1].args.p_until,"2028-03-30");
  bookings[1].done({data:"first"});
  await settle();
  assert.match(el("calendar-result").textContent,/Appointments scheduled/);
  await click("calendar-create");
  assert.equal(el("calendar-secondary-email").value,"");
  assert.equal(el("calendar-frequency").value,"");
  assert.equal(el("calendar-count").disabled,true);
  assert.equal(el("calendar-until").disabled,true);
});

test("a scheduled occurrence can move without changing the other appointments",async t=>{
  const row={item_type:"coaching_session",item_id:"session",contact_id:"person",staff_user_id:"staff-b",
    person_name:"Casey Green",staff_name:"Coach B",status:"scheduled",appointment_type:"coaching_session",
    email:"casey@example.invalid",secondary_email:"partner@example.invalid",
    scheduled_start:"2028-06-10T14:00:00Z",scheduled_end:"2028-06-10T14:30:00Z",
    frequency:"biweekly",series_id:"series",occurrence_number:2,occurrence_count:4};
  const appointments=[row,{...row,item_id:"cancelled",status:"cancelled"}];
  for(const readOnly of [false,true]){
    const {el,win,change,checks,bookings,submit,signOut}=await fixture(t,{appointments,readOnly});
    const cards=el("team-calendar-list").children;
    assert.match(cards[0].textContent,/casey@example.invalid · partner@example.invalid/);
    assert.doesNotMatch(cards[1].textContent,/Reschedule/);
    cards[0].querySelector(".team-calendar-person button").click();
    const detail=win.document.querySelector("dialog[open]");
    assert.match(detail.textContent,/biweekly · 2 of 4/);
    assert.match(detail.textContent,/Second emailpartner@example.invalid/);
    const button=Array.from(detail.querySelectorAll("button")).find(b=>b.textContent==="Reschedule");
    if(readOnly){assert.equal(button,undefined);continue;}
    button.click();
    assert.equal(detail.open,false);
    assert.equal(el("calendar-booking").open,true);
    assert.match(el("calendar-reschedule-summary").textContent,/Only this appointment will change/);
    assert.equal(el("calendar-frequency").closest("fieldset").disabled,true);
    assert.equal(el("calendar-secondary-email").value,row.secondary_email);
    assert.equal(checks.at(-1).args.p_exclude_id,row.item_id);
    assert.equal(checks.at(-1).args.p_contact_id,row.contact_id);
    change("calendar-start","2028-06-11T10:00");
    assert.equal(el("calendar-end").value,"2028-06-11T10:30");
    el("calendar-secondary-email").value="";
    submit();
    assert.equal(bookings.length,1);
    const {name,args,done}=bookings[0];
    assert.equal(name,"reschedule_calendar_item");
    assert.equal(args.p_item_id,row.item_id);
    assert.equal(args.p_item_type,row.item_type);
    assert.equal(args.p_secondary_email,null);
    assert.equal(args.p_expected_start,row.scheduled_start);
    assert.equal(args.p_start,new Date("2028-06-11T10:00").toISOString());
    assert.deepEqual(Object.keys(args).sort(),["p_end","p_expected_start","p_item_id","p_item_type","p_secondary_email","p_start","p_zone"]);
    signOut();
    done({data:null});
    await settle();
    assert.equal(el("calendar-reschedule-summary").textContent,"");
    assert.equal(el("calendar-result").textContent,"");
    assert.doesNotMatch(el("team-calendar-panel").textContent,/partner@example.invalid/);
  }
});

test("a second address cannot follow a booking to a different person",async t=>{
  const {el,click,change,win}=await fixture(t);
  await click("calendar-create");
  const email=el("calendar-secondary-email");
  for(const person of ["person-a","person-b"])el("calendar-contact").add(new win.Option(person,person));
  change("calendar-contact","person-a");
  email.value="a@example.invalid";
  change("calendar-contact","person-b");
  assert.equal(email.value,"");
  email.value="b@example.invalid";
  change("calendar-person-mode","lead");
  assert.equal(email.value,"");
  email.value="lead@example.invalid";
  change("calendar-booking-type","coaching_session");
  assert.equal(email.value,"");
});

test("Journey edits address only the current appointment and clear the partner on contact change",async t=>{
  const {el,win}=await fixture(t);
  const filters={},writes=[];
  const db=win.RA_PORTAL.authClient;
  const tables={
    admin_contact_journey_summary:{contact_id:"person",journey_id:"journey",current_step_key:"consultation_schedule"},
    contact_journey_steps:{id:"step",journey_id:"journey",step_key:"consultation_schedule"},
    staff_journey_appointments:{id:"existing",status:"requested",secondary_email:"partner@example.invalid"},
    journey_action_templates:[],journey_step_actions:[]
  };
  db.from=table=>{
    const query={then(resolve){resolve({data:tables[table]??null});},
      eq(key,value){if(table==="staff_journey_appointments")filters[key]=value;return query;}};
    for(const method of ["select","in","order","limit","maybeSingle","gte","lt"])query[method]=()=>query;
    return query;
  };
  db.rpc=async(name,args)=>new Promise(done=>writes.push({name,args,done}));
  win.eval(read("portal-action-center.js"));
  const open=id=>win.document.dispatchEvent(new win.CustomEvent("ra:contact-opened",{detail:{contactId:id,contact:{id,email:"jamie@example.invalid"}}}));
  open("person");
  el("journey-action-center").click();
  await settle();
  assert.deepEqual(filters,{contact_id:"person",journey_id:"journey",appointment_type:"consultation"});
  assert.equal(el("appointment-secondary-email").value,"partner@example.invalid");
  el("appointment-secondary-email").value="jamie@example.invalid";
  el("appointment-save").click();
  assert.match(el("appointment-status-message").textContent,/must be different/);
  el("appointment-secondary-email").value="other@example.invalid";
  el("appointment-save").click();
  el("appointment-save").click();
  assert.equal(writes.length,1);
  const {name,args,done}=writes[0];
  assert.equal(name,"save_contact_appointment");
  assert.equal(args.p_item_type,"journey_appointment");
  assert.equal(args.p_booking.id,"existing");
  assert.equal(args.p_booking.contact_id,"person");
  assert.equal(args.p_secondary_email,"other@example.invalid");
  open("other");
  done({data:tables.staff_journey_appointments});
  await settle();
  assert.equal(el("appointment-secondary-email").value,"");
  assert.ok(el("action-center-appointment").classList.contains("hidden"));
});
