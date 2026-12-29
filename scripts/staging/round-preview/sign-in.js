// TEST preview only. Keep the one-time hash out of requests for the page.
// A link preview must never use the code or replace an existing member session.
(() => {
  'use strict';
  const params = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, '', location.pathname);
  const config = window.RVA_ENV;
  const accounts = new Map([
    ['A', 'd58fdba5-0a06-4aa8-b18d-c5e217f3942c'],
    ['B', '173efcd7-cc70-4a97-bcb0-df3554c12586'],
  ]);
  const member = params.get('member');
  const hash = params.get('token_hash');
  if (config?.environment !== 'staging' || config.appOrigin !== location.origin ||
      location.origin !== 'https://deploy-preview-426--revitalizedacademy.netlify.app' ||
      config.supabaseUrl !== 'https://ferlxtisjxdvkjkgkqiy.supabase.co' ||
      !accounts.has(member) || !/^[a-f0-9]{32,128}$/.test(hash)) return;

  const status = document.querySelector('#status');
  const button = document.querySelector('button');
  status.textContent = 'Use this link once. Sign out before you switch accounts.';
  button.textContent = 'Sign in as Member ' + member;
  button.hidden = false;
  button.addEventListener('click', async () => {
    button.disabled = true;
    status.textContent = 'Checking your sign-in link…';
    try {
      const { auth } = window.supabase.createClient(config.supabaseUrl, config.supabaseKey,
        { auth: { detectSessionInUrl: false, autoRefreshToken: false } });
      const current = await auth.getSession();
      if (current.error || current.data.session) {
        status.textContent = 'Sign out of the preview first, then open the link again.';
        return;
      }
      // Use Supabase's email verification endpoint, then persist only the
      // matching synthetic identity. The destination is always the same preview.
      const response = await fetch(config.supabaseUrl + '/auth/v1/verify', {
        method: 'POST', redirect: 'error',
        headers: { apikey: config.supabaseKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ token_hash: hash, type: 'email' }),
      });
      if (!response.ok) throw Error();
      const session = await response.json();
      if (session.user?.id !== accounts.get(member) || !session.user.email?.endsWith('@example.invalid')) throw Error();
      const result = await auth.setSession(session);
      if (result.error || result.data.user?.id !== accounts.get(member)) throw Error();
      location.replace('/member/');
    } catch {
      status.textContent = 'Sign-in failed. Ask for a fresh TEST link.';
    }
  }, { once: true });
})();
