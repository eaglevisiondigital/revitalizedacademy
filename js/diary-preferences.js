(() => {
  'use strict';
  const methods = new Set(['get_my_diary_highlights','coach_get_diary_highlights','coach_set_diary_highlights']);
  async function rpc(client, name, args = {}) {
    if (!methods.has(name)) throw Error('Unknown diary action.');
    const result = await client.rpc(name, args);
    const env = window.RVA_ENV;
    // A draft can use the isolated TEST store until its migration is installed.
    // Never retry a denied call, or use the preview API on a published site.
    if (result.error?.code !== 'PGRST202' || !window.RVA_DIARY_TEST ||
        env?.environment !== 'staging' || env.paymentMode !== 'synthetic' ||
        env.supabaseUrl !== 'https://ferlxtisjxdvkjkgkqiy.supabase.co') return result;
    try {
      const {data, error} = await client.auth.getSession();
      if (error || !data?.session?.access_token) return result;
      const response = await fetch('/.netlify/functions/diary-highlights', {
        method:'POST', redirect:'error', credentials:'omit', cache:'no-store',
        headers:{'content-type':'application/json', apikey:env.supabaseKey,
          authorization:'Bearer ' + data.session.access_token},
        body:JSON.stringify({name,args})
      });
      if (response.ok) {
        const keys = await response.json();
        if (Array.isArray(keys)) return {data:keys,error:null};
      }
    } catch { /* Preserve the service failure below. */ }
    return {data:null,error:{message:'Diary highlights are unavailable. Please try again.'}};
  }
  window.RVADiaryPreferences = {rpc};
})();
