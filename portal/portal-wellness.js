(() => {
  "use strict";

  const portal = window.RA_PORTAL;
  if (!portal) return;

  const client = portal.authClient;
  const el = (id) => document.getElementById(id);

  let contact = null;
  let epoch=0,busy=false;
  const canWrite=()=>portal.hasPermission?.("health.progress.manage")===true;
  const current=(token)=>token===epoch&&contact;
  function clearWellness(){
    epoch++;busy=false;contact=null;access=null;membership=null;summary=null;activeMealPlan=null;activeFitnessPlan=null;
    mealTemplates=[];fitnessPrograms=[];mealItems=[];workoutItems=[];groceryRows=[];
    ["client-meal-plan-name","client-fitness-plan-name","client-wellness-status","wellness-meal-items","wellness-workout-items","wellness-grocery-items","wellness-active-meal","wellness-active-fitness","client-upcoming-meals","client-upcoming-workouts","client-nutrition-adherence","client-grocery-status","wellness-meal-status","wellness-fitness-status"].forEach(id=>el(id)?.replaceChildren());
    el("client-wellness-section")?.classList.add("hidden");
    el("wellness-meal-form")?.reset();el("wellness-fitness-form")?.reset();closeModal();
  }

  let access = null;
  let membership = null;
  let summary = null;
  let activeMealPlan = null;
  let activeFitnessPlan = null;
  let mealTemplates = [];
  let fitnessPrograms = [];
  let mealItems = [];
  let workoutItems = [];
  let groceryRows = [];
  let nutritionMethodology = null;
  let fitnessMethodology = null;
  let exerciseReviewRequest = 0;
  let exerciseReviewSession = 0;
  let exerciseMutation = false;
  let exerciseSaveAttempt = null;
  const movementTags = ['Squat', 'Hinge', 'Pull', 'Push', 'Lunge', 'Carry', 'Rotation', 'Core', 'Cardio', 'Mobility / Range of Motion', 'Balance / Proprioception', 'Prehab / Corrective', 'Athletic / Power'];
  const muscleTags = ['Neck', 'Shoulders', 'Chest', 'Upper Back', 'Lats', 'Biceps', 'Triceps', 'Forearms & Grip', 'Abdominals', 'Spinal / Lower Back', 'Glutes', 'Hip Flexors', 'Hip Adductors & Abductors', 'Quadriceps', 'Hamstrings', 'Calves & Lower Leg', 'Feet & Ankles'];

  function setStatus(id, message, type = "") {
    const target = el(id);
    if (!target) return;
    target.textContent = message || "";
    target.className = "form-status" + (type ? " " + type : "");
  }

  function title(value) {
    return portal.titleCase(value || "");
  }

  function closeModal() {
    el("wellness-modal").classList.add("hidden");
    el("wellness-modal").setAttribute("aria-hidden", "true");
    clearExerciseReview();
  }

  function todayIso() {
    return new Date().toISOString().slice(0,10);
  }

  function empty(message) {
    const div = document.createElement("div");
    div.className = "wellness-empty";
    div.textContent = message;
    return div;
  }

  async function loadWellness(contactId, contactRecord = contact) {
    const record=contactRecord||contact;clearWellness();contact=record;
    const token=epoch;
    if (!contactId) return;

    const [accessResult, summaryResult, nutritionMethodResult, fitnessMethodResult] = await Promise.all([
      client.from("client_access").select("*").eq("contact_id", contactId).maybeSingle(),
      client.from("admin_client_wellness_summary").select("*").eq("contact_id", contactId).maybeSingle(),
      client.from("nutrition_methodologies").select("*").eq("methodology_key","the-living-diet").maybeSingle(),
      client.from("fitness_methodologies").select("*").eq("methodology_key","functional-fitness").maybeSingle()
    ]);

    if(!current(token))return;
    const failed = [accessResult,summaryResult,nutritionMethodResult,fitnessMethodResult].find((r)=>r.error);
    if (failed?.error) throw failed.error;

    access = accessResult.data || null;
    summary = summaryResult.data || null;
    nutritionMethodology = nutritionMethodResult.data || null;
    fitnessMethodology = fitnessMethodResult.data || null;
    membership = null;
    activeMealPlan = null;
    activeFitnessPlan = null;
    mealTemplates = [];
    fitnessPrograms = [];
    mealItems = [];
    workoutItems = [];
    groceryRows = [];

    if (!access?.membership_id) {
      renderSummary();
      return;
    }

    const [
      membershipResult,
      mealPlanResult,
      fitnessPlanResult,
      mealTemplateResult,
      fitnessProgramResult
    ] = await Promise.all([
      client.from("client_memberships").select("*").eq("id", access.membership_id).maybeSingle(),
      client.from("client_meal_plans").select("*").eq("contact_id", contactId).eq("status","active").order("starts_on",{ascending:false}).limit(1).maybeSingle(),
      client.from("client_fitness_plans").select("*").eq("contact_id", contactId).eq("status","active").order("starts_on",{ascending:false}).limit(1).maybeSingle(),
      client.from("meal_plan_templates").select("id,title,days_count,status,phase_id").eq("status","published").order("title"),
      client.from("fitness_programs").select("id,title,difficulty,environment,weeks,status").eq("status","published").order("title")
    ]);

    if(!current(token))return;
    const failed2=[membershipResult,mealPlanResult,fitnessPlanResult,mealTemplateResult,fitnessProgramResult].find((r)=>r.error);
    if(failed2?.error) throw failed2.error;

    membership = membershipResult.data || null;
    activeMealPlan = mealPlanResult.data || null;
    activeFitnessPlan = fitnessPlanResult.data || null;
    mealTemplates = mealTemplateResult.data || [];
    fitnessPrograms = fitnessProgramResult.data || [];

    const q=[];
    q.push(activeMealPlan
      ? client.from("client_meal_plan_items").select("*,recipes:recipe_id(title)").eq("meal_plan_id",activeMealPlan.id).order("scheduled_date").order("sort_order")
      : Promise.resolve({data:[],error:null})
    );
    q.push(activeMealPlan
      ? client.from("client_grocery_lists").select("id,title,status").eq("meal_plan_id",activeMealPlan.id).eq("status","active").order("created_at",{ascending:false}).limit(1).maybeSingle()
      : Promise.resolve({data:null,error:null})
    );
    q.push(activeFitnessPlan
      ? client.from("client_workout_assignments").select("*,workout_templates:workout_id(title,duration_minutes,environment)").eq("fitness_plan_id",activeFitnessPlan.id).order("scheduled_date")
      : Promise.resolve({data:[],error:null})
    );

    const [mealItemResult,groceryListResult,workoutResult]=await Promise.all(q);
    if(!current(token))return;
    const failed3=[mealItemResult,groceryListResult,workoutResult].find((r)=>r.error);
    if(failed3?.error) throw failed3.error;

    mealItems=mealItemResult.data||[];
    workoutItems=workoutResult.data||[];

    if(groceryListResult.data?.id){
      const {data,error}=await client.from("grocery_list_items").select("*").eq("grocery_list_id",groceryListResult.data.id).order("checked").order("sort_order");
      if(!current(token))return;
      if(error) throw error;
      groceryRows=data||[];
    }

    if(current(token))renderSummary();
  }

  function renderSummary() {
    const section = el("client-wellness-section");
    if (!access || !membership) {
      section.classList.add("hidden");
      return;
    }

    section.classList.remove("hidden");

    const hasAny = Boolean(activeMealPlan || activeFitnessPlan);
    el("client-wellness-chip").textContent = hasAny ? "Active" : "Not Assigned";
    el("client-meal-plan-name").textContent = activeMealPlan?.title || "Not assigned";
    el("client-fitness-plan-name").textContent = activeFitnessPlan?.title || "Not assigned";
    el("client-upcoming-meals").textContent = String(summary?.upcoming_meals ?? mealItems.filter((r)=>r.status==="planned").length);
    el("client-upcoming-workouts").textContent = String(summary?.upcoming_workouts ?? workoutItems.filter((r)=>r.status==="assigned").length);
    el("client-nutrition-adherence").textContent =
      summary?.nutrition_adherence_7d !== null && summary?.nutrition_adherence_7d !== undefined
        ? Math.round(Number(summary.nutrition_adherence_7d)) + "%"
        : "No data";
    el("client-grocery-status").textContent = groceryRows.length ? groceryRows.length + " items" : "Not generated";
    setStatus("client-wellness-status","");
  }

  function populateTemplateSelects() {
    const mealSelect=el("wellness-meal-template");
    mealSelect.replaceChildren();
    const mealBlank=document.createElement("option");
    mealBlank.value="";
    mealBlank.textContent=mealTemplates.length ? "Select a published meal plan" : "No published meal plans available";
    mealSelect.append(mealBlank);
    mealTemplates.forEach((row)=>{
      const opt=document.createElement("option");
      opt.value=row.id;
      opt.textContent=row.title+" · "+row.days_count+" day"+(row.days_count===1?"":"s");
      mealSelect.append(opt);
    });
    mealSelect.disabled=!mealTemplates.length;

    const fitnessSelect=el("wellness-fitness-program");
    fitnessSelect.replaceChildren();
    const fitBlank=document.createElement("option");
    fitBlank.value="";
    fitBlank.textContent=fitnessPrograms.length ? "Select a published fitness program" : "No published fitness programs available";
    fitnessSelect.append(fitBlank);
    fitnessPrograms.forEach((row)=>{
      const opt=document.createElement("option");
      opt.value=row.id;
      opt.textContent=[row.title,title(row.difficulty),title(row.environment)].filter(Boolean).join(" · ");
      fitnessSelect.append(opt);
    });
    fitnessSelect.disabled=!fitnessPrograms.length;
  }

  function renderMethodologyStates(){
    const n=el("wellness-nutrition-methodology-state");
    n.textContent=title(nutritionMethodology?.status||"draft");
    n.className="wellness-state"+(nutritionMethodology?.status==="published"?" published":"");

    const f=el("wellness-fitness-methodology-state");
    f.textContent=title(fitnessMethodology?.status||"draft");
    f.className="wellness-state"+(fitnessMethodology?.status==="published"?" published":"");
  }

  function renderCurrentPlans(){
    const meal=el("wellness-active-meal");
    meal.replaceChildren();
    if(activeMealPlan){
      const strong=document.createElement("strong");
      strong.textContent=activeMealPlan.title;
      const meta=document.createElement("span");
      meta.textContent="Started "+portal.formatDate(activeMealPlan.starts_on)+(activeMealPlan.ends_on?" · through "+portal.formatDate(activeMealPlan.ends_on):"");
      meal.append(strong,meta);
    }

    const fitness=el("wellness-active-fitness");
    fitness.replaceChildren();
    if(activeFitnessPlan){
      const strong=document.createElement("strong");
      strong.textContent=activeFitnessPlan.title;
      const meta=document.createElement("span");
      meta.textContent="Started "+portal.formatDate(activeFitnessPlan.starts_on);
      fitness.append(strong,meta);
    }
  }

  function renderLists(){
    const meals=el("wellness-meal-items");
    meals.replaceChildren();
    const upcomingMeals=mealItems.filter((row)=>row.scheduled_date>=todayIso()).slice(0,14);
    if(!upcomingMeals.length) meals.append(empty("No upcoming meal-plan items."));
    upcomingMeals.forEach((row)=>{
      const item=document.createElement("div");
      item.className="wellness-item";
      const top=document.createElement("div");
      top.className="wellness-item-top";
      const name=document.createElement("strong");
      name.textContent=row.recipes?.title||row.custom_title||"Planned meal";
      const slot=document.createElement("span");
      slot.textContent=title(row.meal_slot);
      top.append(name,slot);
      const meta=document.createElement("small");
      meta.textContent=portal.formatDate(row.scheduled_date)+" · "+title(row.status);
      item.append(top,meta);
      meals.append(item);
    });

    const workouts=el("wellness-workout-items");
    workouts.replaceChildren();
    const upcomingWorkouts=workoutItems.filter((row)=>row.scheduled_date>=todayIso()).slice(0,14);
    if(!upcomingWorkouts.length) workouts.append(empty("No upcoming workout assignments."));
    upcomingWorkouts.forEach((row)=>{
      const item=document.createElement("div");
      item.className="wellness-item";
      const top=document.createElement("div");
      top.className="wellness-item-top";
      const name=document.createElement("strong");
      name.textContent=row.workout_templates?.title||"Workout";
      const state=document.createElement("span");
      state.textContent=title(row.status);
      top.append(name,state);
      const meta=document.createElement("small");
      meta.textContent=[
        portal.formatDate(row.scheduled_date),
        row.workout_templates?.duration_minutes?row.workout_templates.duration_minutes+" min":"",
        title(row.workout_templates?.environment||"")
      ].filter(Boolean).join(" · ");
      item.append(top,meta);
      workouts.append(item);
    });
  }

  function renderModal(){
    renderMethodologyStates();
    populateTemplateSelects();
    renderCurrentPlans();
    renderLists();

    const today=todayIso();
    if(!el("wellness-meal-start").value) el("wellness-meal-start").value=today;
    if(!el("wellness-fitness-start").value) el("wellness-fitness-start").value=today;
    el("wellness-grocery-generate").disabled=!activeMealPlan;
    setStatus("wellness-meal-status","");
    setStatus("wellness-fitness-status","");
  }

  function canReviewExercise() {
    return Boolean(contact && el("wellness-exercise-review") &&
      ["staging", "local"].includes(window.RVA_ENV?.environment) &&
      portal.hasPermission?.("health.private.view"));
  }

  function clearExerciseReview() {
    exerciseReviewRequest++;
    exerciseReviewSession++;
    exerciseSaveAttempt = null;
    const section = el("wellness-exercise-review");
    if (!section) return;
    section.hidden = true;
    section.removeAttribute("aria-busy");
    setExerciseMutationPending(false);
    el("wellness-exercise-editor").open = false;
    el("wellness-exercise-form").reset();
    for (const id of ["wellness-exercise-restrictions", "wellness-exercise-candidates", "wellness-exercise-flagged"]) {
      el(id).replaceChildren();
    }
    setStatus("wellness-exercise-status", "");
  }

  function exerciseTagInputs(id, name, tags) {
    for (const tag of tags) {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "checkbox";
      input.name = name;
      input.value = tag;
      const text = document.createElement("span");
      text.textContent = tag;
      label.append(input, text);
      el(id).append(label);
    }
  }

  function exerciseCard(name, description) {
    const item = document.createElement("div");
    item.className = "wellness-item";
    const strong = document.createElement("strong");
    strong.textContent = name;
    const text = document.createElement("p");
    text.className = "wellness-exercise-reason";
    text.textContent = description;
    item.append(strong, text);
    return item;
  }

  function setExerciseMutationPending(pending) {
    exerciseMutation = pending;
    el("wellness-exercise-review").querySelectorAll("button, input, select, textarea")
      .forEach(node => { node.disabled = pending; });
  }

  function renderExerciseReview(data) {
    const restrictions = el("wellness-exercise-restrictions");
    restrictions.replaceChildren();
    if (!data.restrictions.length) restrictions.append(empty("No active restrictions recorded."));
    for (const row of data.restrictions) {
      const item = exerciseCard(row.label, [title(row.kind), ...row.avoid_movements, ...row.avoid_muscles].join(" · "));
      if (row.notes) {
        const notes = document.createElement("p");
        notes.className = "wellness-exercise-reason wellness-exercise-notes";
        notes.textContent = row.notes;
        item.append(notes);
      }
      if (canWrite()) {
        const resolve = document.createElement("button");
        resolve.type = "button";
        resolve.className = "secondary-button compact-action wellness-exercise-resolve";
        resolve.textContent = "Mark Resolved";
        resolve.setAttribute("aria-label", "Mark " + row.label + " resolved");
        resolve.disabled = exerciseMutation;
        resolve.addEventListener("click", () => changeExerciseRestriction("wave2_resolve_exercise_restriction", { p_id: row.id }));
        item.append(resolve);
      }
      restrictions.append(item);
    }

    const candidates = el("wellness-exercise-candidates");
    candidates.replaceChildren();
    if (!data.candidates.length) candidates.append(empty("No matching workouts to consider."));
    for (const row of data.candidates) {
      const details = [title(row.difficulty), title(row.environment), row.duration_minutes ? row.duration_minutes + " min" : ""].filter(Boolean);
      if (data.restrictions.length) details.push("No recorded restriction matches the exercise tags");
      candidates.append(exerciseCard(row.title, details.join(" · ")));
    }

    const flagged = el("wellness-exercise-flagged");
    flagged.replaceChildren();
    if (!data.review.length) flagged.append(empty("No workouts flagged for review."));
    for (const row of data.review) {
      const item = exerciseCard(row.title, row.incomplete ? "Some exercise tags or published exercise details are missing." : "Matches a recorded restriction.");
      if (row.reasons.length) {
        const reasons = document.createElement("ul");
        reasons.className = "wellness-exercise-reasons";
        for (const { exercise, matched, restriction } of row.reasons) {
          const reason = document.createElement("li");
          reason.textContent = `${exercise} uses ${matched}, listed under ${restriction}.`;
          reasons.append(reason);
        }
        item.append(reasons);
      }
      flagged.append(item);
    }
  }

  async function loadExerciseReview(message = "") {
    if (!canReviewExercise() || el("wellness-modal").classList.contains("hidden")) return;
    const request = ++exerciseReviewRequest;
    const section = el("wellness-exercise-review");
    const p_program_id = el("wellness-fitness-program").value || null;
    section.hidden = false;
    el("wellness-exercise-editor").hidden = !canWrite();
    section.setAttribute("aria-busy", "true");
    setStatus("wellness-exercise-status", "Loading workout suggestions…");
    try {
      const { data, error } = await client.rpc("wave2_workout_recommendations", { p_contact_id: contact.id, p_program_id });
      if (request !== exerciseReviewRequest) return;
      if (error) throw error;
      renderExerciseReview(data);
      const scope = p_program_id ? "Selected fitness program" : "Published workout library";
      const count = `${data.candidates.length} of ${data.candidate_count} suggestions and ${data.review.length} of ${data.review_count} flagged workouts shown.`;
      setStatus("wellness-exercise-status", [message, scope + ".", count].filter(Boolean).join(" "), message ? "success" : "");
    } catch {
      if (request !== exerciseReviewRequest) return;
      el("wellness-exercise-candidates").replaceChildren();
      el("wellness-exercise-flagged").replaceChildren();
      setStatus("wellness-exercise-status", "Workout suggestions could not be loaded. Reopen Wellness to retry.", "error");
    } finally {
      if (request === exerciseReviewRequest) section.removeAttribute("aria-busy");
    }
  }

  async function changeExerciseRestriction(action, params) {
    if (!canReviewExercise() || !canWrite() || exerciseMutation) return;
    const session = exerciseReviewSession;
    setExerciseMutationPending(true);
    setStatus("wellness-exercise-status", "Saving restriction…");
    try {
      const { error } = await client.rpc(action, { p_contact_id: contact.id, ...params });
      if (session !== exerciseReviewSession) return;
      if (error) throw error;
      const recorded = action === "wave2_record_exercise_restriction";
      if (recorded) {
        el("wellness-exercise-form").reset();
        el("wellness-exercise-editor").open = false;
        exerciseSaveAttempt = null;
      }
      await loadExerciseReview(recorded ? "Restriction saved." : "Restriction resolved.");
    } catch {
      if (session === exerciseReviewSession) setStatus("wellness-exercise-status", "The restriction could not be saved. Please retry.", "error");
    } finally {
      if (session === exerciseReviewSession) setExerciseMutationPending(false);
    }
  }

  function recordExerciseRestriction(event) {
    event.preventDefault();
    if (!canReviewExercise() || !canWrite() || exerciseMutation) return;
    const values = new FormData(event.currentTarget);
    const params = {
      p_kind: values.get("kind"),
      p_label: values.get("label").trim(),
      p_avoid_movements: values.getAll("movement"),
      p_avoid_muscles: values.getAll("muscle"),
      p_notes: values.get("notes").trim()
    };
    if (!params.p_label || !(params.p_avoid_movements.length || params.p_avoid_muscles.length)) {
      setStatus("wellness-exercise-status", "Enter a label and select at least one movement or muscle area.", "error");
      return;
    }
    const signature = JSON.stringify(params);
    if (exerciseSaveAttempt?.signature !== signature) exerciseSaveAttempt = { signature, id: crypto.randomUUID() };
    void changeExerciseRestriction("wave2_record_exercise_restriction", { ...params, p_id: exerciseSaveAttempt.id });
  }

  function openModal(){
    if(!membership)return;
    ["wellness-meal-form","wellness-fitness-form"].forEach(id=>el(id)?.querySelectorAll("input,select,textarea,button").forEach(input=>input.disabled=!canWrite()));
    renderModal();
    el("wellness-modal").classList.remove("hidden");
    el("wellness-modal").setAttribute("aria-hidden","false");
    void loadExerciseReview();
  }

  async function refreshAll(){
    const selected=contact;if(!selected)return;
    await loadWellness(selected.id,selected);
    if(contact?.id!==selected.id)return;
    renderModal();
    await portal.loadDashboard();
  }

  async function assignMealPlan(event){
    event.preventDefault();
    if(!contact||busy||!canWrite())return;
    const token=epoch;
    const templateId=el("wellness-meal-template").value;
    if(!templateId){
      setStatus("wellness-meal-status","Choose a published meal-plan template.","error");
      return;
    }

    setStatus("wellness-meal-status","Assigning meal plan...");
    busy=true;
    const {data,error}=await client.rpc("assign_meal_plan_template",{
      p_contact_id:contact.id,
      p_template_id:templateId,
      p_starts_on:el("wellness-meal-start").value||todayIso(),
      p_title:el("wellness-meal-title").value.trim()||null,
      p_notes:el("wellness-meal-notes").value.trim()||null
    });
    if(!current(token))return;busy=false;
    if(error){
      setStatus("wellness-meal-status",error.message,"error");
      return;
    }

    setStatus("wellness-meal-status","Meal plan assigned.","success");
    await refreshAll();
  }

  async function generateGrocery(){
    if(!activeMealPlan||busy||!canWrite())return;
    const token=epoch;
    setStatus("wellness-meal-status","Generating grocery list...");
    busy=true;
    const {data,error}=await client.rpc("generate_grocery_list_for_meal_plan",{
      p_meal_plan_id:activeMealPlan.id,
      p_title:null
    });
    if(!current(token))return;busy=false;
    if(error){
      setStatus("wellness-meal-status",error.message,"error");
      return;
    }
    setStatus("wellness-meal-status","Grocery list generated.","success");
    await refreshAll();
  }

  async function assignFitness(event){
    event.preventDefault();
    if(!contact||busy||!canWrite())return;
    const token=epoch;
    const programId=el("wellness-fitness-program").value;
    if(!programId){
      setStatus("wellness-fitness-status","Choose a published fitness program.","error");
      return;
    }

    setStatus("wellness-fitness-status","Assigning fitness program...");
    busy=true;
    const {data,error}=await client.rpc("assign_fitness_program",{
      p_contact_id:contact.id,
      p_program_id:programId,
      p_starts_on:el("wellness-fitness-start").value||todayIso(),
      p_title:el("wellness-fitness-title").value.trim()||null,
      p_notes:el("wellness-fitness-notes").value.trim()||null
    });
    if(!current(token))return;busy=false;
    if(error){
      setStatus("wellness-fitness-status",error.message,"error");
      return;
    }

    setStatus("wellness-fitness-status","Fitness program assigned.","success");
    await refreshAll();
  }

  document.addEventListener("ra:contact-opened",(event)=>{
    const selectedId=event.detail.contactId;
    loadWellness(selectedId,event.detail.contact).catch((error)=>{
      if(contact?.id!==selectedId)return;
      console.error("Wellness workspace load failed",error);
      setStatus("client-wellness-status",error.message||"Wellness data could not be loaded.","error");
    });
  });

  document.addEventListener("ra:contact-closed",clearWellness);
  document.addEventListener("ra:staff-access-reset",clearWellness);

  el("client-manage-wellness").addEventListener("click",openModal);
  el("wellness-meal-form").addEventListener("submit",assignMealPlan);
  el("wellness-grocery-generate").addEventListener("click",generateGrocery);
  el("wellness-fitness-form").addEventListener("submit",assignFitness);
  if (el("wellness-exercise-form")) {
    exerciseTagInputs("wellness-exercise-movements", "movement", movementTags);
    exerciseTagInputs("wellness-exercise-muscles", "muscle", muscleTags);
    el("wellness-exercise-form").addEventListener("submit", recordExerciseRestriction);
    el("wellness-fitness-program").addEventListener("change", () => { void loadExerciseReview(); });
  }
  document.querySelectorAll("[data-wellness-close]").forEach((node)=>node.addEventListener("click",closeModal));
  document.addEventListener("keydown",(event)=>{
    if(event.key==="Escape"&&!el("wellness-modal").classList.contains("hidden")) closeModal();
  });
})();
