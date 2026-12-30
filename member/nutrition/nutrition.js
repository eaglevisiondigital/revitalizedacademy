(() => {
  "use strict";

  const root = document.getElementById("nutrition-feature");
  const status = document.getElementById("nutrition-access-status");
  const signIn = document.getElementById("nutrition-sign-in");
  const signOut = document.getElementById("nutrition-sign-out");
  const retry = document.getElementById("nutrition-access-retry");
  const search = document.getElementById("nutrition-open-search");
  const dock = document.getElementById("nutrition-dock");
  const environment = window.RVA_ENV;
  const initialDate = new URLSearchParams(location.search).get("date");
  // If the initial link opened today's view, a back-forward restoration
  // should show the new day. An explicit historical link stays pinned.
  const liveDate = initialDate === window.RVALocalDay?.current().date;
  const isSummary = document.body.dataset.nutritionView === "summary";
  const isDetox = document.body.dataset.nutritionView === "detox";
  const mount = isDetox ? window.RVADetox?.mount :
    isSummary ? window.RVAClientNutrition?.mountSummary : window.RVAClientNutrition?.mount;
  if (isSummary && /^\d{4}-\d{2}-\d{2}$/.test(initialDate || "")) {
    document.getElementById("nutrition-back").href = `/member/nutrition/?date=${initialDate}`;
  }
  if (!environment || !window.supabase || !mount) {
    status.textContent = isDetox ? "Detox Markers is unavailable. Please try again later." :
      "Nutrition is unavailable. Please try again later.";
    return;
  }

  const client = window.supabase.createClient(environment.supabaseUrl, environment.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  let authorizationRun = 0;
  let verifyingUserId;
  let member;
  let dispose;

  function clear(message) {
    member = undefined;
    dispose?.();
    dispose = undefined;
    root.replaceChildren();
    root.hidden = true;
    status.hidden = false;
    status.textContent = message;
    signIn.hidden = true;
    if (signOut) signOut.hidden = true;
    retry.hidden = true;
    if (search) search.hidden = true;
    dock.hidden = true;
  }

  async function authorize() {
    const run = ++authorizationRun;
    retry.hidden = true;
    try {
      const { data, error } = await client.auth.getUser();
      if (run !== authorizationRun) return;
      const userId = data?.user?.id;
      if (!userId) {
        if (error && ![400, 401, 403].includes(error.status) && error.name !== "AuthSessionMissingError") throw error;
        verifyingUserId = undefined;
        clear(isDetox ? "Sign in to open Detox Markers." : "Sign in to open your nutrition diary.");
        signIn.hidden = false;
        return;
      }
      if (member && member.userId !== userId) clear("Checking your account access…");
      verifyingUserId = userId;
      let access = await client.rpc("get_my_client_nutrition_contact");
      if (run !== authorizationRun) return;
      // Earlier diary deployments expose the same membership check as an object.
      // Only switch contracts for an absent function, never for an access denial.
      if (access.error?.code === "PGRST202") {
        access = await client.rpc("get_my_client_nutrition_access");
        if (run !== authorizationRun) return;
      }
      if (access.error) throw access.error;
      const contactId = typeof access.data === "string" ? access.data : access.data?.contact_id;
      if (!contactId) {
        clear(isDetox ? "Detox Markers is unavailable for this account." : "Nutrition is unavailable for this account.");
        if (signOut) signOut.hidden = false;
        return;
      }
      if (member?.userId === userId && member.contactId === contactId) return;
      clear("");
      const current = { userId, contactId };
      member = current;
      const date = liveDate ? window.RVALocalDay.current().date : initialDate;
      if (isSummary && liveDate) document.getElementById("nutrition-back").href = "/member/nutrition/?date=" + date;
      dispose = mount({ root, client, userId, initialDate: date, usesPageHeader: isSummary, isCurrent: () => member === current });
      status.hidden = true;
      root.hidden = false;
      if (signOut) signOut.hidden = false;
      if (search) search.hidden = isSummary;
      dock.hidden = false;
    } catch {
      if (run !== authorizationRun) return;
      clear(isDetox ? "We couldn't check your access to Detox Markers." : "Your nutrition access could not be checked.");
      retry.hidden = false;
    }
  }

  retry.addEventListener("click", authorize);
  search?.addEventListener("click", () => {
    const browse = root.querySelector('[data-nutrition="browse"]');
    if (browse && window.RVAFoodSearch) browse.click();
    else root.querySelector('[data-nutrition="search"]')?.focus();
  });
  signOut?.addEventListener("click", async () => {
    authorizationRun++;
    verifyingUserId = undefined;
    clear("Signing out…");
    try {
      const { error } = await client.auth.signOut({ scope: "local" });
      if (error) throw error;
    } catch {
      clear("Sign-out could not be completed. Close this tab and try again.");
    }
  });
  client.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
      authorizationRun++;
      verifyingUserId = undefined;
      clear("Signed out.");
      signIn.hidden = false;
    } else if (session?.user?.id && verifyingUserId && session.user.id !== verifyingUserId) {
      authorizationRun++;
      verifyingUserId = undefined;
      clear("Checking your account access…");
      setTimeout(authorize, 0);
    }
  });
  window.addEventListener("pagehide", () => {
    authorizationRun++;
    clear("Checking your account access…");
  });
  window.addEventListener("pageshow", event => { if (event.persisted) void authorize(); });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void authorize();
  });
  void authorize();
})();
