(() => {
  'use strict';
  const config=window.RVA_ENV;
  if (config?.supabaseUrl!=='https://ferlxtisjxdvkjkgkqiy.supabase.co' ||
      !['local','staging'].includes(config.environment) || config.paymentMode!=='synthetic') return;
  const client=window.supabase.createClient(config.supabaseUrl,config.supabaseKey);
  const privileges=new Set();
  window.RA_PORTAL = {authClient:client,showStatus(node,text,type){node.textContent=text;node.classList.toggle('error',type==='error');},hasPermission:key=>privileges.has(key)};
  const open = document.querySelector('#open-diary');
  const status = document.querySelector('#coach-status');
  const close = () => {
    privileges.clear();
    document.dispatchEvent(new CustomEvent('ra:contact-closed'));
    open.hidden=true;
    status.textContent='Sign in with your TEST coach account.';
  };
  let version = 0;
  client.auth.onAuthStateChange(event=>{
    if (['SIGNED_OUT','SIGNED_IN','INITIAL_SESSION'].includes(event)) {
      const revision=++version;
      close();
      setTimeout(()=>verify(revision),0);
    }
  });
  async function verify(revision) {
    const {data:{user}}=await client.auth.getUser();
    if (!user?.email?.endsWith('@example.invalid') || revision!==version) return;
    const [assignment,permissions] = await Promise.all([
      client.from('client_coach_assignments').select('contact_id')
        .eq('coach_user_id',user.id).eq('status','active').eq('contact_id','ef8637f6-8b80-4195-a55d-8e17b670924b').maybeSingle(),
      client.from('my_staff_permissions_view').select('permission_key,allowed')
    ]);
    if (revision!==version || !assignment.data?.contact_id || permissions.error) return;
    for(const row of permissions.data) if (row.allowed) privileges.add(row.permission_key);
    if (!privileges.has('health.private.view') || !privileges.has('coaching.view')) return;
    document.dispatchEvent(new CustomEvent('ra:permissions-loaded'));
    status.textContent='Assigned client';
    open.hidden=false;
    open.onclick=()=>{
      if (revision!==version) return;
      document.dispatchEvent(new CustomEvent('ra:contact-opened',{detail:{contactId:assignment.data.contact_id}}));
    };
  }
})();
