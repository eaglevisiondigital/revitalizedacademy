(() => {
  'use strict';

  const access = document.getElementById('progress-access');
  const status = document.getElementById('progress-access-status');
  const workspace = document.getElementById('progress-workspace');
  const dock = document.getElementById('progress-dock');
  const toggle = document.getElementById('progress-search-toggle');
  const searchPanel = document.getElementById('progress-search-panel');
  const search = document.getElementById('progress-search-input');
  const results = document.getElementById('progress-search-results');
  const params = new URLSearchParams(window.location.search);
  const initialPhotoView = params.get('view') === 'photos';
  const program = params.get('section') === 'program';
  const pageName = program ? 'Progress' : 'Biometrics';
  document.title = pageName + ' | ReVitalized Academy';
  document.querySelector('.progress-page-header h1').textContent = pageName;
  search.labels[0].textContent = `Find a ${pageName} view`;
  toggle.setAttribute('aria-label', search.labels[0].textContent);
  const navTabs = [
    ['Overview', 'Overview weight trend weight history habit history ' + (program ? 'detox nutrition' : 'health score drivers')],
    ['Metrics', 'Metrics detox measurements height energy cognitive clarity stress healthy history sleep mood body fat muscle mass waist thigh arm neck habits workout nutrition weekly check-in'],
    ['Photos', 'Photos progress photo gallery'],
    ['Bowel log', 'Bowel log bowel movements bowel history Bristol stool digestion'],
  ];

  function closeSearch() {
    searchPanel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    search.value = '';
    results.replaceChildren();
  }

  function updateSearch() {
    const value = search.value.trim().toLowerCase();
    const views = workspace.querySelector('[data-cycle-tab]')
      ? [...navTabs, ['Cycle', 'Cycle period ovulation calendar']]
      : navTabs;
    const options = views.filter(([, terms]) => terms.toLowerCase().includes(value));
    const matches = options.map(([label]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.addEventListener('click', () => {
        const tab = Array.from(workspace.querySelectorAll('[role="tab"]')).find(item => item.textContent === label);
        if (!tab) return;
        closeSearch();
        tab.click();
        tab.focus();
      });
      return button;
    });
    if (!matches.length) {
      const empty = document.createElement('p');
      empty.textContent = `No ${pageName} views match your search.`;
      matches.push(empty);
    }
    results.replaceChildren(...matches);
  }

  toggle.addEventListener('click', () => {
    if (!searchPanel.hidden) { closeSearch(); return; }
    searchPanel.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    updateSearch();
    search.focus();
  });
  search.addEventListener('input', updateSearch);

  const config = window.RVA_ENV;
  if (!config || !window.supabase || !window.RVAClientProgress) {
    status.textContent = `${pageName} is unavailable. Reload the page to try again.`;
    return;
  }

  const client = window.supabase.createClient(config.supabaseUrl,config.supabaseKey,{
    auth:{ persistSession:true,autoRefreshToken:true,detectSessionInUrl:true },
  });
  let identity;
  let attempt = 0;
  let view = 0;

  function lock(message) {
    view += 1;
    identity = undefined;
    dock.hidden = toggle.hidden = true;
    closeSearch();
    dock.querySelector('details').open = false;
    window.RVAClientProgress.unmount();
    workspace.hidden = true;
    workspace.replaceChildren();
    access.hidden = false;
    status.textContent = message;
  }

  async function authorize() {
    const run = ++attempt;
    try {
      const auth = await client.auth.getUser();
      if (run !== attempt) return;
      const user = auth.data?.user;
      if (!user) {
        if (auth.error && auth.error.name !== 'AuthSessionMissingError' && ![400,401,403].includes(auth.error.status)) throw auth.error;
        lock('Sign in through your account to view your progress.');
        return;
      }
      if (identity !== user.id) lock('Checking your account access…');
      const paid = await client.rpc('member_paid_access_allowed');
      if (run !== attempt) return;
      if (paid.error) throw paid.error;
      if (paid.data !== true) {
        lock(`${pageName} is available once your membership is active.`);
        return;
      }
      if (identity === user.id) {
        window.RVAClientProgress.checkCycle();
        return;
      }
      // The summary RPC scopes itself to the signed-in member. After the paid
      // gate it can run alongside contact lookup. Both must finish before paint.
      const overview = window.RVAClientProgress.summary(client, program);
      const member = await client.from('my_member_dashboard').select('contact_id').eq('user_id',user.id).maybeSingle();
      if (run !== attempt) return;
      if (member.error || !member.data?.contact_id) throw member.error || Error('Member scope unavailable');
      identity = user.id;
      access.hidden = true;
      workspace.hidden = false;
      dock.hidden = toggle.hidden = false;
      const opened = ++view;
      window.RVAClientProgress.mount({
        root:workspace,client,contactId:member.data.contact_id,userId:user.id,usesPageHeader:true,
        initialPhotoView, photoIntake: true, program, overview,
        onTabsChanged: () => { if (!searchPanel.hidden) updateSearch(); },
        initialBowelView: program && !initialPhotoView && ['bowel', 'daily'].includes(params.get('action')),
        isCurrent:() => view === opened && identity === user.id,
      });
    } catch {
      if (run === attempt) lock(`${pageName} access could not be checked. Reload the page to try again.`);
    }
  }

  client.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') {
      attempt += 1;
      lock('You are signed out.');
    } else if (event !== 'INITIAL_SESSION' && session?.user?.id && identity !== session.user.id) {
      attempt += 1;
      lock('Checking your account access…');
      setTimeout(authorize,0);
    }
  });
  window.addEventListener('pagehide',event => {
    if (event.persisted) {
      attempt += 1;
      lock('Checking your account access…');
    }
  });
  window.addEventListener('pageshow',event => { if (event.persisted) void authorize(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void authorize();
    else window.RVAClientProgress.hideCycle();
  });
  void authorize();
})();
