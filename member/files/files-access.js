(() => {
  'use strict';

  const accessPanel = document.querySelector('[data-files-access]');
  const accessMessage = document.querySelector('[data-files-access-message]');
  const workspace = document.querySelector('[data-files-workspace]');
  const configuration = window.RVA_ENV;
  if (!configuration?.supabaseUrl || !configuration.supabaseKey || !window.supabase || !window.RvaClientFiles) {
    accessMessage.textContent = 'File access is unavailable. Reload the page to try again.';
    return;
  }

  const client = window.supabase.createClient(configuration.supabaseUrl, configuration.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  let revision = 0;
  let activeUser;
  let selfUpload = false;
  let pendingUser;
  let mount;
  let dispose;

  function clear(message) {
    mount = undefined;
    activeUser = undefined;
    pendingUser = undefined;
    dispose?.();
    dispose = undefined;
    workspace.hidden = true;
    accessPanel.hidden = false;
    accessMessage.textContent = message;
  }

  async function checkAccess() {
    const check = ++revision;
    try {
      const auth = await client.auth.getUser();
      if (check !== revision) return;
      const identity = auth.data?.user?.id;
      if (!identity) {
        clear('Sign in to view your files.');
        return;
      }
      if (activeUser && activeUser !== identity) clear('Checking your file access…');
      pendingUser = identity;
      const scope = await client.rpc('get_my_client_file_access');
      if (check !== revision) return;
      pendingUser = undefined;
      if (scope.error) throw scope.error;
      if (scope.data?.can_read !== true) {
        clear('Client Files is unavailable for this account.');
        return;
      }
      const canUpload = scope.data.can_upload === true;
      if (activeUser === identity && selfUpload === canUpload) return;
      dispose?.();
      activeUser = identity;
      selfUpload = canUpload;
      mount = {};
      const activeMount = mount;
      workspace.hidden = false;
      accessPanel.hidden = true;
      dispose = window.RvaClientFiles.mount({ root: workspace, client, canUpload, isCurrent: () => activeMount === mount });
    } catch {
      if (check === revision) clear('File access could not be checked. Reload the page to try again.');
    }
  }

  client.auth.onAuthStateChange((event, session) => {
    const identity = session?.user?.id;
    if (event === 'SIGNED_OUT') {
      revision += 1;
      clear('Sign in to view your files.');
    } else if (identity && (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && identity !== (pendingUser || activeUser)) {
      revision += 1;
      clear('Checking your file access…');
      window.setTimeout(checkAccess, 0);
    }
  });
  window.addEventListener('pagehide', event => {
    if (!event.persisted) return;
    revision += 1;
    clear('Checking your file access…');
  });
  window.addEventListener('pageshow', event => { if (event.persisted) void checkAccess(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void checkAccess();
  });
  void checkAccess();
})();
