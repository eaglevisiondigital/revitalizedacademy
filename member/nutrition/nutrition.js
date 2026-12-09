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
  if (!environment || !window.supabase || !window.RVAClientNutrition) {
    status.textContent = "Nutrition is unavailable. Please try again later.";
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
    signOut.hidden = true;
    retry.hidden = true;
    search.hidden = true;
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
        clear("Sign in to open your nutrition diary.");
        signIn.hidden = false;
        return;
      }
      if (member && member.userId !== userId) clear("Checking your account access…");
      verifyingUserId = userId;
      const access = await client.rpc("get_my_client_migration_access");
      if (run !== authorizationRun) return;
      if (access.error) throw access.error;
      const contactId = access.data?.contact_id;
      if (!contactId) {
        clear("Nutrition is unavailable for this account.");
        signOut.hidden = false;
        return;
      }
      if (member?.userId === userId && member.contactId === contactId) return;
      clear("");
      const current = { userId, contactId };
      member = current;
      dispose = window.RVAClientNutrition.mount({ root, client, isCurrent: () => member === current });
      status.hidden = true;
      root.hidden = false;
      signOut.hidden = false;
      search.hidden = false;
      dock.hidden = false;
    } catch {
      if (run !== authorizationRun) return;
      clear("Your nutrition access could not be checked.");
      retry.hidden = false;
    }
  }

  retry.addEventListener("click", authorize);
  search.addEventListener("click", () => root.querySelector('[data-nutrition="search"]')?.focus());
  signOut.addEventListener("click", async () => {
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
