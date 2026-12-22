(() => {
  "use strict";

  const portal=window.RA_PORTAL;
  if(!portal)return;
  const client=portal.authClient;
  const tasks=portal.createAuthenticatedTaskGuard();
  const el=(id)=>document.getElementById(id);
  let loading=false;
  let startupTimer=null;

  const can=permission=>portal.hasPermission?.(permission)===true;
  const tag=(name,text,style)=>{
    const node=document.createElement(name);
    if(text!==undefined)node.textContent=text;
    if(style)node.className=style;
    return node;
  };
  function action(label,run,style="report-action"){
    const button=tag("button",label,style);
    button.type="button";
    button.addEventListener("click",run);
    return button;
  }
  function metricCard(label,value,className="",run){
    const card=run?action("",run):document.createElement("div");
    card.className="executive-metric"+(className?" "+className:"");
    const span=document.createElement("span");
    span.textContent=label;
    const strong=document.createElement("strong");
    strong.textContent=String(value);
    card.append(span,strong);
    if(run)card.append(tag("small","View list →"));
    return card;
  }

  function renderMetrics(row,report){
    const target=el("executive-pulse-metrics");
    if(!target||!portal.captureStaffSession())return;
    target.replaceChildren(
      metricCard("Active Members",report.members.length,"",()=>showMembers(report,report.members)),
      metricCard("Paid Enrollments",row.paid_enrollments||0),
      metricCard("Stalled Journeys",report.stalled.length,report.stalled.length?"warn":"",()=>showStalled(report)),
      metricCard("Check-Ins · 7d",report.recent?.length ?? row.checkins_7d ?? "—","",
        report.recent?()=>showSubmissions(report,report.recent,"Check-ins in the past 7 days"):null),
      metricCard("Open Assignments",row.open_client_assignments||0),
      metricCard("Course Progress",row.average_course_progress==null?"—":Math.round(Number(row.average_course_progress))+"%"),
      metricCard("Active Challenges",row.active_challenge_enrollments||0),
      metricCard("Health Sources",row.connected_health_sources||0),
      metricCard("Companion Reviews",row.companion_reviews_open||0,Number(row.companion_reviews_open||0)>0?"warn":""),
      metricCard("Delivery Blockers",row.blocked_notification_deliveries||0,Number(row.blocked_notification_deliveries||0)>0?"alert":"")
    );
  }

  function renderFunnel(rows){
    const target=el("executive-funnel");
    if(!target||!portal.captureStaffSession())return;
    target.replaceChildren();
    if(!rows.length){
      target.innerHTML='<div class="empty-state">No funnel data yet.</div>';
      return;
    }

    const max=Math.max(...rows.map((r)=>Number(r.stage_count||0)),1);
    rows.forEach((row)=>{
      const wrap=document.createElement("div");
      wrap.className="executive-funnel-row";
      const label=document.createElement("span");
      label.textContent=row.stage_name;
      const track=document.createElement("div");
      track.className="executive-funnel-track";
      const bar=document.createElement("i");
      bar.style.width=Math.max(3,Math.round((Number(row.stage_count||0)/max)*100))+"%";
      track.append(bar);
      const count=document.createElement("strong");
      count.textContent=String(row.stage_count||0);
      wrap.append(label,track,count);
      target.append(wrap);
    });
  }


  // Supabase may cap an individual response. Page with a stable key and use
  // the exact visible count to distinguish a capped response from the last page.
  async function allRows(query,order,task){
    const rows=[];
    while(tasks.current(task)){
      const {data,error,count}=await query().order(order).range(rows.length,rows.length+249);
      if(error||!Array.isArray(data))throw error||new Error("Incomplete report");
      rows.push(...data);
      if(!data.length|| (count!=null ? rows.length>=count : data.length<250))break;
    }
    return rows;
  }

  async function readReport(task,performance){
    const since=new Date(Date.now()-7*86400000).toISOString();
    const read=(table,fields,order,filter=q=>q)=>allRows(
      ()=>filter(client.from(table).select(fields,{count:"exact"})),order,task);
    const [members,catalog,stalled,submissions]=await Promise.all([
      read("client_memberships","id,primary_contact_id,program_code","id",q=>q.eq("status","active")),
      read("program_catalog","program_code,name,active","program_code"),
      read("admin_journey_pipeline","journey_id,contact_id,journey_name,current_step_name,current_step_due_at","journey_id",
        q=>q.eq("journey_status","active").eq("stalled",true)),
      can("coaching.view")?read("client_checkins","id,contact_id,submitted_at,status,period_start,reviewed_at","id",
        q=>q.in("status",["submitted","reviewed"]).or("submitted_at.gte."+since+",status.eq.submitted")).catch(()=>null):null
    ]);
    const people=new Map();
    const contacts=[...new Set([...members.map(m=>m.primary_contact_id),...stalled.map(j=>j.contact_id),
      ...(submissions||[]).map(c=>c.contact_id)])];
    if(can("crm.view")){
      for(let i=0;i<contacts.length&&tasks.current(task);i+=80){
        const batch=contacts.slice(i,i+80);
        const rows=await read("admin_people_directory","id,first_name,last_name","id",q=>q.in("id",batch));
        for(const row of rows)people.set(row.id,row);
      }
    }

    const metrics=new Map(performance.map(p=>[p.program_code,p]));
    const groups=new Map(catalog.map(p=>[p.program_code,{...p,members:[],metrics:metrics.get(p.program_code)}]));
    const sample=/(?:^|[\s_.-])(?:test|dummy|(?:demo|sample|sandbox|qa)(?=$|[\d\s_.-]))/i;
    for(const item of members){
      const code=item.program_code;
      if(!groups.has(code))groups.set(code,{program_code:code,name:code||"Unknown plan",members:[]});
      const group=groups.get(code);
      group.members.push(item);
      item.plan=group.name;
      item.planActive=group.active;
      const person=people.get(item.primary_contact_id);
      item.test=sample.test([person?.first_name,person?.last_name,code,group.name].join(" "));
    }
    const programs=[...groups.values()].filter(g=>g.active||g.members.length)
      .sort((a,b)=>b.members.length-a.members.length||a.name.localeCompare(b.name));
    const current=submissions?.filter(c=>c.submitted_at&&Date.parse(c.submitted_at)>=Date.parse(since)&&Date.parse(c.submitted_at)<=Date.now());
    const recent=current?.sort((a,b)=>b.submitted_at.localeCompare(a.submitted_at));
    const unreviewed=submissions?.filter(c=>c.status==="submitted"&&!c.reviewed_at);
    return {members,programs,stalled,people,recent,unreviewed};
  }

  function record(report,id,meta){
    const person=report.people.get(id);
    const item=tag("li");
    const name=person?portal.personName(person):"Outside directory scope";
    item.append(person?action(name,()=>portal.openContact(id),"report-name"):tag("strong",name),tag("span",meta));
    return item;
  }
  function detail(title,rows){
    const panel=el("executive-detail");
    const head=tag("div",undefined,"report-heading");
    const close=action("Close list",()=>{panel.hidden=true;panel.replaceChildren();el("executive-pulse-refresh").focus();});
    head.append(tag("h3",title+" ("+rows.length+")"),close);
    const list=tag("ul",undefined,"report-list");
    if(rows.length)list.append(...rows);
    else list.append(tag("li","No records match this view."));
    panel.replaceChildren(head,list);
    panel.hidden=false;
    panel.focus();
    panel.scrollIntoView?.({block:"center"});
    return head;
  }
  function memberRow(report,m){
    const meta=[m.plan,m.planActive===false?"Disabled plan":m.planActive==null?"Plan unavailable":"",
      m.test?"Possible test or dummy record":""].filter(Boolean).join(" · ");
    const row=record(report,m.primary_contact_id,meta);
    row.dataset.program=m.program_code;
    return row;
  }
  function showMembers(report,members,program){
    const head=detail(program?.name||"Active members",members.map(m=>memberRow(report,m)));
    if(can("crm.view"))head.append(action("Open in People",()=>{
      document.dispatchEvent(new CustomEvent("ra:directory-plan",{detail:{
        value:program?"plan:"+program.program_code:"members",label:program?.name||"All active members"
      }}));
      window.location.hash="people";
    }));
  }
  function showStalled(report){
    detail("Stalled journeys",report.stalled.map(j=>record(report,j.contact_id,
      [j.journey_name,j.current_step_name,"Due "+portal.formatDate(j.current_step_due_at,true)].filter(Boolean).join(" · "))));
  }
  function showSubmissions(report,rows,title){
    detail(title,rows.map(c=>record(report,c.contact_id,
      [c.submitted_at?portal.formatDate(c.submitted_at,true):"Submitted",
       c.period_start?"Week of "+portal.formatDate(c.period_start+"T12:00:00"):"",
       c.status==="reviewed"||c.reviewed_at?"Reviewed":"Unreviewed"].filter(Boolean).join(" · "))));
  }
  function renderCheckins(report){
    const panel=el("executive-checkins");
    panel.replaceChildren(tag("h3","Member check-ins"));
    panel.hidden=!can("coaching.view");
    if(panel.hidden)return;
    if(!report.recent){panel.append(tag("p","Check-ins are unavailable. Refresh Pulse to try again."));return;}
    const active=[...new Set(report.members.map(m=>m.primary_contact_id))];
    const submitted=new Set(report.recent.map(c=>c.contact_id));
    const checked=active.filter(id=>submitted.has(id));
    const missing=active.filter(id=>!submitted.has(id));
    panel.append(tag("p","Active members over the past 7 days. Unreviewed submissions include earlier weeks."));
    const actions=tag("div",undefined,"report-heading");
    actions.append(
      action("Checked in · "+checked.length,()=>detail("Checked in · 7 days",checked.map(id=>{
        const last=report.recent.find(c=>c.contact_id===id);
        return record(report,id,portal.formatDate(last.submitted_at,true)+" · "+
          (last.status==="reviewed"||last.reviewed_at?"Reviewed":"Unreviewed"));
      }))),
      action("No check-in · "+missing.length,()=>detail("No check-in · 7 days",missing.map(id=>record(report,id,"No submission in the past 7 days")))),
      action("Unreviewed · "+report.unreviewed.length,()=>showSubmissions(report,report.unreviewed,"Unreviewed check-ins"))
    );
    panel.append(actions);
  }
  function renderPrograms(report){
    const target=el("executive-programs");
    target.replaceChildren();
    const panel=el("executive-reconciliation");
    const flagged=report.members.filter(m=>!m.planActive||m.test);
    const outside=report.members.filter(m=>!m.planActive).length;
    const total=report.members.length;
    panel.hidden=false;
    panel.replaceChildren(tag("h3","Active members by plan"),
      tag("p",(total-outside)+" on enabled plans + "+outside+" on disabled or unavailable plans = "+total+
        " active memberships. Each membership counts once, including repeat enrollments."));
    const chips=tag("div",undefined,"report-heading");
    for(const row of report.programs){
      const count=row.members.length;
      if(count){
        const button=action(row.name+" · "+count,()=>showMembers(report,row.members,row));
        button.dataset.program=row.program_code;
        button.dataset.count=String(count);
        chips.append(button);
      }
      const item=tag("div",undefined,"executive-program");
      item.append(tag("strong",row.name+(row.active===false?" · Disabled":"")));
      const stat=(label,value)=>{
        const cell=tag("span");
        cell.append(tag("b",value),label);
        return cell;
      };
      const metrics=row.metrics;
      item.append(action(count+" active",()=>showMembers(report,row.members,row),"report-name"),
        stat("Course Progress",metrics?Math.round(Number(metrics.average_course_progress||0))+"%":"—"),
        stat("Sessions · 30d",metrics?.coaching_sessions_30d??"—"),stat("Check-Ins · 30d",metrics?.checkins_30d??"—"));
      target.append(item);
    }
    panel.append(chips);
    if(flagged.length){
      const list=tag("ul",undefined,"report-list");
      list.append(...flagged.map(m=>memberRow(report,m)));
      panel.append(tag("h4","Disabled plans and possible test records ("+flagged.length+")"),list);
    }
    if(!report.programs.length)target.append(tag("p","No programs to display."));
  }

  // Request the named roster separately. Its data never enters the export.
  const billingTasks=portal.createAuthenticatedTaskGuard();
  const rosterTasks=portal.createAuthenticatedTaskGuard();
  const billingPanel=el("executive-billing");
  const billingForm=el("executive-billing-form");
  const billingFrom=el("executive-billing-from");
  const billingThrough=el("executive-billing-through");
  const billingStatus=el("executive-billing-status");
  const billingResults=el("executive-billing-results");
  const exportButton=el("executive-billing-export");
  const rosterButton=el("executive-roster-button");
  const rosterPanel=el("executive-roster");

  function canReadBilling(){
    return portal.captureStaffSession() && portal.currentStaffRole?.()==="owner"
      && ["analytics.view","finance.view","finance.manage","crm.view"].every(can);
  }

  function resetBilling(){
    billingTasks.cancel();
    if(!billingPanel)return;
    billingResults.replaceChildren();
    billingStatus.textContent="";
    exportButton.hidden=true;
    billingForm.querySelector("button").disabled=false;
  }

  function resetRoster(){
    rosterTasks.cancel();
    if(!rosterPanel)return;
    rosterPanel.hidden=true;
    rosterPanel.replaceChildren();
    rosterButton.textContent="Members by plan";
    rosterButton.setAttribute("aria-expanded","false");
  }

  function initializeBilling(){
    if(!billingPanel)return;
    resetBilling();
    resetRoster();
    billingPanel.hidden=!canReadBilling();
    if(billingPanel.hidden)return;
    const today=new Date().toISOString().slice(0,10);
    billingFrom.value=today.slice(0,8)+"01";
    billingThrough.value=today;
  }

  async function toggleRoster(){
    if(!rosterPanel.hidden||!canReadBilling()){resetRoster();return;}
    const task=rosterTasks.begin();
    if(!task)return;
    rosterPanel.hidden=false;
    rosterPanel.textContent="Loading members…";
    rosterButton.textContent="Close members";
    rosterButton.setAttribute("aria-expanded","true");
    try{
      const {data,error}=await client.rpc("owner_billing_roster");
      if(!rosterTasks.current(task))return;
      if(!canReadBilling()){resetRoster();return;}
      if(error||!Array.isArray(data))throw Error("Roster unavailable");
      const list=tag("ul",undefined,"report-list");
      const groups=new Map();
      for(const row of data){
        const plan=[row.program,row.plan].filter(Boolean).join(" · ")||"No linked plan";
        if(!groups.has(plan))groups.set(plan,[]);
        groups.get(plan).push(row);
      }
      for(const [plan,rows] of groups){
        const header=tag("li");
        header.append(tag("h4",plan+" ("+rows.length+")"));
        list.append(header);
        for(const row of rows){
          const item=tag("li");
          const states=row.subscriptions.map(s=>(s.name||"Subscription")+" · "+portal.titleCase(s.status));
          item.append(tag("strong",row.name),tag("span",[
            "Membership "+portal.titleCase(row.membership),
            row.payment?"Enrollment payment "+portal.titleCase(row.payment):"No enrollment payment state",
            ...(states.length?states:["No linked subscription"])
          ].join(" · ")));
          list.append(item);
        }
      }
      rosterPanel.replaceChildren(tag("p",data.length+
        " current memberships across active, paused and pending plans. Stored statuses are independent of the report dates."),list);
    }catch{
      if(rosterTasks.current(task))rosterPanel.textContent="Member billing states unavailable. Close and reopen to retry.";
    }
  }

  const money=(row,field)=>new Intl.NumberFormat(undefined,{
    style:"currency",currency:row.currency,currencyDisplay:"code"
  }).format(row[field]/100);

  function billingRow(row){
    const item=tag("div",undefined,"executive-program");
    const name=tag("strong",row.label);
    name.append(tag("span"," · "+row.clients+" distinct "+(row.clients===1?"client":"clients")));
    item.append(name);
    for(const [field,label] of [["incoming","Gross in"],["refunds","Refunds"],["voids","Voids / reversals"],["net","Net"]]){
      const cell=tag("span");
      cell.append(tag("b",money(row,field)),label);
      item.append(cell);
    }
    return item;
  }

  function renderBilling(report){
    const testReport=report?.test_only===true;
    const validCount=value=>Number.isSafeInteger(value)&&value>=0;
    const kinds=["total","book","source","category","plan","day"];
    const validCurrency=value=>["CAD","USD","GBP"].includes(value);
    if(!Array.isArray(report?.rows)||!validCount(report.under_review)||!validCount(report.failed_reversals)
      ||(testReport&&(window.RVA_ENV?.environment!=="staging"||window.RVA_ENV.paymentMode!=="synthetic"
        ||window.RVA_ENV.appOrigin!==window.location.origin||!validCount(report.failed_charges)
        ||!validCount(report.excluded_simulations)))
      ||report.rows.some(row=>!kinds.includes(row.kind)||!validCurrency(row.currency)
        ||!validCount(row.clients)||typeof row.label!=="string"
        ||![row.incoming,row.refunds,row.voids].every(validCount)||!Number.isSafeInteger(row.net)
        ||row.net!==row.incoming-row.refunds-row.voids)
      ||!Array.isArray(report.ledger)||report.ledger.some(e=>!validCurrency(e.currency)
        ||!validCount(e.amount)||!Number.isSafeInteger(e.net)
        ||![e.at,e.book,e.category,e.event,e.status,e.plan,e.source].every(s=>typeof s==="string"))){
      throw Error("Incomplete billing report");
    }
    const fragment=document.createDocumentFragment();
    if(testReport)fragment.append(tag("p","TEST online activity only. Totals exclude "+report.excluded_simulations+
      (report.excluded_simulations===1?" simulated receipt entry":" simulated receipt entries")+
      " and "+report.failed_charges+(report.failed_charges===1?" failed charge.":" failed charges.")));
    if(report.under_review||report.failed_reversals){
      const notice=tag("p");
      notice.append(tag("strong","Check the ledger before relying on these totals. "),
        report.under_review+" under review and "+report.failed_reversals+" failed reversal attempts excluded from totals.");
      fragment.append(notice);
    }
    for(const [kind,heading] of [["total",testReport?"TEST totals by currency":"Tax preparation summary"],
        ["book",testReport?"Online activity":"Online and manual activity"],
        ["category","By income category"],["plan","By purchased plan"],["source","By lead source"],
        ["day","Daily totals (UTC, unreconciled)"]]){
      const rows=report.rows.filter(row=>row.kind===kind);
      if(!rows.length)continue;
      const list=tag("div",undefined,"executive-programs");
      list.append(...rows.map(billingRow));
      const section=tag("details");
      section.open=kind==="total";
      section.append(tag("summary",heading),list);
      fragment.append(section);
    }
    if(report.ledger.length){
      const section=tag("details");
      const list=tag("ul",undefined,"report-list");
      for(const e of report.ledger){
        const item=tag("li");
        item.append(tag("strong",[e.at,e.event,money(e,"amount"),e.status].join(" · ")),
          tag("span",[e.book,e.category,e.plan,e.source,"Net "+money(e,"net")].join(" · ")));
        list.append(item);
      }
      section.append(tag("summary","Transaction ledger ("+report.ledger.length+")"),list);
      fragment.append(section);
    }
    billingResults.replaceChildren(fragment);
    billingStatus.textContent=testReport
      ? "TEST ledger only. Settlement and revenue are unverified."
      : report.rows.length
      ? "Provisional ledger activity. Verify settlement and exclude any test activity before recognizing revenue."
      : "No successful online entries or recorded manual receipts in this period.";
    exportButton.hidden=!report.ledger.length||!can("people.export");
  }

  function saveLedger(ledger,testReport){
    const escape=value=>{
      const text=String(value);
      const prefix=typeof value==="string"&&/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(text)?"'":"";
      return '"'+prefix+text.replace(/"/g,'""')+'"';
    };
    const rows=[["Event time UTC","Book","Event","Status","Currency","Amount cents","Net cents","Category","Plan","Lead source"],
      ...ledger.map(e=>[e.at,e.book,e.event,e.status,e.currency,e.amount,e.net,e.category,e.plan,e.source])];
    const csv=rows.map(row=>row.map(escape).join(",")).join("\r\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
    const link=tag("a");
    link.href=url;
    link.download=(testReport?"test-billing-":"billing-")+billingFrom.value+"-to-"+billingThrough.value+".csv";
    link.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  async function runBilling(event){
    event.preventDefault();
    const exporting=event.currentTarget===exportButton;
    if(exporting&&(exportButton.hidden||!can("people.export")))return;
    resetBilling();
    if(!canReadBilling()){billingPanel.hidden=true;return;}
    const days=(billingThrough.valueAsNumber-billingFrom.valueAsNumber)/86400000;
    if(!Number.isInteger(days)||days<0||days>365){
      billingStatus.textContent="Choose a start date and an end date up to 365 days later.";
      return;
    }
    const task=billingTasks.begin();
    if(!task)return;
    const button=billingForm.querySelector("button");
    button.disabled=true;
    billingStatus.textContent="Loading billing report…";
    try{
      const {data,error}=await client.rpc("owner_billing_report",{
        p_from:billingFrom.value,p_through:billingThrough.value,p_export:exporting
      });
      if(!billingTasks.current(task))return;
      if(error||!canReadBilling()||(exporting&&!can("people.export")))throw Error("Billing unavailable");
      renderBilling(data);
      if(exporting&&data.ledger.length)saveLedger(data.ledger,data.test_only===true);
    }catch{
      if(billingTasks.current(task))billingStatus.textContent="Billing report unavailable. Check your access and try again.";
    }finally{
      if(billingTasks.current(task)){
        button.disabled=false;
        if(!canReadBilling()){resetBilling();resetRoster();billingPanel.hidden=true;}
      }
    }
  }
  billingForm?.addEventListener("input",resetBilling);
  billingForm?.addEventListener("submit",runBilling);
  exportButton?.addEventListener("click",runBilling);
  rosterButton?.addEventListener("click",toggleRoster);

  function clear(){
    for(const id of ["executive-pulse-metrics","executive-funnel","executive-programs","executive-detail",
      "executive-reconciliation","executive-checkins","executive-status"])el(id)?.replaceChildren();
    for(const id of ["executive-detail","executive-reconciliation","executive-checkins"])if(el(id))el(id).hidden=true;
  }

  async function load(){
    if(loading)return;
    const task=tasks.begin();
    if(!task)return;
    loading=true;
    clear();
    el("executive-status").textContent="Loading reports…";
    try{
      const [metrics,funnel,performance]=await Promise.all([
        client.from("admin_platform_health_metrics").select("*").maybeSingle(),
        client.from("admin_conversion_funnel").select("*").order("stage_order"),
        client.from("admin_program_performance").select("*").order("program_name")
      ]);
      if(!tasks.current(task)||!can("analytics.view"))return;
      const report=await readReport(task,performance.data||[]);
      if(!tasks.current(task)||!can("analytics.view"))return;
      if(!metrics.error)renderMetrics(metrics.data||{},report);
      else renderMetrics({paid_enrollments:"—",open_client_assignments:"—",average_course_progress:null,
        active_challenge_enrollments:"—",connected_health_sources:"—",companion_reviews_open:"—",blocked_notification_deliveries:"—"},report);
      const distinct=new Set(report.members.map(m=>m.primary_contact_id)).size;
      renderFunnel((funnel.data||[]).map(stage=>stage.stage_name==="Active Members"?
        {...stage,stage_name:"Unique active members",stage_count:distinct}:stage));
      renderPrograms(report);
      renderCheckins(report);
      el("executive-status").textContent=[metrics,funnel,performance].some(r=>r.error)?"Some platform metrics are unavailable.":"";
    }catch{
      if(tasks.current(task)){
        clear();
        el("executive-status").textContent="Reports could not be loaded. Refresh Pulse to try again.";
      }
    }finally{
      if(tasks.current(task))loading=false;
    }
  }

  function teardown(){
    resetBilling();
    resetRoster();
    if(billingPanel)billingPanel.hidden=true;
    tasks.cancel();
    clear();
    loading=false;
    if(startupTimer!==null)window.clearTimeout(startupTimer);
    startupTimer=null;
  }

  function initialize(){
    initializeBilling();
    if(startupTimer!==null)window.clearTimeout(startupTimer);
    startupTimer=null;
    load();
  }

  el("executive-pulse-refresh")?.addEventListener("click",load);
  document.addEventListener("ra:staff-access-reset",teardown);
  document.addEventListener("ra:dashboard-loaded",initialize);
  document.addEventListener("ra:permissions-loaded",()=>{
    teardown();
    if(can("analytics.view"))initialize();
  });
  startupTimer=window.setTimeout(initialize,900);
})();
