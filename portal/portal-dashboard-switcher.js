(() => {
  "use strict";

  const dashboards = [
    { id: "account", href: "/portal/", grant: "staffRole" },
    { id: "health-hope-live", label: "Health & Hope Live", href: "/portal/health-hope-live", grant: "healthHope" },
    { id: "advocate", label: "Advocate Office", homeLabel: "Advocate", href: "/portal/?workspace=affiliate", grant: "advocate" },
    { id: "member", label: "Member", href: "/member/app/", grant: "staffRole" }
  ];

  function mount(host, { current, entries, ...grants }) {
    const details = document.createElement("details");
    details.className = "dashboard-switcher";
    const summary = document.createElement("summary");
    const nav = document.createElement("nav");
    nav.setAttribute("aria-label", "Dashboards");
    details.append(summary, nav);
    host.append(details);
    let rendered;

    function close() {
      details.open = false;
    }

    function labelFor(dashboard) {
      if (dashboard.id === current && dashboard.homeLabel) return dashboard.homeLabel;
      return dashboard.label ?? (grants.staffRole === "owner" ? "Owner" : "Staff");
    }

    function workspaceLink(dashboard, isHome) {
      const link = document.createElement("a");
      link.className = "workspace-entry-button";
      link.href = dashboard.href;
      link.textContent = (isHome && dashboard.homeLabel) || labelFor(dashboard);
      link.dataset.dashboard = dashboard.id;
      if (!isHome && dashboard.id === current) link.setAttribute("aria-current", "page");
      return link;
    }

    function update(available) {
      Object.assign(grants, available);
      const visible = dashboards.filter(dashboard => grants[dashboard.grant] ||
        (dashboard.id === current && current !== "account"));
      const signature = visible.map(dashboard => labelFor(dashboard)).join();
      if (signature === rendered) return;
      rendered = signature;
      const label = labelFor(dashboards.find(dashboard => dashboard.id === current));
      summary.textContent = label;
      summary.setAttribute("aria-label", "Switch dashboard, current dashboard: " + label);
      const focused = nav.contains(document.activeElement);
      nav.replaceChildren(...visible.map(dashboard => workspaceLink(dashboard, false)));
      entries?.replaceChildren(...visible.map(dashboard => workspaceLink(dashboard, true)));
      if (focused) summary.focus();
    }

    details.addEventListener("keydown", event => {
      if (event.key !== "Escape" || !details.open) return;
      event.preventDefault();
      close();
      summary.focus();
    });
    nav.addEventListener("click", event => {
      if (event.target.closest("a")) {
        close();
        summary.focus();
      }
    });
    update(grants);
    return { update, close };
  }

  document.addEventListener("click", event => {
    document.querySelectorAll(".dashboard-switcher[open]").forEach(details => {
      if (!details.contains(event.target)) details.open = false;
    });
  });

  async function checkAdvocate({ getSession, fetchImpl = window.fetch.bind(window) }) {
    if (window.RVA_PUBLIC_CONFIG?.affiliateOfficeEnabled !== true) return false;
    let access;
    try {
      const { createLiveAffiliateOperations } = await import("/portal/affiliate-office/live-operations.mjs");
      access = createLiveAffiliateOperations({ getSession, fetchImpl });
      await access.verifyAccess();
      return true;
    } catch {
      return false;
    } finally {
      access?.dispose();
    }
  }

  async function checkHealthHope({ getSession, fetchImpl = window.fetch.bind(window) }) {
    try {
      const session = await getSession();
      if (!session?.access_token) return false;
      // The static group preview has no staff proxy. Check the same signed-in
      // overview as the scheduling page before offering the workspace link.
      const config = window.RVA_PUBLIC_CONFIG;
      const direct = config?.hhlClassGroupsPreview === true &&
        config.supabaseUrl === "https://ferlxtisjxdvkjkgkqiy.supabase.co";
      const endpoint = direct ? config.supabaseUrl + "/rest/v1/rpc/hhl_event_operations" : "/api/health-hope-live/staff";
      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token,
          ...(direct ? {apikey: config.supabaseKey} : {}) },
        body: JSON.stringify(direct ? {p_action: "overview", p_data: {query: ""}} : { action: "overview", data: { query: "" } }),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(15000)
      });
      return response.ok && Array.isArray((await response.json())?.sessions);
    } catch {
      return false;
    }
  }

  window.RVA_DASHBOARD_SWITCHER = { mount, checkAdvocate, checkHealthHope };
})();
