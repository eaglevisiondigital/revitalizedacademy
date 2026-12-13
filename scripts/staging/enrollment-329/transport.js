// Included in /runtime-config.js on the approved PR 329 Deploy Preview only.
// Only synthetic Auth and the guarded PostgREST objects for this preview are in scope.
// The database independently checks auth.uid(), RLS and the staff role.
(function bindPreview(config, allowed) {
  'use strict';
  const send = window.fetch.bind(window);
  const deny = () => Response.json({message: 'Unavailable in the isolated enrollment preview.'}, {status: 403});
  const database = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
  if (config.environment !== 'staging' || config.paymentMode !== 'synthetic' ||
      config.supabaseUrl !== database || !config.allowedOrigins.includes(window.location.origin)) {
    throw Error('Invalid PR 329 preview configuration');
  }

  window.fetch = async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    const read = req.method === 'GET' || req.method === 'HEAD';
    if (url.origin === window.location.origin && read) return send(req);
    if (url.origin !== database) return deny();
    if (url.pathname === '/auth/v1/user' && read) return send(req);
    if (req.method === 'POST') {
      if (url.pathname === '/auth/v1/logout') return send(req);
      if (url.pathname === '/auth/v1/token') {
        const grant = url.searchParams.get('grant_type');
        if (grant === 'refresh_token') return send(req);
        if (grant !== 'password') return deny();
        const {email} = await req.clone().json();
        if (!/^test-329-(owner|grove|willow)-[a-f0-9]{24}@example\.invalid$/.test(email)) return deny();
        return send(req);
      }
    }

    const match = /^\/rest\/v1\/(rpc\/)?([a-z][a-z0-9_]*)$/.exec(url.pathname);
    if (!match) return deny();
    const [, rpc, name] = match;
    if (rpc ? req.method !== 'POST' || !allowed.rpc.includes(name) : !read || !allowed.read.includes(name)) return deny();
    url.pathname = '/rest/v1/' + (rpc || '') + 'rva329_' + name;
    // PostgREST needs the qualified relationship to disambiguate the two preview views.
    if (name === 'household_members' && url.searchParams.get('select') === '*,contacts:contact_id(first_name,last_name,email,phone)') {
      url.searchParams.set('select', '*,contacts:rva329_contacts!contact_id(first_name,last_name,email,phone)');
    }
    return send(url, {
      method: req.method, headers: req.headers, signal: req.signal, redirect: 'error',
      body: read ? undefined : await req.arrayBuffer()
    });
  };
  // Publish the config only once the routing guard has been installed.
  window.RVA_PUBLIC_CONFIG = config;
})
