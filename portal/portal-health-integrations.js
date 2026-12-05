(() => {
  "use strict";
  const portal=window.RA_PORTAL;
  if(!portal)return;
  const client=portal.authClient;
  const el=(id)=>document.getElementById(id);

  let activeContactId=null;
  let metricRows=[];
  let metricsOpen=false;
  let review=null;
  let permissionsRefreshing=false;
  let progressAssets;
  const preloadedProgress=window.RVAClientProgress;

  function installReview(){
    const template=el("client-health-review-extension");
    const [section,overview,metrics]=template.content.cloneNode(true).children;
    const panel=el("client-health-review-panel");
    const toggle=el("client-health-review-toggle");
    const heading=toggle.closest(".client-health-review-head");
    toggle.setAttribute("aria-controls",panel.id);
    toggle.setAttribute("aria-expanded","false");
    section.firstElementChild.append(toggle);
    heading.remove();
    metrics.firstElementChild.after(el("client-health-review-summary"),el("client-health-review-list"));
    panel.append(overview,metrics);
    section.append(panel);
    el("client-health-integrations-section").before(section);
  }

  function loadProgressRenderer(){
    if(preloadedProgress?.render)return Promise.resolve(preloadedProgress);
    if(!progressAssets){
      const style=document.createElement("link");
      style.rel="stylesheet";
      style.href="/member/client-progress.css?v=1";
      const script=document.createElement("script");
      script.src="/member/client-progress.js?v=1";
      const load=(asset)=>new Promise((resolve,reject)=>{
        asset.addEventListener("load",resolve,{once:true});
        asset.addEventListener("error",reject,{once:true});
        document.head.append(asset);
      });
      progressAssets=Promise.all([load(style),load(script)]).then(()=>{
        if(!window.RVAClientProgress?.render)throw new Error("Progress renderer is unavailable");
        return window.RVAClientProgress;
      }).catch((error)=>{
        progressAssets=null;
        style.remove();
        script.remove();
        throw error;
      });
    }
    return progressAssets;
  }

  function reviewSession(){
    const session=portal.captureStaffSession();
    return activeContactId&&!permissionsRefreshing&&portal.isStaffSessionCurrent(session)&&
      portal.hasPermission?.("coaching.view")&&portal.hasPermission("health.private.view") ? session : null;
  }

  function reviewCurrent(context){
    return context===review&&context.contactId===activeContactId&&
      portal.isStaffSessionCurrent(context.session)&&Boolean(reviewSession());
  }

  function closeHealthReview(){
    review=null;
    const panel=el("client-health-review-panel");
    panel.classList.add("hidden");
    panel.removeAttribute("aria-busy");
    const toggle=el("client-health-review-toggle");
    toggle.textContent="Review Progress";
    toggle.setAttribute("aria-expanded","false");
    const metrics=el("client-health-review-metrics");
    metrics.open=false;
    metrics.hidden=true;
    el("client-health-review-overview").replaceChildren();
    el("client-health-review-summary").replaceChildren();
    el("client-health-review-list").replaceChildren();
    portal.showStatus(el("client-health-review-metric-status"),"");
    portal.showStatus(el("client-health-review-status"),"");
  }

  function updateReviewVisibility(){
    const allowed=Boolean(reviewSession());
    if(!allowed)closeHealthReview();
    el("client-health-review-section").classList.toggle("hidden",!allowed);
    el("client-health-review-toggle").disabled=!allowed;
  }

  function title(value){
    return String(value||"").replaceAll("_"," ").replace(/\b\w/g,(m)=>m.toUpperCase());
  }

  function setMetricStatus(message,type=""){
    portal.showStatus(el("client-health-metrics-status"),message,type);
  }

  async function loadSummary(contactId){
    const {data,error}=await client
      .from("admin_client_health_integration_summary")
      .select("*")
      .eq("contact_id",contactId)
      .maybeSingle();

    if(error){
      console.error("Health integration summary failed",error);
      return;
    }

    const section=el("client-health-integrations-section");
    if(!data){
      section.classList.add("hidden");
      return;
    }

    section.classList.remove("hidden");
    const connected=Number(data.connected_providers||0);
    const attention=Number(data.connections_needing_attention||0);
    el("client-health-integrations-chip").textContent=connected+" Connected";
    el("client-connected-providers").textContent=String(connected);
    el("client-health-attention").textContent=String(attention);
    el("client-health-last-sync").textContent=data.last_successful_sync_at
      ? portal.formatDate(data.last_successful_sync_at,true)
      : "None";
    el("client-health-observations").textContent=String(data.observations_24h||0);
  }

  function reviewValue(row){
    if(row.latest_value!==null&&row.latest_value!==undefined){
      return String(row.latest_value)+(row.latest_unit?" "+row.latest_unit:"");
    }
    if(row.latest_boolean===true)return "Yes";
    if(row.latest_boolean===false)return "No";
    return "No data yet";
  }

  function reviewChange(row){
    if(row.absolute_change===null||row.absolute_change===undefined)return "No 30-day comparison";
    const n=Number(row.absolute_change);
    const prefix=n>0?"+":"";
    return "30-day change "+prefix+String(row.absolute_change)+(row.latest_unit?" "+row.latest_unit:"");
  }

  function renderHealthReview(healthReviewRows,context){
    const summary=el("client-health-review-summary");
    const list=el("client-health-review-list");
    summary.replaceChildren();
    list.replaceChildren();

    const visible=healthReviewRows.length;
    const withData=healthReviewRows.filter((row)=>row.latest_value!==null&&row.latest_value!==undefined||row.latest_boolean!==null&&row.latest_boolean!==undefined).length;
    const highlighted=healthReviewRows.filter((row)=>row.tracking_mode==="highlighted").length;
    const readings=healthReviewRows.reduce((sum,row)=>sum+Number(row.reading_count||0),0);

    [
      ["Visible Metrics",visible],
      ["With Data",withData],
      ["Highlighted",highlighted],
      ["30-Day Readings",readings]
    ].forEach(([label,value])=>{
      const card=document.createElement("div");
      const s=document.createElement("span");s.textContent=label;
      const b=document.createElement("strong");b.textContent=String(value);
      card.append(s,b);summary.append(card);
    });

    if(!healthReviewRows.length){
      list.innerHTML='<div class="drawer-empty">No Health & Progress metrics are visible for this client.</div>';
      return;
    }

    healthReviewRows.forEach((row)=>{
      const card=document.createElement("article");
      card.className="client-health-review-card"+(row.tracking_mode==="highlighted"?" highlighted":"");

      const top=document.createElement("div");
      top.className="client-health-review-card-top";
      const copy=document.createElement("div");
      const label=document.createElement("strong");label.textContent=row.label;
      const meta=document.createElement("span");
      meta.textContent=[title(row.category),row.tracking_mode==="highlighted"?"Highlighted":"Available"].join(" · ");
      copy.append(label,meta);
      const value=document.createElement("b");value.textContent=reviewValue(row);
      top.append(copy,value);

      const detail=document.createElement("div");
      detail.className="client-health-review-detail";
      const change=document.createElement("span");change.textContent=reviewChange(row);
      const source=document.createElement("span");
      source.textContent=row.latest_at
        ?[title(row.latest_source||"recorded"),portal.formatDate(row.latest_at,true)].join(" · ")
        :"Awaiting first measurement";
      const count=document.createElement("span");
      count.textContent=Number(row.reading_count||0)+" reading"+(Number(row.reading_count||0)===1?"":"s")+" in 30 days";
      detail.append(change,source,count);

      const actions=document.createElement("div");
      actions.className="client-health-review-actions";
      const trend=document.createElement("button");
      trend.type="button";trend.className="secondary-button compact-action";
      trend.textContent="View 30-Day History";
      trend.disabled=Number(row.reading_count||0)<1;
      trend.addEventListener("click",()=>openHealthTrend(row,trend,history,context));
      actions.append(trend);

      const history=document.createElement("div");
      history.className="client-health-review-history hidden";
      history.dataset.historyMetric=row.metric_key;

      card.append(top,detail,actions,history);
      list.append(card);
    });
  }

  async function loadConfiguredMetrics(context){
    const status=el("client-health-review-metric-status");
    portal.showStatus(status,"Loading configured metrics…");
    try{
      const {data,error}=await client.rpc("admin_get_client_health_progress_review",{
        p_contact_id:context.contactId,
        p_days:30
      });
      if(!reviewCurrent(context))return;
      if(error)throw error;
      renderHealthReview(data||[],context);
      portal.showStatus(status,"");
    }catch{
      if(reviewCurrent(context))portal.showStatus(status,"Configured metric history could not be loaded.","error");
    }
  }

  async function openHealthTrend(row,button,history,context){
    if(!reviewCurrent(context))return;

    if(!history.classList.contains("hidden")){
      history.classList.add("hidden");
      button.textContent="View 30-Day History";
      return;
    }

    button.disabled=true;
    button.textContent="Loading…";
    const status=el("client-health-review-metric-status");
    portal.showStatus(status,"");
    try{
      const {data,error}=await client.rpc("admin_get_client_health_metric_trend",{
        p_contact_id:context.contactId,
        p_metric_key:row.metric_key,
        p_days:30
      });
      if(!reviewCurrent(context))return;
      if(error)throw error;
      history.replaceChildren();
      const rows=data||[];
      if(!rows.length){
        history.innerHTML='<div class="drawer-empty">No readings in the last 30 days.</div>';
      }else{
        rows.forEach((point)=>{
          const item=document.createElement("div");
          item.className="client-health-history-row";
          const when=document.createElement("span");when.textContent=portal.formatDate(point.measured_at,true);
          const value=document.createElement("strong");
          value.textContent=point.value_numeric!==null&&point.value_numeric!==undefined
            ?String(point.value_numeric)+(point.unit?" "+point.unit:"")
            :(point.value_boolean===true?"Yes":point.value_boolean===false?"No":"—");
          const source=document.createElement("small");source.textContent=title(point.source||"recorded");
          item.append(when,value,source);history.append(item);
        });
      }
      history.classList.remove("hidden");
      button.textContent="Hide 30-Day History";
    }catch{
      if(!reviewCurrent(context))return;
      button.textContent="View 30-Day History";
      portal.showStatus(status,"This metric history could not be loaded.","error");
    }finally{
      if(reviewCurrent(context))button.disabled=false;
    }
  }

  async function toggleHealthReview(){
    if(review){closeHealthReview();return;}
    const session=reviewSession();
    if(!session){updateReviewVisibility();return;}
    const context={contactId:activeContactId,session};
    review=context;

    const panel=el("client-health-review-panel");
    panel.classList.remove("hidden");
    panel.setAttribute("aria-busy","true");
    const toggle=el("client-health-review-toggle");
    toggle.textContent="Hide Progress Review";
    toggle.setAttribute("aria-expanded","true");
    const status=el("client-health-review-status");
    portal.showStatus(status,"Loading client progress…");

    try{
      const today=new Date();
      const date=[today.getFullYear(),String(today.getMonth()+1).padStart(2,"0"),String(today.getDate()).padStart(2,"0")].join("-");
      const {data,error}=await client.rpc("get_coaching_client_progress",{
        p_contact_id:context.contactId,
        p_days:30,
        p_end_date:date,
        p_time_zone:Intl.DateTimeFormat().resolvedOptions().timeZone||"UTC"
      });
      if(!reviewCurrent(context))return;
      if(error)throw error;
      if(!Array.isArray(data?.weight)||!Array.isArray(data?.habits)||!data.nutrition)throw new Error("Incomplete progress response");
      const renderer=await loadProgressRenderer();
      if(!reviewCurrent(context))return;
      renderer.render(el("client-health-review-overview"),data,{headingLevel:4});
      portal.showStatus(status,"");
      el("client-health-review-metrics").hidden=false;
      void loadConfiguredMetrics(context);
    }catch(error){
      if(!reviewCurrent(context))return;
      el("client-health-review-overview").replaceChildren();
      portal.showStatus(status,error?.code==="42501"
        ?"You don’t have access to this client’s progress."
        :"Client progress could not be loaded. Please try again.","error");
    }finally{
      if(reviewCurrent(context))panel.removeAttribute("aria-busy");
    }
  }

  function metricGroup(row){
    if(row.program_tracking_mode!=="hidden")return "standard";
    if(row.category==="clinical_optional")return "clinical";
    return "additional";
  }

  function renderMetricSummary(){
    const target=el("client-health-metrics-summary");
    target.replaceChildren();
    const visible=metricRows.filter((row)=>row.tracking_mode!=="hidden");
    const highlighted=metricRows.filter((row)=>row.tracking_mode==="highlighted");
    const manual=visible.filter((row)=>row.allow_manual);
    const overrides=metricRows.filter((row)=>row.client_override);
    [
      ["Visible",visible.length],
      ["Highlighted",highlighted.length],
      ["Manual Entry",manual.length],
      ["Client Overrides",overrides.length]
    ].forEach(([label,value])=>{
      const item=document.createElement("div");
      const span=document.createElement("span");span.textContent=label;
      const strong=document.createElement("strong");strong.textContent=String(value);
      item.append(span,strong);target.append(item);
    });
  }

  function metricRowElement(row){
    const item=document.createElement("article");
    item.className="client-health-metric-row";
    item.dataset.metricKey=row.metric_key;

    const identity=document.createElement("div");
    identity.className="client-health-metric-identity";
    const name=document.createElement("strong");name.textContent=row.label;
    const meta=document.createElement("span");
    meta.textContent=[
      title(row.category),
      row.unit||null,
      row.client_override?"Client override":"Program default"
    ].filter(Boolean).join(" · ");
    const use=document.createElement("small");
    use.textContent=row.coaching_use||"Descriptive health/progress tracking.";
    identity.append(name,meta,use);

    const controls=document.createElement("div");
    controls.className="client-health-metric-controls";

    const modeLabel=document.createElement("label");
    const modeTitle=document.createElement("span");modeTitle.textContent="Visibility";
    const mode=document.createElement("select");
    mode.dataset.healthField="tracking_mode";
    [
      ["hidden","Hidden"],
      ["available","Available"],
      ["highlighted","Highlighted"]
    ].forEach(([value,label])=>{
      const option=document.createElement("option");
      option.value=value;option.textContent=label;mode.append(option);
    });
    mode.value=row.tracking_mode||"hidden";
    modeLabel.append(modeTitle,mode);

    const sourceLabel=document.createElement("label");
    const sourceTitle=document.createElement("span");sourceTitle.textContent="Preferred Source";
    const source=document.createElement("select");
    source.dataset.healthField="source_preference";
    [
      ["connected","Connected Device"],
      ["manual","Manual Entry"],
      ["connected_or_manual","Connected or Manual"]
    ].forEach(([value,label])=>{
      const option=document.createElement("option");
      option.value=value;option.textContent=label;source.append(option);
    });
    source.value=row.source_preference||"connected_or_manual";
    sourceLabel.append(sourceTitle,source);

    const orderLabel=document.createElement("label");
    const orderTitle=document.createElement("span");orderTitle.textContent="Order";
    const order=document.createElement("input");
    order.type="number";order.min="0";order.max="999";order.step="1";
    order.dataset.healthField="display_order";
    order.value=String(row.display_order??row.program_display_order??100);
    orderLabel.append(orderTitle,order);

    const manualLabel=document.createElement("label");
    manualLabel.className="client-health-manual-toggle";
    const manual=document.createElement("input");
    manual.type="checkbox";manual.dataset.healthField="allow_manual";
    manual.checked=Boolean(row.allow_manual);
    const manualCopy=document.createElement("span");manualCopy.textContent="Allow manual entry";
    manualLabel.append(manual,manualCopy);

    controls.append(modeLabel,sourceLabel,orderLabel,manualLabel);

    const actions=document.createElement("div");
    actions.className="client-health-metric-actions";
    const save=document.createElement("button");
    save.type="button";save.className="primary-button compact-action";
    save.textContent="Save";
    const reset=document.createElement("button");
    reset.type="button";reset.className="secondary-button compact-action";
    reset.textContent="Use Program Default";
    reset.disabled=!row.client_override;
    actions.append(save,reset);

    const locked=!row.can_edit;
    controls.querySelectorAll("select,input").forEach((node)=>node.disabled=locked);
    save.disabled=locked;
    reset.disabled=locked||!row.client_override;

    save.addEventListener("click",()=>saveMetricOverride(item,row.metric_key,save));
    reset.addEventListener("click",()=>clearMetricOverride(row.metric_key,reset));

    item.append(identity,controls,actions);
    return item;
  }

  function renderMetrics(){
    renderMetricSummary();
    const target=el("client-health-metrics-list");
    target.replaceChildren();

    const groups=[
      ["standard","Standard for this program"],
      ["additional","Additional metrics"],
      ["clinical","Optional clinical readings"]
    ];

    groups.forEach(([key,label])=>{
      const rows=metricRows.filter((row)=>metricGroup(row)===key);
      if(!rows.length)return;
      const section=document.createElement("section");
      section.className="client-health-metric-group";
      const heading=document.createElement("div");
      heading.className="client-health-metric-group-head";
      const strong=document.createElement("strong");strong.textContent=label;
      const count=document.createElement("span");count.textContent=rows.length+" metric"+(rows.length===1?"":"s");
      heading.append(strong,count);
      section.append(heading);
      rows.forEach((row)=>section.append(metricRowElement(row)));
      target.append(section);
    });

    if(!metricRows.length){
      target.innerHTML='<div class="drawer-empty">No Health & Progress metrics are available.</div>';
    }
  }

  async function loadMetricConfiguration(){
    if(!activeContactId)return;
    setMetricStatus("Loading health metric configuration...");
    const {data,error}=await client.rpc("admin_get_client_health_metric_configuration",{
      p_contact_id:activeContactId
    });
    if(error){
      metricRows=[];
      renderMetrics();
      setMetricStatus(error.message,"error");
      return;
    }
    metricRows=data||[];
    renderMetrics();
    const editable=metricRows.some((row)=>row.can_edit);
    setMetricStatus(
      editable
        ?"Client-specific changes override this program's defaults until reset."
        :"You can review this client's metric configuration, but your role cannot change plan overrides."
    );
  }

  async function saveMetricOverride(item,metricKey,button){
    if(!activeContactId)return;
    const field=(name)=>item.querySelector('[data-health-field="'+name+'"]');
    const orderRaw=field("display_order").value;
    const payload={
      p_contact_id:activeContactId,
      p_metric_key:metricKey,
      p_tracking_mode:field("tracking_mode").value,
      p_allow_manual:field("allow_manual").checked,
      p_source_preference:field("source_preference").value,
      p_display_order:orderRaw===""?null:Number(orderRaw),
      p_notes:null
    };
    const old=button.textContent;button.disabled=true;button.textContent="Saving...";
    setMetricStatus("Saving client health metric override...");
    const {error}=await client.rpc("set_client_health_metric_override",payload);
    button.textContent=old;button.disabled=false;
    if(error){
      setMetricStatus(error.message,"error");
      return;
    }
    await portal.logActivity(
      activeContactId,
      "health_metric_override_updated",
      "Health metric tracking updated",
      metricKey+" · "+payload.p_tracking_mode,
      {
        metric_key:metricKey,
        tracking_mode:payload.p_tracking_mode,
        allow_manual:payload.p_allow_manual,
        source_preference:payload.p_source_preference,
        display_order:payload.p_display_order
      }
    );
    setMetricStatus("Health metric setting saved.","success");
    await loadMetricConfiguration();
  }

  async function clearMetricOverride(metricKey,button){
    if(!activeContactId)return;
    const old=button.textContent;button.disabled=true;button.textContent="Resetting...";
    setMetricStatus("Restoring program default...");
    const {error}=await client.rpc("clear_client_health_metric_override",{
      p_contact_id:activeContactId,
      p_metric_key:metricKey
    });
    button.textContent=old;
    if(error){
      button.disabled=false;
      setMetricStatus(error.message,"error");
      return;
    }
    await portal.logActivity(
      activeContactId,
      "health_metric_override_cleared",
      "Health metric restored to program default",
      metricKey,
      {metric_key:metricKey}
    );
    setMetricStatus("Program default restored.","success");
    await loadMetricConfiguration();
  }

  async function toggleMetrics(){
    metricsOpen=!metricsOpen;
    const panel=el("client-health-metrics-panel");
    panel.classList.toggle("hidden",!metricsOpen);
    el("client-health-metrics-toggle").textContent=metricsOpen?"Hide Health Metrics":"Manage Health Metrics";
    if(metricsOpen)await loadMetricConfiguration();
  }

  document.addEventListener("ra:contact-opened",(event)=>{
    activeContactId=event.detail.contactId;
    metricsOpen=false;
    el("client-health-metrics-panel").classList.add("hidden");
    el("client-health-metrics-toggle").textContent="Manage Health Metrics";
    closeHealthReview();
    updateReviewVisibility();
    loadSummary(activeContactId);
  });

  function clearReviewContact(){
    activeContactId=null;
    updateReviewVisibility();
  }

  document.addEventListener("ra:contact-opening",clearReviewContact);
  document.addEventListener("ra:staff-access-reset",clearReviewContact);
  document.addEventListener("ra:contact-closed",()=>{
    clearReviewContact();
    metricRows=[];
    metricsOpen=false;
    el("client-health-integrations-section").classList.add("hidden");
    el("client-health-metrics-panel").classList.add("hidden");
    el("client-health-metrics-list").replaceChildren();
    setMetricStatus("");
  });

  function suspendReview(){
    permissionsRefreshing=true;
    updateReviewVisibility();
  }

  document.addEventListener("ra:staff-access-refreshing",suspendReview);
  document.addEventListener("ra:staff-access-unavailable",suspendReview);
  document.addEventListener("ra:permissions-refresh",suspendReview);
  document.addEventListener("ra:permissions-loaded",()=>{
    permissionsRefreshing=false;
    updateReviewVisibility();
  });

  installReview();
  el("client-health-metrics-toggle").addEventListener("click",toggleMetrics);
  el("client-health-review-toggle").addEventListener("click",toggleHealthReview);
})();
