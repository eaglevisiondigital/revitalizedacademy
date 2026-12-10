(() => {
  "use strict";

  const element = (id) => document.getElementById(id);
  const form = element("scheduling-login");
  const feedback = element("scheduling-sign-in-status");
  const environment = window.RVA_ENV;
  if (!environment || !window.supabase) {
    feedback.textContent = "Sign-in is unavailable. Please try again later.";
    return;
  }

  const authClient = window.supabase.createClient(environment.supabaseUrl, environment.supabaseKey, {
    auth: { storageKey: `rva-scheduling-auth-${environment.projectRef}`, detectSessionInUrl: false }
  });
  const submit = form.querySelector('button[type="submit"]');
  const signOut = element("scheduling-sign-out");
  const memberPanel = element("member-booking-panel");
  const noAccess = Object.freeze({ advocate: false, book: false, configure: false, manage_bookers: false, member: false });
  const canEnter = (access) => access.advocate || access.book || access.manage_bookers || access.member;
  let access = noAccess;
  let userId = null;
  let authVersion = 0;
  let unmountMember;

  window.RA_PORTAL = {
    authClient,
    schedulingWorkspace: "advocate",
    schedulingAccess: () => access,
    currentUserId: () => userId,
    staffDirectory: () => [],
    hasPermission: () => false,
    titleCase: (value) => String(value || "Not set").replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()),
    formatDate(value, includeTime = false) {
      const date = new Date(value || NaN);
      if (Number.isNaN(date.getTime())) return "Not set";
      return new Intl.DateTimeFormat(undefined, {
        dateStyle: includeTime ? "medium" : "long",
        timeStyle: includeTime ? "short" : undefined
      }).format(date);
    }
  };

  function publishAccess(nextAccess, nextUserId = null) {
    access = nextAccess;
    userId = nextUserId;
    const allowed = canEnter(nextAccess);
    element("auth-view").classList.toggle("hidden", allowed);
    const portalView = element("portal-view");
    portalView.classList.toggle("hidden", !allowed);
    portalView.classList.toggle("rva-client-scheduling", nextAccess.member);
    memberPanel.hidden = !nextAccess.member;
    unmountMember?.();
    unmountMember = nextAccess.member ? window.RVAClientScheduling.mount({
      root: memberPanel,
      client: authClient,
      isCurrent: () => nextAccess === access && nextUserId === userId
    }) : undefined;
    document.dispatchEvent(new CustomEvent("ra:scheduling-access", { detail: access }));
    document.dispatchEvent(new CustomEvent(allowed ? "ra:permissions-loaded" : "ra:staff-access-reset"));
  }

  async function resolveSession(session, version) {
    if (version !== authVersion) return;
    if (!session?.user?.id || session.user.is_anonymous) {
      publishAccess(noAccess);
      submit.disabled = false;
      return;
    }
    if (canEnter(access) && userId === session.user.id) return;
    publishAccess(noAccess);
    submit.disabled = true;
    try {
      const result = await authClient.rpc("rva_scheduling_access");
      if (version !== authVersion) return;
      const advocate = result.data?.advocate === true;
      const manageBookers = result.data?.manage_bookers === true;
      const member = !advocate && !manageBookers && result.data?.client === true;
      const nextAccess = Object.freeze({
        advocate,
        book: (result.data?.book ?? advocate) === true,
        configure: false,
        manage_bookers: manageBookers,
        member
      });
      if (result.error || !canEnter(nextAccess)) {
        feedback.textContent = result.error ? "Scheduling access could not be checked. Try signing in again." :
          "This account does not have Health Advocate, client, or host scheduling access.";
        return;
      }
      feedback.textContent = "";
      publishAccess(nextAccess, session.user.id);
    } catch {
      if (version === authVersion) feedback.textContent = "Scheduling access could not be checked. Try signing in again.";
    } finally {
      if (version === authVersion) submit.disabled = false;
    }
  }

  authClient.auth.onAuthStateChange((event, session) => {
    if (!["INITIAL_SESSION", "SIGNED_IN", "SIGNED_OUT", "USER_UPDATED"].includes(event)) return;
    const version = ++authVersion;
    window.setTimeout(() => void resolveSession(session, version), 0);
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    submit.disabled = true;
    feedback.textContent = "Signing in…";
    const password = element("scheduling-password");
    try {
      const result = await authClient.auth.signInWithPassword({ email: element("scheduling-email").value.trim(), password: password.value });
      if (!result.error) return;
      feedback.textContent = "Sign-in failed. Check your email address and password and try again.";
    } catch {
      feedback.textContent = "Sign-in is unavailable. Please try again later.";
    } finally {
      password.value = "";
      submit.disabled = false;
    }
  });

  signOut.addEventListener("click", async () => {
    signOut.disabled = true;
    try {
      const result = await authClient.auth.signOut({ scope: "local" });
      if (result.error) throw result.error;
      feedback.textContent = "You are signed out.";
    } catch {
      ++authVersion;
      publishAccess(noAccess);
      feedback.textContent = "Sign-out could not be confirmed. Close this window to protect your session.";
    } finally {
      signOut.disabled = false;
    }
  });
})();
