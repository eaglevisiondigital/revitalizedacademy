(() => {
  "use strict";

  const environment = window.RVA_ENV;
  const productionOrigins = ["https://revitalizedacademy.com", "https://www.revitalizedacademy.com", "https://revitalizedacademy.netlify.app"];
  const binding = environment?.allowedOrigins?.includes(window.location.origin) ? environment
    : !environment && !window.RVA_PUBLIC_CONFIG && productionOrigins.includes(window.location.origin) ? {
      environment: "production",
      supabaseUrl: "https://voalfpxiyznnqfcqcymd.supabase.co",
      supabaseKey: "sb_publishable_09WCwErmz_KpKsI7AtlHyg_SQtHWmZd",
      recoveryRedirect: "https://revitalizedacademy.com/portal/password-reset.html"
    } : null;
  if (!binding || !window.supabase) {
    document.querySelector("#session-restore-card h1").textContent = "Staff sign-in unavailable";
    document.querySelector("#session-restore-card .auth-copy p:last-child").textContent = "Reload the page and try again.";
    return;
  }
  const isolated = binding.environment !== "production";

  const initialHash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const initialQuery = new URLSearchParams(window.location.search);
  const requestedContact = initialQuery.get("contact");
  let pendingContactId = requestedContact?.length === 36 && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestedContact)
    ? requestedContact : null;
  let initialFlowType = initialHash.get("type") || initialQuery.get("type") || "";
  let staffSetupRequested = initialQuery.get("setup") === "staff";
  const initialAuthError = initialHash.get("error_description") || initialQuery.get("error_description") || "";
  if (initialFlowType === "recovery") {
    window.location.replace(binding.recoveryRedirect + window.location.search + window.location.hash);
    return;
  }
  const requestFetch = window.RA_MFA?.requestFetch || window.fetch?.bind(window);
  const authClient = window.supabase.createClient(binding.supabaseUrl, binding.supabaseKey, {
    ...(requestFetch ? { global: { fetch: requestFetch } } : {}),
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  });

  const el = (id) => document.getElementById(id);
  const authView = el("auth-view");
  const portalView = el("portal-view");
  const sharedPortalPage = el("shared-portal-page");
  const advocateHost = el("advocate-workspace");
  const advocateEnabled = window.RVA_PUBLIC_CONFIG?.affiliateOfficeEnabled === true;
  const advocateRequested = advocateEnabled && initialQuery.get("workspace") === "affiliate";
  const switcher = window.RVA_DASHBOARD_SWITCHER;
  const switcherHost = el("staff-dashboard-switcher");
  const dashboardChoices = switcherHost && switcher?.mount(switcherHost, {
    current:"account",entries:el("portal-workspace-entries")
  });
  const sessionRestoreCard = el("session-restore-card");
  const loginCard = el("login-card");
  const loginForm = el("login-form");
  const passwordCard = el("password-card");
  const staffSetupCard = el("staff-setup-card");
  const pendingCard = el("pending-card");
  const loginStatus = el("login-status");
  const passwordStatus = el("password-status");
  const staffSetupStatus = el("staff-setup-status");
  const portalStatus = el("portal-status");
  const contactDrawer = el("contact-drawer");
  const contactContent = el("contact-content");
  const contactLoading = el("contact-loading");
  let activeContactId = null;
  let currentUserId = null;
  let staffDirectory = [];
  let sessionEpoch=0,resolvingUser=null,terminatingSession=false,authStateSubscription=null;
  let initialSessionSettled=false,settleInitialSession;
  const initialSessionReady=new Promise((resolve)=>{settleInitialSession=(session)=>{if(initialSessionSettled)return;initialSessionSettled=true;resolve(session||null);};});
  let staffSessionLoadKey=null,staffSessionLoadPromise=null;
  let staffAccessState="ready",currentStaffAccess=null;
  let advocateWorkspace=null,advocateWasVisible=false;
  const accessDenied=error=>["42501","28000","PGRST301","PGRST302","PGRST303"].includes(error?.code)||[401,403].includes(error?.status);

  function clearAdvocateWorkspace(){
    const previous=advocateWorkspace;
    advocateWorkspace=null;
    previous?.dispose?.();
    advocateHost?.replaceChildren();
    advocateHost?.classList.add("hidden");
    sharedPortalPage?.classList.remove("hidden");
    if(previous?.title)document.title=previous.title;
  }

  function resetStaffAccess(){
    clearAdvocateWorkspace();
    staffAccessState="ready";currentStaffAccess=null;
    sessionEpoch++;resolvingUser=null;currentUserId=null;staffDirectory=[];activeContactId=null;
    staffSessionLoadKey=null;staffSessionLoadPromise=null;
    dashboardChoices?.update({staffRole:null,advocate:false,healthHope:false});
    document.dispatchEvent(new CustomEvent("ra:staff-access-reset"));
    document.dispatchEvent(new CustomEvent("ra:contact-closed"));
  }

  function captureStaffSession(){
    if(terminatingSession||!currentUserId||!portalView?.isConnected||portalView.classList.contains("hidden"))return null;
    return Object.freeze({epoch:sessionEpoch,userId:currentUserId});
  }

  function isStaffSessionCurrent(token){
    return Boolean(
      token&&
      !terminatingSession&&
      staffAccessState==="ready"&&
      currentUserId&&
      token.epoch===sessionEpoch&&
      token.userId===currentUserId&&
      portalView?.isConnected&&
      !portalView.classList.contains("hidden")
    );
  }

  function createAuthenticatedTaskGuard(){
    let taskEpoch=0;
    return {
      begin(){
        const session=captureStaffSession();
        return session?Object.freeze({taskEpoch:++taskEpoch,session}):null;
      },
      current(task){
        return Boolean(task&&task.taskEpoch===taskEpoch&&isStaffSessionCurrent(task.session));
      },
      cancel(){taskEpoch++;}
    };
  }

  function endStaffDocument(){
    if(terminatingSession)return;
    const wasAdvocate=Boolean(advocateWorkspace);
    terminatingSession=true;
    try{authStateSubscription?.unsubscribe();}catch{}
    authStateSubscription=null;
    try{authClient.auth.stopAutoRefresh?.();}catch{}
    resetStaffAccess();
    const restartUrl=new URL(window.location.pathname,window.location.origin);
    if(advocateRequested)restartUrl.searchParams.set("workspace","affiliate");
    restartUrl.searchParams.set("staff_session",String(Date.now()));
    const notice=document.createElement("main");
    notice.className="auth-card secure-session-restart";
    const heading=document.createElement("h1");heading.textContent="Securing your account change";
    const copy=document.createElement("p");copy.textContent=wasAdvocate
      ? "Your previous Advocate Office has been cleared. Continue to refresh access for the account that is now signed in."
      : "Your previous staff workspace has been cleared. Continue to refresh access for the account that is now signed in.";
    const link=document.createElement("a");link.className="primary-button";link.href=restartUrl.href;link.textContent="Continue securely";
    notice.append(heading,copy,link);
    document.body.replaceChildren(notice);
    window.location.replace(restartUrl.href);
  }


  const metricDefinitions = [
    ["clients", "Active clients"],
    ["assessment_leads", "Assessment leads"],
    ["applicants", "Applicants"],
    ["needs_attention", "Needs attention", true],
    ["consultations_scheduled", "Consultations"],
    ["followups_due_24h", "Due in 24 hours", true],
    ["total_contacts", "Total contacts"],
    ["webinar_leads", "Webinar leads"],
    ["completed_assessments", "Assessments complete"],
    ["completed_enrollments", "Enrollments complete"],
    ["webinar_registrations", "Webinar registrations"],
    ["refuel_interest", "ReFuel interest"]
  ];

  function showStatus(target, message, type = "") {
    target.textContent = message || "";
    target.className = "form-status" + (type ? " " + type : "");
  }

  function cleanLabel(value) {
    return String(value || "Not started").replaceAll("_", " ");
  }

  function titleCase(value) {
    return cleanLabel(value).replace(/\baffiliate\b/gi, "advocate").replace(/\b\w/g, (letter) => letter.toUpperCase());
  }

  function formatDate(value, includeTime = false) {
    if (!value) return "Not set";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Not set";
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: includeTime ? undefined : "numeric",
      hour: includeTime ? "numeric" : undefined,
      minute: includeTime ? "2-digit" : undefined
    }).format(date);
  }

  function personName(row) {
    const name = [row.first_name, row.last_name].filter(Boolean).join(" ").trim();
    return name || row.email || "Unnamed contact";
  }

  function makeBadge(value) {
    const span = document.createElement("span");
    const normalized = String(value || "not_started").toLowerCase();
    span.className = "status-badge " + normalized.replaceAll(" ", "_");
    span.textContent = titleCase(normalized);
    return span;
  }


  function staffName(userId) {
    if (!userId) return "Unassigned";
    const match = staffDirectory.find((staff) => staff.user_id === userId);
    return match?.display_name || "Assigned staff";
  }

  function toDatetimeLocal(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const pad = (part) => String(part).padStart(2, "0");
    return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate()) + "T" + pad(date.getHours()) + ":" + pad(date.getMinutes());
  }

  function fromDatetimeLocal(value) {
    return value ? new Date(value).toISOString() : null;
  }

  function displayJson(value) {
    if (value === null || value === undefined) return "";
    if (typeof value === "string") return value;
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }

  function populateStaffSelect(select, selectedValue = "") {
    select.replaceChildren();
    const unassigned = document.createElement("option");
    unassigned.value = "";
    unassigned.textContent = "Unassigned";
    select.append(unassigned);

    staffDirectory.forEach((staff) => {
      const option = document.createElement("option");
      option.value = staff.user_id;
      option.textContent = staff.display_name + " · " + titleCase(staff.role);
      option.selected = staff.user_id === selectedValue;
      select.append(option);
    });
  }

  async function loadStaffDirectory() {
    const epoch=sessionEpoch;
    const { data, error } = await authClient
      .from("staff_directory")
      .select("user_id,display_name,role")
      .order("display_name");
    if(epoch!==sessionEpoch||terminatingSession)return;
    if (error) {
      staffDirectory = [];
      return;
    }
    staffDirectory = data || [];
  }

  async function logActivity(contactId, activityType, title, detail = null, metadata = {}) {
    if (!currentUserId || !contactId) return;
    await authClient.from("contact_activity").insert({
      contact_id: contactId,
      activity_type: activityType,
      title,
      detail,
      actor_user_id: currentUserId,
      metadata
    });
  }

  function makeJourneyCard(label, status, detail) {
    const card = document.createElement("div");
    card.className = "journey-card";
    const labelEl = document.createElement("span");
    labelEl.textContent = label;
    const statusEl = document.createElement("strong");
    statusEl.textContent = titleCase(status || "not_started");
    const detailEl = document.createElement("small");
    detailEl.textContent = detail || "No additional activity yet";
    card.append(labelEl, statusEl, detailEl);
    return card;
  }

  function renderNotes(rows) {
    const list = el("contact-notes-list");
    list.replaceChildren();
    if (!rows.length) {
      const empty = document.createElement("div");
      empty.className = "drawer-empty";
      empty.textContent = "No internal notes yet.";
      list.append(empty);
      return;
    }

    rows.forEach((row) => {
      const item = document.createElement("article");
      item.className = "record-item";
      const top = document.createElement("div");
      top.className = "record-item-top";
      const author = document.createElement("strong");
      author.textContent = staffName(row.author_user_id);
      const date = document.createElement("span");
      date.className = "record-item-meta";
      date.textContent = formatDate(row.created_at, true);
      const note = document.createElement("p");
      note.textContent = row.note;
      top.append(author, date);
      item.append(top, note);
      list.append(item);
    });
  }

  function renderContactTasks(rows) {
    const list = el("contact-tasks-list");
    list.replaceChildren();
    if (!rows.length) {
      const empty = document.createElement("div");
      empty.className = "drawer-empty";
      empty.textContent = "No tasks for this contact.";
      list.append(empty);
      return;
    }

    rows.forEach((row) => {
      const item = document.createElement("article");
      item.className = "record-item task-item" + (row.status === "completed" ? " completed" : "");
      const top = document.createElement("div");
      top.className = "record-item-top";
      const title = document.createElement("strong");
      title.textContent = row.title;
      const meta = document.createElement("span");
      meta.className = "record-item-meta";
      meta.textContent = titleCase(row.priority) + (row.due_at ? " · " + formatDate(row.due_at, true) : "");
      top.append(title, meta);

      const assignment = document.createElement("p");
      assignment.textContent = "Assigned to: " + staffName(row.assigned_to);

      item.append(top, assignment);

      if (row.status === "open") {
        const actions = document.createElement("div");
        actions.className = "task-actions";
        const complete = document.createElement("button");
        complete.className = "mini-button";
        complete.type = "button";
        complete.textContent = "Mark complete";
        complete.addEventListener("click", () => completeContactTask(row.id, row.title));
        actions.append(complete);
        item.append(actions);
      }

      list.append(item);
    });
  }

  function renderTags(rows) {
    const list = el("contact-tags-list");
    list.replaceChildren();

    if (!rows.length) {
      const empty = document.createElement("span");
      empty.className = "drawer-empty";
      empty.textContent = "No tags yet.";
      list.append(empty);
      return;
    }

    rows.forEach((row) => {
      const automatic = row.source === "automatic" || row.source === "system";
      const chip = document.createElement("span");
      chip.className = "tag-chip" + (automatic ? " auto" : "");

      const label = document.createElement("span");
      label.textContent = row.tag;
      chip.append(label);

      if (automatic) {
        const mark = document.createElement("small");
        mark.className = "tag-auto-mark";
        mark.textContent = "AUTO";
        chip.append(mark);
      } else {
        const remove = document.createElement("button");
        remove.type = "button";
        remove.setAttribute("aria-label", "Remove " + row.tag);
        remove.textContent = "×";
        remove.addEventListener("click", () => removeContactTag(row.id, row.tag));
        chip.append(remove);
      }

      list.append(chip);
    });
  }

  function renderActivity(rows) {
    const list = el("contact-activity-list");
    list.replaceChildren();

    if (!rows.length) {
      const empty = document.createElement("div");
      empty.className = "drawer-empty";
      empty.textContent = "No recorded activity yet.";
      list.append(empty);
      return;
    }

    rows.forEach((row) => {
      const item = document.createElement("div");
      item.className = "activity-item";
      const dot = document.createElement("span");
      dot.className = "activity-dot";
      const copy = document.createElement("div");
      copy.className = "activity-copy";
      const title = document.createElement("strong");
      title.textContent = row.title || titleCase(row.activity_type);
      const detail = document.createElement("p");
      detail.textContent = row.detail || "";
      const time = document.createElement("time");
      time.textContent = formatDate(row.created_at, true);
      copy.append(title);
      if (row.detail) copy.append(detail);
      copy.append(time);
      item.append(dot, copy);
      list.append(item);
    });
  }

  async function openContact(contactId) {
    if (!contactId) return;
    const epoch=sessionEpoch;
    activeContactId = contactId;
    contactDrawer.classList.remove("hidden");
    contactDrawer.setAttribute("aria-hidden", "false");
    contactContent.classList.add("hidden");
    contactLoading.classList.remove("hidden");
    contactLoading.textContent = "Loading contact record...";

    if (!staffDirectory.length) await loadStaffDirectory();

    const [
      contactResult,
      workflowsResult,
      webinarResult,
      refuelResult,
      notesResult,
      tasksResult,
      tagsResult,
      activityResult
    ] = await Promise.all([
      authClient.from("contacts").select("*").eq("id", contactId).single(),
      authClient.from("workflow_records").select("id,workflow_type,status,current_step,completion_percent,last_activity_at,completed_at").eq("contact_id", contactId).order("created_at", { ascending: false }),
      authClient.from("webinar_registrations").select("status,payment_status,registered_at,attended_at,primary_goal").eq("contact_id", contactId).order("registered_at", { ascending: false }).limit(1),
      authClient.from("refuel_interest").select("status,created_at").eq("contact_id", contactId).maybeSingle(),
      authClient.from("contact_notes").select("id,note,created_at,author_user_id").eq("contact_id", contactId).order("created_at", { ascending: false }).limit(30),
      authClient.from("follow_up_tasks").select("id,title,due_at,status,priority,assigned_to,created_by,created_at,completed_at").eq("contact_id", contactId).order("created_at", { ascending: false }).limit(30),
      authClient.from("contact_tags").select("id,tag,source,rule_key,created_at").eq("contact_id", contactId).order("tag"),
      authClient.from("contact_activity").select("id,activity_type,title,detail,actor_user_id,metadata,created_at").eq("contact_id", contactId).order("created_at", { ascending: false }).limit(40)
    ]);

    if(epoch!==sessionEpoch||activeContactId!==contactId||terminatingSession)return;
    const failed = [contactResult, workflowsResult, webinarResult, refuelResult, notesResult, tasksResult, tagsResult, activityResult].find((result) => result.error);
    if (failed?.error) {
      contactLoading.textContent = "This contact record could not be loaded. " + failed.error.message;
      return;
    }

    const contact = contactResult.data;
    const workflows = workflowsResult.data || [];
    const vitality = workflows.find((row) => row.workflow_type === "vitality_assessment");
    const enrollment = workflows.find((row) => row.workflow_type === "enrollment");
    const webinar = (webinarResult.data || [])[0];
    const refuel = refuelResult.data;

    el("contact-title").textContent = personName(contact);
    const badges = el("contact-badges");
    badges.replaceChildren();
    badges.append(makeBadge(contact.lifecycle_stage), makeBadge(contact.follow_up_status));

    el("contact-email").textContent = contact.email || "Not provided";
    el("contact-phone").textContent = contact.phone || "Not provided";
    el("contact-location").textContent = [contact.city, contact.state, contact.country].filter(Boolean).join(", ") || "Not provided";
    el("contact-source").textContent = contact.last_source || contact.first_source || "Not recorded";
    el("contact-created").textContent = formatDate(contact.created_at, true);
    el("contact-assigned-name").textContent = staffName(contact.assigned_to);

    const emailAction = el("contact-email-action");
    if (contact.email) {
      emailAction.href = "mailto:" + encodeURIComponent(contact.email) + "?subject=" + encodeURIComponent("ReVitalized Academy follow-up");
      emailAction.classList.remove("disabled");
    } else {
      emailAction.href = "#";
      emailAction.classList.add("disabled");
    }

    const callAction = el("contact-call-action");
    if (contact.phone) {
      callAction.href = "tel:" + String(contact.phone).replace(/[^+\d]/g, "");
      callAction.classList.remove("disabled");
    } else {
      callAction.href = "#";
      callAction.classList.add("disabled");
    }

    const journeyGrid = el("contact-journey-grid");
    journeyGrid.replaceChildren(
      makeJourneyCard("Vitality roadmap", vitality?.status, vitality ? (vitality.completion_percent || 0) + "% complete" + (vitality.current_step ? " · " + vitality.current_step : "") : "Not started"),
      makeJourneyCard("Enrollment", enrollment?.status, enrollment ? (enrollment.completion_percent || 0) + "% complete" + (enrollment.current_step ? " · " + enrollment.current_step : "") : "Not started"),
      makeJourneyCard("Webinar", webinar?.status, webinar ? "Payment: " + titleCase(webinar.payment_status) : "No registration"),
      makeJourneyCard("ReFuel", refuel?.status, refuel ? "Joined " + formatDate(refuel.created_at) : "No interest record")
    );

    el("contact-lifecycle").value = contact.lifecycle_stage || "lead";
    el("contact-followup-status").value = contact.follow_up_status || "new";
    el("contact-consultation-status").value = contact.consultation_status || "not_scheduled";
    populateStaffSelect(el("contact-assigned-to"), contact.assigned_to || "");
    el("contact-next-followup").value = toDatetimeLocal(contact.next_follow_up_at);
    populateStaffSelect(el("contact-task-assigned"), currentUserId || "");

    renderNotes(notesResult.data || []);
    renderContactTasks(tasksResult.data || []);
    renderTags(tagsResult.data || []);
    renderActivity(activityResult.data || []);

    showStatus(el("contact-status-message"), "");
    showStatus(el("contact-note-message"), "");
    showStatus(el("contact-task-message"), "");
    showStatus(el("contact-tag-message"), "");
    contactLoading.classList.add("hidden");
    contactContent.classList.remove("hidden");
    document.dispatchEvent(new CustomEvent("ra:contact-opened", {
      detail: { contactId, contact }
    }));
  }

  function closeContact() {
    activeContactId = null;
    contactDrawer.classList.add("hidden");
    contactDrawer.setAttribute("aria-hidden", "true");
    contactContent.classList.add("hidden");
    contactLoading.classList.remove("hidden");
    document.dispatchEvent(new CustomEvent("ra:contact-closed"));
  }

  async function completeContactTask(taskId, taskTitle) {
    const { error } = await authClient.from("follow_up_tasks").update({
      status: "completed",
      completed_at: new Date().toISOString()
    }).eq("id", taskId);

    if (error) {
      showStatus(el("contact-task-message"), error.message, "error");
      return;
    }

    await logActivity(activeContactId, "task_completed", "Task completed", taskTitle);
    await Promise.all([openContact(activeContactId), loadDashboard()]);
  }

  async function removeContactTag(tagId, tagName) {
    const { error } = await authClient.from("contact_tags").delete().eq("id", tagId);
    if (error) {
      showStatus(el("contact-tag-message"), error.message, "error");
      return;
    }

    await logActivity(activeContactId, "tag_removed", "Tag removed", tagName);
    await openContact(activeContactId);
  }

  function wireContactOpen(element, contactId) {
    element.classList.add("contact-clickable");
    element.tabIndex = 0;
    element.setAttribute("role", "button");
    element.setAttribute("aria-label", "Open contact record");
    element.addEventListener("click", () => openContact(contactId));
    element.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openContact(contactId);
      }
    });
  }


  function togglePasswordVisibility(button){
    const input=el(button.dataset.passwordToggle);
    if(!input)return;
    const showing=input.type==="text";
    input.type=showing?"password":"text";
    button.setAttribute("aria-pressed",String(!showing));
    button.setAttribute("aria-label",showing?"Show password":"Hide password");
    button.classList.toggle("is-visible", !showing);
  }

  document.querySelectorAll("[data-password-toggle]").forEach((button)=>{
    button.addEventListener("click",()=>togglePasswordVisibility(button));
  });

  function showPasswordSetup() {
    if(currentUserId){endStaffDocument();return;}
    resetStaffAccess();
    authView.classList.remove("hidden");
    portalView.classList.add("hidden");
    sessionRestoreCard.classList.add("hidden");
    loginCard.classList.add("hidden");
    loginForm.classList.add("hidden");
    staffSetupCard.classList.add("hidden");
    pendingCard.classList.add("hidden");
    passwordCard.classList.remove("hidden");
    el("new-password").focus();
  }

  function showStaffSetupRecovery(message="") {
    if(currentUserId){endStaffDocument();return;}
    resetStaffAccess();
    authView.classList.remove("hidden");
    portalView.classList.add("hidden");
    sessionRestoreCard.classList.add("hidden");
    loginCard.classList.add("hidden");
    loginForm.classList.add("hidden");
    passwordCard.classList.add("hidden");
    pendingCard.classList.add("hidden");
    staffSetupCard.classList.remove("hidden");
    showStatus(staffSetupStatus,message);
    el("staff-setup-email").focus();
  }

  function showLogin() {
    if(currentUserId){endStaffDocument();return;}
    resetStaffAccess();
    authView.classList.remove("hidden");
    portalView.classList.add("hidden");
    sessionRestoreCard.classList.add("hidden");
    loginCard.classList.remove("hidden");
    loginForm.classList.remove("hidden");
    staffSetupCard.classList.add("hidden");
    passwordCard.classList.add("hidden");
    pendingCard.classList.add("hidden");
  }

  function showPending() {
    if(currentUserId){endStaffDocument();return;}
    resetStaffAccess();
    authView.classList.remove("hidden");
    portalView.classList.add("hidden");
    sessionRestoreCard.classList.add("hidden");
    loginCard.classList.add("hidden");
    loginForm.classList.add("hidden");
    staffSetupCard.classList.add("hidden");
    passwordCard.classList.add("hidden");
    pendingCard.classList.remove("hidden");
    el("pending-password").classList.toggle("hidden", isolated);
    el("pending-staff-copy")?.classList.remove("hidden");
    el("advocate-unavailable")?.classList.add("hidden");
  }

  function showPortal(staff) {
    dashboardChoices?.update({staffRole:staff.role});
    authView.classList.add("hidden");
    portalView.classList.remove("hidden");
    el("staff-name").textContent = staff.display_name || "";
    el("staff-role").textContent = titleCase(staff.role);
  }

  async function openAdvocateWorkspace(session,epoch,{explicit=false}={}){
    if(!advocateEnabled||!advocateHost)return false;
    // The shared Portal Auth client is the sole source of the current session.
    const attempt={userId:session.user.id,title:document.title,ready:false,dispose:null,revalidate:null};
    advocateWorkspace=attempt;
    const current=()=>!terminatingSession&&advocateWorkspace===attempt&&sessionEpoch===epoch;
    const getSession=async()=>{
      if(!current())return null;
      const {data,error}=await authClient.auth.getSession();
      return !error&&current()&&data?.session?.user?.id===attempt.userId?data.session:null;
    };
    const controls=document.createElement("div");
    controls.setAttribute("data-dashboard-switcher","");
    const choices=switcher?.mount(controls,{current:"advocate"});
    let choicesGeneration=0;
    function refreshChoices(){
      if(!choices||!current())return;
      const generation=++choicesGeneration;
      const update=available=>{if(current()&&generation===choicesGeneration)choices.update(available);};
      update({staffRole:null,healthHope:false});
      void (async()=>{
        try{
          const {data,error}=await authClient.rpc("get_my_staff_access");
          const staff=Array.isArray(data)?data[0]:data;
          update({staffRole:!error&&staff?.status==="active"?staff.role:null});
        }catch{}
      })();
      void switcher.checkHealthHope({getSession}).then(healthHope=>update({healthHope}));
    }
    try{
      const { connectLiveAffiliateOffice } = await import("/portal/affiliate-office/connected.mjs");
      if(!current())return false;
      const connection=connectLiveAffiliateOffice({
        doc:document,win:window,host:advocateHost,onSignOut:signOut,
        dashboardControls:choices?controls:null,
        personalLinksEnabled:window.RVA_PUBLIC_CONFIG?.affiliateReferralsEnabled!==false,
        getSession,
        ownerOfficeSetup:async(action,signature={})=>{
          if(!current())return null;
          const {data:auth,error:sessionError}=await authClient.auth.getSession();
          if(sessionError||!current()||auth?.session?.user?.id!==attempt.userId)return null;
          const {data,error}=await authClient.rpc("advocate_owner_office_setup",{
            p_action:action,...signature
          }).setHeader("Authorization","Bearer "+auth.session.access_token);
          if(!current())return null;
          if(error)throw error;
          return data;
        },
        onAccessLost:()=>{
          if(!current())return;
          clearAdvocateWorkspace();
          showPending();
          if(explicit)showAdvocateUnavailable();
        }
      });
      attempt.dispose=connection.dispose;
      attempt.revalidate=async()=>{
        await connection.revalidate();
        refreshChoices();
      };
      await connection.ready;
      if(!current()){attempt.dispose();return false;}
      attempt.ready=true;
      advocateWasVisible=true;
      portalView.classList.add("hidden");
      authView.classList.add("hidden");
      sharedPortalPage?.classList.add("hidden");
      advocateHost.classList.remove("hidden");
      advocateHost.querySelector("#page-title")?.focus();
      refreshChoices();
      return true;
    }catch{
      if(current())clearAdvocateWorkspace();
      return false;
    }
  }

  function showAdvocateUnavailable(){
    el("pending-staff-copy")?.classList.add("hidden");
    el("advocate-unavailable")?.classList.remove("hidden");
  }

  async function resolveStaff(session) {
    if(terminatingSession)return;
    const previousUser=currentUserId||advocateWorkspace?.userId;
    if(previousUser&&previousUser!==session?.user?.id){endStaffDocument();return;}
    clearAdvocateWorkspace();
    const renewing=Boolean(currentUserId&&currentUserId===session?.user?.id);
    const epoch=++sessionEpoch;resolvingUser=session?.user?.id||null;
    if(renewing){staffAccessState="refreshing";document.dispatchEvent(new CustomEvent("ra:staff-access-refreshing"));}
    if (!session?.user) {
      showLogin();
      return;
    }

    const metadata=session.user.user_metadata||{};
    const pendingProductionInvite=!isolated && metadata.staff_invite===true && metadata.staff_invite_completed!==true;
    if (initialFlowType === "invite" || staffSetupRequested || pendingProductionInvite) {
      showPasswordSetup();
      return;
    }

    if(advocateRequested){
      const opened=await openAdvocateWorkspace(session,epoch,{explicit:true});
      if(!opened&&epoch===sessionEpoch&&!terminatingSession){showPending();showAdvocateUnavailable();}
      return;
    }

    let accessResult;
    try{accessResult=await authClient.rpc("get_my_staff_access");}catch{accessResult={error:{code:"NETWORK"}};}
    const { data: staffRows, error } = accessResult;
    if(epoch!==sessionEpoch||terminatingSession)return;
    const staff = Array.isArray(staffRows) ? (staffRows[0] || null) : staffRows;

    if (error) {
      if(renewing&&!accessDenied(error)){
        staffAccessState="temporary";
        document.dispatchEvent(new CustomEvent("ra:staff-access-unavailable"));
        showStatus(portalStatus,"Staff access could not be rechecked. Private review is paused; reconnect without refreshing this page.","error");
        return;
      }
      showLogin();
      showStatus(loginStatus, "Your login worked, but staff access could not be checked. Please try again.", "error");
      return;
    }

    if (!staff) {
      if(!renewing&&await openAdvocateWorkspace(session,epoch))return;
      if(epoch===sessionEpoch&&!terminatingSession)showPending();
      return;
    }

    if (staff.status !== "active") {
      showLogin();
      showStatus(
        loginStatus,
        staff.status === "suspended"
          ? "Your ReVitalized staff access is currently suspended. Please contact an owner or administrator."
          : "Your ReVitalized staff access is inactive. Please contact an owner or administrator.",
        "error"
      );
      await authClient.auth.signOut();
      return;
    }

    if(renewing){
      // A token renewal is not a dashboard navigation. Authoritative changes still
      // tear down the document; unchanged access never rebuilds private components.
      if(!currentStaffAccess||["role","contact_scope","onboarding_status"].some(key=>staff[key]!==currentStaffAccess[key])){endStaffDocument();return;}
      currentStaffAccess={...staff};staffAccessState="ready";
      document.dispatchEvent(new CustomEvent("ra:staff-access-refreshed"));
      document.dispatchEvent(new CustomEvent("ra:permissions-refresh"));
      return;
    }

    currentUserId = session.user.id;
    currentStaffAccess={...staff};staffAccessState="ready";
    await loadStaffDirectory();
    if(epoch!==sessionEpoch||terminatingSession)return;
    showPortal(staff);
    // The required staff agreement must be available before operational data
    // queries succeed: pending coaches are intentionally denied dashboard reads.
    document.dispatchEvent(new CustomEvent("ra:staff-session-ready", {
      detail: { ndaRequired: staff.role === "coach" && staff.onboarding_status === "pending" }
    }));
    if (!pendingContactId || !["complete", "waived"].includes(staff.onboarding_status)) {
      await loadDashboard();
      return;
    }

    const contactId = pendingContactId;
    pendingContactId = null;
    const url = new URL(window.location.href);
    url.searchParams.delete("contact");
    window.history.replaceState(window.history.state, "", url);
    const contactOpen = openContact(contactId);
    el("contact-close").focus();
    await Promise.all([loadDashboard(), contactOpen]);
  }

  function staffSessionKey(session){
    return session?.user?.id+":"+(session?.access_token||"current");
  }

  function restoreStaffSession(session,{force=false}={}){
    if(!session?.user)return Promise.resolve(false);
    const key=staffSessionKey(session);
    if(!force&&((currentUserId===session.user.id&&!portalView.classList.contains("hidden"))||
      (advocateWorkspace?.ready&&advocateWorkspace.userId===session.user.id)))return Promise.resolve(true);
    if(staffSessionLoadKey===key&&staffSessionLoadPromise)return staffSessionLoadPromise;
    staffSessionLoadKey=key;
    const pending=resolveStaff(session).then(()=>currentUserId===session.user.id||
      (advocateWorkspace?.ready===true&&advocateWorkspace.userId===session.user.id));
    staffSessionLoadPromise=pending.finally(()=>{
      if(staffSessionLoadKey===key)staffSessionLoadPromise=null;
    });
    return staffSessionLoadPromise;
  }

  async function reauthorizeStaffSession(){
    const actor=currentUserId;if(!actor||terminatingSession)return false;
    let result;try{result=await authClient.auth.getSession();}catch{return false;}
    if(terminatingSession||currentUserId!==actor)return false;
    if(result.error){if(accessDenied(result.error))endStaffDocument();return false;}
    if(result.data?.session?.user?.id!==actor){endStaffDocument();return false;}
    await restoreStaffSession(result.data.session,{force:true});
    return !terminatingSession&&currentUserId===actor&&staffAccessState==="ready";
  }

  async function loadDashboard() {
    const epoch=sessionEpoch;
    if(terminatingSession)return;
    showStatus(portalStatus, "Loading current data...");

    const [metricsResult, followupResult, tasksResult, contactsResult] = await Promise.all([
      authClient.from("admin_dashboard_metrics").select("*").single(),
      authClient.from("admin_followup_queue").select("*").limit(12),
      authClient.from("admin_due_tasks").select("*").limit(12),
      authClient.from("admin_contact_overview").select("*").order("created_at", { ascending: false }).limit(100)
    ]);
    if(epoch!==sessionEpoch||terminatingSession)return;

    const firstError = [metricsResult, followupResult, tasksResult, contactsResult].find((result) => result.error);
    if (firstError?.error) {
      showStatus(portalStatus, "Some dashboard data could not be loaded. " + firstError.error.message, "error");
      return;
    }

    const followups = followupResult.data || [];
    const tasks = tasksResult.data || [];
    const contacts = contactsResult.data || [];
    const metrics = {
      ...(metricsResult.data || {}),
      needs_attention: followups.length
    };

    renderMetrics(metrics);
    renderFollowups(followups);
    renderTasks(tasks);
    renderContacts(contacts);
    showStatus(portalStatus, "Live data refreshed " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + ".", "success");
    document.dispatchEvent(new CustomEvent("ra:dashboard-loaded"));
  }

  function renderMetrics(data) {
    const grid = el("metrics-grid");
    grid.replaceChildren();

    metricDefinitions.forEach(([key, label, priority]) => {
      const card = document.createElement("article");
      const numericValue = Number(data[key] || 0);
      card.className = "metric-card" + (priority && numericValue > 0 ? " priority" : "");
      const value = document.createElement("strong");
      value.textContent = numericValue.toLocaleString();
      const name = document.createElement("span");
      name.textContent = label;
      card.append(value, name);
      grid.append(card);
    });
  }

  function renderFollowups(rows) {
    const list = el("followup-list");
    list.replaceChildren();
    el("followup-count").textContent = rows.length;

    if (!rows.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No contacts currently need follow-up.";
      list.append(empty);
      return;
    }

    rows.forEach((row) => {
      const item = document.createElement("article");
      item.className = "list-item";

      const main = document.createElement("div");
      main.className = "list-main";
      const name = document.createElement("strong");
      name.textContent = personName(row);
      const details = document.createElement("span");
      details.textContent = [row.email, row.phone].filter(Boolean).join(" · ") || "Contact details pending";
      main.append(name, details);

      const meta = document.createElement("div");
      meta.className = "list-meta";
      const status = document.createElement("strong");
      status.textContent = titleCase(row.follow_up_status);
      const due = document.createElement("span");
      due.textContent = row.next_follow_up_at ? formatDate(row.next_follow_up_at, true) : "No date set";
      meta.append(status, due);

      item.append(main, meta);
      wireContactOpen(item, row.id);
      list.append(item);
    });
  }

  function renderTasks(rows) {
    const list = el("task-list");
    list.replaceChildren();
    el("task-count").textContent = rows.length;

    if (!rows.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No open tasks right now.";
      list.append(empty);
      return;
    }

    rows.forEach((row) => {
      const item = document.createElement("article");
      item.className = "list-item priority-" + String(row.priority || "normal").toLowerCase();

      const main = document.createElement("div");
      main.className = "list-main";
      const title = document.createElement("strong");
      title.textContent = row.title || "Follow-up task";
      const contact = document.createElement("span");
      contact.textContent = personName(row);
      main.append(title, contact);

      const meta = document.createElement("div");
      meta.className = "list-meta";
      const priority = document.createElement("strong");
      priority.textContent = titleCase(row.priority);
      const due = document.createElement("span");
      due.textContent = row.due_at ? formatDate(row.due_at, true) : "No due date";
      meta.append(priority, due);

      item.append(main, meta);
      wireContactOpen(item, row.contact_id);
      list.append(item);
    });
  }

  function renderContacts(rows) {
    const body = el("contacts-body");
    body.replaceChildren();

    if (!rows.length) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 7;
      td.className = "empty-state";
      td.textContent = "No contacts have been captured yet.";
      tr.append(td);
      body.append(tr);
      return;
    }

    rows.forEach((row) => {
      const tr = document.createElement("tr");

      const name = document.createElement("td");
      name.textContent = personName(row);

      const stage = document.createElement("td");
      stage.append(makeBadge(row.lifecycle_stage));

      const vitality = document.createElement("td");
      vitality.append(makeBadge(row.vitality_status));

      const enrollment = document.createElement("td");
      enrollment.append(makeBadge(row.enrollment_status));

      const webinar = document.createElement("td");
      webinar.append(makeBadge(row.webinar_status));

      const followup = document.createElement("td");
      followup.append(makeBadge(row.follow_up_status));

      const created = document.createElement("td");
      created.textContent = formatDate(row.created_at);

      tr.append(name, stage, vitality, enrollment, webinar, followup, created);
      wireContactOpen(tr, row.id);
      body.append(tr);
    });
  }

  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = el("login-email").value.trim();
    const password = el("login-password").value;
    showStatus(loginStatus, "Signing in...");

    const { data, error } = await authClient.auth.signInWithPassword({ email, password });
    if (error) {
      const message = error.code === "invalid_credentials"
        ? "Email or password is incorrect. Check your password or use Forgot your password? to reset it."
        : error.message;
      showStatus(loginStatus, message, "error");
      return;
    }

    showStatus(loginStatus, "");
    await restoreStaffSession(data.session);
  });

  async function requestStaffPasswordEmail(email,statusTarget){
    showStatus(statusTarget, "Sending a secure password setup email...");
    try {
      let data;
      if (binding.backofficeEnrollmentEnabled === true) {
        const response = await fetch("/api/backoffice/staff-password-reset", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email }),
          cache: "no-store",
          credentials: "omit",
          redirect: "error"
        });
        if (!response.ok) throw new Error("Staff recovery is unavailable");
        data = await response.json();
      } else {
        const result = await authClient.functions.invoke("staff-password-reset", { body: { email } });
        if (result.error) throw result.error;
        data = result.data;
      }
      showStatus(
        statusTarget,
        data?.message || "If that email belongs to a staff account, a secure password setup email will be sent.",
        "success"
      );
      return true;
    } catch {
      showStatus(statusTarget, "We could not send the password setup email right now. Please try again.", "error");
      return false;
    }
  }

  el("forgot-password").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    const input = el("login-email");
    const email = input.value.trim().toLowerCase();
    if (!email || !input.validity.valid) {
      showStatus(loginStatus, "Enter your email address first.", "error");
      input.focus();
      return;
    }

    button.disabled = true;
    try {
      if (isolated) {
        await requestStaffPasswordEmail(email, loginStatus);
        return;
      }
      showStatus(loginStatus, "Sending password reset email...");
      const { error } = await authClient.auth.resetPasswordForEmail(email, { redirectTo: binding.recoveryRedirect });
      if (error) throw error;
      showStatus(loginStatus, "If an account uses this email, you’ll receive a password reset link shortly.", "success");
    } catch {
      showStatus(loginStatus, "We could not request a reset link right now. Please try again shortly.", "error");
    } finally {
      button.disabled = false;
    }
  });

  el("staff-setup-form").addEventListener("submit",async(event)=>{
    event.preventDefault();
    const email=el("staff-setup-email").value.trim().toLowerCase();
    if(!email){showStatus(staffSetupStatus,"Enter the email address that received the staff invitation.","error");return;}
    await requestStaffPasswordEmail(email,staffSetupStatus);
  });
  el("staff-setup-back").addEventListener("click",()=>{
    staffSetupRequested=false;
    const cleanUrl=new URL(window.location.href);
    cleanUrl.searchParams.delete("setup");
    window.history.replaceState({},document.title,cleanUrl.pathname+cleanUrl.search+cleanUrl.hash);
    showLogin();
  });

  el("password-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const password = el("new-password").value;
    const confirm = el("confirm-password").value;

    if (password !== confirm) {
      showStatus(passwordStatus, "The passwords do not match.", "error");
      return;
    }

    showStatus(passwordStatus, "Saving your password...");
    const currentUser=(await authClient.auth.getUser()).data.user;
    const currentMeta=currentUser?.user_metadata||{};
    const { data, error } = await authClient.auth.updateUser({
      password,
      data:{
        ...currentMeta,
        staff_invite:false,
        staff_invite_completed:true
      }
    });
    if (error) {
      showStatus(passwordStatus, error.message, "error");
      return;
    }

    await authClient.rpc("complete_my_staff_invitation");

    initialFlowType = "";
    staffSetupRequested = false;
    window.history.replaceState({}, document.title, window.location.pathname);
    showStatus(passwordStatus, "Password saved. Opening your dashboard...", "success");
    const session=(await authClient.auth.getSession()).data.session;
    await restoreStaffSession(session || (data.user ? { user:data.user } : null));
  });

  async function signOut() {
    if(terminatingSession)return;
    terminatingSession=true;resetStaffAccess();
    const notice=document.createElement("p");notice.textContent="Signing out…";document.body.replaceChildren(notice);
    const {error}=await authClient.auth.signOut();
    if(error){notice.textContent="Sign-out could not finish. Please reload and try again.";return;}
    window.location.replace(window.location.pathname);
  }


  window.RA_PORTAL = {
    authClient,
    mfaTransportBound: Boolean(window.RA_MFA?.requestFetch),
    currentUserId: () => currentUserId,
    sessionEpoch: () => sessionEpoch,
    captureStaffSession,
    isStaffSessionCurrent,
    createAuthenticatedTaskGuard,
    staffAccessStatus:()=>staffAccessState,
    staffAgreementRequired:()=>currentStaffAccess?.role==="coach"&&currentStaffAccess.onboarding_status!=="complete",
    updateDashboardChoices:available=>dashboardChoices?.update(available),
    reauthorizeStaffSession,
    invalidateSession: endStaffDocument,
    openContact,
    loadDashboard,
    logActivity,
    showStatus,
    titleCase,
    formatDate,
    personName,
    makeBadge,
    renderContacts,
    staffDirectory: () => [...staffDirectory],
    currentStaffRole: () => staffDirectory.find((row) => row.user_id === currentUserId)?.role || null
  };

  el("contact-close").addEventListener("click", closeContact);
  document.querySelectorAll("[data-contact-close]").forEach((node) => node.addEventListener("click", closeContact));

  el("contact-email-action").addEventListener("click", () => {
    if (activeContactId && !el("contact-email-action").classList.contains("disabled")) {
      logActivity(activeContactId, "email_started", "Email started", "Opened email composer from the ReVitalized portal.");
    }
  });

  el("contact-call-action").addEventListener("click", () => {
    if (activeContactId && !el("contact-call-action").classList.contains("disabled")) {
      logActivity(activeContactId, "call_started", "Call started", "Opened phone action from the ReVitalized portal.");
    }
  });

  el("contact-status-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!activeContactId) return;

    showStatus(el("contact-status-message"), "Saving...");
    const updates = {
      lifecycle_stage: el("contact-lifecycle").value,
      follow_up_status: el("contact-followup-status").value,
      consultation_status: el("contact-consultation-status").value,
      assigned_to: el("contact-assigned-to").value || null,
      next_follow_up_at: fromDatetimeLocal(el("contact-next-followup").value)
    };

    const { error } = await authClient.from("contacts").update(updates).eq("id", activeContactId);
    if (error) {
      showStatus(el("contact-status-message"), error.message, "error");
      return;
    }

    await logActivity(activeContactId, "contact_updated", "Contact status updated", "Lifecycle, follow-up, consultation, assignment or follow-up date changed.", updates);
    showStatus(el("contact-status-message"), "Saved.", "success");
    await Promise.all([openContact(activeContactId), loadDashboard()]);
  });

  el("contact-note-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!activeContactId || !currentUserId) return;
    const note = el("contact-note-input").value.trim();
    if (!note) return;

    showStatus(el("contact-note-message"), "Adding note...");
    const { error } = await authClient.from("contact_notes").insert({
      contact_id: activeContactId,
      author_user_id: currentUserId,
      note
    });

    if (error) {
      showStatus(el("contact-note-message"), error.message, "error");
      return;
    }

    el("contact-note-input").value = "";
    await logActivity(activeContactId, "note_added", "Internal note added", note.slice(0, 240));
    showStatus(el("contact-note-message"), "Note added.", "success");
    await openContact(activeContactId);
  });

  el("contact-task-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!activeContactId || !currentUserId) return;
    const title = el("contact-task-title").value.trim();
    if (!title) return;

    showStatus(el("contact-task-message"), "Creating task...");
    const payload = {
      contact_id: activeContactId,
      assigned_to: el("contact-task-assigned").value || null,
      title,
      due_at: fromDatetimeLocal(el("contact-task-due").value),
      status: "open",
      priority: el("contact-task-priority").value,
      created_by: currentUserId
    };

    const { error } = await authClient.from("follow_up_tasks").insert(payload);
    if (error) {
      showStatus(el("contact-task-message"), error.message, "error");
      return;
    }

    el("contact-task-title").value = "";
    el("contact-task-due").value = "";
    el("contact-task-priority").value = "normal";
    await logActivity(activeContactId, "task_created", "Task created", title, { priority: payload.priority, due_at: payload.due_at });
    showStatus(el("contact-task-message"), "Task created.", "success");
    await Promise.all([openContact(activeContactId), loadDashboard()]);
  });

  el("contact-tag-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!activeContactId) return;
    const tag = el("contact-tag-input").value.trim();
    if (!tag) return;

    const { data: existing } = await authClient.from("contact_tags").select("id").eq("contact_id", activeContactId).ilike("tag", tag).limit(1);
    if (existing?.length) {
      showStatus(el("contact-tag-message"), "That tag is already on this contact.", "error");
      return;
    }

    const { error } = await authClient.from("contact_tags").insert({ contact_id: activeContactId, tag });
    if (error) {
      showStatus(el("contact-tag-message"), error.message, "error");
      return;
    }

    el("contact-tag-input").value = "";
    await logActivity(activeContactId, "tag_added", "Tag added", tag);
    await openContact(activeContactId);
  });

  el("logout-button").addEventListener("click", signOut);
  el("pending-logout").addEventListener("click", signOut);
  el("pending-password").addEventListener("click", () => {
    if (!isolated) showPasswordSetup();
  });
  el("refresh-button").addEventListener("click", loadDashboard);
  // portal-account.js owns all Account entry and profile/password interactions.

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (document.querySelector(".message-modal:not(.hidden)")) return;
    if (!contactDrawer.classList.contains("hidden")) closeContact();

  });

  const authStateResult=authClient.auth.onAuthStateChange((event, session) => {
    if(terminatingSession)return;
    if(event==="INITIAL_SESSION")settleInitialSession(session);
    if (event === "SIGNED_OUT") {
      settleInitialSession(null);
      if(currentUserId||advocateWorkspace||resolvingUser){endStaffDocument();return;}
      showLogin();
    } else if (["INITIAL_SESSION","SIGNED_IN","TOKEN_REFRESHED"].includes(event) && session?.user) {
      const previousUser=currentUserId||advocateWorkspace?.userId;
      if(previousUser&&previousUser!==session.user.id){endStaffDocument();return;}
      if(event==="TOKEN_REFRESHED"&&advocateWorkspace?.ready){
        const active=advocateWorkspace;
        window.setTimeout(()=>{if(advocateWorkspace===active)void active.revalidate();},0);
        return;
      }
      if(!portalView.classList.contains("hidden")&&event!=="TOKEN_REFRESHED")return;
      window.setTimeout(()=>void restoreStaffSession(session,{force:event==="TOKEN_REFRESHED"}),0);
    }
  });
  authStateSubscription=authStateResult?.data?.subscription||null;

  window.addEventListener("pagehide",()=>{
    if(advocateWorkspace){sessionEpoch++;clearAdvocateWorkspace();}
  });
  window.addEventListener("pageshow",event=>{
    if(event.persisted&&advocateWasVisible)window.location.reload();
  });

  (async function init() {
    sessionRestoreCard.classList.remove("hidden");
    loginCard.classList.add("hidden");
    const { data, error } = await authClient.auth.getSession();

    if (initialAuthError && !data?.session) {
      if(staffSetupRequested){
        showStaffSetupRecovery("That invitation link could not open a password screen. Request one secure password setup email below.");
      }else{
        showLogin();
        showStatus(loginStatus, "That invitation link has already been used or has expired. Use Forgot your password? to finish setting up access, or ask an owner to resend access.", "error");
      }
      return;
    }

    if (error) {
      if(staffSetupRequested){
        showStaffSetupRecovery("The secure setup session could not be restored. Request one password setup email below.");
      }else{
        showLogin();
        showStatus(loginStatus, "Unable to restore your session. Please sign in.", "error");
      }
      return;
    }
    if(data?.session?.user){
      settleInitialSession(data.session);
      await restoreStaffSession(data.session);
      return;
    }

    const initialSession=await Promise.race([
      initialSessionReady,
      new Promise((resolve)=>window.setTimeout(()=>resolve(null),staffSetupRequested?350:2000))
    ]);
    if(initialSession?.user){
      await restoreStaffSession(initialSession);
      return;
    }

    const {data:retryData,error:retryError}=await authClient.auth.getSession();
    if(retryError){
      if(staffSetupRequested){
        showStaffSetupRecovery("The secure setup session could not be restored. Request one password setup email below.");
      }else{
        showLogin();
        showStatus(loginStatus,"Unable to restore your session. Please sign in.","error");
      }
      return;
    }
    if(retryData?.session?.user){
      await restoreStaffSession(retryData.session);
      return;
    }
    if(staffSetupRequested)showStaffSetupRecovery();
    else showLogin();
  })();
})();
