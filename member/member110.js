(() => {
  "use strict";

  const SUPABASE_URL = window.RVA_ENV.supabaseUrl;
  const PUBLISHABLE_KEY = window.RVA_ENV.supabaseKey;
  const client = window.supabase.createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  window.RA_MEMBER_CLIENT = client;
  window.RA_MEMBER_NUTRITION_ENABLED = false;

  const el = (id) => document.getElementById(id);

  function showStatus(target, message, type = "") {
    target.textContent = message || "";
    target.className = "rm112-status" + (type ? " " + type : "");
  }

  function title(value) {
    return String(value || "").replaceAll("_", " ").replace(/\b\w/g, (m) => m.toUpperCase());
  }

  function formatDate(value, withTime = false) {
    if (!value) return "";
    const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? value+"T12:00:00" : value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString([], withTime
      ? { dateStyle: "medium", timeStyle: "short" }
      : { dateStyle: "medium" });
  }

  function showOnly(view) {
    if(view!=="rm-dashboard"){
      clearMemberPrivateState();
    }
    ["rm-auth","rm-dashboard","rm-denied"].forEach((id) => el(id).classList.add("hidden"));
    el(view).classList.remove("hidden");
  }

  function renderEntitlements(rows) {
    const list = el("rm-entitlements");
    list.replaceChildren();

    if (!rows.length) {
      list.innerHTML = '<div class="rm112-empty">Program access is still being prepared.</div>';
      return;
    }

    rows.forEach((row) => {
      const card = document.createElement("div");
      card.className = "rm112-entitlement";
      const mark = document.createElement("b");
      mark.textContent = "✓";
      const copy = document.createElement("div");
      const label = document.createElement("strong");
      label.textContent = row.label;
      const detail = document.createElement("span");
      detail.textContent = row.limit_value ? "Included limit: " + row.limit_value : "Included";
      copy.append(label, detail);
      card.append(mark, copy);
      list.append(card);
    });
  }

  function renderHousehold(rows, householdType, familyEnabled = false) {
    latestHouseholdRows = rows || [];
    familyHubEnabled = Boolean(familyEnabled);
    const list = el("rm-household");
    list.replaceChildren();
    el("rm-household-type").textContent = title(householdType || "individual");
    el("rm-family-add").classList.toggle("hidden",!familyHubEnabled);

    if (!rows.length) {
      list.innerHTML = '<div class="rm112-empty">Your household profile is being prepared.</div>';
      return;
    }

    rows.forEach((row) => {
      const person = document.createElement("div");
      person.className = "rm112-person";
      const copy = document.createElement("div");
      const name = document.createElement("strong");
      name.textContent = [row.first_name,row.last_name].filter(Boolean).join(" ") || "Household Member";
      const relation = document.createElement("span");
      relation.textContent = title(row.relationship_type) + (row.sex ? " · " + title(row.sex) : "");
      copy.append(name, relation);
      person.append(copy);

      if(familyHubEnabled && !row.is_primary){
        const edit=document.createElement("button");
        edit.type="button";
        edit.className="rm170-person-action";
        edit.textContent="Request Change";
        edit.addEventListener("click",()=>openFamilyRequest(row));
        person.append(edit);
      }

      list.append(person);
    });
  }

  function actionEmpty(target,message){
    target.innerHTML='<div class="rm170-list-empty">'+message+'</div>';
  }

  function renderDailyActions(row){
    const summary=el("rm-today-summary");
    const habits=Array.isArray(row?.habits)?row.habits:[];
    const meals=Array.isArray(row?.meals)?row.meals:[];
    const workouts=Array.isArray(row?.workouts)?row.workouts:[];
    const challenges=Array.isArray(row?.challenges)?row.challenges:[];
    const completedHabits=Number(row?.habits_completed_today||0);
    const habitCount=Number(row?.habit_count||0);

    summary.replaceChildren();
    [
      ["Habits",habitCount?completedHabits+" / "+habitCount:"0"],
      ["Meals",Number(row?.meal_count||0)],
      ["Workouts",Number(row?.workout_count||0)],
      ["Challenges",challenges.length]
    ].forEach(([label,value])=>{
      const card=document.createElement("div");card.className="rm170-summary-stat";
      const s=document.createElement("span");s.textContent=label;
      const b=document.createElement("strong");b.textContent=String(value);
      card.append(s,b);summary.append(card);
    });

    const possible=Math.max(habitCount,0)+meals.length+workouts.length;
    const complete=completedHabits+
      meals.filter(m=>m.status==="completed").length+
      workouts.filter(w=>w.status==="completed").length;
    el("rm-today-progress").textContent=possible?Math.round((complete/possible)*100)+"% Complete":"Ready";
    el("rm-today-habit-count").textContent=habitCount+" Today";
    el("rm-today-meal-count").textContent=meals.length+" Today";
    el("rm-today-workout-count").textContent=workouts.length+" Today";

    const habitList=el("rm-today-habits");habitList.replaceChildren();
    if(!habits.length)actionEmpty(habitList,"No habits are due today.");
    habits.forEach(h=>{
      const item=document.createElement("div");item.className="rm170-action"+(h.completed_today?" done":"");
      const copy=document.createElement("div");copy.className="rm170-action-copy";
      const name=document.createElement("strong");name.textContent=h.title||"Habit";
      const meta=document.createElement("span");
      meta.textContent=h.completed_today?"Completed today":[h.target?String(h.target):null,h.unit||null].filter(Boolean).join(" ")||title(h.frequency||"daily");
      copy.append(name,meta);
      const btn=document.createElement("button");btn.type="button";btn.className=h.completed_today?"":"primary";btn.disabled=Boolean(h.completed_today);btn.textContent=h.completed_today?"Done":"Check In";
      btn.addEventListener("click",()=>completeHabit(h));
      item.append(copy,btn);habitList.append(item);
    });

    const mealList=el("rm-today-meals");mealList.replaceChildren();
    if(!meals.length)actionEmpty(mealList,"No meals are scheduled today.");
    meals.forEach(m=>{
      const done=m.status==="completed";
      const item=document.createElement("div");item.className="rm170-action"+(done?" done":"");
      const copy=document.createElement("div");copy.className="rm170-action-copy";
      const name=document.createElement("strong");name.textContent=m.title||title(m.meal_slot||"Meal");
      const meta=document.createElement("span");meta.textContent=[title(m.meal_slot||""),m.prep_minutes?"Prep "+m.prep_minutes+" Min":null].filter(Boolean).join(" · ");
      copy.append(name,meta);
      const btn=document.createElement("button");btn.type="button";btn.className=done?"":"primary";btn.disabled=done;btn.textContent=done?"Done":"Complete";
      btn.addEventListener("click",()=>completeMeal(m));
      item.append(copy,btn);mealList.append(item);
    });

    const workoutList=el("rm-today-workouts");workoutList.replaceChildren();
    if(!workouts.length)actionEmpty(workoutList,"No workout is scheduled today.");
    workouts.forEach(w=>{
      const done=w.status==="completed";
      const item=document.createElement("div");item.className="rm170-action"+(done?" done":"");
      const copy=document.createElement("div");copy.className="rm170-action-copy";
      const name=document.createElement("strong");name.textContent=w.title||"Workout";
      const meta=document.createElement("span");meta.textContent=[w.duration_minutes?w.duration_minutes+" Min":null,w.category?title(w.category):null,w.difficulty?title(w.difficulty):null].filter(Boolean).join(" · ");
      copy.append(name,meta);
      const btn=document.createElement("button");btn.type="button";btn.className=done?"":"primary";btn.disabled=done;btn.textContent=done?"Done":"Complete";
      btn.addEventListener("click",()=>completeWorkout(w));
      item.append(copy,btn);workoutList.append(item);
    });

    const focus=el("rm-today-focus");focus.replaceChildren();
    if(challenges.length){
      const ch=challenges[0];
      const card=document.createElement("div");card.className="rm170-focus";
      const s=document.createElement("span");s.textContent="Current Challenge";
      const b=document.createElement("strong");b.textContent=(ch.title||"ReVitalized Challenge")+" · "+Number(ch.completion_percent||0)+"%";
      card.append(s,b);focus.append(card);
    }
    if(row?.continue_course){
      const course=row.continue_course;
      const card=document.createElement("div");card.className="rm170-focus";
      const s=document.createElement("span");s.textContent="Continue Learning";
      const b=document.createElement("strong");b.textContent=course.title||"Continue Your Course";
      card.append(s,b);focus.append(card);
    }
  }

  async function completeHabit(habit){
    showStatus(el("rm-today-status"),"Saving habit check-in...");
    const {error}=await client.rpc("check_in_my_habit",{
      p_habit_id:habit.habit_id,
      p_value:Number(habit.target||1),
      p_note:null,
      p_checkin_date:new Date().toISOString().slice(0,10)
    });
    if(error){showStatus(el("rm-today-status"),error.message,"error");return;}
    showStatus(el("rm-today-status"),"Habit completed.","success");
    await loadDashboard();
  }

  async function completeMeal(meal){
    showStatus(el("rm-today-status"),"Updating meal...");
    const {error}=await client.rpc("update_my_meal_item",{
      p_item_id:meal.meal_item_id,
      p_status:"completed",
      p_adherence_percent:100
    });
    if(error){showStatus(el("rm-today-status"),error.message,"error");return;}
    showStatus(el("rm-today-status"),"Meal completed.","success");
    await loadDashboard();
  }

  async function completeWorkout(workout){
    showStatus(el("rm-today-status"),"Updating workout...");
    const {error}=await client.rpc("update_my_workout_status",{
      p_assignment_id:workout.workout_assignment_id,
      p_status:"completed",
      p_note:null
    });
    if(error){showStatus(el("rm-today-status"),error.message,"error");return;}
    showStatus(el("rm-today-status"),"Workout completed.","success");
    await loadDashboard();
  }

  function renderWeeklySummary(row){
    const target=el("rm-weekly-summary");target.replaceChildren();
    if(!row){target.innerHTML='<div class="rm112-empty">Your weekly momentum will appear as you begin logging activity.</div>';return;}
    [
      ["Habit Check-Ins",row.habit_checkins||0],
      ["Active Habit Days",row.active_habit_days||0],
      ["Workouts Completed",row.workouts_completed||0],
      ["Meals Completed",row.meals_completed||0],
      ["Meal Adherence",row.meal_adherence===null||row.meal_adherence===undefined?"—":Math.round(Number(row.meal_adherence))+"%"],
      ["Progress Entries",row.progress_entries||0],
      ["Goals Completed",row.goals_completed||0],
      ["Challenge Points",row.challenge_points_earned||0]
    ].forEach(([label,value])=>{
      const item=document.createElement("div");item.className="rm170-week-stat";
      const s=document.createElement("span");s.textContent=label;
      const b=document.createElement("strong");b.textContent=String(value);
      item.append(s,b);target.append(item);
    });
  }

  function renderActivityTimeline(rows){
    const target=el("rm-activity-timeline");target.replaceChildren();
    if(!rows.length){target.innerHTML='<div class="rm112-empty">Your recent progress and achievements will appear here.</div>';return;}
    rows.slice(0,12).forEach(row=>{
      const item=document.createElement("div");item.className="rm170-activity";
      const icon=document.createElement("div");icon.className="rm170-activity-icon";
      const type=String(row.activity_type||"activity");
      icon.textContent=type.includes("goal")?"✓":type.includes("course")?"▶":type.includes("challenge")?"★":type.includes("progress")?"↗":"•";
      const copy=document.createElement("div");
      const h=document.createElement("strong");h.textContent=row.title||title(type);
      const meta=document.createElement("span");meta.textContent=[row.detail,formatDate(row.occurred_at,true)].filter(Boolean).join(" · ");
      copy.append(h,meta);item.append(icon,copy);target.append(item);
    });
  }

  function renderAchievements(rows){
    const card=el("rm-progress-achievements-card");
    const target=el("rm-progress-achievements");
    const count=el("rm-progress-achievement-count");
    if(!card||!target||!count)return;
    if(!progressVNextEnabled){
      card.classList.add("hidden");
      target.replaceChildren();
      count.textContent="0 Wins";
      return;
    }
    const items=Array.isArray(rows)?rows.slice(0,8):[];
    card.classList.remove("hidden");
    count.textContent=items.length+" Win"+(items.length===1?"":"s");
    target.replaceChildren();
    if(!items.length){
      target.innerHTML='<div class="rm112-empty">Your achievements will appear here as you complete ReVitalized milestones.</div>';
      return;
    }
    items.forEach((row)=>{
      const item=document.createElement("div");item.className="rm194-achievement";
      const icon=document.createElement("div");icon.className="rm194-achievement-icon";icon.textContent=row.icon_key==="check"?"✓":"★";
      const copy=document.createElement("div");
      const h=document.createElement("strong");h.textContent=row.title||"Achievement";
      const p=document.createElement("span");p.textContent=row.description||"Milestone completed.";
      const meta=document.createElement("small");meta.textContent=row.unlocked_at?"Unlocked "+formatDate(row.unlocked_at,true):title(row.category||"progress");
      copy.append(h,p,meta);item.append(icon,copy);target.append(item);
    });
  }

  function renderProgressInsights(rows){
    const card=el("rm-progress-trends-card");
    const target=el("rm-progress-trends");
    const count=el("rm-progress-trend-count");
    if(!card||!target||!count)return;
    if(!progressVNextEnabled){
      card.classList.add("hidden");
      target.replaceChildren();
      count.textContent="0 Trends";
      return;
    }
    const items=Array.isArray(rows)?rows.slice(0,8):[];
    card.classList.remove("hidden");
    count.textContent=items.length+" Trend"+(items.length===1?"":"s");
    target.replaceChildren();
    if(!items.length){
      target.innerHTML='<div class="rm112-empty">More tracked data is needed before 30-day comparisons can appear.</div>';
      return;
    }
    items.forEach((row)=>{
      const item=document.createElement("div");item.className="rm194-trend";
      const top=document.createElement("div");
      const h=document.createElement("strong");h.textContent=row.metric_label||title(row.metric_key);
      const dir=document.createElement("span");dir.className="rm194-trend-direction";dir.textContent=title(row.direction||"insufficient_data");
      top.append(h,dir);
      const value=document.createElement("b");
      value.textContent=(row.current_value===null||row.current_value===undefined)?"—":String(row.current_value)+(row.unit?" "+row.unit:"");
      const p=document.createElement("small");
      p.textContent=row.insight_text||"More data is needed to show a 30-day comparison.";
      item.append(top,value,p);target.append(item);
    });
  }

  async function loadProgressVNextEnhancements(loadSequence){
    const flagResult=await client
      .from("app_runtime_config")
      .select("config_value")
      .eq("config_key","feature_member_progress_vnext")
      .eq("active",true)
      .maybeSingle();
    if(loadSequence!==dashboardLoadSequence)return;
    progressVNextEnabled=Boolean(!flagResult.error&&flagResult.data?.config_value===true);
    if(!progressVNextEnabled){
      goalProgressById=new Map();
      if(latestGoalRows.length)renderGoals(latestGoalRows);
      renderAchievements([]);
      renderProgressInsights([]);
      return;
    }

    const [goalProgressResult,achievementsResult,insightsResult]=await Promise.all([
      client.from("my_goal_progress").select("*"),
      client.from("my_achievements").select("*").limit(12),
      client.from("my_progress_insights").select("*").limit(12)
    ]);

    [
      ["my_goal_progress",goalProgressResult],
      ["my_achievements",achievementsResult],
      ["my_progress_insights",insightsResult]
    ].forEach(([name,result])=>{
      if(result.error)console.warn("Progress vNext optional read unavailable:",name,result.error.message);
    });

    if(loadSequence!==dashboardLoadSequence)return;
    goalProgressById=new Map((goalProgressResult.error?[]:(goalProgressResult.data||[])).map((row)=>[row.goal_id,row]));
    if(latestGoalRows.length)renderGoals(latestGoalRows);
    renderAchievements(achievementsResult.error?[]:(achievementsResult.data||[]));
    renderProgressInsights(insightsResult.error?[]:(insightsResult.data||[]));
  }

  function renderFamilyCalendar(rows){
    const section=el("rm-family-calendar");
    const list=el("rm-family-calendar-list");
    const count=el("rm-family-calendar-count");
    if(!section||!list||!count)return;

    if(!familyVNextEnabled){
      section.classList.add("hidden");
      list.replaceChildren();
      count.textContent="0 Days";
      return;
    }

    const items=Array.isArray(rows)?rows:[];
    section.classList.remove("hidden");
    count.textContent=items.length+" Day"+(items.length===1?"":"s");
    list.replaceChildren();

    if(!items.length){
      list.innerHTML='<div class="rm112-empty">No shared family schedule items are coming up in the next 14 days.</div>';
      return;
    }

    items.forEach((row)=>{
      const item=document.createElement("div");
      item.className="rm196-family-calendar-day";

      const date=document.createElement("strong");
      date.textContent=formatDate(row.item_date);

      const total=document.createElement("span");
      total.textContent=String(Number(row.item_count||0))+" Item"+(Number(row.item_count||0)===1?"":"s");

      const detail=document.createElement("small");
      detail.textContent=[
        Number(row.coaching_sessions||0)?"Coaching "+Number(row.coaching_sessions):null,
        Number(row.workouts||0)?"Workouts "+Number(row.workouts):null,
        Number(row.meals||0)?"Meals "+Number(row.meals):null,
        Number(row.goals_due||0)?"Goals Due "+Number(row.goals_due):null,
        Number(row.challenges_ending||0)?"Challenges "+Number(row.challenges_ending):null
      ].filter(Boolean).join(" · ")||"Shared schedule";

      item.append(date,total,detail);
      list.append(item);
    });
  }

  async function loadFamilyVNextEnhancement(loadSequence,hasFamilyHub){
    if(!hasFamilyHub){
      familyVNextEnabled=false;
    familyConsentRows=[];
    familySharingRows=[];
      renderFamilyCalendar([]);
      return;
    }

    const flagResult=await client
      .from("app_runtime_config")
      .select("config_value")
      .eq("config_key","feature_member_family_vnext")
      .eq("active",true)
      .maybeSingle();

    if(loadSequence!==dashboardLoadSequence)return;
    familyVNextEnabled=Boolean(!flagResult.error&&flagResult.data?.config_value===true);
    if(!familyVNextEnabled){
      renderFamilyCalendar([]);
      return;
    }

    const today=new Date();
    const end=new Date(today);
    end.setDate(end.getDate()+13);
    const iso=(date)=>date.toISOString().slice(0,10);

    const result=await client
      .from("my_family_calendar_summary")
      .select("item_date,item_count,coaching_sessions,workouts,meals,goals_due,challenges_ending")
      .gte("item_date",iso(today))
      .lte("item_date",iso(end))
      .order("item_date")
      .limit(14);

    if(loadSequence!==dashboardLoadSequence)return;
    if(result.error){
      console.warn("Family Hub vNext optional read unavailable:","my_family_calendar_summary",result.error.message);
      renderFamilyCalendar([]);
      return;
    }
    renderFamilyCalendar(result.data||[]);
  }

  function familyGrantKey(subjectContactId,granteeType,granteeContactId,scope){
    return [subjectContactId,granteeType,granteeContactId||"",scope].join("|");
  }

  function familyGrantAllowed(subjectContactId,granteeType,granteeContactId,scope){
    return familySharingRows.some((row)=>
      row.subject_contact_id===subjectContactId
      && row.grantee_type===granteeType
      && (row.grantee_contact_id||null)===(granteeContactId||null)
      && row.data_scope===scope
      && row.allowed===true
    );
  }

  function renderFamilyConsentCenter(){
    const target=el("rm-family-consent-list");
    const state=el("rm-family-consent-state");
    if(!target||!state)return;
    target.replaceChildren();

    if(!familyHubEnabled){
      state.textContent="Not available";
      target.innerHTML='<div class="rm112-empty">Family privacy controls appear when Family Hub is included.</div>';
      return;
    }

    if(!familyConsentRows.length){
      state.textContent="Private by default";
      target.innerHTML='<div class="rm112-empty">Family privacy settings are being prepared.</div>';
      return;
    }

    const self=familyConsentRows.find((row)=>row.is_self);
    const acceptedAdults=familyConsentRows.filter((row)=>!row.is_minor&&row.adult_consent_status==="accepted");
    state.textContent=self?.adult_consent_status==="accepted"||self?.is_minor?"Sharing controls ready":"Consent required";

    familyConsentRows.forEach((row)=>{
      if(!row.is_self&&!row.can_manage_subject)return;

      const card=document.createElement("article");
      card.className="rm216-family-consent-card";

      const head=document.createElement("div");
      head.className="rm216-family-consent-card-head";
      const copy=document.createElement("div");
      const name=document.createElement("strong");
      name.textContent=[row.first_name,row.last_name].filter(Boolean).join(" ")||"Family Member";
      const meta=document.createElement("span");
      meta.textContent=[
        row.is_self?"You":title(row.relationship_type),
        row.is_minor?"Child / Dependent":"Adult",
        row.is_minor?"Guardian-managed":title(row.adult_consent_status||"pending")
      ].filter(Boolean).join(" · ");
      copy.append(name,meta);
      head.append(copy);

      if(row.is_self&&!row.is_minor&&row.adult_consent_status!=="accepted"){
        const accept=document.createElement("button");
        accept.type="button";
        accept.textContent="Accept Family Hub";
        accept.addEventListener("click",acceptFamilyHubConsent);
        head.append(accept);
      }

      card.append(head);

      const body=document.createElement("div");
      body.className="rm216-family-consent-options";

      if(row.is_minor&&row.current_user_is_guardian){
        const coaching=document.createElement("label");
        coaching.className="rm216-sharing-toggle";
        const check=document.createElement("input");
        check.type="checkbox";
        check.checked=familyGrantAllowed(row.contact_id,"coaching_team",null,"health_progress");
        check.addEventListener("change",()=>setFamilySharing(row.contact_id,"coaching_team",null,"health_progress",check.checked,check));
        const text=document.createElement("span");
        text.innerHTML="<strong>Share Health & Progress with coaching team</strong><small>Allows approved ReVitalized coaches assigned to this child to review configured health and progress information.</small>";
        coaching.append(check,text);
        body.append(coaching);
      }

      const canShareOwn=!row.is_minor&&row.is_self&&row.adult_consent_status==="accepted";
      const canShareChild=row.is_minor&&row.current_user_is_guardian;

      if(canShareOwn||canShareChild){
        acceptedAdults
          .filter((adult)=>adult.contact_id!==row.contact_id)
          .forEach((adult)=>{
            const label=document.createElement("label");
            label.className="rm216-sharing-toggle";
            const check=document.createElement("input");
            check.type="checkbox";
            check.checked=familyGrantAllowed(row.contact_id,"household_member",adult.contact_id,"health_progress");
            check.addEventListener("change",()=>setFamilySharing(
              row.contact_id,"household_member",adult.contact_id,"health_progress",check.checked,check
            ));
            const text=document.createElement("span");
            const adultName=[adult.first_name,adult.last_name].filter(Boolean).join(" ")||"Household Adult";
            const titleEl=document.createElement("strong");
            titleEl.textContent="Share Health & Progress with "+adultName;
            const help=document.createElement("small");
            help.textContent="This adult must remain consented to Family Hub. You can change this later.";
            text.append(titleEl,help);
            label.append(check,text);
            body.append(label);
          });
      }

      if(!body.children.length){
        const note=document.createElement("div");
        note.className="rm216-family-consent-note";
        note.textContent=row.is_self&&!row.is_minor&&row.adult_consent_status!=="accepted"
          ?"Accept Family Hub before choosing what another adult may see."
          :"No sharing options are available for this family member right now.";
        body.append(note);
      }

      card.append(body);
      target.append(card);
    });
  }

  async function loadFamilyConsentCenter(){
    const loadSequence=dashboardLoadSequence;
    if(!familyHubEnabled){
      familyConsentRows=[];familySharingRows=[];renderFamilyConsentCenter();return;
    }
    const [consentResult,sharingResult]=await Promise.all([
      client.rpc("get_my_family_consent_center"),
      client.rpc("get_my_family_sharing_grants")
    ]);
    if(loadSequence!==dashboardLoadSequence)return;
    if(consentResult.error||sharingResult.error){
      familyConsentRows=[];familySharingRows=[];renderFamilyConsentCenter();
      return;
    }
    familyConsentRows=consentResult.data||[];
    familySharingRows=sharingResult.data||[];
    renderFamilyConsentCenter();
  }

  async function acceptFamilyHubConsent(event){
    const button=event.currentTarget;
    button.disabled=true;
    showStatus(el("rm-family-consent-status"),"Saving Family Hub consent...");
    const {error}=await client.rpc("accept_my_family_hub_membership");
    button.disabled=false;
    if(error){showStatus(el("rm-family-consent-status"),error.message,"error");return;}
    showStatus(el("rm-family-consent-status"),"Family Hub consent accepted.","success");
    await loadFamilyConsentCenter();
    await loadDashboard();
  }

  async function setFamilySharing(subjectContactId,granteeType,granteeContactId,scope,allowed,control){
    control.disabled=true;
    showStatus(el("rm-family-consent-status"),"Updating family sharing...");
    const {error}=await client.rpc("set_my_family_data_sharing",{
      p_subject_contact_id:subjectContactId,
      p_grantee_type:granteeType,
      p_grantee_contact_id:granteeContactId,
      p_data_scope:scope,
      p_allowed:allowed
    });
    control.disabled=false;
    if(error){
      control.checked=!allowed;
      showStatus(el("rm-family-consent-status"),error.message,"error");
      return;
    }
    showStatus(el("rm-family-consent-status"),allowed?"Sharing enabled.":"Sharing removed.","success");
    await loadFamilyConsentCenter();
    await loadDashboard();
  }

  function renderFamilyRequests(rows){
    const target=el("rm-family-requests");target.replaceChildren();
    if(!familyHubEnabled){
      target.innerHTML='<div class="rm112-empty">Family Hub profile management is not included with this membership.</div>';
      return;
    }
    if(!rows.length){
      target.innerHTML='<div class="rm170-list-empty">No Family Hub changes are waiting for review.</div>';
      return;
    }
    rows.slice(0,8).forEach(row=>{
      const item=document.createElement("div");item.className="rm170-family-request";
      const copy=document.createElement("div");
      const h=document.createElement("strong");
      h.textContent=title(row.request_type)+" · "+([row.first_name,row.last_name].filter(Boolean).join(" ")||"Household Member");
      const meta=document.createElement("span");meta.textContent=title(row.status)+" · "+formatDate(row.created_at,true);
      copy.append(h,meta);item.append(copy);
      if(["submitted","in_review"].includes(row.status)){
        const cancel=document.createElement("button");cancel.type="button";cancel.textContent="Cancel Request";
        cancel.addEventListener("click",()=>cancelFamilyRequest(row.request_id));
        item.append(cancel);
      }
      target.append(item);
    });
  }

  function openFamilyRequest(row=null){
    if(!familyHubEnabled)return;
    currentFamilyTarget=row||null;
    el("rm-family-form").reset();
    el("rm-family-request-type").value=row?"update_member":"add_member";
    el("rm-family-target-id").value=row?.household_member_id||"";
    el("rm-family-title").textContent=row?"Request Family Member Change":"Add Family Member";
    el("rm-family-first").value=row?.first_name||"";
    el("rm-family-last").value=row?.last_name||"";
    el("rm-family-relationship").value=row?.relationship_type||"child";
    el("rm-family-sex").value=row?.sex||"male";
    el("rm-family-dob").value=row?.date_of_birth||"";
    el("rm-family-email").value=row?.email||"";
    el("rm-family-remove").classList.toggle("hidden",!row);
    showStatus(el("rm-family-status"),"");
    el("rm-family-modal").classList.remove("hidden");
    el("rm-family-modal").setAttribute("aria-hidden","false");
  }

  function closeFamilyRequest(){
    currentFamilyTarget=null;
    el("rm-family-modal").classList.add("hidden");
    el("rm-family-modal").setAttribute("aria-hidden","true");
    showStatus(el("rm-family-status"),"");
  }

  async function submitFamilyRequest(event){
    event.preventDefault();
    const status=el("rm-family-status");
    showStatus(status,"Submitting request...");
    const {error}=await client.rpc("request_my_family_change",{
      p_request_type:el("rm-family-request-type").value,
      p_target_household_member_id:el("rm-family-target-id").value||null,
      p_first_name:el("rm-family-first").value.trim()||null,
      p_last_name:el("rm-family-last").value.trim()||null,
      p_relationship_type:el("rm-family-relationship").value||null,
      p_sex:el("rm-family-sex").value||null,
      p_date_of_birth:el("rm-family-dob").value||null,
      p_email:el("rm-family-email").value.trim()||null,
      p_notes:el("rm-family-notes").value.trim()||null
    });
    if(error){showStatus(status,error.message,"error");return;}
    showStatus(status,"Family Hub request submitted.","success");
    await loadDashboard();
    window.setTimeout(closeFamilyRequest,500);
  }

  async function requestFamilyRemoval(){
    if(!currentFamilyTarget)return;
    if(!window.confirm("Request removal of this family member from your ReVitalized household?"))return;
    const status=el("rm-family-status");
    showStatus(status,"Submitting removal request...");
    const {error}=await client.rpc("request_my_family_change",{
      p_request_type:"remove_member",
      p_target_household_member_id:currentFamilyTarget.household_member_id,
      p_first_name:null,p_last_name:null,p_relationship_type:null,p_sex:null,p_date_of_birth:null,p_email:null,
      p_notes:el("rm-family-notes").value.trim()||null
    });
    if(error){showStatus(status,error.message,"error");return;}
    showStatus(status,"Removal request submitted.","success");
    await loadDashboard();
    window.setTimeout(closeFamilyRequest,500);
  }

  async function cancelFamilyRequest(requestId){
    if(!window.confirm("Cancel this pending Family Hub request?"))return;
    const {error}=await client.rpc("cancel_my_family_change_request",{p_request_id:requestId});
    if(error){window.alert(error.message);return;}
    await loadDashboard();
  }

  function renderCoachingHub(summary,hub){
    const assigned=Number(summary?.assigned_count||0);
    const progress=Number(summary?.in_progress_count||0);
    el("rm-hub-coach").textContent=hub?.assigned_coach_name||"Being Assigned";
    el("rm-hub-open-assignments").textContent=String(assigned+progress);
    el("rm-hub-due-soon").textContent=String(Number(summary?.due_next_7_days||0));
    el("rm-hub-overdue").textContent=String(Number(summary?.overdue_count||0));
    el("rm-coaching-hub-unread").textContent=String(Number(hub?.unread_messages||0))+" Unread";
  }

  function renderCoachingMomentum(row){
    const target=el("rm-coaching-momentum");
    if(!target)return;
    target.replaceChildren();
    target.classList.toggle("hidden",!coachingVNextEnabled);
    if(!coachingVNextEnabled)return;

    if(!row){
      target.innerHTML='<div class="rm112-empty">Your coaching momentum will appear as you begin using your plan.</div>';
      return;
    }

    const state=document.createElement("div");
    state.className="rm195-momentum-state";
    const label=document.createElement("span");
    label.textContent="Momentum";
    const value=document.createElement("strong");
    value.textContent=title(row.momentum_state||"steady");
    state.append(label,value);
    target.append(state);

    [
      ["Plan Completion · 7 Days",row.plan_completion_7d===null||row.plan_completion_7d===undefined?"—":Math.round(Number(row.plan_completion_7d))+"%"],
      ["Planned Days",row.planned_days_7d||0],
      ["Fully Completed Days",row.full_days_7d||0],
      ["Active Goals",row.active_goals||0],
      ["Overdue Goals",row.overdue_goals||0],
      ["Last Check-In",row.last_checkin_at?formatDate(row.last_checkin_at,true):"Not Yet"],
      ["Last Progress Update",row.last_progress_at?formatDate(row.last_progress_at,true):"Not Yet"]
    ].forEach(([name,val])=>{
      const item=document.createElement("div");
      item.className="rm195-momentum-stat";
      const s=document.createElement("span");s.textContent=name;
      const b=document.createElement("strong");b.textContent=String(val);
      item.append(s,b);target.append(item);
    });
  }

  async function loadCoachingVNextEnhancement(loadSequence){
    const flagResult=await client
      .from("app_runtime_config")
      .select("config_value")
      .eq("config_key","feature_member_coaching_vnext")
      .eq("active",true)
      .maybeSingle();

    if(loadSequence!==dashboardLoadSequence)return;
    coachingVNextEnabled=Boolean(!flagResult.error&&flagResult.data?.config_value===true);
    if(!coachingVNextEnabled){
      renderCoachingMomentum(null);
      return;
    }

    const result=await client.from("my_coaching_momentum").select("*").maybeSingle();
    if(loadSequence!==dashboardLoadSequence)return;
    if(result.error){
      console.warn("Coaching vNext optional read unavailable:","my_coaching_momentum",result.error.message);
      renderCoachingMomentum(null);
      return;
    }
    renderCoachingMomentum(result.data||null);
  }

  function renderCoachingRequests(rows){
    const list=el("rm-coaching-requests");list.replaceChildren();
    const open=rows.filter(r=>["requested","scheduled"].includes(r.status));
    el("rm-coaching-request-count").textContent=open.length+" Open";
    if(!rows.length){
      list.innerHTML='<div class="rm112-empty">No coaching session requests yet.</div>';
      return;
    }
    rows.slice(0,6).forEach(row=>{
      const item=document.createElement("div");item.className="rm172-request-item";
      const copy=document.createElement("div");
      const h=document.createElement("strong");
      h.textContent=row.status==="scheduled"&&row.scheduled_start
        ?"Coaching Session · "+formatDate(row.scheduled_start,true)
        :"Coaching Session Request";
      const availability=Array.isArray(row.requested_availability)?row.requested_availability:[];
      const meta=document.createElement("span");
      meta.textContent=row.status==="scheduled"
        ?[row.assigned_coach_name?"With "+row.assigned_coach_name:null,row.format?title(row.format):null].filter(Boolean).join(" · ")
        :availability.map(a=>[a.date,title(a.window)].filter(Boolean).join(" ")).join(" · ")||"Availability submitted";
      copy.append(h,meta);
      if(row.client_notes){
        const note=document.createElement("span");note.textContent=row.client_notes;copy.append(note);
      }
      const actions=document.createElement("div");actions.className="rm172-request-item-actions";
      const status=document.createElement("span");status.className="rm172-request-status";status.textContent=title(row.status);actions.append(status);
      if(["requested","scheduled"].includes(row.status)){
        const cancel=document.createElement("button");cancel.type="button";cancel.textContent="Cancel";
        cancel.addEventListener("click",()=>cancelCoachingRequest(row.appointment_id));
        actions.append(cancel);
      }
      item.append(copy,actions);list.append(item);
    });
  }

  async function submitCoachingRequest(event){
    event.preventDefault();
    const status=el("rm-coaching-request-status");
    const date1=el("rm-coaching-request-date-1").value;
    const date2=el("rm-coaching-request-date-2").value;
    const windows=[];
    if(date1)windows.push({date:date1,window:el("rm-coaching-request-window-1").value});
    if(date2)windows.push({date:date2,window:el("rm-coaching-request-window-2").value||"flexible"});
    if(!windows.length){showStatus(status,"Choose at least one preferred date.","error");return;}
    showStatus(status,"Sending your request...");
    const {error}=await client.rpc("request_my_coaching_session",{
      p_requested_availability:windows,
      p_client_notes:el("rm-coaching-request-notes").value.trim()||null
    });
    if(error){showStatus(status,error.message,"error");return;}
    event.currentTarget.reset();
    showStatus(status,"Coaching request submitted.","success");
    await loadDashboard();
  }

  async function cancelCoachingRequest(id){
    if(!window.confirm("Cancel this coaching session request?"))return;
    const {error}=await client.rpc("cancel_my_coaching_session",{p_appointment_id:id});
    if(error){window.alert(error.message);return;}
    await loadDashboard();
  }

  function renderAppointment(row) {
    const target = el("rm-appointment");
    target.replaceChildren();

    if (!row) {
      target.className = "rm112-empty";
      target.textContent = "No upcoming appointment is currently scheduled.";
      return;
    }

    target.className = "rm112-appointment";
    const titleEl = document.createElement("strong");
    titleEl.textContent = title(row.appointment_type);
    const when = document.createElement("span");
    when.textContent = row.scheduled_start
      ? formatDate(row.scheduled_start, true) + (row.time_zone ? " · " + row.time_zone : "")
      : "Time being confirmed";
    const coach = document.createElement("span");
    coach.textContent = row.assigned_coach_name ? "With " + row.assigned_coach_name : "ReVitalized coaching team";
    target.append(titleEl, when, coach);

    if (row.location_url) {
      const link = document.createElement("a");
      link.href = row.location_url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Open appointment link →";
      target.append(link);
    }
  }

  let currentMember = null;
  let memberAuthUserId = null;
  let memberSessionRestoreTimer = null;
  let memberSessionLoadKey = null;
  let memberSessionLoadPromise = null;
  let currentHealthContext = null;
  let activeSessionPrep = null;
  let activeHealthProvider = null;
  let healthPermissionRows = [];
  let latestHouseholdRows = [];
  let familyHubEnabled = false;
  let homeVNextEnabled = false;
  let progressVNextEnabled = false;
  let coachingVNextEnabled = false;
  let familyVNextEnabled = false;
  let privacyCenterEnabled = false;
  let progressPhotosVNextEnabled = false;
  let progressPhotoUploadEnabled = false;
  let progressPhotoPendingRequestId = null;
  let calendarVNextEnabled = false;
  let healthTrendsVNextEnabled = false;
  let notificationRoutingVNextEnabled = false;
  let calendarFilter = "all";
  let latestCalendarRows = [];
  let dashboardLoadSequence = 0;
  let latestGoalRows = [];
  let goalProgressById = new Map();
  let currentFamilyTarget = null;
  let familyConsentRows = [];
  let familySharingRows = [];
  let latestCompanionQuestionTypes = [];
  let latestCompanionRequests = [];
  let latestCompanionFeedback = [];
  let pendingProgressRequestId = null;
  let pendingProgressPayloadKey = null;
  let pendingProgressRecordedAt = null;
  let pendingGoalRequestId = null;
  let pendingGoalPayloadKey = null;
  let pendingHabitRequestId = null;
  let pendingHabitPayloadKey = null;

  function renderCoachingEntitlements(rows){
    const target=el("rm-coaching-entitlements");
    target.replaceChildren();
    if(!rows.length){
      target.innerHTML='<div class="rm112-empty">Your coaching access will appear here when your program entitlements are activated.</div>';
      return;
    }
    rows.forEach((row)=>{
      const item=document.createElement("div");item.className="rm140-entitlement";
      const heading=document.createElement("strong");heading.textContent=row.label;
      const meta=document.createElement("small");
      meta.textContent=row.limit_value===null
        ?"Access included · no numeric session limit has been configured."
        :(row.reset_cadence&&row.reset_cadence!=="none"?"Resets "+title(row.reset_cadence):"Program allowance");
      item.append(heading,meta);

      const stats=document.createElement("div");stats.className="rm140-entitlement-stats";
      const values=[
        ["Included",row.limit_value===null?"Included":row.limit_value],
        ["Used",row.used_value||0],
        ["Reserved",row.reserved_sessions||0],
        ["Remaining",row.remaining_value===null?"—":row.remaining_value]
      ];
      values.forEach(([label,value])=>{
        const d=document.createElement("div");
        const s=document.createElement("span");s.textContent=label;
        const b=document.createElement("b");b.textContent=String(value);
        d.append(s,b);stats.append(d);
      });
      item.append(stats);target.append(item);
    });
  }


  let activeAgreement=null;

  function renderAgreements(rows){
    const list=el("rm-agreements");
    list.replaceChildren();
    const actionNeeded=rows.filter((row)=>!["signed","waived"].includes(row.status)).length;
    el("rm-agreement-action-count").textContent=actionNeeded+" action needed";

    if(!rows.length){
      list.innerHTML='<div class="rm112-empty">No membership agreements have been assigned yet.</div>';
      return;
    }

    rows.forEach((row)=>{
      const item=document.createElement("div");
      item.className="rm139-agreement-item";
      const top=document.createElement("div");
      top.className="rm139-agreement-top";
      const heading=document.createElement("strong");heading.textContent=row.name;
      const chip=document.createElement("span");chip.className="rm112-chip";chip.textContent=title(row.status);
      top.append(heading,chip);item.append(top);
      if(row.description){const p=document.createElement("p");p.textContent=row.description;item.append(p);}
      if(["answered","resolved"].includes(row.status)&&row.final_answer){
        const existing=feedbackByRequest.get(row.request_id)||null;
        const feedback=document.createElement("div");
        feedback.className="rm201-ask-feedback";

        const prompt=document.createElement("span");
        prompt.textContent=existing
          ?(existing.helpful?"You marked this response helpful.":"You asked for additional review.")
          :"Was this response helpful?";

        const actions=document.createElement("div");
        actions.className="rm201-feedback-actions";

        const helpful=document.createElement("button");
        helpful.type="button";
        helpful.textContent="Helpful";
        helpful.classList.toggle("active",existing?.helpful===true);
        helpful.addEventListener("click",()=>submitAskFeedback(row.request_id,true,null,null));

        const review=document.createElement("button");
        review.type="button";
        review.textContent="Needs Review";
        review.classList.toggle("active",existing?.helpful===false);

        const form=document.createElement("form");
        form.className="rm201-feedback-form hidden";

        const reason=document.createElement("select");
        [
          ["not_relevant","Not Relevant"],
          ["unclear","Unclear"],
          ["incorrect","Incorrect"],
          ["missing_context","Missing Context"],
          ["too_generic","Too Generic"],
          ["needs_coach","I Need My Coach"],
          ["other","Other"]
        ].forEach(([value,label])=>{
          const option=document.createElement("option");
          option.value=value;option.textContent=label;
          reason.append(option);
        });
        reason.value=existing?.helpful===false&&existing.feedback_reason?existing.feedback_reason:"needs_coach";

        const comment=document.createElement("textarea");
        comment.rows=2;
        comment.maxLength=2000;
        comment.placeholder="Optional note for the ReVitalized team";
        comment.value=existing?.helpful===false&&existing.comment?existing.comment:"";

        const submit=document.createElement("button");
        submit.type="submit";
        submit.textContent="Send for Review";

        const note=document.createElement("small");
        note.textContent="Negative feedback can route the response to human review.";

        form.append(reason,comment,submit,note);
        form.addEventListener("submit",async(event)=>{
          event.preventDefault();
          await submitAskFeedback(row.request_id,false,reason.value,comment.value.trim()||null);
        });
        review.addEventListener("click",()=>form.classList.toggle("hidden"));

        actions.append(helpful,review);
        feedback.append(prompt,actions,form);
        item.append(feedback);
      }

      const meta=document.createElement("small");
      meta.textContent=["Version "+row.template_version,row.signed_at?"Signed "+formatDate(row.signed_at,true):""].filter(Boolean).join(" · ");
      item.append(meta);
      const open=document.createElement("button");open.type="button";open.textContent=["signed","waived"].includes(row.status)?"View Agreement":"Review & Sign";
      open.addEventListener("click",()=>openAgreement(row));item.append(open);
      list.append(item);
    });
  }

  function closeAgreement(){
    activeAgreement=null;
    el("rm-agreement-modal").classList.add("hidden");
    el("rm-agreement-modal").setAttribute("aria-hidden","true");
    showStatus(el("rm-agreement-sign-status"),"");
  }

  async function openAgreement(row){
    activeAgreement=row;
    el("rm-agreement-title").textContent=row.name;
    el("rm-agreement-meta").textContent="Version "+row.template_version+" · "+title(row.status);
    el("rm-agreement-content").textContent=row.content_text||"";
    el("rm-agreement-signer-name").value=row.merge_values?.client_name||"";
    el("rm-agreement-secondary-signer-name").value=row.merge_values?.secondary_client_name||"";
    const needsSecondary=Number(row.required_client_signatures||1)===2;
    el("rm-agreement-secondary-signer-field").classList.add("hidden");
    let invitationLink=el("rm-independent-signers");
    if(!invitationLink){invitationLink=document.createElement("a");invitationLink.id="rm-independent-signers";invitationLink.href="/member/onboarding/";el("rm-agreement-sign-form").before(invitationLink);}
    invitationLink.textContent="Manage the second adult’s invitation in the Signature Center";
    invitationLink.classList.toggle("hidden",!needsSecondary);
    el("rm-agreement-secondary-signer-name").required=false;
    el("rm-agreement-accept").checked=false;
    showStatus(el("rm-agreement-sign-status"),"");

    const completed=["signed","waived"].includes(row.status);
    el("rm-agreement-sign-form").classList.toggle("hidden",completed);
    el("rm-agreement-completed").classList.toggle("hidden",!completed);
    el("rm-agreement-completed").textContent=completed
      ?(row.status==="signed"
        ?"Signed "+(Number(row.required_client_signatures||1)===2?"by both clients":"by "+(row.primary_signer_name||"member"))+" on "+formatDate(row.acceptance_signed_at||row.signed_at,true)+"."
        :"This agreement requirement was waived by ReVitalized.")
      :"";

    el("rm-agreement-modal").classList.remove("hidden");
    el("rm-agreement-modal").setAttribute("aria-hidden","false");

    if(!completed){
      await client.functions.invoke("agreement-sign",{body:{action:"view",client_agreement_id:row.client_agreement_id}});
    }
  }

  async function signAgreement(event){
    event.preventDefault();
    if(!activeAgreement)return;
    showStatus(el("rm-agreement-sign-status"),"Signing agreement...");
    const signatures=[{
      signer_role:"primary_client",
      signer_name:el("rm-agreement-signer-name").value.trim()
    }];


    const {data,error}=await client.functions.invoke("agreement-sign",{
      body:{
        action:"sign",
        client_agreement_id:activeAgreement.client_agreement_id,
        expected_content_hash:activeAgreement.rendered_content_hash||activeAgreement.content_hash,
        signatures,
        accepted_terms:el("rm-agreement-accept").checked
      }
    });
    if(error||!data?.ok){showStatus(el("rm-agreement-sign-status"),error?.message||data?.error||"Agreement could not be signed.","error");return;}
    showStatus(el("rm-agreement-sign-status"),"Agreement signed successfully.","success");
    await loadDashboard();
    window.setTimeout(closeAgreement,650);
  }

  async function declineAgreement(){
    if(!activeAgreement)return;
    if(!window.confirm("Decline this agreement? ReVitalized staff will need to review the next step with you."))return;
    const {data,error}=await client.functions.invoke("agreement-sign",{body:{action:"decline",client_agreement_id:activeAgreement.client_agreement_id}});
    if(error||!data?.ok){showStatus(el("rm-agreement-sign-status"),error?.message||data?.error||"Agreement could not be declined.","error");return;}
    showStatus(el("rm-agreement-sign-status"),"Agreement declined. The ReVitalized team can review this with you.","success");
    await loadDashboard();
    window.setTimeout(closeAgreement,650);
  }


  function moneyFromCents(cents,currency){
    if(cents===null||cents===undefined)return "—";
    return new Intl.NumberFormat(undefined,{style:"currency",currency:currency||"USD"}).format(Number(cents)/100);
  }

  function renderBilling(row,invoices=[],payments=[]){
    const card=el("rm-billing-card");
    if(!row){card.classList.add("hidden");return;}
    card.classList.remove("hidden");
    el("rm-billing-status-chip").textContent=title(row.status);
    const target=el("rm-billing-summary");
    target.replaceChildren();

    const money=moneyFromCents(row.amount_cents,row.currency);
    const interval=row.billing_interval
      ?money+" / "+(Number(row.interval_count||1)>1?row.interval_count+" ":"")+title(row.billing_interval)
      :money;

    [
      ["Plan",row.billing_plan_name||"Membership"],
      ["Billing",interval],
      ["Next Charge",row.next_charge_at?formatDate(row.next_charge_at,true):"Not scheduled"],
      ["Commitment End",row.commitment_ends_at?formatDate(row.commitment_ends_at,true):"Not set"],
      ["Last Payment",row.last_payment_at?formatDate(row.last_payment_at,true):"No payment recorded"],
      ["Failed Payments",String(Number(row.failed_payment_count||0))]
    ].forEach(([label,value])=>{
      const item=document.createElement("div");
      const span=document.createElement("span");span.textContent=label;
      const strong=document.createElement("strong");strong.textContent=value;
      item.append(span,strong);target.append(item);
    });

    const alert=el("rm-billing-alert");
    const failed=Number(row.failed_payment_count||0);
    if(failed>0||row.status==="past_due"){
      alert.classList.remove("hidden");
      alert.textContent="Your membership has a billing item that needs attention. Review the invoice below or contact the ReVitalized team for help.";
    }else if(row.cancel_at_period_end){
      alert.classList.remove("hidden");
      alert.textContent="This membership is currently set to end at the close of the present billing period.";
    }else{
      alert.classList.add("hidden");
      alert.textContent="";
    }

    renderInvoices(invoices);
    renderPaymentHistory(payments);
  }

  function renderInvoices(rows){
    const target=el("rm-invoices");target.replaceChildren();
    el("rm-invoice-count").textContent=String(rows.length);
    if(!rows.length){
      target.innerHTML='<div class="rm112-empty">No invoices are available yet.</div>';
      return;
    }
    rows.forEach(row=>{
      const item=document.createElement("div");item.className="rm186-record";
      const copy=document.createElement("div");
      const heading=document.createElement("strong");
      heading.textContent=(row.invoice_number?"Invoice "+row.invoice_number:"Membership Invoice")+" · "+moneyFromCents(row.amount_due_cents,row.currency);
      const meta=document.createElement("span");
      meta.textContent=[title(row.status),row.due_at?"Due "+formatDate(row.due_at,true):null,row.paid_at?"Paid "+formatDate(row.paid_at,true):null].filter(Boolean).join(" · ");
      copy.append(heading,meta);
      const action=document.createElement("div");
      if(row.hosted_invoice_url){
        const link=document.createElement("a");link.href=row.hosted_invoice_url;link.target="_blank";link.rel="noopener noreferrer";link.textContent=row.status==="paid"?"View Invoice":"Open Invoice";action.append(link);
      }
      item.append(copy,action);target.append(item);
    });
  }

  function renderPaymentHistory(rows){
    const target=el("rm-payment-history");target.replaceChildren();
    el("rm-payment-count").textContent=String(rows.length);
    if(!rows.length){
      target.innerHTML='<div class="rm112-empty">No payment activity is available yet.</div>';
      return;
    }
    rows.forEach(row=>{
      const item=document.createElement("div");item.className="rm186-record";
      const copy=document.createElement("div");
      const heading=document.createElement("strong");
      heading.textContent=title(row.event_type||"payment")+" · "+moneyFromCents(row.amount_cents,row.currency);
      const meta=document.createElement("span");
      meta.textContent=[title(row.status),row.provider?title(row.provider):null,row.occurred_at?formatDate(row.occurred_at,true):null].filter(Boolean).join(" · ");
      copy.append(heading,meta);item.append(copy);target.append(item);
    });
  }

  function safeDocumentFilename(name){
    return String(name||"file").replace(/[^A-Za-z0-9._-]+/g,"-").replace(/-+/g,"-").replace(/^-|-$/g,"")||"file";
  }

  async function signedDocumentUrl(path){
    const {data,error}=await client.storage.from("client-documents").createSignedUrl(path,900);
    if(error||!data?.signedUrl)return null;
    return data.signedUrl;
  }

  function renderDocuments(rows){
    const list=el("rm-documents");
    list.replaceChildren();
    if(!rows.length){
      list.innerHTML='<div class="rm112-empty">No member-visible documents yet.</div>';
      return;
    }
    rows.forEach((row)=>{
      const item=document.createElement("div");
      item.className="rm136-document";
      const top=document.createElement("div");top.className="rm136-document-top";
      const heading=document.createElement("strong");heading.textContent=row.title;
      const kind=document.createElement("span");kind.className="rm112-chip";kind.textContent=title(row.category);
      top.append(heading,kind);item.append(top);
      if(row.description){const p=document.createElement("p");p.textContent=row.description;item.append(p);}
      const meta=document.createElement("small");meta.textContent=[row.original_filename,formatDate(row.created_at,true)].filter(Boolean).join(" · ");item.append(meta);
      const actions=document.createElement("div");actions.className="rm136-document-actions";
      const open=document.createElement("button");open.type="button";open.textContent="Open Document";
      open.addEventListener("click",async()=>{
        const url=await signedDocumentUrl(row.storage_path);
        if(url)window.open(url,"_blank","noopener");
      });
      actions.append(open);item.append(actions);list.append(item);
    });
  }

  function closeDocumentUpload(){
    pendingDocumentUploadId=null;
    el("rm-document-upload-modal").classList.add("hidden");
    el("rm-document-upload-modal").setAttribute("aria-hidden","true");
  }

  function openDocumentUpload(){
    el("rm-document-upload-form").reset();
    el("rm-document-upload-modal").classList.remove("hidden");
    el("rm-document-upload-modal").setAttribute("aria-hidden","false");
    showStatus(el("rm-document-upload-status"),"");
  }

  let pendingDocumentUploadId=null;

  async function uploadMemberDocument(event){
    event.preventDefault();
    if(!currentMember)return;

    const file=el("rm-document-file").files?.[0]||null;
    const status=el("rm-document-upload-status");
    if(!file){showStatus(status,"Choose a file to upload.","error");return;}
    if(file.size>26214400){showStatus(status,"File must be 25 MB or smaller.","error");return;}

    const allowed=new Set([
      "application/pdf","image/jpeg","image/png","image/webp","text/plain",
      "application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-excel","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    ]);
    if(!allowed.has(file.type)){showStatus(status,"That file type is not supported.","error");return;}

    const {data:{session}}=await client.auth.getSession();
    if(!session){showStatus(status,"Please sign in again before uploading a document.","error");return;}

    if(!pendingDocumentUploadId)pendingDocumentUploadId=crypto.randomUUID();

    const body=new FormData();
    body.set("request_id",pendingDocumentUploadId);
    body.set("title",el("rm-document-title").value.trim());
    body.set("category",el("rm-document-category").value);
    body.set("description",el("rm-document-description").value.trim());
    body.set("file",file,file.name);

    showStatus(status,"Uploading securely...");
    const response=await fetch(window.RVA_ENV.edgeBaseUrl+"/member-document-upload",{
      method:"POST",
      headers:{
        Authorization:"Bearer "+session.access_token,
        apikey:PUBLISHABLE_KEY
      },
      body
    });
    let payload={};
    try{payload=await response.json();}catch{}
    if(!response.ok){
      showStatus(status,payload.error||"Document could not be uploaded.","error");
      return;
    }

    pendingDocumentUploadId=null;
    showStatus(status,"Document uploaded securely.","success");
    await loadDashboard();
    window.setTimeout(closeDocumentUpload,500);
  }


  let currentReferralCode=null;
  let currentReferralShareUrl=null;
  let currentReferralShareMessage=null;

  function moneyValue(value,currency){
    if(value===null||value===undefined||value==="")return "—";
    try{
      return new Intl.NumberFormat(undefined,{style:"currency",currency:currency||"USD"}).format(Number(value));
    }catch{
      return String(value)+" "+(currency||"");
    }
  }

  function renderReferralSummary(row,activity=[]){
    const card=el("rm-referral-card");
    if(!row||!row.referral_code){
      card.classList.add("hidden");
      currentReferralCode=null;
      currentReferralShareUrl=null;
      currentReferralShareMessage=null;
      return;
    }

    card.classList.remove("hidden");
    currentReferralCode=row.referral_code;
    currentReferralShareUrl=row.share_url||((window.RVA_ENV.publicSiteOrigin + "/enroll?ref=")+encodeURIComponent(row.referral_code));
    currentReferralShareMessage=row.share_message||("I wanted to share ReVitalized Academy with you: "+currentReferralShareUrl);

    el("rm-referral-code").textContent=row.referral_code;
    el("rm-referral-message").textContent=currentReferralShareMessage;
    el("rm-referral-total").textContent=String(row.total_referrals||0);
    el("rm-referral-engaged").textContent=String(row.engaged_count||0);
    el("rm-referral-applicants").textContent=String(row.applicant_count||0);
    el("rm-referral-converted").textContent=String(row.converted_referrals||0);
    el("rm-referral-pending").textContent=String(row.pending_rewards||0);
    el("rm-referral-issued").textContent=String(row.issued_rewards||0);
    el("rm-referral-pending-value").textContent=moneyValue(row.pending_reward_value,row.reward_currency);
    el("rm-referral-issued-value").textContent=moneyValue(row.issued_reward_value,row.reward_currency);
    el("rm-referral-conversions").textContent=String(row.converted_referrals||0)+" Converted";

    const list=el("rm-referral-activity");list.replaceChildren();
    if(!activity.length){
      list.innerHTML='<div class="rm112-empty">Your referral activity will appear here as people engage with ReVitalized.</div>';
      return;
    }
    activity.slice(0,12).forEach(item=>{
      const rowEl=document.createElement("div");rowEl.className="rm172-referral-item";
      const who=document.createElement("strong");
      who.textContent=[item.referred_first_name,item.referred_last_initial].filter(Boolean).join(" ")||"Referral";
      const state=document.createElement("span");
      state.textContent=title(item.status)+" · "+formatDate(item.first_touch_at,true);
      const reward=document.createElement("span");
      reward.textContent=item.reward_status
        ?title(item.reward_status)+(item.reward_value!==null&&item.reward_value!==undefined?" · "+moneyValue(item.reward_value,item.currency):"")
        :"No Reward Yet";
      rowEl.append(who,state,reward);list.append(rowEl);
    });
  }

  async function copyReferralLink(){
    if(!currentReferralShareUrl)return;
    try{
      await navigator.clipboard.writeText(currentReferralShareUrl);
      const button=el("rm-referral-copy");
      const old=button.textContent;
      button.textContent="Copied ✓";
      window.setTimeout(()=>button.textContent=old,1300);
    }catch{
      window.prompt("Copy your ReVitalized referral link:",currentReferralShareUrl);
    }
  }

  async function copyReferralMessage(){
    if(!currentReferralShareMessage)return;
    try{
      await navigator.clipboard.writeText(currentReferralShareMessage);
      const button=el("rm-referral-copy-message");
      const old=button.textContent;
      button.textContent="Copied ✓";
      window.setTimeout(()=>button.textContent=old,1300);
    }catch{
      window.prompt("Copy your share message:",currentReferralShareMessage);
    }
  }


  function renderRefuel(row){
    const card=el("rm-refuel-card");
    if(!row){card.classList.add("hidden");return;}
    card.classList.remove("hidden");
    el("rm-refuel-status").textContent=title(row.enrollment_status);
    const content=el("rm-refuel-content");
    content.replaceChildren();
    const strong=document.createElement("strong");
    strong.textContent=row.offer_name||"ReFuel";
    content.append(strong);
    if(row.description){
      const p=document.createElement("p");p.textContent=row.description;content.append(p);
    }
    const meta=document.createElement("small");
    const price=row.price_cents!==null&&row.price_cents!==undefined
      ? new Intl.NumberFormat(undefined,{style:"currency",currency:row.currency||"USD"}).format(Number(row.price_cents)/100)
      : "";
    meta.textContent=[
      title(row.payment_status),
      price,
      row.starts_at?"Starts "+formatDate(row.starts_at,true):"",
      row.ends_at?"Ends "+formatDate(row.ends_at,true):""
    ].filter(Boolean).join(" · ");
    content.append(meta);
  }


  let homeHealthSnapshot=[];
  let homeRecentProgress=[];
  let homeHealthTrendSeries=new Map();
  let memberHealthMetricConfig=[];
  let memberHealthMetricConfigLoaded=false;

  let communitySpaces=[];
  let communityFeed=[];
  let activeCommunityPost=null;

  function renderCommunity(spaces,feed){
    communitySpaces=spaces;
    communityFeed=feed;

    const chips=el("rm-community-spaces");
    chips.replaceChildren();
    spaces.forEach((space)=>{
      const chip=document.createElement("span");
      chip.className="rm126-space-chip";
      chip.textContent=space.name;
      chips.append(chip);
    });

    el("rm-community-new-post").disabled=!spaces.some((space)=>space.membership_status==="active");

    const list=el("rm-community-feed");
    list.replaceChildren();
    if(!feed.length){
      list.innerHTML='<div class="rm112-empty">Your ReVitalized community feed is ready. Approved announcements, encouragement, wins and family/community posts will appear here.</div>';
      return;
    }

    feed.forEach((row)=>{
      const card=document.createElement("div");
      card.className="rm126-post"+(row.pinned?" pinned":"");

      const top=document.createElement("div");
      top.className="rm126-post-top";
      const author=document.createElement("strong");
      author.textContent=row.author_name;
      const space=document.createElement("span");
      space.textContent=(row.pinned?"PINNED · ":"")+row.space_name;
      top.append(author,space);
      card.append(top);

      if(row.title){
        const h=document.createElement("h3");
        h.textContent=row.title;
        card.append(h);
      }

      const p=document.createElement("p");
      p.textContent=row.body;
      card.append(p);

      const meta=document.createElement("small");
      meta.textContent=[
        title(row.post_type),
        formatDate(row.created_at,true),
        row.reaction_count+" reaction"+(Number(row.reaction_count)===1?"":"s"),
        row.comment_count+" comment"+(Number(row.comment_count)===1?"":"s")
      ].join(" · ");
      card.append(meta);

      const actions=document.createElement("div");
      actions.className="rm126-post-actions";
      const like=document.createElement("button");
      like.type="button";like.textContent="Encourage";
      like.addEventListener("click",()=>reactToPost(row.post_id));
      const discuss=document.createElement("button");
      discuss.type="button";discuss.textContent="View Discussion";
      discuss.addEventListener("click",()=>openCommunityThread(row));
      actions.append(like,discuss);
      card.append(actions);
      list.append(card);
    });
  }

  function closeCommunityPost(){
    el("rm-community-post-modal").classList.add("hidden");
    el("rm-community-post-modal").setAttribute("aria-hidden","true");
  }

  function openCommunityPost(){
    const select=el("rm-community-space-select");
    select.replaceChildren();
    communitySpaces.filter((s)=>s.membership_status==="active").forEach((space)=>{
      const option=document.createElement("option");
      option.value=space.space_id;
      option.textContent=space.name+" · "+title(space.space_type);
      select.append(option);
    });
    el("rm-community-post-modal").classList.remove("hidden");
    el("rm-community-post-modal").setAttribute("aria-hidden","false");
    showStatus(el("rm-community-post-status"),"");
  }

  async function publishCommunityPost(event){
    event.preventDefault();
    if(!currentMember)return;
    const body=el("rm-community-post-body").value.trim();
    if(!body)return;
    const {data:{user}}=await client.auth.getUser();
    const status=el("rm-community-post-status");
    showStatus(status,"Publishing...");

    const {error}=await client.from("community_posts").insert({
      space_id:el("rm-community-space-select").value,
      author_user_id:user.id,
      author_contact_id:currentMember.contact_id,
      post_type:el("rm-community-post-type").value,
      title:el("rm-community-post-heading").value.trim()||null,
      body,
      status:"published"
    });

    if(error){showStatus(status,error.message,"error");return;}
    event.currentTarget.reset();
    showStatus(status,"Post published.","success");
    await loadDashboard();
    window.setTimeout(closeCommunityPost,450);
  }

  async function reactToPost(postId){
    const {data:{user}}=await client.auth.getUser();
    const {error}=await client.from("community_reactions").upsert({
      post_id:postId,user_id:user.id,reaction:"encourage"
    },{onConflict:"post_id,user_id,reaction"});
    if(error){window.alert("Could not add reaction: "+error.message);return;}
    await loadDashboard();
  }

  function closeCommunityThread(){
    activeCommunityPost=null;
    el("rm-community-thread-modal").classList.add("hidden");
    el("rm-community-thread-modal").setAttribute("aria-hidden","true");
    el("rm-community-comment-body").value="";
  }

  async function openCommunityThread(row){
    activeCommunityPost=row;
    el("rm-community-thread-title").textContent=row.title||row.space_name;
    const post=el("rm-community-thread-post");
    post.replaceChildren();
    const card=document.createElement("div");
    card.className="rm126-post";
    const author=document.createElement("strong");author.textContent=row.author_name;
    const p=document.createElement("p");p.textContent=row.body;
    const small=document.createElement("small");small.textContent=formatDate(row.created_at,true)+" · "+row.space_name;
    card.append(author,p,small);post.append(card);

    el("rm-community-comments").innerHTML='<div class="rm112-empty">Loading comments...</div>';
    el("rm-community-thread-modal").classList.remove("hidden");
    el("rm-community-thread-modal").setAttribute("aria-hidden","false");

    const {data,error}=await client.from("community_comments")
      .select("id,author_user_id,author_contact_id,body,created_at")
      .eq("post_id",row.post_id).eq("status","published").order("created_at");
    if(error){el("rm-community-comments").innerHTML='<div class="rm112-empty">Comments could not be loaded.</div>';return;}

    const contacts=[...new Set((data||[]).map((c)=>c.author_contact_id).filter(Boolean))];
    const authorMap=new Map();
    if(contacts.length){
      const {data:people}=await client.from("contacts").select("id,first_name,last_name").in("id",contacts);
      for(const person of people||[])authorMap.set(person.id,[person.first_name,person.last_name].filter(Boolean).join(" "));
    }

    const list=el("rm-community-comments");
    list.replaceChildren();
    if(!(data||[]).length){list.innerHTML='<div class="rm112-empty">No comments yet.</div>';return;}

    for(const comment of data||[]){
      const item=document.createElement("div");
      item.className="rm126-comment";
      const strong=document.createElement("strong");
      strong.textContent=authorMap.get(comment.author_contact_id)||"ReVitalized Team";
      const p2=document.createElement("p");p2.textContent=comment.body;
      const time=document.createElement("small");time.textContent=formatDate(comment.created_at,true);
      item.append(strong,p2,time);list.append(item);
    }
  }

  async function addCommunityComment(event){
    event.preventDefault();
    if(!activeCommunityPost||!currentMember)return;
    const body=el("rm-community-comment-body").value.trim();
    if(!body)return;
    const {data:{user}}=await client.auth.getUser();
    const status=el("rm-community-comment-status");
    showStatus(status,"Posting...");
    const {error}=await client.from("community_comments").insert({
      post_id:activeCommunityPost.post_id,
      author_user_id:user.id,
      author_contact_id:currentMember.contact_id,
      body,status:"published"
    });
    if(error){showStatus(status,error.message,"error");return;}
    el("rm-community-comment-body").value="";
    showStatus(status,"Comment added.","success");
    const row=activeCommunityPost;
    await loadDashboard();
    await openCommunityThread(row);
  }


  let activeConversationId = null;
  let pendingMessageRequestId = null;
  let pendingMessageAttachmentRequestId = null;
  let pendingMessageBody = null;



  function renderChallenges(rows){
    const list=el("rm-challenges");
    list.replaceChildren();
    const points=rows.reduce((sum,row)=>sum+Number(row.points_earned||0),0);
    el("rm-challenge-points").textContent=points+" points";

    if(!rows.length){
      list.innerHTML='<div class="rm112-empty">No ReVitalized challenge is active for you or your household right now.</div>';
      return;
    }

    rows.forEach((row)=>{
      const card=document.createElement("div");
      card.className="rm124-challenge";
      const top=document.createElement("div");
      top.className="rm124-challenge-top";
      const heading=document.createElement("strong");
      heading.textContent=row.title;
      const chip=document.createElement("span");
      chip.className="rm112-chip";
      chip.textContent=Number(row.completion_percent||0)+"%";
      top.append(heading,chip);
      card.append(top);

      if(row.description){
        const p=document.createElement("p");
        p.textContent=row.description;
        card.append(p);
      }

      const progress=document.createElement("div");
      progress.className="rm124-challenge-progress";
      const bar=document.createElement("i");
      bar.style.width=Math.max(0,Math.min(100,Number(row.completion_percent||0)))+"%";
      progress.append(bar);
      card.append(progress);

      const meta=document.createElement("small");
      meta.textContent=[
        title(row.scope),
        row.target_value!==null?String(row.current_value||0)+" / "+row.target_value+(row.unit?" "+row.unit:""):"",
        row.points_earned+" points",
        "Ends "+formatDate(row.ends_on)
      ].filter(Boolean).join(" · ");
      card.append(meta);
      list.append(card);
    });
  }

  function healthModeCopy(row){
    if(row.connection_mode==="mobile_bridge"){
      return row.provider_key==="apple_health"
        ?"Connects through the native ReVitalized iPhone app and Apple Health."
        :"Connects through the native ReVitalized Android app and Health Connect.";
    }
    if(row.connection_mode==="oauth"){
      return "Direct provider connection is prepared for the upcoming OAuth integration phase.";
    }
    if(row.connection_mode==="file_import"){
      return "Manual health-data import support is prepared for a later release.";
    }
    return "Health-data connection support is being prepared.";
  }

  function sparklinePoints(values,width=180,height=54){
    if(!values.length)return "";
    const min=Math.min(...values);
    const max=Math.max(...values);
    const range=max-min;
    return values.map((value,index)=>{
      const x=values.length===1?width/2:(index/(values.length-1))*width;
      const y=range===0?height/2:height-((value-min)/range)*height;
      return x.toFixed(1)+","+y.toFixed(1);
    }).join(" ");
  }

  function renderHealthTrends(cards){
    const section=el("rm-health-trends");
    const target=el("rm-health-trends-grid");
    const count=el("rm-health-trends-count");
    if(!section||!target||!count)return;

    target.replaceChildren();

    if(!healthTrendsVNextEnabled){
      section.classList.add("hidden");
      count.textContent="0 Trends";
      return;
    }

    const rows=Array.isArray(cards)?cards:[];
    section.classList.remove("hidden");
    count.textContent=rows.length+" Trend"+(rows.length===1?"":"s");

    if(!rows.length){
      target.innerHTML='<div class="rm112-empty">More approved health data is needed before trend charts can appear.</div>';
      return;
    }

    rows.forEach((row)=>{
      const card=document.createElement("div");
      card.className="rm202-health-trend";

      const top=document.createElement("div");
      const label=document.createElement("strong");
      label.textContent=row.metric_label||title(row.metric_key);
      const value=document.createElement("span");
      value.textContent=(row.current_value===null||row.current_value===undefined)
        ?"—"
        :String(row.current_value)+(row.unit?" "+row.unit:"");
      top.append(label,value);

      const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
      svg.setAttribute("viewBox","0 0 180 54");
      svg.setAttribute("role","img");
      svg.setAttribute("aria-label",(row.metric_label||row.metric_key)+" 30-day trend");
      const line=document.createElementNS("http://www.w3.org/2000/svg","polyline");
      line.setAttribute("points",sparklinePoints(row.trend_values||[]));
      line.setAttribute("class","rm202-health-sparkline");
      line.setAttribute("fill","none");
      line.setAttribute("vector-effect","non-scaling-stroke");
      svg.append(line);

      const meta=document.createElement("small");
      const change=row.absolute_change===null||row.absolute_change===undefined
        ?"30-day comparison unavailable"
        :"30-day change "+(Number(row.absolute_change)>0?"+":"")+row.absolute_change+(row.unit?" "+row.unit:"");
      meta.textContent=[
        change,
        row.current_recorded_at?"Latest "+formatDate(row.current_recorded_at,true):null
      ].filter(Boolean).join(" · ");

      card.append(top,svg,meta);
      target.append(card);
    });
  }

  async function loadHealthTrendsVNext(loadSequence,biometricsEnabled){
    if(!biometricsEnabled||!currentMember){
      healthTrendsVNextEnabled=false;
      homeHealthTrendSeries=new Map();
      renderHomeHealthOverview();
      renderHealthProgressOverview();
      renderHealthTrends([]);
      return;
    }

    const flagResult=await client
      .from("app_runtime_config")
      .select("config_value")
      .eq("config_key","feature_member_health_trends_vnext")
      .eq("active",true)
      .maybeSingle();

    if(loadSequence!==dashboardLoadSequence)return;
    healthTrendsVNextEnabled=Boolean(!flagResult.error&&flagResult.data?.config_value===true);
    if(!healthTrendsVNextEnabled){
      homeHealthTrendSeries=new Map();
      renderHomeHealthOverview();
      renderHealthProgressOverview();
      renderHealthTrends([]);
      return;
    }

    const cardsResult=await client
      .from("my_health_dashboard_cards_30d")
      .select("metric_key,metric_label,unit,current_value,current_recorded_at,absolute_change")
      .order("current_recorded_at",{ascending:false})
      .limit(4);

    if(loadSequence!==dashboardLoadSequence)return;
    if(cardsResult.error){
      console.warn("Health Trends vNext optional read unavailable:","my_health_dashboard_cards_30d",cardsResult.error.message);
      homeHealthTrendSeries=new Map();
      renderHomeHealthOverview();
      renderHealthProgressOverview();
      renderHealthTrends([]);
      return;
    }

    const cards=cardsResult.data||[];
    const withTrends=await Promise.all(cards.map(async(row)=>{
      const {data,error}=await client.rpc("get_my_health_metric_trend",{
        p_contact_id:currentMember.contact_id,
        p_metric_key:row.metric_key,
        p_days:30
      });
      return {
        ...row,
        trend_values:error?[]:(data||[])
          .map((point)=>measuredNumber(point.value_numeric))
          .filter((value)=>value!==null)
      };
    }));

    if(loadSequence!==dashboardLoadSequence)return;
    homeHealthTrendSeries=new Map(withTrends.map((row)=>[
      String(row.metric_key||"").toLowerCase(),
      Array.isArray(row.trend_values)?row.trend_values.filter(Number.isFinite):[]
    ]));
    renderHomeHealthOverview();
    renderHealthProgressOverview();
    renderHealthTrends(withTrends);
  }

  function renderHealthConnections(rows,permissions=[],snapshot=[]){
    healthPermissionRows=permissions;
    const list=el("rm-health-connections");
    list.replaceChildren();
    const connected=rows.filter((row)=>row.status==="connected").length;
    el("rm-health-connection-count").textContent=connected+" Connected";

    if(!rows.length){
      const empty=document.createElement("div");
      empty.className="rm214-connection-empty";
      const titleEl=document.createElement("strong");
      titleEl.textContent="No health provider connected yet";
      const copy=document.createElement("span");
      copy.textContent="When Apple Health, Android Health Connect or another approved source is connected, supported measurements will appear here automatically.";
      empty.append(titleEl,copy);
      list.append(empty);
    }

    rows.forEach((row)=>{
      const item=document.createElement("div");
      item.className="rm192-health-provider";

      const top=document.createElement("div");
      top.className="rm192-health-provider-top";
      const copy=document.createElement("div");
      const heading=document.createElement("strong");
      heading.textContent=row.provider_name;
      const meta=document.createElement("span");
      meta.className="meta";
      meta.textContent=healthModeCopy(row);
      copy.append(heading,meta);

      const state=document.createElement("span");
      state.className="status "+(row.status==="connected"?"connected":row.last_error?"attention":"");
      state.textContent=title(row.status==="not_connected"?"not connected":row.status);
      top.append(copy,state);
      item.append(top);

      const stats=document.createElement("div");
      stats.className="rm192-health-provider-stats";
      const supported=Array.isArray(row.supported_metrics)?row.supported_metrics.length:0;
      const a=document.createElement("span");a.textContent=supported+" Supported Metrics";
      const b=document.createElement("span");b.textContent=Number(row.allowed_metric_count||0)+" Approved";
      stats.append(a,b);item.append(stats);

      if(row.last_successful_sync_at){
        const synced=document.createElement("span");
        synced.className="meta";
        synced.textContent="Last synced "+formatDate(row.last_successful_sync_at,true);
        item.append(synced);
      }
      if(row.last_error){
        const err=document.createElement("span");
        err.className="meta";
        err.textContent="Connection needs attention: "+row.last_error;
        item.append(err);
      }

      const actions=document.createElement("div");
      actions.className="rm192-health-provider-actions";
      const perms=document.createElement("button");
      perms.type="button";
      perms.textContent="Data Preferences";
      perms.addEventListener("click",()=>openHealthPermissions(row));
      actions.append(perms);

      const connect=document.createElement("button");
      connect.type="button";
      connect.className="secondary";
      if(row.status==="connected"){
        connect.textContent="Connected";
        connect.disabled=true;
      }else if(row.connection_mode==="mobile_bridge"){
        connect.textContent="Mobile App Required";
        connect.disabled=true;
      }else if(row.connection_mode==="oauth"){
        connect.textContent="Provider Connect Coming Soon";
        connect.disabled=true;
      }else{
        connect.textContent="Import Coming Soon";
        connect.disabled=true;
      }
      actions.append(connect);
      item.append(actions);
      list.append(item);
    });

    renderHealthSnapshot(snapshot);
  }

  function measuredNumber(value){
    if(value===null||value===undefined)return null;
    if(typeof value==="string"&&value.trim()==="")return null;
    const numeric=Number(value);
    return Number.isFinite(numeric)?numeric:null;
  }

  function homeProgressSeries(keys){
    const rows=(Array.isArray(homeRecentProgress)?homeRecentProgress:[])
      .filter((row)=>keys.includes(String(row.metric_key||"").toLowerCase()))
      .slice()
      .sort((a,b)=>new Date(a.recorded_at||0)-new Date(b.recorded_at||0));
    return rows
      .map((row)=>measuredNumber(row.value_numeric))
      .filter((value)=>value!==null);
  }

  function renderMeasuredMiniChart(values,label){
    const wrap=document.createElement("div");
    wrap.className="rm212-mini-chart";
    const series=Array.isArray(values)?values.filter(Number.isFinite):[];
    if(series.length<2){
      wrap.classList.add("empty");
      const note=document.createElement("span");
      note.textContent="Trend appears after more data";
      wrap.append(note);
      return wrap;
    }

    const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
    svg.setAttribute("viewBox","0 0 180 46");
    svg.setAttribute("role","img");
    svg.setAttribute("aria-label",label+" measured trend");
    const line=document.createElementNS("http://www.w3.org/2000/svg","polyline");
    line.setAttribute("points",sparklinePoints(series,180,46));
    line.setAttribute("class","rm212-measured-sparkline");
    line.setAttribute("fill","none");
    line.setAttribute("vector-effect","non-scaling-stroke");
    svg.append(line);
    wrap.append(svg);
    return wrap;
  }

  function healthMetricRow(keys){
    const snapshot=(Array.isArray(homeHealthSnapshot)?homeHealthSnapshot:[])
      .find((row)=>keys.includes(String(row.metric_key||"").toLowerCase()));
    if(snapshot)return snapshot;

    const progress=(Array.isArray(homeRecentProgress)?homeRecentProgress:[])
      .filter((row)=>keys.includes(String(row.metric_key||"").toLowerCase()))
      .slice()
      .sort((a,b)=>new Date(b.recorded_at||0)-new Date(a.recorded_at||0))[0];
    return progress||null;
  }

  function healthMetricSeries(keys){
    let best=[];
    for(const key of keys){
      const wearable=homeHealthTrendSeries.get(key);
      if(Array.isArray(wearable)&&wearable.length>best.length)best=wearable;
    }
    if(best.length>=2)return best;
    return homeProgressSeries(keys);
  }

  function formatTrackedMetric(row){
    if(!row)return "Awaiting data";
    const raw=measuredNumber(row.value_numeric);
    if(raw!==null)return String(raw)+(row.unit?" "+row.unit:"");
    if(row.value_boolean===true)return "Yes";
    if(row.value_boolean===false)return "No";
    return "Awaiting data";
  }

  function renderHealthProgressOverview(){
    if(window.RA_MEMBER_HEALTH_PROGRESS_ACTIVE)return;
    const metricTarget=el("rm-health-progress-metrics");
    const featureChart=el("rm-health-feature-chart");
    if(!metricTarget||!featureChart)return;

    const aliases={
      weight:["weight"],
      body_fat_percent:["body_fat_percent","body_fat","body_fat_percentage"],
      steps:["steps","step_count"],
      resting_heart_rate:["resting_heart_rate","resting_hr","heart_rate_resting"],
      sleep_duration:["sleep_duration","sleep","sleep_hours"],
      active_minutes:["active_minutes","exercise_minutes"],
      active_energy:["active_energy","active_calories"],
      water_intake:["water_intake","water","hydration"],
      energy_level:["energy_level","energy"],
      mood_score:["mood_score","mood"],
      heart_rate_variability:["heart_rate_variability","hrv"],
      respiratory_rate:["respiratory_rate"],
      oxygen_saturation:["oxygen_saturation","spo2"],
      vo2_max:["vo2_max","cardio_fitness"],
      blood_pressure_systolic:["blood_pressure_systolic","systolic"],
      blood_pressure_diastolic:["blood_pressure_diastolic","diastolic"],
      blood_glucose:["blood_glucose","glucose"],
      waist_circumference:["waist_circumference","waist"],
      lean_body_mass:["lean_body_mass"],
      protein_intake:["protein_intake","protein"],
      fiber_intake:["fiber_intake","fiber"],
      stress_level:["stress_level","stress"],
      brain_fog:["brain_fog"],
      digestion_score:["digestion_score","digestion"],
      cravings_level:["cravings_level","cravings"],
      pain_level:["pain_level","pain"]
    };
    const icons={
      weight:"↘",body_fat_percent:"◌",steps:"↗",resting_heart_rate:"♥",
      sleep_duration:"◔",active_minutes:"◷",active_energy:"✦",water_intake:"◌",
      energy_level:"✦",mood_score:"◇",heart_rate_variability:"⌁",respiratory_rate:"≈",
      oxygen_saturation:"○",vo2_max:"△",blood_pressure_systolic:"♥",blood_pressure_diastolic:"♥",
      blood_glucose:"◆",waist_circumference:"◫",lean_body_mass:"◇",protein_intake:"P",
      fiber_intake:"F",stress_level:"~",brain_fog:"◌",digestion_score:"◎",cravings_level:"◇",pain_level:"!"
    };
    const configured=(Array.isArray(memberHealthMetricConfig)?memberHealthMetricConfig:[])
      .filter((row)=>row.tracking_mode!=="hidden")
      .sort((a,b)=>Number(a.display_order??100)-Number(b.display_order??100));
    const fallbackMetricDefs=[
      {metric_key:"weight",label:"Weight",tracking_mode:"highlighted",display_order:10},
      {metric_key:"steps",label:"Steps",tracking_mode:"available",display_order:20},
      {metric_key:"resting_heart_rate",label:"Resting Heart Rate",tracking_mode:"available",display_order:30},
      {metric_key:"sleep_duration",label:"Sleep Duration",tracking_mode:"highlighted",display_order:40},
      {metric_key:"water_intake",label:"Water / Hydration",tracking_mode:"highlighted",display_order:70},
      {metric_key:"energy_level",label:"Energy",tracking_mode:"highlighted",display_order:80},
      {metric_key:"mood_score",label:"Mood",tracking_mode:"available",display_order:90}
    ];
    const metricDefs=(memberHealthMetricConfigLoaded?configured:fallbackMetricDefs).map((row)=>({
      ...row,
      keys:aliases[row.metric_key]||[row.metric_key],
      icon:icons[row.metric_key]||"•"
    }));

    const featureDef=metricDefs.find((row)=>row.metric_key==="weight")
      ||metricDefs.find((row)=>row.tracking_mode==="highlighted")
      ||metricDefs[0]
      ||null;

    metricTarget.replaceChildren();

    if(!featureDef){
      el("rm-health-feature-label").textContent="Health Metrics";
      el("rm-health-feature-value").textContent="No metrics selected";
      el("rm-health-feature-meta").textContent="Configuration ready";
      el("rm-health-feature-period").textContent="No active metrics";
      featureChart.replaceChildren();
      const empty=document.createElement("div");
      empty.className="rm214-chart-empty";
      empty.textContent="Your ReVitalized team has not enabled any Health & Progress metrics for this account.";
      featureChart.append(empty);
      return;
    }

    metricDefs.filter((def)=>def.metric_key!==featureDef.metric_key).forEach((def)=>{
      const row=healthMetricRow(def.keys);
      const series=healthMetricSeries(def.keys);
      const card=document.createElement("div");
      card.className="rm214-metric-card"+(row?" has-data":" awaiting");

      const top=document.createElement("div");
      const label=document.createElement("span");label.textContent=def.label;
      const icon=document.createElement("b");icon.textContent=def.icon;
      top.append(label,icon);

      const value=document.createElement("strong");
      value.textContent=formatTrackedMetric(row);

      const chart=renderMeasuredMiniChart(series,def.label);
      chart.classList.add("rm214-card-chart");

      const meta=document.createElement("small");
      meta.textContent=row
        ?([row.provider_name,row.observed_at?formatDate(row.observed_at,true):row.recorded_at?formatDate(row.recorded_at,true):null].filter(Boolean).join(" · ")||"Latest recorded value")
        :"No recorded value yet.";

      card.append(top,value,chart,meta);
      metricTarget.append(card);
    });

    const featureRow=healthMetricRow(featureDef.keys);
    const featureSeries=healthMetricSeries(featureDef.keys);

    const featureValue=measuredNumber(featureRow?.value_numeric);
    const validWeightReadings=Math.max(featureSeries.length,featureValue!==null?1:0);

    el("rm-health-feature-label").textContent=(featureDef.label||title(featureDef.metric_key))+" Trend";
    el("rm-health-feature-value").textContent=formatTrackedMetric(featureRow);
    el("rm-health-feature-meta").textContent=validWeightReadings>=2
      ?validWeightReadings+" measured readings"
      :(validWeightReadings===1?"1 measured reading":"Building baseline");
    el("rm-health-feature-period").textContent=validWeightReadings>=2?"Measured history":"Recent history";

    featureChart.replaceChildren();
    if(featureSeries.length<2){
      const empty=document.createElement("div");
      empty.className="rm214-chart-empty";
      empty.textContent=validWeightReadings===1
        ?"Add another valid "+(featureDef.label||title(featureDef.metric_key))+" reading to begin the trend."
        :"Your measured "+(featureDef.label||title(featureDef.metric_key))+" trend will appear here after at least two valid readings.";
      featureChart.append(empty);
    }else{
      const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
      svg.setAttribute("viewBox","0 0 640 190");
      svg.setAttribute("role","img");
      svg.setAttribute("aria-label",(featureDef.label||title(featureDef.metric_key))+" measured trend");
      const grid=document.createElementNS("http://www.w3.org/2000/svg","path");
      grid.setAttribute("d","M0 38 H640 M0 76 H640 M0 114 H640 M0 152 H640");
      grid.setAttribute("class","rm214-chart-grid");
      const line=document.createElementNS("http://www.w3.org/2000/svg","polyline");
      line.setAttribute("points",sparklinePoints(featureSeries,640,170));
      line.setAttribute("class","rm214-chart-line");
      line.setAttribute("fill","none");
      line.setAttribute("vector-effect","non-scaling-stroke");
      svg.append(grid,line);
      featureChart.append(svg);
    }
  }

  function renderHomeHealthOverview(){
    const target=el("rm-home-health-metrics");
    if(!target)return;
    target.replaceChildren();

    const snapshot=Array.isArray(homeHealthSnapshot)?homeHealthSnapshot:[];
    const progress=Array.isArray(homeRecentProgress)?homeRecentProgress:[];

    const preferred=[
      {keys:["weight"],label:"Weight",icon:"↘"},
      {keys:["steps","step_count"],label:"Steps",icon:"↗"},
      {keys:["sleep","sleep_duration","sleep_hours"],label:"Sleep",icon:"◔"},
      {keys:["water","water_intake","hydration"],label:"Water",icon:"◌"}
    ];

    const findSnapshot=(keys)=>snapshot.find((row)=>keys.includes(String(row.metric_key||"").toLowerCase()));
    const findProgress=(keys)=>progress.find((row)=>keys.includes(String(row.metric_key||"").toLowerCase()));

    preferred.forEach((item)=>{
      const row=findSnapshot(item.keys)||findProgress(item.keys)||null;
      const card=document.createElement("div");
      card.className="rm212-health-metric"+(row?" has-data":" awaiting");

      const top=document.createElement("div");
      const label=document.createElement("span");label.textContent=item.label;
      const icon=document.createElement("b");icon.textContent=item.icon;
      top.append(label,icon);

      const value=document.createElement("strong");
      if(row){
        const raw=row.value_numeric!==null&&row.value_numeric!==undefined
          ?row.value_numeric
          :(row.value_boolean===true?"Yes":row.value_boolean===false?"No":"—");
        value.textContent=String(raw)+(row.unit?" "+row.unit:"");
      }else{
        value.textContent="Awaiting data";
      }

      let trend=[];
      for(const key of item.keys){
        const healthTrend=homeHealthTrendSeries.get(key);
        if(Array.isArray(healthTrend)&&healthTrend.length>trend.length)trend=healthTrend;
      }
      if(trend.length<2)trend=homeProgressSeries(item.keys);
      const spark=renderMeasuredMiniChart(trend,item.label);

      const meta=document.createElement("small");
      meta.textContent=row
        ?([row.provider_name,row.observed_at?formatDate(row.observed_at,true):row.recorded_at?formatDate(row.recorded_at,true):null].filter(Boolean).join(" · ")||"Latest recorded value")
        :"Will update automatically when data is available.";

      card.append(top,value,spark,meta);
      target.append(card);
    });

    const hasLiveData=snapshot.length>0||progress.length>0;
    el("rm-home-health-score").textContent="—";
    el("rm-home-health-status").textContent=hasLiveData?"Live health data available":"Building your baseline";
    el("rm-home-health-source").textContent=hasLiveData
      ?"Your approved measurements are updating this dashboard. A composite vitality score will appear only after a scoring model is defined."
      :"Connect health data and log progress to begin. No vitality score is calculated yet.";
    el("rm-home-health-ring").classList.toggle("live-data",hasLiveData);
  }

  function renderHealthSnapshot(rows){
    homeHealthSnapshot=Array.isArray(rows)?rows:[];
    renderHomeHealthOverview();
    renderHealthProgressOverview();
    const target=el("rm-health-data-snapshot");
    target.replaceChildren();
    el("rm-health-data-count").textContent=rows.length+" Metric"+(rows.length===1?"":"s");
    if(!rows.length){
      target.innerHTML='<div class="rm112-empty">No synchronized wearable or device data yet. Once a native health connection is active, approved metrics will populate here automatically.</div>';
      return;
    }

    rows.slice(0,12).forEach(row=>{
      const card=document.createElement("div");
      card.className="rm192-health-data-card";
      const label=document.createElement("span");label.textContent=row.label||title(row.metric_key);
      const value=document.createElement("strong");
      const raw=row.value_numeric!==null&&row.value_numeric!==undefined
        ?row.value_numeric
        :(row.value_boolean===true?"Yes":row.value_boolean===false?"No":"—");
      value.textContent=String(raw)+(row.unit?" "+row.unit:"");
      const meta=document.createElement("small");
      meta.textContent=[row.provider_name,row.observed_at?formatDate(row.observed_at,true):null].filter(Boolean).join(" · ");
      card.append(label,value,meta);target.append(card);
    });
  }

  function openHealthPermissions(provider){
    activeHealthProvider=provider;
    el("rm-health-permissions-title").textContent=provider.provider_name+" Data Preferences";
    el("rm-health-permissions-copy").textContent="Choose the health metrics you are comfortable allowing ReVitalized to receive when this provider is connected. You can change these preferences later.";
    showStatus(el("rm-health-permissions-status"),"");

    const target=el("rm-health-permission-list");
    target.replaceChildren();
    const rows=healthPermissionRows.filter(r=>r.provider_key===provider.provider_key);
    rows.forEach(row=>{
      const label=document.createElement("label");
      label.className="rm192-health-permission";
      const check=document.createElement("input");
      check.type="checkbox";
      check.checked=Boolean(row.allowed);
      check.value=row.metric_key;
      const copy=document.createElement("div");
      const h=document.createElement("strong");h.textContent=row.label;
      const detail=document.createElement("span");
      detail.textContent=[title(row.category),row.unit,row.coaching_use].filter(Boolean).join(" · ");
      copy.append(h,detail);
      label.append(check,copy);target.append(label);
    });

    el("rm-health-permissions-modal").classList.remove("hidden");
    el("rm-health-permissions-modal").setAttribute("aria-hidden","false");
  }

  function closeHealthPermissions(){
    activeHealthProvider=null;
    el("rm-health-permissions-modal").classList.add("hidden");
    el("rm-health-permissions-modal").setAttribute("aria-hidden","true");
    showStatus(el("rm-health-permissions-status"),"");
  }

  async function saveHealthPermissions(event){
    event.preventDefault();
    if(!activeHealthProvider)return;
    const status=el("rm-health-permissions-status");
    const allowed=[...el("rm-health-permission-list").querySelectorAll('input[type="checkbox"]:checked')].map(x=>x.value);
    showStatus(status,"Saving health data preferences...");
    const {error}=await client.rpc("set_my_health_metric_consents",{
      p_provider_key:activeHealthProvider.provider_key,
      p_allowed_metric_keys:allowed
    });
    if(error){showStatus(status,error.message,"error");return;}
    showStatus(status,"Health data preferences saved.","success");
    await loadDashboard();
    window.setTimeout(closeHealthPermissions,500);
  }

  function updateQuietHoursUi(){
    const enabled=el("pref-quiet-enabled").checked;
    const fields=el("rm-quiet-hours-fields");
    fields.classList.toggle("disabled",!enabled);
    fields.querySelectorAll("input").forEach((input)=>{input.disabled=!enabled;});
  }

  function renderNotificationPreferences(row){
    const values=row||{};
    el("pref-in-app-messages").checked=values.in_app_messages!==false;
    el("pref-email-messages").checked=Boolean(values.email_messages);
    el("pref-sms-messages").checked=Boolean(values.sms_messages);
    el("pref-email-coaching").checked=values.email_coaching_reminders!==false;
    el("pref-sms-coaching").checked=Boolean(values.sms_coaching_reminders);
    el("pref-email-program").checked=values.email_program_updates!==false;
    el("pref-sms-program").checked=Boolean(values.sms_program_updates);
    el("pref-email-billing").checked=values.email_billing_alerts!==false;
    el("pref-sms-billing").checked=Boolean(values.sms_billing_alerts);
    el("pref-quiet-enabled").checked=Boolean(values.quiet_hours_enabled);
    el("pref-quiet-start").value=values.quiet_hours_start?String(values.quiet_hours_start).slice(0,5):"21:00";
    el("pref-quiet-end").value=values.quiet_hours_end?String(values.quiet_hours_end).slice(0,5):"07:00";
    const browserTz=Intl.DateTimeFormat().resolvedOptions().timeZone||"";
    el("pref-time-zone").value=values.time_zone||browserTz;
    updateQuietHoursUi();
  }

  async function saveNotificationPreferences(event){
    event.preventDefault();
    const status=el("rm-notification-status");
    const quietEnabled=el("pref-quiet-enabled").checked;
    const quietStart=el("pref-quiet-start").value;
    const quietEnd=el("pref-quiet-end").value;
    const browserTz=Intl.DateTimeFormat().resolvedOptions().timeZone||"";
    const timeZone=el("pref-time-zone").value.trim()||browserTz;

    if(quietEnabled&&(!quietStart||!quietEnd)){
      showStatus(status,"Choose both a quiet-hours start and end time.","error");
      return;
    }
    if(!timeZone){
      showStatus(status,"Add your time zone so reminders can respect local time.","error");
      return;
    }

    showStatus(status,"Saving...");
    const payload={
      in_app_messages:el("pref-in-app-messages").checked,
      email_messages:el("pref-email-messages").checked,
      sms_messages:el("pref-sms-messages").checked,
      email_coaching_reminders:el("pref-email-coaching").checked,
      sms_coaching_reminders:el("pref-sms-coaching").checked,
      email_program_updates:el("pref-email-program").checked,
      sms_program_updates:el("pref-sms-program").checked,
      email_billing_alerts:el("pref-email-billing").checked,
      sms_billing_alerts:el("pref-sms-billing").checked,
      quiet_hours_enabled:quietEnabled,
      quiet_hours_start:quietEnabled?quietStart:"",
      quiet_hours_end:quietEnabled?quietEnd:"",
      time_zone:timeZone
    };
    const {error}=await client.rpc("update_my_notification_preferences",{p_preferences:payload});
    if(error){showStatus(status,error.message,"error");return;}
    showStatus(status,"Notification preferences saved.","success");
  }

  function safeFilename(name){
    return String(name||"attachment").replace(/[^A-Za-z0-9._-]+/g,"-").replace(/-+/g,"-").replace(/^-|-$/g,"")||"attachment";
  }

  async function uploadMessageAttachment(conversationId,messageId,file,requestId=crypto.randomUUID()){
    if(!file)return null;
    if(file.size>10485760)throw new Error("Attachment must be 10 MB or smaller.");

    const allowed=new Set([
      "application/pdf","image/jpeg","image/png","image/webp",
      "audio/mpeg","audio/mp4","audio/x-m4a","audio/wav"
    ]);
    if(!allowed.has(file.type))throw new Error("That attachment type is not supported.");

    const {data:{session}}=await client.auth.getSession();
    if(!session)throw new Error("Please sign in again before uploading an attachment.");

    const body=()=> {
      const form=new FormData();
      form.set("request_id",requestId);
      form.set("conversation_id",conversationId);
      form.set("message_id",messageId);
      form.set("file",file,file.name);
      return form;
    };

    let lastError=null;
    for(let attempt=0;attempt<2;attempt++){
      try{
        const response=await fetch(window.RVA_ENV.edgeBaseUrl+"/member-message-attachment-upload",{
          method:"POST",
          headers:{
            Authorization:"Bearer "+session.access_token,
            apikey:PUBLISHABLE_KEY
          },
          body:body()
        });
        let payload={};
        try{payload=await response.json();}catch{}
        if(response.ok)return payload;
        lastError=new Error(payload.error||"Attachment could not be uploaded.");
        if(response.status<500)break;
      }catch(error){
        lastError=error;
      }
    }
    throw lastError||new Error("Attachment could not be uploaded.");
  }

  async function signedAttachmentUrl(path){
    const {data,error}=await client.storage.from("member-message-attachments").createSignedUrl(path,900);
    if(error||!data?.signedUrl)return null;
    return data.signedUrl;
  }


  function renderConversations(rows) {
    const list=el("rm-conversations");
    list.replaceChildren();
    const unread=rows.reduce((sum,row)=>sum+Number(row.unread_count||0),0);
    el("rm-message-unread").textContent=unread+" unread";

    if(!rows.length){
      list.innerHTML='<div class="rm112-empty">Your private coaching conversation will appear here when your member account and primary coach are connected.</div>';
      return;
    }

    rows.forEach((row)=>{
      const item=document.createElement("div");
      item.className="rm120-conversation";
      const top=document.createElement("div");
      top.className="rm120-row";
      const heading=document.createElement("strong");
      heading.textContent=row.title||"ReVitalized Conversation";
      top.append(heading);
      if(Number(row.unread_count||0)>0){
        const badge=document.createElement("span");
        badge.className="rm120-unread";
        badge.textContent=String(row.unread_count);
        top.append(badge);
      }
      item.append(top);
      if(row.last_message_preview){
        const p=document.createElement("p");
        p.textContent=row.last_message_preview;
        item.append(p);
      }
      const meta=document.createElement("small");
      meta.textContent=row.last_message_at?formatDate(row.last_message_at,true):"Start a conversation";
      item.append(meta);
      item.addEventListener("click",()=>openConversation(row));
      list.append(item);
    });
  }

  function notificationRouteTarget(routeKey){
    return ({
      home:".rm185-app-home-card",
      today:".rm170-today-card",
      coaching:".rm183-coaching-hub-card",
      messages:".rm120-message-grid",
      notifications:"#rm-notifications",
      courses:".rm185-learning-progress-card",
      family_hub:"#rm-family-hub-card",
      health:".rm123-health-card",
      progress:".rm185-progress-center",
      progress_photos:"#rm-progress-photos-card",
      settings:".rm121-settings-card",
      billing:"#rm-billing-card",
      ask_revitalized:"#rm-ask-revitalized-card",
      challenges:".rm124-challenges-card"
    })[routeKey]||null;
  }

  async function openNotificationRoute(row){
    const target=notificationRouteTarget(row.route_key);
    if(!target)return;
    if(row.status==="unread"){
      await client.rpc("update_my_notification",{p_notification_id:row.id,p_action:"read"});
    }
    document.querySelector(target)?.scrollIntoView({behavior:"smooth",block:"start"});
  }

  async function loadNotificationRoutingVNext(loadSequence){
    const flagResult=await client
      .from("app_runtime_config")
      .select("config_value")
      .eq("config_key","feature_member_notification_routing_vnext")
      .eq("active",true)
      .maybeSingle();

    if(loadSequence!==dashboardLoadSequence)return;
    notificationRoutingVNextEnabled=Boolean(!flagResult.error&&flagResult.data?.config_value===true);
    if(!notificationRoutingVNextEnabled)return;

    const result=await client
      .from("my_notification_routes")
      .select("notification_id,notification_type,title,body,status,created_at,route_key,screen_name,feature_key")
      .limit(100);

    if(loadSequence!==dashboardLoadSequence)return;
    if(result.error){
      console.warn("Notification routing vNext optional read unavailable:",result.error.message);
      return;
    }

    const rows=(result.data||[]).map((row)=>({
      ...row,
      id:row.notification_id
    }));
    renderNotifications(rows);
  }

  function renderNotifications(rows){
    const list=el("rm-notifications");
    list.replaceChildren();
    const visible=rows.filter((row)=>row.status!=="dismissed");

    if(!visible.length){
      list.innerHTML='<div class="rm112-empty">No new notifications right now.</div>';
      return;
    }

    visible.slice(0,12).forEach((row)=>{
      const item=document.createElement("div");
      item.className="rm120-notification";
      const top=document.createElement("div");
      top.className="rm120-row";
      const heading=document.createElement("strong");
      heading.textContent=row.title;
      const state=document.createElement("span");
      state.className="rm112-chip";
      state.textContent=title(row.status);
      top.append(heading,state);
      item.append(top);
      if(row.body){
        const p=document.createElement("p");
        p.textContent=row.body;
        item.append(p);
      }
      const meta=document.createElement("small");
      meta.textContent=formatDate(row.created_at,true);
      item.append(meta);

      const actions=document.createElement("div");
      actions.className="rm186-notification-actions";
      if(notificationRoutingVNextEnabled&&row.route_key&&notificationRouteTarget(row.route_key)){
        const open=document.createElement("button");
        open.type="button";
        open.textContent=row.screen_name?"Open "+row.screen_name:"Open";
        open.addEventListener("click",async(event)=>{
          event.stopPropagation();
          await openNotificationRoute(row);
        });
        actions.append(open);
      }
      if(row.status==="unread"){
        const read=document.createElement("button");read.type="button";read.textContent="Mark Read";
        read.addEventListener("click",async(event)=>{
          event.stopPropagation();
          await client.rpc("update_my_notification",{p_notification_id:row.id,p_action:"read"});
          await loadDashboard();
        });
        actions.append(read);
      }
      const dismiss=document.createElement("button");dismiss.type="button";dismiss.className="dismiss";dismiss.textContent="Dismiss";
      dismiss.addEventListener("click",async(event)=>{
        event.stopPropagation();
        await client.rpc("update_my_notification",{p_notification_id:row.id,p_action:"dismissed"});
        await loadDashboard();
      });
      actions.append(dismiss);
      item.append(actions);
    });
  }

  async function markAllNotificationsRead(){
    const button=el("rm-notifications-mark-all");
    const old=button.textContent;
    button.disabled=true;button.textContent="Updating...";
    const {error}=await client.rpc("mark_all_my_notifications_read");
    button.disabled=false;button.textContent=old;
    if(error){window.alert(error.message);return;}
    await loadDashboard();
  }

  async function openSupportConversation(){
    const button=el("rm-support-open");
    const old=button.textContent;
    button.disabled=true;
    button.textContent="Opening Support...";
    try{
      const {data,error}=await client.functions.invoke("member-support",{body:{action:"context"}});
      if(error||!data?.ok)throw error||new Error(data?.error||"Support is temporarily unavailable.");
      await openConversation({
        conversation_id:data.conversation.id,
        title:data.conversation.title||"ReVitalized Support"
      });
    }catch(error){
      window.alert(error.message||"Support is temporarily unavailable.");
    }finally{
      button.disabled=false;
      button.textContent=old;
    }
  }

  async function openConversation(row){
    activeConversationId=row.conversation_id;
    el("rm-message-title").textContent=row.title||"ReVitalized Conversation";
    el("rm-message-thread").innerHTML='<div class="rm112-empty">Loading messages...</div>';
    el("rm-message-modal").classList.remove("hidden");
    el("rm-message-modal").setAttribute("aria-hidden","false");

    const {data:{user}}=await client.auth.getUser();
    const {data,error}=await client.from("member_messages")
      .select("id,sender_user_id,body,message_type,created_at")
      .eq("conversation_id",row.conversation_id)
      .is("deleted_at",null)
      .order("created_at");

    if(error){
      el("rm-message-thread").innerHTML='<div class="rm112-empty">Messages could not be loaded.</div>';
      return;
    }

    const thread=el("rm-message-thread");
    thread.replaceChildren();

    const messageIds=(data||[]).map((m)=>m.id);
    const attachmentMap=new Map();
    if(messageIds.length){
      const {data:attachments}=await client.from("my_message_attachments").select("*").in("message_id",messageIds);
      for(const attachment of attachments||[]){
        if(!attachmentMap.has(attachment.message_id))attachmentMap.set(attachment.message_id,[]);
        attachmentMap.get(attachment.message_id).push(attachment);
      }
    }

    for(const message of (data||[])){
      const bubble=document.createElement("div");
      bubble.className="rm120-bubble"+(message.sender_user_id===user?.id?" mine":"");
      const p=document.createElement("p");
      p.textContent=message.body;
      const time=document.createElement("small");
      time.textContent=formatDate(message.created_at,true);
      bubble.append(p,time);

      const attachments=attachmentMap.get(message.id)||[];
      if(attachments.length){
        const files=document.createElement("div");
        files.className="rm120-attachments";
        for(const attachment of attachments){
          const href=await signedAttachmentUrl(attachment.storage_path);
          if(!href)continue;
          const link=document.createElement("a");
          link.className="rm120-attachment";
          link.href=href;
          link.target="_blank";
          link.rel="noopener noreferrer";
          link.textContent=attachment.original_filename||"Attachment";
          files.append(link);
        }
        bubble.append(files);
      }

      thread.append(bubble);
    }
    thread.scrollTop=thread.scrollHeight;

    await client.from("member_conversation_participants")
      .update({last_read_at:new Date().toISOString()})
      .eq("conversation_id",row.conversation_id)
      .eq("user_id",user?.id);
  }

  function closeConversation(){
    activeConversationId=null;
    pendingMessageRequestId=null;
    pendingMessageAttachmentRequestId=null;
    pendingMessageBody=null;
    el("rm-message-modal").classList.add("hidden");
    el("rm-message-modal").setAttribute("aria-hidden","true");
    el("rm-message-body").value="";
    el("rm-message-file").value="";
  }


  let currentCourses = [];
  let currentCourseLessons = [];

  function renderCourses(rows) {
    currentCourses = rows;
    const list = el("rm-courses");
    list.replaceChildren();
    el("rm-course-count").textContent = rows.length + (rows.length === 1 ? " course" : " courses");

    if (!rows.length) {
      list.innerHTML = '<div class="rm112-empty">Your ReVitalized courses will appear here when they are published and included with your program or assigned by your coach.</div>';
      return;
    }

    rows.forEach((row) => {
      const card = document.createElement("div");
      card.className = "rm119-course-card";

      const top = document.createElement("div");
      top.className = "rm119-course-top";
      const heading = document.createElement("strong");
      heading.textContent = row.title;
      const progress = document.createElement("span");
      progress.className = "rm112-chip";
      progress.textContent = Number(row.progress_percent || 0) + "%";
      top.append(heading, progress);
      card.append(top);

      if (row.description) {
        const p = document.createElement("p");
        p.textContent = row.description;
        card.append(p);
      }

      const mini = document.createElement("div");
      mini.className = "rm119-mini-progress";
      const bar = document.createElement("i");
      bar.style.width = Math.max(0,Math.min(100,Number(row.progress_percent || 0))) + "%";
      mini.append(bar);
      card.append(mini);

      const meta = document.createElement("small");
      meta.textContent = [
        title(row.status),
        row.estimated_minutes ? row.estimated_minutes + " estimated minutes" : ""
      ].filter(Boolean).join(" · ");
      card.append(meta);

      const actions = document.createElement("div");
      actions.className = "rm119-course-actions";
      const open = document.createElement("button");
      open.type = "button";
      open.className = "primary";
      open.textContent = row.progress_percent > 0 ? "Continue Course" : "Start Course";
      open.addEventListener("click", () => openCourse(row));
      actions.append(open);
      card.append(actions);
      list.append(card);
    });
  }

  function renderResources(rows) {
    const list = el("rm-resources");
    list.replaceChildren();

    if (!rows.length) {
      list.innerHTML = '<div class="rm112-empty">Approved guides, worksheets and resources included with your program will appear here.</div>';
      return;
    }

    rows.forEach((row) => {
      const card = document.createElement("div");
      card.className = "rm119-resource-card";

      const top = document.createElement("div");
      top.className = "rm119-resource-top";
      const heading = document.createElement("strong");
      heading.textContent = row.title;
      const kind = document.createElement("span");
      kind.className = "rm112-chip";
      kind.textContent = title(row.resource_type);
      top.append(heading, kind);
      card.append(top);

      if (row.description) {
        const p = document.createElement("p");
        p.textContent = row.description;
        card.append(p);
      }

      const meta = document.createElement("small");
      meta.textContent = [row.category || "", row.assignment_note || ""].filter(Boolean).join(" · ");
      card.append(meta);

      const actions = document.createElement("div");
      actions.className = "rm119-resource-actions";
      const link = document.createElement("a");
      link.href = row.resource_url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Open Resource";
      actions.append(link);
      card.append(actions);
      list.append(card);
    });
  }

  let courseOpenSequence = 0;
  let stopLessonPlayback;
  let pendingLessonWrite = Promise.resolve();
  let activeLessonButton;

  function clearCoursePlayer(savePosition = false) {
    stopLessonPlayback?.(savePosition);
    stopLessonPlayback = null;
    activeLessonButton = null;
    const player = el("rm-course-player");
    player.replaceChildren();
    player.hidden = true;
    el("rm-course-back").hidden = true;
    el("rm-course-overview").hidden = false;
    player.closest(".rm119-dialog").classList.remove("rva-course-active");
  }

  function closeCourse(savePosition = false) {
    clearCoursePlayer(savePosition);
    courseOpenSequence++;
    el("rm-course-modal").classList.add("hidden");
    el("rm-course-modal").setAttribute("aria-hidden", "true");
  }

  async function openCourseLesson(course, row, button) {
    const courseSequence = ++courseOpenSequence;
    const identitySequence = dashboardLoadSequence;
    const userId = currentMember?.user_id;
    if (!userId) return;
    const currentIdentity = () => identitySequence === dashboardLoadSequence && currentMember?.user_id === userId;
    const current = () => currentIdentity() && courseSequence === courseOpenSequence;
    activeLessonButton = button;
    const player = el("rm-course-player");
    const back = el("rm-course-back");
    player.textContent = "Loading lesson…";
    player.hidden = false;
    player.closest(".rm119-dialog").classList.add("rva-course-active");
    el("rm-course-overview").hidden = true;
    back.hidden = false;
    back.focus();

    const scope = { user_id: userId, enrollment_id: row.enrollment_id, lesson_id: row.lesson_id };
    await pendingLessonWrite;
    if (!current()) return;
    const [content, resources, state] = await Promise.all([
      client.from("learning_lessons").select("content_html,metadata").eq("id", row.lesson_id).maybeSingle(),
      client.from("learning_lesson_resources").select("title,resource_url").eq("lesson_id", row.lesson_id).order("sort_order"),
      client.from("member_lesson_workspace").select("notes,answers,playback_seconds")
        .eq("user_id", userId).eq("enrollment_id", row.enrollment_id).eq("lesson_id", row.lesson_id).maybeSingle()
    ]);
    if (!current()) return;
    if (content.error || !content.data || resources.error) {
      player.textContent = "Lesson content could not be loaded.";
      return;
    }

    const metadata = content.data.metadata || {};
    const questions = Array.isArray(metadata.questions) ? metadata.questions.filter(question =>
      typeof question?.id === "string" && question.id && typeof question.prompt === "string" && question.prompt) : [];
    const written = document.createElement("template");
    written.innerHTML = (content.data.content_html || "").replace(/<\/(?:p|div|li|h[1-6])>|<br\s*\/?>/gi, "$&\n");
    written.content.querySelectorAll("script,style").forEach(node => node.remove());
    async function save(values) {
      if (!currentIdentity()) throw new Error("Member session changed");
      const { error } = await client.from("member_lesson_workspace").upsert(
        { ...scope, ...values }, { onConflict: "user_id,enrollment_id,lesson_id" }
      );
      if (error) throw error;
    }

    function queueSave(values) {
      const write = pendingLessonWrite.then(() => save(values));
      pendingLessonWrite = write.catch(() => {});
      return write;
    }

    if (row.progress_status === "not_started") {
      if (await markLessonStarted(row, current)) {
        row.progress_status = "in_progress";
        button.textContent = "Resume Lesson";
        button.closest(".rm119-lesson").querySelector(".rm119-lesson-top span").textContent = title(row.progress_status);
      }
      if (!current()) return;
    }
    stopLessonPlayback = window.RVACourseWorkspace.render(player, {
      ...row,
      written_content: metadata.written_content || written.content.textContent.trim(),
      questions,
      resources: (resources.data || []).map(resource => ({ title: resource.title, url: resource.resource_url })),
      ...state.data,
      playback_seconds: state.data?.playback_seconds ?? (row.progress_status === "in_progress" ? row.progress_seconds : 0)
    }, {
      stateUnavailable: !!state.error,
      saveWork: state.error ? undefined : (notes, answers) => queueSave({ notes, answers }),
      savePlayback: state.error ? undefined : playback_seconds => queueSave({ playback_seconds }),
      complete: row.progress_status === "completed" ? undefined : () => {
        if (current()) void completeLesson(course, row);
      }
    });
  }

  async function openCourse(course) {
    const courseSequence = ++courseOpenSequence;
    const identitySequence = dashboardLoadSequence;
    clearCoursePlayer();
    el("rm-course-title").textContent = course.title;
    el("rm-course-description").textContent = course.description || "";
    const percent = Math.round(Math.max(0, Math.min(100, Number(course.progress_percent) || 0)));
    const progress = el("rm-course-progress");
    progress.setAttribute("aria-valuenow", String(percent));
    progress.querySelector("i").style.width = percent + "%";
    el("rm-course-progress-label").textContent = percent + "% complete";
    el("rm-course-lessons").innerHTML = '<div class="rm112-empty">Loading lessons...</div>';
    el("rm-course-modal").classList.remove("hidden");
    el("rm-course-modal").setAttribute("aria-hidden", "false");

    const { data, error } = await client
      .from("my_course_lessons")
      .select("*")
      .eq("course_id", course.course_id)
      .order("module_order")
      .order("lesson_order");

    if (courseSequence !== courseOpenSequence || identitySequence !== dashboardLoadSequence) return;
    if (error) {
      el("rm-course-lessons").innerHTML = '<div class="rm112-empty">Course lessons could not be loaded.</div>';
      return;
    }

    currentCourseLessons = data || [];
    renderCourseLessons(course, currentCourseLessons);
  }

  function renderCourseLessons(course, rows) {
    const list = el("rm-course-lessons");
    list.replaceChildren();
    let moduleId = null;

    rows.forEach((row) => {
      if (row.module_id !== moduleId) {
        moduleId = row.module_id;
        const module = document.createElement("div");
        module.className = "rm119-module-title";
        module.textContent = row.module_title;
        list.append(module);
      }

      const lesson = document.createElement("div");
      lesson.className = "rm119-lesson";
      const top = document.createElement("div");
      top.className = "rm119-lesson-top";
      const heading = document.createElement("strong");
      heading.textContent = row.lesson_title;
      const state = document.createElement("span");
      state.textContent = title(row.progress_status);
      top.append(heading, state);
      lesson.append(top);

      if (row.lesson_description) {
        const p = document.createElement("p");
        p.textContent = row.lesson_description;
        lesson.append(p);
      }

      const actions = document.createElement("div");
      actions.className = "rm119-lesson-actions";

      if (window.RVACourseWorkspace && el("rm-course-player")) {
        const open = document.createElement("button");
        open.type = "button";
        open.textContent = row.progress_status === "in_progress" ? "Resume Lesson" : "Open Lesson";
        open.addEventListener("click", () => void openCourseLesson(course, row, open));
        actions.append(open);
      }

      if (row.progress_status !== "completed") {
        const complete = document.createElement("button");
        complete.type = "button";
        complete.className = "primary";
        complete.textContent = "Mark Complete";
        complete.addEventListener("click", () => completeLesson(course, row));
        actions.append(complete);
      }

      lesson.append(actions);
      list.append(lesson);
    });
  }

  async function markLessonStarted(row, current) {
    const { data: { user } } = await client.auth.getUser();
    if (!user || !current()) return false;
    const now = new Date().toISOString();
    const { error } = await client.from("lesson_progress").upsert({
      enrollment_id: row.enrollment_id,
      contact_id: currentMember.contact_id,
      lesson_id: row.lesson_id,
      status: "in_progress",
      first_started_at: now,
      last_activity_at: now,
      created_by: user.id
    }, { onConflict: "enrollment_id,lesson_id", ignoreDuplicates: true });
    return !error && current();
  }

  async function completeLesson(course, row) {
    const memberContact = currentMember?.contact_id;
    const identitySequence = dashboardLoadSequence;
    const { data: { user } } = await client.auth.getUser();
    if (!user || !memberContact || identitySequence !== dashboardLoadSequence || currentMember?.contact_id !== memberContact) return;
    const { error } = await client.from("lesson_progress").upsert({
      enrollment_id: row.enrollment_id,
      contact_id: currentMember.contact_id,
      lesson_id: row.lesson_id,
      status: "completed",
      progress_seconds: row.duration_seconds || Number(row.progress_seconds || 0),
      completion_percent: 100,
      first_started_at: new Date().toISOString(),
      last_activity_at: new Date().toISOString(),
      completed_at: new Date().toISOString(),
      created_by: user?.id || null
    }, { onConflict: "enrollment_id,lesson_id" });

    if (error) {
      window.alert("Could not complete lesson: " + error.message);
      return;
    }

    stopLessonPlayback?.(true);
    stopLessonPlayback = null;
    await pendingLessonWrite;
    if (identitySequence !== dashboardLoadSequence || currentMember?.contact_id !== memberContact) return;
    await loadDashboard();
    const refreshed = currentCourses.find((c) => c.course_id === course.course_id) || course;
    await openCourse(refreshed);
  }

  let metricCatalog = [];
  let checkinTemplate = null;
  let checkinFields = [];


  function renderCoach(row) {
    const target = el("rm-coach");
    target.replaceChildren();
    if (!row) {
      target.className = "rm112-empty";
      target.textContent = "Your primary coach assignment is being prepared.";
      return;
    }
    target.className = "rm114-coach-card";
    const name = document.createElement("strong");
    name.textContent = row.coach_name || "ReVitalized Coach";
    const meta = document.createElement("span");
    meta.textContent = "Primary coaching connection";
    target.append(name, meta);
  }

  function renderGoals(rows) {
    latestGoalRows=Array.isArray(rows)?rows:[];
    const list = el("rm-goals");
    const history = el("rm-goal-history");
    list.replaceChildren();
    history.replaceChildren();

    const active = rows.filter((row) => row.status === "active");
    const historical = rows.filter((row) => ["paused","completed"].includes(row.status));

    el("rm-goal-active-count").textContent=active.length+" Active";
    el("rm-goal-history-count").textContent=String(historical.length);

    if (!active.length) {
      list.innerHTML = '<div class="rm112-empty">No active goals yet. Add one when you are ready to define your next target.</div>';
    }

    active.forEach((row) => {
      const item = document.createElement("div");
      item.className = "rm114-item";
      const top = document.createElement("div");
      top.className = "rm114-item-top";
      const titleEl = document.createElement("strong");
      titleEl.textContent = row.title;
      const due = document.createElement("small");
      due.textContent = row.target_date ? "Target " + formatDate(row.target_date) : "Active Goal";
      top.append(titleEl, due);
      item.append(top);

      if (row.description) {
        const p = document.createElement("p");
        p.textContent = row.description;
        item.append(p);
      }

      if(row.target_value!==null&&row.target_value!==undefined){
        const target=document.createElement("span");
        target.className="rm190-goal-target";
        target.textContent="Target: "+row.target_value+(row.target_unit?" "+row.target_unit:"");
        item.append(target);
      }

      const goalProgress=progressVNextEnabled?goalProgressById.get(row.id):null;
      if(goalProgress){
        const panel=document.createElement("div");
        panel.className="rm194-goal-progress";

        const state=document.createElement("span");
        state.className="rm194-goal-state";
        state.textContent=title(goalProgress.progress_state||"in_progress");
        panel.append(state);

        const detail=document.createElement("small");
        if(goalProgress.current_value!==null&&goalProgress.current_value!==undefined){
          detail.textContent="Current: "+goalProgress.current_value+(goalProgress.target_unit?" "+goalProgress.target_unit:"");
        }else if(goalProgress.progress_state==="awaiting_data"){
          detail.textContent="Add progress data to begin tracking this goal.";
        }else{
          detail.textContent="Progress is being tracked from your approved data.";
        }
        panel.append(detail);

        if(goalProgress.completion_percent!==null&&goalProgress.completion_percent!==undefined){
          const wrap=document.createElement("div");
          wrap.className="rm194-goal-progressbar";
          const fill=document.createElement("i");
          fill.style.width=Math.max(0,Math.min(100,Number(goalProgress.completion_percent)))+"%";
          wrap.append(fill);
          const pct=document.createElement("b");
          pct.textContent=Math.round(Number(goalProgress.completion_percent))+"%";
          panel.append(wrap,pct);
        }
        item.append(panel);
      }

      const actions=document.createElement("div");
      actions.className="rm190-item-actions";
      const complete=document.createElement("button");
      complete.type="button";
      complete.className="primary";
      complete.textContent="Complete Goal";
      complete.addEventListener("click",()=>updateGoalStatus(row,"completed"));
      const pause=document.createElement("button");
      pause.type="button";
      pause.className="muted";
      pause.textContent="Pause";
      pause.addEventListener("click",()=>updateGoalStatus(row,"paused"));
      actions.append(complete,pause);
      item.append(actions);
      list.append(item);
    });

    if(!historical.length){
      history.innerHTML='<div class="rm112-empty">No paused or completed goals yet.</div>';
      return;
    }

    historical
      .sort((a,b)=>new Date(b.updated_at||b.completed_at||0)-new Date(a.updated_at||a.completed_at||0))
      .forEach((row)=>{
        const item=document.createElement("div");
        item.className="rm191-history-item";
        const copy=document.createElement("div");
        const h=document.createElement("strong");
        h.textContent=row.title;
        const meta=document.createElement("span");
        meta.textContent=row.status==="completed"
          ?"Completed"+(row.completed_at?" · "+formatDate(row.completed_at,true):"")
          :"Paused";
        copy.append(h,meta);

        const actions=document.createElement("div");
        actions.className="rm191-history-actions";
        if(row.status==="paused"){
          const resume=document.createElement("button");
          resume.type="button";
          resume.textContent="Resume";
          resume.addEventListener("click",()=>updateGoalStatus(row,"active"));
          const cancel=document.createElement("button");
          cancel.type="button";
          cancel.className="cancel";
          cancel.textContent="Cancel Goal";
          cancel.addEventListener("click",()=>updateGoalStatus(row,"cancelled"));
          actions.append(resume,cancel);
        }else{
          const reopen=document.createElement("button");
          reopen.type="button";
          reopen.textContent="Reopen";
          reopen.addEventListener("click",()=>updateGoalStatus(row,"active"));
          actions.append(reopen);
        }
        item.append(copy,actions);
        history.append(item);
      });
  }

  function renderHabits(rows) {
    const list = el("rm-habits");
    const history = el("rm-habit-history");
    list.replaceChildren();
    history.replaceChildren();

    const active = rows.filter((row) => row.status === "active");
    const historical = rows.filter((row) => ["paused","completed"].includes(row.status));

    el("rm-habit-active-count").textContent=active.length+" Active";
    el("rm-habit-history-count").textContent=String(historical.length);

    if (!active.length) {
      list.innerHTML = '<div class="rm112-empty">No active habits yet. Add a rhythm when you are ready to start tracking it.</div>';
    }

    active.forEach((row) => {
      const item = document.createElement("div");
      item.className = "rm114-item";
      const top = document.createElement("div");
      top.className = "rm114-item-top";
      const titleEl = document.createElement("strong");
      titleEl.textContent = row.title;
      const meta = document.createElement("small");
      meta.textContent = title(row.frequency) + " · Target " + row.target_per_period + (row.unit ? " " + row.unit : "");
      top.append(titleEl, meta);
      item.append(top);

      const progress = document.createElement("div");
      progress.className = "rm114-habit-progress";
      const bar = document.createElement("i");
      const denominator = row.frequency === "daily"
        ? Math.max(1, Number(row.target_per_period || 1) * 7)
        : Math.max(1, Number(row.target_per_period || 1));
      bar.style.width = Math.min(100, Math.round((Number(row.last_7_day_value || 0) / denominator) * 100)) + "%";
      progress.append(bar);
      item.append(progress);

      const actions = document.createElement("div");
      actions.className = "rm114-item-actions";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "primary";
      const doneToday = Number(row.today_value || 0) > 0;
      button.textContent = doneToday ? "Logged Today ✓" : "Mark Today";
      button.disabled = doneToday;
      button.addEventListener("click", () => markHabit(row));
      actions.append(button);

      const pause=document.createElement("button");
      pause.type="button";
      pause.className="muted";
      pause.textContent="Pause";
      pause.addEventListener("click",()=>updateHabitStatus(row,"paused"));
      actions.append(pause);

      item.append(actions);
      list.append(item);
    });

    if(!historical.length){
      history.innerHTML='<div class="rm112-empty">No paused or completed habits yet.</div>';
      return;
    }

    historical
      .sort((a,b)=>new Date(b.updated_at||0)-new Date(a.updated_at||0))
      .forEach((row)=>{
        const item=document.createElement("div");
        item.className="rm191-history-item";
        const copy=document.createElement("div");
        const h=document.createElement("strong");
        h.textContent=row.title;
        const meta=document.createElement("span");
        meta.textContent=title(row.status)+" · "+title(row.frequency)+" · Target "+row.target_per_period+(row.unit?" "+row.unit:"");
        copy.append(h,meta);

        const actions=document.createElement("div");
        actions.className="rm191-history-actions";
        if(row.status==="paused"){
          const resume=document.createElement("button");
          resume.type="button";
          resume.textContent="Resume";
          resume.addEventListener("click",()=>updateHabitStatus(row,"active"));
          const complete=document.createElement("button");
          complete.type="button";
          complete.textContent="Complete";
          complete.addEventListener("click",()=>updateHabitStatus(row,"completed"));
          const cancel=document.createElement("button");
          cancel.type="button";
          cancel.className="cancel";
          cancel.textContent="Cancel";
          cancel.addEventListener("click",()=>updateHabitStatus(row,"cancelled"));
          actions.append(resume,complete,cancel);
        }else{
          const resume=document.createElement("button");
          resume.type="button";
          resume.textContent="Resume";
          resume.addEventListener("click",()=>updateHabitStatus(row,"active"));
          actions.append(resume);
        }

        item.append(copy,actions);
        history.append(item);
      });
  }

  function renderAssignments(rows) {
    const list = el("rm-assignments");
    list.replaceChildren();
    const open = rows.filter((row) => ["assigned","in_progress"].includes(row.status));
    el("rm-assignment-count").textContent = open.length + " open";

    if (!open.length) {
      list.innerHTML = '<div class="rm112-empty">No open coach assignments right now.</div>';
      return;
    }

    open.forEach((row) => {
      const item = document.createElement("div");
      item.className = "rm114-item";
      const top = document.createElement("div");
      top.className = "rm114-item-top";
      const titleEl = document.createElement("strong");
      titleEl.textContent = row.title;
      const due = document.createElement("small");
      due.textContent = row.due_at ? "Due " + formatDate(row.due_at, true) : title(row.assignment_type);
      top.append(titleEl, due);
      item.append(top);

      if (row.instructions) {
        const p = document.createElement("p");
        p.textContent = row.instructions;
        item.append(p);
      }

      const actions = document.createElement("div");
      actions.className = "rm114-item-actions";
      const state=document.createElement("span");
      state.className="rm183-assignment-status";
      state.textContent=title(row.status);
      actions.append(state);

      if(row.status==="assigned"){
        const start=document.createElement("button");
        start.type="button";
        start.textContent="Start Assignment";
        start.addEventListener("click",()=>updateAssignmentStatus(row,"in_progress"));
        actions.append(start);
      }

      const complete = document.createElement("button");
      complete.type = "button";
      complete.className = "primary";
      complete.textContent = "Mark Complete";
      complete.addEventListener("click", () => updateAssignmentStatus(row,"completed"));
      actions.append(complete);
      item.append(actions);
      list.append(item);
    });
  }

  function renderMetricOptions() {
    const select = el("rm-progress-metric");
    select.replaceChildren();

    const configuredManual=new Set(
      (Array.isArray(memberHealthMetricConfig)?memberHealthMetricConfig:[])
        .filter((row)=>row.tracking_mode!=="hidden"&&row.allow_manual)
        .map((row)=>row.metric_key)
    );
    const availableMetrics=metricCatalog.filter((metric)=>
      memberHealthMetricConfigLoaded
        ? configuredManual.has(metric.metric_key)
        : metric.member_trackable!==false
    );

    if(!availableMetrics.length){
      const option=document.createElement("option");
      option.value="";
      option.textContent="No trackable progress metrics are available yet";
      option.disabled=true;
      option.selected=true;
      select.append(option);
      select.disabled=true;
      el("rm-progress-value").disabled=true;
      el("rm-progress-note").disabled=true;
      el("rm-progress-form").querySelector('button[type="submit"]').disabled=true;
      el("rm-progress-unit").textContent="Your ReVitalized team can enable manual tracking metrics for this program.";
      return;
    }

    select.disabled=false;
    el("rm-progress-value").disabled=false;
    el("rm-progress-note").disabled=false;
    el("rm-progress-form").querySelector('button[type="submit"]').disabled=false;

    availableMetrics.forEach((metric) => {
      const option = document.createElement("option");
      option.value = metric.metric_key;
      option.textContent = metric.label;
      select.append(option);
    });
    updateProgressUnit();
  }

  function updateProgressUnit() {
    const metric = metricCatalog.find((row) => row.metric_key === el("rm-progress-metric").value);
    el("rm-progress-unit").textContent = metric?.unit ? "Unit: " + metric.unit : "";
    const input = el("rm-progress-value");
    input.min = metric?.minimum_value ?? "";
    input.max = metric?.maximum_value ?? "";
  }

  function renderRecentProgress(rows) {
    homeRecentProgress=Array.isArray(rows)?rows:[];
    renderHomeHealthOverview();
    renderHealthProgressOverview();
    const list = el("rm-recent-progress");
    list.replaceChildren();
    if (!rows.length) return;

    rows.slice(0,6).forEach((row) => {
      const item = document.createElement("div");
      item.className = "rm114-progress-row";
      const label = document.createElement("strong");
      label.textContent = row.label;
      const value = document.createElement("span");
      const raw = row.value_boolean !== null && row.value_boolean !== undefined
        ? (row.value_boolean ? "Yes" : "No")
        : row.value_numeric;
      value.textContent = raw + (row.unit ? " " + row.unit : "") + " · " + formatDate(row.recorded_at, true);
      item.append(label, value);
      list.append(item);
    });
  }

  async function renderCheckinForm() {
    const loadSequence=dashboardLoadSequence;
    const container = el("rm-checkin-fields");
    container.replaceChildren();

    if (!checkinTemplate || !checkinFields.length || !currentMember) {
      container.innerHTML = '<div class="rm112-empty">Your weekly check-in is being prepared.</div>';
      el("rm-checkin-submit").disabled = true;
      return;
    }

    const period = weekPeriod();
    const { data: existing, error } = await client
      .from("client_checkins")
      .select("id,status,submitted_at")
      .eq("contact_id", currentMember.contact_id)
      .eq("template_id", checkinTemplate.id)
      .eq("period_start", period.start)
      .maybeSingle();

    if(loadSequence!==dashboardLoadSequence)return;
    if(error){
      // Optional weekly check-in state unavailable: show a nonfatal empty state.
      container.innerHTML='<div class="rm112-empty">Weekly check-in is temporarily unavailable. Your dashboard is still available.</div>';
      el("rm-checkin-submit").disabled=true;
      return;
    }

    if (existing && existing.status !== "draft") {
      el("rm-checkin-state").textContent = "Submitted";
      el("rm-checkin-submit").disabled = true;
      container.innerHTML = '<div class="rm112-empty">Your check-in for this week has been submitted. Your coach can review it from their Work Desk.</div>';
      return;
    }

    el("rm-checkin-state").textContent = "Ready";
    el("rm-checkin-submit").disabled = false;

    checkinFields.forEach((field) => {
      const wrapper = document.createElement("label");
      const label = document.createElement("span");
      label.textContent = field.label + (field.required ? " *" : "");
      wrapper.append(label);

      if (field.field_type === "rating") {
        const rating = document.createElement("div");
        rating.className = "rm114-rating";
        const min = Number(field.minimum_value || 1);
        const max = Number(field.maximum_value || 10);
        for (let n=min;n<=max;n++) {
          const option = document.createElement("label");
          const input = document.createElement("input");
          input.type = "radio";
          input.name = "checkin_" + field.field_key;
          input.value = String(n);
          input.required = field.required;
          const span = document.createElement("span");
          span.textContent = String(n);
          option.append(input, span);
          rating.append(option);
        }
        wrapper.append(rating);
      } else if (field.field_type === "textarea") {
        const input = document.createElement("textarea");
        input.name = "checkin_" + field.field_key;
        input.rows = 3;
        input.required = field.required;
        wrapper.append(input);
      } else {
        const input = document.createElement("input");
        input.name = "checkin_" + field.field_key;
        input.type = field.field_type === "number" || field.field_type === "percent" ? "number" : "text";
        if (field.minimum_value !== null) input.min = field.minimum_value;
        if (field.maximum_value !== null) input.max = field.maximum_value;
        input.step = "0.1";
        input.required = field.required;
        wrapper.append(input);
      }

      if (field.help_text) {
        const help = document.createElement("small");
        help.textContent = field.help_text;
        wrapper.append(help);
      }

      container.append(wrapper);
    });
  }

  function weekPeriod() {
    const today = new Date();
    const day = today.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    const start = new Date(today);
    start.setDate(today.getDate() + diff);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    const iso = (date) => {
      const y = date.getFullYear();
      const m = String(date.getMonth()+1).padStart(2,"0");
      const d = String(date.getDate()).padStart(2,"0");
      return y + "-" + m + "-" + d;
    };
    return { start: iso(start), end: iso(end) };
  }

  async function markHabit(row) {
    const {error}=await client.rpc("check_in_my_habit",{
      p_habit_id:row.id,
      p_value:1,
      p_note:null,
      p_checkin_date:new Date().toISOString().slice(0,10)
    });
    if(error){
      window.alert("Could not log this habit: "+error.message);
      return;
    }
    await loadDashboard();
  }

  async function updateGoalStatus(row,status){
    const {error}=await client.rpc("update_my_goal_status",{p_goal_id:row.id,p_status:status});
    if(error){window.alert(error.message);return;}
    await loadDashboard();
  }

  async function updateHabitStatus(row,status){
    const {error}=await client.rpc("update_my_habit_status",{p_habit_id:row.id,p_status:status});
    if(error){window.alert(error.message);return;}
    await loadDashboard();
  }

  function openGoalModal(){
    pendingGoalRequestId=null;
    pendingGoalPayloadKey=null;
    el("rm-goal-form").reset();
    el("rm-goal-priority").value="2";
    showStatus(el("rm-goal-form-status"),"");
    el("rm-goal-modal").classList.remove("hidden");
    el("rm-goal-modal").setAttribute("aria-hidden","false");
    el("rm-goal-title").focus();
  }
  function closeGoalModal(){
    pendingGoalRequestId=null;
    pendingGoalPayloadKey=null;
    el("rm-goal-modal").classList.add("hidden");
    el("rm-goal-modal").setAttribute("aria-hidden","true");
  }
  async function createGoal(event){
    event.preventDefault();
    const form=event.currentTarget;
    const submit=form.querySelector('button[type="submit"]');
    const status=el("rm-goal-form-status");
    const rawValue=el("rm-goal-target-value").value;
    const payload={
      p_title:el("rm-goal-title").value.trim(),
      p_description:el("rm-goal-description").value.trim()||null,
      p_target_value:rawValue===""?null:Number(rawValue),
      p_target_unit:el("rm-goal-target-unit").value.trim()||null,
      p_target_date:el("rm-goal-target-date").value||null,
      p_priority:Number(el("rm-goal-priority").value||2)
    };
    const payloadKey=JSON.stringify(payload);
    if(!pendingGoalRequestId||pendingGoalPayloadKey!==payloadKey){
      pendingGoalRequestId=crypto.randomUUID();
      pendingGoalPayloadKey=payloadKey;
    }

    submit.disabled=true;
    showStatus(status,"Creating goal...");
    try{
      const {error}=await client.rpc("create_my_goal_idempotent",{
        p_request_id:pendingGoalRequestId,
        ...payload
      });
      if(error)throw error;
      pendingGoalRequestId=null;
      pendingGoalPayloadKey=null;
      showStatus(status,"Goal created.","success");
      await loadDashboard();
      window.setTimeout(closeGoalModal,450);
    }catch(error){
      showStatus(status,error?.message||"Goal could not be created.","error");
    }finally{
      submit.disabled=false;
    }
  }

  function openHabitModal(){
    pendingHabitRequestId=null;
    pendingHabitPayloadKey=null;
    el("rm-habit-form").reset();
    el("rm-habit-target").value="1";
    el("rm-habit-frequency").value="daily";
    el("rm-habit-category").value="general";
    el("rm-habit-start-date").value=new Date().toISOString().slice(0,10);
    showStatus(el("rm-habit-form-status"),"");
    el("rm-habit-modal").classList.remove("hidden");
    el("rm-habit-modal").setAttribute("aria-hidden","false");
    el("rm-habit-title").focus();
  }
  function closeHabitModal(){
    pendingHabitRequestId=null;
    pendingHabitPayloadKey=null;
    el("rm-habit-modal").classList.add("hidden");
    el("rm-habit-modal").setAttribute("aria-hidden","true");
  }
  async function createHabit(event){
    event.preventDefault();
    const form=event.currentTarget;
    const submit=form.querySelector('button[type="submit"]');
    const status=el("rm-habit-form-status");
    const payload={
      p_title:el("rm-habit-title").value.trim(),
      p_category:el("rm-habit-category").value,
      p_frequency:el("rm-habit-frequency").value,
      p_target_per_period:Number(el("rm-habit-target").value||1),
      p_unit:el("rm-habit-unit").value.trim()||null,
      p_starts_on:el("rm-habit-start-date").value||new Date().toISOString().slice(0,10)
    };
    const payloadKey=JSON.stringify(payload);
    if(!pendingHabitRequestId||pendingHabitPayloadKey!==payloadKey){
      pendingHabitRequestId=crypto.randomUUID();
      pendingHabitPayloadKey=payloadKey;
    }

    submit.disabled=true;
    showStatus(status,"Creating habit...");
    try{
      const {error}=await client.rpc("create_my_habit_idempotent",{
        p_request_id:pendingHabitRequestId,
        ...payload
      });
      if(error)throw error;
      pendingHabitRequestId=null;
      pendingHabitPayloadKey=null;
      showStatus(status,"Habit created.","success");
      await loadDashboard();
      window.setTimeout(closeHabitModal,450);
    }catch(error){
      showStatus(status,error?.message||"Habit could not be created.","error");
    }finally{
      submit.disabled=false;
    }
  }

  async function updateAssignmentStatus(row,status){
    const {error}=await client.rpc("update_my_assignment",{
      p_assignment_id:row.id,
      p_status:status,
      p_member_note:null
    });
    if(error){
      window.alert(error.message||"Could not update this assignment.");
      return;
    }
    await loadDashboard();
  }


  function renderMealPlan(plan, meals, groceryRows) {
    const chip = el("rm-meal-plan-chip");
    const summary = el("rm-meal-plan-summary");
    const list = el("rm-upcoming-meals");
    const grocery = el("rm-grocery-list");
    list.replaceChildren();
    grocery.replaceChildren();

    if (!plan) {
      chip.textContent = "Not assigned";
      summary.className = "rm112-empty";
      summary.textContent = "Your ReVitalized nutrition plan will appear here once assigned.";
      return;
    }

    chip.textContent = title(plan.status);
    summary.className = "rm116-plan-summary";
    summary.replaceChildren();
    const heading=document.createElement("strong");
    heading.textContent=plan.title;
    const meta=document.createElement("span");
    meta.textContent=[plan.phase_name||"",plan.starts_on?"Started "+formatDate(plan.starts_on):""].filter(Boolean).join(" · ");
    summary.append(heading,meta);

    meals.forEach((row)=>{
      const item=document.createElement("div");
      item.className="rm116-meal-row";
      const top=document.createElement("div");
      top.className="rm116-row-top";
      const name=document.createElement("strong");
      name.textContent=row.title||"Planned meal";
      const slot=document.createElement("span");
      slot.textContent=title(row.meal_slot);
      top.append(name,slot);
      item.append(top);
      const when=document.createElement("small");
      when.textContent=formatDate(row.scheduled_date)+" · "+title(row.status);
      item.append(when);
      const details=document.createElement("button");details.type="button";details.textContent="View Meal";
      details.addEventListener("click",()=>document.dispatchEvent(new CustomEvent("ra:member-assignment-open",{detail:{kind:"meal",id:row.meal_item_id}})));item.append(details);

      if(row.status==="planned"){
        const actions=document.createElement("div");
        actions.className="rm116-row-actions";
        const done=document.createElement("button");
        done.type="button";done.className="primary";done.textContent="Mark Complete";
        done.addEventListener("click",()=>completeMeal(row));
        actions.append(done);
        item.append(actions);
      }
      list.append(item);
    });

    if(groceryRows.length){
      const h=document.createElement("h3");
      h.textContent="Grocery List";
      grocery.append(h);
      groceryRows.forEach((row)=>{
        const line=document.createElement("label");
        line.className="rm116-grocery-item";
        const box=document.createElement("input");
        box.type="checkbox";box.checked=Boolean(row.checked);
        box.addEventListener("change",()=>toggleGrocery(row.item_id,box.checked));
        const text=document.createElement("span");
        const qty=row.quantity?String(row.quantity)+(row.unit?" "+row.unit:"")+" ":"";
        text.textContent=qty+row.item;
        line.append(box,text);
        grocery.append(line);
      });
    }
  }

  function renderFitnessPlan(plan, workouts) {
    const chip=el("rm-fitness-plan-chip");
    const summary=el("rm-fitness-plan-summary");
    const list=el("rm-upcoming-workouts");
    list.replaceChildren();

    if(!plan){
      chip.textContent="Not assigned";
      summary.className="rm112-empty";
      summary.textContent="Your ReVitalized fitness plan will appear here once assigned.";
      return;
    }

    chip.textContent=title(plan.status);
    summary.className="rm116-plan-summary";
    summary.replaceChildren();
    const heading=document.createElement("strong");
    heading.textContent=plan.title;
    const meta=document.createElement("span");
    meta.textContent=[title(plan.difficulty),title(plan.environment),plan.weeks?plan.weeks+" weeks":""].filter(Boolean).join(" · ");
    summary.append(heading,meta);

    workouts.forEach((row)=>{
      const item=document.createElement("div");
      item.className="rm116-workout-row";
      const top=document.createElement("div");
      top.className="rm116-row-top";
      const name=document.createElement("strong");
      name.textContent=row.title;
      const state=document.createElement("span");
      state.textContent=title(row.status);
      top.append(name,state);
      item.append(top);
      const metaEl=document.createElement("small");
      metaEl.textContent=[formatDate(row.scheduled_date),row.duration_minutes?row.duration_minutes+" min":"",title(row.environment)].filter(Boolean).join(" · ");
      item.append(metaEl);
      const details=document.createElement("button");details.type="button";details.textContent="View Workout";
      details.addEventListener("click",()=>document.dispatchEvent(new CustomEvent("ra:member-assignment-open",{detail:{kind:"workout",id:row.workout_assignment_id}})));item.append(details);

      if(row.status==="assigned"){
        const actions=document.createElement("div");
        actions.className="rm116-row-actions";
        const done=document.createElement("button");
        done.type="button";done.className="primary";done.textContent="Complete Workout";
        done.addEventListener("click",()=>completeWorkout(row));
        actions.append(done);
        item.append(actions);
      }
      list.append(item);
    });
  }

  async function completeMeal(row){
    const {error}=await client.from("client_meal_plan_items").update({
      status:"completed",adherence_percent:100,completed_at:new Date().toISOString()
    }).eq("id",row.meal_item_id);
    if(error){window.alert("Could not complete meal: "+error.message);return;}
    await loadDashboard();
  }

  async function toggleGrocery(itemId,checked){
    const {error}=await client.from("grocery_list_items").update({checked}).eq("id",itemId);
    if(error) window.alert("Could not update grocery item: "+error.message);
  }

  async function completeWorkout(row){
    if(!currentMember)return;
    const owner=currentMember;
    const duration=window.prompt("How many minutes did you spend on this workout?",row.duration_minutes||"");
    if(duration===null)return;
    const minutes=Number(duration);
    if(!Number.isFinite(minutes)||minutes<=0){window.alert("Enter a valid number of minutes.");return;}

    const effort=window.prompt("Optional: effort from 1-10?","");
    const effortValue=effort?Number(effort):null;
    const {data:{user}}=await client.auth.getUser();
    if(currentMember!==owner||!user)return;
    const {error}=await client.from("workout_completions").insert({
      assignment_id:row.workout_assignment_id,
      contact_id:owner.contact_id,
      completed_at:new Date().toISOString(),
      duration_minutes:Math.round(minutes),
      effort_rating:Number.isFinite(effortValue)?Math.max(1,Math.min(10,Math.round(effortValue))):null,
      source:"member",
      created_by:user?.id||null
    });
    if(currentMember!==owner)return;
    if(error){window.alert("Could not complete workout: "+error.message);return;}
    await loadDashboard();
  }


  function renderAskReVitalized(questionTypes,requests,enabled,feedbackRows=[]){
    const card=el("rm-ask-revitalized-card");
    if(!card)return;
    card.classList.toggle("hidden",!enabled);
    if(!enabled)return;

    const select=el("rm-ask-type");
    const current=select.value;
    select.replaceChildren();
    (questionTypes||[]).forEach((row)=>{
      const option=document.createElement("option");
      option.value=row.question_type;
      option.textContent=row.label;
      option.dataset.mode=row.handling_mode||"";
      select.append(option);
    });
    if(current&&[...select.options].some(o=>o.value===current))select.value=current;

    const history=el("rm-ask-history");
    history.replaceChildren();
    const rows=requests||[];
    const feedbackByRequest=new Map((feedbackRows||[]).map((row)=>[row.request_id,row]));
    const open=rows.filter(r=>!["answered","resolved","cancelled"].includes(r.status)).length;
    el("rm-ask-summary").textContent=rows.length
      ? open+" Open · "+rows.filter(r=>["answered","resolved"].includes(r.status)).length+" Answered"
      : "No Questions Yet";
    el("rm-ask-status-chip").textContent=open?open+" Open":"Ready";

    if(!rows.length){
      const empty=document.createElement("div");
      empty.className="rm112-empty";
      empty.textContent="Your recent Ask ReVitalized questions will appear here.";
      history.append(empty);
      return;
    }

    rows.slice(0,8).forEach((row)=>{
      const item=document.createElement("article");
      item.className="rm169-ask-item";

      const top=document.createElement("div");
      top.className="rm169-ask-item-top";
      const label=document.createElement("strong");
      label.textContent=row.question_type_label||title(row.question_type);
      const state=document.createElement("span");
      state.className="rm112-chip";
      const statusLabel={
        queued:"Processing",
        retrieving:"Processing",
        draft_ready:"Reviewing",
        coach_review:"Coach Review",
        escalated:"Coach Review",
        answered:"Answered",
        resolved:"Resolved",
        cancelled:"Cancelled"
      }[row.status]||title(row.status);
      state.textContent=statusLabel;
      top.append(label,state);

      const question=document.createElement("p");
      question.textContent=row.question;

      item.append(top,question);

      if(row.final_answer){
        const answer=document.createElement("div");
        answer.className="rm169-ask-answer";
        const answerLabel=document.createElement("strong");
        answerLabel.textContent="ReVitalized Response";
        const answerText=document.createElement("p");
        answerText.textContent=row.final_answer;
        answer.append(answerLabel,answerText);
        item.append(answer);
      }else{
        const note=document.createElement("small");
        note.textContent=row.status==="coach_review"||row.status==="escalated"
          ?"Your coaching team is reviewing this question."
          :"Your question is being processed.";
        item.append(note);
      }

      if(["answered","resolved"].includes(row.status)&&row.final_answer){
        const existing=feedbackByRequest.get(row.request_id)||null;
        const feedback=document.createElement("div");
        feedback.className="rm201-ask-feedback";

        const prompt=document.createElement("span");
        prompt.textContent=existing
          ?(existing.helpful?"You marked this response helpful.":"You asked for additional review.")
          :"Was this response helpful?";

        const actions=document.createElement("div");
        actions.className="rm201-feedback-actions";

        const helpful=document.createElement("button");
        helpful.type="button";
        helpful.textContent="Helpful";
        helpful.classList.toggle("active",existing?.helpful===true);
        helpful.addEventListener("click",()=>submitAskFeedback(row.request_id,true,null,null));

        const review=document.createElement("button");
        review.type="button";
        review.textContent="Needs Review";
        review.classList.toggle("active",existing?.helpful===false);

        const form=document.createElement("form");
        form.className="rm201-feedback-form hidden";

        const reason=document.createElement("select");
        [
          ["not_relevant","Not Relevant"],
          ["unclear","Unclear"],
          ["incorrect","Incorrect"],
          ["missing_context","Missing Context"],
          ["too_generic","Too Generic"],
          ["needs_coach","I Need My Coach"],
          ["other","Other"]
        ].forEach(([value,label])=>{
          const option=document.createElement("option");
          option.value=value;
          option.textContent=label;
          reason.append(option);
        });
        reason.value=existing?.helpful===false&&existing.feedback_reason
          ?existing.feedback_reason
          :"needs_coach";

        const comment=document.createElement("textarea");
        comment.rows=2;
        comment.maxLength=2000;
        comment.placeholder="Optional note for the ReVitalized team";
        comment.value=existing?.helpful===false&&existing.comment?existing.comment:"";

        const submit=document.createElement("button");
        submit.type="submit";
        submit.textContent="Send for Review";

        const note=document.createElement("small");
        note.textContent="Negative feedback can route this response to human review.";

        form.append(reason,comment,submit,note);
        form.addEventListener("submit",async(event)=>{
          event.preventDefault();
          await submitAskFeedback(
            row.request_id,
            false,
            reason.value,
            comment.value.trim()||null
          );
        });

        review.addEventListener("click",()=>form.classList.toggle("hidden"));
        actions.append(helpful,review);
        feedback.append(prompt,actions,form);
        item.append(feedback);
      }

      const meta=document.createElement("small");
      meta.textContent=[
        row.assigned_coach_name?"Coach: "+row.assigned_coach_name:null,
        row.created_at?formatDate(row.created_at,true):null
      ].filter(Boolean).join(" · ");
      item.append(meta);
      history.append(item);
    });
  }

  async function submitAskFeedback(requestId,helpful,reason=null,comment=null){
    const {error}=await client.rpc("submit_my_companion_feedback",{
      p_request_id:requestId,
      p_helpful:helpful,
      p_feedback_reason:helpful?null:reason,
      p_comment:helpful?null:comment
    });
    if(error){
      window.alert(error.message||"Feedback could not be saved.");
      return;
    }
    await loadDashboard();
  }

  async function submitAskReVitalized(event){
    event.preventDefault();
    const status=el("rm-ask-form-status");
    const type=el("rm-ask-type").value;
    const question=el("rm-ask-question").value.trim();
    if(!type||question.length<2){
      showStatus(status,"Choose a category and enter your question.","error");
      return;
    }

    showStatus(status,"Sending your question...");
    const {error}=await client.rpc("submit_my_companion_question",{
      p_question_type:type,
      p_question:question
    });
    if(error){
      showStatus(status,error.message||"Your question could not be submitted.","error");
      return;
    }

    el("rm-ask-question").value="";
    showStatus(status,"Question submitted.","success");
    await loadDashboard();
  }

  async function saveMemberProfile(event){
    event.preventDefault();
    const status=el("rm-member-profile-status");
    const first=el("rm-profile-first").value.trim();
    const last=el("rm-profile-last").value.trim();
    const email=el("rm-profile-email").value.trim().toLowerCase();
    const phone=el("rm-profile-phone").value.trim();
    const city=el("rm-profile-city").value.trim();
    const state=el("rm-profile-state").value.trim();
    const country=el("rm-profile-country").value.trim();
    if(!first||!email){showStatus(status,"First name and email are required.","error");return;}

    showStatus(status,"Saving your profile...");
    const {error:profileError}=await client.rpc("update_my_member_profile",{
      p_first_name:first,p_last_name:last||null,p_phone:phone||null,
      p_city:city||null,p_state:state||null,p_country:country||null
    });
    if(profileError){showStatus(status,profileError.message,"error");return;}

    const {data:{user},error:userError}=await client.auth.getUser();
    if(userError){showStatus(status,userError.message,"error");return;}

    let emailChanged=false;
    if(user?.email&&user.email.toLowerCase()!==email){
      const {error:emailError}=await client.auth.updateUser({email});
      if(emailError){showStatus(status,emailError.message,"error");return;}
      emailChanged=true;
    }

    if(!emailChanged) await client.rpc("sync_my_member_email");
    el("rm-member-name").textContent=[first,last].filter(Boolean).join(" ");
    el("rm-first-name").textContent=first;
    showStatus(status,emailChanged
      ?"Profile saved. Check your email to confirm the new sign-in address."
      :"Profile saved.","success");
    await loadDashboard();
  }

  async function saveMemberPassword(event){
    event.preventDefault();
    const status=el("rm-member-password-status");
    const password=el("rm-member-new-password").value;
    const confirm=el("rm-member-confirm-password").value;
    if(password.length<10){showStatus(status,"Use at least 10 characters.","error");return;}
    if(password!==confirm){showStatus(status,"The passwords do not match.","error");return;}
    showStatus(status,"Saving your new password...");
    const {error}=await client.auth.updateUser({password});
    if(error){showStatus(status,error.message,"error");return;}
    el("rm-member-new-password").value="";
    el("rm-member-confirm-password").value="";
    showStatus(status,"Password updated successfully.","success");
    window.setTimeout(()=>{
      el("rm-member-password-form").classList.add("hidden");
      el("rm-member-profile-form").classList.remove("hidden");
    },700);
  }

  function calendarCategory(itemType){
    if(["appointment","coaching_session"].includes(itemType))return "coaching";
    if(itemType==="workout")return "workouts";
    if(itemType==="meal")return "meals";
    if(itemType==="goal_due")return "goals";
    if(itemType==="challenge_end")return "challenges";
    return "other";
  }

  function renderMemberCalendar(){
    const card=el("rm-calendar-card");
    const list=el("rm-calendar-list");
    const count=el("rm-calendar-count");
    if(!card||!list||!count)return;

    if(!calendarVNextEnabled){
      card.classList.add("hidden");
      list.replaceChildren();
      count.textContent="0 Items";
      return;
    }

    card.classList.remove("hidden");
    const rows=latestCalendarRows.filter((row)=>calendarFilter==="all"||calendarCategory(row.item_type)===calendarFilter);
    count.textContent=rows.length+" Item"+(rows.length===1?"":"s");
    list.replaceChildren();

    document.querySelectorAll("[data-calendar-filter]").forEach((button)=>{
      button.classList.toggle("active",button.dataset.calendarFilter===calendarFilter);
    });

    if(!rows.length){
      list.innerHTML='<div class="rm112-empty">No calendar items match this view in the next 30 days.</div>';
      return;
    }

    let currentDate="";
    rows.forEach((row)=>{
      if(row.item_date!==currentDate){
        currentDate=row.item_date;
        const heading=document.createElement("div");
        heading.className="rm199-calendar-date";
        heading.textContent=formatDate(row.item_date);
        list.append(heading);
      }

      const item=document.createElement("div");
      item.className="rm199-calendar-item";

      const type=document.createElement("span");
      type.className="rm199-calendar-type";
      type.textContent=title(calendarCategory(row.item_type));

      const copy=document.createElement("div");
      const h=document.createElement("strong");
      h.textContent=row.title||title(row.item_type);
      const meta=document.createElement("small");
      meta.textContent=[
        row.starts_at?formatDate(row.starts_at,true):"All Day",
        row.status?title(row.status):null
      ].filter(Boolean).join(" · ");
      copy.append(h,meta);

      item.append(type,copy);
      if(row.location_url){
        const link=document.createElement("a");
        link.href=row.location_url;
        link.target="_blank";
        link.rel="noopener noreferrer";
        link.textContent="Open →";
        item.append(link);
      }
      list.append(item);
    });
  }

  async function loadCalendarVNext(loadSequence){
    const flagResult=await client
      .from("app_runtime_config")
      .select("config_value")
      .eq("config_key","feature_member_calendar_vnext")
      .eq("active",true)
      .maybeSingle();

    if(loadSequence!==dashboardLoadSequence)return;
    calendarVNextEnabled=Boolean(!flagResult.error&&flagResult.data?.config_value===true);
    if(!calendarVNextEnabled){
      latestCalendarRows=[];
      renderMemberCalendar();
      return;
    }

    const today=new Date();
    const end=new Date(today);
    end.setDate(end.getDate()+29);
    const iso=(date)=>date.toISOString().slice(0,10);

    const result=await client
      .from("my_calendar_feed_60d")
      .select("source_id,item_type,title,status,starts_at,ends_at,item_date,all_day,location_url")
      .gte("item_date",iso(today))
      .lte("item_date",iso(end))
      .order("item_date")
      .order("starts_at")
      .limit(100);

    if(loadSequence!==dashboardLoadSequence)return;
    if(result.error){
      console.warn("Calendar vNext optional read unavailable:","my_calendar_feed_60d",result.error.message);
      latestCalendarRows=[];
      renderMemberCalendar();
      return;
    }

    latestCalendarRows=result.data||[];
    renderMemberCalendar();
  }

  function renderProgressPhotos(items){
    const card=el("rm-progress-photos-card");
    const list=el("rm-progress-photos-list");
    const count=el("rm-progress-photos-count");
    if(!card||!list||!count)return;

    list.replaceChildren();

    if(!progressPhotosVNextEnabled){
      card.classList.add("hidden");
      count.textContent="0 Photos";
      return;
    }

    const rows=Array.isArray(items)?items:[];
    card.classList.remove("hidden");
    count.textContent=rows.length+" Photo"+(rows.length===1?"":"s");

    if(!rows.length){
      list.innerHTML='<div class="rm112-empty">No progress photos have been added yet.</div>';
      return;
    }

    rows.forEach((row)=>{
      const figure=document.createElement("figure");
      figure.className="rm198-progress-photo";

      if(row.signed_url){
        const img=document.createElement("img");
        img.src=row.signed_url;
        img.alt=[row.set_label,row.angle?title(row.angle):null].filter(Boolean).join(" · ")||"Private progress photo";
        img.loading="lazy";
        img.decoding="async";
        img.referrerPolicy="no-referrer";
        figure.append(img);
      }else{
        const unavailable=document.createElement("div");
        unavailable.className="rm198-progress-photo-unavailable";
        unavailable.textContent="Preview unavailable";
        figure.append(unavailable);
      }

      const caption=document.createElement("figcaption");
      const h=document.createElement("strong");
      h.textContent=row.set_label||"Progress Photo";
      const meta=document.createElement("span");
      meta.textContent=[
        row.angle?title(row.angle):null,
        row.captured_at?formatDate(row.captured_at,true):row.captured_on?formatDate(row.captured_on):null
      ].filter(Boolean).join(" · ");
      caption.append(h,meta);
      figure.append(caption);
      list.append(figure);
    });
  }

  async function loadProgressPhotosVNext(loadSequence){
    const flagResult=await client
      .from("app_runtime_config")
      .select("config_value")
      .eq("config_key","feature_member_progress_photos_vnext")
      .eq("active",true)
      .maybeSingle();

    if(loadSequence!==dashboardLoadSequence)return;
    progressPhotosVNextEnabled=Boolean(!flagResult.error&&flagResult.data?.config_value===true);
    const photoShortcut=el("rm-health-photos-shortcut");
    if(photoShortcut)photoShortcut.classList.toggle("rm185-feature-hidden",!progressPhotosVNextEnabled);

    if(!progressPhotosVNextEnabled){
      progressPhotoUploadEnabled=false;
      el("rm-progress-photo-upload")?.classList.add("hidden");
      renderProgressPhotos([]);
      return;
    }

    const uploadFlagResult=await client
      .from("app_runtime_config")
      .select("config_value")
      .eq("config_key","feature_member_progress_photo_uploads")
      .eq("active",true)
      .maybeSingle();
    progressPhotoUploadEnabled=Boolean(!uploadFlagResult.error&&uploadFlagResult.data?.config_value===true);
    const uploadForm=el("rm-progress-photo-upload");
    if(uploadForm){
      uploadForm.classList.toggle("hidden",!progressPhotoUploadEnabled);
      const captured=el("rm-progress-photo-date");
      if(progressPhotoUploadEnabled&&captured&&!captured.value)captured.value=new Date().toISOString().slice(0,10);
    }

    const [setsResult,photosResult]=await Promise.all([
      client.from("my_progress_photo_sets").select("set_id,label,captured_on,notes,photo_count").limit(12),
      client.from("my_progress_photos").select("photo_id,set_id,angle,storage_path,captured_at").limit(12)
    ]);

    if(loadSequence!==dashboardLoadSequence)return;

    if(setsResult.error||photosResult.error){
      console.warn(
        "Progress Photos vNext optional read unavailable:",
        setsResult.error?.message||photosResult.error?.message
      );
      renderProgressPhotos([]);
      return;
    }

    const labels=new Map((setsResult.data||[]).map((row)=>[row.set_id,row]));
    const photos=photosResult.data||[];
    const signed=await Promise.all(photos.map(async(row)=>{
      const {data,error}=await client.storage
        .from("progress-photos")
        .createSignedUrl(row.storage_path,300);
      return {
        photo_id:row.photo_id,
        set_id:row.set_id,
        angle:row.angle,
        captured_at:row.captured_at,
        set_label:labels.get(row.set_id)?.label||"Progress Photo",
        captured_on:labels.get(row.set_id)?.captured_on||null,
        signed_url:error?null:(data?.signedUrl||null)
      };
    }));

    if(loadSequence!==dashboardLoadSequence)return;
    renderProgressPhotos(signed);
  }

  async function submitProgressPhotoSet(event){
    event.preventDefault();
    if(!progressPhotoUploadEnabled)return;

    const status=el("rm-progress-photo-upload-status");
    const files=[
      ["front",el("rm-progress-photo-front").files?.[0]||null],
      ["side",el("rm-progress-photo-side").files?.[0]||null],
      ["back",el("rm-progress-photo-back").files?.[0]||null],
      ["other",el("rm-progress-photo-other").files?.[0]||null]
    ].filter(([,file])=>Boolean(file));

    if(!files.length){
      showStatus(status,"Choose at least one progress photo.","error");
      return;
    }

    const allowed=new Set(["image/jpeg","image/png","image/webp"]);
    for(const [,file] of files){
      if(!allowed.has(file.type)){
        showStatus(status,"Progress photos must be JPEG, PNG or WebP.","error");
        return;
      }
      if(file.size>15728640){
        showStatus(status,"Each progress photo must be 15 MB or smaller.","error");
        return;
      }
    }

    const {data:{session}}=await client.auth.getSession();
    if(!session){
      showStatus(status,"Please sign in again before uploading photos.","error");
      return;
    }

    if(!progressPhotoPendingRequestId)progressPhotoPendingRequestId=crypto.randomUUID();
    const body=new FormData();
    body.set("request_id",progressPhotoPendingRequestId);
    body.set("label",el("rm-progress-photo-label").value.trim());
    body.set("captured_on",el("rm-progress-photo-date").value);
    body.set("notes",el("rm-progress-photo-notes").value.trim());
    files.forEach(([angle,file])=>body.set(angle,file,file.name));

    showStatus(status,"Uploading private progress photos...");
    const response=await fetch(window.RVA_ENV.edgeBaseUrl+"/progress-photo-upload",{
      method:"POST",
      headers:{
        Authorization:"Bearer "+session.access_token,
        apikey:PUBLISHABLE_KEY
      },
      body
    });
    let payload={};
    try{payload=await response.json();}catch{}
    if(!response.ok){
      showStatus(status,payload.error||"Progress photos could not be uploaded.","error");
      return;
    }

    progressPhotoPendingRequestId=null;
    el("rm-progress-photo-upload").reset();
    el("rm-progress-photo-date").value=new Date().toISOString().slice(0,10);
    showStatus(status,"Progress photos saved privately.","success");
    await loadDashboard();
  }

  function updatePrivacyProviderScope(){
    const type=el("rm-privacy-request-type")?.value||"";
    const field=el("rm-privacy-provider-field");
    if(field)field.classList.toggle("hidden",type!=="health_data_delete");
  }

  function renderPrivacyCenter(row,exports=[]){
    const section=el("rm-privacy-center");
    if(!section)return;

    if(!privacyCenterEnabled){
      section.classList.add("hidden");
      return;
    }
    section.classList.remove("hidden");

    const connections=Array.isArray(row?.health_connections)?row.health_connections:[];
    const requests=Array.isArray(row?.privacy_requests)?row.privacy_requests:[];

    const summary=el("rm-privacy-health-summary");
    summary.replaceChildren();
    [
      ["Stored Health Records",Number(row?.stored_health_observation_count||0)],
      ["Latest Health Record",row?.latest_health_observation_at?formatDate(row.latest_health_observation_at,true):"None"]
    ].forEach(([label,value])=>{
      const item=document.createElement("div");
      const s=document.createElement("span");s.textContent=label;
      const b=document.createElement("strong");b.textContent=String(value);
      item.append(s,b);summary.append(item);
    });

    const providerSelect=el("rm-privacy-provider");
    providerSelect.replaceChildren();
    const all=document.createElement("option");
    all.value="";all.textContent="All connected providers";
    providerSelect.append(all);

    const providerList=el("rm-privacy-connections");
    providerList.replaceChildren();
    if(!connections.length){
      providerList.innerHTML='<div class="rm112-empty">No connected health providers are associated with this account.</div>';
    }else{
      connections.forEach((row)=>{
        const option=document.createElement("option");
        option.value=row.provider_key;
        option.textContent=row.provider_name||title(row.provider_key);
        providerSelect.append(option);

        const item=document.createElement("div");
        item.className="rm197-privacy-provider";
        const copy=document.createElement("div");
        const h=document.createElement("strong");h.textContent=row.provider_name||title(row.provider_key);
        const meta=document.createElement("span");
        meta.textContent=[
          title(row.status||"unknown"),
          row.last_successful_sync_at?"Last sync "+formatDate(row.last_successful_sync_at,true):null
        ].filter(Boolean).join(" · ");
        copy.append(h,meta);
        item.append(copy);

        if(row.status==="connected"){
          const button=document.createElement("button");
          button.type="button";
          button.className="secondary";
          button.textContent="Disconnect";
          button.addEventListener("click",()=>disconnectPrivacyProvider(row.provider_key,row.provider_name||row.provider_key));
          item.append(button);
        }
        providerList.append(item);
      });
    }

    const exportList=el("rm-privacy-exports");
    exportList.replaceChildren();
    const exportRows=Array.isArray(exports)?exports:[];
    if(!exportRows.length){
      exportList.innerHTML='<div class="rm112-empty">No data export packages are available yet.</div>';
    }else{
      exportRows.slice(0,8).forEach((row)=>{
        const item=document.createElement("div");
        item.className="rm197-privacy-request";

        const copy=document.createElement("div");
        const h=document.createElement("strong");
        h.textContent="Data Export";
        const meta=document.createElement("span");
        meta.textContent=[
          title(row.status),
          row.file_size_bytes?Math.max(1,Math.round(Number(row.file_size_bytes)/1024))+" KB":null,
          row.ready_at?"Ready "+formatDate(row.ready_at,true):row.created_at?"Requested "+formatDate(row.created_at,true):null,
          row.expires_at?"Expires "+formatDate(row.expires_at,true):null
        ].filter(Boolean).join(" · ");
        copy.append(h,meta);
        item.append(copy);

        if(row.status==="ready"&&row.available_storage_path){
          const button=document.createElement("button");
          button.type="button";
          button.className="secondary";
          button.textContent="Download Export";
          button.addEventListener("click",()=>downloadPrivacyExport(row.available_storage_path));
          item.append(button);
        }
        exportList.append(item);
      });
    }

    const requestList=el("rm-privacy-requests");
    requestList.replaceChildren();
    if(!requests.length){
      requestList.innerHTML='<div class="rm112-empty">No privacy or data requests have been submitted.</div>';
    }else{
      requests.slice(0,12).forEach((row)=>{
        const item=document.createElement("div");
        item.className="rm197-privacy-request";
        const copy=document.createElement("div");
        const h=document.createElement("strong");h.textContent=title(row.request_type);
        const meta=document.createElement("span");
        meta.textContent=[
          title(row.status),
          row.requested_at?"Requested "+formatDate(row.requested_at,true):null,
          row.completed_at?"Completed "+formatDate(row.completed_at,true):null
        ].filter(Boolean).join(" · ");
        copy.append(h,meta);item.append(copy);requestList.append(item);
      });
    }
    updatePrivacyProviderScope();
  }

  async function downloadPrivacyExport(storagePath){
    if(!storagePath)return;
    const {data,error}=await client.storage
      .from("privacy-exports")
      .createSignedUrl(storagePath,300);
    if(error||!data?.signedUrl){
      showStatus(el("rm-privacy-status"),error?.message||"Your export download could not be prepared.","error");
      return;
    }
    window.open(data.signedUrl,"_blank","noopener,noreferrer");
  }

  async function loadPrivacyCenterEnhancement(loadSequence){
    const flagResult=await client
      .from("app_runtime_config")
      .select("config_value")
      .eq("config_key","feature_member_privacy_center")
      .eq("active",true)
      .maybeSingle();

    if(loadSequence!==dashboardLoadSequence)return;
    privacyCenterEnabled=Boolean(!flagResult.error&&flagResult.data?.config_value===true);
    if(!privacyCenterEnabled){
      renderPrivacyCenter(null,[]);
      return;
    }

    const [result,exportsResult]=await Promise.all([
      client.from("my_privacy_center").select("*").maybeSingle(),
      client.from("my_privacy_exports").select("export_id,status,file_size_bytes,expires_at,created_at,ready_at,available_storage_path").limit(8)
    ]);
    if(loadSequence!==dashboardLoadSequence)return;
    if(result.error){
      console.warn("Privacy Center optional read unavailable:","my_privacy_center",result.error.message);
      renderPrivacyCenter(null,[]);
      return;
    }
    if(exportsResult.error)console.warn("Privacy exports optional read unavailable:",exportsResult.error.message);
    renderPrivacyCenter(result.data||null,exportsResult.error?[]:(exportsResult.data||[]));
  }

  async function submitPrivacyRequest(event){
    event.preventDefault();
    if(!privacyCenterEnabled)return;

    const type=el("rm-privacy-request-type").value;
    const provider=el("rm-privacy-provider").value;
    const note=el("rm-privacy-note").value.trim();
    const status=el("rm-privacy-status");

    if(type==="account_delete"&&!window.confirm("Submit an account deletion request for staff review? This does not delete your account immediately."))return;
    if(type==="health_data_delete"&&!window.confirm("Submit a health-data removal request for staff review? Disconnecting a provider and deleting stored history are separate actions."))return;

    const scope=type==="health_data_delete"&&provider?{provider_key:provider}:{};
    showStatus(status,"Submitting request...");
    const {error}=await client.rpc("submit_my_privacy_request",{
      p_request_type:type,
      p_scope:scope,
      p_member_note:note||null
    });
    if(error){
      showStatus(status,error.message||"Your request could not be submitted.","error");
      return;
    }

    el("rm-privacy-note").value="";
    showStatus(status,"Request submitted for review.","success");
    await loadPrivacyCenterEnhancement(dashboardLoadSequence);
  }

  async function disconnectPrivacyProvider(providerKey,providerName){
    if(!window.confirm("Disconnect "+providerName+"? Future sync will stop and current metric consent for this provider will be revoked. Stored history is not deleted by this action."))return;
    const status=el("rm-privacy-status");
    showStatus(status,"Disconnecting provider...");
    const {error}=await client.rpc("disconnect_my_health_provider",{
      p_provider_key:providerKey,
      p_revoke_all_metric_consents:true
    });
    if(error){
      showStatus(status,error.message||"Provider could not be disconnected.","error");
      return;
    }
    showStatus(status,"Provider disconnected. Existing stored history remains unless a separate removal request is approved.","success");
    await loadDashboard();
  }

  function homeVNextTarget(actionType){
    return ({
      assignment_overdue:"#rm-assignments",
      appointment_upcoming:"#rm-appointment",
      workout_today:".rm170-today-card",
      meal_today:".rm170-today-card",
      habit_today:".rm170-today-card",
      goal_follow_up:"#rm-goals",
      continue_course:"#rm-courses",
      ask_revitalized_follow_up:"#rm-ask-revitalized-card"
    })[actionType]||".rm170-today-card";
  }

  function renderUpNext(rows){
    const card=el("rm-up-next-card");
    const list=el("rm-up-next-list");
    const count=el("rm-up-next-count");
    if(!card||!list||!count)return;

    if(!homeVNextEnabled){
      card.classList.add("hidden");
      list.replaceChildren();
      count.textContent="0 Upcoming";
      return;
    }

    const items=Array.isArray(rows)?rows.slice(0,5):[];
    card.classList.remove("hidden");
    count.textContent=items.length+" Upcoming";
    list.replaceChildren();

    if(!items.length){
      list.innerHTML='<div class="rm112-empty">Nothing is scheduled next yet. Upcoming coaching, workouts, meals and goals will appear here.</div>';
      return;
    }

    items.forEach((row)=>{
      const item=document.createElement("div");
      item.className="rm193-up-next-item";

      const when=document.createElement("div");
      when.className="rm193-up-next-when";
      const date=row.starts_at||row.item_date;
      when.textContent=date?formatDate(date,Boolean(row.starts_at)):"Upcoming";

      const copy=document.createElement("div");
      const h=document.createElement("strong");
      h.textContent=row.title||title(row.item_type||"upcoming");
      const meta=document.createElement("span");
      meta.textContent=title(row.item_type||"item");
      copy.append(h,meta);

      item.append(when,copy);
      if(row.location_url){
        const a=document.createElement("a");
        a.href=row.location_url;
        a.target="_blank";
        a.rel="noopener noreferrer";
        a.textContent="Open →";
        item.append(a);
      }
      list.append(item);
    });
  }

  function renderWeeklyProgressStory(story,fallback){
    if(!homeVNextEnabled||!story){
      renderWeeklySummary(fallback);
      return;
    }

    const target=el("rm-weekly-summary");
    target.replaceChildren();

    const headline=document.createElement("div");
    headline.className="rm193-week-story";
    const h=document.createElement("strong");
    h.textContent=story.summary_headline||"Your week at a glance.";
    const p=document.createElement("span");
    p.textContent=story.comparison_text||"Keep building consistency one action at a time.";
    headline.append(h,p);
    target.append(headline);

    [
      ["Plan Completion",story.plan_completion_7d===null||story.plan_completion_7d===undefined?"—":Math.round(Number(story.plan_completion_7d))+"%"],
      ["Habit Check-Ins",story.habit_checkins||0],
      ["Workouts",story.workouts_completed||0],
      ["Meals",story.meals_completed||0],
      ["Goals Completed",story.goals_completed||0],
      ["Achievements",story.achievements_unlocked||0]
    ].forEach(([label,value])=>{
      const item=document.createElement("div");
      item.className="rm170-week-stat";
      const s=document.createElement("span");
      s.textContent=label;
      const b=document.createElement("strong");
      b.textContent=String(value);
      item.append(s,b);
      target.append(item);
    });
  }

  function renderAttentionCenter(context){
    const list=el("rm-attention-list");
    list.replaceChildren();
    const items=[];
    const nextBest=homeVNextEnabled&&Array.isArray(context.nextBestActions)?context.nextBestActions:[];
    const nextTypes=new Set(nextBest.map((row)=>row.action_type));
    const agreements=(context.agreements||[]).filter((r)=>!["signed","waived"].includes(r.status));
    const unread=(context.conversations||[]).reduce((sum,r)=>sum+Number(r.unread_count||0),0);
    const overdue=Number(context.assignmentSummary?.overdue_count||0);
    const family=(context.familyRequests||[]).filter((r)=>["submitted","in_review"].includes(r.status)).length;
    const billing=context.billing||null;
    const unreadNotifications=(context.notifications||[]).filter((r)=>r.status==="unread").length;

    if(agreements.length)items.push({priority:1,title:"Agreement Action Needed",detail:agreements.length+" agreement"+(agreements.length===1?"":"s")+" waiting for your review or signature.",target:".rm139-agreements-card",urgent:true});
    if(billing&&(billing.status==="past_due"||Number(billing.failed_payment_count||0)>0))items.push({priority:2,title:"Billing Needs Attention",detail:"There is a billing item that needs to be reviewed.",target:"#rm-billing-card",urgent:true});

    nextBest.forEach((row)=>items.push({
      priority:10+Number(row.priority_rank||100),
      title:row.title||"Next Action",
      detail:row.description||"A ReVitalized action is ready for you.",
      target:homeVNextTarget(row.action_type),
      urgent:Number(row.priority_rank||100)<=20
    }));

    if(overdue&&!nextTypes.has("assignment_overdue"))items.push({priority:25,title:"Overdue Coach Assignment",detail:overdue+" assignment"+(overdue===1?" is":"s are")+" overdue.",target:"#rm-assignments",urgent:true});
    if(unread)items.push({priority:90,title:"Unread Coaching Messages",detail:unread+" unread message"+(unread===1?"":"s")+" from your ReVitalized conversations.",target:".rm120-message-grid"});
    if(family)items.push({priority:95,title:"Family Hub Request",detail:family+" household request"+(family===1?" is":"s are")+" currently being reviewed.",target:"#rm-family-hub-card"});
    if(unreadNotifications)items.push({priority:100,title:"New Notifications",detail:unreadNotifications+" notification"+(unreadNotifications===1?"":"s")+" need your attention.",target:".rm120-message-grid"});

    items.sort((a,b)=>a.priority-b.priority||a.title.localeCompare(b.title));
    el("rm-attention-count").textContent=items.length+" Item"+(items.length===1?"":"s");

    if(!items.length){
      list.innerHTML='<div class="rm187-attention-clear">You are caught up. No urgent member actions are waiting right now.</div>';
      return;
    }

    items.slice(0,8).forEach((entry)=>{
      const button=document.createElement("button");
      button.type="button";
      button.className="rm187-attention-item"+(entry.urgent?" urgent":"");
      button.dataset.memberJump=entry.target;
      const dot=document.createElement("span");
      dot.className="dot";
      const copy=document.createElement("div");
      const h=document.createElement("strong");
      h.textContent=entry.title;
      const p=document.createElement("span");
      p.textContent=entry.detail;
      copy.append(h,p);
      const open=document.createElement("b");
      open.textContent="Open →";
      button.append(dot,copy,open);
      list.append(button);
    });
  }

  function renderProgramHub(access){
    const target=el("rm-program-hub");target.replaceChildren();
    const features=[
      ["Coaching",Boolean(access?.private_coaching_enabled||access?.group_coaching_enabled),".rm183-coaching-hub-card","Sessions, assignments and direct coaching support"],
      ["Community",Boolean(access?.community_enabled),".rm126-community-card","Member spaces, encouragement and shared wins"],
      ["Courses",Boolean(access?.courses_enabled),".rm185-learning-progress-card","Courses, lessons and learning progress"],
      ["Nutrition",Boolean(access?.nutrition_enabled),"#rm-nutrition-card","Meal plans, meals and grocery support"],
      ["Fitness",Boolean(access?.fitness_enabled),"#rm-fitness-card","Workout plans and fitness assignments"],
      ["Challenges",Boolean(access?.challenges_enabled),".rm124-challenges-card","Accountability challenges and points"],
      ["Ask ReVitalized",Boolean(access?.ask_revitalized_enabled),"#rm-ask-revitalized-card","Program guidance and coaching escalation"],
      ["Family Hub",Boolean(access?.family_hub_enabled),"#rm-family-hub-card","Household profiles and family requests"],
      ["ReFuel",Boolean(access?.refuel_enabled),"#rm-refuel-card","Your ReFuel program access"],
      ["Ambassador Center",Boolean(access?.ambassador_center_enabled),"#rm-referral-card","Referrals, impact and rewards"],
      ["Biometrics",Boolean(access?.biometrics_enabled),".rm123-health-card","Connected health and wearable progress"]
    ].filter(item=>item[1]);

    el("rm-program-hub-count").textContent=features.length+" Feature"+(features.length===1?"":"s");
    if(!features.length){
      target.innerHTML='<div class="rm112-empty">Your active program features will appear here as access is activated.</div>';
      return;
    }
    features.forEach(([name,_enabled,selector,detail])=>{
      const card=document.createElement("button");card.type="button";card.className="rm187-program-feature";card.dataset.memberJump=selector;
      const tag=document.createElement("span");tag.textContent="Included";
      const h=document.createElement("strong");h.textContent=name;
      const p=document.createElement("small");p.textContent=detail;
      card.append(tag,h,p);target.append(card);
    });
  }

  function renderMembershipOverview(row){
    const target=el("rm-membership-overview");target.replaceChildren();
    if(!row){
      target.innerHTML='<div class="rm112-empty">Membership details are still being prepared.</div>';
      return;
    }
    el("rm-membership-overview-status").textContent=title(row.membership_status||row.access_status||"active");
    const amount=row.amount_cents!==null&&row.amount_cents!==undefined
      ?moneyFromCents(row.amount_cents,row.currency)
      :"Personalized";
    const items=[
      ["Program",row.program_name||"ReVitalized"],
      ["Program Type",title(row.program_type||"membership")],
      ["Billing",row.billing_choice?title(row.billing_choice):amount],
      ["Active Benefits",row.active_entitlements||0],
      ["Learning",String(Number(row.course_count||0))+" Courses · "+String(Number(row.resource_count||0))+" Resources"]
    ];
    items.forEach(([label,value])=>{
      const card=document.createElement("div");
      const s=document.createElement("span");s.textContent=label;
      const v=document.createElement("strong");v.textContent=String(value);
      card.append(s,v);target.append(card);
    });
  }

  function renderJourneyMilestones(row){
    const target=el("rm-journey-milestones");target.replaceChildren();
    if(!row){
      target.innerHTML='<div class="rm112-empty">Your journey milestones will appear as your ReVitalized path progresses.</div>';
      return;
    }
    el("rm-journey-stage-chip").textContent=title(row.lifecycle_stage||"active");
    const milestones=[
      ["Vitality Assessment",row.vitality_status,row.vitality_completion],
      ["Enrollment",row.enrollment_status,row.enrollment_completion],
      ["Webinar",row.webinar_status,row.webinar_status==="attended"?100:(row.webinar_status?50:0)],
      ["Membership",row.lifecycle_stage==="active_client"||row.lifecycle_stage==="member"?"complete":row.lifecycle_stage,row.lifecycle_stage==="active_client"||row.lifecycle_stage==="member"?100:50]
    ];
    milestones.forEach(([label,state,progress])=>{
      const pct=Math.max(0,Math.min(100,Number(progress||0)));
      const card=document.createElement("div");
      card.className="rm188-milestone "+(pct>=100?"complete":pct>0?"in-progress":"");
      const h=document.createElement("strong");h.textContent=label;
      const s=document.createElement("span");s.textContent=state?title(state):"Not Started";
      const b=document.createElement("b");b.textContent=pct+"%";
      card.append(h,s,b);target.append(card);
    });
  }

  function renderFamilyHubSummary(row){
    const target=el("rm-family-summary");target.replaceChildren();
    if(!row){return;}
    const items=[
      ["Active Members",row.active_members||0],
      ["Additional Members",row.additional_members||0],
      ["Children / Minors",row.minors||0],
      ["Family Goals",row.active_family_goals||0]
    ];
    items.forEach(([label,value])=>{
      const card=document.createElement("div");
      const s=document.createElement("span");s.textContent=label;
      const v=document.createElement("strong");v.textContent=String(value);
      card.append(s,v);target.append(card);
    });
  }

  function renderCompanionSummary(row){
    const target=el("rm-ask-activity-summary");target.replaceChildren();
    if(!row){
      target.innerHTML='<div class="rm112-empty">Ask ReVitalized activity will appear here after your first question.</div>';
      return;
    }
    const items=[
      ["Questions",row.total_questions||0],
      ["Processing",row.processing_count||0],
      ["Coach Review",row.coach_review_count||0],
      ["Answered",row.answered_count||0]
    ];
    items.forEach(([label,value])=>{
      const card=document.createElement("div");
      const s=document.createElement("span");s.textContent=label;
      const v=document.createElement("strong");v.textContent=String(value);
      card.append(s,v);target.append(card);
    });
  }

  function renderAppHome(row){
    const metrics=el("rm-app-home-metrics");
    const focus=el("rm-app-home-focus");
    metrics.replaceChildren();focus.replaceChildren();
    const items=[
      ["Active Goals",row?.active_goals||0],
      ["Active Habits",row?.active_habits||0],
      ["Challenges",row?.active_challenges||0],
      ["Active Courses",row?.active_courses||0],
      ["Course Progress",(row?.average_course_progress||0)+"%"]
    ];
    items.forEach(([label,value])=>{
      const card=document.createElement("div");
      const s=document.createElement("span");s.textContent=label;
      const v=document.createElement("strong");v.textContent=String(value);
      card.append(s,v);metrics.append(card);
    });
    el("rm-home-notification-chip").textContent=String(Number(row?.unread_notifications||0))+" Notifications";

    const focusItems=[
      ["Continue Course",row?.continue_course_title,".rm185-learning-progress-card"],
      ["Next Workout",row?.next_workout_title,"#rm-fitness-card"],
      ["Next Meal",row?.next_meal_title,"#rm-nutrition-card"]
    ];
    focusItems.forEach(([label,value,target])=>{
      if(!value)return;
      const button=document.createElement("button");button.type="button";
      button.dataset.memberJump=target;
      const s=document.createElement("span");s.textContent=label;
      const v=document.createElement("strong");v.textContent=value;
      button.append(s,v);focus.append(button);
    });
    if(!focus.children.length){
      focus.innerHTML='<div class="rm112-empty">Your next course, meal and workout priorities will appear here as they are assigned.</div>';
    }
  }

  function renderProgressSnapshot(row){
    const target=el("rm-progress-snapshot");target.replaceChildren();
    const items=[
      ["Active Goals",row?.active_goals||0],
      ["Goals Completed",row?.completed_goals||0],
      ["Habit Check-Ins · 7 Days",row?.habit_checkins_last_7_days||0],
      ["Active Challenges",row?.active_challenges||0],
      ["Challenge Points",row?.challenge_points||0],
      ["Workouts · 30 Days",row?.workouts_completed_30d||0],
      ["Meals · 30 Days",row?.meals_completed_30d||0],
      ["Meal Adherence",row?.meal_adherence_30d!==null&&row?.meal_adherence_30d!==undefined?Math.round(Number(row.meal_adherence_30d))+"%":"—"]
    ];
    items.forEach(([label,value])=>{
      const card=document.createElement("div");
      const s=document.createElement("span");s.textContent=label;
      const v=document.createElement("strong");v.textContent=String(value);
      card.append(s,v);target.append(card);
    });
    el("rm-progress-last-updated").textContent=row?.last_progress_at
      ?"Updated "+formatDate(row.last_progress_at,true)
      :"Progress Ready";
  }

  function openSessionPrep(row){
    activeSessionPrep=row;
    el("rm-session-prep-title").textContent="Prepare for Session "+(row.session_number||"");
    el("rm-session-prep-meta").textContent=[
      row.coach_name?"With "+row.coach_name:null,
      row.scheduled_start?formatDate(row.scheduled_start,true):null,
      row.format?title(row.format):null
    ].filter(Boolean).join(" · ");
    el("rm-session-agenda").value=row.client_agenda||"";
    showStatus(el("rm-session-prep-status"),"");
    el("rm-session-prep-modal").classList.remove("hidden");
    el("rm-session-prep-modal").setAttribute("aria-hidden","false");
    el("rm-session-agenda").focus();
  }

  function closeSessionPrep(){
    activeSessionPrep=null;
    el("rm-session-prep-modal").classList.add("hidden");
    el("rm-session-prep-modal").setAttribute("aria-hidden","true");
    showStatus(el("rm-session-prep-status"),"");
  }

  async function saveSessionPrep(event){
    event.preventDefault();
    if(!activeSessionPrep)return;
    const status=el("rm-session-prep-status");
    showStatus(status,"Saving your session agenda...");
    const {data,error}=await client.rpc("update_my_session_agenda",{
      p_session_id:activeSessionPrep.session_id,
      p_client_agenda:el("rm-session-agenda").value.trim()||null
    });
    if(error||data!==true){
      showStatus(status,error?.message||"Your session agenda could not be saved.","error");
      return;
    }
    showStatus(status,"Session agenda saved for your coach.","success");
    await loadDashboard();
    window.setTimeout(closeSessionPrep,500);
  }

  function renderSessionHistory(rows){
    const target=el("rm-session-history");target.replaceChildren();
    el("rm-session-history-count").textContent=rows.length+" Sessions";
    if(!rows.length){
      target.innerHTML='<div class="rm112-empty">Your coaching session history will appear here.</div>';
      return;
    }
    rows.forEach(row=>{
      const item=document.createElement("div");item.className="rm185-session-row";
      const main=document.createElement("div");
      const titleEl=document.createElement("strong");
      titleEl.textContent="Session "+(row.session_number||"")+" · "+(row.coach_name||"ReVitalized Coach");
      const meta=document.createElement("span");
      meta.textContent=[row.scheduled_start?formatDate(row.scheduled_start,true):null,row.format?title(row.format):null].filter(Boolean).join(" · ");
      main.append(titleEl,meta);
      const state=document.createElement("span");state.textContent=title(row.status||"scheduled");
      const action=document.createElement("div");action.className="rm187-session-row-actions";
      if(["scheduled","confirmed","requested"].includes(row.status)){
        const prep=document.createElement("button");prep.type="button";prep.textContent=row.client_agenda?"Edit Agenda":"Prepare";
        prep.addEventListener("click",()=>openSessionPrep(row));action.append(prep);
      }
      if(row.location_url&&["scheduled","confirmed"].includes(row.status)){
        const link=document.createElement("a");link.href=row.location_url;link.target="_blank";link.rel="noopener noreferrer";link.textContent="Join Session";action.append(link);
      }
      item.append(main,state,action);target.append(item);
    });
  }

  function renderCourseProgress(rows){
    const target=el("rm-learning-progress");target.replaceChildren();
    const active=rows.filter(r=>r.status!=="completed");
    el("rm-learning-progress-chip").textContent=active.length+" Active";
    if(!rows.length){
      target.innerHTML='<div class="rm112-empty">Your course progress will appear here when learning is assigned.</div>';
      return;
    }
    rows.forEach(row=>{
      const item=document.createElement("div");item.className="rm185-learning-row";
      const main=document.createElement("div");
      const titleEl=document.createElement("strong");titleEl.textContent=row.course_title||"ReVitalized Course";
      const meta=document.createElement("span");
      meta.textContent=String(row.completed_lessons||0)+" of "+String(row.required_lessons||0)+" required lessons completed";
      main.append(titleEl,meta);
      const progress=document.createElement("div");progress.className="rm185-learning-meta";
      const label=document.createElement("span");label.textContent=String(row.progress_percent||0)+"%";
      const bar=document.createElement("div");bar.className="rm185-learning-progressbar";
      const fill=document.createElement("i");fill.style.width=Math.max(0,Math.min(100,Number(row.progress_percent||0)))+"%";bar.append(fill);
      progress.append(label,bar);
      const state=document.createElement("span");state.textContent=title(row.status||"active");
      item.append(main,progress,state);target.append(item);
    });
  }

  function applyMemberAccess(access){
    const rules=[
      ['[data-member-jump=".rm116-wellness-grid"]',Boolean(access?.nutrition_enabled||access?.fitness_enabled)],
      ['[data-member-jump=".rm119-learning-grid"]',Boolean(access?.courses_enabled)],
      ['[data-member-jump=".rm126-community-card"]',Boolean(access?.community_enabled)],
      ['[data-member-jump="#rm-ask-revitalized-card"]',Boolean(access?.ask_revitalized_enabled)],
      ['[data-member-jump="#rm-family-hub-card"]',Boolean(access?.family_hub_enabled)],
      ['[data-member-jump="#rm-refuel-card"]',Boolean(access?.refuel_enabled)],
      ['[data-member-jump="#rm-referral-card"]',Boolean(access?.ambassador_center_enabled)],
      ['[data-member-screen="meal-plans"]',Boolean(access?.nutrition_enabled)],
      ['[data-member-screen="recipes"]',Boolean(access?.nutrition_enabled)],
      ['[data-member-screen="workouts"]',Boolean(access?.fitness_enabled)],
      ['[data-member-screen="courses"]',Boolean(access?.courses_enabled)],
      ['[data-member-screen="community"]',Boolean(access?.community_enabled)],
      ['[data-member-screen="ai-coach"]',Boolean(access?.ask_revitalized_enabled)],
      ['[data-member-screen="family"]',Boolean(access?.family_hub_enabled)],
      ['[data-member-screen="refuel"]',Boolean(access?.refuel_enabled)],
      ['[data-member-screen="ambassador"]',Boolean(access?.ambassador_center_enabled)],
      ['#rm-home-health-overview [data-member-screen="meal-plans"]',Boolean(access?.nutrition_enabled)],
      ['#rm-home-health-overview [data-member-screen="recipes"]',Boolean(access?.nutrition_enabled)],
      ['#rm-home-health-overview [data-member-screen="workouts"]',Boolean(access?.fitness_enabled)]
    ];
    rules.forEach(([selector,allowed])=>{
      document.querySelectorAll(selector).forEach(node=>node.classList.toggle("rm185-feature-hidden",!allowed));
    });

    if(document.querySelector('.rm210-sidebar-nav [data-member-screen].active.rm185-feature-hidden')){
      setMemberScreen("home",{scroll:false});
    }
  }

  function renderJourneyCard(journey,error=null){
    if(error){
      el("rm-progress-chip").textContent="—";
      el("rm-progress-bar").style.width="0%";
      el("rm-next-step").textContent="Journey details are temporarily unavailable.";
      el("rm-next-due").textContent="Your other member features are still available.";
      el("rm-continue-journey").disabled=true;
      return;
    }
    if(journey){
      el("rm-progress-chip").textContent=Number(journey.progress_percent||0)+"%";
      el("rm-progress-bar").style.width=Math.max(0,Math.min(100,Number(journey.progress_percent||0)))+"%";
      el("rm-next-step").textContent=journey.current_step_name||"Journey complete";
      el("rm-next-due").textContent=journey.current_step_due_at
        ?"Due "+formatDate(journey.current_step_due_at,true)
        :title(journey.journey_status);
      el("rm-continue-journey").disabled=false;
      return;
    }
    el("rm-progress-chip").textContent="Complete";
    el("rm-progress-bar").style.width="100%";
    el("rm-next-step").textContent="Your current onboarding journey is complete.";
    el("rm-next-due").textContent="";
    el("rm-continue-journey").disabled=true;
  }

  async function loadJourneyEnhancement(loadSequence){
    const result=await client.from("my_member_journey").select("*").maybeSingle();
    if(loadSequence!==dashboardLoadSequence)return;
    if(result.error){
      console.warn("Optional member module unavailable:","my_member_journey",result.error.message);
      renderJourneyCard(null,result.error);
      return;
    }
    renderJourneyCard(result.data||null);
  }

  async function loadHomeVNextEnhancements(loadSequence,attentionContext,weeklyFallback){
    const flagResult=await client
      .from("app_runtime_config")
      .select("config_value")
      .eq("config_key","feature_member_home_vnext")
      .eq("active",true)
      .maybeSingle();
    if(loadSequence!==dashboardLoadSequence)return;
    homeVNextEnabled=Boolean(!flagResult.error&&flagResult.data?.config_value===true);
    if(!homeVNextEnabled){
      renderUpNext([]);
      return;
    }

    const [nextBestResult,upNextResult,weeklyStoryResult]=await Promise.all([
      client.from("my_next_best_actions").select("*").order("action_order"),
      client.from("my_up_next").select("*").limit(5),
      client.from("my_weekly_progress_story").select("*").maybeSingle()
    ]);
    [
      ["my_next_best_actions",nextBestResult],
      ["my_up_next",upNextResult],
      ["my_weekly_progress_story",weeklyStoryResult]
    ].forEach(([name,result])=>{
      if(result.error)console.warn("Home vNext optional read unavailable:",name,result.error.message);
    });

    if(loadSequence!==dashboardLoadSequence)return;

    renderAttentionCenter({
      ...attentionContext,
      nextBestActions:nextBestResult.error?[]:(nextBestResult.data||[])
    });
    renderUpNext(upNextResult.error?[]:(upNextResult.data||[]));
    renderWeeklyProgressStory(
      weeklyStoryResult.error?null:(weeklyStoryResult.data||null),
      weeklyFallback
    );
  }

  async function loadDeferredMemberModules(loadSequence,context){
    const [
      householdResult,
      goalsResult,
      habitsResult,
      assignmentsResult,
      progressResult,
      metricsResult,
      templateResult,
      mealPlanResult,
      mealsResult,
      fitnessPlanResult,
      workoutsResult,
      groceryResult,
      coursesResult,
      resourcesResult,
      challengesResult,
      healthConnectionsResult,
      communitySpacesResult,
      communityFeedResult,
      refuelResult,
      documentsResult,
      coachingEntitlementsResult,
      companionTypesResult,
      companionRequestsResult,
      companionFeedbackResult,
      healthPermissionsResult,
      healthSnapshotResult,
      healthMetricConfigResult
    ]=await Promise.all([
      client.from("my_household").select("*").order("is_primary",{ascending:false}),
      client.from("my_goals").select("*"),
      client.from("my_habits").select("*"),
      client.from("my_client_assignments").select("*"),
      client.from("my_recent_progress").select("*").limit(8),
      client.from("progress_metric_catalog").select("*").eq("active",true).order("display_order"),
      client.from("checkin_templates").select("*").eq("template_key","weekly-revitalized-checkin").eq("active",true).maybeSingle(),
      client.from("my_active_meal_plan").select("*").maybeSingle(),
      client.from("my_upcoming_meals").select("*"),
      client.from("my_active_fitness_plan").select("*").maybeSingle(),
      client.from("my_upcoming_workouts").select("*"),
      client.from("my_grocery_list").select("*"),
      client.from("my_courses").select("*"),
      client.from("my_resources").select("*"),
      client.from("my_challenges").select("*"),
      client.from("my_health_connection_center").select("*").order("provider_name"),
      client.from("my_community_spaces").select("*"),
      client.from("my_community_feed").select("*"),
      client.from("my_refuel_access").select("*").limit(1).maybeSingle(),
      client.from("my_documents").select("*"),
      client.from("my_coaching_entitlements").select("*"),
      client.from("my_companion_question_types").select("*").order("sort_order"),
      client.from("my_companion_requests").select("*").limit(20),
      client.from("my_companion_feedback").select("*").limit(20),
      client.from("my_health_metric_permissions").select("*").order("provider_name").order("display_order"),
      client.from("my_health_data_snapshot").select("*").order("label"),
      client.rpc("get_my_health_metric_configuration")
    ].map(request=>Promise.resolve(request).catch(()=>({data:null,error:{message:"Temporarily unavailable"}}))));

    const results=[
      ["my_household",householdResult],
      ["my_goals",goalsResult],
      ["my_habits",habitsResult],
      ["my_client_assignments",assignmentsResult],
      ["my_recent_progress",progressResult],
      ["progress_metric_catalog",metricsResult],
      ["checkin_templates",templateResult],
      ["my_active_meal_plan",mealPlanResult],
      ["my_upcoming_meals",mealsResult],
      ["my_active_fitness_plan",fitnessPlanResult],
      ["my_upcoming_workouts",workoutsResult],
      ["my_grocery_list",groceryResult],
      ["my_courses",coursesResult],
      ["my_resources",resourcesResult],
      ["my_challenges",challengesResult],
      ["my_health_connection_center",healthConnectionsResult],
      ["my_community_spaces",communitySpacesResult],
      ["my_community_feed",communityFeedResult],
      ["my_refuel_access",refuelResult],
      ["my_documents",documentsResult],
      ["my_coaching_entitlements",coachingEntitlementsResult],
      ["my_companion_question_types",companionTypesResult],
      ["my_companion_requests",companionRequestsResult],
      ["my_companion_feedback",companionFeedbackResult],
      ["my_health_metric_permissions",healthPermissionsResult],
      ["my_health_data_snapshot",healthSnapshotResult],
      ["get_my_health_metric_configuration",healthMetricConfigResult]
    ];
    // Deferred member module unavailable: retain section-local empty states,
    // without putting private backend errors or identifiers in the console.
    if(results.some(([,r])=>["401","PGRST301","PGRST303"].includes(String(r.error?.status||r.error?.code)))){
      if(loadSequence===dashboardLoadSequence)showOnly("rm-denied");
      return;
    }

    if(loadSequence!==dashboardLoadSequence)return;

    renderHousehold(householdResult.error?[]:(householdResult.data||[]),context.householdType,context.hasFamilyHub);
    void loadFamilyConsentCenter().catch(()=>{});
    renderGoals(goalsResult.error?[]:(goalsResult.data||[]));
    renderHabits(habitsResult.error?[]:(habitsResult.data||[]));
    renderAssignments(assignmentsResult.error?[]:(assignmentsResult.data||[]));
    renderChallenges(challengesResult.error?[]:(challengesResult.data||[]));
    renderCourses(coursesResult.error?[]:(coursesResult.data||[]));
    renderResources(resourcesResult.error?[]:(resourcesResult.data||[]));
    renderMealPlan(
      mealPlanResult.error?null:(mealPlanResult.data||null),
      mealsResult.error?[]:(mealsResult.data||[]),
      groceryResult.error?[]:(groceryResult.data||[])
    );
    renderFitnessPlan(
      fitnessPlanResult.error?null:(fitnessPlanResult.data||null),
      workoutsResult.error?[]:(workoutsResult.data||[])
    );
    renderCoachingEntitlements(coachingEntitlementsResult.error?[]:(coachingEntitlementsResult.data||[]));
    renderDocuments(documentsResult.error?[]:(documentsResult.data||[]));
    renderRefuel(refuelResult.error?null:(refuelResult.data||null));
    renderCommunity(
      communitySpacesResult.error?[]:(communitySpacesResult.data||[]),
      communityFeedResult.error?[]:(communityFeedResult.data||[])
    );
    renderHealthConnections(
      healthConnectionsResult.error?[]:(healthConnectionsResult.data||[]),
      healthPermissionsResult.error?[]:(healthPermissionsResult.data||[]),
      healthSnapshotResult.error?[]:(healthSnapshotResult.data||[])
    );
    latestCompanionQuestionTypes=companionTypesResult.error?[]:(companionTypesResult.data||[]);
    latestCompanionRequests=companionRequestsResult.error?[]:(companionRequestsResult.data||[]);
    latestCompanionFeedback=companionFeedbackResult.error?[]:(companionFeedbackResult.data||[]);
    renderAskReVitalized(
      latestCompanionQuestionTypes,
      latestCompanionRequests,
      context.askEnabled,
      latestCompanionFeedback
    );

    memberHealthMetricConfig=healthMetricConfigResult.error?[]:(healthMetricConfigResult.data||[]);
    memberHealthMetricConfigLoaded=!healthMetricConfigResult.error;
    metricCatalog=metricsResult.error?[]:(metricsResult.data||[]);
    renderMetricOptions();
    renderRecentProgress(progressResult.error?[]:(progressResult.data||[]));
    renderHealthProgressOverview();

    checkinTemplate=templateResult.error?null:(templateResult.data||null);
    checkinFields=[];
    if(checkinTemplate?.id){
      const {data:fields,error:fieldError}=await client
        .from("checkin_template_fields")
        .select("*")
        .eq("template_id",checkinTemplate.id)
        .order("display_order");
      if(loadSequence!==dashboardLoadSequence)return;
      if(fieldError){
        // Optional weekly check-in fields unavailable: leave the form disabled.
      }else{
        checkinFields=fields||[];
      }
    }
    if(loadSequence!==dashboardLoadSequence)return;
    await renderCheckinForm();
  }

  // Invalidate ownership before any asynchronous access check. Optional loaders
  // use the same generation, so an old account cannot repopulate private DOM.
  function clearMemberPrivateState(){
    closeCourse();
    pendingLessonWrite=Promise.resolve();
    const sequence=++dashboardLoadSequence;
    currentMember=null;currentHealthContext=null;
    window.RA_MEMBER_NUTRITION_ENABLED=false;
    document.dispatchEvent(new CustomEvent("ra:member-access-reset"));
    homeHealthSnapshot=[];homeRecentProgress=[];homeHealthTrendSeries=new Map();
    latestGoalRows=[];goalProgressById=new Map();metricCatalog=[];
    memberHealthMetricConfig=[];memberHealthMetricConfigLoaded=false;
    healthPermissionRows=[];activeHealthProvider=null;activeSessionPrep=null;
    latestHouseholdRows=[];familyConsentRows=[];familySharingRows=[];familyHubEnabled=false;
    checkinTemplate=null;checkinFields=[];
    currentFamilyTarget=null;pendingProgressRequestId=null;pendingProgressPayloadKey=null;pendingProgressRecordedAt=null;
    pendingGoalRequestId=null;pendingGoalPayloadKey=null;pendingHabitRequestId=null;pendingHabitPayloadKey=null;
    latestCalendarRows=[];latestCompanionRequests=[];latestCompanionFeedback=[];
    for(const id of [
      "rm-member-name","rm-first-name","rm-program-name","rm-sidebar-program",
      "rm-goals","rm-habits","rm-goal-history","rm-habit-history","rm-recent-progress","rm-progress-snapshot",
      "rm-progress-achievements","rm-progress-trends","rm-progress-photos-list",
      "rm-health-connections","rm-health-data-snapshot","rm-health-trends-grid",
      "rm-health-permission-list","rm-health-permissions-copy","rm-checkin-fields",
      "rm-health-progress-metrics","rm-health-feature-chart","rm-health-feature-value",
      "rm-health-feature-meta","rm-health-feature-period","rm-home-health-metrics",
      "rm-session-history","rm-session-prep-meta","rm-coach","rm-assignments",
      "rm-coaching-momentum","rm-coaching-requests","rm-appointment",
      "rm-household","rm-family-consent-list","rm-family-sharing-list",
      "rm-family-summary","rm-family-calendar-list","rm-family-requests",
      "rm-hub-coach","rm-hub-open-assignments","rm-hub-due-soon","rm-hub-overdue",
      "rm-progress-last-updated","rm-goal-active-count","rm-habit-active-count",
      "rm-progress-metric","rm-progress-unit","rm-progress-status","rm-checkin-state",
      "rm-health-permissions-status","rm-goal-status","rm-habit-status",
      "rm-today-habits","rm-today-focus","rm-home-health-status","rm-home-health-source"
    ])el(id)?.replaceChildren();
    el("rm-dashboard").classList.add("hidden");
    document.querySelectorAll('#rm-dashboard input:not([type="button"]):not([type="submit"]), #rm-dashboard textarea').forEach(input=>{
      if(input.type==="checkbox"||input.type==="radio")input.checked=false;
      else input.value="";
    });
    document.querySelectorAll('#rm-dashboard [id$="-modal"]').forEach(modal=>{
      modal.classList.add("hidden");modal.setAttribute("aria-hidden","true");
    });
    return sequence;
  }

  async function loadDashboard() {
    const loadSequence=clearMemberPrivateState();
    try {
    const {data:lifecycle,error:lifecycleError}=await client.rpc("member_paid_access_allowed");
    if(loadSequence!==dashboardLoadSequence)return;
    if(lifecycleError)throw lifecycleError;
    if(lifecycle!==true){showOnly("rm-denied");return;}
    homeVNextEnabled=false;
    memberHealthMetricConfig=[];
    memberHealthMetricConfigLoaded=false;
    progressVNextEnabled=false;
    coachingVNextEnabled=false;
    familyVNextEnabled=false;
    privacyCenterEnabled=false;
    progressPhotosVNextEnabled=false;
    progressPhotoUploadEnabled=false;
    progressPhotoPendingRequestId=null;
    calendarVNextEnabled=false;
    healthTrendsVNextEnabled=false;
    homeHealthTrendSeries=new Map();
    notificationRoutingVNextEnabled=false;
    calendarFilter="all";
    latestCalendarRows=[];
    goalProgressById=new Map();
    latestGoalRows=[];
    latestCompanionQuestionTypes=[];
    latestCompanionRequests=[];
    latestCompanionFeedback=[];
    pendingProgressRequestId=null;
    pendingProgressPayloadKey=null;
    pendingProgressRecordedAt=null;
    const [
      bootstrapResult,
      dashboardResult,
      entitlementsResult
    ]=await Promise.all([
      client.from("my_app_bootstrap_v2").select("*").single(),
      client.from("my_member_dashboard").select("*").maybeSingle(),
      client.from("my_member_entitlements").select("*").order("label")
    ]);

    if(loadSequence!==dashboardLoadSequence)return;
    const requiredResults=[
      ["my_app_bootstrap_v2",bootstrapResult],
      ["my_member_dashboard",dashboardResult],
      ["my_member_entitlements",entitlementsResult]
    ];
    const failed=requiredResults.find(([,result])=>result.error);
    if(failed?.[1]?.error)throw failed[1].error;

    const boot=bootstrapResult.data||{};
    const packed=(data)=>({data:data??null,error:null});
    const packedList=(data)=>({data:Array.isArray(data)?data:[],error:null});

    const appointmentResult=packed(boot.upcoming_appointment);
    const coachResult=packed(boot.coach);
    const conversationsResult=packedList(boot.message_threads);
    const notificationsResult=packedList(boot.recent_notifications);
    const notificationPrefsResult=packed(boot.notification_preferences);
    const ambassadorResult=packed(boot.ambassador);
    const referralActivityResult=packedList(boot.referral_activity);
    const coachingRequestsResult=packedList(boot.coaching_requests);
    const assignmentSummaryResult=packed(boot.assignment_summary);
    const coachingHubResult=packed(boot.coaching_hub);
    const billingResult=packed(boot.billing);
    const agreementsResult=packedList(boot.agreements);
    const dailyActionsResult=packed(boot.daily_actions);
    const weeklySummaryResult=packed(boot.weekly_summary);
    const activityTimelineResult=packedList(boot.activity_timeline);
    const familyRequestsResult=packedList(boot.family_requests);
    const memberProfileResult=packed(boot.member_profile);
    const appHomeResult=packed(boot.home);
    const appAccessResult=packed(boot.access);
    const progressSnapshotResult=packed(boot.progress_snapshot);
    const coachingSessionsResult=packedList(boot.coaching_sessions);
    const courseProgressResult=packedList(boot.course_progress);
    const invoicesResult=packedList(boot.invoices);
    const paymentHistoryResult=packedList(boot.payment_history);
    const journeyStatusResult=packed(boot.journey_status);
    const familyHubSummaryResult=packed(boot.family_hub);
    const companionSummaryResult=packed(boot.companion_summary);
    const membershipOverviewResult=packed(boot.membership_overview);

    const member = dashboardResult.data;
    currentMember = member || null;
    if (!member || member.access_status !== "active") {
      showOnly("rm-denied");
      return;
    }

    el("rm-member-name").textContent = [member.first_name,member.last_name].filter(Boolean).join(" ");
    el("rm-first-name").textContent = member.first_name || "there";
    el("rm-program-name").textContent = member.program_name || "ReVitalized Academy";
    if(el("rm-sidebar-program"))el("rm-sidebar-program").textContent=member.program_name || "ReVitalized Academy";
    el("rm-membership-status").textContent =
      title(member.membership_status || "active") +
      (member.commitment_ends_at ? " · Initial commitment through " + formatDate(member.commitment_ends_at) : "");
    el("rm-program-copy").textContent =
      "Your " + (member.program_name || "ReVitalized") + " membership, household access and next steps are connected here.";

    const profile=memberProfileResult.data||member;
    el("rm-profile-first").value=profile?.first_name||"";
    el("rm-profile-last").value=profile?.last_name||"";
    el("rm-profile-email").value=profile?.email||member.email||"";
    el("rm-profile-phone").value=profile?.phone||"";
    el("rm-profile-city").value=profile?.city||"";
    el("rm-profile-state").value=profile?.state||"";
    el("rm-profile-country").value=profile?.country||"";
    el("rm-account-email-state").textContent="Current Email";
    renderAppHome(appHomeResult.data||null);
    applyMemberAccess(appAccessResult.data||null);
    renderProgressSnapshot(progressSnapshotResult.data||null);
    renderSessionHistory(coachingSessionsResult.data||[]);
    renderCourseProgress(courseProgressResult.data||[]);
    renderCoachingRequests(coachingRequestsResult.data||[]);
    renderCoachingHub(assignmentSummaryResult.data||null,coachingHubResult.data||null);
    renderAgreements(agreementsResult.data||[]);
    renderBilling(billingResult.data||null,invoicesResult.data||[],paymentHistoryResult.data||[]);
    renderReferralSummary(ambassadorResult.data||null,referralActivityResult.data||[]);
    renderNotificationPreferences(notificationPrefsResult.data||null);
    renderConversations(conversationsResult.data||[]);
    renderNotifications(notificationsResult.data||[]);
    renderMembershipOverview(membershipOverviewResult.data||null);
    renderJourneyMilestones(journeyStatusResult.data||null);
    renderFamilyHubSummary(familyHubSummaryResult.data||null);
    renderCompanionSummary(companionSummaryResult.data||null);
    renderProgramHub(appAccessResult.data||null);
    renderAttentionCenter({
      agreements:agreementsResult.data||[],
      conversations:conversationsResult.data||[],
      assignmentSummary:assignmentSummaryResult.data||null,
      familyRequests:familyRequestsResult.data||[],
      billing:billingResult.data||null,
      notifications:notificationsResult.data||[]
    });

    renderAppointment(appointmentResult.data);
    const activeEntitlements=entitlementsResult.data||[];
    const hasFamilyHub=activeEntitlements.some((row)=>row.entitlement_key==="family_profiles"&&row.status==="active");
    const askEnabled=activeEntitlements.some((row)=>row.entitlement_key==="ai_advisor"&&row.status==="active");
    const biometricsEnabled=Boolean(appAccessResult.data?.biometrics_enabled);
    renderEntitlements(activeEntitlements);
    renderFamilyRequests(familyRequestsResult.data||[]);
    renderDailyActions(dailyActionsResult.data||null);
    renderUpNext([]);
    renderWeeklySummary(weeklySummaryResult.data||null);
    renderActivityTimeline(activityTimelineResult.data||[]);
    renderCoach(coachResult.data);
    showOnly("rm-dashboard");
    const attentionContext={
      agreements:agreementsResult.data||[],
      conversations:conversationsResult.data||[],
      assignmentSummary:assignmentSummaryResult.data||null,
      familyRequests:familyRequestsResult.data||[],
      billing:billingResult.data||null,
      notifications:notificationsResult.data||[]
    };
    window.RA_MEMBER_NUTRITION_ENABLED=Boolean(appAccessResult.data?.nutrition_enabled);
    currentHealthContext={contactId:member.contact_id,userId:memberAuthUserId,biometricsEnabled,
      nutritionEnabled:Boolean(appAccessResult.data?.nutrition_enabled)};
    document.dispatchEvent(new CustomEvent("ra:member-dashboard-loaded",{detail:{
      nutritionEnabled:Boolean(appAccessResult.data?.nutrition_enabled),healthContext:currentHealthContext
    }}));
    void loadJourneyEnhancement(loadSequence).catch(()=>{/* Optional transport failure; core remains usable. */});
    void loadHomeVNextEnhancements(loadSequence,attentionContext,weeklySummaryResult.data||null).catch(()=>{/* Optional transport failure; core remains usable. */});
    void loadProgressVNextEnhancements(loadSequence).catch(()=>{/* Optional transport failure; core remains usable. */});
    void loadCoachingVNextEnhancement(loadSequence).catch(()=>{/* Optional transport failure; core remains usable. */});
    void loadFamilyVNextEnhancement(loadSequence,hasFamilyHub).catch(()=>{/* Optional transport failure; core remains usable. */});
    void loadPrivacyCenterEnhancement(loadSequence).catch(()=>{/* Optional transport failure; core remains usable. */});
    void loadProgressPhotosVNext(loadSequence).catch(()=>{/* Optional transport failure; core remains usable. */});
    void loadCalendarVNext(loadSequence).catch(()=>{/* Optional transport failure; core remains usable. */});
    void loadHealthTrendsVNext(loadSequence,biometricsEnabled).catch(()=>{/* Optional transport failure; core remains usable. */});
    void loadNotificationRoutingVNext(loadSequence).catch(()=>{/* Optional transport failure; core remains usable. */});
    void loadDeferredMemberModules(loadSequence,{
      askEnabled,
      hasFamilyHub,
      householdType:member.household_type
    }).catch(()=>{/* Optional transport failures never deny the core dashboard. */});
    }catch{
      if(loadSequence===dashboardLoadSequence)showOnly("rm-denied");
    }
  }

  function memberSessionKey(session){
    return session?.user?.id+":"+(session?.access_token||"current");
  }

  async function resolveSession(restoredSession=null,{force=false}={}) {
    const sequence=dashboardLoadSequence;
    try{
      let session=restoredSession,error=null;
      if(!session){
        const result=await client.auth.getSession();
        session=result.data?.session||null;error=result.error||null;
      }
      if(sequence!==dashboardLoadSequence)return false;
      if(error||!session?.user){
        memberAuthUserId=null;memberSessionLoadKey=null;memberSessionLoadPromise=null;
        showOnly("rm-auth");
        if(error)showStatus(el("rm-login-status"),"Your session could not be restored. Please sign in again.","error");
        return false;
      }

      const nextUser=session.user.id;
      if(memberAuthUserId&&memberAuthUserId!==nextUser)clearMemberPrivateState();
      memberAuthUserId=nextUser;
      const key=memberSessionKey(session);
      if(!force&&memberSessionLoadKey===key&&currentMember)return true;
      if(memberSessionLoadKey===key&&memberSessionLoadPromise){
        await memberSessionLoadPromise;
        return memberAuthUserId===nextUser&&Boolean(currentMember);
      }

      memberSessionLoadKey=key;
      memberSessionLoadPromise=loadDashboard();
      await memberSessionLoadPromise;
      if(memberSessionLoadKey===key)memberSessionLoadPromise=null;
      return memberAuthUserId===nextUser&&Boolean(currentMember);
    }catch{
      if(sequence===dashboardLoadSequence){
        memberAuthUserId=null;memberSessionLoadKey=null;memberSessionLoadPromise=null;
        showOnly("rm-auth");
        showStatus(el("rm-login-status"),"Your session could not be restored. Please sign in again.","error");
      }
      return false;
    }
  }

  el("rm-login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const status = el("rm-login-status");
    showStatus(status, "Signing in...");

    const { data, error } = await client.auth.signInWithPassword({
      email: el("rm-email").value.trim(),
      password: el("rm-password").value
    });

    if (error) {
      showStatus(status, "We could not sign you in with that email and password.", "error");
      return;
    }

    showStatus(status, "Signed in.", "success");
    await resolveSession(data?.session||null);
  });

  function showMemberRecovery(show){
    const login=el("rm-login-form");
    const recovery=el("rm-member-recovery-form");
    const confirmation=el("rm-member-recovery-confirmation");
    login.classList.toggle("hidden",show);
    recovery.classList.toggle("hidden",!show);
    confirmation.classList.add("hidden");
    showStatus(el("rm-login-status"),"");
    showStatus(el("rm-member-recovery-status"),"");
    if(show){
      el("rm-member-recovery-email").value=el("rm-email").value.trim();
      el("rm-member-recovery-email").focus();
    }else el("rm-email").focus();
  }

  el("rm-member-recovery-open").addEventListener("click",()=>showMemberRecovery(true));
  el("rm-member-recovery-back").addEventListener("click",()=>showMemberRecovery(false));
  el("rm-member-recovery-confirmation-back").addEventListener("click",()=>showMemberRecovery(false));
  let memberRecoveryPending=false;
  el("rm-member-recovery-form").addEventListener("submit",async(event)=>{
    event.preventDefault();
    if(memberRecoveryPending)return;
    const status=el("rm-member-recovery-status");
    const form=el("rm-member-recovery-form"),submit=form.querySelector('button[type="submit"]');
    const email=el("rm-member-recovery-email").value.trim().toLowerCase();
    memberRecoveryPending=true;submit.disabled=true;
    showStatus(status,"Requesting your secure reset link...");
    const {data,error}=await client.functions.invoke("member-password-reset",{body:{email}});
    if(error){
      showStatus(status,"We could not send a reset link right now. Please try again.","error");
      memberRecoveryPending=false;submit.disabled=false;
      return;
    }
    showStatus(status,data?.message||"If that email belongs to an eligible member account, a password reset email will be sent.","success");
    form.classList.add("hidden");
    el("rm-member-recovery-confirmation").classList.remove("hidden");
    memberRecoveryPending=false;submit.disabled=false;
  });

  async function signOut() {
    memberAuthUserId=null;memberSessionLoadKey=null;memberSessionLoadPromise=null;
    clearMemberPrivateState();
    await client.auth.signOut();
    window.location.replace("/member/");
  }



  el("rm-community-new-post").addEventListener("click",openCommunityPost);
  el("rm-community-post-form").addEventListener("submit",publishCommunityPost);
  el("rm-community-comment-form").addEventListener("submit",addCommunityComment);
  document.querySelectorAll("[data-community-post-close]").forEach((node)=>node.addEventListener("click",closeCommunityPost));
  document.querySelectorAll("[data-community-thread-close]").forEach((node)=>node.addEventListener("click",closeCommunityThread));

  el("rm-ask-form").addEventListener("submit",submitAskReVitalized);

  el("rm-health-permissions-form").addEventListener("submit",saveHealthPermissions);
  document.querySelectorAll("[data-health-permissions-close]").forEach((node)=>node.addEventListener("click",closeHealthPermissions));

  el("pref-quiet-enabled").addEventListener("change",updateQuietHoursUi);
  el("rm-notification-form").addEventListener("submit",saveNotificationPreferences);
  el("rm-notifications-mark-all").addEventListener("click",markAllNotificationsRead);

  async function createMemberMessageIdempotent(conversationId,body,requestId){
    const {data:{user}}=await client.auth.getUser();
    if(!user)throw new Error("Please sign in again before sending a message.");

    const {data:message,error}=await client.from("member_messages").insert({
      id:requestId,
      conversation_id:conversationId,
      sender_user_id:user.id,
      sender_contact_id:currentMember.contact_id,
      body,
      message_type:"text"
    }).select("id").single();

    if(!error&&message?.id)return message.id;
    if(error?.code!=="23505")throw error||new Error("Message could not be sent.");

    const {data:existing,error:existingError}=await client.from("member_messages")
      .select("id,conversation_id,sender_user_id,body")
      .eq("id",requestId)
      .maybeSingle();
    if(existingError)throw existingError;
    if(
      existing?.id===requestId
      &&existing.conversation_id===conversationId
      &&existing.sender_user_id===user.id
      &&existing.body===body
    )return existing.id;

    throw new Error("Message retry identity conflict. Refresh the conversation before retrying.");
  }

  el("rm-message-form").addEventListener("submit",async(event)=>{
    event.preventDefault();
    if(!activeConversationId||!currentMember)return;

    const body=el("rm-message-body").value.trim();
    if(!body)return;

    if(!pendingMessageRequestId||pendingMessageBody!==body){
      pendingMessageRequestId=crypto.randomUUID();
      pendingMessageAttachmentRequestId=null;
      pendingMessageBody=body;
    }

    const status=el("rm-message-status");
    const submit=event.currentTarget.querySelector('button[type="submit"]');
    submit.disabled=true;

    try{
      showStatus(status,"Sending...");
      const messageId=await createMemberMessageIdempotent(activeConversationId,body,pendingMessageRequestId);

      const file=el("rm-message-file").files?.[0]||null;
      if(file){
        if(!pendingMessageAttachmentRequestId)pendingMessageAttachmentRequestId=crypto.randomUUID();
        showStatus(status,"Uploading attachment...");
        await uploadMessageAttachment(
          activeConversationId,
          messageId,
          file,
          pendingMessageAttachmentRequestId
        );
      }

      el("rm-message-body").value="";
      el("rm-message-file").value="";
      pendingMessageRequestId=null;
      pendingMessageAttachmentRequestId=null;
      pendingMessageBody=null;
      showStatus(status,"Sent.","success");

      const conversation={
        conversation_id:activeConversationId,
        title:el("rm-message-title").textContent
      };
      await openConversation(conversation);
      await loadDashboard();
    }catch(error){
      showStatus(status,error?.message||"Message could not be sent.","error");
    }finally{
      submit.disabled=false;
    }
  });

  document.querySelectorAll("[data-message-close]").forEach((node)=>node.addEventListener("click",closeConversation));

  document.querySelectorAll("[data-course-close]").forEach(node => node.addEventListener("click", () => closeCourse(true)));
  el("rm-course-back").addEventListener("click", () => {
    const button = activeLessonButton;
    clearCoursePlayer(true);
    courseOpenSequence++;
    button?.focus();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !el("rm-course-modal").classList.contains("hidden")) closeCourse(true);
    if (event.key === "Escape" && !el("rm-message-modal").classList.contains("hidden")) closeConversation();
  });

  el("rm-agreement-sign-form").addEventListener("submit",signAgreement);
  el("rm-agreement-decline").addEventListener("click",declineAgreement);
  document.querySelectorAll("[data-agreement-close]").forEach((n)=>n.addEventListener("click",closeAgreement));

  el("rm-document-upload-button").addEventListener("click",openDocumentUpload);
  el("rm-document-upload-form").addEventListener("submit",uploadMemberDocument);
  document.querySelectorAll("[data-document-upload-close]").forEach((n)=>n.addEventListener("click",closeDocumentUpload));

  el("rm-referral-copy").addEventListener("click",copyReferralLink);
  el("rm-referral-copy-message").addEventListener("click",copyReferralMessage);
  el("rm-coaching-request-form").addEventListener("submit",submitCoachingRequest);

  el("rm-family-add").addEventListener("click",()=>openFamilyRequest());
  el("rm-family-form").addEventListener("submit",submitFamilyRequest);
  el("rm-family-remove").addEventListener("click",requestFamilyRemoval);
  document.querySelectorAll("[data-family-close]").forEach((node)=>node.addEventListener("click",closeFamilyRequest));
  el("rm-session-prep-form").addEventListener("submit",saveSessionPrep);
  document.querySelectorAll("[data-session-prep-close]").forEach((node)=>node.addEventListener("click",closeSessionPrep));

  const MEMBER_SCREENS={
    home:{kicker:"YOUR REVITALIZED DASHBOARD",title:"Your Health at a Glance",context:"Today",selectors:[".rm112-hero","#rm-home-health-overview","#rm-attention-card",".rm170-today-card","#rm-up-next-card","#rm-calendar-card",".rm185-app-home-card",".rm187-program-hub-card",".rm188-membership-overview-card",".rm170-week-grid",".rm112-journey-card","#rm-appointment"]},
    coaching:{kicker:"COACHING",title:"Your Coaching Command Center",context:"Support",selectors:[".rm183-coaching-hub-card",".rm172-coaching-request-card",".rm185-session-history-card","#rm-coach","#rm-assignments","#rm-coaching-conversation-card"]},
    community:{kicker:"COMMUNITY",title:"Encouragement, Wins & Connection",context:"Together",selectors:[".rm126-community-card"]},
    courses:{kicker:"COURSES",title:"Your ReVitalized Learning",context:"Learn",selectors:[".rm185-learning-progress-card",".rm119-learning-grid","#rm-courses","#rm-resources"]},
    "meal-plans":{kicker:"MEAL PLANS",title:"Your Nutrition Plan",context:"Fuel",selectors:["#rm-nutrition-diary-card",".rm116-wellness-grid","#rm-nutrition-card"]},
    recipes:{kicker:"RECIPES",title:"Your Approved Recipe Library",context:"Explore",selectors:["#rm-recipes-card"]},
    workouts:{kicker:"WORKOUTS",title:"Your Workout Plan",context:"Move",selectors:[".rm116-wellness-grid","#rm-fitness-card"]},
    progress:{kicker:"PROGRESS",title:"Your Vitality & Momentum",context:"Progress",selectors:["#rm-health-progress-overview",".rm185-progress-center","#rm-health-life","#rm-progress-achievements-card","#rm-progress-trends-card","#rm-progress-photos-card","#rm-progress-form-card","#rm-checkin-fields","#rm-goals","#rm-habits",".rm124-challenges-card",".rm123-health-card"]},
    refuel:{kicker:"REFUEL STORE",title:"Your ReFuel Experience",context:"Store",selectors:["#rm-refuel-card"]},
    ambassador:{kicker:"AMBASSADOR CENTER",title:"Share ReVitalized & Track Your Impact",context:"Impact",selectors:["#rm-referral-card"]},
    "ai-coach":{kicker:"AI COACH",title:"Guidance When You Need It",context:"Ask",selectors:["#rm-ask-revitalized-card"]},
    family:{kicker:"FAMILY HUB",title:"Your ReVitalized Household",context:"Family",selectors:["#rm-family-hub-card"]},
    notifications:{kicker:"NOTIFICATIONS",title:"Your Updates & Reminders",context:"Inbox",selectors:["#rm-notifications-card",".rm121-settings-card"]},
    documents:{kicker:"DOCUMENTS",title:"Your Secure Document Vault",context:"Files",selectors:[".rm136-documents-card"]},
    account:{kicker:"MY ACCOUNT",title:"Account & Privacy",context:"Settings",selectors:["#rm-member-account-card"]},
    billing:{kicker:"BILLING HISTORY",title:"Your Billing Center",context:"Records",selectors:["#rm-billing-card"]}
  };
  let activeMemberScreen="home";

  function memberScreenRoots(){
    const content=el("rm-member-content");
    if(!content)return[];
    return Array.from(content.children).filter((node)=>{
      if(node.classList.contains("rm210-screen-heading"))return false;
      if(node.matches(".rm119-modal,.rm120-modal,.rm126-modal"))return false;
      return node.tagName==="SECTION"||node.classList.contains("rm112-grid");
    });
  }

  function screenRootFor(node){
    const content=el("rm-member-content");
    if(!node||!content)return null;
    let current=node;
    while(current&&current.parentElement!==content)current=current.parentElement;
    return current?.parentElement===content?current:null;
  }

  function setMemberScreen(name,{scroll=true}={}){
    const nav=document.querySelector(`.rm210-sidebar-nav [data-member-screen="${Object.prototype.hasOwnProperty.call(MEMBER_SCREENS,name)?name:"home"}"]`);
    if(nav?.classList.contains("rm185-feature-hidden")) name="home";
    const config=MEMBER_SCREENS[name]||MEMBER_SCREENS.home;
    activeMemberScreen=MEMBER_SCREENS[name]?name:"home";
    const content=el("rm-member-content");
    if(content)content.dataset.activeScreen=activeMemberScreen;

    const allowed=new Set();
    for(const selector of config.selectors){
      document.querySelectorAll(selector).forEach((node)=>{
        const root=screenRootFor(node);
        if(root)allowed.add(root);
      });
    }

    memberScreenRoots().forEach((root)=>{
      root.classList.toggle("rm210-screen-hidden",!allowed.has(root));
    });

    const nutritionCard=el("rm-nutrition-card");
    const fitnessCard=el("rm-fitness-card");
    if(nutritionCard&&fitnessCard){
      if(activeMemberScreen==="meal-plans"){
        nutritionCard.classList.remove("rm210-screen-hidden");
        fitnessCard.classList.add("rm210-screen-hidden");
      }else if(activeMemberScreen==="workouts"){
        fitnessCard.classList.remove("rm210-screen-hidden");
        nutritionCard.classList.add("rm210-screen-hidden");
      }else{
        nutritionCard.classList.remove("rm210-screen-hidden");
        fitnessCard.classList.remove("rm210-screen-hidden");
      }
    }

    document.querySelectorAll(".rm210-sidebar-nav [data-member-screen]").forEach((button)=>{
      button.classList.toggle("active",button.dataset.memberScreen===activeMemberScreen);
    });

    if(el("rm-screen-kicker"))el("rm-screen-kicker").textContent=config.kicker;
    if(el("rm-screen-title"))el("rm-screen-title").textContent=config.title;
    if(el("rm-screen-context"))el("rm-screen-context").textContent=config.context;

    document.dispatchEvent(new CustomEvent("ra:member-screen-changed",{detail:{screen:activeMemberScreen}}));
    const program=el("rm-program-name")?.textContent?.trim();
    if(program&&el("rm-sidebar-program"))el("rm-sidebar-program").textContent=program;

    if(scroll){
      el("rm-member-content")?.scrollIntoView({behavior:"smooth",block:"start"});
    }
  }

  function screenForTarget(selector){
    const target=document.querySelector(selector);
    if(!target)return null;

    // Prefer an exact/card-specific selector match before considering shared
    // layout containers such as the wellness grid.
    for(const [name,config] of Object.entries(MEMBER_SCREENS)){
      if(config.selectors.some((candidate)=>{
        const match=document.querySelector(candidate);
        return match===target;
      }))return name;
    }

    for(const [name,config] of Object.entries(MEMBER_SCREENS)){
      if(config.selectors.some((candidate)=>{
        const match=document.querySelector(candidate);
        return match&&(match.contains(target)||target.contains(match));
      }))return name;
    }

    return null;
  }

  function jumpToMemberSection(selector){
    const target=document.querySelector(selector);
    if(!target||target.closest(".hidden,.rm185-feature-hidden"))return;
    const screen=screenForTarget(selector);
    if(screen)setMemberScreen(screen,{scroll:false});
    window.setTimeout(()=>target.scrollIntoView({behavior:"smooth",block:"start"}),40);
  }

  document.addEventListener("click",(event)=>{
    const screenButton=event.target.closest("[data-member-screen]");
    if(screenButton){
      event.preventDefault();
      if(!screenButton.classList.contains("rm185-feature-hidden")) setMemberScreen(screenButton.dataset.memberScreen);
      return;
    }

    const button=event.target.closest("[data-member-jump]");
    if(!button)return;
    event.preventDefault();
    jumpToMemberSection(button.dataset.memberJump);
  });

  document.addEventListener("ra:member-dashboard-loaded",()=>setMemberScreen(activeMemberScreen,{scroll:false}));

  el("rm-add-goal").addEventListener("click",openGoalModal);
  el("rm-goal-form").addEventListener("submit",createGoal);
  document.querySelectorAll("[data-goal-close]").forEach((node)=>node.addEventListener("click",closeGoalModal));

  el("rm-add-habit").addEventListener("click",openHabitModal);
  el("rm-habit-form").addEventListener("submit",createHabit);
  document.querySelectorAll("[data-habit-close]").forEach((node)=>node.addEventListener("click",closeHabitModal));

  document.querySelectorAll("[data-calendar-filter]").forEach((button)=>button.addEventListener("click",()=>{
    calendarFilter=button.dataset.calendarFilter||"all";
    renderMemberCalendar();
  }));

  el("rm-privacy-request-type").addEventListener("change",updatePrivacyProviderScope);
  el("rm-privacy-request-form").addEventListener("submit",submitPrivacyRequest);

  el("rm-member-profile-form").addEventListener("submit",saveMemberProfile);
  el("rm-member-change-password").addEventListener("click",()=>{
    el("rm-member-profile-form").classList.add("hidden");
    el("rm-member-password-form").classList.remove("hidden");
    el("rm-member-new-password").focus();
  });
  el("rm-member-password-cancel").addEventListener("click",()=>{
    el("rm-member-password-form").classList.add("hidden");
    el("rm-member-profile-form").classList.remove("hidden");
    showStatus(el("rm-member-password-status"),"");
  });
  el("rm-member-password-form").addEventListener("submit",saveMemberPassword);

  el("rm-support-open").addEventListener("click",openSupportConversation);
  el("rm-signout").addEventListener("click", signOut);
  el("rm-denied-signout").addEventListener("click", signOut);

  el("rm-continue-journey").addEventListener("click", async () => {
    const status = el("rm-journey-status");
    showStatus(status, "Opening your current journey...");

    const { data, error } = await client.functions.invoke("journey-link", {
      body: { action: "create_self_link" }
    });

    if (error || !data?.url) {
      showStatus(status, error?.message || data?.error || "Your journey could not be opened.", "error");
      return;
    }

    window.location.href = data.url;
  });


  el("rm-progress-photo-upload").addEventListener("submit",submitProgressPhotoSet);
  el("rm-progress-metric").addEventListener("change", updateProgressUnit);

  setMemberScreen("home",{scroll:false});

  el("rm-progress-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!currentMember) return;

    const form=event.currentTarget;
    const submit=form.querySelector('button[type="submit"]');
    const status=el("rm-progress-status");
    const metric=metricCatalog.find((row)=>row.metric_key===el("rm-progress-metric").value);
    const value=Number(el("rm-progress-value").value);
    const note=el("rm-progress-note").value.trim()||null;

    if(!metric||!Number.isFinite(value)){
      showStatus(status,"Enter a valid progress value.","error");
      return;
    }
    if(metric.minimum_value!==null&&value<Number(metric.minimum_value)){
      showStatus(status,"That value is below the expected range for this metric.","error");
      return;
    }
    if(metric.maximum_value!==null&&value>Number(metric.maximum_value)){
      showStatus(status,"That value is above the expected range for this metric.","error");
      return;
    }

    const payloadKey=JSON.stringify([metric.metric_key,value,note]);
    if(!pendingProgressRequestId||pendingProgressPayloadKey!==payloadKey){
      pendingProgressRequestId=crypto.randomUUID();
      pendingProgressPayloadKey=payloadKey;
      pendingProgressRecordedAt=new Date().toISOString();
    }

    submit.disabled=true;
    showStatus(status,"Saving progress...");
    try{
      const {data:{user}}=await client.auth.getUser();
      if(!user)throw new Error("Please sign in again before saving progress.");

      const row={
        id:pendingProgressRequestId,
        contact_id:currentMember.contact_id,
        membership_id:currentMember.membership_id,
        metric_key:metric.metric_key,
        value_numeric:value,
        recorded_at:pendingProgressRecordedAt,
        source:"member",
        created_by:user.id,
        note
      };

      const {error}=await client.from("progress_entries").insert(row);
      if(error){
        if(error.code!=="23505")throw error;
        const {data:existing,error:existingError}=await client.from("progress_entries")
          .select("id,contact_id,metric_key,value_numeric,recorded_at,source,created_by,note")
          .eq("id",pendingProgressRequestId)
          .maybeSingle();
        if(existingError)throw existingError;
        const replayMatches=
          existing?.id===row.id
          &&existing.contact_id===row.contact_id
          &&existing.metric_key===row.metric_key
          &&Number(existing.value_numeric)===Number(row.value_numeric)
          &&existing.recorded_at===row.recorded_at
          &&existing.source==="member"
          &&existing.created_by===user.id
          &&(existing.note||null)===(row.note||null);
        if(!replayMatches)throw new Error("Progress retry identity conflict. Refresh before retrying.");
      }

      pendingProgressRequestId=null;
      pendingProgressPayloadKey=null;
      pendingProgressRecordedAt=null;
      el("rm-progress-value").value="";
      el("rm-progress-note").value="";
      showStatus(status,"Progress saved.","success");
      await loadDashboard();
    }catch(error){
      showStatus(status,error?.message||"Progress could not be saved.","error");
    }finally{
      submit.disabled=false;
    }
  });

  el("rm-checkin-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if(!currentMember||!checkinTemplate)return;

    const form=event.currentTarget;
    const submit=el("rm-checkin-submit");
    const status=el("rm-checkin-status");
    const responses={};

    for(const field of checkinFields){
      const name="checkin_"+field.field_key;
      const inputs=[...form.querySelectorAll('[name="'+CSS.escape(name)+'"]')];
      if(!inputs.length)continue;

      let value="";
      if(inputs[0].type==="radio"){
        value=inputs.find((input)=>input.checked)?.value||"";
      }else{
        value=inputs[0].value.trim();
      }

      if(field.required&&!value){
        showStatus(status,"Please complete all required check-in questions.","error");
        return;
      }

      responses[field.field_key]=
        ["rating","number","percent"].includes(field.field_type)&&value!==""
          ?Number(value)
          :value;
    }

    const period=weekPeriod();
    submit.disabled=true;
    showStatus(status,"Submitting your check-in...");

    try{
      const {data:{user}}=await client.auth.getUser();
      if(!user)throw new Error("Please sign in again before submitting your check-in.");

      const row={
        id:crypto.randomUUID(),
        contact_id:currentMember.contact_id,
        membership_id:currentMember.membership_id,
        template_id:checkinTemplate.id,
        period_start:period.start,
        period_end:period.end,
        status:"submitted",
        responses,
        submitted_at:new Date().toISOString(),
        created_by:user.id
      };

      const {error}=await client.from("client_checkins").insert(row);
      if(error){
        if(error.code!=="23505")throw error;

        const {data:existing,error:existingError}=await client.from("client_checkins")
          .select("id,contact_id,template_id,period_start,status,responses")
          .eq("contact_id",currentMember.contact_id)
          .eq("template_id",checkinTemplate.id)
          .eq("period_start",period.start)
          .neq("status","draft")
          .maybeSingle();
        if(existingError)throw existingError;

        const normalizeResponses=(value)=>JSON.stringify(
          Object.keys(value||{}).sort().map((key)=>[key,value[key]])
        );
        const sameResponses=normalizeResponses(existing?.responses)===normalizeResponses(responses);
        if(!existing||existing.status!=="submitted"||!sameResponses){
          throw new Error("This week’s check-in has already been submitted with different answers.");
        }
      }

      showStatus(status,"Check-in submitted to your coaching team.","success");
      await loadDashboard();
    }catch(error){
      showStatus(status,error?.message||"Check-in could not be submitted.","error");
    }finally{
      submit.disabled=false;
    }
  });

  document.addEventListener("ra:member-health-ready",()=>{
    if(currentMember&&currentHealthContext)document.dispatchEvent(new CustomEvent("ra:member-health-context",{detail:{healthContext:currentHealthContext}}));
  });
  document.addEventListener("ra:member-access-lost",()=>showOnly("rm-denied"));
  client.auth.onAuthStateChange((event, session) => {
    if(event==="SIGNED_OUT"){
      memberAuthUserId=null;memberSessionLoadKey=null;memberSessionLoadPromise=null;
      if(memberSessionRestoreTimer!==null){window.clearTimeout(memberSessionRestoreTimer);memberSessionRestoreTimer=null;}
      showOnly("rm-auth");
      return;
    }
    if(!["INITIAL_SESSION","SIGNED_IN","TOKEN_REFRESHED"].includes(event)||!session?.user)return;
    if(memberSessionRestoreTimer!==null){window.clearTimeout(memberSessionRestoreTimer);memberSessionRestoreTimer=null;}
    if(event==="TOKEN_REFRESHED")clearMemberPrivateState();
    // Supabase auth callbacks must stay synchronous. Revalidate outside its lock.
    window.setTimeout(()=>void resolveSession(session,{force:event==="TOKEN_REFRESHED"}),0);
  });

  (async function initMemberSession(){
    const restored=await resolveSession();
    if(restored||memberAuthUserId)return;
    // INITIAL_SESSION can arrive just after page initialization. Retry once so a
    // valid persisted session never remains stranded on the sign-in screen.
    memberSessionRestoreTimer=window.setTimeout(async()=>{
      memberSessionRestoreTimer=null;
      if(!memberAuthUserId)await resolveSession();
    },350);
  })();
})();
