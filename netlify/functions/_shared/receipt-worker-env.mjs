const productionSite = 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06';

// Both entry points are Netlify scheduled functions, never public HTTP routes.
// Invocation metadata is supplied by Netlify. A request body or header cannot
// supply a missing site, mark a deploy published, or override a site setting.
export function receiptWorkerEnv(env, context) {
  const site = context?.site?.id, deploy = context?.deploy;
  if (site !== productionSite || deploy?.context !== 'production' || deploy.published !== true) return null;

  const configuredSite = env.get('SITE_ID'), configuredContext = env.get('CONTEXT');
  if ((configuredSite != null && configuredSite !== site) ||
      (configuredContext != null && configuredContext !== deploy.context) ||
      env.get('RVA_PAYMENTS_MODE') !== 'live' ||
      env.get('RVA_PAYMENTS_ORIGIN') !== 'https://revitalizedacademy.com') return null;
  return {get(name) {
    if (name === 'SITE_ID') return site;
    if (name === 'CONTEXT') return deploy.context;
    return env.get(name);
  }};
}
