(() => {
  "use strict";

  const dashboards = [
    { id: "account", label: "Account", href: "/portal/", grant: "account" },
    { id: "advocate", label: "Advocate Office", href: "/portal/?workspace=affiliate", grant: "advocate" },
    { id: "health-hope-live", label: "Health & Hope Live", href: "/portal/health-hope-live", grant: "healthHope" }
  ];

  function mount(host, { current, ...grants }) {
    const details = document.createElement("details");
    details.className = "dashboard-switcher";
    const summary = document.createElement("summary");
    const label = dashboards.find(dashboard => dashboard.id === current).label;
    summary.textContent = label;
    summary.setAttribute("aria-label", "Switch dashboard, current dashboard: " + label);
    const nav = document.createElement("nav");
    nav.setAttribute("aria-label", "Dashboards");
    details.append(summary, nav);
    host.append(details);

    function close() {
      details.open = false;
    }

    function update(available) {
      Object.assign(grants, available);
      const visible = dashboards.filter(dashboard => dashboard.id === current || grants[dashboard.grant]);
      if (visible.map(dashboard => dashboard.id).join() === Array.from(nav.children, link => link.dataset.dashboard).join()) return;
      const focused = nav.contains(document.activeElement);
      nav.replaceChildren(...visible.map(dashboard => {
        const link = document.createElement("a");
        link.href = dashboard.href;
        link.textContent = dashboard.label;
        link.dataset.dashboard = dashboard.id;
        if (dashboard.id === current) link.setAttribute("aria-current", "page");
        return link;
      }));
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
      const response = await fetchImpl("/api/health-hope-live/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
        body: JSON.stringify({ action: "overview", data: { query: "" } }),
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
