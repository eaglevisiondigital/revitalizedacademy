(() => {
  "use strict";
  const portal=window.RA_PORTAL;
  if(!portal)return;
  const client=portal.authClient;
  const el=(id)=>document.getElementById(id);

  let view="today";
  let rows=[];
  let conflicts=new Set();
  let availabilityIssues=new Map();

  function title(v){return portal.titleCase(v||"");}
  function stat(label,value){
    const card=document.createElement("div");
    card.className="team-calendar-stat";
    const s=document.createElement("span");s.textContent=label;
    const b=document.createElement("strong");b.textContent=String(value);
    card.append(s,b);return card;
  }

  const can = key => portal.hasPermission?.(key) === true;
  const canCoordinate = () => can("calendar.coordinate");
  const canViewContacts = () => can("crm.view") || can("coaching.view");
  const canView = () => canViewContacts() || canCoordinate();
  const canBook = () => can("crm.manage") || can("coaching.manage");
  const canManage = row => !row.calendarOnly && can(row.item_type==="coaching_session"?"coaching.manage":"crm.manage");
  const canEdit = row => row ? canCoordinate() || canManage(row) : canBook();
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const pad = number => String(number).padStart(2,"0");
  const dateKey = date => [date.getFullYear(),pad(date.getMonth()+1),pad(date.getDate())].join("-");
  const localTime = date => dateKey(date)+"T"+pad(date.getHours())+":"+pad(date.getMinutes());
  const shift = (date,days) => new Date(date.getFullYear(),date.getMonth(),date.getDate()+days);
  const dayLabel = date => date.toLocaleDateString([], {weekday:"short",month:"short",day:"numeric"});
  const staffName = id => portal.staffDirectory().find(row=>row.user_id===id)?.display_name || "Coach";
  const staffRows = () => portal.staffDirectory().filter(row=>["owner","admin","coach","support"].includes(row.role));
  const status = (id,message,type="") => portal.showStatus(el(id),message,type);
  const booking = el("calendar-booking");
  const bookingForm = el("calendar-booking-form");
  const settings = el("calendar-zoom-settings");
  const calendarTasks=portal.createAuthenticatedTaskGuard();
  const contactTasks=portal.createAuthenticatedTaskGuard();
  const linkTasks=portal.createAuthenticatedTaskGuard();
  let anchor=shift(new Date(),0);
  let savedLinks=[];
  let editingGroup=null;
  let rescheduling=null;
  let bookingPending=false;
  let searchTimer;

  // One chooser serves direct bookings, the client record, and Journey.
  const fields={
    calendar:{staff:"calendar-staff",start:"calendar-start",link:"calendar-link"},
    coaching:{staff:"coaching-session-coach",start:"coaching-session-start",link:"coaching-session-link"},
    appointment:{staff:"appointment-assignee",start:"appointment-start",link:"appointment-location"}
  };

  function renderChoices(key,previous) {
    const field=fields[key], select=el(key+"-link-choice"), input=el(field.link);
    const staff=el(field.staff).value;
    const link=previous??input.value;
    const custom=previous===undefined && select.value==="custom";
    select.replaceChildren(new Option("No meeting link",""));
    for(const row of savedLinks) {
      if(row.scope==="coach" && row.user_id!==staff)continue;
      const label=row.scope==="group"?"Class · "+row.label:staffName(row.user_id)+" · recurring Zoom";
      select.add(new Option(label,row.id));
      if(row.location_url===link)select.value=row.id;
    }
    select.add(new Option("Custom link…","custom"));
    if(!select.value && (custom||link))select.value="custom";
    input.value=link;
    input.required=select.value==="custom";
    input.parentElement.classList.toggle("hidden",!input.required);
  }

  async function refreshLinks(forSettings=false){
    if(!canBook())return;
    const task=linkTasks.begin();
    if(!task)return;
    if(forSettings){
      settings.setAttribute("aria-busy","true");
      el("calendar-zoom-form").inert=true;
      el("calendar-class-form").inert=true;
    }
    const {data,error}=await client.from("staff_zoom_links")
      .select("id,user_id,scope,label,location_url").order("label");
    if(!linkTasks.current(task))return;
    savedLinks=error?[]:data||[];
    for(const key of Object.keys(fields))renderChoices(key);
    if(forSettings||settings.getAttribute("aria-busy")==="true"){
      renderSettings();
      settings.setAttribute("aria-busy","false");
      el("calendar-zoom-form").inert=false;
      el("calendar-class-form").inert=false;
    }
    if(error){
      status("calendar-zoom-status","Could not load meeting links. Reopen settings to try again.","error");
      for(const key of Object.keys(fields))el(key+"-link-choice").options[0].textContent="Saved links unavailable";
    }
  }

  function renderSettings(){
    const mine=savedLinks.find(row=>row.scope==="coach"&&row.user_id===portal.currentUserId());
    el("calendar-zoom-url").value=mine?.location_url||"";
    el("calendar-zoom-remove").classList.toggle("hidden",!mine);
    el("calendar-class-form").classList.toggle("hidden",!can("staff.manage"));
    el("calendar-class-form").reset();
    editingGroup=null;
    const list=el("calendar-zoom-list");
    list.replaceChildren();
    if(!can("staff.manage"))return;
    for(const row of savedLinks.filter(link=>link.scope==="group")){
      const item=document.createElement("div");
      const label=document.createElement("strong");
      label.textContent=row.label;
      const edit=document.createElement("button");
      edit.type="button";
      edit.textContent="Edit";
      edit.addEventListener("click",()=>{
        editingGroup=row.id;
        el("calendar-class-name").value=row.label;
        el("calendar-class-url").value=row.location_url;
        el("calendar-class-name").focus();
      });
      const remove=document.createElement("button");
      remove.type="button";
      remove.textContent="Remove";
      remove.addEventListener("click",()=>saveLink("group",row.id));
      item.append(label,edit,remove);
      list.append(item);
    }
  }

  async function saveLink(scope,removeId){
    const token=portal.captureStaffSession();
    if(!token||!canBook()||settings.dataset.busy==="true")return;
    const personal=scope==="coach";
    const id=personal?savedLinks.find(row=>row.scope==="coach"&&row.user_id===token.userId)?.id:editingGroup;
    const label=personal?"Recurring Zoom":el("calendar-class-name").value.trim();
    const url=el(personal?"calendar-zoom-url":"calendar-class-url").value.trim();
    if(removeId){
      if(!window.confirm("Remove this saved link? Existing bookings will keep their link."))return;
    }else if(!label||!/^https:\/\/([a-z0-9-]+\.)*zoom\.(us|com)\/(j|my|w|meeting|webinar)\/\S+$/i.test(url)){
      status("calendar-zoom-status","Enter a Zoom meeting URL and a name for a group class.","error");
      return;
    }
    settings.dataset.busy="true";
    status("calendar-zoom-status","Saving…");
    try {
      const query=client.from("staff_zoom_links");
      const values={label,location_url:url};
      const write=removeId?query.delete().eq("id",removeId)
        :id?query.update(values).eq("id",id):query.insert({...values,scope,user_id:token.userId});
      const {error}=await write.select("id").single();
      if(error)throw error;
      if(!portal.isStaffSessionCurrent(token))return;
      await refreshLinks(true);
      if(portal.isStaffSessionCurrent(token))status("calendar-zoom-status",removeId?"Link removed.":"Zoom link saved.","success");
    }catch(error){
      if(portal.isStaffSessionCurrent(token))status("calendar-zoom-status",error.code==="23505"?"That link already exists. Edit the saved entry.":"Unable to save the meeting link.","error");
    }finally{settings.dataset.busy="false";}
  }

  async function checkCapacity(key){
    const field=fields[key], panel=el(key+"-capacity");
    const moving=key==="calendar"?rescheduling:null;
    const coach=moving?moving.staff_user_id:el(field.staff).value, start=el(field.start).value;
    const task=field.tasks.begin();
    panel.classList.remove("blocked");
    panel.textContent="";
    if(!task||!canEdit(moving)||!coach||!start||!Number.isFinite(Date.parse(start)))return;
    if(key==="appointment" && el("appointment-status").value!=="scheduled")return;
    const contact=key==="calendar"?(moving?.contact_id||el("calendar-contact").value):field.contact;
    panel.textContent="Checking capacity…";
    const {data,error}=await client.rpc("check_schedule_capacity",{
      p_staff_id:coach,p_start:new Date(start).toISOString(),
      p_contact_id:contact||null,p_exclude_id:moving?.item_id||field.exclude||null
    });
    if(!field.tasks.current(task))return;
    if(error||!data){
      panel.textContent="Capacity preview unavailable. Limits will be checked when you save.";
      return;
    }
    const labels={clients:"Clients and holds",day:"Day",week:"Week"};
    const counts=Object.keys(labels).map(metric=>labels[metric]+" "+data[metric]+" / "+(data["max_"+metric]??"no limit"));
    const reasons=data.reasons||[];
    panel.classList.toggle("blocked",!!reasons.length);
    const limits=document.createElement("strong");
    limits.textContent=reasons.length?"Over capacity · "+reasons.join(" · "):"Within capacity";
    panel.replaceChildren(limits,document.createTextNode(counts.join(" · ")+" · "+data.zone));
  }

  function prepare(key,contact,link="",exclude=null){
    fields[key].contact=contact;
    fields[key].exclude=exclude;
    renderChoices(key,link);
    void checkCapacity(key);
    void refreshLinks();
  }
  // Links are stored only on staff-authorized rows and the individual appointment.
  function location(key){
    const value=el(fields[key].link).value.trim();
    if(el(key+"-link-choice").value==="custom"&&!value)throw new Error("Enter a custom link or choose No meeting link.");
    if(!value)return null;
    let parsed;
    try{parsed=new URL(value);}catch{}
    if(!parsed||parsed.protocol!=="https:"||parsed.username||parsed.password)throw new Error("Enter a valid HTTPS meeting link.");
    return value;
  }
  function secondaryEmail(key,primary){
    const field=el(key+"-secondary-email");
    const email=field.value.trim().toLowerCase();
    if(!email)return null;
    if(!field.checkValidity()||email.length>320||!/^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(email))
      throw new Error("Enter a valid second email address.");
    if(email===primary?.trim().toLowerCase())throw new Error("The second email must be different from the first.");
    return email;
  }
  portal.scheduling={prepare,location,secondaryEmail};
  for(const [key,field] of Object.entries(fields)){
    field.tasks=portal.createAuthenticatedTaskGuard();
    const select=el(key+"-link-choice"), input=el(field.link);
    select.addEventListener("change",()=>{
      input.value=savedLinks.find(row=>row.id===select.value)?.location_url||"";
      input.required=select.value==="custom";
      input.parentElement.classList.toggle("hidden",!input.required);
      if(input.required)input.focus();
    });
    el(field.staff).addEventListener("change",()=>{
      renderChoices(key,"");
      void checkCapacity(key);
    });
    el(field.start).addEventListener("change",()=>checkCapacity(key));
  }
  el("appointment-status").addEventListener("change",()=>checkCapacity("appointment"));
  settings.addEventListener("toggle",()=>{
    if(!settings.open)return;
    status("calendar-zoom-status","");
    void refreshLinks(true);
  });
  el("calendar-zoom-form").addEventListener("submit",event=>{event.preventDefault();void saveLink("coach");});
  el("calendar-class-form").addEventListener("submit",event=>{event.preventDefault();void saveLink("group");});
  el("calendar-zoom-remove").addEventListener("click",()=>{
    const mine=savedLinks.find(row=>row.scope==="coach"&&row.user_id===portal.currentUserId());
    if(mine)void saveLink("coach",mine.id);
  });

  function dayBounds(){
    const start=view==="month"?new Date(anchor.getFullYear(),anchor.getMonth(),1):
      view==="week"?shift(anchor,-((anchor.getDay()+6)%7)):anchor;
    const end=view==="month"?new Date(start.getFullYear(),start.getMonth()+1,1):
      shift(start,view==="week"?7:view==="upcoming"?90:1);
    return {start,end};
  }

  function setView(next){
    view=next;
    for(const key of ["today","week","month","upcoming"]){
      const button=el("calendar-view-"+key);
      button.classList.toggle("active",key===view);
      button.setAttribute("aria-pressed",String(key===view));
    }
    el("calendar-date").value=dateKey(anchor);
    status("calendar-result","");
    void load();
  }

  function move(direction){
    anchor=view==="month"?new Date(anchor.getFullYear(),anchor.getMonth()+direction,1):
      shift(anchor,direction*(view==="week"?7:view==="upcoming"?90:1));
    setView(view);
  }

  function renderGrid(){
    const {start,end}=dayBounds();
    const grid=el("calendar-grid");
    const month=view==="month";
    const label=view==="today"?dayLabel(start):month?start.toLocaleDateString([],{month:"long",year:"numeric"}):
      dayLabel(start)+" – "+dayLabel(shift(end,-1));
    el("calendar-date").value=dateKey(anchor);
    el("calendar-range").textContent=label;
    grid.replaceChildren();
    grid.className="calendar-grid "+view;
    el("calendar-guide").textContent=(!canBook()||view==="upcoming"?"":"Select "+(month?"a day":"a time")+" to book. You can adjust the time before saving. ")+"All times shown in "+zone+".";
    if(view==="upcoming")return;
    const slots=new Map();
    for(const row of rows){
      if(row.status==="cancelled")continue;
      const date=new Date(row.scheduled_start);
      const key=month?dateKey(date):localTime(date).slice(0,13);
      slots.set(key,(slots.get(key)||0)+1);
    }
    const today=dateKey(new Date());
    const slot=(day,hour)=>{
      const stamp=new Date(day);
      stamp.setHours(hour,0,0,0);
      const count=slots.get(month?dateKey(day):localTime(stamp).slice(0,13))||0;
      const text=month?String(day.getDate()):stamp.toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});
      const button=document.createElement("button");
      button.type="button";
      button.className="calendar-slot";
      button.disabled=!canBook();
      button.dataset.start=localTime(stamp);
      button.setAttribute("aria-label","Book "+dayLabel(day)+(month?"":" at "+text)+(count?" · "+count+" appointments":""));
      button.textContent=text;
      if(month&&dateKey(day)===today)button.setAttribute("aria-current","date");
      if(count){
        const badge=document.createElement("small");
        badge.textContent=count+(month?" scheduled":" booked");
        button.append(badge);
      }
      button.addEventListener("click",()=>openBooking(stamp));
      grid.append(button);
    };
    if(month||view==="week"){
      for(let i=0;i<7;i++){
        const heading=document.createElement("strong");
        heading.textContent=month?["Mon","Tue","Wed","Thu","Fri","Sat","Sun"][i]:dayLabel(shift(start,i));
        grid.append(heading);
      }
    }
    if(month){
      for(let i=0;i<(start.getDay()+6)%7;i++)grid.append(document.createElement("span"));
      for(let day=start;day<end;day=shift(day,1))slot(day,9);
    }else{
      for(let hour=7;hour<=20;hour++)for(let day=start;day<end;day=shift(day,1))slot(day,hour);
    }
  }

  function leadMode(){return el("calendar-person-mode").value==="lead";}

  async function searchContacts(){
    const task=contactTasks.begin();
    const select=el("calendar-contact");
    const terms=el("calendar-search").value.trim().replace(/[^\p{L}\p{N} @.'+-]/gu,"").split(/\s+/).filter(Boolean).slice(0,5);
    select.replaceChildren(new Option("Search for a person",""));
    if(!task||!terms.length||leadMode())return;
    let query=client.from("contacts").select("id,first_name,last_name,email")
      .eq("record_kind","crm");
    for(const word of terms)query=query.or(["first_name","last_name","email"].map(column=>column+".ilike.*"+word+"*").join(","));
    const {data,error}=await query.order("last_name").limit(25);
    if(!contactTasks.current(task)||!booking.open||leadMode())return;
    select.replaceChildren(new Option(error?"Search unavailable":data.length?"Choose a contact":"No results",""));
    for(const row of data||[]){
      const option=new Option([row.first_name,row.last_name,row.email].filter(Boolean).join(" "),row.id);
      option.dataset.email=row.email||"";
      portal.appendReviewHint?.(option,row);
      select.add(option);
    }
  }

  function setPersonMode(){
    const coaching=el("calendar-booking-type").value==="coaching_session";
    const mode=el("calendar-person-mode");
    mode.options[1].disabled=coaching;
    if(coaching&&leadMode()){
      mode.value="existing";
      el("calendar-secondary-email").value="";
    }
    mode.disabled=coaching;
    el("calendar-secondary-email").parentElement.classList.toggle("calendar-span",!leadMode());
    for(const name of ["first","last","email","contact","search"]){
      const input=el("calendar-"+name);
      const show=leadMode()===["first","last","email"].includes(name);
      input.parentElement.classList.toggle("hidden",!show);
      input.required=show&&name!=="search";
      input.disabled=!show;
    }
    void searchContacts();
    void checkCapacity("calendar");
  }

  function refreshRepeat(){
    const frequency=el("calendar-frequency").value;
    el("calendar-zone").textContent="Times in "+zone+". "+(frequency
      ?"Capacity below is for the first appointment. We check every date when you save."
      :"Capacity uses the coach’s local day and Monday–Sunday week.");
    el("calendar-book").textContent=rescheduling?"Save changes":"Save appointment";
    const byDate=el("calendar-ends").value==="until";
    for(const name of ["ends","count","until"]){
      const field=el("calendar-"+name);
      field.disabled=!frequency||(name==="until"&&!byDate)||(name==="count"&&byDate);
      field.required=!field.disabled;
      field.parentElement.classList.toggle("hidden",field.disabled);
    }
    const note=el("calendar-repeat-note");
    note.classList.toggle("hidden",!frequency);
    note.textContent="";
    if(!frequency)return;
    const until=el("calendar-until");
    const first=new Date(el("calendar-start").value);
    if(!Number.isFinite(first.getTime()))return;
    // Work from the original day each month, even after February.
    const occurrence=index=>{
      if(frequency!=="monthly")return shift(first,index*({daily:1,weekly:7,biweekly:14})[frequency]);
      const last=new Date(first.getFullYear(),first.getMonth()+index+1,0);
      last.setDate(Math.min(last.getDate(),first.getDate()));
      return last;
    };
    until.min=dateKey(occurrence(1));
    until.max=dateKey(shift(occurrence(52),-1));
    let count=el("calendar-count").valueAsNumber;
    if(byDate){
      count=1;
      while(count<52&&dateKey(occurrence(count))<=until.value)count++;
    }
    const valid=byDate?until.checkValidity():el("calendar-count").checkValidity();
    note.textContent=valid?count+" appointments through "+occurrence(count-1).toLocaleDateString([],{
      month:"short",day:"numeric",year:"numeric"
    })+".":"Choose 2 to 52 appointments, including the first.";
    el("calendar-book").textContent=valid?"Save "+count+" appointments":"Save appointments";
  }

  function seriesLabel(row){
    return row.frequency?title(row.frequency)+" · "+row.occurrence_number+" of "+row.occurrence_count:"";
  }
  const duration=row=>row?.scheduled_end?Date.parse(row.scheduled_end)-Date.parse(row.scheduled_start):3600000;

  function openBooking(stamp,row=null){
    if(!canEdit(row)||bookingPending||booking.open)return;
    if(row&&(row.status!=="scheduled"||!rows.includes(row)))return;
    if(details.open)details.close();
    bookingForm.reset();
    rescheduling=row;
    if(row){
      el("calendar-email").disabled=true;
      el("calendar-email").parentElement.classList.add("hidden");
      el("calendar-secondary-email").parentElement.classList.add("calendar-span");
    }
    for(const group of bookingForm.querySelectorAll("fieldset")){
      group.disabled=!!row;
      group.classList.toggle("hidden",!!row);
    }
    const summary=el("calendar-reschedule-summary");
    summary.classList.toggle("hidden",!row);
    summary.textContent=row?[row.person_name,row.email,row.staff_name,seriesLabel(row)].filter(Boolean).join(" · ")+
      (row.frequency?". Only this appointment will change.":""):"";
    el("calendar-booking-title").textContent=row?"Reschedule appointment":"New appointment";
    el("calendar-secondary-email").value=row?.secondary_email||"";
    el("calendar-start").value=localTime(stamp);
    el("calendar-end").value=localTime(new Date(stamp.getTime()+duration(row)));
    status("calendar-booking-status","");
    refreshRepeat();
    booking.showModal();
    if(row){
      void checkCapacity("calendar");
      return;
    }
    const type=el("calendar-booking-type");
    for(const option of type.options)option.disabled=!can(option.value==="coaching_session"?"coaching.manage":"crm.manage");
    type.value=Array.from(type.options).find(o=>!o.disabled).value;
    const staff=el("calendar-staff");
    staff.replaceChildren(new Option("Choose staff",""));
    for(const row of staffRows())staff.add(new Option(row.display_name,row.user_id));
    staff.value=el("calendar-staff-filter").value||portal.currentUserId();
    setPersonMode();
    renderChoices("calendar","");
    void refreshLinks();
  }

  async function book(event){
    event.preventDefault();
    const token=portal.captureStaffSession();
    const moving=rescheduling;
    if(!token||!canEdit(moving)||bookingPending||!booking.open)return;
    const button=el("calendar-book");
    const start=new Date(el("calendar-start").value);
    const end=new Date(el("calendar-end").value);
    const newLead=!moving&&leadMode();
    const frequency=el("calendar-frequency").value;
    const byDate=el("calendar-ends").value==="until";
    button.disabled=bookingPending=true;
    try{
      if(!(end>start))throw new Error("Choose an end time after the start.");
      if(localTime(start)!==el("calendar-start").value||localTime(end)!==el("calendar-end").value)
        throw new Error("Choose a valid local time outside the daylight saving change.");
      const primary=moving?moving.email:newLead?el("calendar-email").value:el("calendar-contact").selectedOptions[0]?.dataset.email;
      const times={p_start:start.toISOString(),p_end:end.toISOString(),p_zone:zone,p_secondary_email:secondaryEmail("calendar",primary)};
      if(!moving&&frequency){
        refreshRepeat();
        if(!el(byDate?"calendar-until":"calendar-count").checkValidity())
          throw new Error("Choose 2 to 52 appointments, including the first.");
      }
      status("calendar-booking-status",frequency?"Saving appointments…":"Saving appointment…");
      const {error}=moving?await client.rpc("reschedule_calendar_item",{
        ...times,p_item_type:moving.item_type,p_item_id:moving.item_id,p_expected_start:moving.scheduled_start
      }):await client.rpc("schedule_calendar_appointment",{
        ...times,p_staff_id:el("calendar-staff").value,
        p_type:el("calendar-booking-type").value,p_format:el("calendar-format").value,
        p_location_url:location("calendar"),p_contact_id:newLead?null:el("calendar-contact").value,
        p_first:newLead?el("calendar-first").value.trim():null,p_last:newLead?el("calendar-last").value.trim():null,
        p_email:newLead?el("calendar-email").value.trim():null,
        p_frequency:frequency||null,p_count:frequency&&!byDate?el("calendar-count").valueAsNumber:null,
        p_until:frequency&&byDate?el("calendar-until").value:null
      });
      if(!portal.isStaffSessionCurrent(token))return;
      if(error)throw error;
      booking.close();
      anchor=shift(start,0);
      for(const name of ["staff","status","type"])el("calendar-"+name+"-filter").value="";
      setView("today");
      const message=moving?"Appointment updated for ":frequency?"Appointments scheduled starting ":"Appointment scheduled for ";
      status("calendar-result",(newLead?"Lead created. ":"")+message+portal.formatDate(start.toISOString(),true)+".","success");
      void portal.loadDashboard();
    }catch(error){
      if(!portal.isStaffSessionCurrent(token))return;
      const message=error.code==="23P01"?"That time is already taken. Choose a different slot.":
        error.code&&!["P0001","42501"].includes(error.code)?"Appointment could not be saved. Check the details and try again.":error.message;
      status("calendar-booking-status",message,"error");
      void checkCapacity("calendar");
    }finally{bookingPending=button.disabled=false;}
  }

  const details=document.createElement("dialog");
  details.className="calendar-booking";
  details.setAttribute("aria-labelledby","calendar-detail-title");
  booking.after(details);
  let selected=null, opener=null;
  details.addEventListener("close",()=>{
    if(details.open)return;
    details.replaceChildren();
    selected=null;
    opener?.focus({preventScroll:true});
    opener=null;
  });

  function appointmentActions(row){
    const actions=document.createElement("div");
    actions.className="team-calendar-actions";

    const open=document.createElement("button");
    open.type="button";open.textContent="Open Contact";
    open.addEventListener("click",()=>{
      if(details.open){
        opener=null;
        details.close();
      }
      portal.openContact(row.contact_id);
    });
    if(!row.calendarOnly)actions.append(open);

    if(row.location_url){
      try{
        const url=new URL(row.location_url);
        if(url.protocol==="https:"&&!url.username&&!url.password){
          const join=document.createElement("a");
          join.href=url.href;join.textContent="Meeting link";
          join.target="_blank";join.rel="noopener noreferrer";
          actions.append(join);
        }
      }catch{}
    }

    if(row.status==="scheduled"&&row.scheduled_start&&row.staff_user_id&&canEdit(row)){
      const move=document.createElement("button");
      move.type="button";move.textContent="Reschedule";
      move.addEventListener("click",()=>openBooking(new Date(row.scheduled_start),row));
      actions.append(move);
    }
    if((row.status==="scheduled"||row.status==="requested")&&canManage(row)){
      const complete=document.createElement("button");
      complete.type="button";complete.className="primary";complete.textContent="Complete";
      complete.addEventListener("click",()=>updateStatus(row,"completed"));
      const noShow=document.createElement("button");
      noShow.type="button";noShow.className="warn";noShow.textContent="No Show";
      noShow.addEventListener("click",()=>updateStatus(row,"no_show"));
      const cancel=document.createElement("button");
      cancel.type="button";cancel.textContent="Cancel";
      cancel.addEventListener("click",()=>updateStatus(row,"cancelled"));
      actions.append(complete,noShow,cancel);
    }
    return actions;
  }

  function showDetails(row,trigger,state){
    selected={type:row.item_type,id:row.item_id};
    opener=trigger;
    const heading=document.createElement("div");
    heading.className="calendar-dialog-title";
    const name=document.createElement("h3");
    name.id="calendar-detail-title";
    name.textContent=trigger.textContent;
    const close=document.createElement("button");
    close.type="button";
    close.className="secondary-button";
    close.textContent="Close";
    close.addEventListener("click",()=>details.close());
    heading.append(name,close);
    portal.appendReviewHint?.(heading,row);

    const fields=document.createElement("dl");
    fields.className="calendar-fields";
    for(const [label,value] of [
      ["Appointment type",title(row.appointment_type)],["Status",state],
      ["Email",row.email],["Second email",row.secondary_email],["Series",seriesLabel(row)],
      ["Start",portal.formatDate(row.scheduled_start,true)],["End",row.scheduled_end&&portal.formatDate(row.scheduled_end,true)],
      ["Coach or staff",row.staff_name||"Unassigned"],["Format",row.format],["Time zone",zone],
      ["Scheduling issue",availabilityIssues.get(row.item_id)?.issue_detail]
    ]){
      if(!value)continue;
      const field=document.createElement("div"),term=document.createElement("dt"),description=document.createElement("dd");
      term.textContent=label;
      description.textContent=value;
      field.append(term,description);
      fields.append(field);
    }
    details.replaceChildren(heading,fields,appointmentActions(row));
    if(!details.open)details.showModal();
    else close.focus({preventScroll:true});
  }

  function render(){
    renderGrid();
    const list=el("team-calendar-list");
    list.replaceChildren();
    // Dashboard refreshes can rebuild every card while an appointment is open.
    const active=details.open&&rows.find(row=>row.item_type===selected.type&&row.item_id===selected.id);
    if(details.open&&!active)details.close();

    const scheduled=rows.filter(r=>r.status==="scheduled").length;
    const completed=rows.filter(r=>r.status==="completed").length;
    const requested=rows.filter(r=>r.status==="requested").length;
    const noShow=rows.filter(r=>r.status==="no_show").length;
    const coaches=new Set(rows.map(r=>r.staff_user_id).filter(Boolean)).size;

    el("team-calendar-summary").replaceChildren(
      stat("Scheduled",scheduled),
      stat("Requested",requested),
      stat("Completed",completed),
      stat("No Shows",noShow),
      stat("Staff Scheduled",coaches)
    );

    if(!rows.length){
      list.innerHTML='<div class="empty-state">No appointments match this calendar view.</div>';
      return;
    }

    rows.forEach((row)=>{
      const item=document.createElement("article");
      item.className="team-calendar-item"+((conflicts.has(row.item_id)||availabilityIssues.has(row.item_id))?" conflict":"");

      const time=document.createElement("div");
      time.className="team-calendar-time";
      const timeStrong=document.createElement("strong");
      timeStrong.textContent=row.scheduled_start?portal.formatDate(row.scheduled_start,true):"Time not set";
      const timeMeta=document.createElement("span");
      timeMeta.textContent=row.scheduled_end?"Ends "+portal.formatDate(row.scheduled_end,true):(row.time_zone||"");
      time.append(timeStrong,timeMeta);

      const person=document.createElement("div");
      person.className="team-calendar-person";
      const personStrong=document.createElement("strong");
      const trigger=document.createElement("button");
      trigger.type="button";
      trigger.textContent=row.person_name||row.email||"Client";
      trigger.setAttribute("aria-haspopup","dialog");
      trigger.setAttribute("aria-label",trigger.textContent+" · "+title(row.appointment_type)+" · "+timeStrong.textContent);
      personStrong.append(trigger);
      const personMeta=document.createElement("span");
      personMeta.textContent=[title(row.appointment_type),seriesLabel(row)].filter(Boolean).join(" · ");
      person.append(personStrong,personMeta);
      if(row.secondary_email){
        const recipients=document.createElement("span");
        recipients.className="calendar-recipients";
        recipients.textContent=[row.person_name&&row.email,row.secondary_email].filter(Boolean).join(" · ");
        person.append(recipients);
      }
      portal.appendReviewHint?.(person,row);

      const staff=document.createElement("div");
      staff.className="team-calendar-staff";
      const staffStrong=document.createElement("strong");
      staffStrong.textContent=row.staff_name||"Unassigned";
      const staffMeta=document.createElement("span");
      staffMeta.textContent=row.format?title(row.format):"";
      staff.append(staffStrong,staffMeta);

      const state=document.createElement("div");
      state.className="team-calendar-state";
      const issue=availabilityIssues.get(row.item_id);
      state.textContent=title(row.status)+(conflicts.has(row.item_id)?" · Double-booked":"")+(issue?" · "+title(issue.issue_type):"");
      if(issue)state.title=issue.issue_detail||"";

      const openDetails=()=>{
        if(!item.isConnected||!portal.captureStaffSession()||!canView())return;
        trigger.focus({preventScroll:true});
        showDetails(row,trigger,state.textContent);
      };
      trigger.addEventListener("click",openDetails);
      item.addEventListener("click",event=>{
        if(!event.target.closest("button,a"))openDetails();
      });
      item.append(time,person,staff,state,appointmentActions(row));
      list.append(item);
      if(row===active)showDetails(row,trigger,state.textContent);
    });
  }

  async function updateStatus(row,statusValue){
    const reason=window.prompt((row.frequency?"Only this appointment will change. ":"")+"Optional internal note for this schedule change:","");
    if(reason===null)return;
    const {error}=await client.rpc("update_team_calendar_item",{
      p_item_type:row.item_type,
      p_item_id:row.item_id,
      p_status:statusValue,
      p_reason:reason
    });
    if(error){window.alert(error.message);return;}
    await Promise.all([load(),portal.loadDashboard()]);
  }

  // The coordinator RPC returns scheduling data only. Page through a busy
  // range in a stable order so all coaches are included beyond the API cap.
  async function teamSchedule(task,start,end){
    const data=[], size=500;
    while(calendarTasks.current(task)&&canCoordinate()){
      const page=await client.rpc("coordinator_calendar_items",{p_start:start,p_end:end})
        .order("scheduled_start").order("item_type").order("item_id").range(data.length,data.length+size-1);
      if(page.error)return page;
      data.push(...page.data);
      if(page.data.length<size)return {data};
    }
    return {error:true};
  }

  async function load(){
    const task=calendarTasks.begin();
    if(!task)return;
    settings.classList.toggle("hidden",!canBook());
    el("calendar-create").classList.toggle("hidden",!canBook());
    if(booking.open&&(!canView()||!canEdit(rescheduling)))booking.close();
    if(!canView()){
      if(details.open)details.close();
      rows=[];
      for(const id of ["calendar-staff-filter","team-calendar-list","team-calendar-summary","calendar-grid"])el(id).replaceChildren();
      el("team-calendar-panel").classList.add("hidden");
      return;
    }

    el("team-calendar-panel").classList.remove("hidden");
    const {start,end}=dayBounds();
    const coordinating=canCoordinate(), scoped=canViewContacts();
    let q=scoped?client.from("admin_team_calendar").select(coordinating?"item_type,item_id":"*")
      .gte("scheduled_start",start.toISOString())
      .lt("scheduled_start",end.toISOString())
      .order("scheduled_start"):null;

    const staff=el("calendar-staff-filter").value;
    if(q&&staff)q=q.eq("staff_user_id",staff);
    const type=el("calendar-type-filter").value;
    if(q&&type)q=q.eq("appointment_type",type);
    const status=el("calendar-status-filter").value;
    if(q&&status)q=q.eq("status",status);

    const [scheduleResult,team,conflictResult,availabilityResult]=await Promise.all([
      q,
      coordinating?teamSchedule(task,start.toISOString(),end.toISOString()):null,
      scoped?client.from("admin_schedule_conflicts").select("*"):null,
      scoped?client.from("admin_schedule_availability_issues").select("*"):null
    ]);

    if(!calendarTasks.current(task))return;
    populateStaff(team?.data||[]);
    el("team-calendar-conflict-chip").classList.toggle("hidden",coordinating);
    if(team?.error||(!coordinating&&scheduleResult.error)){
      rows=[];
      render();
      el("team-calendar-list").textContent="Team calendar could not be loaded. Refresh to try again.";
      return;
    }

    if(coordinating){
      // A staff member may also have an ordinary, narrower contact scope.
      // Only that scope can offer contact and status actions on a card.
      const key=row=>row.item_type+":"+row.item_id;
      const contacts=new Set((scheduleResult?.data||[]).map(key));
      rows=team.data.filter(row=>(!staff||row.staff_user_id===staff)&&
        (!type||row.appointment_type===type)&&(!status||row.status===status))
        .map(row=>({...row,calendarOnly:!contacts.has(key(row))}));
    }else rows=scheduleResult.data||[];
    conflicts=new Set();
    (conflictResult?.data||[]).forEach((r)=>{conflicts.add(r.item_a_id);conflicts.add(r.item_b_id);});
    availabilityIssues=new Map((availabilityResult?.data||[]).map((r)=>[r.item_id,r]));
    const issueCount=new Set([...conflicts,...availabilityIssues.keys()]).size;
    el("team-calendar-conflict-chip").textContent=issueCount+" Scheduling Issue"+(issueCount===1?"":"s");
    el("team-calendar-conflict-chip").classList.toggle("warn",issueCount>0);
    render();
  }

  function populateStaff(team=[]){
    const select=el("calendar-staff-filter");
    const previous=select.value;
    const staff=new Map(staffRows().map(row=>[row.user_id,row.display_name]));
    for(const row of team){
      if(row.staff_user_id&&!staff.has(row.staff_user_id))staff.set(row.staff_user_id,row.staff_name||"Coach");
    }
    if(previous&&canCoordinate()&&!staff.has(previous))staff.set(previous,select.selectedOptions[0].textContent);
    select.replaceChildren(new Option("All staff",""));
    for(const [id,name] of staff)select.add(new Option(name,id));
    select.value=previous;
    if(select.selectedIndex<0)select.value="";
  }

  for(const key of ["today","week","month","upcoming"])el("calendar-view-"+key).addEventListener("click",()=>setView(key));
  el("calendar-prev").addEventListener("click",()=>move(-1));
  el("calendar-next").addEventListener("click",()=>move(1));
  el("calendar-now").addEventListener("click",()=>{anchor=shift(new Date(),0);setView("today");});
  el("calendar-date").addEventListener("change",event=>{
    if(!event.target.value)return;
    anchor=new Date(event.target.value+"T00:00");
    setView(view);
  });
  el("calendar-create").addEventListener("click",()=>{const start=new Date(anchor);start.setHours(9);openBooking(start);});
  el("calendar-close").addEventListener("click",()=>{if(!bookingPending)booking.close();});
  booking.addEventListener("cancel",event=>{if(bookingPending)event.preventDefault();});
  booking.addEventListener("close",()=>{
    if(booking.open)return;
    rescheduling=null;
    fields.calendar.contact=null;
    el("calendar-reschedule-summary").textContent="";
    clearTimeout(searchTimer);
    contactTasks.cancel();
    fields.calendar.tasks.cancel();
    bookingForm.reset();
    el("calendar-contact").replaceChildren();
  });
  bookingForm.addEventListener("submit",book);
  el("calendar-person-mode").addEventListener("change",()=>{
    el("calendar-secondary-email").value="";
    fields.calendar.contact=null;
    setPersonMode();
  });
  el("calendar-booking-type").addEventListener("change",setPersonMode);
  el("calendar-contact").addEventListener("change",event=>{
    const person=event.target.value;
    if(fields.calendar.contact&&fields.calendar.contact!==person)el("calendar-secondary-email").value="";
    fields.calendar.contact=person;
    void checkCapacity("calendar");
  });
  for(const id of ["calendar-count","calendar-until"])
    el(id).addEventListener("input",refreshRepeat);
  el("calendar-frequency").addEventListener("change",refreshRepeat);
  el("calendar-ends").addEventListener("change",refreshRepeat);
  el("calendar-start").addEventListener("change",event=>{
    if(event.target.value)el("calendar-end").value=localTime(new Date(Date.parse(event.target.value)+duration(rescheduling)));
    refreshRepeat();
  });
  el("calendar-search").addEventListener("input",()=>{
    clearTimeout(searchTimer);
    contactTasks.cancel();
    el("calendar-contact").replaceChildren(new Option("Searching…",""));
    searchTimer=setTimeout(searchContacts,200);
  });
  ["calendar-staff-filter","calendar-type-filter","calendar-status-filter"].forEach(id=>el(id).addEventListener("change",load));
  el("calendar-refresh").addEventListener("click",load);
  document.addEventListener("ra:permissions-loaded",load);
  document.addEventListener("ra:dashboard-loaded",load);
  document.addEventListener("ra:workspace-changed",event=>{
    if(event.detail.workspace==="calendar")void load();
    else if(details.open)details.close();
  });
  document.addEventListener("ra:staff-access-reset",()=>{
    [calendarTasks,contactTasks,linkTasks].forEach(task=>task.cancel());
    clearTimeout(searchTimer);
    savedLinks=[];rows=[];editingGroup=null;
    settings.open=false;
    settings.removeAttribute("aria-busy");
    settings.classList.add("hidden");
    el("calendar-zoom-form").reset();
    el("calendar-class-form").reset();
    if(booking.open)booking.close();
    if(details.open)details.close();
    details.replaceChildren();
    for(const [key,field] of Object.entries(fields)){
      field.tasks.cancel();field.contact=null;field.exclude=null;
      el(field.link).value="";
      el(key+"-link-choice").replaceChildren();
      el(key+"-capacity").textContent="";
    }
    for(const id of ["calendar-staff","calendar-staff-filter","calendar-zoom-list","team-calendar-list","team-calendar-summary","calendar-grid"])el(id).replaceChildren();
  });
  window.setTimeout(load,1100);
})();
