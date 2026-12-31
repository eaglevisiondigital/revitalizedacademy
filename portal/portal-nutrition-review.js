(function createReview(meals){
  "use strict";
  const portal=window.RA_PORTAL;
  if(!portal?.authClient)return;
  const client=portal.authClient;
  const preferences=(name,args)=>window.RVADiaryPreferences?.rpc(client,name,args) ?? client.rpc(name,args);
  const reviewPanel=meals?.panel||document.getElementById("client-nutrition-review-panel");
  if(!reviewPanel)return;
  const el=(id)=>{
    if(!meals)return document.getElementById(id);
    if(id==="client-nutrition-review-panel")return reviewPanel;
    return reviewPanel.querySelector("#"+id.replace("client-nutrition-","meal-nutrition-"));
  };

  let contactId=meals?.contactId||null;
  let open=false;
  let requestSequence=0;
  let permissionsRefreshing=false;
  let loadedContext=null;
  let pendingMutation=null;
  const localDateIso=(d=new Date())=>{
    const y=d.getFullYear();
    const m=String(d.getMonth()+1).padStart(2,"0");
    const day=String(d.getDate()).padStart(2,"0");
    return y+"-"+m+"-"+day;
  };
  let date=meals?.day.date||localDateIso();
  let data={items:[],totals:{}};
  let targetRows=[];
  let trendData={days:7,logged_days:0,series:[],averages:{}};
  let trendDays=meals?.trendDays||7;

  const title=(v)=>String(v||"").replaceAll("_"," ").replace(/\b\w/g,(m)=>m.toUpperCase());
  const fmt=(v,d=1)=>Number(v).toLocaleString(undefined,{maximumFractionDigits:d});
  const hasValue=(v)=>typeof v==="number"&&Number.isFinite(v);
  const canReview=()=>Boolean(contactId&&!permissionsRefreshing&&(!meals||meals.current())&&portal.hasPermission?.("health.private.view"));

  // A scoped target response can explicitly grant or deny a coach override.
  // Legacy reads do not provide that flag and still require plan.override.
  function canOverride(){
    if (targetRows.some(row => typeof row.can_override === "boolean")) {
      return targetRows.every(row => row.can_override === true) &&
        (portal.hasPermission?.("plan.override") ||
          (portal.hasPermission?.("coaching.view") && portal.hasPermission?.("health.progress.manage")));
    }
    return Boolean(portal.hasPermission?.("plan.override"));
  }

  function currentContext(context,needsOverride=false){
    if(meals&&!meals.current())return false;
    if(!canReview()){updateVisibility();return false;}
    const current=context&&context.sequence===requestSequence&&context.contact===contactId&&
      context.date===date&&context.days===trendDays&&open;
    if(current&&needsOverride&&!canOverride()){
      clearReview();
      return false;
    }
    return Boolean(current);
  }

  function formatDateOnly(value){
    if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return "Date unavailable";
    const local=new Date(value+"T12:00:00");
    if(localDateIso(local)!==value)return "Date unavailable";
    return new Intl.DateTimeFormat("en-US",{month:"short",day:"numeric",year:"numeric"}).format(local);
  }

  function status(message,type=""){
    const node=el("client-nutrition-review-status");
    if(node)portal.showStatus(node,message,type);
  }

  function textNode(tag,text,className){
    const node=document.createElement(tag);
    node.textContent=text;
    if(className)node.className=className;
    return node;
  }

  function assigned(row){
    return row.source!=="program_reference"&&[row.minimum,row.target,row.maximum].some(hasValue);
  }

  function sourceLabel(row){
    if(row.source==="program_reference")return "General reference only · No assigned target";
    if(!assigned(row))return row.source==="coach"?"Empty coach override · No assigned target":"No assigned target";
    return ({coach:"Coach override",program:"Assigned program",member:"Member",system:"System"})[row.source]||
      "Configured target";
  }

  function amount(value,row){
    return hasValue(value)?(fmt(value,6)+" "+(row.unit||"")).trim():"No data";
  }

  function goalText(row){
    if(!assigned(row))return sourceLabel(row);
    return [hasValue(row.minimum)?"Min "+amount(row.minimum,row):null,
      hasValue(row.target)?"Target "+amount(row.target,row):null,
      hasValue(row.maximum)?"Max "+amount(row.maximum,row):null].filter(Boolean).join(" · ");
  }

  function inRange(value,row){
    return (!hasValue(row.minimum)||value>=row.minimum)&&(!hasValue(row.maximum)||value<=row.maximum);
  }

  function dayComparison(row){
    const value=data.totals?.[row.nutrient_key];
    const detail=[amount(value,row)];
    if(!hasValue(value))return detail[0];
    // The server sums reported values. Missing values in other foods are
    // not zero and a plain-water entry only contributes measured water.
    if(data.items?.some(item=>item.meal_slot!=="water"&&!hasValue(item.nutrients?.[row.nutrient_key]))){
      detail.push("Partial data");
    }
    if(assigned(row)){
      if(hasValue(row.target)&&row.target>0)detail.push(fmt(value/row.target*100)+"% of target");
      if(row.target===0)detail.push(value===0?"At target":"Above target");
      if(hasValue(row.minimum)&&value<row.minimum)detail.push("Below minimum");
      else if(hasValue(row.maximum)&&value>row.maximum)detail.push("Above maximum");
      else if(hasValue(row.minimum)||hasValue(row.maximum))detail.push("Within range");
    }
    return detail.join(" · ");
  }

  function trendComparison(row){
    if(!assigned(row))return "";
    const values=trendData.series.map(point=>point.totals?.[row.nutrient_key]).filter(hasValue);
    if(!values.length)return "No data in range";
    const average=values.reduce((total,value)=>total+value,0)/values.length;
    const detail=["Average "+amount(average,row),values.length+" of "+trendData.series.length+" logged days measured"];
    if(hasValue(row.target)&&row.target>0)detail.push(fmt(average/row.target*100)+"% of current target");
    if(hasValue(row.minimum)||hasValue(row.maximum)){
      const count=values.filter(value=>inRange(value,row)).length;
      detail.push(count+" of "+values.length+" within current range");
    }
    return detail.join(" · ");
  }

  function nutrientPanel(totals,daily){
    const panel=document.createElement("details");
    panel.className="client-nutrition-panel";
    panel.append(textNode("summary",daily?"All nutrients · Daily totals":"All nutrients · This item"));
    // Build the full catalog only for an expanded item.
    panel.addEventListener("toggle",()=>{
      if(!panel.open||panel.childElementCount>1||!currentContext(loadedContext))return;
      const filter=document.createElement("input");
      filter.type="search";
      filter.placeholder="Search nutrients";
      filter.setAttribute("aria-label","Search nutrients");
      const list=document.createElement("div");
      const renderRows=()=>{
        const query=filter.value.trim().toLowerCase();
        list.replaceChildren();
        for(const row of targetRows){
          if(![row.name,row.category,row.nutrient_key].join(" ").toLowerCase().includes(query))continue;
          const line=textNode("div","","client-nutrition-review-row");
          line.append(textNode("strong",row.name),textNode("span",daily?dayComparison(row):amount(totals[row.nutrient_key],row)));
          if(daily)line.append(textNode("small",goalText(row)));
          list.append(line);
        }
        if(!list.children.length)list.append(textNode("p","No matching nutrients."));
      };
      filter.addEventListener("input",renderRows);
      panel.append(filter,list);
      renderRows();
    });
    return panel;
  }

  function macroSplit(values){
    // Standard 4/4/9 factors express the percentage of macro energy only.
    // Never substitute this estimate for the source's reported calories.
    const grams=[values.protein_g,values.carbohydrate_g,values.fat_g];
    if(!grams.every(hasValue))return null;
    const energy=grams.map((g,i)=>g*(i===2?9:4));
    const total=energy.reduce((sum,n)=>sum+n,0);
    return total>0?energy.map(n=>fmt(n/total*100)+"%").join(" / "):null;
  }

  function renderSummary(){
    const root=el("client-nutrition-review-summary");
    if(!root)return;
    root.replaceChildren();
    const totals=data?.totals||{};
    const metrics=[
      ["Calories",totals.energy_kcal,"kcal",0],
      ["Protein",totals.protein_g,"g",1],
      ["Carbohydrates",totals.carbohydrate_g,"g",1],
      ["Fat",totals.fat_g,"g",1],
      ["Fiber",totals.fiber_g,"g",1],
      ["Water",totals.water_g,"g",1]
    ];
    metrics.forEach(([label,value,unit,digits])=>{
      const card=document.createElement("div");
      const s=document.createElement("span");s.textContent=label;
      const b=document.createElement("strong");
      b.textContent=hasValue(value)?fmt(value,digits)+" "+unit:"—";
      card.append(s,b);root.append(card);
    });
  }

  // Nutrition access alone does not authorize this log. Both the drawer and
  // Meals request the selected day only when the coach opens this section.
  function bowelPanel(context){
    const panel=textNode("details","","client-nutrition-panel");
    panel.dataset.bowelReview="";
    panel.append(textNode("summary","Bowel movements"));
    const list=textNode("div","");
    list.setAttribute("aria-live","polite");
    panel.append(list);
    let request=0;
    panel.addEventListener("toggle",async()=>{
      const id=++request;
      const current=()=>id===request&&panel.open&&loadedContext===context&&currentContext(context);
      list.replaceChildren();
      if(!current())return;
      list.textContent="Loading entries…";
      try{
        const {data:day,error}=await client.rpc("coach_get_bowel_day",{
          p_contact_id:context.contact,p_date:context.date
        });
        if(!current())return;
        if(error?.code==="42501"){panel.remove();return;}
        if(error||!Array.isArray(day?.items))throw Error();
        const rows=day.items.map(entry=>{
          if(entry.log_date!==context.date||!/^([01]\d|2[0-3]):[0-5]\d/.test(entry.log_time))throw Error();
          const row=textNode("div","","client-nutrition-review-row");
          const time=entry.log_time.slice(0,5);
          row.append(textNode("b",entry.bristol_type==null?time:time+" · Bristol type "+entry.bristol_type));
          if(entry.note)row.append(textNode("div",entry.note));
          return row;
        });
        list.replaceChildren(textNode("small",formatDateOnly(context.date)+" · Member time · Read only"),...rows);
        if(!rows.length)list.append(textNode("span","No bowel movements logged for this day."));
      }catch{
        if(current())list.textContent="Could not load entries. Reopen to try again.";
      }
    });
    return panel;
  }

  function renderItems(){
    const root=el("client-nutrition-review-items");
    if(!root)return;
    root.replaceChildren();
    const rows=Array.isArray(data?.items)?data.items:[];
    const goals=Object.fromEntries(targetRows.filter(assigned).map(row=>[row.nutrient_key,row.target]));
    const loggedSplit=macroSplit(data.totals||{}),goalSplit=macroSplit(goals);
    if(loggedSplit||goalSplit){
      const split=textNode("div","","client-nutrition-review-row");
      split.append(textNode("strong","Protein / carbohydrate / fat"));
      if(loggedSplit)split.append(textNode("span","Logged · "+loggedSplit));
      if(goalSplit)split.append(textNode("span","Current targets · "+goalSplit));
      split.append(textNode("small","Approximate share of macro energy at 4 / 4 / 9 kcal per gram."));
      root.append(split);
    }
    if(targetRows.length)root.append(nutrientPanel(data.totals||{},true));
    if(!rows.length){
      root.append(textNode("div","No nutrition items were logged for this day.","drawer-empty"));
      return;
    }

    const groups=new Map();
    rows.forEach((row)=>{
      const slot=row.meal_slot||"other";
      if(!groups.has(slot))groups.set(slot,[]);
      groups.get(slot).push(row);
    });

    ["breakfast","lunch","dinner","snack","supplement","water","other"].forEach((slot)=>{
      const items=groups.get(slot)||[];
      if(!items.length)return;

      const section=document.createElement("section");
      section.className="client-nutrition-review-group";
      const heading=document.createElement("h4");
      heading.textContent=title(slot);
      section.append(heading);

      items.forEach((row)=>{
        const item=document.createElement("div");
        item.className="client-nutrition-review-row";
        const copy=document.createElement("div");
        const name=document.createElement("strong");
        name.textContent=(row.brand?row.brand+" · ":"")+(row.label||"Nutrition item");
        const meta=document.createElement("span");
        meta.textContent=[
          hasValue(row.quantity)?fmt(row.quantity,2)+" serving"+(row.quantity===1?"":"s"):null,
          hasValue(row.quantity)&&hasValue(row.serving_quantity)&&row.serving_unit&&row.serving_unit!=="serving"
            ?fmt(row.quantity*row.serving_quantity,6)+" "+row.serving_unit:null,
          hasValue(row.nutrients?.energy_kcal)?fmt(row.nutrients.energy_kcal,0)+" kcal":null,
          hasValue(row.nutrients?.protein_g)?fmt(row.nutrients.protein_g,1)+"g protein":null,
          row.source?title(row.source):null
        ].filter(Boolean).join(" · ");
        copy.append(name,meta);
        if(row.note){
          const note=document.createElement("small");
          note.textContent=row.note;
          copy.append(note);
        }
        if(targetRows.length)copy.append(nutrientPanel(row.nutrients||{},false));
        item.append(copy);section.append(item);
      });

      root.append(section);
    });
  }

  function highlightEditor(context, canEdit) {
    const details = document.createElement("details");
    details.dataset.diaryHighlights = "";
    const body = document.createElement("div");
    const feedback = textNode("p", "");
    feedback.setAttribute("role", "status");
    details.append(textNode("summary", "Diary highlights"), body, feedback);

    const catalog = new Map(targetRows.map(row => [row.nutrient_key, row.name]));
    const defaults = ["energy_kcal", "protein_g", "fat_g", "carbohydrate_g",
      "potassium_mg", "calcium_mg", "vitamin_c_mg", "vitamin_b12_ug"].filter(key => catalog.has(key));
    const current = () => details.isConnected && currentContext(context) &&
      portal.hasPermission("coaching.view");
    const editable = () => current() && canEdit && !pendingMutation && currentContext(context, true);
    let loaded = false, draft = [], reset = false;
    function button(label, action, title) {
      const control = textNode("button", label, "secondary-button compact-action");
      control.type = "button";
      if (title) control.setAttribute("aria-label", title);
      control.addEventListener("click", () => {
        if (!editable()) return;
        feedback.textContent = "";
        action();
      });
      return control;
    }
    function draw(focusSelector) {
      body.replaceChildren(textNode("p", "Your client sees these nutrients at the top of the diary, in this order."));
      const list = document.createElement("ol");
      draft.forEach((key, index) => {
        const row = document.createElement("li");
        row.dataset.highlightKey = key;
        const name = catalog.get(key);
        row.append(textNode("strong", name));
        if (canEdit) {
          const move = delta => {
            const dest = index + delta;
            [draft[index], draft[dest]] = [draft[dest], draft[index]];
            reset = false;
            draw("li:nth-child(" + (dest+1) + ") button:not(:disabled)");
          };
          const up = button("Up", () => move(-1), "Move " + name + " up");
          const down = button("Down", () => move(1), "Move " + name + " down");
          up.disabled = index === 0;
          down.disabled = index === draft.length-1;
          const remove = button("Remove", () => {
            draft.splice(index,1);
            reset = false;
            draw("[data-highlight-add]");
          }, "Remove " + name);
          remove.dataset.highlightRemove = "";
          row.append(up, down, remove);
        }
        list.append(row);
      });
      body.append(list);
      if (!canEdit) return;
      const add = document.createElement("select");
      add.setAttribute("aria-label","Add a diary highlight");
      add.dataset.highlightAdd = "";
      add.append(new Option("Add a nutrient…",""));
      for (const [key, name] of catalog) if (!draft.includes(key)) add.append(new Option(name,key));
      add.disabled = add.options.length === 1;
      add.addEventListener("change", () => {
        if (!editable() || !catalog.has(add.value) || draft.includes(add.value)) return;
        draft.push(add.value);
        reset = false;
        feedback.textContent = "";
        draw("[data-highlight-add]");
      });
      const restore = button("Use defaults", () => {
        draft = [...defaults];
        reset = true;
        draw("[data-highlight-save]");
        feedback.textContent = "Save to restore the default order.";
      });
      restore.dataset.highlightReset = "";
      const save = button("Save highlights", saveHighlights);
      save.className = "primary-button compact-action";
      save.dataset.highlightSave = "";
      save.disabled = !draft.length && !reset;
      body.append(add,restore,save);
      if (save.disabled) feedback.textContent = "Choose a nutrient or use the defaults.";
      if (focusSelector) body.querySelector(focusSelector)?.focus();
    }
    async function saveHighlights() {
      const keys = reset ? [] : [...draft];
      pendingMutation = context;
      const controls = [...reviewPanel.querySelectorAll(".client-nutrition-targets :enabled")];
      controls.forEach(control => { control.disabled = true; });
      feedback.textContent = "Saving highlights…";
      try {
        const result = await preferences("coach_set_diary_highlights", {
          p_contact_id:context.contact, p_nutrient_keys:keys
        });
        if (!current() || !currentContext(context, true)) return;
        if (result.error || JSON.stringify(result.data) !== JSON.stringify(keys)) throw Error();
        feedback.textContent = "Diary highlights saved.";
      } catch {
        if (current()) feedback.textContent = "Couldn’t confirm the change. Reopen the review to check before trying again.";
      } finally {
        if (pendingMutation === context) {
          pendingMutation = null;
          if (current() && currentContext(context,true)) controls.forEach(control => { control.disabled = false; });
        }
      }
    }
    details.addEventListener("toggle", async () => {
      if (!details.open || !current() || loaded || pendingMutation) return;
      loaded = true;
      feedback.textContent = "Loading highlights…";
      try {
        const {data:keys,error} = await preferences("coach_get_diary_highlights", {p_contact_id:context.contact});
        if (!current() || pendingMutation) return;
        if (error || !Array.isArray(keys) || keys.some(key => !catalog.has(key)) ||
            new Set(keys).size !== keys.length) throw Error();
        draft = keys.length ? keys : [...defaults];
        reset = !keys.length;
        feedback.textContent = "";
        draw();
      } catch {
        if (!current()) return;
        loaded = false;
        feedback.textContent = "Couldn’t load highlights. Close and reopen this section to try again.";
      }
    });
    return details;
  }

  function renderTargets(){
    const root=el("client-nutrition-targets");
    if(!root)return;
    root.replaceChildren();
    const context=loadedContext;
    const canEdit=Boolean(currentContext(context)&&canOverride());
    context.canEdit=canEdit;
    if(portal.hasPermission?.("coaching.view"))root.append(highlightEditor(context,canEdit));
    const access=el("client-nutrition-target-access");
    if(access)access.textContent=canEdit?"Coach Override Enabled":"Read Only";

    const rows=(Array.isArray(targetRows)?targetRows:[]).filter((row)=>
      row.default_visible||row.source||hasValue(row.minimum)||hasValue(row.target)||hasValue(row.maximum)
    );
    if(!rows.length)root.append(textNode("div","No nutrition targets are configured for this client yet.","drawer-empty"));

    function targetEditor(row){
      const item=document.createElement("article");
      item.className="client-nutrition-target-row";
      item.dataset.nutrientKey=row.nutrient_key;
      const copy=document.createElement("div");
      const name=document.createElement("strong");name.textContent=row.name;
      const meta=document.createElement("span");
      meta.textContent=[sourceLabel(row),row.unit].filter(Boolean).join(" · ");
      copy.append(name,meta,textNode("span","Logged · "+dayComparison(row)));
      if(assigned(row))copy.append(textNode("span",trendComparison(row)));

      const fields=document.createElement("div");fields.className="client-nutrition-target-fields";
      [["minimum","Min"],["target","Target"],["maximum","Max"]].forEach(([key,label])=>{
        const wrap=document.createElement("label");
        const s=document.createElement("span");s.textContent=label;
        const input=document.createElement("input");
        input.type="number";input.min="0";input.step="any";
        input.setAttribute("aria-label",row.name+" "+label);
        input.value=assigned(row)&&hasValue(row[key])?row[key]:"";
        input.dataset.targetKey=key;
        input.disabled=!canEdit;
        wrap.append(s,input);fields.append(wrap);
      });

      const actions=document.createElement("div");actions.className="client-nutrition-target-actions";
      const save=document.createElement("button");save.type="button";save.className="primary-button compact-action";save.textContent="Save Override";save.disabled=!canEdit;
      save.addEventListener("click",()=>saveTarget(row,item,context));
      const clear=document.createElement("button");clear.type="button";clear.className="secondary-button compact-action";clear.textContent="Clear override";clear.disabled=!canEdit||row.source!=="coach";
      clear.addEventListener("click",()=>clearTarget(row,context));
      actions.append(save,clear);
      item.append(copy,fields,actions);
      return item;
    }
    for(const row of rows)root.append(targetEditor(row));
    const additional=targetRows.filter(row=>!rows.includes(row));
    if(!canEdit||!additional.length)return;
    const picker=document.createElement("select");
    picker.setAttribute("aria-label","Add nutrient target");
    picker.append(new Option("Add nutrient target…",""));
    for(const row of additional)picker.append(new Option(row.name+" · "+row.unit,row.nutrient_key));
    const chosen=document.createElement("div");
    picker.addEventListener("change",()=>{
      if(!currentContext(context,true)||pendingMutation)return;
      const row=additional.find(item=>item.nutrient_key===picker.value);
      chosen.replaceChildren();
      if(row)chosen.append(targetEditor(row));
    });
    root.append(picker,chosen);
  }

  async function saveTarget(row,item,context){
    if(!currentContext(context,true)||pendingMutation)return;
    const inputs=[...item.querySelectorAll("input")];
    const invalid=(message,input)=>{
      status(message,"error");
      input.setCustomValidity(message);
      input.reportValidity();
      input.setCustomValidity("");
    };
    const bad=inputs.find(input=>!input.checkValidity());
    if(bad)return invalid("Enter a non-negative number or leave the target blank.",bad);
    const value=(key)=>{
      const raw=item.querySelector('[data-target-key="'+key+'"]')?.value;
      if(raw===undefined||raw==="")return null;
      const n=Number(raw);return Number.isFinite(n)&&n>=0?n:null;
    };
    const payload={
      p_contact_id:context.contact,
      p_nutrient_key:row.nutrient_key,
      p_minimum:value("minimum"),
      p_target:value("target"),
      p_maximum:value("maximum")
    };
    const numbers=[payload.p_minimum,payload.p_target,payload.p_maximum].filter(hasValue);
    if(!numbers.length)return invalid("Enter a value or clear the override.",inputs[1]);
    if(numbers.some((v,i)=>i&&v<numbers[i-1]))return invalid("Minimum, target and maximum must be in ascending order.",inputs[0]);
    await mutateTarget(context,()=>client.rpc("admin_set_client_nutrient_target",payload),
      "Saving nutrient target...","Coach target saved.");
  }

  async function clearTarget(row,context){
    if(!currentContext(context,true)||pendingMutation)return;
    await mutateTarget(context,()=>client.rpc("admin_clear_client_nutrient_target",{
      p_contact_id:context.contact,
      p_nutrient_key:row.nutrient_key
    }),"Clearing override…","Override cleared. Underlying settings restored.");
  }

  async function mutateTarget(context,request,loadingMessage,successMessage){
    if(!currentContext(context,true)||pendingMutation)return;
    pendingMutation=context;
    el("client-nutrition-targets")?.querySelectorAll("input,button,select").forEach(node=>{node.disabled=true;});
    status(loadingMessage);
    try{
      const {error}=await request();
      if(!currentContext(context,true))return;
      if(error)throw error;
      if(meals)await meals.reload(successMessage);
      else await load(successMessage);
    }catch(error){
      if(!currentContext(context,true))return;
      clearReview();
      status(error.message||"The nutrient target could not be updated. Please reload the review.","error");
    }finally{
      if(pendingMutation===context)pendingMutation=null;
    }
  }

  function renderTrends(){
    const summary=el("client-nutrition-trends-summary");
    const root=el("client-nutrition-trends");
    if(!summary||!root)return;
    summary.replaceChildren();root.replaceChildren();

    const averages=trendData?.averages||{};
    const cards=[
      ["Logged Days",trendData?.logged_days,""],
      ["Calories",averages.energy_kcal,"kcal"],
      ["Protein",averages.protein_g,"g"],
      ["Fiber",averages.fiber_g,"g"]
    ];
    cards.forEach(([label,value,unit])=>{
      const card=document.createElement("div");
      const s=document.createElement("span");s.textContent=label;
      const b=document.createElement("strong");
      b.textContent=hasValue(value)?fmt(value,label==="Calories"?0:1)+(unit?" "+unit:""):"—";
      card.append(s,b);summary.append(card);
    });

    const series=Array.isArray(trendData?.series)?trendData.series:[];
    if(!series.length){
      root.innerHTML='<div class="drawer-empty">No logged nutrition days in this range.</div>';
      return;
    }
    series.forEach((point)=>{
      const row=document.createElement("div");row.className="client-nutrition-trend-row";
      const when=document.createElement("span");
      const label=formatDateOnly(point.date);
      if(label==="Date unavailable")when.textContent=label;
      else{
        const button=textNode("button",label,"secondary-button compact-action");
        button.type="button";
        button.addEventListener("click",()=>selectDate(point.date));
        when.append(button);
      }
      const totals=point.totals||{};
      const detail=document.createElement("strong");
      detail.textContent=[
        hasValue(totals.energy_kcal)?fmt(totals.energy_kcal,0)+" kcal":null,
        hasValue(totals.protein_g)?fmt(totals.protein_g,1)+"g protein":null,
        hasValue(totals.fiber_g)?fmt(totals.fiber_g,1)+"g fiber":null
      ].filter(Boolean).join(" · ")||"No numeric totals";
      const comparisons=targetRows.filter(r=>assigned(r)&&hasValue(totals[r.nutrient_key])&&hasValue(r.target)&&r.target>0)
        .map(r=>r.name+" "+fmt(totals[r.nutrient_key]/r.target*100)+"%");
      if(comparisons.length)detail.append(textNode("span","Current targets · "+comparisons.join(" · ")));
      row.append(when,detail);root.append(row);
    });
  }

  function render(){
    if(el("client-nutrition-date"))el("client-nutrition-date").value=date;
    reviewPanel.querySelector(".client-nutrition-subsection-head span").textContent=
      "Current goals apply to all comparisons. Averages use only days with reported values. Partial totals can understate intake.";
    renderSummary();
    renderItems();
    el("client-nutrition-review-items")?.append(bowelPanel(loadedContext));
    renderTargets();
    renderTrends();
  }

  function clearReview(){
    loadedContext=null;
    pendingMutation=null;
    data={items:[],totals:{}};
    targetRows=[];
    trendData={days:trendDays,logged_days:0,series:[],averages:{}};
    el("client-nutrition-review-summary")?.replaceChildren();
    el("client-nutrition-review-items")?.replaceChildren();
    el("client-nutrition-targets")?.replaceChildren();
    el("client-nutrition-target-access")?.replaceChildren();
    el("client-nutrition-trends-summary")?.replaceChildren();
    el("client-nutrition-trends")?.replaceChildren();
    el("client-nutrition-review-panel")?.setAttribute("aria-busy","false");
    if(el("client-nutrition-date"))el("client-nutrition-date").value=date;
    status("");
  }

  function closeReview(){
    requestSequence++;
    open=false;
    clearReview();
    el("client-nutrition-review-panel")?.classList.add("hidden");
    const button=el("client-nutrition-review-toggle");
    if(button){button.textContent="Review Nutrition";button.setAttribute("aria-expanded","false");}
  }

  function updateVisibility(){
    const allowed=canReview();
    if(!allowed)closeReview();
    el("client-nutrition-review-section")?.classList.toggle("hidden",!allowed);
    if(el("client-nutrition-review-toggle"))el("client-nutrition-review-toggle").disabled=!allowed;
  }

  async function load(successMessage="Nutrition review ready."){
    if(!canReview()||!open)return;
    const context={sequence:++requestSequence,contact:contactId,date,days:trendDays};
    clearReview();
    el("client-nutrition-review-panel")?.setAttribute("aria-busy","true");
    status("Loading client nutrition...");
    try{
      // One review snapshot: no partial private result is rendered before all
      // three authorized reads succeed for the same client/date/range.
      const read=async(request)=>{
        const {data:result,error}=await request();
        if(error)throw error;
        return result;
      };
      const [dayResult,targetsResult,trendsResult]=await Promise.all([
        meals?meals.day:read(()=>client.rpc("admin_get_client_nutrition_day",{p_contact_id:context.contact,p_log_date:context.date})),
        read(()=>client.rpc("admin_get_client_nutrition_targets",{p_contact_id:context.contact})),
        read(()=>client.rpc("admin_get_client_nutrition_trends",{p_contact_id:context.contact,p_days:context.days,p_end_date:context.date}))
      ]);
      if(!currentContext(context))return;
      if(!dayResult||!Array.isArray(targetsResult)||!trendsResult||!Array.isArray(trendsResult.series)){
        throw Error("The nutrition review response was incomplete. Please reload the review.");
      }
      data=dayResult;
      targetRows=targetsResult;
      trendData=trendsResult;
      loadedContext=context;
      render();
      status(successMessage,"success");
    }catch(error){
      if(!currentContext(context))return;
      clearReview();
      status(error.message||"Nutrition review could not be loaded. Please try again.","error");
    }finally{
      if(currentContext(context))el("client-nutrition-review-panel")?.setAttribute("aria-busy","false");
    }
  }

  async function toggle(){
    if(!canReview()){updateVisibility();return;}
    if(open){closeReview();return;}
    open=true;
    el("client-nutrition-review-panel")?.classList.remove("hidden");
    const button=el("client-nutrition-review-toggle");
    if(button){button.textContent="Hide Nutrition Review";button.setAttribute("aria-expanded","true");}
    await load();
  }

  function selectDate(value){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||localDateIso(new Date(value+"T12:00:00"))!==value){
      if(el("client-nutrition-date"))el("client-nutrition-date").value=date;
      return;
    }
    if(meals)return meals.selectDate(value);
    date=value;
    void load();
  }

  function shift(days){
    const d=new Date(date+"T12:00:00");
    d.setDate(d.getDate()+days);
    selectDate(localDateIso(d));
  }

  el("client-nutrition-review-toggle")?.addEventListener("click",toggle);
  el("client-nutrition-prev")?.addEventListener("click",()=>shift(-1));
  el("client-nutrition-next")?.addEventListener("click",()=>shift(1));
  el("client-nutrition-today")?.addEventListener("click",()=>selectDate(localDateIso()));
  el("client-nutrition-date")?.addEventListener("change",(event)=>selectDate(event.target.value));
  const ranges=reviewPanel.querySelectorAll("[data-nutrition-days]");
  for(const button of ranges){
    button.classList.toggle("active",Number(button.dataset.nutritionDays)===trendDays);
    button.addEventListener("click",()=>{
      trendDays=Number(button.dataset.nutritionDays)||7;
      meals?.setRange(trendDays);
      ranges.forEach((b)=>b.classList.toggle("active",b===button));
      void load();
    });
  }
  if(meals){
    void toggle();
    return;
  }

  // Capture the empty drawer template before any private results arrive.
  // Meals instances have independent request sequences and no global listeners.
  const template=reviewPanel.cloneNode(true);
  portal.mountMealReview=(host,context)=>{
    if(!context.current())return;
    closeReview();
    const panel=template.cloneNode(true);
    for(const node of [panel,...panel.querySelectorAll("[id]")]){
      node.id=node.id.replace("client-nutrition-","meal-nutrition-");
    }
    panel.querySelector(".client-nutrition-review-toolbar")?.remove();
    host.append(panel);
    createReview({...context,panel});
  };

  document.addEventListener("ra:contact-opened",(event)=>{
    contactId=event.detail?.contactId||null;
    date=localDateIso();
    closeReview();
    updateVisibility();
  });

  document.addEventListener("ra:contact-closed",()=>{
    contactId=null;
    date=localDateIso();
    closeReview();
    updateVisibility();
  });

  for(const event of ["ra:permissions-refresh","ra:staff-access-reset","ra:staff-access-refreshing","ra:staff-access-unavailable"]){
    document.addEventListener(event,()=>{
      permissionsRefreshing=true;
      updateVisibility();
    });
  }
  document.addEventListener("ra:permissions-loaded",()=>{
    permissionsRefreshing=false;
    updateVisibility();
    if(open&&loadedContext&&!pendingMutation&&loadedContext.canEdit!==canOverride())renderTargets();
  });

  updateVisibility();
})();
