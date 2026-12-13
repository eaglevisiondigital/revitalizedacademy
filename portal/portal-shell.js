
(() => {
  "use strict";

  const portalView = document.getElementById("portal-view");
  const aside = document.getElementById("staff-office-navigation");
  const content = portalView?.querySelector(".portal-content");
  if (!aside || !content) return;

  const icon = (name) => {
    const icons = {
      dashboard:'<svg viewBox="0 0 24 24"><path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10.5V20h13v-9.5"/><path d="M9 20v-6h6v6"/></svg>',
      people:'<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3"/><path d="M3.5 19c.5-4 2.5-6 5.5-6s5 2 5.5 6"/><circle cx="17" cy="9" r="2.3"/><path d="M15.5 14c2.9-.3 4.7 1.4 5 4"/></svg>',
      journey:'<svg viewBox="0 0 24 24"><circle cx="5" cy="18" r="2"/><circle cx="19" cy="6" r="2"/><path d="M7 18h3c5 0 3-10 7-10h0"/></svg>',
      coaching:'<svg viewBox="0 0 24 24"><path d="M5 4h14v12H8l-3 3V4Z"/><path d="M9 9h6M9 12h4"/></svg>',
      calendar:'<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18"/></svg>',
      messages:'<svg viewBox="0 0 24 24"><path d="M4 5h16v12H8l-4 3V5Z"/><path d="M8 9h8M8 13h5"/></svg>',
      programs:'<svg viewBox="0 0 24 24"><path d="M4 5.5A3.5 3.5 0 0 1 7.5 2H20v17H7.5A3.5 3.5 0 0 0 4 22V5.5Z"/><path d="M4 18.5A3.5 3.5 0 0 1 7.5 15H20"/></svg>',
      "content-library":'<svg viewBox="0 0 24 24"><rect x="3" y="4" width="5" height="16" rx="1"/><rect x="8" y="4" width="5" height="16" rx="1"/><path d="m14 5 4.8-1.2L23 19l-4.8 1.2L14 5Z"/></svg>',
      community:'<svg viewBox="0 0 24 24"><circle cx="8" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M2.5 20c.4-4.2 2.4-6.5 5.5-6.5s5.1 2.3 5.5 6.5"/><path d="M14.5 14.5c3.7-.3 6 1.5 6.5 5.5"/></svg>',
      billing:'<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/></svg>',
      team:'<svg viewBox="0 0 24 24"><path d="M12 3 20 6v5c0 5-3.2 8.2-8 10-4.8-1.8-8-5-8-10V6l8-3Z"/><path d="M9 11h6M12 8v6"/></svg>',
      reports:'<svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
      settings:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19 13.5V10.5l2-1-2-3.4-2.2.6-2.6-1.5L13.5 3h-3l-.7 2.2-2.6 1.5L5 6.1 3 9.5l2 1v3l-2 1 2 3.4 2.2-.6 2.6 1.5.7 2.2h3l.7-2.2 2.6-1.5 2.2.6 2-3.4-2-1Z"/></svg>'
    };
    return (icons[name] || icons.dashboard).replace("<svg ", '<svg class="office-icon" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" ');
  };

  const nav = [
    {key:"dashboard",label:"Dashboard",subs:[]},
    {key:"people",label:"People",subs:[["Directory",".contacts-panel"],["Vitality Assessments","#vitality-assessments-panel"],["Referrals","#referral-admin-panel"],["Family Requests","#family-requests-panel"]]},
    {key:"journey",label:"Journey",subs:[["Pipeline",".journey-pipeline-panel"]]},
    {key:"coaching",label:"Coaching",subs:[["My Clients","#my-clients-panel"],["Work Desk",".work-desk-panel"],["Coach Companion",".companion-panel"]]},
    {key:"calendar",label:"Calendar",subs:[["Team Calendar","#team-calendar-panel"]]},
    {key:"messages",label:"Messages",subs:[["Coach Inbox",".staff-inbox-panel"]]},
    {key:"programs",label:"Programs",subs:[["Program Catalog","#program-catalog-panel"],["Access Rules","#program-access-panel"],["ReFuel",".refuel-admin-panel"]]},
    {key:"content-library",label:"Content Library",subs:[]},
    {key:"community",label:"Community",subs:[["Announcements",".community-admin-panel"]]},
    {key:"billing",label:"Billing & Agreements",subs:[["Billing","#billing-operations-panel"],["Agreements","#agreement-library-panel"]]},
    {key:"team",label:"Team",subs:[["Permissions","#staff-access-panel"],["Workload","#team-workload-panel"]]},
    {key:"reports",label:"Reports",subs:[["Executive Pulse",".executive-pulse-panel"]]}
  ];

  const navEl = aside.querySelector("nav.office-nav");
  nav.forEach((item) => {
    const group = document.createElement("div");
    group.className = "ra-nav-group";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "office-nav-item ra-nav-item";
    button.dataset.workspace = item.key;
    button.innerHTML = '<span class="ra-nav-icon">'+icon(item.key)+'</span><span class="ra-nav-text">'+item.label+'</span>'+(item.subs.length?'<span class="ra-nav-caret">›</span>':'');
    group.append(button);
    if (item.subs.length) {
      button.setAttribute("aria-expanded", "false");
      const sub = document.createElement("div");
      sub.className = "ra-subnav";
      item.subs.forEach(([label,selector])=>{
        const sb=document.createElement("button");
        sb.type="button"; sb.className="office-nav-item"; sb.textContent=label; sb.dataset.workspace=item.key; sb.dataset.target=selector;
        if(selector==="#my-clients-panel")sb.classList.add("hidden");
        sub.append(sb);
      });
      group.append(sub);
    }
    navEl.append(group);
  });

  const contentNavigation=document.createElement("div");
  contentNavigation.className="ra-nav-group ra-nav-library";
  const libraryHeading=document.createElement("div");libraryHeading.className="nav-caption ra-sidebar-label";libraryHeading.textContent="Reusable Content";
  contentNavigation.append(libraryHeading);
  for(const [label,key] of [["Nutrition","nutrition-methodology"],["Foods","foods"],["Recipes","recipes"],["Meal Plans","meal-plans"],["Fitness","fitness-methodology"],["Exercises","exercises"],["Workouts","workouts"],["Fitness Programs","fitness"]]){
    const shortcut=document.createElement("button");shortcut.type="button";shortcut.className="office-nav-item ra-nav-item";shortcut.dataset.workspace="content-library";shortcut.dataset.target="#program-content-panel";shortcut.textContent=label;
    shortcut.addEventListener("click",()=>document.querySelector('[data-program-content="'+key+'"]')?.click());
    contentNavigation.append(shortcut);
  }
  navEl.append(contentNavigation);

  const footer = aside.querySelector(".ra-sidebar-footer");
  const settings = document.createElement("button");
  settings.className="office-nav-item ra-nav-item"; settings.type="button";
  settings.innerHTML='<span class="ra-nav-icon">'+icon("settings")+'</span><span class="ra-nav-text">Account & Settings</span>';
  settings.addEventListener("click",(event)=>{
    setMenu(false);

    // portal-account.js owns Account & Settings once its current module is bound.
    // Do not invoke the same async flow a second time from the shell.
    if(window.RA_ACCOUNT?.open)return;

    event.preventDefault();
    const modal=document.getElementById("account-modal");
    if(modal){
      modal.classList.remove("hidden");
      modal.setAttribute("aria-hidden","false");
    }
  });
  footer.append(settings);

  const menuToggle = portalView.querySelector(".menu-toggle");
  const closeButton = aside.querySelector(".sidebar-close");
  function setMenu(open, restoreFocus = false) {
    portalView.classList.toggle("menu-open", open);
    document.body.classList.toggle("ra-mobile-nav-open", open);
    menuToggle.setAttribute("aria-expanded", String(open));
    if (open) closeButton.focus();
    else if (restoreFocus) menuToggle.focus();
  }
  const closeMenu = () => setMenu(false, true);
  menuToggle.addEventListener("click", () => setMenu(!portalView.classList.contains("menu-open")));
  closeButton.addEventListener("click", closeMenu);
  portalView.querySelector(".menu-scrim").addEventListener("click", closeMenu);
  portalView.addEventListener("keydown", (event) => {
    if (!portalView.classList.contains("menu-open")) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeMenu();
    } else if (event.key === "Tab") {
      if (event.shiftKey && document.activeElement === closeButton) {
        event.preventDefault();
        settings.focus();
      } else if (!event.shiftKey && document.activeElement === settings) {
        event.preventDefault();
        closeButton.focus();
      }
    }
  });

  const introTitle=content.querySelector(".portal-intro h1");
  const introEyebrow=content.querySelector(".portal-intro .eyebrow");
  const introText=content.querySelector(".portal-intro>div>p:not(.eyebrow)");
  const headings={
    dashboard:["REVITALIZED ACADEMY PLATFORM • v1.0","Operations Dashboard","Your most important activity, priorities and client movement in one place."],
    people:["PEOPLE & CRM","People","Leads, applicants, clients, referrals and relationships in one organized workspace."],
    journey:["CLIENT JOURNEY","Journey Pipeline","Track every person from first contact through assessment, consultation, enrollment and active membership."],
    coaching:["COACHING OPERATIONS","Coaching","Manage coach work, client follow-up, reviews and the human side of the ReVitalized experience."],
    calendar:["SCHEDULE","Calendar","Consultations, coaching sessions, interviews and team availability."],
    messages:["COMMUNICATIONS","Messages","Private member conversations, follow-up and team communication."],
    programs:["PROGRAMS & LEARNING","Programs","ReFuel, learning, challenges and the programs that support the client journey."],
    "content-library":["REUSABLE CONTENT","Content Library","Manage content for the ReVitalized member and coach experience."],
    community:["COMMUNITY","Community","Announcements, spaces and member engagement across ReVitalized."],
    billing:["FINANCE & AGREEMENTS","Billing & Agreements","Membership billing, payments, agreements and signature workflows."],
    team:["TEAM OPERATIONS","Team","Staff access, permissions, workload, onboarding and coach operations."],
    reports:["EXECUTIVE VIEW","Reports & Analytics","Growth, engagement, conversion and platform health for ReVitalized leadership."]
  };

  const dashboardGrid=content.querySelector(".dashboard-grid");
  const metricsSection=content.querySelector('section[aria-labelledby="metrics-title"]');
  const contentLibraryPanel=document.getElementById("program-content-panel");
  const workDeskPanel=content.querySelector(".work-desk-panel");
  const myClientsPanel=document.createElement("section");
  myClientsPanel.id="my-clients-panel";
  myClientsPanel.className="panel hidden";
  myClientsPanel.setAttribute("aria-labelledby","my-clients-title");
  myClientsPanel.innerHTML='<div class="panel-heading"><h2 id="my-clients-title">My Clients</h2><button id="my-clients-refresh" type="button" class="secondary-button compact-action">Refresh</button></div><p id="my-clients-status" class="form-status" role="status"></p><ul id="my-clients-list" class="coaching-list"></ul><button id="my-clients-more" type="button" class="secondary-button compact-action" hidden>Load more clients</button>';
  if(workDeskPanel)workDeskPanel.before(myClientsPanel);
  const workspaceMap = {
    dashboard:[metricsSection,dashboardGrid,workDeskPanel,content.querySelector(".journey-pipeline-panel")],
    people:[content.querySelector(".contacts-panel"),document.getElementById("vitality-assessments-panel"),document.getElementById("referral-admin-panel"),document.getElementById("family-requests-panel")],
    journey:[content.querySelector(".journey-pipeline-panel")],
    coaching:[myClientsPanel,workDeskPanel,content.querySelector(".companion-panel")],
    calendar:[document.getElementById("team-calendar-panel")],
    messages:[content.querySelector(".staff-inbox-panel")],
    // The original #programs bookmark also served the library.
    programs:[document.getElementById("program-catalog-panel"),document.getElementById("program-access-panel"),contentLibraryPanel,content.querySelector(".refuel-admin-panel")],
    "content-library":[contentLibraryPanel],
    community:[content.querySelector(".community-admin-panel")],
    billing:[document.getElementById("billing-operations-panel"),document.getElementById("agreement-library-panel")],
    team:[document.getElementById("staff-access-panel"),document.getElementById("team-workload-panel")],
    reports:[content.querySelector(".executive-pulse-panel")]
  };

  const known = new Set();
  Object.values(workspaceMap).flat().filter(Boolean).forEach(el=>known.add(el));

  // All remaining top-level feature panels become hidden from Dashboard but stay available to their existing scripts.
  Array.from(content.children).forEach(el=>{
    if (el.classList.contains("portal-intro")) return;
    if (known.has(el)) return;
    if (el.tagName==="SECTION" || el.classList.contains("dashboard-grid")) el.dataset.raSecondary="true";
  });

  const quick=document.createElement("section");
  quick.className="panel ra-dashboard-quick-actions";
  quick.innerHTML='<div class="panel-heading"><div><p class="section-kicker">QUICK ACTIONS</p><h2>Go straight to what you need</h2></div></div><div class="ra-quick-actions-grid"></div>';
  const quickGrid=quick.querySelector(".ra-quick-actions-grid");
  const qa=[
    ["Add Person","people","add",()=>document.getElementById("people-add-button")?.click()],
    ["People Directory","people","people",null],
    ["Journey Pipeline","journey","journey",null],
    ["Team Calendar","calendar","calendar",null],
    ["Messages","messages","messages",null],
    ["Billing & Agreements","billing","billing",null]
  ];
  const qIcons={add:icon("people"),people:icon("people"),journey:icon("journey"),calendar:icon("calendar"),messages:icon("messages"),billing:icon("billing")};
  qa.forEach(([label,workspace,iName,action],idx)=>{
    const b=document.createElement("button"); b.type="button"; b.className="ra-quick-action"+(idx===0?" gold":"");
    b.innerHTML='<span class="ra-quick-action-icon">'+qIcons[iName]+'</span><span>'+label+'</span>';
    b.addEventListener("click",()=>{setWorkspace(workspace); if(action) setTimeout(action,50);});
    quickGrid.append(b);
  });
  if (dashboardGrid) dashboardGrid.insertAdjacentElement("afterend",quick);

  function allWorkspaceElements(){
    const set=new Set();
    Object.values(workspaceMap).flat().filter(Boolean).forEach(x=>set.add(x));
    set.add(quick);
    return [...set];
  }

  function setWorkspace(key,target){
    if(!Object.hasOwn(workspaceMap,key)) key="dashboard";
    document.body.dataset.raWorkspace=key;
    const [eye,title,desc]=headings[key];
    if(introEyebrow) introEyebrow.textContent=eye;
    if(introTitle) introTitle.textContent=title;
    if(introText) introText.textContent=desc;
    const h=document.getElementById("ra-header-title"); if(h)h.textContent=title;

    allWorkspaceElements().forEach(el=>el.classList.add("ra-workspace-hidden"));
    (workspaceMap[key]||[]).filter(Boolean).forEach(el=>el.classList.remove("ra-workspace-hidden"));
    if(key==="dashboard") quick.classList.remove("ra-workspace-hidden");

    document.querySelectorAll(".ra-nav-item[data-workspace]:not([data-target])").forEach(btn=>{
      const active=btn.dataset.workspace===key;
      btn.classList.toggle("active",active);
      btn.closest(".ra-nav-group")?.classList.toggle("open",active);
      if (btn.hasAttribute("aria-expanded")) btn.setAttribute("aria-expanded", String(active));
    });
    document.querySelectorAll(".ra-subnav button").forEach(btn=>{
      btn.classList.toggle("ra-sub-active", Boolean(target) && btn.dataset.workspace===key && btn.dataset.target===target);
    });

    if(target){
      const node=document.querySelector(target);
      if(node && !node.classList.contains("hidden")) requestAnimationFrame(()=>node.scrollIntoView({behavior:"smooth",block:"start"}));
    } else {
      window.scrollTo({top:0,behavior:"smooth"});
    }
    setMenu(false, portalView.classList.contains("menu-open"));
    try{history.replaceState(null,"",target==="#my-clients-panel"?"#my-clients":"#"+key);}catch(e){}
    document.dispatchEvent(new CustomEvent("ra:workspace-changed",{detail:{workspace:key,target:target||null}}));
  }

  navEl.addEventListener("click",(event)=>{
    const btn=event.target.closest("button[data-workspace]");
    if(!btn)return;
    setWorkspace(btn.dataset.workspace,btn.dataset.target||null);
  });

  document.getElementById("staff-dashboard-switcher")?.addEventListener("click",event=>{
    if(!event.target.closest('[data-dashboard="account"]')||event.button||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    event.preventDefault();
    setWorkspace("dashboard");
  });

  portalView.classList.add("ra-shell-ready");
  function workspaceFromHash(){
    const hash=location.hash.slice(1);
    if(hash==="my-clients")return "coaching";
    if(hash==="program-content-panel")return "content-library";
    return Object.hasOwn(workspaceMap,hash)?hash:null;
  }
  function hashTarget(){return location.hash==="#my-clients"?"#my-clients-panel":null;}
  window.addEventListener("hashchange",()=>{
    const workspace=workspaceFromHash();
    if(workspace)setWorkspace(workspace,hashTarget());
  });
  setWorkspace(workspaceFromHash()||"dashboard",hashTarget());

  // Keep hidden-by-permission panels hidden without breaking workspace state.
  document.addEventListener("ra:dashboard-loaded",()=>{
    const key=document.body.dataset.raWorkspace||"dashboard";
    (workspaceMap[key]||[]).filter(Boolean).forEach(el=>el.classList.remove("ra-workspace-hidden"));
  });
})();
