(() => {
  "use strict";
  const portal=window.RA_PORTAL;
  if(!portal)return;
  const client=portal.authClient;
  const el=(id)=>document.getElementById(id);
  const panel=el("team-calendar-panel");
  if(!panel)return;

  const boardStatuses=["requested","scheduled","completed","no_show","cancelled"];
  const isAdvocate=()=>portal.schedulingWorkspace==="advocate";
  let view="today";
  let showBoard=false;
  let loadSequence=0;
  let rows=[];
  let conflicts=new Set();
  let availabilityIssues=new Map();

  function title(v){return portal.titleCase(v||"");}
  function canUseCalendar(){
    if(!isAdvocate())return portal.hasPermission?.("crm.view")||portal.hasPermission?.("coaching.view");
    const access=portal.schedulingAccess?.();
    return portal.currentUserId()&&!access?.member&&(access?.advocate||access?.book);
  }

  function stat(label,value){
    const card=document.createElement("div");
    card.className="team-calendar-stat";
    const s=document.createElement("span");s.textContent=label;
    const b=document.createElement("strong");b.textContent=String(value);
    card.append(s,b);return card;
  }

  function dayBounds(){
    const now=new Date();
    const start=new Date(now.getFullYear(),now.getMonth(),now.getDate());
    const end=new Date(start);
    end.setDate(end.getDate()+(view==="today"?1:view==="week"?7:90));
    return {start,end};
  }

  function setView(next){
    view=next;
    ["today","week","upcoming"].forEach((v)=>el("calendar-view-"+v).classList.toggle("active",v===view));
    load();
  }

  function boardColumns(list){
    const columns=new Map();
    const selectedStatus=el("calendar-status-filter").value;
    const statuses=selectedStatus
      ? [selectedStatus]
      : [...new Set([...boardStatuses,...rows.map(row=>row.status||"other")])];
    for(const status of statuses){
      const column=document.createElement("section");
      column.className="team-calendar-column";
      const heading=document.createElement("h3");
      heading.textContent=title(status)+" ("+rows.filter(row=>(row.status||"other")===status).length+")";
      heading.id="team-calendar-column-"+status;
      column.setAttribute("aria-labelledby",heading.id);
      column.append(heading);
      list.append(column);
      columns.set(status,column);
    }
    return columns;
  }

  function render(){
    const list=el("team-calendar-list");
    list.replaceChildren();
    list.classList.toggle("team-calendar-board",showBoard);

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

    const columns=showBoard?boardColumns(list):null;
    if(!rows.length&&!showBoard){
      list.innerHTML='<div class="empty-state">No appointments match this calendar view.</div>';
      return;
    }

    rows.forEach((row)=>{
      const item=document.createElement("article");
      item.className="team-calendar-item"+((conflicts.has(row.item_id)||availabilityIssues.has(row.item_id))?" conflict":"");
      item.dataset.itemId=row.item_id;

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
      personStrong.textContent=row.person_name||row.email||"Client";
      const personMeta=document.createElement("span");
      personMeta.textContent=row.purpose_title||title(row.appointment_type);
      person.append(personStrong,personMeta);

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

      const actions=document.createElement("div");
      actions.className="team-calendar-actions";

      if(row.item_type==="scheduling_booking"&&/^https:\/\//i.test(row.location_url||"")&&row.status==="scheduled"){
        const meeting=document.createElement("a");
        meeting.href=row.location_url;
        meeting.target="_blank";
        meeting.rel="noopener noreferrer";
        meeting.textContent="Open Meeting";
        actions.append(meeting);
      }

      if(!isAdvocate()&&row.contact_id){
        const open=document.createElement("button");
        open.type="button";open.textContent="Open Contact";
        open.addEventListener("click",()=>portal.openContact(row.contact_id));
        actions.append(open);
      }

      const canManage=row.item_type==="scheduling_booking"?row.can_manage:!isAdvocate();
      if(canManage&&(row.status==="scheduled"||row.status==="requested")){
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

      item.append(time,person,staff,state,actions);
      (columns?.get(row.status||"other")||list).append(item);
    });
  }

  async function updateStatus(row,statusValue){
    if(!canUseCalendar())return;
    const reason=window.prompt("Optional internal note for this schedule change:","");
    if(reason===null)return;
    const args={
      p_item_id:row.item_id,
      p_status:statusValue,
      p_reason:reason||null
    };
    const rpc=row.item_type==="scheduling_booking"?"rva_scheduling_update_status":"update_team_calendar_item";
    if(rpc==="rva_scheduling_update_status")args.p_expected_status=row.status;
    else args.p_item_type=row.item_type;
    const {error}=await client.rpc(rpc,args);
    if(error){window.alert(error.message);return;}
    await Promise.all([load(),portal.loadDashboard?.()]);
  }

  function loadStaffCalendar(start,end,staff,type,status){
    let q=client.from("admin_team_calendar").select("*")
      .gte("scheduled_start",start.toISOString())
      .lt("scheduled_start",end.toISOString())
      .order("scheduled_start");

    if(showBoard){
      q=client.from("admin_team_calendar").select("*")
        .or("and(scheduled_start.gte."+start.toISOString()+",scheduled_start.lt."+end.toISOString()+"),and(status.eq.requested,scheduled_start.is.null)")
        .order("scheduled_start");
    }
    if(staff)q=q.eq("staff_user_id",staff);
    if(type)q=q.eq("appointment_type",type);
    if(status)q=q.eq("status",status);

    return Promise.all([
      q,
      client.from("admin_schedule_conflicts").select("*"),
      client.from("admin_schedule_availability_issues").select("*")
    ]);
  }

  function addOption(select,value,label){
    if(!value||[...select.options].some(option=>option.value===value))return;
    const option=document.createElement("option");
    option.value=value;
    option.textContent=label||title(value);
    option.dataset.scheduling="true";
    select.append(option);
  }

  async function load(){
    const sequence=++loadSequence;
    const advocate=isAdvocate();
    if(!canUseCalendar()){
      panel.classList.add("hidden");
      return;
    }

    panel.classList.remove("hidden");
    if(!advocate)populateStaff();
    const {start,end}=dayBounds();
    const filters={staff:el("calendar-staff-filter").value,type:el("calendar-type-filter").value,status:el("calendar-status-filter").value};
    const [legacy,bookings]=await Promise.all([
      advocate?[]:loadStaffCalendar(start,end,filters.staff,filters.type,filters.status),
      client.rpc("rva_scheduling_calendar",{p_from:start.toISOString(),p_until:end.toISOString()})
    ]);

    if(sequence!==loadSequence)return;
    const [scheduleResult,conflictResult,availabilityResult]=legacy;
    const scheduled=(bookings.data||[]).filter(row=>
      (!filters.staff||row.staff_user_id===filters.staff)
      &&(!filters.type||row.appointment_type===filters.type)
      &&(!filters.status||row.status===filters.status)
    );
    (bookings.data||[]).forEach(row=>{
      addOption(el("calendar-type-filter"),row.appointment_type,row.purpose_title);
      addOption(el("calendar-staff-filter"),row.staff_user_id,row.staff_name);
    });
    const startTime=row=>row.scheduled_start?Date.parse(row.scheduled_start):-Infinity;
    rows=[...(scheduleResult?.data||[]),...scheduled].sort((a,b)=>startTime(a)-startTime(b));
    conflicts=new Set();
    (conflictResult?.data||[]).forEach((r)=>{conflicts.add(r.item_a_id);conflicts.add(r.item_b_id);});
    availabilityIssues=new Map((availabilityResult?.data||[]).map((r)=>[r.item_id,r]));
    const issueCount=new Set([...conflicts,...availabilityIssues.keys()]).size;
    el("team-calendar-conflict-chip").hidden=advocate;
    el("team-calendar-conflict-chip").textContent=issueCount+" Scheduling Issue"+(issueCount===1?"":"s");
    el("team-calendar-conflict-chip").classList.toggle("warn",issueCount>0);
    render();
    const errors=[
      [scheduleResult?.error,"The staff schedule could not be loaded."],
      [bookings.error,"Booked appointments could not be loaded."],
      [conflictResult?.error||availabilityResult?.error,"Scheduling issues could not be loaded."]
    ];
    errors.filter(([error])=>error).forEach(([,description])=>{
      const message=document.createElement("p");
      message.className="empty-state";
      message.setAttribute("role","status");
      message.textContent=description;
      el("team-calendar-list").prepend(message);
    });
  }

  function populateStaff(){
    const select=el("calendar-staff-filter");
    portal.staffDirectory().forEach((row)=>{
      if(!["owner","admin","coach","support"].includes(row.role))return;
      addOption(select,row.user_id,row.display_name);
    });
  }

  populateStaff();
  el("calendar-view-today").addEventListener("click",()=>setView("today"));
  el("calendar-view-week").addEventListener("click",()=>setView("week"));
  el("calendar-view-upcoming").addEventListener("click",()=>setView("upcoming"));
  ["calendar-staff-filter","calendar-type-filter","calendar-status-filter"].forEach(id=>el(id).addEventListener("change",load));
  el("calendar-board-toggle").addEventListener("click",(event)=>{
    showBoard=!showBoard;
    event.currentTarget.setAttribute("aria-pressed",String(showBoard));
    void load();
  });
  el("calendar-refresh").addEventListener("click",load);
  document.addEventListener("ra:permissions-loaded",load);
  document.addEventListener("ra:dashboard-loaded",load);
  document.addEventListener("ra:coaching-session-scheduled",load);
  document.addEventListener("ra:scheduling-booked",load);
  document.addEventListener("ra:staff-access-reset",()=>{
    loadSequence++;
    rows=[];
    conflicts.clear();
    availabilityIssues.clear();
    ["calendar-staff-filter","calendar-type-filter"].forEach(id=>{
      const select=el(id);
      [...select.options].filter(option=>option.dataset.scheduling==="true").forEach(option=>option.remove());
      select.value="";
    });
    el("team-calendar-list").replaceChildren();
    el("team-calendar-summary").replaceChildren();
    panel.classList.add("hidden");
  });
  window.setTimeout(load,1100);
})();
