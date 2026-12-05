(() => {
  'use strict';

  const previewRef = 'ferlxtisjxdvkjkgkqiy';
  const environment = window.RVA_ENV;
  const status = document.getElementById('rva-community-account-status');
  if (environment?.environment !== 'staging' || environment.projectRef !== previewRef ||
      environment.supabaseUrl !== `https://${previewRef}.supabase.co` ||
      !window.supabase || !window.RVACommunityMessages) {
    status.textContent = 'Messages are unavailable on this site.';
    return;
  }

  const supabase = window.supabase.createClient(environment.supabaseUrl, environment.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  });
  const signIn = document.getElementById('rva-community-sign-in');
  const form = signIn.querySelector('form');
  const emailInput = form.elements.namedItem('email');
  const passwordInput = form.elements.namedItem('password');
  const signInButton = form.querySelector('button');
  const signOutButton = document.getElementById('rva-community-sign-out');
  const member = document.getElementById('rva-community-member');
  const careRoot = document.getElementById('rva-community-member-care');
  const termsRoot = document.getElementById('rva-community-member-terms');
  const extrasRoot = document.getElementById('rva-community-member-extras');
  let generation = 0;
  let viewerId = null;
  let messages;
  let terms;
  let signingOut = false;

  function announce(name, detail) {
    document.dispatchEvent(new CustomEvent(`rva:community-${name}`, { detail }));
  }

  function resetMember() {
    if (viewerId) announce('session-reset');
    viewerId = null;
    messages?.destroy();
    terms?.destroy();
    messages = terms = undefined;
    careRoot.replaceChildren();
    termsRoot.replaceChildren();
    extrasRoot.replaceChildren();
    member.hidden = true;
    passwordInput.value = '';
  }

  function displaySignIn(text) {
    resetMember();
    signIn.hidden = false;
    signOutButton.hidden = true;
    status.textContent = text;
  }

  async function checkSession() {
    const request = ++generation;
    try {
      const { data, error } = await supabase.auth.getUser();
      if (request !== generation || signingOut) return;
      if (error || !data?.user) {
        displaySignIn('Sign in with your member account to open Messages.');
        return;
      }
      const id = data.user.id;
      if (id === viewerId) return;
      resetMember();
      signIn.hidden = true;
      signOutButton.hidden = false;
      status.textContent = 'Checking member access…';

      const role = await supabase.rpc('community_viewer_role');
      if (request !== generation || signingOut) return;
      if (role.error) throw role.error;
      if (role.data !== 'client') {
        status.textContent = 'Messages are available to active member accounts.';
        return;
      }
      viewerId = id;
      member.hidden = false;
      messages = window.RVACommunityMessages.mount(careRoot, { supabase, viewerId, readOnly: true });
      if (window.RVACommunitySafety) {
        terms = window.RVACommunitySafety.mountTerms(termsRoot, {
          supabase,
          onAccepted: () => {
            if (id !== viewerId) return;
            announce('terms-accepted');
            messages.refresh();
          }
        });
      } else {
        termsRoot.textContent = 'Community terms are currently unavailable.';
      }
      status.textContent = '';
      announce('session-ready', { supabase, viewerId, messages });
    } catch {
      if (request !== generation || signingOut) return;
      resetMember();
      status.textContent = 'Member access could not be verified. Refresh and try again.';
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (signInButton.disabled) return;
    signInButton.disabled = true;
    status.textContent = 'Signing in…';
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: emailInput.value.trim(), password: passwordInput.value
      });
      if (error) throw error;
      passwordInput.value = '';
      await checkSession();
    } catch {
      status.textContent = 'Sign-in failed. Check your credentials and try again.';
    } finally {
      signInButton.disabled = false;
    }
  });

  signOutButton.addEventListener('click', async () => {
    if (signingOut) return;
    signingOut = true;
    generation++;
    resetMember();
    signOutButton.disabled = true;
    status.textContent = 'Signing out…';
    try {
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) throw error;
      displaySignIn('Signed out.');
    } catch {
      status.textContent = 'Sign-out could not be completed. Try signing out again.';
    } finally {
      signingOut = false;
      signOutButton.disabled = false;
    }
  });

  supabase.auth.onAuthStateChange((event, session) => {
    if (signingOut) return;
    if (event === 'SIGNED_OUT') {
      generation++;
      displaySignIn('Signed out.');
    } else if (session?.user?.id && session.user.id !== viewerId) {
      const observed = ++generation;
      resetMember();
      window.setTimeout(() => {
        if (observed === generation) checkSession();
      }, 0);
    }
  });
  checkSession();
})();
