(() => {
  "use strict";
  const portal=window.RA_PORTAL;
  const root=document.getElementById("program-catalog-list");
  const summary=document.getElementById("program-catalog-summary");
  if(!portal||!root||!summary)return;
  const client=portal.authClient;
  const canManagePrograms=()=>portal.hasPermission?.("learning.manage")===true;

  // Catalog pricing is independent of the learning.manage controls for benefits and lessons.
  const canEditCatalog=()=>portal.hasPermission?.("programs.manage")===true;
  let catalogRead=0;
  let catalogEditor=null;

  const describe=(row)=>{
    if(typeof row.metadata?.description==="string")return row.metadata.description;
    const code=row.program_code;
    const days=row.metadata?.duration_days,months=days?null:row.default_commitment_months;
    if(code==="holistic-foundations"&&row.program_type==="membership")return "Membership for individuals or families who want education, community, tools and self-paced support.";
    if(code==="vitality-accelerator-cohort"&&row.program_type==="cohort"&&days===40)return "Focused 40-day group coaching experience for individuals or couples.";
    if(code==="vitality-accelerator"&&row.program_type==="coaching"&&days===40)return "Focused 40-day private plus group coaching experience for individuals or couples.";
    if(code==="total-wellness-6"&&row.program_type==="coaching"&&months===6)return "High-touch six-month private coaching with an evolving Longevity Lifestyle plan.";
    if(code==="total-wellness-12"&&row.program_type==="coaching"&&months===12)return "Highest-touch twelve-month private coaching with Justyn & Elle and an evolving 12-driver plan.";
    return row.program_type ? portal.titleCase(row.program_type)+" program" : "ReVitalized program";
  };

  // Only prefill the editor. Published copy is not a grant of benefits or a
  // catalog override. The Cohort's last public card is in e5c9e1a^:plans.html.
  const editorDefaults=new Map([
    ["holistic-foundations",{
      description:"Families who want the most budget-friendly way to begin, learn the ReVitalized approach and move at their own pace.",
      inclusions:[
        "ReVitalized Academy platform access",
        "Private like-minded community",
        "Direct connection with the ReVitalized team",
        "Educational content and monthly community livestream Q&A",
        "Vitality Advisor",
        "Signature nutrition and fitness plans",
        "Nutrition and workout tracking",
        "Longevity Lifestyle habit builder",
        "Gamified health challenges",
        "Personal biometric recording",
        "Family Health Hub"
      ]
    }],
    ["vitality-accelerator-cohort",{
      description:"Someone who wants the 40-day Accelerator structure in a more affordable group-coaching format.",
      inclusions:[
        "40-day Vitality Accelerator structure",
        "Group coaching format",
        "No ongoing one-on-one time except for emergencies",
        "Individual or couple enrollment",
        "Up to 2 participants"
      ]
    }],
    ["vitality-accelerator",{
      description:"Someone who wants a faster-paced coaching experience with private guidance and a clear 40-day structure.",
      inclusions:[
        "Full ReVitalized Academy app access",
        "4 one-on-one video meetings with a coach",
        "Direct coach support through messages and calls when needed",
        "Weekly live group coaching",
        "6 group classes in the coaching-session plan",
        "Holistic Clarity Course included ($750 stated value)",
        "Individual or couple enrollment, up to 2 people"
      ]
    }],
    ["total-wellness-6",{
      description:"Clients who want a higher standard of ongoing coaching, more personal support and a custom plan that evolves month by month.",
      inclusions:[
        "Full ReVitalized Academy app access",
        "One 90-minute private video meeting each month",
        "2–3 direct coach check-ins each week by message or call",
        "Custom Longevity Lifestyle plan built by the coach",
        "Plan based on all 12 Drivers of Holistic Health",
        "Plan updated monthly",
        "Weekly live group coaching",
        "Holistic Clarity Course included ($750 stated value)"
      ]
    }],
    ["total-wellness-12",{
      description:"Clients who need the highest level of private support and want an ongoing coaching relationship with Justyn & Elle.",
      inclusions:[
        "Full ReVitalized Academy app access",
        "One 90-minute private video meeting each month with Justyn & Elle",
        "2–3 direct weekly check-ins with Justyn & Elle by message or call",
        "Custom Longevity Lifestyle plan built around all 12 Drivers of Holistic Health",
        "Custom plan updated monthly",
        "Live group coaching classes",
        "Holistic Clarity Course included ($750 stated value)"
      ]
    }]
  ]);

  const inclusions=(row,fallback=[])=>Array.isArray(row.metadata?.inclusions)?row.metadata.inclusions:fallback;

  const price=(row)=>{
    const p=row.pricing||{};
    if(Number.isFinite(p.weekly_cents)||Number.isFinite(p.monthly_cents)){
      const parts=[];
      if(Number.isFinite(p.weekly_cents))parts.push("$"+(p.weekly_cents/100).toLocaleString("en-US",{maximumFractionDigits:2})+"/week");
      if(Number.isFinite(p.monthly_cents))parts.push("$"+(p.monthly_cents/100).toLocaleString("en-US",{maximumFractionDigits:2})+"/month");
      return [parts.join(" or "),"Recurring"];
    }
    if(Number.isFinite(p.one_time_cents)){
      const prefix=p.currency==="GBP"?"GBP £":p.currency?p.currency+" $":"$";
      return [prefix+(p.one_time_cents/100).toLocaleString("en-US",{maximumFractionDigits:2}),"One Time"];
    }
    return ["Personalized Investment","Discussed With Coach"];
  };

  const length=(row)=>{
    const days=row.metadata?.duration_days,months=row.default_commitment_months;
    if(days)return days===1?"1 Day":days+" Days";
    if(months)return months===1?"1 Month":months+" Months";
    return "Flexible";
  };

  function card(row){
    const article=document.createElement("article");
    article.className="program-catalog-card"+(row.program_code==="total-wellness-12"?" featured":"");
    // The catalog's weekly and monthly fields do not describe the four enrollment options.
    const foundations=row.program_code==="holistic-foundations";
    const [amount,note]=foundations?["$99/month","3-month minimum"]:price(row);
    const top=document.createElement("div");top.className="program-catalog-card-top";
    const copy=document.createElement("div");copy.className="program-catalog-card-copy";
    const name=document.createElement("strong");name.textContent=row.name;
    copy.append(name);
    const description=describe(row);
    if(description){
      const desc=document.createElement("p");
      desc.textContent=description;
      desc.style.whiteSpace="pre-line";
      desc.style.overflowWrap="anywhere";
      copy.append(desc);
    }
    const status=document.createElement("span");status.className="program-catalog-status";status.textContent=row.active?"Active":"Inactive";
    top.append(copy,status);

    const pricing=document.createElement("div");pricing.className="program-catalog-price";
    const a=document.createElement("strong");a.textContent=amount;
    const n=document.createElement("span");n.textContent=note;
    pricing.append(a,n);
    if(foundations){
      pricing.style.flexWrap="wrap";
      const terms=document.createElement("span");
      terms.style.flexBasis="100%";
      terms.textContent="$267 for 3 months paid up front, $474 for 6 months or $828 for 12 months.";
      pricing.append(terms);
    }

    const meta=document.createElement("div");meta.className="program-catalog-meta";
    const chips=[row.program_type==="membership"?"Membership":row.program_type==="cohort"?"Group Coaching":"Coaching"];
    if(!foundations)chips.unshift(length(row));
    chips.forEach(v=>{
      const chip=document.createElement("span");chip.className="program-catalog-chip";chip.textContent=v;meta.append(chip);
    });
    if(row.metadata&&row.metadata.family_profiles){
      const chip=document.createElement("span");chip.className="program-catalog-chip";chip.textContent="Up To "+row.metadata.family_profiles+" Profiles";meta.append(chip);
    }
    if(row.program_code==="vitality-accelerator"||row.program_code==="vitality-accelerator-cohort"){
      const chip=document.createElement("span");chip.className="program-catalog-chip";chip.textContent="Up To 2 People";meta.append(chip);
    }

    article.append(top,pricing,meta);
    const items=inclusions(row);
    if(items.length){
      const included=document.createElement("div");
      included.className="program-catalog-inclusions program-catalog-card-copy";
      included.style.overflowWrap="anywhere";
      const heading=document.createElement("b");
      heading.textContent="What's Included";
      const list=document.createElement("ul");
      for(const item of items){
        const li=document.createElement("li");
        const text=document.createElement("p");text.textContent=item;
        li.append(text);list.append(li);
      }
      included.append(heading,list);
      article.append(included);
    }
    if(canEditCatalog()){
      const edit=document.createElement("button");
      edit.type="button";
      edit.className="program-benefit-manage";
      edit.textContent="Edit Program";
      edit.setAttribute("aria-haspopup","dialog");
      edit.addEventListener("click",()=>openCatalogEditor(row,edit));
      article.append(edit);
    }
    return article;
  }

  function closeCatalogEditor(){
    if(!catalogEditor)return;
    const {modal,opener}=catalogEditor;
    catalogEditor=null;
    modal.remove();
    opener.focus();
  }

  function openCatalogEditor(row,opener){
    if(!opener.isConnected||!canEditCatalog()||!portal.isStaffSessionCurrent?.(portal.captureStaffSession?.())||catalogEditor)return;
    const modal=document.createElement("div");
    modal.className="program-content-modal";
    modal.innerHTML=`
      <div class="program-content-modal-backdrop" data-catalog-close></div>
      <section class="program-content-dialog" role="dialog" aria-modal="true" aria-labelledby="program-catalog-edit-title">
        <button class="program-content-close" type="button" data-catalog-close aria-label="Close program editor">×</button>
        <h2 id="program-catalog-edit-title">Edit Program</h2>
        <p class="program-content-intro">Changes apply to the catalog. Existing enrollments, agreements and approved payment rates stay the same.</p>
        <form id="program-catalog-form" class="program-content-form">
          <div class="program-content-form-grid">
            <label class="program-content-wide"><span>Program name</span><input name="program_name" maxlength="160" required></label>
            <label><span>Description</span><textarea name="description" rows="4" maxlength="4000"></textarea></label>
            <label><span>What's Included</span><textarea name="inclusions" rows="4" placeholder="One item per line" aria-describedby="program-inclusion-help"></textarea></label>
            <small class="program-content-wide" id="program-inclusion-help">List up to 50 included items, one per line. Each item can be up to 300 characters.</small>
            <label><span>Type</span><select name="program_type" required>
              <option value="membership">Membership</option><option value="coaching">Private Coaching</option><option value="cohort">Group Coaching</option>
            </select></label>
            <label><span>Status</span><select name="active" required>
              <option value="true">Active</option><option value="false">Inactive</option>
            </select></label>
            <label><span>Commitment (months)</span><input type="number" name="commitment_months" min="1" max="2147483647" placeholder="Flexible"></label>
            <label><span>Duration (days)</span><input type="number" name="duration_days" min="1" max="2147483647" placeholder="Flexible"></label>
            <label class="program-content-wide"><span>Billing</span><select name="billing" required>
              <option value="recurring">Recurring</option><option value="one_time">One Time</option><option value="coach">Discussed With Coach</option>
            </select></label>
            <label><span>Weekly price ($)</span><input type="number" name="weekly_cents" min="0" max="21474836.47" step="0.01" placeholder="Optional"></label>
            <label><span>Monthly price ($)</span><input type="number" name="monthly_cents" min="0" max="21474836.47" step="0.01" placeholder="Optional"></label>
            <label><span>One-time price</span><input type="number" name="one_time_cents" min="0" max="21474836.47" step="0.01" required></label>
            <label><span>Program currency (optional, set once)</span><select name="currency">
              <option value="">Not set</option><option>CAD</option><option>USD</option><option>GBP</option>
            </select></label>
          </div>
          <div class="program-content-form-actions">
            <button class="secondary-button" type="button" data-catalog-close>Cancel</button>
            <button class="primary-button" type="submit">Save Program</button>
          </div>
          <p class="form-status" role="status"></p>
        </form>
      </section>`;
    if(row.program_code==="holistic-foundations"){
      modal.querySelector(".program-content-intro").append(" The prices and commitment below are saved catalog values. The Programs card shows the advertised enrollment options.");
    }
    const form=modal.querySelector("form");
    const fields=form.elements;
    const status=form.querySelector("[role=status]");
    const save=form.querySelector("[type=submit]");
    const prices=["weekly_cents","monthly_cents","one_time_cents"];
    const pricing=row.pricing||{};
    const foundations=row.program_code==="holistic-foundations";
    const retiredMonthly=foundations&&pricing.monthly_cents===8900;
    const currency=String(pricing.currency??"").trim();
    if(currency)fields.one_time_cents.closest("label").querySelector("span").textContent="One-time price ("+currency+")";
    const defaults=editorDefaults.get(row.program_code);
    fields.program_name.value=row.name;
    fields.description.value=row.metadata?.description??defaults?.description??describe(row);
    fields.inclusions.value=inclusions(row,defaults?.inclusions).join("\n");
    const initialDescription=fields.description.value;
    const initialItems=fields.inclusions.value;
    fields.program_type.value=row.program_type;
    fields.active.value=String(row.active);
    fields.commitment_months.value=row.default_commitment_months??"";
    fields.duration_days.value=row.metadata?.duration_days??"";
    for(const key of prices){
      if(retiredMonthly&&key==="monthly_cents")continue;
      fields[key].value=pricing[key]==null?"":(pricing[key]/100).toFixed(2);
    }
    if(retiredMonthly){
      // A catalog copy edit must neither advertise nor silently reprice a legacy record.
      fields.monthly_cents.placeholder="Legacy price retained";
      modal.querySelector(".program-content-intro").append(" Leave the retired monthly price blank to preserve it or enter a replacement. New enrollments use the separate plan prices.");
    }
    fields.billing.value=pricing.one_time_cents!=null?"one_time":
      (pricing.weekly_cents!=null||pricing.monthly_cents!=null?"recurring":"coach");
    function syncPrices(){
      fields.currency.disabled=fields.billing.value!=="one_time"||Boolean(currency);
      fields.currency.closest("label").classList.toggle("hidden",fields.currency.disabled);
      for(const key of prices){
        const mode=key==="one_time_cents"?"one_time":"recurring";
        fields[key].disabled=fields.billing.value!==mode;
        fields[key].closest("label").classList.toggle("hidden",fields[key].disabled);
      }
    }
    syncPrices();
    fields.billing.addEventListener("change",syncPrices);
    const close=()=>{if(!save.disabled)closeCatalogEditor();};
    modal.querySelectorAll("[data-catalog-close]").forEach(node=>node.addEventListener("click",close));
    modal.addEventListener("keydown",event=>{
      if(event.key==="Escape"){event.stopPropagation();close();}
      if(event.key!=="Tab")return;
      const controls=modal.querySelectorAll("button:enabled,input:enabled,select:enabled,textarea:enabled");
      const first=controls[0],last=controls[controls.length-1];
      if(event.shiftKey&&event.target===first){event.preventDefault();last.focus();}
      if(!event.shiftKey&&event.target===last){event.preventDefault();first.focus();}
    });
    form.addEventListener("submit",async event=>{
      event.preventDefault();
      if(save.disabled||catalogEditor?.modal!==modal)return;
      const session=portal.captureStaffSession?.();
      if(!canEditCatalog()||!portal.isStaffSessionCurrent?.(session)){closeCatalogEditor();return;}
      const name=fields.program_name.value.trim();
      if(!name)return portal.showStatus(status,"Enter a program name.","error");
      const description=fields.description.value;
      if(description.length>4000)return portal.showStatus(status,"Keep the description to 4,000 characters or fewer.","error");
      const items=fields.inclusions.value.split("\n").map(item=>item.trim()).filter(Boolean);
      if(items.length>50||items.some(item=>item.length>300)){
        return portal.showStatus(status,"Enter up to 50 included items, with no more than 300 characters on each line.","error");
      }
      const months=Number(fields.commitment_months.value)||null;
      const days=Number(fields.duration_days.value)||null;
      if(months&&days&&!(row.default_commitment_months&&row.metadata?.duration_days)){
        return portal.showStatus(status,"Enter the duration in months or days. Leave both blank for a flexible duration.","error");
      }
      const cents=input=>input.disabled||input.value===""?null:Math.round(input.valueAsNumber*100);
      const weekly=cents(fields.weekly_cents);
      const enteredMonthly=cents(fields.monthly_cents);
      if(foundations&&enteredMonthly===8900){
        return portal.showStatus(status,"That monthly rate has retired. Use the current Foundations price.","error");
      }
      const monthly=retiredMonthly&&fields.billing.value==="recurring"&&enteredMonthly===null
        ?pricing.monthly_cents:enteredMonthly;
      if(fields.billing.value==="recurring"&&weekly===null&&monthly===null){
        return portal.showStatus(status,"Enter a weekly or monthly price.","error");
      }
      save.disabled=true;
      portal.showStatus(status,"Saving program…");
      try{
        const selectedCurrency=fields.currency.disabled?"":fields.currency.value;
        const {data,error}=await client.rpc("staff_update_program",{
          p_program_code:row.program_code,p_expected_updated_at:row.updated_at,p_name:name,
          // A null leaves existing metadata or the built-in fallback untouched.
          p_description:description===initialDescription?null:description,
          p_inclusions:fields.inclusions.value===initialItems?null:items,
          p_program_type:fields.program_type.value,p_active:fields.active.value==="true",
          p_commitment_months:months,p_duration_days:days,
          p_weekly_cents:weekly,p_monthly_cents:monthly,p_one_time_cents:cents(fields.one_time_cents),
          ...(selectedCurrency?{p_currency:selectedCurrency}:{})
        });
        if(error)throw error;
        if(data?.program_code!==row.program_code||(selectedCurrency&&data.pricing?.currency!==selectedCurrency))
          throw new Error("Save could not be confirmed. Reload the catalog before trying again.");
      }catch(error){
        if(catalogEditor?.modal===modal){
          save.disabled=false;
          portal.showStatus(status,error.message||"Program could not be saved.","error");
          if(error.code==="40001")load();
        }
        return;
      }
      if(catalogEditor?.modal!==modal)return;
      closeCatalogEditor();
      if(!portal.isStaffSessionCurrent(session))return;
      document.dispatchEvent(new CustomEvent("ra:program-catalog-changed",{detail:{programCode:row.program_code}}));
      await Promise.all([load(),loadProgramAccess()]);
    });
    catalogEditor={modal,opener};
    document.body.append(modal);
    fields.program_name.focus();
  }

  async function load(){
    const session=portal.captureStaffSession?.();
    if(!session)return;
    const read=++catalogRead;
    const {data,error}=await client.from("program_catalog").select("program_code,name,program_type,default_commitment_months,pricing,active,metadata,updated_at").order("created_at",{ascending:true});
    if(read!==catalogRead||!portal.isStaffSessionCurrent(session))return;
    if(error){summary.replaceChildren();root.textContent="Program catalog could not be loaded. "+error.message;return;}
    const rows=(data||[]).filter(r=>r.active);
    const memberships=rows.filter(r=>r.program_type==="membership").length;
    const coaching=rows.filter(r=>r.program_type==="coaching").length;
    const cohorts=rows.filter(r=>r.program_type==="cohort").length;
    summary.replaceChildren();
    [["Active Programs",rows.length],["Memberships",memberships],["Private Coaching",coaching],["Cohorts",cohorts]].forEach(([label,value])=>{
      const stat=document.createElement("div");stat.className="program-catalog-stat";
      const l=document.createElement("span");l.textContent=label;
      const v=document.createElement("strong");v.textContent=String(value);
      stat.append(l,v);summary.append(stat);
    });
    root.replaceChildren();
    const visible=canEditCatalog()?data||[]:rows;
    if(!visible.length){root.innerHTML='<div class="empty-state">No active programs are currently configured.</div>';return;}
    visible.forEach(r=>root.append(card(r)));
  }
  document.addEventListener("ra:permissions-loaded",()=>{
    if(!canEditCatalog())closeCatalogEditor();
    load();
  });
  function clearCatalog(){
    catalogRead++;
    closeCatalogEditor();
    root.replaceChildren();
    summary.replaceChildren();
  }
  document.addEventListener("ra:staff-access-reset",clearCatalog);
  document.addEventListener("ra:staff-access-unavailable",clearCatalog);
  const accessRoot=document.getElementById("program-access-list");
  let programRows=[];
  let entitlementRows=[];
  let courseRows=[];
  let courseAccessRows=[];
  let resourceRows=[];
  let resourceAccessRows=[];
  let challengeRows=[];
  let challengeAccessRows=[];

  async function toggleProgramCourse(programCode,courseId,current){
    const canManage=canManagePrograms();
    if(!canManage)return;
    const existing=courseAccessRows.find(r=>r.program_code===programCode&&r.course_id===courseId);
    if(existing){
      const {error}=await client.from("program_course_access").update({active:!current}).eq("id",existing.id);
      if(error){window.alert(error.message);return;}
    }else{
      const {error}=await client.from("program_course_access").insert({program_code:programCode,course_id:courseId,access_level:"included",active:true});
      if(error){window.alert(error.message);return;}
    }
    await loadProgramAccess();
  }

  async function toggleProgramResource(programCode,resourceId,current){
    const canManage=canManagePrograms();
    if(!canManage)return;
    const existing=resourceAccessRows.find(r=>r.program_code===programCode&&r.resource_id===resourceId);
    if(existing){
      const {error}=await client.from("program_resource_access").update({active:!current}).eq("id",existing.id);
      if(error){window.alert(error.message);return;}
    }else{
      const {error}=await client.from("program_resource_access").insert({program_code:programCode,resource_id:resourceId,active:true});
      if(error){window.alert(error.message);return;}
    }
    await loadProgramAccess();
  }

  async function toggleProgramChallenge(programCode,challengeId,current){
    const canManage=canManagePrograms();
    if(!canManage)return;
    const existing=challengeAccessRows.find(r=>r.program_code===programCode&&r.challenge_id===challengeId);
    if(existing){
      const {error}=await client.from("program_challenge_access").update({active:!current}).eq("id",existing.id);
      if(error){window.alert(error.message);return;}
    }else{
      const {error}=await client.from("program_challenge_access").insert({program_code:programCode,challenge_id:challengeId,active:true});
      if(error){window.alert(error.message);return;}
    }
    await loadProgramAccess();
  }


  let benefitProgram=null;
  let benefitModal=null;

  function ensureBenefitModal(){
    if(benefitModal)return benefitModal;
    benefitModal=document.createElement("div");
    benefitModal.className="program-benefit-modal hidden";
    benefitModal.setAttribute("aria-hidden","true");
    benefitModal.innerHTML=
      '<div class="program-benefit-backdrop" data-benefit-close></div>'+
      '<section class="program-benefit-dialog" role="dialog" aria-modal="true" aria-labelledby="program-benefit-title">'+
        '<button class="program-benefit-close" type="button" aria-label="Close">×</button>'+
        '<p class="eyebrow">PROGRAM BENEFITS</p>'+
        '<h2 id="program-benefit-title">Manage Benefits</h2>'+
        '<p class="program-benefit-intro">Benefits control what members receive. Changes are applied to existing memberships automatically.</p>'+
        '<div id="program-benefit-existing" class="program-benefit-existing"></div>'+
        '<section class="program-benefit-add">'+
          '<div class="program-benefit-add-copy"><strong>Add Benefit</strong><span>Create a new entitlement for this program.</span></div>'+
          '<div class="program-benefit-form-grid">'+
            '<label><span>Benefit Key</span><input id="program-benefit-new-key" type="text" maxlength="80" placeholder="example_benefit"></label>'+
            '<label><span>Display Label</span><input id="program-benefit-new-label" type="text" maxlength="120" placeholder="Example Benefit"></label>'+
            '<label><span>Limit</span><input id="program-benefit-new-limit" type="number" min="0" step="1" placeholder="Optional"></label>'+
            '<label><span>Reset</span><select id="program-benefit-new-cadence"><option value="none">None</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="annual">Annual</option></select></label>'+
          '</div>'+
          '<div class="program-benefit-actions"><button id="program-benefit-add-button" class="primary" type="button">Add Benefit</button></div>'+
          '<p id="program-benefit-status" class="form-status" aria-live="polite"></p>'+
        '</section>'+
      '</section>';
    document.body.append(benefitModal);
    benefitModal.querySelector("[data-benefit-close]")?.addEventListener("click",closeBenefitModal);
    benefitModal.querySelector(".program-benefit-close")?.addEventListener("click",closeBenefitModal);
    benefitModal.querySelector("#program-benefit-add-button")?.addEventListener("click",addBenefit);
    return benefitModal;
  }

  function closeBenefitModal(){
    if(!benefitModal)return;
    benefitModal.classList.add("hidden");
    benefitModal.setAttribute("aria-hidden","true");
    benefitProgram=null;
  }

  function normalizeKey(value){
    return String(value||"").trim().toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_+|_+$/g,"").slice(0,80);
  }

  function renderBenefitModal(){
    ensureBenefitModal();
    const existing=benefitModal.querySelector("#program-benefit-existing");
    const title=benefitModal.querySelector("#program-benefit-title");
    if(!benefitProgram||!existing||!title)return;
    title.textContent=benefitProgram.name+" Benefits";
    existing.replaceChildren();

    const rows=entitlementRows.filter(r=>r.program_code===benefitProgram.program_code);
    if(!rows.length){
      const empty=document.createElement("div");
      empty.className="program-benefit-empty";
      empty.textContent="No benefits have been configured for this program yet.";
      existing.append(empty);
      return;
    }

    rows.forEach(row=>{
      const item=document.createElement("article");item.className="program-benefit-row"+(row.active?"":" inactive");
      const key=document.createElement("div");key.className="program-benefit-key";
      const keyLabel=document.createElement("span");keyLabel.textContent="Benefit Key";
      const keyValue=document.createElement("strong");keyValue.textContent=row.entitlement_key;
      key.append(keyLabel,keyValue);

      const labelWrap=document.createElement("label");
      const labelCaption=document.createElement("span");labelCaption.textContent="Display Label";
      const labelInput=document.createElement("input");labelInput.type="text";labelInput.value=row.label||"";labelInput.maxLength=120;
      labelWrap.append(labelCaption,labelInput);

      const limitWrap=document.createElement("label");
      const limitCaption=document.createElement("span");limitCaption.textContent="Limit";
      const limitInput=document.createElement("input");limitInput.type="number";limitInput.min="0";limitInput.step="1";limitInput.value=row.limit_value??"";
      limitWrap.append(limitCaption,limitInput);

      const cadenceWrap=document.createElement("label");
      const cadenceCaption=document.createElement("span");cadenceCaption.textContent="Reset";
      const cadence=document.createElement("select");
      ["none","weekly","monthly","annual"].forEach(v=>{
        const o=document.createElement("option");o.value=v;o.textContent=portal.titleCase(v);o.selected=(row.reset_cadence||"none")===v;cadence.append(o);
      });
      cadenceWrap.append(cadenceCaption,cadence);

      const controls=document.createElement("div");controls.className="program-benefit-row-actions";
      const activeLabel=document.createElement("label");activeLabel.className="program-benefit-active";
      const active=document.createElement("input");active.type="checkbox";active.checked=Boolean(row.active);
      const activeText=document.createElement("span");activeText.textContent="Active";
      activeLabel.append(active,activeText);
      const save=document.createElement("button");save.type="button";save.className="primary";save.textContent="Save";
      save.addEventListener("click",async()=>{
        const nextLabel=labelInput.value.trim();
        if(!nextLabel){window.alert("Add a display label before saving.");return;}
        save.disabled=true;save.textContent="Saving";
        const rawLimit=limitInput.value.trim();
        const payload={
          label:nextLabel,
          limit_value:rawLimit===""?null:Number(rawLimit),
          reset_cadence:cadence.value,
          active:active.checked
        };
        const {error}=await client.from("program_entitlement_templates").update(payload).eq("id",row.id);
        save.disabled=false;save.textContent="Save";
        if(error){window.alert(error.message);return;}
        await loadProgramAccess();
        renderBenefitModal();
      });
      controls.append(activeLabel,save);

      item.append(key,labelWrap,limitWrap,cadenceWrap,controls);
      existing.append(item);
    });
  }

  function openBenefitModal(program){
    if(!canManagePrograms())return;
    benefitProgram=program;
    ensureBenefitModal();
    renderBenefitModal();
    benefitModal.classList.remove("hidden");
    benefitModal.setAttribute("aria-hidden","false");
  }

  async function addBenefit(){
    if(!benefitProgram||!canManagePrograms())return;
    const keyInput=benefitModal.querySelector("#program-benefit-new-key");
    const labelInput=benefitModal.querySelector("#program-benefit-new-label");
    const limitInput=benefitModal.querySelector("#program-benefit-new-limit");
    const cadence=benefitModal.querySelector("#program-benefit-new-cadence");
    const status=benefitModal.querySelector("#program-benefit-status");
    const label=labelInput.value.trim();
    const key=normalizeKey(keyInput.value||label);
    if(!key||!label){
      portal.showStatus(status,"Add a benefit key and display label.","error");
      return;
    }
    const exists=entitlementRows.some(r=>r.program_code===benefitProgram.program_code&&r.entitlement_key===key);
    if(exists){
      portal.showStatus(status,"That benefit key already exists for this program.","error");
      return;
    }
    portal.showStatus(status,"Adding benefit...");
    const rawLimit=limitInput.value.trim();
    const {error}=await client.from("program_entitlement_templates").insert({
      program_code:benefitProgram.program_code,
      entitlement_key:key,
      label,
      limit_value:rawLimit===""?null:Number(rawLimit),
      reset_cadence:cadence.value||"none",
      active:true,
      metadata:{}
    });
    if(error){portal.showStatus(status,error.message,"error");return;}
    keyInput.value="";labelInput.value="";limitInput.value="";cadence.value="none";
    portal.showStatus(status,"Benefit added.","success");
    await loadProgramAccess();
    renderBenefitModal();
  }

  function renderProgramAccess(){
    if(!accessRoot)return;
    accessRoot.replaceChildren();
    const canManage=canManagePrograms();
    programRows.filter(r=>r.active).forEach(program=>{
      const entitlements=entitlementRows.filter(r=>r.program_code===program.program_code&&r.active);
      const included=courseAccessRows.filter(r=>r.program_code===program.program_code&&r.active);
      const includedResources=resourceAccessRows.filter(r=>r.program_code===program.program_code&&r.active);
      const includedChallenges=challengeAccessRows.filter(r=>r.program_code===program.program_code&&r.active);
      const card=document.createElement("article");card.className="program-access-card";
      const head=document.createElement("div");head.className="program-access-card-head";
      const copy=document.createElement("div");
      const name=document.createElement("strong");name.textContent=program.name;
      const sub=document.createElement("span");sub.textContent=portal.titleCase(program.metadata?.support_model||program.program_type||"program");
      copy.append(name,sub);
      const counts=document.createElement("div");counts.className="program-access-counts";
      [
        [included.length,"Course"],
        [includedResources.length,"Resource"],
        [includedChallenges.length,"Challenge"]
      ].forEach(([value,label])=>{
        const pill=document.createElement("span");
        pill.className="program-access-count"+(Number(value)>0?" has-access":"");
        pill.textContent=String(value)+" "+label+(Number(value)===1?"":"s");
        counts.append(pill);
      });
      head.append(copy,counts);

      const sections=document.createElement("div");sections.className="program-access-sections";
      const benefitBlock=document.createElement("div");benefitBlock.className="program-access-block";
      const benefitHead=document.createElement("div");benefitHead.className="program-access-block-head";
      const bh=document.createElement("h3");bh.textContent="Included Benefits";
      benefitHead.append(bh);
      if(canManage){
        const manage=document.createElement("button");manage.type="button";manage.className="program-benefit-manage";manage.textContent="Manage Benefits";
        manage.addEventListener("click",()=>openBenefitModal(program));
        benefitHead.append(manage);
      }
      const benefitList=document.createElement("div");benefitList.className="program-access-chip-list";
      if(entitlements.length){
        entitlements.slice(0,6).forEach(row=>{
          const chip=document.createElement("span");chip.className="program-access-chip";
          chip.textContent=portal.titleCase(row.label)+(row.limit_value?" · "+row.limit_value:"");
          benefitList.append(chip);
        });
        if(entitlements.length>6){
          const more=document.createElement("span");
          more.className="program-access-chip more";
          more.textContent="+"+(entitlements.length-6)+" More Included";
          benefitList.append(more);
        }
      }else{
        const empty=document.createElement("span");empty.className="program-access-empty";empty.textContent="No entitlements configured.";benefitList.append(empty);
      }
      benefitBlock.append(benefitHead,benefitList);

      const courseBlock=document.createElement("div");courseBlock.className="program-access-block";
      const ch=document.createElement("h3");ch.textContent="Course Access";
      const courses=document.createElement("div");courses.className="program-access-course-list";
      const published=courseRows.filter(r=>r.status==="published");
      if(!published.length){
        const empty=document.createElement("span");empty.className="program-access-empty";empty.textContent="No courses assigned yet. Publish a course, then add it here.";courses.append(empty);
      }else{
        published.forEach(course=>{
          const row=document.createElement("div");row.className="program-access-course-row";
          const cc=document.createElement("div");cc.className="program-access-course-copy";
          const title=document.createElement("strong");title.textContent=course.title;
          const meta=document.createElement("span");meta.textContent=course.version?"Version "+course.version:"Published Course";
          cc.append(title,meta);
          const access=courseAccessRows.find(r=>r.program_code===program.program_code&&r.course_id===course.id);
          const active=Boolean(access?.active);
          const btn=document.createElement("button");btn.type="button";btn.classList.toggle("active",active);btn.textContent=active?"Included":"Add";
          btn.disabled=!canManage;
          btn.addEventListener("click",()=>toggleProgramCourse(program.program_code,course.id,active));
          row.append(cc,btn);courses.append(row);
        });
      }
      courseBlock.append(ch,courses);

      const resourceBlock=document.createElement("div");resourceBlock.className="program-access-block program-access-resources";
      const rh=document.createElement("h3");rh.textContent="Resource Access";
      const resources=document.createElement("div");resources.className="program-access-course-list";
      const publishedResources=resourceRows.filter(r=>r.status==="published");
      if(!publishedResources.length){
        const empty=document.createElement("span");empty.className="program-access-empty";empty.textContent="No resources assigned yet. Publish a resource, then add it here.";resources.append(empty);
      }else{
        publishedResources.forEach(resource=>{
          const row=document.createElement("div");row.className="program-access-course-row";
          const rc=document.createElement("div");rc.className="program-access-course-copy";
          const title=document.createElement("strong");title.textContent=resource.title;
          const meta=document.createElement("span");meta.textContent=[portal.titleCase(resource.resource_type||"resource"),resource.category].filter(Boolean).join(" · ");
          rc.append(title,meta);
          const access=resourceAccessRows.find(r=>r.program_code===program.program_code&&r.resource_id===resource.id);
          const active=Boolean(access?.active);
          const btn=document.createElement("button");btn.type="button";btn.classList.toggle("active",active);btn.textContent=active?"Included":"Add";
          btn.disabled=!canManage;
          btn.addEventListener("click",()=>toggleProgramResource(program.program_code,resource.id,active));
          row.append(rc,btn);resources.append(row);
        });
      }
      resourceBlock.append(rh,resources);

      const challengeBlock=document.createElement("div");challengeBlock.className="program-access-block program-access-challenges";
      const wh=document.createElement("h3");wh.textContent="Challenge Access";
      const challenges=document.createElement("div");challenges.className="program-access-course-list";
      const publishedChallenges=challengeRows.filter(r=>r.status==="published");
      if(!publishedChallenges.length){
        const empty=document.createElement("span");empty.className="program-access-empty";empty.textContent="No challenges assigned yet. Publish a challenge, then add it here.";challenges.append(empty);
      }else{
        publishedChallenges.forEach(challenge=>{
          const row=document.createElement("div");row.className="program-access-course-row";
          const cc=document.createElement("div");cc.className="program-access-course-copy";
          const title=document.createElement("strong");title.textContent=challenge.title;
          const meta=document.createElement("span");
          meta.textContent=[
            challenge.scope?portal.titleCase(challenge.scope):null,
            challenge.starts_on&&challenge.ends_on?challenge.starts_on+" to "+challenge.ends_on:null
          ].filter(Boolean).join(" · ")||"Published Challenge";
          cc.append(title,meta);
          const access=challengeAccessRows.find(r=>r.program_code===program.program_code&&r.challenge_id===challenge.id);
          const active=Boolean(access?.active);
          const btn=document.createElement("button");btn.type="button";btn.classList.toggle("active",active);btn.textContent=active?"Included":"Add";
          btn.disabled=!canManage;
          btn.addEventListener("click",()=>toggleProgramChallenge(program.program_code,challenge.id,active));
          row.append(cc,btn);challenges.append(row);
        });
      }
      challengeBlock.append(wh,challenges);

      sections.append(benefitBlock,courseBlock,resourceBlock,challengeBlock);
      card.append(head,sections);
      accessRoot.append(card);
    });
  }

  async function loadProgramAccess(){
    if(!accessRoot)return;
    const [programs,entitlements,courses,access,resources,resourceAccess,challenges,challengeAccess]=await Promise.all([
      client.from("program_catalog").select("program_code,name,program_type,active,metadata").order("name"),
      client.from("program_entitlement_templates").select("id,program_code,entitlement_key,label,limit_value,reset_cadence,active,metadata").order("label"),
      client.from("learning_courses").select("id,title,version,status").order("title"),
      client.from("program_course_access").select("id,program_code,course_id,access_level,active"),
      client.from("resource_library").select("id,title,resource_type,category,status").order("title"),
      client.from("program_resource_access").select("id,program_code,resource_id,active"),
      client.from("wellness_challenges").select("id,title,scope,starts_on,ends_on,status").order("title"),
      client.from("program_challenge_access").select("id,program_code,challenge_id,active")
    ]);
    if(programs.error||entitlements.error||courses.error||access.error||resources.error||resourceAccess.error||challenges.error||challengeAccess.error){
      accessRoot.innerHTML='<div class="empty-state">Program access rules could not be loaded.</div>';
      return;
    }
    programRows=programs.data||[];
    entitlementRows=entitlements.data||[];
    courseRows=courses.data||[];
    courseAccessRows=access.data||[];
    resourceRows=resources.data||[];
    resourceAccessRows=resourceAccess.data||[];
    challengeRows=challenges.data||[];
    challengeAccessRows=challengeAccess.data||[];
    renderProgramAccess();
  }

  const contentSummary=document.getElementById("program-content-summary");
  const contentList=document.getElementById("program-content-list");
  const contentTabs=[...document.querySelectorAll("[data-program-content]")];
  const contentNew=document.getElementById("program-content-new");
  const contentModal=document.getElementById("program-content-modal");
  const contentForm=document.getElementById("program-content-form");
  const contentType=document.getElementById("program-content-type");
  const contentTitle=document.getElementById("program-content-title-input");
  const contentDescription=document.getElementById("program-content-description");
  const dynamicFields=document.getElementById("program-content-dynamic-fields");
  const formStatus=document.getElementById("program-content-form-status");
  const contentSources={
    "nutrition-methodology":{table:"nutrition_methodologies",label:"Nutrition Methodology",select:"id,name,version,status,philosophy",order:"name",nameField:"name",descriptionField:false},
    "fitness-methodology":{table:"fitness_methodologies",label:"Fitness Methodology",select:"id,name,version,status,philosophy",order:"name",nameField:"name",descriptionField:false},
    habits:{table:"standard_habits",label:"Habits",select:"id,title,frequency,target_per_period,unit,instructions",order:"title",descriptionField:false},
    articles:{table:"learning_articles",label:"Articles",select:"id,title,description,status,published_at,updated_at",order:"title",createdBy:false},
    courses:{table:"learning_courses",label:"Courses",select:"id,title,description,status,estimated_minutes,version",order:"title"},
    challenges:{table:"wellness_challenges",label:"Challenges",select:"id,title,description,status,scope,starts_on,ends_on,created_by",order:"title"},
    "meal-plans":{table:"meal_plan_templates",label:"Meal Plans",select:"id,title,description,status,days_count",order:"title"},
    recipes:{table:"recipes",label:"Recipes",select:"id,methodology_id,title,status,meal_type,servings,prep_minutes,cook_minutes,image_url,image_alt,nutrition,nutrition_calculated_at,nutrition_calculation_meta",order:"title",descriptionField:false},
    foods:{table:"food_catalog",label:"Foods & Ingredients",select:"id,methodology_id,name,category,guidance_status,serving_guidance,image_url,image_alt,nutrition,active,provider,fdc_id,source_data_type,source_version,revitalized_approved",order:"name",nameField:"name",createdBy:false},
    fitness:{table:"fitness_programs",label:"Fitness Programs",select:"id,title,description,status,difficulty,environment,weeks,image_url,image_alt",order:"title"},
    workouts:{table:"workout_templates",label:"Workouts",select:"id,title,description,status,category,difficulty,environment,duration_minutes,image_url,image_alt,workout_type,muscle_groups,equipment",order:"title"},
    exercises:{table:"exercise_catalog",label:"Exercises",select:"id,name,category,status,difficulty,environment,equipment,instructions,restriction_notes,video_url,tags,image_url,image_alt,primary_muscle_group,secondary_muscle_groups,movement_type,low_impact,exercise_provider,provider_exercise_id,exercise_source_version,exercise_source,revitalized_approved,rva_muscles,functional_movement,coaching_cues",order:"name",nameField:"name"},
    resources:{table:"resource_library",label:"Resources",select:"id,title,description,status,resource_type,resource_url,category",order:"title"}
  };
  let contentCache={};
  let contentEdit=null, contentEpoch=0, contentBusy=false, contentReadEpoch=0;
  let activeContent="courses";
  let nutritionMethodologies=[];
  let fitnessMethodologies=[];
  let nutritionNutrients=[];

  const slugify=(value)=>String(value||"").trim().toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,100);

  const contentDetail=(key,row)=>{
    if(key==="articles")return row.published_at ? "Learn · "+new Date(row.published_at).toLocaleDateString() : "Learn article";
    if(key==="habits")return [row.target_per_period,row.unit,row.frequency].filter(Boolean).join(" ");
    if(key==="courses")return [row.version?"Version "+row.version:null,row.estimated_minutes?row.estimated_minutes+" min":null].filter(Boolean).join(" · ")||"Course Content";
    if(key==="challenges")return [row.scope?portal.titleCase(row.scope):null,row.starts_on&&row.ends_on?row.starts_on+" to "+row.ends_on:null].filter(Boolean).join(" · ")||"Wellness Challenge";
    if(key==="meal-plans")return row.days_count?row.days_count+" day plan":"Meal Plan Template";
    if(key==="recipes")return [row.meal_type?portal.titleCase(row.meal_type):null,row.nutrition?.protein_g!==undefined?row.nutrition.protein_g+"g protein":null,row.prep_minutes?row.prep_minutes+" min prep":null,row.cook_minutes?row.cook_minutes+" min cook":null].filter(Boolean).join(" · ")||"Recipe";
    if(key==="foods")return [row.category?portal.titleCase(row.category):null,row.serving_guidance||null,row.nutrition?.protein_g!==undefined?row.nutrition.protein_g+"g protein":null].filter(Boolean).join(" · ")||"Food / Ingredient";
    if(key==="fitness")return [row.difficulty?portal.titleCase(row.difficulty):null,row.environment?portal.titleCase(row.environment):null,row.weeks?row.weeks+" weeks":null].filter(Boolean).join(" · ")||"Fitness Program";
    if(key==="workouts")return [row.workout_type?portal.titleCase(row.workout_type):row.category?portal.titleCase(row.category):null,Array.isArray(row.muscle_groups)&&row.muscle_groups.length?row.muscle_groups.map(portal.titleCase).join(", "):null,row.difficulty?portal.titleCase(row.difficulty):null,row.duration_minutes?row.duration_minutes+" min":null].filter(Boolean).join(" · ")||"Workout";
    if(key==="exercises")return [row.primary_muscle_group?portal.titleCase(row.primary_muscle_group):null,row.movement_type?portal.titleCase(row.movement_type):row.category?portal.titleCase(row.category):null,row.difficulty?portal.titleCase(row.difficulty):null,row.low_impact?"Low Impact":null].filter(Boolean).join(" · ")||"Exercise";
    if(key==="resources")return [row.resource_type?portal.titleCase(row.resource_type):null,row.category||null].filter(Boolean).join(" · ")||"Resource";
    return "";
  };

  function methodologyOptions(rows){
    if(!rows.length)return '<option value="">No methodology configured</option>';
    return rows.map(row=>'<option value="'+row.id+'">'+String(row.name||"Methodology").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")+'</option>').join("");
  }

  const escapeHtml=(value)=>String(value??"")
    .replaceAll("&","&amp;")
    .replaceAll("<","&lt;")
    .replaceAll(">","&gt;")
    .replaceAll('"',"&quot;")
    .replaceAll("'","&#39;");

  function nutritionField(row){
    const step=row.unit==="kcal"||row.unit==="mg"||row.unit==="µg"?"0.1":"0.01";
    return '<label><span>'+escapeHtml(row.name)+' ('+escapeHtml(row.unit)+')</span><input type="number" min="0" step="'+step+'" data-nutrient-key="'+escapeHtml(row.nutrient_key)+'"></label>';
  }

  function nutritionFieldsMarkup(){
    if(!nutritionNutrients.length){
      return '<div class="program-content-nutrient-empty">Nutrient catalog is unavailable.</div>';
    }
    const core=nutritionNutrients.filter((row)=>row.default_visible);
    const advanced=nutritionNutrients.filter((row)=>!row.default_visible);
    const categories=[...new Set(advanced.map((row)=>row.category))];
    const groups=categories.map((category)=>{
      const label=portal.titleCase(String(category).replaceAll("_"," "));
      const fields=advanced.filter((row)=>row.category===category).map(nutritionField).join("");
      return '<section class="program-content-nutrient-group"><strong>'+escapeHtml(label)+'</strong><div class="program-content-nutrient-grid">'+fields+'</div></section>';
    }).join("");
    return '<section class="program-content-nutrient-core wide"><div class="program-content-nutrient-head"><strong>Core Nutrition</strong><span>Common nutrition facts shown first.</span></div><div class="program-content-nutrient-grid">'+core.map(nutritionField).join("")+'</div></section>'+
      '<details class="program-content-nutrient-details wide"><summary>Full Nutrient Profile ('+nutritionNutrients.length+' tracked nutrients & compounds)</summary><p>Use any fields available from the source food, label, laboratory database or ReVitalized recipe calculation. Blank values stay unknown rather than being treated as zero.</p>'+groups+'</details>';
  }

  function renderDynamicFields(){
    if(!dynamicFields||!contentType)return;
    const type=contentType.value;
    const habit = type==="habits";
    contentDescription?.closest("label")?.classList.toggle("hidden",habit||["recipes","foods","exercises","nutrition-methodology","fitness-methodology"].includes(type));
    if(!contentEdit)contentForm.querySelector('[type="submit"]').textContent=habit?"Save habit":"Save Draft";
    contentModal.querySelector(".program-content-intro").textContent=habit
      ? "Save a reusable habit, then choose who should receive it. You can tailor each assignment in Manage Coaching."
      : "Create a draft for the member and coach experience. You can publish it when it is ready.";
    if(habit){
      dynamicFields.innerHTML = `
        <label><span>Frequency</span><select id="content-habit-frequency" required>
          <option value="daily">Daily</option><option value="weekly">Weekly</option>
        </select></label>
        <label><span>Target per period</span><input type="number" id="content-habit-target" step="0.1" min="0.1" max="100000" required></label>
        <label><span>Unit</span><input id="content-habit-unit" maxlength="60"></label>
        <label class="wide"><span>Member instructions</span><textarea rows="3" maxlength="3000" id="content-habit-instructions" required></textarea></label>`;
    }else if(type==="nutrition-methodology"||type==="fitness-methodology"){
      dynamicFields.innerHTML='<label><span>Version</span><input id="content-version" type="text" value="1.0" maxlength="30" required></label><label class="wide"><span>Philosophy / reusable guidance</span><textarea id="content-philosophy" rows="8" maxlength="20000"></textarea></label>';
    }else if(type==="courses"){
      dynamicFields.innerHTML='<label><span>Estimated minutes</span><input id="content-estimated-minutes" type="number" min="0" step="1"></label><label><span>Version</span><input id="content-version" type="text" value="1.0" maxlength="30"></label>';
    }else if(type==="articles"){
      contentModal.querySelector(".program-content-intro").textContent="The description appears in Learn. Members can open the full article after you publish it.";
      dynamicFields.innerHTML='<label class="wide"><span>Article text</span><textarea id="content-body" rows="10" maxlength="50000" required></textarea></label>';
    }else if(type==="challenges"){
      dynamicFields.innerHTML='<label><span>Scope</span><select id="content-scope"><option value="individual">Individual</option><option value="household">Household</option><option value="both">Individual + Household</option></select></label><label><span>Goal type</span><select id="content-goal-type"><option value="custom">Custom</option><option value="metric">Metric</option></select></label><label><span>Starts on</span><input id="content-starts-on" type="date" required></label><label><span>Ends on</span><input id="content-ends-on" type="date" required></label><label><span>Target metric key</span><input id="content-target-key" type="text" maxlength="80" placeholder="steps, water_oz, workouts..."></label><label><span>Target value</span><input id="content-target-value" type="number" min="0.01" step="0.01" required></label><label><span>Unit</span><input id="content-unit" type="text" maxlength="40"></label><label><span>Points available</span><input id="content-points" type="number" min="0" step="1" value="100"></label>';
      const typeSelect=document.getElementById("content-goal-type");
      typeSelect.addEventListener("change",syncChallengeFields);
      syncChallengeFields();
    }else if(type==="meal-plans"){
      dynamicFields.innerHTML='<label class="wide"><span>Nutrition methodology</span><select id="content-methodology" required>'+methodologyOptions(nutritionMethodologies)+'</select></label><label><span>Days in plan</span><input id="content-days" type="number" min="1" max="90" step="1" value="7"></label>';
    }else if(type==="recipes"){
      dynamicFields.innerHTML='<label class="wide"><span>Nutrition methodology</span><select id="content-methodology" required>'+methodologyOptions(nutritionMethodologies)+'</select></label><label><span>Meal type</span><select id="content-meal-type"><option value="breakfast">Breakfast</option><option value="lunch">Lunch</option><option value="dinner">Dinner</option><option value="snack">Snack</option><option value="beverage">Beverage</option><option value="other">Other</option><option value="remedy">Remedy</option><option value="desserts">Desserts</option></select></label><label><span>Servings</span><input id="content-servings" type="number" min="0.1" step="0.1"></label><label><span>Prep minutes</span><input id="content-prep" type="number" min="0" step="1"></label><label><span>Cook minutes</span><input id="content-cook" type="number" min="0" step="1"></label><label class="wide"><span>Main image URL</span><input id="content-image-url" type="url" maxlength="1200" placeholder="https://..."></label><label class="wide"><span>Image alt text</span><input id="content-image-alt" type="text" maxlength="240" placeholder="Grilled chicken bowl"></label>'+nutritionFieldsMarkup()+'<label class="wide"><span>Instructions</span><textarea id="content-instructions" rows="5"></textarea></label>';
    }else if(type==="foods"){
      dynamicFields.innerHTML='<label class="wide"><span>Nutrition methodology</span><select id="content-methodology" required>'+methodologyOptions(nutritionMethodologies)+'</select></label><label><span>Brand (optional)</span><input id="content-brand" type="text" maxlength="160"></label><label><span>Category</span><input id="content-category" type="text" maxlength="80" placeholder="Protein, Produce, Grain..."></label><label><span>Barcode / UPC</span><input id="content-barcode" type="text" maxlength="80"></label><label><span>Serving size</span><input id="content-serving-size" type="number" min="0" step="0.01" placeholder="1"></label><label><span>Serving unit</span><input id="content-serving-unit" type="text" maxlength="40" placeholder="cup, tbsp, oz..."></label><label><span>Grams per serving</span><input id="content-grams-serving" type="number" min="0" step="0.01" placeholder="Preferred for recipe calculation"></label><label class="wide"><span>Serving guidance</span><input id="content-serving-guidance" type="text" maxlength="240" placeholder="3 oz cooked, 1 cup..."></label><label><span>Nutrition data source</span><input id="content-data-source" type="text" maxlength="120" placeholder="USDA, manufacturer label, ReVitalized custom"></label><label><span>Source record ID</span><input id="content-source-record-id" type="text" maxlength="180"></label><label class="program-content-check"><input id="content-source-verified" type="checkbox"><span>Source verified</span></label><label class="wide"><span>Ingredient image URL (optional)</span><input id="content-image-url" type="url" maxlength="1200" placeholder="https://..."></label><label class="wide"><span>Image alt text</span><input id="content-image-alt" type="text" maxlength="240"></label>'+nutritionFieldsMarkup();
    }else if(type==="fitness"){
      dynamicFields.innerHTML='<label class="wide"><span>Fitness methodology</span><select id="content-methodology" required>'+methodologyOptions(fitnessMethodologies)+'</select></label><label><span>Difficulty</span><select id="content-difficulty"><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></label><label><span>Environment</span><select id="content-environment"><option value="either">Home or Gym</option><option value="home">Home</option><option value="gym">Gym</option></select></label><label><span>Weeks</span><input id="content-weeks" type="number" min="1" step="1"></label><label class="wide"><span>Program image URL</span><input id="content-image-url" type="url" maxlength="1200" placeholder="https://..."></label><label class="wide"><span>Image alt text</span><input id="content-image-alt" type="text" maxlength="240"></label>';
    }else if(type==="workouts"){
      dynamicFields.innerHTML='<label class="wide"><span>Fitness methodology</span><select id="content-methodology" required>'+methodologyOptions(fitnessMethodologies)+'</select></label><label><span>Workout type</span><select id="content-workout-type"><option value="strength">Strength / Weights</option><option value="cardio">Cardio</option><option value="hiit">HIIT</option><option value="mobility">Mobility</option><option value="stretching">Stretching</option><option value="core">Core</option><option value="bodyweight">Bodyweight</option><option value="bands">Resistance Bands</option><option value="recovery">Recovery / Low Impact</option><option value="circuit">Circuit Training</option><option value="conditioning">Conditioning</option><option value="aquatic">Pool / Aquatic</option></select></label><label><span>Category</span><input id="content-category" type="text" maxlength="80" placeholder="Upper Body, Lower Body, Full Body..."></label><label class="wide"><span>Muscle groups</span><input id="content-muscle-groups" type="text" maxlength="500" placeholder="chest, back, shoulders"></label><label class="wide"><span>Equipment</span><input id="content-equipment" type="text" maxlength="500" placeholder="dumbbells, bench, resistance bands"></label><label><span>Difficulty</span><select id="content-difficulty"><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></label><label><span>Environment</span><select id="content-environment"><option value="either">Home or Gym</option><option value="home">Home</option><option value="gym">Gym</option></select></label><label><span>Duration minutes</span><input id="content-duration" type="number" min="1" step="1"></label><label class="wide"><span>Workout image URL</span><input id="content-image-url" type="url" maxlength="1200" placeholder="https://..."></label><label class="wide"><span>Image alt text</span><input id="content-image-alt" type="text" maxlength="240"></label>';
    }else if(type==="exercises"){
      dynamicFields.innerHTML='<label class="wide"><span>Fitness methodology</span><select id="content-methodology" required>'+methodologyOptions(fitnessMethodologies)+'</select></label><label><span>Exercise type</span><select id="content-movement-type"><option value="strength">Strength / Weights</option><option value="cardio">Cardio</option><option value="hiit">HIIT</option><option value="mobility">Mobility</option><option value="stretching">Stretching</option><option value="core">Core</option><option value="bodyweight">Bodyweight</option><option value="bands">Resistance Bands</option><option value="recovery">Recovery / Low Impact</option><option value="aquatic">Pool / Aquatic</option></select></label><label><span>Primary muscle group</span><select id="content-primary-muscle"><option value="chest">Chest</option><option value="back">Back</option><option value="shoulders">Shoulders</option><option value="biceps">Biceps</option><option value="triceps">Triceps</option><option value="forearms">Forearms</option><option value="core">Core / Abs</option><option value="glutes">Glutes</option><option value="quadriceps">Quadriceps</option><option value="hamstrings">Hamstrings</option><option value="calves">Calves</option><option value="full_body">Full Body</option></select></label><label class="wide"><span>Secondary muscle groups</span><input id="content-secondary-muscles" type="text" maxlength="500" placeholder="triceps, shoulders"></label><label class="wide"><span>Equipment</span><input id="content-equipment" type="text" maxlength="500" placeholder="dumbbells, barbell, cable"></label><label><span>Difficulty</span><select id="content-difficulty"><option value="all">All Levels</option><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></label><label><span>Environment</span><select id="content-environment"><option value="either">Home or Gym</option><option value="home">Home</option><option value="gym">Gym</option></select></label><label class="wide"><span>Exercise image URL</span><input id="content-image-url" type="url" maxlength="1200" placeholder="https://..."></label><label class="wide"><span>Demo video URL (optional)</span><input id="content-video-url" type="url" maxlength="1200" placeholder="https://..."></label><label class="wide"><span>Image alt text</span><input id="content-image-alt" type="text" maxlength="240"></label><label class="wide"><span>Instructions / coaching cues</span><textarea id="content-instructions" rows="4"></textarea></label><label class="wide"><span>Restrictions / modifications</span><textarea id="content-restrictions" rows="3" placeholder="Low knee impact, no jumping, seated option..."></textarea></label><label class="program-content-check"><input id="content-low-impact" type="checkbox"><span>Low-impact option</span></label>';
    }else{
      dynamicFields.innerHTML='<label><span>Resource type</span><select id="content-resource-type"><option value="pdf">PDF</option><option value="video">Video</option><option value="audio">Audio</option><option value="worksheet">Worksheet</option><option value="link">Link</option><option value="guide">Guide</option><option value="other">Other</option></select></label><label><span>Category</span><input id="content-resource-category" type="text" maxlength="80" placeholder="Getting Started, Nutrition, Coaching..."></label><label class="wide"><span>Upload file</span><input id="content-resource-file" type="file" accept="application/pdf,image/jpeg,image/png,audio/mpeg,video/mp4" aria-describedby="resource-file-help"><small id="resource-file-help">PDF, JPG, PNG, MP3 or MP4 · Up to 25 MB</small></label><label class="wide"><span>Or enter a resource URL</span><input id="content-resource-url" type="url" maxlength="1000" placeholder="https://..."></label>';
    }
    if(type==="exercises")window.RA_EXERCISE_LIBRARY?.fields(dynamicFields);
  }

  function syncChallengeFields(){
    const metric=document.getElementById("content-goal-type").value==="metric";
    const key=document.getElementById("content-target-key");
    key.required=metric;
    key.closest("label").classList.toggle("hidden",!metric);
  }

  function openContentModal(){
    if(!contentModal||!canManagePrograms())return;
    contentEpoch++; contentEdit=null; contentBusy=false; contentType.disabled=false;contentTitle.disabled=false;
    document.getElementById("program-content-modal-title").textContent="Create new content";
    contentForm.querySelector('[type="submit"]').textContent="Save Draft";
    if(contentType)contentType.value=activeContent;
    if(contentTitle)contentTitle.value="";
    if(contentDescription)contentDescription.value="";
    renderDynamicFields();
    if(formStatus)portal.showStatus(formStatus,"");
    contentModal.classList.remove("hidden");
    contentModal.setAttribute("aria-hidden","false");
    contentTitle?.focus();
  }

  function closeContentModal(){
    contentEpoch++; contentEdit=null; contentBusy=false;
    if(!contentModal)return;
    contentType.disabled=false;contentTitle.disabled=false;
    contentModal.classList.add("hidden");
    contentModal.setAttribute("aria-hidden","true");
    contentForm?.reset();
    if(contentType)contentType.value=activeContent;
    renderDynamicFields();
    if(formStatus)portal.showStatus(formStatus,"");
  }

  function recipeOnReview(key,row){
    return key==="recipes"&&Object.hasOwn(row?.nutrition_calculation_meta||{},"cronometer_import");
  }

  async function editContent(key,row){
    if(!canManagePrograms())return;
    activeContent=key;openContentModal();
    const epoch=contentEpoch;
    if(key==="articles"){
      contentBusy=true;
      contentType.disabled=true;
      portal.showStatus(formStatus,"Opening article…");
    }
    if(key==="challenges"){
      contentBusy=true;
      contentType.disabled=true;
      portal.showStatus(formStatus,"Opening challenge…");
    }
    const projection=key==="articles" ? contentSources[key].select+",body" : "*";
    const {data,error}=await client.from(contentSources[key].table).select(projection).eq("id",row.id).single();
    if(epoch!==contentEpoch)return;
    if(error){portal.showStatus(formStatus,error.message,"error");return;}
    contentEdit=data;contentType.disabled=true;
    document.getElementById("program-content-modal-title").textContent="Edit "+(data.title||data.name||"content");
    contentTitle.value=data.title||data.name||"";contentDescription.value=data.description||"";
    contentForm.querySelector('[type="submit"]').textContent="Save Changes";
    const aliases={points:"points_available",methodology:"methodology_id",days:"days_count",prep:"prep_minutes",cook:"cook_minutes",duration:"duration_minutes",primary_muscle:"primary_muscle_group",secondary_muscles:"secondary_muscle_groups",restrictions:"restriction_notes",grams_serving:"grams_per_serving"};
    dynamicFields.querySelectorAll("input,select,textarea").forEach(input=>{
      const field=input.id.replace(/^content-/,"").replaceAll("-","_");
      const value=input.dataset.nutrientKey?data.nutrition?.[input.dataset.nutrientKey]:data[aliases[field]||field];
      if(key==="recipes"&&(data.nutrition_calculated_at||recipeOnReview(key,data))&&input.dataset.nutrientKey)input.disabled=true;
      if(input.type==="checkbox")input.checked=value===true;
      else input.value=Array.isArray(value)?value.join(", "):value??"";
      if(key==="foods"&&data.provider==='usda_fdc'&&(input.dataset.nutrientKey||["content-brand","content-barcode","content-serving-size","content-serving-unit","content-grams-serving","content-data-source","content-source-record-id","content-source-verified"].includes(input.id)))input.disabled=true;
    });
    if(key==="articles"){
      contentBusy=false;
      if(data.status==="published")contentModal.querySelector(".program-content-intro").textContent="Saved changes appear immediately in Learn for all members with access.";
      portal.showStatus(formStatus,"");
    }
    if(key==="challenges"){
      contentBusy=false;
      document.getElementById("content-scope").disabled=true;
      contentModal.querySelector(".program-content-intro").textContent="Changes apply to everyone enrolled. Dates and goal type determine which entries count. Existing entries are kept.";
      syncChallengeFields();
      portal.showStatus(formStatus,"");
    }
    if(key==="exercises"){dynamicFields.querySelector(".exercise-local-fields")?.remove();window.RA_EXERCISE_LIBRARY?.fields(dynamicFields,data);}
    if(recipeOnReview(key,data)){
      contentModal.querySelector(".program-content-intro").textContent="Nutrition calculation is paused for editorial review. Saved values stay unchanged. Use Build Recipe to check the method and ingredient count.";
    }
    // Composition remains bound to its original methodology.
    const methodology=document.getElementById("content-methodology");if(methodology)methodology.disabled=true;
    if(key==="foods"&&data.provider==='usda_fdc'){contentTitle.disabled=true;portal.showStatus(formStatus,"USDA composition is read-only. Use Refresh from Source to update it.");}
  }

  async function updateContentStatus(key,row,nextStatus){
    if(!canManagePrograms())return;
    const epoch=contentEpoch;
    const source=contentSources[key];
    if(key==="articles"){
      const {data,error}=await client.from(source.table).update({status:nextStatus})
        .eq("id",row.id).eq("updated_at",row.updated_at).select("id");
      if(epoch!==contentEpoch)return;
      if(error||!data?.length)window.alert("Could not change this article. Check your permissions and reopen the latest version.");
      await loadContent();
      return;
    }
    let payload;
    if(key==="foods"){
      payload={active:nextStatus==="active",updated_at:new Date().toISOString()};
    }else{
      payload={status:nextStatus,updated_at:new Date().toISOString()};
      if(nextStatus==="published")payload.published_at=new Date().toISOString();
    }
    const {error}=await client.from(source.table).update(payload).eq("id",row.id);
    if(epoch!==contentEpoch)return;
    if(error){window.alert(error.message);return;}
    await loadContent();
  }


  let courseBuilderModal=null;
  let courseBuilderCourse=null;
  let courseBuilderModules=[];
  let courseBuilderLessons=[];
  let courseModuleEdit=null;
  const courseModuleFields="id,course_id,title,description,module_order,active";
  let courseLessonEdit=null;
  const courseLessonEditFields="id,module_id,title,description,content_html,status,updated_at";

  function ensureCourseBuilder(){
    if(courseBuilderModal)return courseBuilderModal;
    courseBuilderModal=document.createElement("div");
    courseBuilderModal.className="course-builder-modal hidden";
    courseBuilderModal.setAttribute("aria-hidden","true");
    courseBuilderModal.innerHTML=
      '<div class="course-builder-backdrop" data-course-builder-close></div>'+
      '<section class="course-builder-dialog" role="dialog" aria-modal="true" aria-labelledby="course-builder-title">'+
        '<button class="course-builder-close" type="button" aria-label="Close">×</button>'+
        '<p class="eyebrow">COURSE BUILDER</p>'+
        '<h2 id="course-builder-title">Build Course</h2>'+
        '<p class="course-builder-intro">Edit a module or lesson here. Members see saved changes to published content when they open the course.</p>'+
        '<form id="course-module-editor" class="course-builder-create" aria-labelledby="course-module-editor-title" hidden>'+
          '<div><strong id="course-module-editor-title">Edit module</strong><span>Saving keeps the same lessons and publication settings.</span></div>'+
          '<div class="course-builder-inline">'+
            '<label><span>Module title</span><input name="moduleTitle" type="text" maxlength="120" required></label>'+
            '<label><span>Order</span><input name="moduleOrder" type="number" min="1" max="2147483647" step="1" required></label>'+
          '</div>'+
          '<label><span>Description</span><textarea name="moduleDescription" rows="3"></textarea></label>'+
          '<div class="course-builder-module-actions">'+
            '<button class="primary" type="submit">Save module</button>'+
            '<button type="button" data-close-module-editor>Cancel</button>'+
          '</div>'+
          '<p class="form-status" role="status"></p>'+
        '</form>'+
        '<form id="course-lesson-editor" class="course-builder-create" aria-labelledby="course-lesson-editor-title" hidden>'+
          '<div><strong id="course-lesson-editor-title">Edit lesson</strong><span id="course-lesson-editor-context"></span></div>'+
          '<label><span>Lesson title</span><input name="lessonTitle" type="text" required></label>'+
          '<label><span>Description</span><textarea name="lessonDescription" rows="2"></textarea></label>'+
          '<label><span>Lesson content</span><textarea name="lessonContent" rows="10" aria-describedby="course-lesson-content-help"></textarea></label>'+
          '<p id="course-lesson-content-help" class="course-builder-intro"></p>'+
          '<div class="course-builder-lesson-actions">'+
            '<button class="primary" type="submit">Save lesson</button>'+
            '<button type="button" data-close-lesson-editor>Close lesson editor</button>'+
          '</div>'+
          '<p class="form-status" role="status"></p>'+
        '</form>'+
        '<div id="course-builder-list" class="course-builder-list"></div>'+
        '<div class="course-builder-create-grid">'+
          '<section class="course-builder-create">'+
            '<div><strong>Add Module</strong><span>Create a new section inside this course.</span></div>'+
            '<label><span>Module Title</span><input id="course-builder-module-title" type="text" maxlength="120"></label>'+
            '<label><span>Description</span><textarea id="course-builder-module-description" rows="3"></textarea></label>'+
            '<label><span>Order</span><input id="course-builder-module-order" type="number" min="1" step="1" value="1"></label>'+
            '<button id="course-builder-add-module" class="primary" type="button">Add Module</button>'+
          '</section>'+
          '<section class="course-builder-create">'+
            '<div><strong>Add Lesson</strong><span>Add content to one of the course modules.</span></div>'+
            '<label><span>Module</span><select id="course-builder-lesson-module"></select></label>'+
            '<label><span>Lesson Title</span><input id="course-builder-lesson-title" type="text" maxlength="140"></label>'+
            '<div class="course-builder-inline">'+
              '<label><span>Type</span><select id="course-builder-lesson-type"><option value="content">Content</option><option value="video">Video</option><option value="audio">Audio</option><option value="article">Article</option><option value="worksheet">Worksheet</option><option value="checkin">Check-In</option></select></label>'+
              '<label><span>Duration</span><input id="course-builder-lesson-duration" type="number" min="0" step="1" placeholder="Minutes"></label>'+
            '</div>'+
            '<label><span>Media URL</span><input id="course-builder-lesson-media" type="url" maxlength="1000" placeholder="Optional"></label>'+
            '<label><span>Description</span><textarea id="course-builder-lesson-description" rows="3"></textarea></label>'+
            '<label class="course-builder-check"><input id="course-builder-lesson-required" type="checkbox" checked><span>Required For Completion</span></label>'+
            '<button id="course-builder-add-lesson" class="primary" type="button">Add Lesson</button>'+
          '</section>'+
        '</div>'+
        '<p id="course-builder-status" class="form-status" aria-live="polite"></p>'+
      '</section>';
    document.body.append(courseBuilderModal);
    courseBuilderModal.querySelector("[data-course-builder-close]")?.addEventListener("click",closeCourseBuilder);
    courseBuilderModal.querySelector(".course-builder-close")?.addEventListener("click",closeCourseBuilder);
    courseBuilderModal.querySelector("#course-builder-add-module")?.addEventListener("click",addCourseModule);
    courseBuilderModal.querySelector("#course-builder-add-lesson")?.addEventListener("click",addCourseLesson);
    courseBuilderModal.querySelector("#course-module-editor").addEventListener("submit",saveCourseModule);
    courseBuilderModal.querySelector("[data-close-module-editor]").addEventListener("click",()=>closeCourseModuleEditor(true));
    courseBuilderModal.querySelector("#course-lesson-editor").addEventListener("submit",saveCourseLesson);
    courseBuilderModal.querySelector("[data-close-lesson-editor]").addEventListener("click",()=>closeCourseLessonEditor(true));
    return courseBuilderModal;
  }

  function closeCourseBuilder(){
    if(!courseBuilderModal)return;
    courseBuilderModal.classList.add("hidden");
    courseBuilderModal.setAttribute("aria-hidden","true");
    closeCourseModuleEditor();
    closeCourseLessonEditor();
    courseBuilderModal.querySelector("#course-builder-list").replaceChildren();
    courseBuilderModal.querySelector("#course-builder-lesson-module").replaceChildren();
    courseBuilderModal.querySelector("#course-builder-status").textContent="";
    courseBuilderCourse=null;
    courseBuilderModules=[];
    courseBuilderLessons=[];
  }

  function closeCourseModuleEditor(restoreFocus=false){
    const opener=courseModuleEdit?.opener;
    courseModuleEdit=null;
    const form=courseBuilderModal?.querySelector("#course-module-editor");
    if(!form)return;
    form.hidden=true;
    form.reset();
    for(const control of form.elements)control.disabled=false;
    form.querySelector(".form-status").textContent="";
    if(restoreFocus&&opener?.isConnected)opener.focus();
  }

  function openCourseModuleEditor(row,opener){
    const session=portal.captureStaffSession();
    if(!courseBuilderCourse||!canManagePrograms()||!portal.isStaffSessionCurrent(session)||
       courseModuleEdit?.saving||courseLessonEdit?.saving||!opener.isConnected)return;
    closeCourseLessonEditor();
    closeCourseModuleEditor();
    courseModuleEdit={course:courseBuilderCourse,row,opener,session,saving:false};
    const form=courseBuilderModal.querySelector("#course-module-editor");
    form.elements.moduleTitle.value=row.title;
    form.elements.moduleDescription.value=row.description||"";
    form.elements.moduleOrder.value=row.module_order;
    form.hidden=false;
    form.elements.moduleTitle.focus();
    form.scrollIntoView?.({block:"nearest"});
  }

  async function saveCourseModule(event){
    event.preventDefault();
    const state=courseModuleEdit;
    const current=()=>courseModuleEdit===state&&courseBuilderCourse===state.course&&
      portal.isStaffSessionCurrent(state.session)&&canManagePrograms();
    if(!state||state.saving||!current())return;
    const form=event.currentTarget;
    const status=form.querySelector(".form-status");
    const row=state.row;
    const title=form.elements.moduleTitle.value.trim();
    const description=form.elements.moduleDescription.value.trim()||null;
    const order=form.elements.moduleOrder.valueAsNumber;
    if(!title||title.length>120){
      portal.showStatus(status,"Enter a module title of up to 120 characters.","error");
      form.elements.moduleTitle.focus();
      return;
    }
    if(!Number.isInteger(order)||order<1||order>2147483647){
      portal.showStatus(status,"Enter a positive whole number for the order.","error");
      form.elements.moduleOrder.focus();
      return;
    }
    const duplicate="Another module uses this order. Choose an unused number.";
    if(courseBuilderModules.some(other=>other.id!==row.id&&other.module_order===order)){
      portal.showStatus(status,duplicate,"error");
      form.elements.moduleOrder.focus();
      return;
    }
    if(title===row.title&&description===row.description&&order===row.module_order){
      portal.showStatus(status,"No changes to save.");
      return;
    }
    state.saving=true;
    for(const control of form.elements)control.disabled=true;
    portal.showStatus(status,"Saving module…");
    try{
      // Modules have no revision timestamp. Match the original editable values
      // so concurrent changes, including a cleared description, cannot be lost.
      let query=client.from("learning_modules").update({title,description,module_order:order})
        .eq("id",row.id).eq("course_id",state.course.id)
        .eq("title",row.title).eq("module_order",row.module_order);
      query=row.description===null?query.is("description",null):query.eq("description",row.description);
      const {data,error}=await query.select(courseModuleFields).maybeSingle();
      if(!current())return;
      if(error){
        portal.showStatus(status,error.code==="23505"?duplicate:"Could not save the module. Check your access and try again.","error");
        return;
      }
      if(!data){
        portal.showStatus(status,"This module changed or is no longer available. Reopen the course before saving again.","error");
        return;
      }
      state.row=data;
      form.elements.moduleTitle.value=data.title;
      form.elements.moduleDescription.value=data.description||"";
      form.elements.moduleOrder.value=data.module_order;
      courseBuilderModules=courseBuilderModules.map(module=>module.id===data.id?data:module)
        .sort((a,b)=>a.module_order-b.module_order);
      renderCourseBuilder();
      portal.showStatus(status,"Module saved. Lesson publication settings are unchanged.","success");
    }catch{
      if(current())portal.showStatus(status,"Could not confirm the save. Reopen the course to check the module.","error");
    }finally{
      if(current()){
        state.saving=false;
        for(const control of form.elements)control.disabled=false;
        form.querySelector('[type="submit"]').focus();
      }
    }
  }

  function closeCourseLessonEditor(restoreFocus=false){
    const opener=courseLessonEdit?.opener;
    courseLessonEdit=null;
    const form=courseBuilderModal?.querySelector("#course-lesson-editor");
    if(!form)return;
    form.hidden=true;
    form.reset();
    form.querySelector(".form-status").textContent="";
    if(restoreFocus&&opener?.isConnected)opener.focus();
  }

  function setLessonEditorEnabled(form,enabled){
    form.elements.lessonTitle.disabled=!enabled;
    form.elements.lessonDescription.disabled=!enabled;
    form.elements.lessonContent.disabled=!enabled;
    form.querySelector('[type="submit"]').disabled=!enabled;
  }

  async function openCourseLessonEditor(module,lesson,opener){
    if(!courseBuilderCourse||!canManagePrograms()||courseLessonEdit?.saving||courseModuleEdit?.saving)return;
    closeCourseModuleEditor();
    closeCourseLessonEditor();
    const state={course:courseBuilderCourse,actor:portal.currentUserId(),row:null,opener,saving:false};
    courseLessonEdit=state;
    const form=courseBuilderModal.querySelector("#course-lesson-editor");
    const status=form.querySelector(".form-status");
    form.querySelector("#course-lesson-editor-context").textContent=state.course.title+" · "+module.title;
    form.querySelector("#course-lesson-content-help").textContent="";
    form.hidden=false;
    setLessonEditorEnabled(form,false);
    portal.showStatus(status,"Loading lesson…");
    form.querySelector("[data-close-lesson-editor]").focus();
    try{
      const {data,error}=await client.from("learning_lessons").select(courseLessonEditFields)
        .eq("id",lesson.id).eq("module_id",module.id).maybeSingle();
      if(!currentCourseLessonEdit(state))return;
      if(error||!data){portal.showStatus(status,"Could not open this lesson. Reopen the course and try again.","error");return;}
      fillCourseLessonEditor(form,state,data);
      setLessonEditorEnabled(form,true);
      status.textContent="";
      form.elements.lessonTitle.focus();
    }catch{
      if(currentCourseLessonEdit(state))portal.showStatus(status,"Could not open this lesson. Try again.","error");
    }
  }

  function currentCourseLessonEdit(state){
    return courseLessonEdit===state&&courseBuilderCourse===state.course&&portal.currentUserId()===state.actor&&canManagePrograms();
  }

  function serializeLessonParagraphs(text){
    const container=document.createElement("div");
    for(const paragraph of text.trim().split(/\n\s*\n/)){
      const element=document.createElement("p");
      paragraph.split("\n").forEach((line,index)=>{
        if(index)element.append(document.createElement("br"));
        element.append(document.createTextNode(line));
      });
      container.append(element);
    }
    return container.innerHTML;
  }

  function fillCourseLessonEditor(form,state,row){
    const body=row.content_html||"";
    let editorBody=body;
    state.html=/<(?:[a-z!][^>]*|\/[a-z][^>]*)>/i.test(body);
    if(body.startsWith("<p>")&&body.endsWith("</p>")){
      const template=document.createElement("template");
      template.innerHTML=body.replace(/<\/p><p>/g,"\n\n").replace(/<br>/g,"\n").slice(3,-4);
      const plain=template.content.textContent;
      if(serializeLessonParagraphs(plain)===body){state.html=false;editorBody=plain;}
    }
    state.row=row;
    form.elements.lessonTitle.value=row.title;
    form.elements.lessonDescription.value=row.description||"";
    form.elements.lessonContent.value=editorBody;
    state.original={title:form.elements.lessonTitle.value,description:form.elements.lessonDescription.value,content:form.elements.lessonContent.value};
    form.querySelector("#course-lesson-content-help").textContent=state.html
      ? "This lesson uses HTML formatting. Keep its tags around the text you edit."
      : "Enter lesson text. A blank line starts a new paragraph.";
  }

  async function saveCourseLesson(event){
    event.preventDefault();
    const state=courseLessonEdit;
    if(!state?.row||state.saving||!currentCourseLessonEdit(state))return;
    const form=event.currentTarget;
    const status=form.querySelector(".form-status");
    const row=state.row;
    const title=form.elements.lessonTitle.value.trim();
    if(!title){portal.showStatus(status,"Add a lesson title.","error");form.elements.lessonTitle.focus();return;}
    const description=form.elements.lessonDescription.value;
    const content=form.elements.lessonContent.value;
    const changes={};
    if(form.elements.lessonTitle.value!==state.original.title&&title!==row.title)changes.title=title;
    if(description!==state.original.description)changes.description=description.trim()?description:null;
    if(content!==state.original.content)changes.content_html=content.trim()?(state.html?content:serializeLessonParagraphs(content)):null;
    if(!Object.keys(changes).length){portal.showStatus(status,"No changes to save.");return;}

    state.saving=true;
    setLessonEditorEnabled(form,false);
    portal.showStatus(status,"Saving lesson…");
    try{
      changes.updated_at=new Date(Math.max(Date.now(),(Date.parse(row.updated_at)||0)+1)).toISOString();
      let query=client.from("learning_lessons").update(changes).eq("id",row.id).eq("module_id",row.module_id);
      query=row.updated_at?query.eq("updated_at",row.updated_at):query.is("updated_at",null);
      const {data,error}=await query.select(courseLessonEditFields).maybeSingle();
      if(!currentCourseLessonEdit(state))return;
      if(error){portal.showStatus(status,"Could not save this lesson. Check your access and try again.","error");return;}
      if(!data){portal.showStatus(status,"This lesson changed or is no longer available. Close and reopen it before saving again.","error");return;}
      fillCourseLessonEditor(form,state,data);
      portal.showStatus(status,data.status==="published"?"Lesson saved. It is still published.":"Lesson saved. Its publication status is unchanged.","success");
      await refreshCourseBuilder();
    }catch{
      if(currentCourseLessonEdit(state))portal.showStatus(status,"Could not confirm the save. Reopen the lesson to check its content.","error");
    }finally{
      if(currentCourseLessonEdit(state)){state.saving=false;setLessonEditorEnabled(form,true);}
    }
  }

  function renderCourseBuilder(){
    ensureCourseBuilder();
    const list=courseBuilderModal.querySelector("#course-builder-list");
    const heading=courseBuilderModal.querySelector("#course-builder-title");
    const moduleSelect=courseBuilderModal.querySelector("#course-builder-lesson-module");
    if(!courseBuilderCourse||!list||!heading||!moduleSelect)return;

    heading.textContent=courseBuilderCourse.title;
    list.replaceChildren();
    const lessonTarget=moduleSelect.value;
    moduleSelect.replaceChildren();

    courseBuilderModules.forEach(module=>{
      const opt=document.createElement("option");
      opt.value=module.id;
      opt.textContent=module.module_order+". "+module.title;
      moduleSelect.append(opt);

      const card=document.createElement("article");
      card.className="course-builder-module"+(module.active?"":" inactive");

      const head=document.createElement("div");head.className="course-builder-module-head";
      const copy=document.createElement("div");
      const title=document.createElement("strong");title.textContent=module.module_order+". "+module.title;
      const desc=document.createElement("span");desc.textContent=module.description||"Course module";
      copy.append(title,desc);

      const actions=document.createElement("div");actions.className="course-builder-module-actions";
      const editModule=document.createElement("button");
      editModule.type="button";editModule.className="primary";editModule.textContent="Edit Module";
      editModule.setAttribute("aria-label","Edit module: "+module.title);
      editModule.addEventListener("click",()=>openCourseModuleEditor(module,editModule));
      if(courseModuleEdit?.row.id===module.id)courseModuleEdit.opener=editModule;
      const toggle=document.createElement("button");toggle.type="button";toggle.textContent=module.active?"Deactivate":"Activate";
      toggle.addEventListener("click",async()=>{
        toggle.disabled=true;
        const {error}=await client.from("learning_modules").update({active:!module.active}).eq("id",module.id);
        if(error){window.alert(error.message);toggle.disabled=false;return;}
        await refreshCourseBuilder();
      });
      actions.append(editModule,toggle);
      head.append(copy,actions);

      const lessonList=document.createElement("div");lessonList.className="course-builder-lessons";
      const lessons=courseBuilderLessons.filter(l=>l.module_id===module.id);
      if(!lessons.length){
        const empty=document.createElement("div");empty.className="course-builder-empty";empty.textContent="No lessons in this module yet.";lessonList.append(empty);
      }else{
        lessons.forEach(lesson=>{
          const row=document.createElement("div");row.className="course-builder-lesson";
          const lessonCopy=document.createElement("div");lessonCopy.className="course-builder-lesson-copy";
          const lessonTitle=document.createElement("strong");lessonTitle.textContent=lesson.lesson_order+". "+lesson.title;
          const lessonMeta=document.createElement("span");
          lessonMeta.textContent=[
            portal.titleCase(lesson.lesson_type||"content"),
            lesson.duration_seconds?Math.round(lesson.duration_seconds/60)+" Min":null,
            lesson.requires_completion?"Required":"Optional"
          ].filter(Boolean).join(" · ");
          lessonCopy.append(lessonTitle,lessonMeta);

          const status=document.createElement("span");status.className="course-builder-status "+lesson.status;status.textContent=portal.titleCase(lesson.status);
          const lessonActions=document.createElement("div");lessonActions.className="course-builder-lesson-actions";
          const edit=document.createElement("button");edit.type="button";edit.className="primary";edit.textContent="Edit Lesson";
          edit.setAttribute("aria-label","Edit lesson: "+lesson.title);
          edit.addEventListener("click",()=>openCourseLessonEditor(module,lesson,edit));
          if(courseLessonEdit?.row?.id===lesson.id)courseLessonEdit.opener=edit;
          const next=lesson.status==="published"?"draft":"published";
          const stateBtn=document.createElement("button");stateBtn.type="button";stateBtn.className=next==="published"?"primary":"";stateBtn.textContent=next==="published"?"Publish":"Move To Draft";
          stateBtn.addEventListener("click",async()=>{
            stateBtn.disabled=true;
            const payload={status:next,updated_at:new Date().toISOString()};
            if(next==="published")payload.published_at=new Date().toISOString();
            const {error}=await client.from("learning_lessons").update(payload).eq("id",lesson.id);
            if(error){window.alert(error.message);stateBtn.disabled=false;return;}
            await refreshCourseBuilder();
          });
          lessonActions.append(edit,stateBtn);
          row.append(lessonCopy,status,lessonActions);
          lessonList.append(row);
        });
      }

      card.append(head,lessonList);
      list.append(card);
    });

    // Editing a module can reorder the options while a lesson is being drafted.
    // Keep the intended module by ID. A removed target must be selected again.
    if(lessonTarget)moduleSelect.value=lessonTarget;
    if(!courseBuilderModules.length){
      const empty=document.createElement("div");empty.className="course-builder-empty large";empty.textContent="No modules yet. Add the first module below.";list.append(empty);
      const placeholder=document.createElement("option");placeholder.value="";placeholder.textContent="Add a module first";moduleSelect.append(placeholder);
    }

    const orderInput=courseBuilderModal.querySelector("#course-builder-module-order");
    if(orderInput)orderInput.value=String((courseBuilderModules.at(-1)?.module_order||0)+1);
  }

  async function refreshCourseBuilder(){
    const course=courseBuilderCourse;
    if(!course)return;
    try{
      const modules=await client.from("learning_modules")
        .select(courseModuleFields)
        .eq("course_id",course.id)
        .order("module_order");
      if(courseBuilderCourse!==course)return;
      if(modules.error)throw modules.error;
      courseBuilderModules=modules.data||[];
      let lessons={data:[],error:null};
      if(courseBuilderModules.length){
        lessons=await client.from("learning_lessons")
          .select("id,module_id,lesson_key,title,description,lesson_order,lesson_type,media_url,duration_seconds,requires_completion,status,published_at")
          .in("module_id",courseBuilderModules.map(m=>m.id))
          .order("lesson_order");
      }
      if(courseBuilderCourse!==course)return;
      if(lessons.error)throw lessons.error;
      courseBuilderLessons=lessons.data||[];
      renderCourseBuilder();
    }catch(error){
      if(courseBuilderCourse!==course)return;
      const status=courseBuilderModal?.querySelector("#course-builder-status");
      if(status)portal.showStatus(status,error.message||String(error),"error");
    }
  }

  async function openCourseBuilder(course){
    if(!canManagePrograms())return;
    closeCourseModuleEditor();
    closeCourseLessonEditor();
    courseBuilderCourse={...course};
    ensureCourseBuilder();
    courseBuilderModal.classList.remove("hidden");
    courseBuilderModal.setAttribute("aria-hidden","false");
    const list=courseBuilderModal.querySelector("#course-builder-list");
    if(list)list.innerHTML='<div class="course-builder-empty large">Loading course structure...</div>';
    await refreshCourseBuilder();
  }

  async function addCourseModule(){
    if(!courseBuilderCourse||!canManagePrograms())return;
    const titleInput=courseBuilderModal.querySelector("#course-builder-module-title");
    const description=courseBuilderModal.querySelector("#course-builder-module-description");
    const order=courseBuilderModal.querySelector("#course-builder-module-order");
    const status=courseBuilderModal.querySelector("#course-builder-status");
    const title=titleInput.value.trim();
    if(!title){portal.showStatus(status,"Add a module title.","error");return;}
    const moduleOrder=Math.max(1,Number(order.value||courseBuilderModules.length+1));
    const key=normalizeKey(title)+"_"+moduleOrder;
    portal.showStatus(status,"Adding module...");
    const {error}=await client.from("learning_modules").insert({
      course_id:courseBuilderCourse.id,
      module_key:key,
      title,
      description:description.value.trim()||null,
      module_order:moduleOrder,
      active:true,
      metadata:{}
    });
    if(error){portal.showStatus(status,error.message,"error");return;}
    titleInput.value="";description.value="";
    portal.showStatus(status,"Module added.","success");
    await refreshCourseBuilder();
  }

  async function addCourseLesson(){
    if(!courseBuilderCourse||!canManagePrograms())return;
    const moduleSelect=courseBuilderModal.querySelector("#course-builder-lesson-module");
    const titleInput=courseBuilderModal.querySelector("#course-builder-lesson-title");
    const type=courseBuilderModal.querySelector("#course-builder-lesson-type");
    const duration=courseBuilderModal.querySelector("#course-builder-lesson-duration");
    const media=courseBuilderModal.querySelector("#course-builder-lesson-media");
    const description=courseBuilderModal.querySelector("#course-builder-lesson-description");
    const required=courseBuilderModal.querySelector("#course-builder-lesson-required");
    const status=courseBuilderModal.querySelector("#course-builder-status");
    const moduleId=moduleSelect.value;
    const title=titleInput.value.trim();
    if(!moduleId){portal.showStatus(status,"Add a module before adding lessons.","error");return;}
    if(!title){portal.showStatus(status,"Add a lesson title.","error");return;}
    const existing=courseBuilderLessons.filter(l=>l.module_id===moduleId);
    const lessonOrder=existing.length+1;
    portal.showStatus(status,"Adding lesson...");
    const {error}=await client.from("learning_lessons").insert({
      module_id:moduleId,
      lesson_key:normalizeKey(title)+"_"+lessonOrder,
      title,
      description:description.value.trim()||null,
      lesson_order:lessonOrder,
      lesson_type:type.value||"content",
      media_url:media.value.trim()||null,
      duration_seconds:duration.value?Math.round(Number(duration.value)*60):null,
      requires_completion:required.checked,
      status:"draft",
      metadata:{},
      created_by:portal.currentUserId()
    });
    if(error){portal.showStatus(status,error.message,"error");return;}
    titleInput.value="";duration.value="";media.value="";description.value="";required.checked=true;
    portal.showStatus(status,"Lesson added as a draft.","success");
    await refreshCourseBuilder();
  }

  const habitAssign = document.getElementById("habit-assign");
  const habitScope = document.getElementById("habit-assign-scope");
  const habitTarget = document.getElementById("habit-assign-target");
  const habitClients = document.getElementById("habit-assign-clients");
  const habitSearch = document.getElementById("habit-assign-search");
  const habitOptions = document.getElementById("habit-assign-options");
  const habitEmpty = document.getElementById("habit-assign-empty");
  const habitClear = document.getElementById("habit-assign-clear");
  const habitClose = document.getElementById("habit-assign-close");
  const habitRoster = document.getElementById("habit-assign-roster");
  const habitStatus = document.getElementById("habit-assign-status");
  const habitSubmit = document.getElementById("habit-assign-submit");
  const canAssignHabit = () => canManagePrograms() && portal.hasPermission("coaching.manage") && portal.hasPermission("coaching.view");
  let assignment = null;

  function clearAssignment() {
    assignment = null;
    habitTarget?.replaceChildren();
    habitOptions?.replaceChildren();
    if (habitSearch) habitSearch.value = "";
    if (habitSubmit) habitSubmit.textContent = "Assign habit";
    if (habitClose) habitClose.textContent = "Close";
    if (habitAssign) {
      document.getElementById("habit-assign-heading").textContent = "Assign habit";
      document.getElementById("habit-assign-detail").textContent = "";
    }
    if (habitRoster) habitRoster.textContent = "";
    if (habitStatus) habitStatus.textContent = "";
    if (habitAssign?.open) habitAssign.close();
  }

  function currentAssignment(request) {
    return request && request === assignment && request.actor === portal.currentUserId() &&
      portal.isStaffSessionCurrent(request.session) && canAssignHabit();
  }

  function previewRecipients() {
    if (!currentAssignment(assignment) || assignment.saving) return;
    const custom = habitScope.value === "clients";
    const selected = assignment.groups.get(habitTarget.value);
    assignment.ids = custom
      ? Array.from(habitOptions.querySelectorAll("input:checked"), box => box.value)
      : selected ? [...selected.members.keys()] : [];
    const count = assignment.ids.length;
    habitSubmit.disabled = !count;
    habitSubmit.textContent = count ? "Assign to " + count + (count === 1 ? " member" : " members") : "Assign habit";
    habitClear.disabled = !count;
    habitRoster.textContent = custom
      ? assignment.ids.map(id => assignment.groups.get(id).display).join(", ")
      : selected ? [...selected.members.values()].join(", ") : "";
    habitStatus.textContent = "";
  }

  function showHabitTargets() {
    if (!currentAssignment(assignment) || assignment.saving) return;
    const custom = habitScope.value === "clients";
    const mode = custom ? "member" : habitScope.value;
    habitSearch.value = "";
    habitOptions.replaceChildren();
    habitEmpty.hidden = true;
    habitClients.hidden = habitClients.disabled = !custom;
    habitTarget.closest("label").hidden = custom;
    const groupField = {member:"contact_id", program:"program_code", plan:"plan_code", phase:"phase_id"}[mode];
    const labelField = {member:"member_name", program:"program_name", plan:"plan_name", phase:"phase_name"}[mode];
    const groups = new Map();
    // Reports and People use enrollment programs as plans. A migrated roster can
    // have a program but no product plan. Label this scope explicitly, and never
    // expand a product selection to other members of the same program.
    const withProducts = new Set(assignment.targets.filter(t => t.plan_code).map(t => t.program_code));
    for (const target of assignment.targets) {
      const wholeProgram = mode==="plan" && !target.plan_code && target.program_code && !withProducts.has(target.program_code);
      const scope = wholeProgram ? "program" : mode;
      const id = wholeProgram ? target.program_code : target[groupField];
      if (!id) continue;
      const key = wholeProgram ? "program:"+id : id;
      const label = wholeProgram ? (target.program_name || id)+" · whole program" : target[labelField] || id;
      if (!groups.has(key)) groups.set(key, { label, scope, id, members:new Map() });
      groups.get(key).members.set(target.contact_id, target.member_name);
    }
    assignment.groups = groups;
    document.getElementById("habit-assign-label").textContent = habitScope.selectedOptions[0].textContent;
    habitTarget.replaceChildren(new Option("Choose a " + habitScope.selectedOptions[0].textContent.toLowerCase(), ""));
    const labels = new Set();
    const duplicate = new Set();
    for (const {label} of groups.values()) {
      if (labels.has(label)) duplicate.add(label);
      labels.add(label);
    }
    for (const [key, group] of groups) {
      const suffix = duplicate.has(group.label) ? " · " + key.slice(-6) : "";
      const count = mode === "member" ? "" : " (" + group.members.size + ")";
      group.display = group.label + suffix + count;
      if (custom) {
        const label = document.createElement("label");
        const box = document.createElement("input");
        box.type = "checkbox";
        box.value = key;
        label.append(box, group.display);
        habitOptions.append(label);
      } else {
        habitTarget.add(new Option(group.display, key));
      }
    }
    habitTarget.disabled = custom || !groups.size;
    previewRecipients();
    if (!groups.size) habitStatus.textContent = "No matching active members in your coaching scope.";
  }

  async function assignHabit(row) {
    if (!canAssignHabit() || !portal.currentUserId()) return;
    const session = portal.captureStaffSession();
    if (!portal.isStaffSessionCurrent(session) || habitAssign.open) return;
    const request = assignment = {actor:portal.currentUserId(), session, row, targets:[], ids:[], groups:new Map()};
    document.getElementById("habit-assign-heading").textContent = "Assign " + row.title;
    document.getElementById("habit-assign-detail").textContent = contentDetail("habits", row) + " · " + row.instructions;
    habitTarget.replaceChildren();
    habitScope.value = "clients";
    habitClients.hidden = habitClients.disabled = habitTarget.closest("label").hidden = true;
    habitSubmit.disabled = habitScope.disabled = habitTarget.disabled = true;
    habitStatus.textContent = "Loading eligible members…";
    habitAssign.showModal();
    try {
      const { data, error } = await client.rpc("habit_assignment_targets");
      if (!currentAssignment(request)) return;
      if (error || !Array.isArray(data)) throw new Error();
      request.targets = data;
      habitScope.disabled = false;
      showHabitTargets();
    } catch {
      if (currentAssignment(request)) habitStatus.textContent = "Unable to load members. Close and try again.";
    }
  }

  document.getElementById("habit-assign-form")?.addEventListener("submit", async event => {
    event.preventDefault();
    const request = assignment;
    if (!currentAssignment(request) || request.saving || !request.ids.length || habitSubmit.disabled) return;
    // The RPC supports one member or an exact whole scope. Never widen a
    // hand-picked list to an entire program, plan or phase. Each member is
    // rechecked by the server and the active assignment is unique there.
    const custom = habitScope.value === "clients";
    const groups = (custom ? request.ids : [habitTarget.value]).map(key => request.groups.get(key));
    if (groups.some(group => !group)) return;
    request.saving = habitSubmit.disabled = habitScope.disabled = habitTarget.disabled = habitClients.disabled = true;
    request.stop = false;
    let added = 0, existing = 0;
    const unconfirmed = new Set(request.ids);
    if (groups.length > 1) habitClose.textContent = "Stop after this client";
    for (const group of groups) {
      if (!currentAssignment(request)) return;
      if (request.stop) break;
      const ids = [...group.members.keys()];
      habitStatus.textContent = groups.length > 1
        ? "Assigning to client " + (request.ids.length - unconfirmed.size + 1) + " of " + groups.length + "…"
        : "Assigning habit…";
      try {
        const { data, error } = await client.rpc("assign_habit_template", {
          p_template_id:request.row.id, p_scope:group.scope,
          p_target:group.id, p_expected:ids
        });
        if (error || !Number.isInteger(data) || data < 0 || data > ids.length) break;
        added += data;
        existing += ids.length - data;
        for (const id of ids) unconfirmed.delete(id);
      } catch {
        // A lost response may already have committed. Retrying this exact
        // selection is safe, and no later client is silently skipped.
        break;
      }
    }
    if (!currentAssignment(request)) return;
    request.saving = habitScope.disabled = false;
    habitTarget.disabled = custom;
    habitClients.disabled = !custom;
    habitClose.textContent = "Close";
    if (custom) {
      for (const box of habitOptions.querySelectorAll("input")) box.checked = unconfirmed.has(box.value);
      habitSearch.value = "";
      filterHabitClients();
      previewRecipients();
    } else {
      habitSubmit.disabled = !unconfirmed.size;
    }
    habitStatus.textContent = "Assigned to " + added + (added === 1 ? " member." : " members.") +
      (existing ? " Already assigned or paused for " + existing + "." : "") +
      (unconfirmed.size ? " " + unconfirmed.size + " unconfirmed. Review the remaining selection and retry, or reopen to refresh the roster." : "");
  });

  function filterHabitClients() {
    const query = habitSearch.value.trim().toLowerCase();
    let visible = 0;
    for (const label of habitOptions.children) {
      label.hidden = !label.textContent.toLowerCase().includes(query);
      if (!label.hidden) visible++;
    }
    habitEmpty.hidden = visible > 0 || !habitOptions.children.length;
  }
  habitSearch?.addEventListener("input", filterHabitClients);
  habitSearch?.addEventListener("keydown", event => {
    if (event.key === "Enter") event.preventDefault();
  });
  habitClear?.addEventListener("click", () => {
    for (const box of habitOptions.querySelectorAll("input:checked")) box.checked = false;
    previewRecipients();
  });
  habitOptions?.addEventListener("change", previewRecipients);
  habitScope?.addEventListener("change", showHabitTargets);
  habitTarget?.addEventListener("change", previewRecipients);
  function closeAssignment(event) {
    if (assignment?.saving && assignment.ids.length > 1 && habitScope.value === "clients") {
      event.preventDefault();
      assignment.stop = true;
      habitStatus.textContent = "Waiting for the current client to finish…";
    } else {
      clearAssignment();
    }
  }
  habitClose?.addEventListener("click", closeAssignment);
  habitAssign?.addEventListener("cancel", closeAssignment);
  document.addEventListener("ra:staff-access-reset", clearAssignment);
  document.addEventListener("ra:permissions-refresh", clearAssignment);
  document.addEventListener("ra:staff-access-refreshing", clearAssignment);

  // The summary read can stop at the API row limit. Only load the full
  // authoring list, including drafts, when staff open Exercises.
  const exerciseTools = document.createElement("div");
  exerciseTools.className = "exercise-library-tools";
  const exerciseSearch = document.createElement("input");
  exerciseSearch.type = "search";
  exerciseSearch.placeholder = "Name, muscle or equipment";
  exerciseSearch.setAttribute("aria-label", "Find a catalog exercise");
  const exerciseCount = document.createElement("span");
  exerciseCount.setAttribute("role", "status");
  const exerciseMore = document.createElement("button");
  exerciseMore.type = "button";
  exerciseMore.className = "secondary-button";
  exerciseTools.append(exerciseSearch, exerciseCount, exerciseMore);
  let exerciseLimit = 50;
  let exerciseLoad;
  function clearExerciseTools() {
    exerciseTools.remove();
    exerciseSearch.value = "";
    exerciseCount.textContent = "";
    exerciseLimit = 50;
  }
  document.addEventListener("ra:staff-access-reset", clearExerciseTools);
  exerciseSearch.addEventListener("input", () => { exerciseLimit = 50; renderContent(); });
  exerciseMore.addEventListener("click", () => {
    if (exerciseLoad.state === "failed") exerciseLoad.state = "partial";
    else exerciseLimit += 50;
    renderContent();
  });
  async function loadAllExercises(request) {
    request.state = "loading";
    const source = contentSources.exercises;
    try {
      const data = await window.RVAExercisePicker.pages(() => client.from(source.table).select(source.select));
      if (exerciseLoad !== request || !canManagePrograms()) return;
      contentCache.exercises = data;
      request.count.textContent = String(data.length);
      request.state = "ready";
    } catch {
      if (exerciseLoad !== request) return;
      request.state = "failed";
    }
    if (activeContent === "exercises") renderContent();
  }
  document.addEventListener("ra:staff-access-reset", () => { exerciseLoad = null; });
  function exercisePage(rows) {
    if (!exerciseTools.isConnected) contentList.before(exerciseTools);
    if (exerciseLoad.state === "partial") void loadAllExercises(exerciseLoad);
    const matches = window.RVAExercisePicker.filter(rows, exerciseSearch.value);
    const failed = exerciseLoad.state === "failed";
    exerciseMore.textContent = failed ? "Try again" : "Show more exercises";
    exerciseMore.hidden = !failed && matches.length <= exerciseLimit;
    if (failed) exerciseCount.textContent = "Some exercises could not load.";
    else if (exerciseLoad.state === "loading") exerciseCount.textContent = "Loading all exercises…";
    else exerciseCount.textContent = Math.min(matches.length, exerciseLimit) + " of " + matches.length;
    return matches.slice(0, exerciseLimit);
  }

  function renderContent(){
    if(!contentList)return;
    window.RA_FOOD_DATABASE?.tools(activeContent);
    window.RA_EXERCISE_LIBRARY?.tools(activeContent);
    window.RA_CONTENT_SYNC?.tools();
    let rows=(contentCache[activeContent]||[]).filter(row=>activeContent!=="foods"||!window.RA_FOOD_DATABASE||window.RA_FOOD_DATABASE.matches(row)).filter(row=>activeContent!=="exercises"||!window.RA_EXERCISE_LIBRARY||window.RA_EXERCISE_LIBRARY.matches(row));
    if (activeContent === "exercises" && exerciseLoad && window.RVAExercisePicker && canManagePrograms()) {
      rows = exercisePage(rows);
    } else clearExerciseTools();
    contentTabs.forEach(b=>b.classList.toggle("active",b.dataset.programContent===activeContent));
    contentList.replaceChildren();
    if(activeContent==="articles"&&(!canManagePrograms()||contentCache.articles===null)){
      const notice=document.createElement("div");
      notice.className="program-content-empty";
      notice.textContent=canManagePrograms()?"Articles could not be loaded. Reload the library to try again."
        :"Learning management permission is required to manage articles.";
      contentList.append(notice);
      return;
    }
    if(activeContent==="recipes"&&canManagePrograms()&&!window.RA_RECIPE_INGESTION){
      const notice=document.createElement("p");
      notice.className="panel-note";
      notice.textContent="Recipe file import is unavailable. Use New Content to create a draft manually.";
      contentList.append(notice);
    }
    if(!rows.length){
      const empty=document.createElement("div");
      empty.className="program-content-empty";
      if (activeContent === "exercises" && exerciseTools.isConnected) {
        if (exerciseLoad.state === "ready") empty.textContent = "No exercises match these filters.";
        contentList.append(empty);
        return;
      }
      empty.textContent=activeContent==="habits"?"No standard habits yet. Choose New Content to add one."
        :"No "+contentSources[activeContent].label.toLowerCase()+" yet. Use New Content to create the first draft.";
      contentList.append(empty);
      return;
    }
    rows.forEach(row=>{
      const item=document.createElement("article");item.className="program-content-row";
      const copy=document.createElement("div");copy.className="program-content-copy";
      const imageUrl=row.image_url||(activeContent==="exercises"?row.exercise_source?.images?.[0]:null);
      if(imageUrl){
        const image=document.createElement("img");
        image.className="program-content-thumb";
        image.src=imageUrl;
        image.alt=row.image_alt||row.title||row.name||"Content image";
        image.loading="lazy";
        copy.append(image);
      }
      const text=document.createElement("div");text.className="program-content-copy-text";
      const name=document.createElement("strong");name.textContent=row.title||row.name||"Untitled";
      const desc=document.createElement("span");desc.textContent=activeContent==="habits"?row.instructions:row.description||contentDetail(activeContent,row);
      if(recipeOnReview(activeContent,row))desc.textContent+=" · Nutrition calculation paused for review";
      text.append(name,desc);copy.append(text);
      const detail=document.createElement("span");detail.textContent=contentDetail(activeContent,row);
      const rowState=activeContent==="habits"?"active":activeContent==="foods"?(row.active?"active":"inactive"):String(row.status||"draft").toLowerCase();
      const status=document.createElement("span");status.className="program-content-status "+rowState;status.textContent=portal.titleCase(rowState);
      const actions=document.createElement("div");actions.className="program-content-row-actions";
      if(activeContent==="foods")window.RA_FOOD_DATABASE?.decorate(row,text,actions);
      if(activeContent==="exercises")window.RA_EXERCISE_LIBRARY?.decorate(row,text,actions);
      if(["articles","challenges","meal-plans","recipes","foods","fitness","workouts","exercises","nutrition-methodology","fitness-methodology"].includes(activeContent)&&canManagePrograms()&&(activeContent!=="exercises"||window.RA_EXERCISE_LIBRARY?.canManage(row))){
        const key=activeContent;
        if(key==="challenges"){
          const progress=window.RA_CHALLENGES?.progressButton(row);
          if(progress)actions.append(progress);
        }
        const edit=document.createElement("button");edit.type="button";edit.className="edit";edit.textContent="Edit";
        edit.addEventListener("click",()=>editContent(key,row));actions.append(edit);
        if(["meal-plans","workouts","fitness"].includes(key)){
          const build=document.createElement("button");build.type="button";build.className="edit";
          build.textContent=key==="meal-plans"?"Build Meal Plan":key==="workouts"?"Build Workout":"Schedule Workouts";
          build.addEventListener("click",()=>window.RA_CONTENT_COMPOSITION?.open(key,row));actions.append(build);
        }
      }
      if(activeContent==="resources"&&canManagePrograms()&&row.resource_url?.startsWith("resource-file:")){
        const download=document.createElement("button");
        download.type="button";download.className="edit";download.textContent="Download file";
        download.addEventListener("click",async()=>{
          download.disabled=true;
          try{
            const actor=portal.currentUserId();
            const session=portal.captureStaffSession?.();
            const path=row.resource_url.slice("resource-file:".length);
            const {data,error}=await client.storage.from("learning-resources").createSignedUrl(path,60,{download:true});
            if(error||!data?.signedUrl)throw new Error();
            // Dashboard refresh can redraw the row while the signed URL is in flight.
            if(!actor||portal.currentUserId()!==actor||!canManagePrograms()||
              (session&&!portal.isStaffSessionCurrent(session)))return;
            const link=document.createElement("a");
            link.href=data.signedUrl;link.rel="noreferrer";link.click();
            download.textContent="Download file";
          }catch{download.textContent="Retry download";}
          finally{download.disabled=false;}
        });
        actions.append(download);
      }
      if(activeContent==="courses"&&canManagePrograms()){
        const build=document.createElement("button");build.type="button";build.className="edit";build.textContent="Build Course";
        build.addEventListener("click",()=>openCourseBuilder(row));
        actions.append(build);
      }
      if(activeContent==="recipes"&&canManagePrograms()){
        const buildRecipe=document.createElement("button");buildRecipe.type="button";buildRecipe.className="edit";buildRecipe.textContent="Build Recipe";
        buildRecipe.addEventListener("click",()=>window.RA_RECIPE_BUILDER?.open(row));
        actions.append(buildRecipe);
      }
      if(activeContent==="habits"){
        if(canAssignHabit()){
          const assign=document.createElement("button");
          assign.type="button";
          assign.className="publish";
          assign.textContent="Assign habit";
          assign.addEventListener("click",()=>assignHabit(row));
          actions.append(assign);
        }
      }else if(activeContent==="foods"){
        const toggle=document.createElement("button");
        toggle.type="button";
        toggle.className=row.active?"archive":"publish";
        toggle.textContent=row.active?"Deactivate":"Activate";
        toggle.addEventListener("click",()=>updateContentStatus(activeContent,row,row.active?"inactive":"active"));
        actions.append(toggle);
      }else if(activeContent!=="exercises"||window.RA_EXERCISE_LIBRARY?.canManage(row)){
        const statusValue=String(row.status||"draft").toLowerCase();
        if(statusValue!=="published"&&statusValue!=="active"){
          const publish=document.createElement("button");publish.type="button";publish.className="publish";publish.textContent="Publish";
          publish.addEventListener("click",()=>updateContentStatus(activeContent,row,"published"));
          actions.append(publish);
        }else{
          const archive=document.createElement("button");archive.type="button";archive.className="archive";archive.textContent="Archive";
          archive.addEventListener("click",()=>updateContentStatus(activeContent,row,"archived"));
          actions.append(archive);
        }
      }
      window.RA_CONTENT_SYNC?.decorate(activeContent,row,copy,actions);
      item.append(copy,detail,status,actions);
      contentList.append(item);
    });
  }

  async function loadContent(){
    const readEpoch=++contentReadEpoch;
    if(!contentSummary||!contentList)return;
    const entries=Object.entries(contentSources);
    const [contentResults,nutritionResult,fitnessResult,nutrientResult]=await Promise.all([
      Promise.all(entries.map(async([key,source])=>{
        const {data,error}=await client.from(source.table).select(source.select).order(source.order,{ascending:true});
        return {key,data:data||[],error};
      })),
      client.from("nutrition_methodologies").select("id,name,status").order("name"),
      client.from("fitness_methodologies").select("id,name,status").order("name"),
      client.from("nutrition_nutrient_catalog").select("nutrient_key,name,category,unit,default_visible,sort_order").eq("active",true).order("sort_order")
    ]);
    if(readEpoch!==contentReadEpoch)return;
    nutritionMethodologies=nutritionResult.error?[]:(nutritionResult.data||[]);
    fitnessMethodologies=fitnessResult.error?[]:(fitnessResult.data||[]);
    nutritionNutrients=nutrientResult.error?[]:(nutrientResult.data||[]);
    contentCache={};
    contentSummary.replaceChildren();
    contentResults.forEach(({key,data,error})=>{
      contentCache[key]=error?(key==="articles"?null:[]):data;
      const openLearn=key==="articles"&&canManagePrograms();
      const stat=document.createElement(openLearn?"a":"div");stat.className="program-content-stat";
      const l=document.createElement("span");l.textContent=contentSources[key].label;
      const v=document.createElement("strong");v.textContent=error?"—":String(data.length);
      if (key === "exercises") {
        exerciseLoad = { count: v, state: error ? "failed" : data.length >= 1000 ? "partial" : "ready" };
        if (exerciseLoad.state === "partial") v.textContent += "+";
      }
      if(openLearn){
        stat.href="/member/courses/?view=articles";
        stat.target="_blank";
        stat.rel="noopener";
        stat.style.textDecoration="none";
        stat.title="Open Learn articles in a new tab (full membership required)";
        stat.setAttribute("aria-label","Articles "+v.textContent+". "+stat.title);
      }
      stat.append(l,v);contentSummary.append(stat);
    });
    renderContent();
    if(!contentEdit&&contentModal?.classList.contains("hidden"))renderDynamicFields();
    syncContentManagementAccess();
  }

  function legacyExerciseCategory(type){
    if(["strength","core","bodyweight","bands"].includes(type))return "strength";
    if(["cardio","hiit","aquatic"].includes(type))return "cardio";
    if(["mobility","stretching"].includes(type))return "mobility";
    if(type==="recovery")return "recovery";
    return "other";
  }

  function contentNumber(id){
    const value=document.getElementById(id)?.value;
    return value!==undefined&&value!==null&&value!==""?Number(value):null;
  }

  function contentListValues(id){
    return String(document.getElementById(id)?.value||"")
      .split(",")
      .map((value)=>value.trim().toLowerCase().replace(/\s+/g,"_"))
      .filter(Boolean);
  }

  function nutritionPayload(){
    const values={...(contentEdit?.nutrition||{})};
    dynamicFields?.querySelectorAll("[data-nutrient-key]").forEach((input)=>{
      if(input.value===""){delete values[input.dataset.nutrientKey];return;}
      const amount=Number(input.value);
      if(Number.isFinite(amount))values[input.dataset.nutrientKey]=amount;
    });
    return values;
  }

  async function createContent(event){
    event.preventDefault();
    if(!contentType||!contentTitle||contentBusy||!canManagePrograms())return;
    const epoch=contentEpoch;
    const key=contentType.value;
    const source=contentSources[key];
    const title=contentTitle.value.trim();
    if(!title)return;
    const usesName=Boolean(source.nameField);
    const common=usesName
      ?{name:title}
      :{title,status:"draft"};
    if(!usesName&&source.descriptionField!==false)common.description=contentDescription?.value.trim()||null;
    if(source.createdBy!==false)common.created_by=portal.currentUserId();
    let payload={...common};
    let resourceFile,uploadPath;

    if(key==="habits"){
      if(!canAssignHabit())return portal.showStatus(formStatus,"Coaching permission is required.","error");
      delete payload.status;
      payload.frequency=document.getElementById("content-habit-frequency").value;
      payload.target_per_period=contentNumber("content-habit-target");
      payload.unit=document.getElementById("content-habit-unit").value.trim()||null;
      payload.instructions=document.getElementById("content-habit-instructions").value.trim();
      if(!payload.instructions)return portal.showStatus(formStatus,"Enter member instructions.","error");
    }else if(key==="nutrition-methodology"||key==="fitness-methodology"){
      payload.methodology_key=contentEdit?.methodology_key||slugify(title);
      payload.version=document.getElementById("content-version")?.value.trim()||"1.0";
      payload.philosophy=document.getElementById("content-philosophy")?.value.trim()||null;
      payload.status="draft";
    }else if(key==="courses"){
      payload.course_key=slugify(title);
      payload.version=document.getElementById("content-version")?.value.trim()||"1.0";
      const minutes=document.getElementById("content-estimated-minutes")?.value;
      payload.estimated_minutes=minutes?Number(minutes):null;
    }else if(key==="articles"){
      payload.body=document.getElementById("content-body").value.trim();
      if(!payload.body)return portal.showStatus(formStatus,"Enter article text before saving.","error");
    }else if(key==="challenges"){
      if(!contentEdit){
        payload.challenge_key=slugify(title)||crypto.randomUUID();
        payload.scope=document.getElementById("content-scope")?.value||"individual";
        payload.aggregation="sum";
      }
      payload.goal_type=document.getElementById("content-goal-type")?.value||"custom";
      payload.starts_on=document.getElementById("content-starts-on")?.value||null;
      payload.ends_on=document.getElementById("content-ends-on")?.value||null;
      payload.target_key=payload.goal_type==="metric"?document.getElementById("content-target-key")?.value.trim():null;
      const target=document.getElementById("content-target-value")?.value;
      payload.target_value=target?Number(target):null;
      payload.unit=document.getElementById("content-unit")?.value.trim()||null;
      payload.points_available=Number(document.getElementById("content-points")?.value||100);
      if(!payload.starts_on||!payload.ends_on||payload.ends_on<payload.starts_on){
        portal.showStatus(formStatus,"Enter a start date and an end date on or after it.","error");return;
      }
      if(!Number.isFinite(payload.target_value)||payload.target_value<=0){
        portal.showStatus(formStatus,"Enter a positive goal.","error");return;
      }
      if(payload.goal_type==="metric"&&!payload.target_key){
        portal.showStatus(formStatus,"Metric challenges need a target metric key.","error");return;
      }
    }else if(key==="meal-plans"){
      payload.methodology_id=document.getElementById("content-methodology")?.value||null;
      payload.days_count=Number(document.getElementById("content-days")?.value||7);
    }else if(key==="recipes"){
      payload.methodology_id=document.getElementById("content-methodology")?.value||null;
      payload.meal_type=document.getElementById("content-meal-type")?.value||"other";
      payload.servings=contentNumber("content-servings");
      payload.prep_minutes=contentNumber("content-prep");
      payload.cook_minutes=contentNumber("content-cook");
      payload.instructions=document.getElementById("content-instructions")?.value.trim()||null;
      payload.image_url=document.getElementById("content-image-url")?.value.trim()||null;
      payload.image_alt=document.getElementById("content-image-alt")?.value.trim()||null;
      payload.nutrition=nutritionPayload();
    }else if(key==="foods"){
      payload.methodology_id=document.getElementById("content-methodology")?.value||null;
      payload.brand=document.getElementById("content-brand")?.value.trim()||null;
      payload.category=document.getElementById("content-category")?.value.trim()||null;
      payload.barcode=document.getElementById("content-barcode")?.value.trim()||null;
      payload.serving_size=contentNumber("content-serving-size");
      payload.serving_unit=document.getElementById("content-serving-unit")?.value.trim()||null;
      payload.grams_per_serving=contentNumber("content-grams-serving");
      payload.serving_guidance=document.getElementById("content-serving-guidance")?.value.trim()||null;
      payload.data_source=document.getElementById("content-data-source")?.value.trim()||null;
      payload.source_record_id=document.getElementById("content-source-record-id")?.value.trim()||null;
      payload.source_verified=Boolean(document.getElementById("content-source-verified")?.checked);
      payload.image_url=document.getElementById("content-image-url")?.value.trim()||null;
      payload.image_alt=document.getElementById("content-image-alt")?.value.trim()||null;
      payload.nutrition=nutritionPayload();
      payload.guidance_status="approved";
      payload.active=false;
    }else if(key==="fitness"){
      payload.methodology_id=document.getElementById("content-methodology")?.value||null;
      payload.difficulty=document.getElementById("content-difficulty")?.value||"beginner";
      payload.environment=document.getElementById("content-environment")?.value||"either";
      payload.weeks=contentNumber("content-weeks");
      payload.image_url=document.getElementById("content-image-url")?.value.trim()||null;
      payload.image_alt=document.getElementById("content-image-alt")?.value.trim()||null;
    }else if(key==="workouts"){
      payload.methodology_id=document.getElementById("content-methodology")?.value||null;
      payload.workout_type=document.getElementById("content-workout-type")?.value||"strength";
      payload.category=document.getElementById("content-category")?.value.trim()||null;
      payload.muscle_groups=contentListValues("content-muscle-groups");
      payload.equipment=contentListValues("content-equipment");
      payload.difficulty=document.getElementById("content-difficulty")?.value||"beginner";
      payload.environment=document.getElementById("content-environment")?.value||"either";
      payload.duration_minutes=contentNumber("content-duration");
      payload.image_url=document.getElementById("content-image-url")?.value.trim()||null;
      payload.image_alt=document.getElementById("content-image-alt")?.value.trim()||null;
    }else if(key==="exercises"){
      payload.methodology_id=document.getElementById("content-methodology")?.value||null;
      Object.assign(payload,window.RA_EXERCISE_LIBRARY?.payload()||{});
      payload.movement_type=document.getElementById("content-movement-type")?.value||"strength";
      payload.category=legacyExerciseCategory(payload.movement_type);
      payload.primary_muscle_group=document.getElementById("content-primary-muscle")?.value||"full_body";
      payload.secondary_muscle_groups=contentListValues("content-secondary-muscles");
      payload.equipment=contentListValues("content-equipment");
      payload.difficulty=document.getElementById("content-difficulty")?.value||"all";
      payload.environment=document.getElementById("content-environment")?.value||"either";
      payload.image_url=document.getElementById("content-image-url")?.value.trim()||null;
      payload.image_alt=document.getElementById("content-image-alt")?.value.trim()||null;
      payload.video_url=document.getElementById("content-video-url")?.value.trim()||null;
      payload.instructions=document.getElementById("content-instructions")?.value.trim()||null;
      payload.restriction_notes=document.getElementById("content-restrictions")?.value.trim()||null;
      payload.low_impact=Boolean(document.getElementById("content-low-impact")?.checked);
      payload.tags=[];
      payload.status="draft";
    }else{
      payload.resource_key=slugify(title);
      payload.resource_type=document.getElementById("content-resource-type")?.value||"other";
      payload.category=document.getElementById("content-resource-category")?.value.trim()||null;
      payload.resource_url=document.getElementById("content-resource-url")?.value.trim()||"";
      payload.tags=[];
      resourceFile=document.getElementById("content-resource-file")?.files?.[0];
      if(Boolean(resourceFile)===Boolean(payload.resource_url)){
        portal.showStatus(formStatus,"Choose one file or enter one resource URL.","error");return;
      }
      if(resourceFile){
        const formats={"application/pdf":"pdf","image/jpeg":"jpg","image/png":"png","audio/mpeg":"mp3","video/mp4":"mp4"};
        if(!Object.hasOwn(formats,resourceFile.type)||!resourceFile.size||resourceFile.size>25*1024*1024){
          portal.showStatus(formStatus,"Select a nonempty PDF, JPG, PNG, MP3 or MP4 up to 25 MB.","error");return;
        }
        uploadPath=crypto.randomUUID()+"."+formats[resourceFile.type];
        payload.resource_url="resource-file:"+uploadPath;
      }else{
        try{
          const url=new URL(payload.resource_url);
          if(!["http:","https:"].includes(url.protocol)||url.username||url.password)throw new Error();
        }catch{portal.showStatus(formStatus,"Enter a valid web address.","error");return;}
      }
    }

    if(["meal-plans","recipes","foods","fitness","workouts","exercises"].includes(key)&&!payload.methodology_id){
      portal.showStatus(formStatus,"A ReVitalized methodology must be configured before creating this content type.","error");return;
    }

    const calculatedRecipe=key==="recipes"&&contentEdit?.nutrition_calculated_at;
    const onReview=recipeOnReview(key,contentEdit);
    const recalculateEditedRecipe=calculatedRecipe&&!onReview&&Number(payload.servings)!==Number(contentEdit.servings);
    if(contentEdit){
      if(key!=="articles")payload.updated_at=new Date().toISOString();
      if(calculatedRecipe||onReview)delete payload.nutrition;
      delete payload.status;delete payload.active;delete payload.created_by;delete payload.guidance_status;delete payload.tags;
      delete payload.methodology_id;
      if(key==="foods"&&contentEdit.provider==='usda_fdc')for(const field of ['name','brand','barcode','nutrition','serving_size','serving_unit','grams_per_serving','data_source','source_record_id','source_verified'])delete payload[field];
    }
    contentBusy=true;
    portal.showStatus(formStatus,key==="habits"?"Saving habit…":contentEdit?"Saving changes...":"Saving draft...");
    try{
      if(resourceFile){
        portal.showStatus(formStatus,"Uploading file…");
        const {error}=await client.storage.from("learning-resources").upload(uploadPath,resourceFile,{
          upsert:false,contentType:resourceFile.type
        });
        if(error)throw new Error("File upload failed. Please try again.");
        if(epoch!==contentEpoch||!canManagePrograms()||portal.currentUserId()!==payload.created_by)
          throw new Error("Reopen the resource before saving.");
        portal.showStatus(formStatus,"Saving draft…");
      }
      let query=contentEdit?client.from(source.table).update(payload).eq("id",contentEdit.id).eq("updated_at",contentEdit.updated_at):client.from(source.table).insert(payload);
      const {data,error}=await query.select("id");
      if(error)throw error;
      if(!data?.length)throw new Error("This content changed or access was removed. Reopen it before saving.");
      if(epoch!==contentEpoch)return;
      if(recalculateEditedRecipe){
        const calculation=await client.rpc("recalculate_recipe_nutrition",{p_recipe_id:contentEdit.id});
        if(epoch!==contentEpoch)return;
        if(calculation.error)throw new Error("Recipe saved, but nutrition needs recalculation: "+calculation.error.message);
      }
    }catch(error){
      if(uploadPath){
        // Storage also rejects cleanup when the database already saved the reference.
        try{await client.storage.from("learning-resources").remove([uploadPath]);}catch{/* retain the original error */}
      }
      if(epoch===contentEpoch)portal.showStatus(formStatus,error.message,"error");
      return;
    }
    finally{if(epoch===contentEpoch)contentBusy=false;}
    if(key==="challenges")document.dispatchEvent(new CustomEvent("ra:challenge-saved"));
    activeContent=key;
    closeContentModal();
    await loadContent();
  }

  function syncContentManagementAccess(){
    const canManage=canManagePrograms();
    if(contentNew)contentNew.classList.toggle("hidden",!canManage);
    document.querySelectorAll(".program-content-row-actions").forEach(node=>node.classList.toggle("hidden",!canManage));
  }

  contentTabs.forEach(button=>button.addEventListener("click",()=>{
    activeContent=button.dataset.programContent;
    renderContent();
  }));
  contentNew?.addEventListener("click",openContentModal);
  contentType?.addEventListener("change",renderDynamicFields);
  contentForm?.addEventListener("submit",createContent);
  document.getElementById("program-content-close")?.addEventListener("click",closeContentModal);
  document.getElementById("program-content-cancel")?.addEventListener("click",closeContentModal);
  document.querySelectorAll("[data-program-content-close]").forEach(node=>node.addEventListener("click",closeContentModal));
  document.addEventListener("ra:dashboard-loaded",()=>{syncContentManagementAccess();loadContent();});
  document.addEventListener("ra:permissions-loaded",()=>{if(!canManagePrograms())closeCourseBuilder();syncContentManagementAccess();loadContent();});
  document.addEventListener("ra:staff-access-reset",closeCourseBuilder);
  document.addEventListener("ra:staff-access-unavailable",closeCourseBuilder);

  document.addEventListener("ra:staff-access-reset",()=>{contentReadEpoch++;nutritionMethodologies=[];fitnessMethodologies=[];nutritionNutrients=[];closeContentModal();contentCache={};contentList?.replaceChildren();contentSummary?.replaceChildren();});
  window.RA_PROGRAM_CONTENT={reload:loadContent,render:renderContent,editChallenge:row=>editContent("challenges",row)};
  load();
  loadProgramAccess();
  loadContent();
})();
