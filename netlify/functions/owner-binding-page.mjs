import {createHash} from 'node:crypto';
import {ownerPageDiagnostic, config as diagnosticRoute} from './owner-binding.mjs';

// Temporary companion to #444. Retain both until the owner confirms the binding.
export const config = {path: '/portal/payment-binding/'};
const origin = 'https://revitalizedacademy.com';
const site = 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06';
const project = 'https://voalfpxiyznnqfcqcymd.supabase.co';
const headers = {
  'Cache-Control': 'private, no-store', 'Netlify-CDN-Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'strict-origin', 'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  Vary: 'Authorization, Origin, Sec-Fetch-Site, Sec-Fetch-Dest, Sec-Fetch-Mode',
};
const blank = () => new Response(null, {status: 404, headers});

// An ordinary navigation carries no Supabase bearer. This empty document does
// not start the portal, refresh a session, store anything or contain the targets.
const script = String.raw`
(async () => {
  'use strict';
  document.currentScript?.remove();
  if (top !== self || location.hash || document.prerendering ||
      performance.getEntriesByType('navigation')[0]?.type !== 'navigate') return;
  const slot = 'sb-voalfpxiyznnqfcqcymd-auth-token';
  const read = () => JSON.parse(localStorage.getItem(slot));
  const session = read();
  const token = session?.access_token;
  const ttl = session?.expires_at * 1000 - Date.now();
  if (typeof token !== 'string' || !/^[A-Za-z0-9_.-]{16,6000}$/.test(token) ||
      !Number.isFinite(ttl) || ttl <= 0) return;
  const stop = new AbortController();
  const clear = () => { stop.abort(); document.body.replaceChildren(); };
  addEventListener('pagehide', clear, {once: true});
  addEventListener('storage', e => { if (!e.key || e.key === slot) clear(); });
  setTimeout(clear, Math.min(ttl, 2147483647));
  if (document.visibilityState !== 'visible') {
    await new Promise(resolve => document.addEventListener('visibilitychange', resolve, {once: true}));
  }
  const current = () => !stop.signal.aborted && read()?.access_token === token &&
    Date.now() < session.expires_at * 1000;
  async function show() {
    if (document.visibilityState !== 'visible' || !current()) return;
    const reply = await fetch(location.pathname, {
      method: 'POST', mode: 'same-origin', credentials: 'omit', redirect: 'error',
      cache: 'no-store', headers: {Authorization: 'Bearer ' + token}, signal: stop.signal
    });
    if (reply.status !== 200 || reply.redirected ||
        !/^text\/plain;\s*charset=utf-8$/i.test(reply.headers.get('content-type'))) return;
    const text = await reply.text();
    const lines = text.split('\n');
    if (lines.length < 6 || text.length > 128 * 1024 + 256 ||
        !/^merchant [0-9]+ (match|no-match|missing)$/.test(lines[0]) ||
        !/^processor [0-9]+ (match|no-match|missing)$/.test(lines[1]) ||
        !/^alias [a-z0-9]+ (match|no-match)$/.test(lines[2]) ||
        !/^merchant company (match|no-match|missing)$/.test(lines[3]) ||
        !/^gateway company (match|no-match|missing)$/.test(lines[4]) ||
        !lines.slice(5).every((line,i,all) => line.length <= 1024 && (!i || all[i-1] < line) &&
          /^(?:\/[A-Za-z_:][A-Za-z0-9_.:-]*)+(?:\/@[A-Za-z_:][A-Za-z0-9_.:-]*)?$/.test(line)) ||
        !current()) return;
    const output = document.createElement('pre');
    output.textContent = text;
    document.body.replaceChildren(output);
  }
  // A second tab must not race a check that is running or still on screen.
  if (navigator.locks) {
    await navigator.locks.request('portal-private-read', {ifAvailable: true}, async lock => {
      if (!lock) return;
      await show();
      if (!stop.signal.aborted) await new Promise(resolve =>
        stop.signal.addEventListener('abort', resolve, {once: true}));
    });
  } else await show();
})().catch(() => {});
`;
const digest = createHash('sha256').update(script).digest('base64');
function navigation() {
  return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body><script>' +
    script + '</script></body>', {headers: {
    ...headers, 'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': headers['Content-Security-Policy'] +
      "; connect-src 'self'; script-src 'sha256-" + digest + "'",
  }});
}

export function createPage(get, check) {
  return async (request, context) => {
    try {
      const h = request.headers;
      if (context?.site?.id !== site || context?.deploy?.context !== 'production' ||
          context.deploy.published !== true || request.url !== origin + config.path ||
          h.has('purpose') || h.has('sec-purpose') ||
          get('RVA_PAYMENTS_ORIGIN') !== origin || get('RVA_PAYMENTS_SUPABASE_URL') !== project ||
          get('RVA_PAYMENT_GATEWAY') !== 'nmi' || get('RVA_PAYMENTS_MODE') !== 'live') return blank();

      if (request.method === 'GET' && h.get('sec-fetch-mode') === 'navigate' &&
          h.get('sec-fetch-dest') === 'document' && ['none', 'same-origin'].includes(h.get('sec-fetch-site'))) {
        return navigation();
      }
      if (request.method !== 'POST' || h.get('origin') !== origin ||
          h.get('sec-fetch-site') !== 'same-origin' || !h.has('authorization')) return blank();

      // In-process delegation, not an HTTP redirect. Preserve the actual origin,
      // bearer, method, body and deploy context. #444 enforces every owner gate.
      const result = await check(new Request(origin + diagnosticRoute.path, request), context);
      if (result.status !== 200 || result.redirected) return blank();
      const {merchant, processor, alias, merchantCompany, gatewayCompany, paths} = await result.json();
      let remaining = 128 * 1024;
      if (![merchant, processor, merchantCompany, gatewayCompany].every(s => ['match', 'no-match', 'missing'].includes(s)) ||
          !['match', 'no-match'].includes(alias) ||
          !Array.isArray(paths) || paths[0] !== '/nm_response' ||
          !paths.every((p,i) => typeof p === 'string' && p.length <= 1024 &&
            (remaining -= p.length + 1) >= 0 && (!i || paths[i-1] < p) &&
            /^\/nm_response(?:\/[A-Za-z_:][A-Za-z0-9_.:-]*)*(?:\/@[A-Za-z_:][A-Za-z0-9_.:-]*)?$/.test(p))) return blank();
      return new Response([
        'merchant 1373228 ' + merchant,
        'processor 8520429 ' + processor,
        'alias elavonemv ' + alias,
        'merchant company ' + merchantCompany,
        'gateway company ' + gatewayCompany,
        ...paths,
      ].join('\n'), {headers: {...headers, 'Content-Type': 'text/plain; charset=utf-8'}});
    } catch {
      return blank();
    }
  };
}

export default createPage(name => Netlify.env.get(name), ownerPageDiagnostic);
